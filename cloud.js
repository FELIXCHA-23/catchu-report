/* KMMS 서버 연동 (Supabase) — 로그인 · 선생님 승인 · 자동 동기화 · 시험지 PDF 비공개 저장
   앱은 예전처럼 state 객체와 saveState()를 그대로 쓰고, 이 파일이 바뀐 항목만 서버(records 표)에 올리고
   다른 선생님이 올린 변경을 받아온다. 항목 하나(학생 1명, 결과 1건…) 단위라서 동시에 써도 서로 안 덮어씀.
   서버에 지우는 것도 실제 삭제가 아니라 deleted 표시(복구 가능). */
(function () {
  'use strict';

  const SB_URL = 'https://fyutcmvzlardpanxibti.supabase.co';
  const SB_KEY = 'sb_publishable_GxTI8etlbaReB0pMqX8jsw_iE5_6VGU'; // 공개용 키 — 접근은 로그인 + 서버 규칙(RLS)이 막음
  const LS_SYNC = 'kmms_sync_v1';          // 이 컴퓨터가 서버와 맞춘 항목 지문(해시) 목록과 마지막으로 받은 시각
  const POLL_MS = 30000;
  const PUSH_DELAY_MS = 700;
  const BULK_DELETE_CONFIRM = 20;           // 한 번에 이 개수 이상 지우면 확인을 받음

  // 서버로 동기화하는 항목. 배열은 항목마다 id로, 객체는 키마다 한 줄로 저장함.
  const ARRAYS = [['students'], ['rounds'], ['results'], ['retests'], ['reportLog'], ['textbook', 'results'], ['examUploads'], ['printJobs']];
  const MAPS = [['feedbackUnits'], ['teacherNotes'], ['gradeOverrides'], ['difficultyOverrides'], ['reportHidden'], ['studentDone'], ['studentMemo'], ['studentMemoRetest'], ['mergedRoundIds'], ['printHost'],
    ['textbook', 'notes'], ['textbook', 'hidden'], ['textbook', 'ai']];

  // 채점 이력: 채점 결과가 저장되거나 지워질 때마다 그 순간의 내용을 서버에 한 줄씩 따로 쌓아 둠 (절대 지우지 않음).
  // 나중에 "채점 이력" 창에서 골라 되살릴 수 있음. 앱 화면에는 안 나타나는 별도 묶음이라 받기(pull)에서도 뺌.
  const HIST_COL = 'gradeHistory';
  const HIST_TRACK = new Set(['results', 'retests', 'textbook.results']);
  const LS_HIST = 'kmms_hist_queue_v1';     // 아직 서버에 못 올린 이력 (인터넷이 끊겨도 이 컴퓨터에 보관했다가 다시 올림)

  // 출력 요청·출력 담당 PC 상태는 자주 바뀌므로 "다른 선생님이 바꿨어요" 안내를 띄우지 않음
  const QUIET = new Set(['printJobs', 'printHost']);

  let sb = null;
  let session = null;
  let staff = null;
  let synced = {};        // key -> hash (서버와 같다고 확인된 상태)
  let since = '';         // 서버에서 마지막으로 받은 변경 시각
  let pushTimer = null;
  let pushing = false;
  let pollTimer = null;
  let ready = false;      // 로그인 + 승인 + 첫 동기화 끝
  let statusText = '';
  let pendingChanges = false;
  let demoMode = false;
  let known = {};         // key -> 마지막으로 알고 있던 내용(JSON) — 지운 항목의 내용을 이력·서버에 남기려고 기억해 둠
  let histLogged = {};    // key -> 이력에 이미 남긴 내용의 지문 (같은 내용을 두 번 남기지 않게)
  let histQueue = null;   // 서버에 올릴 이력 줄들   // guest 체험 모드: 서버에 로그인하지 않고, 가짜 데이터로만 화면을 둘러봄 (아무것도 저장·업로드되지 않음)

  /* ---------- 유틸 ---------- */

  function cyrb53(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  // 키 순서가 달라도 같은 내용이면 같은 문자열이 되게 함 (서버 jsonb가 키 순서를 바꿔 저장하므로)
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    }
    const j = JSON.stringify(v);
    return j === undefined ? 'null' : j;
  }
  function walk(path, create) {
    let o = state;
    for (const k of path) {
      if (o[k] == null) { if (!create) return undefined; o[k] = {}; }
      o = o[k];
    }
    return o;
  }
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  const KEY_SEP = '\u0001';
  const mkKey = (col, id) => col + KEY_SEP + id;
  const splitKey = key => { const i = key.indexOf(KEY_SEP); return [key.slice(0, i), key.slice(i + 1)]; };

  // 현재 state를 { 키: 저장할 값(JSON 문자열) } 로 펼침
  function flatten() {
    const out = {};
    ARRAYS.forEach(path => {
      const col = path.join('.');
      const arr = walk(path);
      if (!Array.isArray(arr)) return;
      arr.forEach(item => {
        if (!item || item.id == null) return;
        let data = item;
        if (col === 'rounds') { const { examFile, ...rest } = item; data = rest; } // 시험지 파일 내용은 이 컴퓨터 전용
        out[mkKey(col, String(item.id))] = canon(data);
      });
    });
    MAPS.forEach(path => {
      const col = path.join('.');
      const obj = walk(path);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
      Object.keys(obj).forEach(k => { if (obj[k] !== undefined) out[mkKey(col, k)] = canon({ v: obj[k] }); });
    });
    return out;
  }

  function hashes(flat) {
    const h = {};
    Object.keys(flat).forEach(k => { h[k] = cyrb53(flat[k]); });
    return h;
  }

  function loadSyncMeta() {
    try {
      const m = JSON.parse(appStore.getItem(LS_SYNC) || 'null');
      if (m && m.uid === (session && session.user.id)) { synced = m.hashes || {}; since = m.since || ''; return true; }
    } catch (e) {}
    synced = {}; since = '';
    return false;
  }
  function saveSyncMeta() {
    try { appStore.setItem(LS_SYNC, JSON.stringify({ uid: session.user.id, hashes: synced, since })); } catch (e) {}
  }

  function writeLocal() {
    try { appStore.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* 저장공간 부족은 앱이 따로 알림 */ }
  }

  /* ---------- 상태 표시 ---------- */

  function setStatus(t) { statusText = t; renderChip(); }
  function renderChip() {
    let chip = document.getElementById('kmmsChip');
    if (demoMode) {
      if (!chip) { chip = document.createElement('div'); chip.id = 'kmmsChip'; document.body.appendChild(chip); }
      chip.innerHTML = '<span class="kc-stat">🔎 체험(guest) · 가짜 데이터 · 저장되지 않아요</span><button type="button" id="kmmsExitDemo">나가기</button>';
      chip.querySelector('#kmmsExitDemo').onclick = () => location.reload();
      return;
    }
    if (!session || !staff || !staff.approved) { if (chip) chip.remove(); return; }
    if (!chip) {
      chip = document.createElement('div');
      chip.id = 'kmmsChip';
      document.body.appendChild(chip);
    }
    const who = staff.name || shownId(staff.email);
    chip.innerHTML = `<span class="kc-stat">☁ ${esc(statusText)}</span><span class="kc-who">${esc(who)}${staff.role === 'admin' ? ' (관리자)' : staff.role === 'observer' ? ' (읽기 전용)' : ''}</span>` +
      (staff.role === 'admin' ? '<button type="button" id="kmmsAdminBtn">계정 관리</button>' : '') +
      '<button type="button" id="kmmsLogoutBtn">로그아웃</button>';
    chip.querySelector('#kmmsLogoutBtn').onclick = logout;
    const ab = chip.querySelector('#kmmsAdminBtn');
    if (ab) ab.onclick = openAdminPanel;
  }

  /* ---------- 서버로 올리기 ---------- */

  // observer(관찰자) 계정: 볼 수만 있고 채점·수정·삭제·업로드·출력은 전부 막음 (서버에서도 막아 둠 — observer-setup.sql)
  function isObserver() { return !demoMode && !!staff && staff.role === 'observer'; }
  function observerBlocked(what) { toast((what || '이 작업') + '은 observer(읽기 전용) 계정에서는 할 수 없어요.'); return false; }

  function schedulePush() {
    if (!ready || isObserver()) return;
    pendingChanges = true;
    setStatus('저장 중…');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, PUSH_DELAY_MS);
  }

  async function push() {
    if (isObserver()) { pendingChanges = false; return; }
    if (!ready || pushing) { if (pushing) pushTimer = setTimeout(push, 500); return; }
    pushing = true;
    try {
      const flat = flatten();
      const cur = hashes(flat);
      const up = [], del = [];
      Object.keys(cur).forEach(k => { if (synced[k] !== cur[k]) up.push(k); });
      Object.keys(synced).forEach(k => { if (!(k in cur)) del.push(k); });

      if (del.length >= BULK_DELETE_CONFIRM) {
        const ok = confirm(`한 번에 ${del.length}개 항목이 지워졌어요. 이대로 서버에도 반영하면 모든 선생님 화면에서 사라져요.\n\n반영할까요? (취소하면 서버에 있는 데이터로 이 컴퓨터를 되돌려요)`);
        if (!ok) { pushing = false; await restoreFromServer(); return; }
      }

      // 채점 기록이 바뀌거나 지워진 순간을 먼저 이력에 남김 (서버 저장이 실패해도 이 컴퓨터에 보관됨)
      recordHistory(up, del, flat, cur);

      const rows = [], delNoData = [];
      up.forEach(k => { const [c, id] = splitKey(k); rows.push({ collection: c, id, data: JSON.parse(flat[k]), deleted: false }); });
      // 지울 때도 내용(data)은 서버에 그대로 남기고 "지움" 표시만 함 — 나중에 되살릴 수 있게
      del.forEach(k => {
        const [c, id] = splitKey(k);
        if (known[k] !== undefined) rows.push({ collection: c, id, data: JSON.parse(known[k]), deleted: true });
        else delNoData.push({ collection: c, id, deleted: true });
      });

      const markDone = chunk => chunk.forEach(r => {
        const k = mkKey(r.collection, r.id);
        if (r.deleted) { delete synced[k]; delete known[k]; } else synced[k] = cur[k];
      });
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const { error } = await sb.from('records').upsert(chunk, { onConflict: 'collection,id' });
        if (error) throw error;
        markDone(chunk);
      }
      // 내용을 모르는 지움(드묾): 서버에 있는 내용은 건드리지 않고 "지움" 표시만 바꿈
      for (let i = 0; i < delNoData.length; i += 200) {
        const chunk = delNoData.slice(i, i + 200);
        let { error } = await sb.from('records').upsert(chunk, { onConflict: 'collection,id' });
        if (error) ({ error } = await sb.from('records').upsert(chunk.map(r => ({ ...r, data: null })), { onConflict: 'collection,id' }));
        if (error) throw error;
        markDone(chunk);
      }
      Object.keys(flat).forEach(k => { known[k] = flat[k]; });
      saveSyncMeta();
      flushHistory();
      pendingChanges = false;
      setStatus('저장됨');
    } catch (e) {
      console.warn('push failed', e);
      setStatus('저장 실패 · 다시 시도 중');
      pushTimer = setTimeout(push, 8000);
    } finally {
      pushing = false;
    }
  }

  /* ---------- 채점 이력 (절대 지우지 않는 기록) ---------- */

  function histId() { return new Date().toISOString().replace(/[-:.TZ]/g, '') + '-' + Math.random().toString(36).slice(2, 8); }
  function loadHistQueue() {
    if (histQueue) return histQueue;
    try { histQueue = JSON.parse(appStore.getItem(LS_HIST) || '[]'); } catch (e) { histQueue = []; }
    if (!Array.isArray(histQueue)) histQueue = [];
    return histQueue;
  }
  function saveHistQueue() { try { appStore.setItem(LS_HIST, JSON.stringify(histQueue || [])); } catch (e) {} }

  function recordHistory(up, del, flat, cur) {
    if (demoMode || !staff) return;
    const at = new Date().toISOString();
    const by = staff.name || shownId(staff.email);
    const add = (k, op, json) => {
      const [col, rid] = splitKey(k);
      if (!HIST_TRACK.has(col) || json === undefined) return;
      const mark = op === 'delete' ? 'DEL' : cur[k];
      if (histLogged[k] === mark) return;
      histLogged[k] = mark;
      let item; try { item = JSON.parse(json); } catch (e) { return; }
      loadHistQueue().push({ collection: HIST_COL, id: histId(), deleted: false,
        data: { col, rid: String(rid), op, sid: item.studentId || '', rnd: item.roundId || item.bookId || '', item, at, by, uid: session ? session.user.id : '' } });
    };
    up.forEach(k => add(k, 'save', flat[k]));
    del.forEach(k => add(k, 'delete', known[k]));
    if (histQueue && histQueue.length) saveHistQueue();
  }

  let histFlushing = false;
  async function flushHistory() {
    if (histFlushing || !sb || !session || demoMode) return;
    const q = loadHistQueue();
    if (!q.length) return;
    histFlushing = true;
    try {
      while (histQueue.length) {
        const chunk = histQueue.slice(0, 200);
        const { error } = await sb.from('records').upsert(chunk, { onConflict: 'collection,id', ignoreDuplicates: true });
        if (error) throw error;
        histQueue.splice(0, chunk.length);
        saveHistQueue();
      }
    } catch (e) {
      console.warn('history upload failed (이 컴퓨터에 보관 후 다시 시도)', e);
    } finally { histFlushing = false; }
  }

  // 한 학생·한 회차(또는 지운 기록 전체)의 이력을 서버에서 최신순으로 가져옴
  async function loadHistory(opts) {
    let q = sb.from('records').select('id,data,updated_at').eq('collection', HIST_COL);
    if (opts.studentId) q = q.eq('data->>sid', opts.studentId);
    if (opts.roundId) q = q.eq('data->>rnd', opts.roundId);
    if (opts.deletesOnly) q = q.eq('data->>op', 'delete');
    const { data, error } = await q.order('id', { ascending: false }).limit(opts.limit || 300);
    if (error) throw error;
    // 아직 서버에 못 올린 이 컴퓨터의 이력도 같이 보여줌
    const local = loadHistQueue().filter(r => (!opts.studentId || r.data.sid === opts.studentId) && (!opts.roundId || r.data.rnd === opts.roundId) && (!opts.deletesOnly || r.data.op === 'delete'));
    const seen = new Set((data || []).map(r => r.id));
    return local.filter(r => !seen.has(r.id)).reverse().concat(data || []);
  }

  // 입학테스트 학생의 채점 기록에 시험 본 날짜(at)가 없으면, 채점 이력에서 처음 채점한 날을 찾아 채워 넣음
  // (예전에는 날짜를 따로 적지 않아서 보고서에 시험지 회차의 고정 날짜(9/30 등)가 나왔음). 기록은 지우지 않고 날짜만 더함
  async function backfillEntranceDates() {
    if (!sb || !session || demoMode || !ready) return;
    const isEnt = typeof isEntranceStudent === 'function' ? isEntranceStudent : (s => s && s.class === '입학테스트');
    const ents = new Set((state.students || []).filter(isEnt).map(s => s.id));
    const todo = (state.results || []).filter(r => ents.has(r.studentId) && !r.at);
    if (!todo.length) return;
    const local = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    let changed = 0;
    for (const r of todo) {
      const { data, error } = await sb.from('records').select('id,data,updated_at').eq('collection', HIST_COL)
        .eq('data->>sid', r.studentId).eq('data->>rnd', r.roundId).eq('data->>col', 'results').order('id', { ascending: true }).limit(1);
      if (error) { console.warn(error); continue; }
      const h = data && data[0];
      const at = h && (h.data.at || h.updated_at);
      if (!at || r.at) continue;
      r.at = local(at);
      changed++;
    }
    if (changed && typeof saveState === 'function') { saveState(); if (typeof renderAll === 'function') renderAll(); }
  }

  // 이력의 한 줄을 지금 데이터로 되살림 (기존 기록은 지우지 않고, 같은 학생·같은 회차 결과가 있으면 그 내용을 이력 내용으로 바꿈 — 바꾸기 전 내용도 이력에 남음)
  function restoreHistoryItem(h) {
    const path = h.col.split('.');
    const parent = walk(path.slice(0, -1), true);
    const last = path[path.length - 1];
    if (!Array.isArray(parent[last])) parent[last] = [];
    const arr = parent[last];
    const item = JSON.parse(JSON.stringify(h.item));
    let idx = arr.findIndex(x => String(x.id) === String(item.id));
    if (idx === -1 && h.col === 'results') idx = arr.findIndex(x => x.studentId === item.studentId && x.roundId === item.roundId);
    if (idx === -1) arr.push(item);
    else arr[idx] = { ...item, id: arr[idx].id };
    if (typeof saveState === 'function') saveState(); else { writeLocal(); schedulePush(); }
    return idx === -1 ? 'added' : 'replaced';
  }

  function histItemText(h) {
    const it = h.item || {};
    const w = Array.isArray(it.wrong) ? it.wrong.slice().sort((a, b) => a - b) : null;
    const rt = typeof rangeToString === 'function' ? rangeToString : (a => a.join(','));
    if (h.col === 'results') return w ? (w.length ? `오답 ${w.length}개 (${esc(rt(w))})` : '전부 정답') : '';
    if (h.col === 'retests') return '재시험 ' + (it.date ? esc(it.date) + ' ' : '') + (w ? (w.length ? `오답 ${w.length}개 (${esc(rt(w))})` : '전부 정답') : '');
    return '교재 ' + (w ? `오답 ${w.length}개` : '');
  }
  function histWhat(h) {
    const st = (state.students || []).find(s => s.id === h.sid);
    const rd = (state.rounds || []).find(r => r.id === h.rnd);
    const rl = rd ? `${rd.grade || ''} ${typeof roundLabel === 'function' ? roundLabel(rd) : (rd.title || '')}` : (h.col === 'textbook.results' ? '교재' : '(지금은 없는 회차)');
    return `${esc(st ? st.name : '(지금은 없는 학생)')} · ${esc(rl)}`;
  }

  async function openHistory(opts) {
    if (demoMode) { toast('체험(guest) 모드에서는 이력이 없어요.'); return; }
    if (!ready || !sb) { toast('로그인해서 서버에 연결된 뒤에 볼 수 있어요.'); return; }
    opts = opts || {};
    let mode = opts.studentId && opts.roundId ? 'one' : 'deleted';
    let wrap = document.getElementById('kmmsHist');
    if (wrap) wrap.remove();
    wrap = document.createElement('div');
    wrap.id = 'kmmsHist';
    wrap.className = 'kmms-modal';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    const draw = async () => {
      wrap.innerHTML = '<div class="ka-box">불러오는 중…</div>';
      let list;
      try {
        await flushHistory();
        list = await loadHistory(mode === 'one' ? { studentId: opts.studentId, roundId: opts.roundId } : { deletesOnly: true, limit: 200 });
      } catch (e) { wrap.innerHTML = `<div class="ka-box">불러오지 못했어요: ${esc(e.message || e)}<p><button type="button" id="khClose">닫기</button></p></div>`; wrap.querySelector('#khClose').onclick = () => wrap.remove(); return; }
      const fmt = iso => { try { return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) { return iso; } };
      const rows = list.map((r, i) => {
        const h = r.data || {};
        return `<tr>
          <td>${esc(fmt(h.at || r.updated_at))}</td>
          <td>${esc(h.by || '')}</td>
          ${mode === 'deleted' ? `<td>${histWhat(h)}</td>` : ''}
          <td>${h.op === 'delete' ? '<b style="color:#c8102e">채점취소(지움)</b>' : '저장'}</td>
          <td>${histItemText(h)}</td>
          <td>${isObserver() ? '' : `<button type="button" data-restore="${i}">이 내용으로 되살리기</button>`}</td>
        </tr>`;
      }).join('');
      const title = mode === 'one' ? `채점 이력 · ${histWhat({ sid: opts.studentId, rnd: opts.roundId, col: 'results' })}` : '최근 지운(채점취소한) 채점 기록';
      wrap.innerHTML = `<div class="ka-box"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap"><b style="font-size:16px">${title}</b>
        <span>${opts.studentId && opts.roundId ? `<button type="button" id="khMode">${mode === 'one' ? '지운 기록 전체 보기' : '이 학생·회차 이력 보기'}</button> ` : ''}<button type="button" id="khClose">닫기</button></span></div>
        <p style="font-size:12px;color:#777;margin:0 0 8px">선생님이 채점을 저장하거나 취소할 때마다 그 순간의 내용이 서버에 따로 보관돼요. 이 기록은 지워지지 않아요. "되살리기"를 누르면 그 내용으로 다시 채점한 것처럼 돌아가요.</p>
        ${list.length ? `<div style="overflow:auto"><table><thead><tr><th>시각</th><th>선생님</th>${mode === 'deleted' ? '<th>학생 · 회차</th>' : ''}<th>구분</th><th>내용</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
          : '<p>아직 남은 이력이 없어요. (이 기능이 생긴 뒤부터 저장한 것부터 쌓여요)</p>'}</div>`;
      wrap.querySelector('#khClose').onclick = () => wrap.remove();
      const mb = wrap.querySelector('#khMode');
      if (mb) mb.onclick = () => { mode = mode === 'one' ? 'deleted' : 'one'; draw(); };
      wrap.querySelectorAll('[data-restore]').forEach(b => b.onclick = () => {
        const h = list[+b.dataset.restore].data;
        if (!h || !h.item) return;
        if (!confirm(`${histWhat(h).replace(/&[a-z#0-9]+;/g, '')} 채점을 이 내용으로 되살릴까요?\n(${histItemText(h).replace(/&[a-z#0-9]+;/g, '')})`)) return;
        restoreHistoryItem(h);
        if (typeof renderAll === 'function') renderAll();
        toast('채점 기록을 되살렸어요.');
        wrap.remove();
      });
    };
    draw();
  }

  /* ---------- 서버에서 받기 ---------- */

  function applyRow(row, flatNow, serverWins) {
    const col = row.collection, id = row.id, key = mkKey(col, id);
    // 이 컴퓨터에서 아직 못 올린 수정이 있으면 그쪽이 곧 올라가서 덮어씀 — 받은 값으로 덮지 않음
    // (처음 연결해서 합칠 때만 serverWins: 같은 항목이 양쪽에 있으면 서버 것을 남김)
    const mine = flatNow[key] !== undefined ? cyrb53(flatNow[key]) : undefined;
    if (!serverWins && mine !== synced[key] && !(mine === undefined && synced[key] === undefined)) return false;

    const isArr = ARRAYS.some(p => p.join('.') === col);
    const isMap = MAPS.some(p => p.join('.') === col);
    if (!isArr && !isMap) return false;
    const path = col.split('.');
    const container = walk(path, true);

    if (isArr) {
      if (!Array.isArray(walk(path))) { const parent = walk(path.slice(0, -1), true); parent[path[path.length - 1]] = []; }
      const arr = walk(path);
      const idx = arr.findIndex(x => String(x.id) === id);
      if (row.deleted) {
        if (idx === -1) { delete synced[key]; return false; }
        arr.splice(idx, 1); delete synced[key]; return true;
      }
      const data = row.data;
      const h = cyrb53(canon(data));
      if (idx !== -1 && mine === h) { synced[key] = h; return false; } // 이미 같은 내용
      if (idx === -1) arr.push(data);
      else {
        const keep = col === 'rounds' ? { examFile: arr[idx].examFile } : {};
        arr[idx] = { ...data, ...keep };
      }
      synced[key] = h;
      return true;
    }
    // 객체형
    if (row.deleted) {
      if (!(id in container)) { delete synced[key]; return false; }
      delete container[id]; delete synced[key]; return true;
    }
    const h2 = cyrb53(canon(row.data));
    if (id in container && mine === h2) { synced[key] = h2; return false; }
    container[id] = row.data ? row.data.v : undefined;
    synced[key] = h2;
    return true;
  }

  async function pull(full, serverWins) {
    let changed = 0, quiet = 0;
    let latest = since;
    let from = 0;
    const startFrom = full ? '' : since;
    const flatNow = flatten();
    for (;;) {
      let q = sb.from('records').select('collection,id,data,deleted,updated_at').neq('collection', HIST_COL).order('updated_at', { ascending: true }).order('collection').order('id').range(from, from + 999);
      if (startFrom) {
        const d = new Date(new Date(startFrom).getTime() - 5000).toISOString(); // 5초 겹쳐서 받아 놓치는 변경이 없게 함
        q = q.gte('updated_at', d);
      }
      const { data, error } = await q;
      if (error) throw error;
      if (!data || !data.length) break;
      data.forEach(row => {
        if (applyRow(row, flatNow, serverWins)) { if (QUIET.has(row.collection)) quiet++; else changed++; }
        if (row.updated_at > latest) latest = row.updated_at;
      });
      if (data.length < 1000) break;
      from += 1000;
    }
    since = latest;
    saveSyncMeta();
    Object.assign(known, flatten());
    if (changed || quiet) writeLocal();
    return changed;
  }

  async function restoreFromServer() {
    // 서버에 있는 상태로 이 컴퓨터를 되돌림 (지운 항목이 서버에서 되살아남)
    synced = {}; since = '';
    const flat = flatten();
    // 이 컴퓨터에만 있는 항목은 서버에 없을 것이므로 그대로 두고, 서버 것을 전부 덮어씀
    const changed = await pull(true);
    writeLocal();
    if (typeof renderAll === 'function') renderAll();
    toast(`서버 데이터로 되돌렸어요 (${changed}개 항목).`);
    saveSyncMeta();
    setStatus('저장됨');
  }

  let pollBusy = false;
  async function poll() {
    if (!ready || pollBusy || pushing) return;
    pollBusy = true;
    try {
      const n = await pull(false);
      if (n > 0) showUpdateBanner(n);
      if (!pendingChanges) setStatus('저장됨');
    } catch (e) {
      setStatus('오프라인 · 연결되면 자동 저장');
    } finally { pollBusy = false; }
  }

  function showUpdateBanner() {
    let b = document.getElementById('kmmsBanner');
    if (b) return;
    b = document.createElement('div');
    b.id = 'kmmsBanner';
    b.innerHTML = '다른 선생님이 바꾼 내용이 있어요. <button type="button">화면에 반영</button>';
    b.querySelector('button').onclick = () => { b.remove(); if (typeof renderAll === 'function') renderAll(); };
    document.body.appendChild(b);
  }

  /* ---------- 첫 연결(이 컴퓨터의 기존 데이터를 어떻게 할지) ---------- */

  function localHasData() {
    return Object.keys(flatten()).length > 0;
  }

  // 첫 연결 때, 이 컴퓨터에만 있는 학생이 서버에 같은 이름(같은 종류 — 입학테스트 반이냐 정규 반이냐)의 학생과 겹치면
  // 새 학생으로 올리지 않고 서버의 그 학생에 연결함: 이 컴퓨터에서 쌓은 기록(채점 결과·재시험·교재 오답·메모 등)을
  // 서버 학생에게 옮겨 붙임. 같은 학생·같은 시험의 기록이 양쪽에 있으면 서버 것을 남김(교재 오답 번호는 합침).
  // 입학테스트와 캐치유(정규)는 이름이 같아도 서로 다른 학생으로 따로 둠.
  function linkSameNameStudents() {
    const studs = Array.isArray(state.students) ? state.students : [];
    const onServer = s => synced[mkKey('students', String(s.id))] !== undefined;
    const kindOf = s => (s.class === '입학테스트' ? 'E' : 'R');
    const refCount = id => {
      let n = 0;
      ['results', 'retests', 'reportLog'].forEach(c => { (state[c] || []).forEach(x => { if (x.studentId === id) n++; }); });
      ((state.textbook && state.textbook.results) || []).forEach(x => { if (x.studentId === id) n++; });
      ['teacherNotes', 'studentMemo', 'studentMemoRetest', 'studentDone', 'gradeOverrides'].forEach(m => { if (state[m] && state[m][id] !== undefined) n++; });
      return n;
    };
    const groups = new Map();
    studs.forEach(s => { const k = (s.name || '') + '\u0001' + kindOf(s); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); });
    const idMap = {};
    groups.forEach(list => {
      const servers = list.filter(onServer), locals = list.filter(s => !onServer(s));
      if (!servers.length || !locals.length) return;
      const target = servers.slice().sort((a, b) => refCount(b.id) - refCount(a.id))[0]; // 서버 쪽이 여럿이면 기록이 가장 많은 학생에게
      locals.forEach(l => { idMap[l.id] = target.id; });
    });
    const oldIds = Object.keys(idMap);
    if (!oldIds.length) return 0;

    // 결과: 같은 학생·같은 시험이 이미 있으면 서버 것을 남기고 이 컴퓨터 것은 버림
    state.results = (state.results || []).filter(r => {
      const nid = idMap[r.studentId]; if (!nid) return true;
      if (state.results.some(x => x !== r && x.studentId === nid && x.roundId === r.roundId)) return false;
      r.studentId = nid; return true;
    });
    state.retests = (state.retests || []).filter(r => {
      const nid = idMap[r.studentId]; if (!nid) return true;
      if (state.retests.some(x => x !== r && x.studentId === nid && x.roundId === r.roundId && x.date === r.date)) return false;
      r.studentId = nid; return true;
    });
    if (state.textbook && Array.isArray(state.textbook.results)) {
      state.textbook.results = state.textbook.results.filter(r => {
        const nid = idMap[r.studentId]; if (!nid) return true;
        const ex = state.textbook.results.find(x => x !== r && x.studentId === nid && x.bookId === r.bookId);
        if (ex) { ex.wrong = Array.from(new Set([...(ex.wrong || []), ...(r.wrong || [])])).sort((a, b) => a - b); return false; } // 틀린 번호는 합침
        r.studentId = nid; return true;
      });
    }
    (state.reportLog || []).forEach(r => { if (idMap[r.studentId]) r.studentId = idMap[r.studentId]; });
    (state.rounds || []).forEach(r => { if (r.studentId && idMap[r.studentId]) r.studentId = idMap[r.studentId]; });
    // 학생 id를 키로 쓰는 메모·표시: 서버 학생에게 이미 있으면 서버 것을 남기고, 없으면 옮겨 붙임
    ['teacherNotes', 'studentMemo', 'studentMemoRetest', 'studentDone', 'gradeOverrides', 'difficultyOverrides', 'reportHidden'].forEach(m => {
      const obj = state[m]; if (!obj) return;
      oldIds.forEach(o => { if (o in obj) { const n = idMap[o]; if (!(n in obj)) obj[n] = obj[o]; delete obj[o]; } });
    });
    // 교재 메모·숨김·AI 분석: 키가 "학생id|교재id…" 형식
    ['notes', 'hidden', 'ai'].forEach(m => {
      const obj = state.textbook && state.textbook[m]; if (!obj) return;
      Object.keys(obj).forEach(k => {
        const bar = k.indexOf('|'); const sid = bar === -1 ? k : k.slice(0, bar);
        if (!idMap[sid]) return;
        const nk = idMap[sid] + (bar === -1 ? '' : k.slice(bar));
        if (!(nk in obj)) obj[nk] = obj[k];
        delete obj[k];
      });
    });
    state.students = studs.filter(s => !(s.id in idMap)); // 이 컴퓨터의 중복 학생은 올리지 않고 버림 (서버 학생에 연결됨)
    return oldIds.length;
  }

  async function firstLink() {
    // 서버 데이터 전부 받기
    const { count } = await sb.from('records').select('collection', { count: 'exact', head: true });
    const serverEmpty = !count;
    const localFlat = flatten();
    const localKeys = Object.keys(localFlat);

    if (serverEmpty) {
      // 서버가 비어 있으면 이 컴퓨터의 데이터가 서버의 첫 데이터가 됨
      synced = {}; since = ''; saveSyncMeta();
      if (localKeys.length) { ready = true; await push(); ready = false; toast(`이 컴퓨터의 데이터 ${localKeys.length}개 항목을 서버에 올렸어요.`); }
      return;
    }
    // 서버에 이미 데이터가 있음 — 서버 데이터와 이 컴퓨터 데이터를 합집합으로 합침:
    // 서버에 없는 것은 서버에 올리고, 같은 항목이 겹치면 서버 것을 남김 (백업 파일은 내려받지 않음)
    synced = {}; since = '';
    await pull(true, true);
    const linked = linkSameNameStudents(); // 이름이 같은 학생은 서버 학생에 연결 (새로 만들지 않음)
    const h = hashes(flatten());
    const toUpload = Object.keys(h).filter(k => synced[k] !== h[k]).length; // 서버에 없어서 올릴 것들(onSession 끝에서 올라감)
    writeLocal();
    saveSyncMeta();
    if (localKeys.length) {
      toast((linked ? `이름이 같은 학생 ${linked}명은 서버의 학생에 연결했어요 (중복으로 만들지 않아요). ` : '') +
        (toUpload ? `이 컴퓨터에만 있던 데이터 ${toUpload}개 항목을 서버에 합쳐서 올려요.` : '이 컴퓨터의 데이터는 이미 서버에 모두 있어요.'));
    }
  }

  /* ---------- 로그인 화면 ---------- */

  function injectStyle() {
    if (document.getElementById('kmmsStyle')) return;
    const s = document.createElement('style');
    s.id = 'kmmsStyle';
    s.textContent = `
#kmmsGate{position:fixed;inset:0;z-index:99999;background:#f4f2ee;display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto;font-family:'Noto Sans KR',sans-serif}
#kmmsGate .kg-box{background:#fff;border:1px solid #d9d4ca;border-radius:14px;padding:28px 26px;width:100%;max-width:380px;box-shadow:0 8px 30px rgba(0,0,0,.08)}
#kmmsGate h1{font-size:19px;margin:0 0 4px;color:#222;letter-spacing:.3px}
#kmmsGate .kg-sub{color:#777;font-size:13px;margin:0 0 18px}
#kmmsGate label{display:block;font-size:12px;color:#555;margin:10px 0 4px}
#kmmsGate input{width:100%;box-sizing:border-box;padding:10px 11px;border:1px solid #cfc9bd;border-radius:8px;font-size:14px}
#kmmsGate button.kg-main{width:100%;margin-top:16px;padding:11px;border:0;border-radius:8px;background:#222;color:#fff;font-size:14px;font-weight:600;cursor:pointer}
#kmmsGate button.kg-link{background:none;border:0;color:#1f4e8c;font-size:13px;cursor:pointer;margin-top:12px;padding:0}
#kmmsGate .kg-msg{font-size:13px;margin-top:12px;color:#c8102e;white-space:pre-line}
#kmmsGate .kg-msg.ok{color:#1e7a3c}
body:not(.kmms-admin) .admin-only{display:none !important}
body.kmms-assistant #goElemBtn{display:none !important}
body.kmms-demo .tab-btn[data-tab="data"], body.kmms-demo #panel-data{display:none !important}
body.kmms-observer #scoreGridWrap,body.kmms-observer #quickWrongInput,body.kmms-observer #teacherNoteInput,body.kmms-observer .attitude-picker,body.kmms-observer #saveScoreBtn,body.kmms-observer #clearScoreBtn,body.kmms-observer #cancelScoreBtn,body.kmms-observer #saveRetestBtn,body.kmms-observer #aiAnalyzeBtn,body.kmms-observer #aiCommentBtn,body.kmms-observer #addTypeRowBtn,body.kmms-observer #stuSubmitBtn,body.kmms-observer #applyClassTeacherBtn,body.kmms-observer #rsParseBtn,body.kmms-observer #entPickBtn,body.kmms-observer #seedBtn,body.kmms-observer #saveApiKeyBtn,body.kmms-observer #tbAddBtn,body.kmms-observer #tbClearBtn,body.kmms-observer #tbParseBtn,body.kmms-observer #exportBtn,body.kmms-observer #exportRoundsBtn{opacity:.45;pointer-events:none}
body.kmms-observer .tab-btn[data-tab="data"],body.kmms-observer #panel-data{display:none !important}
#kmmsChip{position:fixed;right:10px;bottom:10px;z-index:9000;display:flex;gap:8px;align-items:center;background:rgba(255,255,255,.96);border:1px solid #d9d4ca;border-radius:20px;padding:5px 10px;font-size:12px;color:#444;box-shadow:0 2px 8px rgba(0,0,0,.1)}
#kmmsChip button{border:1px solid #cfc9bd;background:#fff;border-radius:12px;padding:2px 8px;font-size:12px;cursor:pointer}
#kmmsBanner{position:fixed;left:50%;transform:translateX(-50%);bottom:56px;z-index:9001;background:#222;color:#fff;border-radius:10px;padding:9px 14px;font-size:13px}
#kmmsBanner button{margin-left:8px;border:0;border-radius:6px;padding:3px 9px;cursor:pointer}
#kmmsHist{position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;padding:16px}
#kmmsHist .ka-box{background:#fff;border-radius:12px;padding:20px;width:100%;max-width:820px;max-height:86vh;overflow:auto}
#kmmsHist table{width:100%;border-collapse:collapse;font-size:13px}
#kmmsHist th,#kmmsHist td{border-bottom:1px solid #eee;padding:7px 6px;text-align:left;vertical-align:top}
#kmmsHist button{font-size:12px;padding:4px 8px;cursor:pointer}
#kmmsAdmin{position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;padding:16px}
#kmmsAdmin .ka-box{background:#fff;border-radius:12px;padding:20px;width:100%;max-width:720px;max-height:86vh;overflow:auto}
#kmmsAdmin table{width:100%;border-collapse:collapse;font-size:13px}
#kmmsAdmin th,#kmmsAdmin td{border-bottom:1px solid #eee;padding:7px 6px;text-align:left}
#kmmsAdmin button{border:1px solid #cfc9bd;background:#fff;border-radius:6px;padding:3px 8px;font-size:12px;cursor:pointer;margin-right:4px}
`;
    document.head.appendChild(s);
  }

  function gate(html) {
    injectStyle();
    let g = document.getElementById('kmmsGate');
    if (!g) { g = document.createElement('div'); g.id = 'kmmsGate'; document.body.appendChild(g); }
    g.innerHTML = `<div class="kg-box">${html}</div>`;
    return g;
  }
  function closeGate() { const g = document.getElementById('kmmsGate'); if (g) g.remove(); }

  function showLogin(mode, msg, ok) {
    const signup = mode === 'signup';
    const g = gate(`
      <h1>KMMS</h1>
      <p class="kg-sub" style="margin-top:-2px;font-weight:600;color:#222">(KASTLE MATH MANAGEMENT SYSTEM)</p>
      <p class="kg-sub">${signup ? '선생님 계정 만들기 (원장 승인 후 사용 가능)' : '선생님 로그인'}</p>
      ${signup ? '<label>이름 (예: 차성빈)</label><input id="kgName" autocomplete="name">' : ''}
      <label>아이디</label><input id="kgEmail" type="text" autocomplete="username" autocapitalize="none" spellcheck="false">
      <label>비밀번호${signup ? ' (6자 이상)' : ''}</label><input id="kgPw" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}">
      <button type="button" class="kg-main" id="kgGo">${signup ? '계정 만들기' : '로그인'}</button>
      <div class="kg-msg ${ok ? 'ok' : ''}" id="kgMsg">${esc(msg || '')}</div>
      ${signup ? '<button type="button" class="kg-link" id="kgSwitch">로그인으로 돌아가기</button>' : '<p class="kg-sub" style="margin:14px 0 0">계정이 없으면 원장님께 요청하세요.</p><button type="button" class="kg-link" id="kgGuest" style="display:block;margin-top:6px">guest로 둘러보기 (비밀번호 없음 · 가짜 데이터)</button>'}`);
    const go = async () => {
      const rawId = g.querySelector('#kgEmail').value.trim();
      const email = toLoginEmail(rawId);
      const pw = g.querySelector('#kgPw').value;
      const name = signup ? g.querySelector('#kgName').value.trim() : '';
      const m = g.querySelector('#kgMsg');
      m.className = 'kg-msg'; m.textContent = '';
      if (!rawId || !pw) { m.textContent = '아이디와 비밀번호를 입력해주세요.'; return; }
      if (!email) { m.textContent = '아이디는 영문·숫자로만 입력해주세요. (예: lucas)'; return; }
      if (signup && !name) { m.textContent = '이름을 입력해주세요.'; return; }
      g.querySelector('#kgGo').disabled = true;
      try {
        if (signup) {
          const { data, error } = await sb.auth.signUp({ email, password: pw, options: { data: { name } } });
          if (error) throw error;
          if (!data.session) { showLogin('login', '가입 확인 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인하세요.\n그 다음 원장님이 승인하면 사용할 수 있어요.', true); return; }
        } else {
          const { error } = await sb.auth.signInWithPassword({ email, password: pw });
          if (error) throw error;
        }
      } catch (e) {
        m.textContent = friendlyAuthError(e);
        g.querySelector('#kgGo').disabled = false;
      }
    };
    g.querySelector('#kgGo').onclick = go;
    g.querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }));
    const sw = g.querySelector('#kgSwitch');
    if (sw) sw.onclick = () => showLogin('login');
    const gb = g.querySelector('#kgGuest');
    if (gb) gb.onclick = () => enterDemo();
  }

  // 아이디만 입력하면 뒤에 내부용 주소를 붙여 로그인 계정(이메일 형식)으로 씀. 이메일을 그대로 입력해도 됨.
  const ID_DOMAIN = '@kastlemath.local';
  function toLoginEmail(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (s.includes('@')) return s;
    return /^[A-Za-z0-9._-]+$/.test(s) ? s.toLowerCase() + ID_DOMAIN : '';
  }
  const shownId = email => String(email || '').endsWith(ID_DOMAIN) ? email.slice(0, -ID_DOMAIN.length) : email;

  function friendlyAuthError(e) {
    const m = String((e && e.message) || e);
    if (/Invalid login credentials/i.test(m)) return '아이디 또는 비밀번호가 맞지 않아요.';
    if (/Email not confirmed/i.test(m)) return '가입 확인 메일의 링크를 먼저 눌러주세요.';
    if (/already registered/i.test(m)) return '이미 가입된 이메일이에요. 로그인해주세요.';
    if (/Password should be/i.test(m)) return '비밀번호는 6자 이상으로 해주세요.';
    if (/rate limit/i.test(m)) return '잠시 후 다시 시도해주세요. (요청이 너무 많아요)';
    return '문제가 생겼어요: ' + m;
  }

  function showWaiting() {
    const g = gate(`
      <h1>승인 대기 중</h1>
      <p class="kg-sub">${esc(staff.name || shownId(staff.email))} 계정은 아직 원장님 승인 전이에요.<br>승인되면 바로 사용할 수 있어요.</p>
      <button type="button" class="kg-main" id="kgRecheck">승인 여부 다시 확인</button>
      <button type="button" class="kg-link" id="kgOut">로그아웃</button>`);
    g.querySelector('#kgRecheck').onclick = () => onSession(session);
    g.querySelector('#kgOut').onclick = logout;
  }

  /* ---------- 세션 / 시작 ---------- */

  async function loadStaff() {
    const { data, error } = await sb.from('staff').select('*').eq('user_id', session.user.id).maybeSingle();
    if (error) throw error;
    return data;
  }

  async function onSession(s) {
    if (demoMode) return; // 체험 모드 중에는 로그인 상태 변화를 무시
    session = s;
    ready = false;
    clearInterval(pollTimer);
    if (!session) { staff = null; renderChip(); showLogin('login'); return; }
    try {
      staff = await loadStaff();
      if (!staff) { // 가입 직후 반영 지연
        await new Promise(r => setTimeout(r, 800));
        staff = await loadStaff();
      }
    } catch (e) {
      gate(`<h1>연결 실패</h1><p class="kg-sub">서버에 연결하지 못했어요. 인터넷을 확인하고 새로고침해주세요.</p>`);
      return;
    }
    if (!staff || !staff.approved) { renderChip(); showWaiting(); return; }

    gate('<h1>데이터 불러오는 중…</h1><p class="kg-sub">잠시만 기다려주세요.</p>');
    try {
      const had = loadSyncMeta();
      if (!had) await firstLink(); else await pull(false);
      ready = true;
      closeGate();
      document.body.classList.toggle('kmms-admin', staff.role === 'admin'); // 관리자만 보이는 메뉴(백업·초기화 등)
      document.body.classList.toggle('kmms-observer', isObserver());       // 읽기 전용(observer) 계정: 쓰기 버튼 막힘
      if (isObserver()) { try { localStorage.removeItem(CURRENT_TEACHER_KEY); } catch (e) {} }   // 이 브라우저에 남은 다른 선생님 선택을 지워 전체 학생이 보이게 함
      setStatus('저장됨');
      // 담당 선생님은 로그인한 선생님으로 고정 (선택칸에서 바꿀 수 없음)
      if (typeof refreshTeacherSelects === 'function') refreshTeacherSelects();
      if (typeof renderAll === 'function') renderAll();
      pollTimer = setInterval(poll, POLL_MS);
      if (isObserver()) { setStatus('읽기 전용'); return; }   // 관찰자는 출력 담당·재시험지 연결 복구·서버 쓰기 작업을 하지 않음
      clearInterval(window.__kmmsHostTimer); window.__kmmsHostTimer = setInterval(printHostTick, 6000);
      // 원장 PC는 열면 바로, 방희진 PC는 출력 담당이 아무도 없을 때(원장 PC가 꺼짐·체크 해제) 대신 자동으로 켜짐 — 15초마다 확인
      clearInterval(window.__kmmsAutoHostTimer); window.__kmmsAutoHostTimer = setInterval(() => { if (ready && !isPrintHost()) autoPrintHost().catch(() => {}); }, 15000);
      schedulePush(); // 시작 전에 생긴 로컬 변경(공용 시험지 반영 등) 올리기
      setTimeout(() => { autoPrintHost().catch(e => console.warn('auto print host failed', e)); }, 2000);   // 원장 PC는 열면 바로 출력 담당
      setTimeout(() => { healRetestFiles().catch(e => console.warn('heal failed', e)); }, 2500);   // 끊어진 재시험지 연결 되찾기
      setTimeout(() => { backfillEntranceDates().catch(e => console.warn('entrance date backfill failed', e)); }, 3000);   // 입학테스트 채점 날짜 채우기
    } catch (e) {
      console.error(e);
      gate(`<h1>불러오기 실패</h1><p class="kg-sub">${esc(e.message || e)}</p><button type="button" class="kg-main" onclick="location.reload()">새로고침</button>`);
    }
  }

  async function logout() {
    try {
      if (ready && pendingChanges) { clearTimeout(pushTimer); await push(); }
    } catch (e) {}
    ready = false;
    try { await sb.auth.signOut(); } catch (e) {}
    // 공용 컴퓨터에 학생 정보가 남지 않게 이 컴퓨터의 저장본 삭제
    try { await Promise.all([appStore.removeItem(STORAGE_KEY), appStore.removeItem(LS_SYNC)]); } catch (e) {}
    location.reload();
  }

  /* ---------- 계정 관리(관리자) ---------- */

  async function openAdminPanel() {
    let wrap = document.getElementById('kmmsAdmin');
    if (wrap) wrap.remove();
    wrap = document.createElement('div');
    wrap.id = 'kmmsAdmin';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    const draw = async () => {
      const { data, error } = await sb.from('staff').select('*').order('created_at');
      if (error) { wrap.innerHTML = `<div class="ka-box">불러오지 못했어요: ${esc(error.message)}</div>`; return; }
      const rows = data.map(s => `
        <tr>
          <td>${esc(s.name || '(이름 없음)')}</td>
          <td>${esc(shownId(s.email))}</td>
          <td>${s.role === 'admin' ? '관리자' : s.role === 'observer' ? '읽기 전용' : '선생님'}</td>
          <td>${s.approved ? '승인됨' : '<b style="color:#c8102e">승인 대기</b>'}</td>
          <td>${s.user_id === session.user.id ? '(나)' : `
            <button data-a="${s.approved ? 'unapprove' : 'approve'}" data-id="${s.user_id}">${s.approved ? '승인 취소' : '승인'}</button>
            <button data-a="${s.role === 'admin' ? 'teacher' : 'admin'}" data-id="${s.user_id}">${s.role === 'admin' ? '관리자 해제' : '관리자로'}</button>
            <button data-a="rename" data-id="${s.user_id}" data-name="${esc(s.name)}">이름 수정</button>
            <button data-a="remove" data-id="${s.user_id}">삭제</button>`}</td>
        </tr>`).join('');
      wrap.innerHTML = `<div class="ka-box"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:16px">계정 관리</b><button id="kaClose">닫기</button></div>
        <table><thead><tr><th>이름</th><th>이메일</th><th>권한</th><th>상태</th><th></th></tr></thead><tbody>${rows}</tbody></table>
        <p style="font-size:12px;color:#777;margin-top:10px">새로 가입한 선생님은 여기서 "승인"해야 데이터가 보여요.</p></div>`;
      wrap.querySelector('#kaClose').onclick = () => wrap.remove();
      wrap.querySelectorAll('button[data-a]').forEach(b => b.onclick = async () => {
        const id = b.dataset.id, a = b.dataset.a;
        let res;
        if (a === 'approve') res = await sb.from('staff').update({ approved: true }).eq('user_id', id);
        else if (a === 'unapprove') res = await sb.from('staff').update({ approved: false }).eq('user_id', id);
        else if (a === 'admin') res = await sb.from('staff').update({ role: 'admin' }).eq('user_id', id);
        else if (a === 'teacher') res = await sb.from('staff').update({ role: 'teacher' }).eq('user_id', id);
        else if (a === 'rename') { const nm = prompt('선생님 이름 (예: 문태민)', b.dataset.name || ''); if (nm == null) return; res = await sb.from('staff').update({ name: nm.trim() }).eq('user_id', id); }
        else if (a === 'remove') { if (!confirm('이 계정을 목록에서 삭제할까요? (로그인 계정 자체는 Supabase에서 따로 지워야 완전히 없어져요)')) return; res = await sb.from('staff').delete().eq('user_id', id); }
        if (res && res.error) { toast('실패: ' + res.error.message); return; }
        draw();
      });
    };
    draw();
  }

  /* ---------- 시험지 PDF (비공개 저장소) ---------- */

  // 사진(이미지)으로 올라온 시험지는 PDF 한 장으로 바꿔서 보관. PDF는 그대로.
  async function toPdfBlob(file) {
    if (/^data:image\//.test(file.dataUrl || '') && window.jspdf) {
      try {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = file.dataUrl; });
        const scale = Math.min(1, 3000 / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * scale); cv.height = Math.round(img.naturalHeight * scale);
        const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
        const w = 210, h = Math.round((210 * cv.height / cv.width) * 100) / 100;
        const pdf = new window.jspdf.jsPDF({ unit: 'mm', orientation: h >= w ? 'portrait' : 'landscape', format: [Math.min(w, h), Math.max(w, h)] });
        pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h);
        return { blob: pdf.output('blob'), ext: 'pdf' };
      } catch (e) { console.warn('image to pdf failed', e); }
    }
    const blob = await (await fetch(file.dataUrl)).blob();
    return { blob, ext: (file.name.match(/\.([A-Za-z0-9]+)$/) || [, 'bin'])[1].toLowerCase() };
  }

  // 분석을 요청하며 올린 시험지를 바로 보관함(requests/)에 저장하고 목록(examUploads)에 남김. 회차를 저장하면 그 회차에 연결됨.
  async function stageExam(file) {
    if (isObserver()) { observerBlocked('시험지 업로드'); return null; }
    if (!ready || !file || !file.dataUrl) return null;
    try {
      const { blob, ext } = await toPdfBlob(file);
      const path = `requests/${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await sb.storage.from('exams').upload(path, blob, { contentType: blob.type || undefined, upsert: false });
      if (error) throw error;
      const rec = { id: 'eu_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: file.name, path, by: (staff && (staff.name || shownId(staff.email))) || '', at: Date.now(), roundId: '' };
      if (!Array.isArray(state.examUploads)) state.examUploads = [];
      state.examUploads.push(rec);
      saveState();
      renderUploads();
      return rec;
    } catch (e) {
      console.warn('stage failed', e);
      return null;
    }
  }
  function attachStaged(round, rec) {
    round.examPath = rec.path; round.examName = rec.name; round.examBy = rec.by || ''; round.examAt = rec.at || Date.now();
    const u = (state.examUploads || []).find(x => x.id === rec.id);
    if (u) u.roundId = round.id;
    saveState();
    refreshAfterFile();
  }

  async function uploadExam(round, file) {
    // file: { name, dataUrl } — 시험지 파일을 비공개 저장소에 올림 (사진은 PDF로 바꿔서)
    if (demoMode) { toast('체험(guest) 모드에서는 시험지를 올릴 수 없어요.'); return false; }
    if (isObserver()) return observerBlocked('시험지 업로드');
    if (!ready || !round || !file || !file.dataUrl) return false;
    try {
      if (typeof confirmFileGrade === 'function' && !(await confirmFileGrade(round, file))) return false;
      const { blob, ext } = await toPdfBlob(file);
      const path = `rounds/${round.id}/${Date.now()}.${ext}`;
      const { error } = await sb.storage.from('exams').upload(path, blob, { contentType: blob.type || undefined, upsert: false });
      if (error) throw error;
      const old = round.examPath;
      round.examPath = path;
      round.examName = file.name;
      round.examBy = (staff && (staff.name || shownId(staff.email))) || ''; round.examAt = Date.now();   // 누가 언제 올렸는지
      if (old) { delete round.mainInfo; delete round.examRange; delete round.mainInfoTried; delete round.diffRepairTried; }   // 교체한 시험지 기준으로 다시 읽게 함
      if (old) { delete bufCache[old]; sb.storage.from('exams').remove([old]).catch(() => {}); }
      saveState();
      toast('시험지를 서버에 안전하게 올렸어요.');
      refreshAfterFile();
      return true;
    } catch (e) {
      console.warn('exam upload failed', e);
      toast('시험지 서버 업로드 실패: ' + (e.message || e));
      return false;
    }
  }

  // 시험지 탭 안에서 바로 보여줌: 비공개 저장소에서 파일을 받아(로그인 권한으로) 화면에 띄움
  const examUrls = {};   // 경로 -> blob 주소 (같은 시험지는 다시 받지 않음)
  let viewingUrl = '';
  function viewExam(roundId) {
    const r = state.rounds.find(x => x.id === roundId);
    if (!r || !r.examPath) return;
    return viewPath(r.examPath, r.title || r.examName || '');
  }
  async function viewPath(path, title) {
    const card = document.getElementById('examViewerCard');
    if (!card || !path) return;
    const body = document.getElementById('examViewerBody');
    document.getElementById('examViewerTitle').textContent = '시험지 보기 · ' + title;
    card.style.display = '';
    body.innerHTML = '<div class="field-hint">시험지를 불러오는 중…</div>';
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      let url = examUrls[path];
      if (!url) {
        const { data, error } = await sb.storage.from('exams').download(path);
        if (error) throw error;
        const isPdf = /\.pdf$/i.test(path);
        url = URL.createObjectURL(isPdf ? new Blob([data], { type: 'application/pdf' }) : data);
        examUrls[path] = url;
      }
      viewingUrl = url;
      body.innerHTML = /\.pdf$/i.test(path)
        ? `<iframe src="${url}" title="시험지" style="width:100%; height:80vh; border:1px solid var(--border); border-radius:2px;"></iframe>`
        : `<img src="${url}" alt="시험지" style="max-width:100%; border:1px solid var(--border);">`;
    } catch (e) {
      body.innerHTML = `<div class="field-hint">시험지를 열지 못했어요: ${esc(e.message || e)}</div>`;
    }
  }
  // 분석 요청으로 올라왔지만 아직 회차에 연결되지 않은 시험지 목록
  function renderUploads() {
    const card = document.getElementById('examUploadsCard');
    const list = document.getElementById('examUploadsList');
    if (!card || !list) return;
    const items = (state.examUploads || []).filter(u => !u.roundId).sort((a, b) => b.at - a.at);
    if (!items.length) { card.style.display = 'none'; return; }
    card.style.display = '';
    list.innerHTML = items.map(u => {
      const d = new Date(u.at);
      const when = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      return `<div class="inline-form" style="margin-bottom:6px;"><span>${esc(u.name)}</span><span class="field-hint">${esc(u.by || '')} · ${when}</span><a href="#" data-upload-open="${esc(u.id)}">시험지 보기</a></div>`;
    }).join('');
  }
  function closeExamViewer() {
    const card = document.getElementById('examViewerCard');
    if (card) card.style.display = 'none';
    const body = document.getElementById('examViewerBody');
    if (body) body.innerHTML = '';
    viewingUrl = '';
  }

  // 시험지·재시험지 파일이 올라가거나 지워지면, 어느 화면(채점 입력 · 재시험 · 시험지 탭)에서 했든 모든 화면을 다시 그림
  function refreshAfterFile() {
    if (typeof refreshAfterFileChange === 'function') { refreshAfterFileChange(); return; }
    if (typeof renderRounds === 'function') renderRounds();
    if (typeof renderScoreTab === 'function') renderScoreTab();
  }

  // 예전 버그(공용 회차를 불러올 때 재시험지 연결 정보가 지워짐)로 연결이 끊긴 재시험지를 되찾음:
  // 서버 저장소에는 파일이 그대로 남아 있으므로, 최근 회차 중 재시험지가 없는 것은 저장소 폴더(retests/<회차id>/)를 살펴
  // 가장 최근에 올린 파일을 다시 연결함. 로그인 후 한 번만 조용히 실행
  async function healRetestFiles() {
    if (!ready || demoMode || !sb) return 0;
    const since = new Date(Date.now() - 75 * 86400000).toISOString().slice(0, 10);
    const targets = (state.rounds || []).filter(r => !r.retestPath && !r.individual && (r.date || '') >= since);
    let fixed = 0;
    const one = async r => {
      try {
        const { data, error } = await sb.storage.from('exams').list('retests/' + r.id, { limit: 100 });
        if (error || !data || !data.length) return;
        const latest = prefix => data.filter(f => f.name.startsWith(prefix + '_')).sort((a, b) => (parseInt(b.name.split('_')[1], 10) || 0) - (parseInt(a.name.split('_')[1], 10) || 0))[0];
        const rt = latest('retest');
        if (rt) { r.retestPath = `retests/${r.id}/${rt.name}`; r.retestName = r.retestName || '재시험지'; fixed++; }
        const ra = latest('retestAns');
        if (ra && !r.retestAnsPath) { r.retestAnsPath = `retests/${r.id}/${ra.name}`; r.retestAnsName = r.retestAnsName || '빠른정답'; }
      } catch (e) { /* 폴더가 없거나 권한이 없으면 건너뜀 */ }
    };
    for (let i = 0; i < targets.length; i += 4) await Promise.all(targets.slice(i, i + 4).map(one));
    if (fixed) {
      saveState();
      refreshAfterFile();
      toast(`올려 두셨던 재시험지 ${fixed}개를 다시 연결했어요.`);
    }
    try { if (typeof reconcileRetestTyped === 'function') await reconcileRetestTyped(); } catch (e) { console.warn(e); }
    return fixed;
  }

  // 이미 만든 회차에 시험지(PDF·이미지)를 올리거나 교체
  const MAX_EXAM_UPLOAD = 20 * 1024 * 1024;
  // 재시험지(retest) · 재시험 빠른정답(retestAns)도 같은 방식으로 회차에 붙임
  const AUX_FIELDS = { retest: ['retestPath', 'retestName'], retestAns: ['retestAnsPath', 'retestAnsName'] };
  async function uploadAux(round, kind, file) {
    if (demoMode) { toast('체험(guest) 모드에서는 올릴 수 없어요.'); return false; }
    if (isObserver()) return observerBlocked('업로드');
    const f = AUX_FIELDS[kind];
    if (!ready || !round || !f || !file || !file.dataUrl) return false;
    try {
      // 재시험지는 올리기 전에 고른 회차와 유형이 맞는지 확인하고, 더 잘 맞는 시험지가 있으면 선생님께 물어봄 (app.js checkRetestMatch)
      if (typeof confirmFileGrade === 'function' && !(await confirmFileGrade(round, file))) return false;   // 파일 이름의 학년이 시험지 학년과 다르면 물어봄
      if (kind === 'retest' && !file.__answersOk && typeof confirmRetestAnswers === 'function' && !(await confirmRetestAnswers(file))) return false;   // 빠른정답이 없으면 알려 주고 올릴지 물어봄
      window.__lastRetestInfo = file.__matched ? window.__lastRetestInfo : null;
      if (kind === 'retest' && !file.__matched && typeof checkRetestMatch === 'function') {
        const r2 = await checkRetestMatch(round, file);
        if (!r2) return false;
        round = r2;
      }
      const { blob, ext } = await toPdfBlob(file);
      const path = `retests/${round.id}/${kind}_${Date.now()}.${ext}`;
      const { error } = await sb.storage.from('exams').upload(path, blob, { contentType: blob.type || undefined, upsert: false });
      if (error) throw error;
      const old = round[f[0]];
      round[f[0]] = path; round[f[1]] = file.name;
      round[f[0].replace('Path', 'By')] = (staff && (staff.name || shownId(staff.email))) || ''; round[f[0].replace('Path', 'At')] = Date.now();   // 누가 언제 올렸는지
      if (kind === 'retest') {
        // 재시험지를 새 파일로 교체하면 예전 재시험지 기준의 정보가 남지 않게 함 (빠른정답은 새 파일 맨 뒤 쪽을 씀)
        if (window.__lastRetestInfo) { round.retestInfo = window.__lastRetestInfo; window.__lastRetestInfo = null; }   // 읽어 둔 제목·범위·유형표 (나중에 같은 시험 찾기에 씀)
        else if (old) delete round.retestInfo;
        if (round.retestAnsPath) { const oldAns = round.retestAnsPath; delete round.retestAnsPath; delete round.retestAnsName; delete bufCache[oldAns]; sb.storage.from('exams').remove([oldAns]).catch(() => {}); }
      }
      delete bufCache[old];
      if (old) sb.storage.from('exams').remove([old]).catch(() => {});
      saveState();
      toast((kind === 'retest' ? '재시험지' : '재시험 빠른정답') + '를 서버에 올렸어요.');
      refreshAfterFile();
      return true;
    } catch (e) {
      console.warn('aux upload failed', e);
      toast('업로드 실패: ' + (e.message || e));
      return false;
    }
  }
  // 잘못 올린 본시험지(main) · 재시험지(retest) 파일을 지움 — 저장소 파일을 지우고 회차에서 연결을 끊음 (다시 올릴 수 있음)
  async function deleteFile(round, kind) {
    if (demoMode) { toast('체험(guest) 모드에서는 지울 수 없어요.'); return false; }
    if (isObserver()) return observerBlocked('삭제');
    const f = kind === 'main' ? ['examPath', 'examName'] : AUX_FIELDS[kind];
    if (!ready || !round || !f || !round[f[0]]) return false;
    const path = round[f[0]];
    try {
      const { error } = await sb.storage.from('exams').remove([path]);
      if (error) console.warn('exam remove failed', error);
    } catch (e) { console.warn('exam remove failed', e); }
    delete bufCache[path];
    delete round[f[0]]; delete round[f[1]]; delete round[f[0].replace('Path', 'By')]; delete round[f[0].replace('Path', 'At')];
    saveState();
    // 재시험지만 가진 임시 회차는 파일이 없어지면 회차째로 정리
    if (round.retestOnly && !round.retestPath) state.rounds = state.rounds.filter(x => x.id !== round.id);
    saveState();
    toast((kind === 'main' ? '본시험지' : '재시험지') + ' 파일을 삭제했어요.');
    refreshAfterFile();
    return true;
  }
  // 저장소 파일을 받아서 ArrayBuffer로 돌려줌 (재시험지 생성용, 같은 파일은 다시 받지 않음)
  const bufCache = {};
  async function fetchBuf(path) {
    if (!ready || !path) return null;
    if (bufCache[path]) return bufCache[path];
    const { data, error } = await sb.storage.from('exams').download(path);
    if (error) throw error;
    return (bufCache[path] = await data.arrayBuffer());
  }
  // 파일을 끌어다 놓아도 바로 올라가게: 올리기 버튼이 들어 있는 칸(.ws-row, .drop-part)이 놓는 자리
  const dropTarget = e => {
    if (e.target.closest && e.target.closest('#weeklyStatusCard')) return null;   // 채점 입력 현황판은 app.js가 팝업으로 처리
    const el = e.target.closest ? e.target.closest('.ws-row, .drop-part') : null;
    return el && el.querySelector('[data-exam-upload]') ? el : null;
  };
  document.addEventListener('dragover', e => {
    const el = dropTarget(e);
    if (el && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); el.classList.add('drop-hot'); }
  });
  document.addEventListener('dragleave', e => { const el = dropTarget(e); if (el) el.classList.remove('drop-hot'); });
  document.addEventListener('drop', e => {
    const el = dropTarget(e);
    if (!el) return;
    e.preventDefault(); el.classList.remove('drop-hot');
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    const b = el.querySelector('[data-exam-upload]');
    if (f && b) pickExamFile(b.dataset.examUpload, b.dataset.kind, f);
  });
  function pickExamFile(roundId, kind, dropped) {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/pdf,image/*';
    input.onchange = () => {
      const f = dropped || input.files[0];
      if (!f) return;
      if (!/^(application\/pdf|image\/)/.test(f.type)) { toast('PDF나 사진 파일만 올릴 수 있어요.'); return; }
      if (f.size > MAX_EXAM_UPLOAD) { toast(`파일이 너무 커요 (${(f.size / 1024 / 1024).toFixed(1)}MB). 20MB 이하로 올려주세요.`); return; }
      const fr = new FileReader();
      fr.onload = async () => {
        const r = state.rounds.find(x => x.id === roundId);
        if (!r) return;
        if (kind && AUX_FIELDS[kind]) { toast('올리는 중…'); await uploadAux(r, kind, { name: f.name, dataUrl: fr.result }); return; }
        toast('시험지를 올리는 중…');
        if (await uploadExam(r, { name: f.name, dataUrl: fr.result })) viewExam(roundId);
      };
      fr.readAsDataURL(f);
    };
    if (dropped) input.onchange(); else input.click();
  }

  document.addEventListener('click', e => {
    const t = e.target.closest ? e.target : null;
    if (!t) return;
    // 채점 입력 현황판에서 '보기'를 누르면 viewer가 있는 시험지 탭으로 넘어가서 바로 보여줌
    if (t.closest('#weeklyStatusCard, #panel-entstatus, #elemStatusCard') && t.closest('[data-exam-open], [data-aux-open], [data-upload-open]')) {
      const tb = document.querySelector('.tab-btn[data-tab="rounds"]'); if (tb) tb.click();
    }
    const a = t.closest('[data-exam-open]');
    if (a) { e.preventDefault(); viewExam(a.dataset.examOpen); return; }
    const u = t.closest('[data-exam-upload]');
    if (u) { e.preventDefault(); pickExamFile(u.dataset.examUpload, u.dataset.kind); return; }
    const av = t.closest('[data-aux-open]');
    if (av) {
      e.preventDefault();
      const r = state.rounds.find(x => x.id === av.dataset.auxOpen);
      const f = r && AUX_FIELDS[av.dataset.kind];
      if (f && r[f[0]]) viewPath(r[f[0]], (r.title || '') + (av.dataset.kind === 'retest' ? ' · 재시험지' : ' · 재시험 정답'));
      return;
    }
    const up = t.closest('[data-upload-open]');
    if (up) {
      e.preventDefault();
      const rec = (state.examUploads || []).find(x => x.id === up.dataset.uploadOpen);
      if (rec) viewPath(rec.path, rec.name);
      return;
    }
    if (t.closest('#examViewerClose')) { closeExamViewer(); return; }
    if (t.closest('#examViewerNewTab')) { if (viewingUrl) window.open(viewingUrl, '_blank'); }
  });

  /* ---------- guest 체험 모드 (모든 데이터가 가짜, 서버·GitHub·AI에 아무것도 보내지 않음) ---------- */

  // 가짜 학생·채점 기록·재시험·코멘트를 만듦. 시험지 회차(유형·단원)는 이미 GitHub에 공개된 공용 파일(rounds-shared.json)을 씀.
  // 체험 모드용 가짜 선생님 10명 (실제 선생님 이름은 하나도 쓰지 않음). 원장 권한 = director
  const DEMO_TEACHERS = {
    director: '이순신',
    options: ['이순신', '강감찬', '을지문덕', '김유신', '허준', '정약용', '장영실', '신사임당', '안중근', '윤동주'],
    elementary: ['김유신', '허준'],
    english: { '이순신': 'Leo', '강감찬': 'Ken', '을지문덕': 'Ben', '김유신': 'Kim', '허준': 'Joon', '정약용': 'Dan', '장영실': 'Jay', '신사임당': 'Sara', '안중근': 'Max', '윤동주': 'Dong' },
    classMap: {
      'MM1-BETA': '강감찬', 'TM1-GAMMA': '강감찬', 'MM2-GAMMA': '을지문덕', 'TM2-GAMMA': '을지문덕',
      'MP-INDV1': '김유신', 'TP-INDV1': '김유신', 'MP-INDV2': '허준', 'TP-INDV2': '허준',
      'MH1-GAMMA': '정약용', 'TH1-BETA': '정약용', 'MM3-BETA': '장영실', 'TM3-GAMMA': '장영실',
      'MH2-GAMMA': '신사임당', 'TH2-BETA': '신사임당', 'MH2-ALPHA': '이순신', 'TH1-ALPHA': '이순신', 'SH2-ALPHA': '이순신',
      'MH3-정시': '안중근', 'SH2-기하': '윤동주',
    },
  };
  async function buildDemoState() {
    let shared = [];
    try { shared = await (await fetch('rounds-shared.json', { cache: 'no-store' })).json(); } catch (e) { /* 파일이 없으면 회차 없이 시작 */ }
    const rounds = (Array.isArray(shared) ? shared : []).filter(r => !r.individual && !/입학/.test(r.title || '')).map(r => {
      const { examFile, studentId, examPath, examName, hintName, studentName, ...rest } = r;
      return rest;
    });
    let seed = 20261021;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const pickN = (total, n) => { const s = new Set(); while (s.size < Math.min(n, total)) s.add(1 + Math.floor(rnd() * total)); return [...s].sort((a, b) => a - b); };
    // 이름은 전부 옛이야기 속 인물(가상). 반·담당 선생님은 실제 앱 목록과 같은 형식
    // 담당 선생님은 DEMO_TEACHERS.classMap(반 → 가짜 선생님)으로 정해짐
    const people = [
      ['홍길동', '고1', 'TH1-BETA', '가상고'], ['성춘향', '고1', 'MH1-GAMMA', '가상고'], ['이몽룡', '고1', 'TH1-ALPHA', '가상고'],
      ['임꺽정', '고2', 'MH2-ALPHA', '가상고'], ['장보고', '고2', 'MH2-GAMMA', '가상고'], ['유관순', '고2', 'TH2-BETA', '가상고'],
      ['안창호', '고3', 'MH3-정시', '가상고'], ['김구', '고2', 'SH2-기하', '가상고'],
      ['심청', '중3', 'MM3-BETA', '가상중'], ['변학도', '중3', 'TM3-GAMMA', '가상중'],
      ['흥부', '중2', 'MM2-GAMMA', '가상중'], ['놀부', '중2', 'TM2-GAMMA', '가상중'],
      ['콩쥐', '중1', 'MM1-BETA', '가상중'], ['팥쥐', '중1', 'TM1-GAMMA', '가상중'],
      ['서희', '초5', 'MP-INDV1', '가상초'], ['박문수', '초6', 'MP-INDV2', '가상초'],
    ];
    const students = people.map((p, i) => ({ id: 'demo_s' + (i + 1), name: p[0], grade: p[1], class: p[2], teacher: DEMO_TEACHERS.classMap[p[2]] || DEMO_TEACHERS.director, school: p[3] }));
    const results = [], retests = [], teacherNotes = {}, studentDone = {}, tbResults = [];
    let n = 0;
    students.forEach((s, si) => {
      rounds.filter(r => r.grade === s.grade).forEach(r => {
        const wrong = pickN(r.total || 30, 2 + Math.floor(rnd() * 9));
        results.push({ id: 'demo_r' + (++n), studentId: s.id, roundId: r.id, wrong });
        if (rnd() < 0.4) {
          const still = wrong.filter(() => rnd() < 0.4);
          const d = new Date(r.date + 'T00:00:00'); d.setDate(d.getDate() + 3);
          retests.push({ id: 'demo_t' + n, studentId: s.id, roundId: r.id, date: d.toISOString().slice(0, 10), stillWrong: still });
        }
      });
      if (si % 3 === 0) teacherNotes[s.id] = `${s.name} 학생은 이번 기간 꾸준히 문제를 풀어 왔고, 틀린 문항을 스스로 다시 확인하는 습관이 생기고 있습니다. (체험용 가짜 코멘트)`;
      if (si < 2) studentDone[s.id] = true;
      const book = (typeof TB_BOOKS !== 'undefined' ? TB_BOOKS : []).find(b => b.grade === s.grade);
      if (book && si % 2 === 0) {
        const all = book.types.flatMap(t => t.problems || []);
        if (all.length) {
          const wrong = []; for (let k = 0; k < 10; k++) wrong.push(all[Math.floor(rnd() * all.length)]);
          tbResults.push({ id: 'demo_b' + si, studentId: s.id, bookId: book.id, wrong: [...new Set(wrong)].sort((a, b) => a - b) });
        }
      }
    });
    return {
      students, rounds, results, retests, teacherNotes, gradeOverrides: {}, difficultyOverrides: {}, reportHidden: {},
      textbook: { books: [], results: tbResults, notes: {}, hidden: {}, ai: {} },
      sharedRoundIds: [], studentDone, studentMemo: {}, studentMemoRetest: {}, reportLog: [], examUploads: [],
    };
  }

  async function enterDemo() {
    demoMode = true; ready = false; staff = null; session = null;
    clearTimeout(pushTimer); clearInterval(pollTimer);
    const box = document.querySelector('#kmmsGate .kg-box');
    if (box) box.innerHTML = '<h1>체험 화면 준비 중…</h1><p class="kg-sub">가짜 데이터를 만들고 있어요.</p>';
    if (typeof applyDemoTeachers === 'function') applyDemoTeachers(DEMO_TEACHERS);
    state = await buildDemoState(); // 이 컴퓨터에 저장된 실제 데이터 대신 가짜 데이터로 바꿔 끼움 (저장은 하지 않음)
    document.body.classList.remove('kmms-admin');
    document.body.classList.add('kmms-demo');
    closeGate();
    renderChip();
    if (typeof refreshTeacherSelects === 'function') refreshTeacherSelects();
    if (typeof renderAll === 'function') renderAll();
    toast('체험(guest) 모드예요. 모든 데이터는 가짜이고 저장되지 않아요.');
  }

  /* ---------- 시작 ---------- */


  /* ---------- 아이패드 등에서 보낸 출력 → 출력 담당 PC(KMMS 앱)가 대신 출력 ----------
     보내는 쪽: 쪽 이미지를 비공개 저장소(requests/print_…)에 올리고 printJobs 에 요청 1건을 남김.
     받는 쪽: 앱에서 "출력 담당"을 켠 PC 한 대만 6초마다 새 요청을 확인해 순서대로 인쇄(양면·스테이플 지정)하고 결과를 남김. */
  const LS_HOST = 'kmms_print_host';
  const PRINT_FRESH_MS = 30 * 60 * 1000;   // 이보다 오래된 요청은 출력하지 않음 (PC가 꺼져 있다가 켜졌을 때 옛날 것이 쏟아지지 않게)
  const HOST_ALIVE_MS = 3 * 60 * 1000;
  const HOST_BEAT_MS = 60 * 1000;
  let hostBusy = false, lastBeat = 0;
  const myDevice = (() => { try { let d = localStorage.getItem('kmms_device_id'); if (!d) { d = 'dv_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); localStorage.setItem('kmms_device_id', d); } return d; } catch (e) { return 'dv_unknown'; } })();
  const LS_HOST_OFF = 'kmms_print_host_manual_off';   // 사용자가 직접 끈 PC는 자동으로 다시 켜지 않음
  const isPrioHost = () => !!(staff && staff.role === 'admin');   // 원장(관리자)이 연 앱은 출력 담당 최우선
  const BACKUP_HOST_NAME = '방희진';   // 원장 PC가 꺼져 있거나 출력 담당이 아닐 때 대신 맡는 선생님
  const isBackupHost = () => !!(staff && staff.name === BACKUP_HOST_NAME);
  const hostAppReady = () => !!(window.KMMS_DESKTOP && window.KMMS_DESKTOP.print);
  const isPrintHost = () => { try { return hostAppReady() && localStorage.getItem(LS_HOST) === '1'; } catch (e) { return false; } };
  // 켜기/끄기. 다른 PC가 이미 출력 담당으로 쓰는 중이면 켜지 않고 { ok: false, by: 그 PC의 선생님 이름 } 을 돌려줌 (출력 담당은 한 대만)
  async function setPrintHost(on, opts) {
    opts = opts || {};
    if (!on) {
      try { localStorage.setItem(LS_HOST, '0'); if (opts.manual) localStorage.setItem(LS_HOST_OFF, '1'); } catch (e) {}
      const h = state.printHost && state.printHost.main;
      if (h && h.dev === myDevice) { delete state.printHost.main; saveState(); }   // 내가 쓰던 자리를 비워서 다른 PC가 바로 쓸 수 있게
      return { ok: true };
    }
    try { await poll(); } catch (e) {}
    const h = state.printHost && state.printHost.main;
    const other = h && h.dev !== myDevice && Date.now() - h.at < HOST_ALIVE_MS;
    // 다른 PC가 쓰는 중이면 거절. 단, 원장(최우선) PC는 일반 선생님 PC의 자리를 이어받음
    if (other && !(isPrioHost() && !h.prio)) return { ok: false, by: h.name || '다른 선생님' };
    try { localStorage.setItem(LS_HOST, '1'); localStorage.removeItem(LS_HOST_OFF); } catch (e) {}
    lastBeat = 0;
    printHostTick();
    return { ok: true, tookOver: !!other };
  }
  // 원장이 앱을 열면 출력 담당이 자동으로 켜짐 (직접 끈 적이 있으면 그대로 둠)
  async function autoPrintHost() {
    try {
      if (!hostAppReady() || !(isPrioHost() || isBackupHost()) || localStorage.getItem(LS_HOST_OFF) === '1' || isPrintHost()) return;
    } catch (e) { return; }
    const r = await setPrintHost(true);
    if (r && r.ok) toast(r.tookOver ? '이 PC가 아이패드 출력 담당을 이어받았어요.' : '이 PC가 아이패드 출력 담당으로 켜졌어요.');
  }
  function printHostAlive() {
    const h = state.printHost && state.printHost.main;
    return !!(h && Date.now() - h.at < HOST_ALIVE_MS);
  }
  const printHostIsMine = () => { const h = state.printHost && state.printHost.main; return !!(h && h.dev === myDevice); };
  function printJob(id) { return (state.printJobs || []).find(x => String(x.id) === String(id)); }
  function patchJob(id, patch) { const j = printJob(id); if (j) { Object.assign(j, patch); saveState(); } return j; }
  const blobToDataUrl = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });

  async function sendPrint(canvases, opts) {
    if (demoMode) { toast('체험(guest) 모드에서는 보낼 수 없어요.'); return null; }
    if (isObserver()) { observerBlocked('출력'); return null; }
    if (!ready || !canvases || !canvases.length) return null;
    const id = 'pj_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const paths = [];
    try {
      for (let i = 0; i < canvases.length; i++) {
        const blob = await new Promise(r => canvases[i].toBlob(r, 'image/jpeg', 0.9));
        const path = `requests/print_${id}_${i + 1}.jpg`;
        const { error } = await sb.storage.from('exams').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (error) throw error;
        paths.push(path);
      }
    } catch (e) {
      console.warn('print upload failed', e);
      sb.storage.from('exams').remove(paths).catch(() => {});
      toast('출력 요청을 보내지 못했어요: ' + (e.message || e));
      return null;
    }
    if (!Array.isArray(state.printJobs)) state.printJobs = [];
    const job = { id, at: Date.now(), by: (staff && (staff.name || shownId(staff.email))) || '', title: (opts && opts.title) || 'KMMS 출력', staple: !!(opts && opts.staple), duplex: !!(opts && opts.duplex), pages: paths.length, paths, status: 'pending' };
    state.printJobs.push(job);
    saveState();
    return job;
  }
  // 보낸 요청이 출력됐는지 지켜봄 (끝나면 done/failed/expired 로 돌려줌, 3분 안에 안 끝나면 'timeout')
  async function waitPrint(id, onStatus) {
    const t0 = Date.now();
    let last = '';
    while (Date.now() - t0 < 180000) {
      await new Promise(r => setTimeout(r, 4000));
      try { await poll(); } catch (e) {}
      const j = printJob(id);
      if (!j) return 'gone';
      if (j.status !== last) { last = j.status; if (onStatus) onStatus(j); }
      if (j.status === 'done' || j.status === 'failed' || j.status === 'expired') return j.status;
    }
    return 'timeout';
  }

  async function printHostTick() {
    if (!ready || demoMode || hostBusy || !isPrintHost()) return;
    hostBusy = true;
    try {
      await poll();
      const cur = state.printHost && state.printHost.main;
      if (cur && cur.dev !== myDevice && Date.now() - cur.at < HOST_ALIVE_MS && !(isPrioHost() && !cur.prio)) {
        try { localStorage.setItem(LS_HOST, '0'); } catch (e) {}
        toast(`${cur.name || '다른 선생님'} 선생님 PC가 이미 출력 담당으로 쓰는 중이라, 이 PC는 출력 담당을 끌게요.`);
        return;
      }
      const now = Date.now();
      if (now - lastBeat > HOST_BEAT_MS) {
        lastBeat = now;
        if (!state.printHost || typeof state.printHost !== 'object') state.printHost = {};
        state.printHost.main = { at: now, name: (staff && (staff.name || shownId(staff.email))) || '', dev: myDevice, prio: isPrioHost() ? 1 : 0 };
        saveState();
      }
      const jobs = (state.printJobs || []).filter(j => j.status === 'pending').sort((a, b) => a.at - b.at);
      for (const j of jobs) {
        const id = j.id;
        if (Date.now() - j.at > PRINT_FRESH_MS) { patchJob(id, { status: 'expired', note: '출력 PC가 꺼져 있어서 오래된 요청은 건너뛰었어요' }); sb.storage.from('exams').remove(j.paths || []).catch(() => {}); continue; }
        patchJob(id, { status: 'printing' });
        let res = { status: 'done', note: '' };
        try {
          const pages = [];
          for (const pth of (j.paths || [])) {
            const { data, error } = await sb.storage.from('exams').download(pth);
            if (error) throw error;
            pages.push(await blobToDataUrl(data));
          }
          const r = await window.KMMS_DESKTOP.print(pages, j.title || 'KMMS 출력', { staple: !!j.staple, duplex: !!j.duplex });
          if (r && r.ok === false) throw new Error(r.reason || '프린터를 확인해 주세요');
          if (r && r.stapleRequested && !r.stapleApplied) res.note = '스테이플은 지정하지 못했어요';
          else if (r && r.duplexRequested && r.duplexApplied === false) res.note = '양면은 지정하지 못했어요';
        } catch (e) { res = { status: 'failed', note: String((e && e.message) || e).slice(0, 120) }; }
        patchJob(id, { status: res.status, note: res.note, doneAt: Date.now() });
        sb.storage.from('exams').remove(j.paths || []).catch(() => {});
        await new Promise(r => setTimeout(r, 1000));
      }
      // 하루 지난 끝난 요청 정리 (한 번에 20개 이상 지우면 확인창이 떠서 10개씩)
      const old = (state.printJobs || []).filter(j => j.status !== 'pending' && j.status !== 'printing' && Date.now() - j.at > 24 * 3600 * 1000).slice(0, 10);
      if (old.length) { const ids = new Set(old.map(x => String(x.id))); state.printJobs = state.printJobs.filter(x => !ids.has(String(x.id))); saveState(); }
    } catch (e) {
      console.warn('print host tick failed', e);
    } finally { hostBusy = false; }
  }

  function hookSave() {
    if (typeof saveState !== 'function' || saveState.__kmms) return;
    const orig = saveState;
    const wrapped = function () { if (demoMode) return; if (isObserver()) { if (ready) observerBlocked('저장·수정'); return; } orig.apply(this, arguments); schedulePush(); }; // 체험 모드는 저장도 서버 전송도 안 함
    wrapped.__kmms = true;
    saveState = wrapped; // eslint-disable-line no-global-assign
    if (typeof renderRounds === 'function') {
      const origRender = renderRounds;
      renderRounds = function () { origRender.apply(this, arguments); renderUploads(); }; // eslint-disable-line no-global-assign
    }
  }

  // observer 계정의 쓰기 동작 막기 (화면 쪽). 눌러도 아무 일도 일어나지 않고 안내만 뜸.
  // 진짜 보호는 서버(observer-setup.sql의 접근 규칙)가 하고, 이건 실수로 눌러 보는 것을 막아 주는 안전장치.
  const OBS_ALLOW = '#pdfExportBtn,#tbPdfBtn,.fb-copy,#fbCopyAllBtn,#kmmsLogoutBtn,.tab-btn,#kmmsChip';
  const OBS_BLOCK_TEXT = /삭제|지우기|올리기|교체|업로드|저장|등록|수정|초기화|일괄|불러오기|추가|전체 취소|완료|출력|인쇄|보내기/;
  const OBS_BLOCK_SEL = '.fbu-save,.fbu-input,#scoreGridWrap,#quickWrongInput,#teacherNoteInput,.phrase-chip,#gradeOverrideSel,#difficultyOverrideSel,#scoreRoundWeekSel,[data-exam-upload],[data-del-retest],input[type=file]';
  function observerGuard(e) {
    if (!isObserver()) return;
    const t = e.target;
    if (!t || !t.closest || t.closest('#kmmsGate,#kmmsAdmin')) return;
    if (t.closest(OBS_ALLOW)) return;
    let block = e.type === 'submit' || !!t.closest(OBS_BLOCK_SEL);
    if (!block && e.type === 'click') { const b = t.closest('button,a.btn,.icon-btn'); if (b && OBS_BLOCK_TEXT.test(b.textContent || '')) block = true; }
    if (!block) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    if (e.type === 'click' || e.type === 'submit' || e.type === 'change') observerBlocked();
  }

  function start() {
    ['click', 'submit', 'change', 'input', 'keydown', 'dblclick', 'paste', 'drop'].forEach(ev => document.addEventListener(ev, observerGuard, true));
    if (!window.supabase || !window.supabase.createClient) {
      injectStyle();
      gate('<h1>연결 실패</h1><p class="kg-sub">서버 연결 도구를 불러오지 못했어요. 인터넷을 확인하고 새로고침해주세요.</p>');
      return;
    }
    sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'kmms_auth' } });
    hookSave();
    injectStyle();
    gate('<h1>KMMS</h1><p class="kg-sub">(KASTLE MATH MANAGEMENT SYSTEM) 확인 중…</p>');
    let first = true;
    sb.auth.onAuthStateChange((evt, s) => {
      if (evt === 'TOKEN_REFRESHED') { session = s; return; }
      if (evt === 'INITIAL_SESSION' || evt === 'SIGNED_IN' || evt === 'SIGNED_OUT') {
        if (evt === 'SIGNED_IN' && !first && ready && session && s && s.user.id === session.user.id) return; // 탭 전환 시 중복 로그인 이벤트 무시
        first = false;
        setTimeout(() => onSession(s), 0);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { if (ready && pendingChanges) { clearTimeout(pushTimer); push(); } }
      else poll();
    });
    window.addEventListener('online', () => { if (ready) { push(); poll(); } });
    window.addEventListener('beforeunload', e => { if (ready && pendingChanges) { e.preventDefault(); e.returnValue = ''; } });
  }

  window.KMMS = {
    uploadExam, uploadAux, deleteFile, fetchBuf, stageExam, attachStaged, viewExam, push, poll, openHistory,
    sendPrint, waitPrint, setPrintHost, printHostAlive, get printHostIsMine() { return printHostIsMine(); }, get isPrintHost() { return isPrintHost(); }, get printHostInfo() { return (state.printHost && state.printHost.main) || null; },
    get ready() { return ready; }, get staff() { return staff; },
    // 로그인한 선생님의 이름이 선생님 목록에 있으면 그 이름이 곧 담당 선생님
    get teacherName() { return !demoMode && staff && staff.approved && TEACHER_OPTIONS.includes(staff.name) ? staff.name : ''; },
    get demo() { return demoMode; },
  };

  // store.js가 앱 스크립트를 불러오는 중이면 다른 화면 준비가 끝난 뒤(맨 마지막)에 시작함
  if (document.readyState === 'loading' || (window.KMMSStore && window.KMMSStore.booting)) document.addEventListener('DOMContentLoaded', start); else start();
})();
