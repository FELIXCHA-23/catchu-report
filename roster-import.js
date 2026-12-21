/* ================= 구글 시트 / 엑셀 / csv 로 학생 명단 올리기 =================
 * - 구글 스프레드시트는 "파일 → 다운로드 → 엑셀(.xlsx)" 또는 csv 로 받아서 올리거나, 시트의 칸을 복사해서 붙여넣으면 됨
 * - 첫 줄에 이름/학교/학년/반/담당/상태(또는 비고) 같은 제목이 있으면 그 칸을 찾아서 읽고, 제목이 없으면 이름·학교·학년·반·담당 순서로 읽음
 * - 새 학생은 추가하고, 이미 있는 학생(이름+반이 같거나, 이름이 하나뿐일 때)은 정보를 갱신함. "퇴원" 표시가 있으면 숨김 처리함
 * - 올리기 전에 미리보기로 무엇이 바뀌는지 먼저 보여줌 (파일 읽기 도구는 textbook.js 의 것을 같이 씀)
 */
const rsState = { pending: null };

function rsNorm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
function rsLevelOfSchool(name) {
  const t = rsNorm(name);
  if (/초(등학교)?$/.test(t)) return '초';
  if (/중(학교)?$/.test(t)) return '중';
  if (/고(등학교)?$/.test(t)) return '고';
  return '';
}
// "중2", "중학교 2학년", "2학년(학교가 한빛중)" 같은 표기를 "중2" 로 통일
function rsGrade(raw, school) {
  const t = rsNorm(raw);
  if (!t) return '';
  let m = /^(초|중|고)\D{0,4}([1-6])/.exec(t);
  if (m) return m[1] + m[2];
  m = /([1-6])\s*학년/.exec(t) || /^([1-6])$/.exec(t);
  const lv = rsLevelOfSchool(school);
  if (m && lv) return lv + m[1];
  return t; // 알아볼 수 없으면 적힌 그대로 둠 (미리보기에서 확인)
}

const RS_HEADERS = [
  ['name', /이름|성명|학생/],
  ['school', /학교/],
  ['grade', /학년/],
  ['class', /^반$|반명|^반\s|클래스|class/i],
  ['teacher', /담당|담임|선생/],
  ['status', /상태|비고|구분|재원|퇴원/],
];
function rsDetectColumns(rows) {
  const first = (rows.find(r => (r || []).some(c => rsNorm(c))) || []).map(rsNorm);
  const map = {};
  first.forEach((cell, i) => { for (const [k, re] of RS_HEADERS) if (!(k in map) && re.test(cell)) { map[k] = i; break; } });
  const hasHeader = 'name' in map && Object.keys(map).length >= 2;
  if (hasHeader) return { map, headerRow: rows.indexOf(rows.find(r => (r || []).some(c => rsNorm(c)))) };
  return { map: { name: 0, school: 1, grade: 2, class: 3, teacher: 4, status: 5 }, headerRow: -1 };
}

function rsParseRows(rows) {
  const { map, headerRow } = rsDetectColumns(rows);
  const out = [];
  rows.forEach((row, idx) => {
    if (idx <= headerRow) return;
    const cells = (row || []).map(rsNorm);
    const name = cells[map.name] || '';
    if (!name || /^(이름|성명|합계|총계)$/.test(name)) return;
    if (!/[가-힣A-Za-z]/.test(name) || name.length > 12) return;
    const school = 'school' in map ? (cells[map.school] || '') : '';
    const statusText = 'status' in map ? (cells[map.status] || '') : '';
    out.push({
      name,
      school,
      grade: rsGrade('grade' in map ? cells[map.grade] : '', school),
      class: 'class' in map ? (cells[map.class] || '') : '',
      teacher: 'teacher' in map ? (cells[map.teacher] || '') : '',
      status: /퇴원|퇴실|퇴교|휴원\s*종료/.test(statusText) ? 'out' : (/재원|등원/.test(statusText) ? 'in' : ''),
    });
  });
  return out;
}

// 이미 있는 학생 찾기: 이름+반이 같으면 같은 학생, 반이 달라도 같은 이름이 한 명뿐이면 그 학생(반이 바뀐 경우)
function rsFindExisting(e) {
  const byNameClass = state.students.find(s => s.name === e.name && (s.class || '') === (e.class || ''));
  if (byNameClass) return byNameClass;
  const byName = state.students.filter(s => s.name === e.name);
  return byName.length === 1 ? byName[0] : null;
}
function rsPlan(entries) {
  return entries.map(e => {
    const teacher = e.teacher || (e.class && typeof CLASS_TEACHER_MAP !== 'undefined' ? CLASS_TEACHER_MAP[e.class] : '') || '';
    const want = { name: e.name, school: e.school, grade: e.grade, class: e.class, teacher };
    const ex = rsFindExisting(e);
    if (!ex) return { kind: 'new', want, status: e.status, changes: [] };
    const changes = [];
    [['school', '학교'], ['grade', '학년'], ['class', '반'], ['teacher', '담당']].forEach(([k, label]) => {
      if (want[k] && (ex[k] || '') !== want[k]) changes.push(`${label}: ${ex[k] || '-'} → ${want[k]}`);
    });
    if (e.status === 'out' && !ex.hidden) changes.push('숨김(퇴원) 처리');
    if (e.status === 'in' && ex.hidden) changes.push('다시 보이게 하기');
    return { kind: changes.length ? 'update' : 'same', existing: ex, want, status: e.status, changes };
  });
}

function rsRenderPreview() {
  const box = document.getElementById('rsPreview');
  const p = rsState.pending;
  if (!p) { box.innerHTML = ''; return; }
  const plan = p.plan;
  const cnt = k => plan.filter(x => x.kind === k).length;
  const label = { new: '새 학생', update: '정보 갱신', same: '변경 없음' };
  const rows = plan.map(x => `<tr${x.kind === 'same' ? ' style="opacity:0.5;"' : ''}>
      <td>${label[x.kind]}</td><td>${escapeHtml(x.want.name)}${x.status === 'out' ? ' <span class="badge watch" style="font-size:11px;">퇴원</span>' : ''}</td>
      <td>${escapeHtml(x.want.school || '-')}</td><td>${escapeHtml(x.want.grade || '-')}</td><td>${escapeHtml(x.want.class || '-')}</td><td>${escapeHtml(x.want.teacher || '-')}</td>
      <td style="font-size:12px;">${x.kind === 'update' ? escapeHtml(x.changes.join(' · ')) : (x.kind === 'new' && x.status === 'out' ? '퇴원생이라 숨김으로 추가' : '')}</td></tr>`).join('');
  box.innerHTML = `
    <p class="field-hint" style="margin-top:10px;">${escapeHtml(p.source)} · 새 학생 ${cnt('new')}명 · 정보 갱신 ${cnt('update')}명 · 변경 없음 ${cnt('same')}명</p>
    <div class="table-wrap" style="max-height:420px; overflow:auto;">
      <table class="report-table"><thead><tr><th>구분</th><th>이름</th><th>학교</th><th>학년</th><th>반</th><th>담당</th><th>바뀌는 내용</th></tr></thead><tbody>${rows || '<tr><td colspan="7">읽어낸 학생이 없어요. 제목 줄(이름·학교·학년·반·담당)이 맞는지 확인해주세요.</td></tr>'}</tbody></table>
    </div>
    ${plan.length ? `<div class="inline-form" style="margin-top:10px;">
      <button type="button" class="btn primary" id="rsApplyBtn">이대로 반영하기</button>
      <label class="field-hint" style="display:inline-flex; align-items:center; gap:4px;"><input type="checkbox" id="rsUpdateExisting" checked> 기존 학생 정보도 갱신</label>
      <button type="button" class="btn ghost" id="rsCancelBtn">취소</button>
      <span class="field-hint">시트에 없는 기존 학생은 유지됨.</span>
    </div>` : ''}`;
  const apply = document.getElementById('rsApplyBtn');
  if (apply) {
    apply.addEventListener('click', rsApply);
    document.getElementById('rsCancelBtn').addEventListener('click', () => { rsState.pending = null; rsRenderPreview(); });
  }
}

function rsApply() {
  const p = rsState.pending;
  if (!p) return;
  const updateExisting = document.getElementById('rsUpdateExisting').checked;
  let added = 0, updated = 0, hid = 0;
  rsPlan(p.entries).forEach(x => {
    if (x.kind === 'new') {
      const s = { id: uid(), name: x.want.name, grade: x.want.grade || '', class: x.want.class || '', teacher: x.want.teacher || '', school: x.want.school || '' };
      if (x.status === 'out') { s.hidden = true; hid++; }
      state.students.push(s); added++;
    } else if (x.kind === 'update' && updateExisting) {
      const ex = x.existing;
      ['school', 'class', 'teacher'].forEach(k => { if (x.want[k]) ex[k] = x.want[k]; });
      if (x.want.grade) setStudentGrade(ex, x.want.grade);   // 예전 학년을 남겨 옛 채점 기록에 경고가 안 뜨게
      if (x.status === 'out' && !ex.hidden) { ex.hidden = true; hid++; }
      if (x.status === 'in' && ex.hidden) delete ex.hidden;
      updated++;
    }
  });
  saveState();
  rsState.pending = null;
  document.getElementById('rsPaste').value = '';
  renderAll();
  rsRenderPreview();
  toast(`학생 명단을 반영했어요 (새 ${added}명 · 갱신 ${updated}명${hid ? ' · 숨김 ' + hid + '명' : ''}).`);
}

async function rsHandleFile(file) {
  try {
    const rows = await tbFileToRows(file);
    const entries = rsParseRows(rows);
    rsState.pending = { source: file.name, entries, plan: rsPlan(entries) };
    rsRenderPreview();
  } catch (e) { console.error(e); toast('파일을 읽지 못했어요: ' + e.message); }
}
function rsHandlePaste() {
  const text = document.getElementById('rsPaste').value;
  if (!text.trim()) { toast('붙여넣은 내용이 없어요.'); return; }
  const entries = rsParseRows(tbTextToRows(text, false));
  rsState.pending = { source: '붙여넣은 내용', entries, plan: rsPlan(entries) };
  rsRenderPreview();
}

document.addEventListener('DOMContentLoaded', () => {
  const drop = document.getElementById('rsDrop'), fileInput = document.getElementById('rsFile');
  if (!drop) return;
  drop.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => { const f = fileInput.files[0]; fileInput.value = ''; if (f) rsHandleFile(f); });
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('drag-over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('drag-over'); }));
  drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) rsHandleFile(f); });
  document.getElementById('rsParseBtn').addEventListener('click', rsHandlePaste);
});


/* ================= 구글 시트 자동 동기화 =================
 * 학원 전체 인원 시트의 "이번 달 탭"(예: 2611월)을 읽어서 학생 명단(학교·학년·반·담당·퇴원)을 맞춤.
 * - 시트는 "링크가 있는 모든 사용자 보기"로 공유돼 있어야 하고, 주소는 이 컴퓨터(브라우저)에만 저장함 (공개 저장소 코드에는 넣지 않음)
 * - 원장(관리자) 계정으로 KMMS를 열면 자동으로 맞춤. 변경이 많으면 자동으로 반영하지 않고 "지금 동기화"에서 확인 후 반영
 * - 수업을 2개 듣는 학생(시트에 같은 이름이 둘 이상)은 건드리지 않고, "등원 예정" 칸은 읽지 않음. 시험 학년(examGrade)은 바꾸지 않음
 */
const RS_TEACHER_EN = { FELIX: '차성빈', LUCAS: '문태민', DAVE: '목윤재', CELINA: '방희진', LIA: '오민경' };
const RS_SHEET_URL_KEY = 'kmms_sheet_url', RS_SHEET_AUTO_KEY = 'kmms_sheet_auto', RS_SHEET_LAST_KEY = 'kmms_sheet_last';
function rsSheetUrl() { try { return localStorage.getItem(RS_SHEET_URL_KEY) || ''; } catch (e) { return ''; } }
function rsSheetId(url) { const m = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(String(url || '')); return m ? m[1] : ''; }
function rsMonthTab(d) { d = d || new Date(); return String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + '월'; }
// 읽을 탭: "지금 동기화"는 칸에 적은 탭(예: 새 학기 명단이 미리 만들어 둔 2703월 탭), 자동 동기화는 늘 이번 달 탭
let rsTabNow = '';
function rsSheetTab() { return rsTabNow || rsMonthTab(); }

function rsCsvRows(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// 시트의 반 칸(3칸씩: 이름 | 학교+학년 | 날짜)을 읽어 { active: [...], gone: [...] } 로 돌려줌
function rsSheetParse(rows) {
  const cell = (r, c) => String((rows[r] || [])[c] == null ? '' : (rows[r] || [])[c]).trim();
  const isHead = r => { let n = 0; for (let c = 1; c <= 34; c += 3) if (/^(FELIX|LUCAS|DAVE|CELINA|LIA)\b/i.test(cell(r, c))) n++; return n >= 4; };
  const heads = []; rows.forEach((_, r) => { if (isHead(r)) heads.push(r); });
  if (heads.length < 2) throw new Error('시트 모양이 달라요 (선생님 줄을 못 찾았어요). 이번 달 탭인지 확인해 주세요.');
  const groups = h => { const g = []; for (let c = 1; c <= 34; c += 3) { const t = (cell(h, c).match(/[A-Za-z]+/) || [''])[0].toUpperCase(); if (RS_TEACHER_EN[t]) g.push({ c, cls: cell(h + 1, c), teacher: RS_TEACHER_EN[t] }); } return g; };
  const person = (r, c) => {
    const name = cell(r, c), sg = cell(r, c + 1);
    if (!name || !sg || name.length > 8 || !/[가-힣]/.test(name)) return null;
    // 예비중1·예비고1 (아직 학교가 정해지지 않음) → 학교 없이 중1·고1
    const pre = /^예비\s*(초|중|고)(\d)$/.exec(sg);
    if (pre) return { name, school: '', grade: pre[1] + pre[2] };
    const m = /^(.*?)(초|중|고)(\d)$/.exec(sg);
    return m ? { name, school: m[1] + m[2], grade: m[2] + m[3] } : null;
  };
  const active = [], gone = [];
  const blocks = heads.slice(0, 2);
  // 퇴원생 구역: 두 번째 블록 아래, 재원 총인원 숫자만 덩그러니 있는 줄(예: 82) 바로 아래부터 (시트에서 빨간 글씨 구역). 못 찾으면 끝까지 퇴원 없음
  let leaverStart = rows.length;
  for (let r = blocks[1] + 2; r < rows.length; r++) {
    const filled = (rows[r] || []).filter(x => String(x).trim()).length;
    if (filled === 1 && /^\d{2,3}$/.test(cell(r, 1))) { leaverStart = r + 1; break; }
  }
  // 재원: 각 블록에서 맨 앞 칸에 번호가 있는 줄만 (반 명단 + "등원 예정" 줄). 번호 없는 "등원 미정" 줄과 퇴원 구역은 뺌
  // (예전 탭의 "현행/선행" 교재 줄도 번호는 있지만 학년 칸이 없어 사람으로 읽히지 않음)
  blocks.forEach((h, bi) => {
    const g = groups(h);
    const end = Math.min(bi + 1 < blocks.length ? blocks[bi + 1] : rows.length, leaverStart);
    for (let r = h + 2; r < end; r++) {
      if (!/^\d+$/.test(cell(r, 0))) continue;
      g.forEach(x => { const p = person(r, x.c); if (p) active.push({ ...p, class: x.cls, teacher: x.teacher, status: 'in' }); });
    }
  });
  for (let r = leaverStart; r < rows.length; r++) {
    const c0 = cell(r, 0);
    if (/^\d+$/.test(c0) || /^등원/.test(c0)) continue;
    for (let c = 1; c <= 34; c += 3) { const p = person(r, c); if (p) gone.push({ ...p, class: '', teacher: '', status: 'out' }); }
  }
  return { active, gone };
}

async function rsSheetFetch() {
  const id = rsSheetId(rsSheetUrl());
  if (!id) throw new Error('시트 주소가 없어요.');
  const url = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(rsSheetTab())}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('시트를 읽지 못했어요 (' + res.status + '). 공유가 "링크가 있는 모든 사용자 보기"인지 확인해 주세요.');
  const text = await res.text();
  if (/^\s*</.test(text)) throw new Error('시트를 읽지 못했어요. 공유 설정(링크가 있는 모든 사용자 보기)을 확인해 주세요.');
  const parsed = rsSheetParse(rsCsvRows(text));
  if (parsed.active.length < 30) throw new Error(`${rsSheetTab()} 탭에서 재원생을 ${parsed.active.length}명밖에 못 읽었어요. 시트 모양이 바뀌었는지 확인해 주세요.`);
  return parsed;
}

// 어떤 변경이 생기는지 계산 (반영은 rsSheetApply)
function rsSheetPlan(parsed) {
  const regular = state.students.filter(s => !(typeof isEntranceStudent === 'function' && isEntranceStudent(s)));
  const count = new Map(); parsed.active.forEach(e => count.set(e.name, (count.get(e.name) || 0) + 1));
  const activeNames = new Set(parsed.active.map(e => e.name));
  const plan = { add: [], update: [], hide: [], skipped: [] };
  const findOne = (e) => {
    const same = regular.filter(s => s.name === e.name);
    if (!same.length) {
      // 시트 반 명단(등원 예정 포함)에 올라온 입학테스트 학생 → 새 학생으로 또 만들지 않고 그 학생을 반으로 옮김 (입학테스트 채점 기록이 그대로 붙어 있게)
      const ent = state.students.filter(s => s.name === e.name && typeof isEntranceStudent === 'function' && isEntranceStudent(s) && !s.deleted);
      if (ent.length > 1) return undefined;
      return ent[0] || null;
    }
    const byClass = same.find(s => (s.class || '') === (e.class || '') && e.class);
    if (byClass) return byClass;
    return same.length === 1 ? same[0] : undefined;   // undefined: 같은 이름이 여러 명이라 어느 학생인지 몰라 건드리지 않음
  };
  parsed.active.forEach(e => {
    if (count.get(e.name) > 1) { if (!plan.skipped.includes(e.name)) plan.skipped.push(e.name); return; }
    const teacher = e.teacher || (typeof CLASS_TEACHER_MAP !== 'undefined' ? CLASS_TEACHER_MAP[e.class] : '') || '';
    const want = { name: e.name, school: e.school, grade: e.grade, class: e.class, teacher };
    const ex = findOne(e);
    if (ex === undefined) { plan.skipped.push(e.name); return; }
    if (!ex) { plan.add.push(want); return; }
    const changes = [];
    [['school', '학교'], ['grade', '학년'], ['class', '반'], ['teacher', '담당']].forEach(([k, label]) => {
      if (want[k] && (ex[k] || '') !== want[k]) changes.push({ k, label, from: ex[k] || '-', to: want[k] });
    });
    if (ex.hidden) changes.push({ k: 'hidden', label: '숨김', from: '숨김', to: '다시 보이게' });
    if (changes.length) plan.update.push({ ex, changes, want });
  });
  parsed.gone.forEach(e => {
    if (activeNames.has(e.name)) return;
    const same = regular.filter(s => s.name === e.name && !s.hidden);
    if (same.length === 1) plan.hide.push(same[0]);
  });
  return plan;
}
function rsSheetApply(plan) {
  plan.add.forEach(w => state.students.push({ id: uid(), name: w.name, grade: w.grade || '', class: w.class || '', teacher: w.teacher || '', school: w.school || '' }));
  plan.update.forEach(u => u.changes.forEach(c => { if (c.k === 'hidden') delete u.ex.hidden; else if (c.k === 'grade') setStudentGrade(u.ex, c.to); else u.ex[c.k] = c.to; }));
  plan.hide.forEach(s => { s.hidden = true; });
  if (plan.add.length || plan.update.length || plan.hide.length) { saveState(); try { renderAll(); } catch (e) {} }
}
function rsSheetSummary(plan) {
  return `새 학생 ${plan.add.length}명 · 정보 갱신 ${plan.update.length}명 · 퇴원(숨김) ${plan.hide.length}명` + (plan.skipped.length ? ` · 건드리지 않음 ${plan.skipped.length}명(수업 2개 등)` : '');
}
function rsSheetStatus(msg, bad) { const el = document.getElementById('rsSheetStatus'); if (el) { el.textContent = msg; el.style.color = bad ? 'var(--critical)' : ''; } }
function rsSheetDetail(plan) {
  const lines = [];
  plan.add.forEach(w => lines.push(`+ ${w.name} (${w.grade} ${w.class} ${w.teacher})`));
  plan.update.forEach(u => lines.push(`~ ${u.ex.name}: ${u.changes.map(c => `${c.label} ${c.from} → ${c.to}`).join(', ')}`));
  plan.hide.forEach(s => lines.push(`- ${s.name} 퇴원(숨김)`));
  return lines;
}

let rsSheetBusy = false;
async function rsSheetRun(opt) {
  opt = opt || {};
  if (rsSheetBusy) return;
  rsSheetBusy = true;
  try {
    if (window.KMMS && window.KMMS.demo) throw new Error('체험(guest) 모드에서는 동기화하지 않아요.');
    const tabEl = document.getElementById('rsSheetTab');
    rsTabNow = !opt.auto && tabEl ? tabEl.value.trim() : '';
    rsSheetStatus(`시트(${rsSheetTab()} 탭)를 읽는 중…`);
    const parsed = await rsSheetFetch();
    const plan = rsSheetPlan(parsed);
    const total = plan.add.length + plan.update.length + plan.hide.length;
    const stamp = () => { try { localStorage.setItem(RS_SHEET_LAST_KEY, new Date().toLocaleString('ko-KR')); } catch (e) {} };
    const lastTxt = () => { try { return localStorage.getItem(RS_SHEET_LAST_KEY) || ''; } catch (e) { return ''; } };
    if (!total) { stamp(); rsSheetStatus(`시트(${rsSheetTab()})와 이미 같아요 · 재원 ${parsed.active.length}명 · 마지막 확인 ${lastTxt()}`); if (!opt.auto) toast('시트와 이미 같아요.'); return; }
    if (opt.auto) {
      // 자동 반영은 변경이 작을 때만 — 많으면 직접 확인하게 함
      if (plan.add.length > 10 || plan.hide.length > 15 || plan.update.length > 40) {
        rsSheetStatus(`시트와 차이가 많아요(${rsSheetSummary(plan)}). 아래 "지금 동기화"에서 확인하고 반영해 주세요.`, true);
        toast('시트와 명단 차이가 많아요. 데이터 관리 → 학생 명단에서 확인하고 동기화해 주세요.');
        return;
      }
      rsSheetApply(plan); stamp();
      rsSheetStatus(`자동 동기화 완료 (${rsSheetTab()}): ${rsSheetSummary(plan)} · ${lastTxt()}`);
      toast('시트와 학생 명단을 맞췄어요: ' + rsSheetSummary(plan));
      return;
    }
    const lines = rsSheetDetail(plan);
    const ok = confirm(`시트(${rsSheetTab()})와 비교한 결과예요.\n${rsSheetSummary(plan)}\n\n` + lines.slice(0, 25).join('\n') + (lines.length > 25 ? `\n… 외 ${lines.length - 25}건` : '') + '\n\n이대로 반영할까요?');
    if (!ok) { rsSheetStatus('반영하지 않았어요.'); return; }
    rsSheetApply(plan); stamp();
    rsSheetStatus(`동기화 완료 (${rsSheetTab()}): ${rsSheetSummary(plan)} · ${lastTxt()}`);
    toast('시트와 학생 명단을 맞췄어요.');
  } catch (e) {
    console.warn(e);
    rsSheetStatus('동기화 실패: ' + e.message, true);
    if (!opt.auto) toast('동기화 실패: ' + e.message);
  } finally { rsSheetBusy = false; }
}

document.addEventListener('DOMContentLoaded', () => {
  const url = document.getElementById('rsSheetUrl');
  if (!url) return;
  url.value = rsSheetUrl();
  const auto = document.getElementById('rsSheetAuto');
  auto.checked = (() => { try { return localStorage.getItem(RS_SHEET_AUTO_KEY) !== '0'; } catch (e) { return true; } })();
  auto.addEventListener('change', () => { try { localStorage.setItem(RS_SHEET_AUTO_KEY, auto.checked ? '1' : '0'); } catch (e) {} });
  const save = () => {
    const v = url.value.trim();
    if (v && !rsSheetId(v)) { toast('구글 시트 주소가 아닌 것 같아요. 주소창의 링크를 그대로 붙여넣어 주세요.'); return false; }
    try { localStorage.setItem(RS_SHEET_URL_KEY, v); } catch (e) {}
    return true;
  };
  document.getElementById('rsSheetSave').addEventListener('click', () => { if (save()) rsSheetRun({}); });
  document.getElementById('rsSheetNow').addEventListener('click', () => { if (save()) rsSheetRun({}); });
  rsSheetStatus((() => { try { const l = localStorage.getItem(RS_SHEET_LAST_KEY); return l ? `마지막 동기화 확인: ${l}` : ''; } catch (e) { return ''; } })());
  // 원장(관리자) 계정으로 열렸을 때: 서버 데이터가 다 준비되면 한 번 맞추고, 열어 두는 동안 3시간마다 다시 맞춤
  let tries = 0;
  const timer = setInterval(() => {
    if (++tries > 90) { clearInterval(timer); return; }
    const K = window.KMMS;
    if (!K || K.demo || !K.ready || !K.staff) return;
    clearInterval(timer);
    if (K.staff.role !== 'admin' || !rsSheetUrl() || !auto.checked) return;
    rsSheetRun({ auto: true });
    setInterval(() => { if (rsSheetUrl() && auto.checked) rsSheetRun({ auto: true }); }, 3 * 60 * 60 * 1000);
  }, 4000);
});


/* ================= 새 학년도: 학년 한 칸씩 올리기 =================
 * - 학생 id 는 그대로 두고 학년만 바꿈 → 채점 결과·재시험·보고서 의견은 모두 학생 id 에 묶여 있어 그대로 남음
 * - 바꾸기 전 학년을 학생의 pastGrades 에 남겨 둠 → 예전 학년 시험지로 채점된 옛 기록에 "학년이 달라요(기록 취소하고 다시 채점)" 경고가 뜨지 않음
 * - 시험 학년(examGrade)이 따로 있는 학생은 같은 칸 수만큼 함께 올림 (예: 중3·시험 고1 → 고1·시험 고2)
 * - 최근 60일 안에 학년이 이미 바뀐 학생은 기본으로 빼 둠 (두 번 올라가지 않게). 고3 은 "졸업(숨김)"을 고를 수 있음
 * - 반영 직전에 이 컴퓨터로 학생 명단 전체(id 포함) 백업 파일을 내려받음
 */
const RS_GRADE_ORDER = ['초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];
function rsShiftGrade(g, n) {
  const i = RS_GRADE_ORDER.indexOf(g);
  if (i < 0) return '';
  const j = i + n;
  return j >= 0 && j < RS_GRADE_ORDER.length ? RS_GRADE_ORDER[j] : '';
}
function rsTodayIso() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

// 학생 학년을 바꿀 때는 꼭 이 함수를 씀 (시트 동기화·명단 올리기·학생 수정·일괄 올리기 공통). 바뀌었으면 true
function setStudentGrade(s, ng) {
  if (!s) return false;
  ng = String(ng == null ? '' : ng).trim();
  const old = String(s.grade || '').trim();
  if (!ng || ng === old) return false;
  const past = new Set(Array.isArray(s.pastGrades) ? s.pastGrades : []);
  if (old) past.add(old);
  if (s.examGrade) past.add(s.examGrade);
  const d = RS_GRADE_ORDER.indexOf(ng) - RS_GRADE_ORDER.indexOf(old);
  if (s.examGrade && RS_GRADE_ORDER.includes(old) && RS_GRADE_ORDER.includes(ng) && d > 0) {
    const eg = rsShiftGrade(s.examGrade, d);
    if (!eg || eg === ng) delete s.examGrade; else s.examGrade = eg;
  }
  s.grade = ng;
  past.delete(s.examGrade || s.grade);   // 지금 시험 보는 학년만 뺌 (예전 시험 학년이 지금 학년과 같아도 남겨야 옛 기록 경고가 안 뜸)
  if (past.size) s.pastGrades = [...past]; else delete s.pastGrades;
  s.gradeChangedAt = rsTodayIso();
  return true;
}
// 이 학생이 예전에 다녔던 학년인지 (옛 채점 기록의 학년이 지금 학년과 달라도 정상인 경우)
function isPastGradeOf(s, g) { return !!(s && g && Array.isArray(s.pastGrades) && s.pastGrades.includes(g)); }

function rsPromotePlan() {
  const today = new Date(rsTodayIso() + 'T00:00:00').getTime();
  return state.students
    .filter(s => s && !s.hidden && !s.deleted && !(typeof isEntranceStudent === 'function' && isEntranceStudent(s)))
    .map(s => {
      const from = s.grade || '';
      const known = RS_GRADE_ORDER.includes(from);
      const to = known ? rsShiftGrade(from, 1) : '';
      const recent = s.gradeChangedAt && (today - new Date(s.gradeChangedAt + 'T00:00:00').getTime()) < 60 * 86400000;
      let kind = 'up', note = '';
      if (!known) { kind = 'skip'; note = '학년을 알 수 없어 건너뜀'; }
      else if (!to) { kind = 'grad'; note = '졸업 — 체크하면 숨김(퇴원) 처리'; }
      else if (from[0] !== to[0]) note = '학교급이 바뀜 — 학교는 비워 두고 시트 동기화로 채움';
      if (recent && kind !== 'skip') note = `최근(${s.gradeChangedAt})에 학년이 이미 바뀜 — 두 번 올리지 않게 기본 해제` + (note ? ' · ' + note : '');
      const eg = s.examGrade && to ? (rsShiftGrade(s.examGrade, 1) || '') : '';
      return { s, from, to, kind, note, checked: kind === 'up' && !recent, examTo: eg && eg !== to ? eg : '' };
    })
    .sort((a, b) => RS_GRADE_ORDER.indexOf(a.from) - RS_GRADE_ORDER.indexOf(b.from) || String(a.s.class || '').localeCompare(String(b.s.class || '')) || a.s.name.localeCompare(b.s.name));
}

function rsPromoteRender() {
  const box = document.getElementById('rsPromotePreview');
  if (!box) return;
  const plan = rsPromotePlan();
  rsState.promote = plan;
  const rows = plan.map((x, i) => `<tr${x.kind === 'skip' ? ' style="opacity:0.5;"' : ''}>
      <td><input type="checkbox" data-pr="${i}"${x.checked ? ' checked' : ''}${x.kind === 'skip' ? ' disabled' : ''}></td>
      <td>${escapeHtml(x.s.name)}</td><td>${escapeHtml(x.s.class || '-')}</td>
      <td>${escapeHtml(x.from || '-')}${x.s.examGrade ? `<br><span class="type-unit-caption">시험 ${escapeHtml(x.s.examGrade)}</span>` : ''}</td>
      <td><b>${x.kind === 'grad' ? '졸업' : escapeHtml(x.to || '-')}</b>${x.s.examGrade && x.kind === 'up' ? `<br><span class="type-unit-caption">시험 ${escapeHtml(x.examTo || '(학년과 같음)')}</span>` : ''}</td>
      <td style="font-size:12px;">${escapeHtml(x.note)}</td></tr>`).join('');
  box.innerHTML = `
    <p class="field-hint" style="margin-top:10px;">숨김(퇴원)·입학테스트 학생은 빠져 있어요. 체크한 학생만 바뀌어요. 채점 기록·재시험·보고서 의견은 학생에 그대로 붙어 있어요.</p>
    <div class="table-wrap" style="max-height:420px; overflow:auto;">
      <table class="report-table"><thead><tr><th><input type="checkbox" id="rsPrAll"></th><th>이름</th><th>반</th><th>지금</th><th>바뀔 학년</th><th>참고</th></tr></thead><tbody>${rows || '<tr><td colspan="6">올릴 학생이 없어요.</td></tr>'}</tbody></table>
    </div>
    ${plan.length ? `<div class="inline-form" style="margin-top:10px;">
      <button type="button" class="btn primary" id="rsPrApply">체크한 학생 학년 올리기</button>
      <button type="button" class="btn ghost" id="rsPrCancel">닫기</button>
      <span class="field-hint" id="rsPrCount"></span>
    </div>` : ''}`;
  const count = () => { const n = plan.filter(x => x.checked).length; const el = document.getElementById('rsPrCount'); if (el) el.textContent = `${n}명 선택됨`; };
  box.querySelectorAll('[data-pr]').forEach(cb => cb.addEventListener('change', () => { plan[+cb.dataset.pr].checked = cb.checked; count(); }));
  const all = document.getElementById('rsPrAll');
  if (all) all.addEventListener('change', () => { box.querySelectorAll('[data-pr]').forEach(cb => { if (cb.disabled) return; const x = plan[+cb.dataset.pr]; if (x.kind === 'grad') return; cb.checked = all.checked; x.checked = all.checked; }); count(); });
  const ap = document.getElementById('rsPrApply');
  if (ap) {
    ap.addEventListener('click', rsPromoteApply);
    document.getElementById('rsPrCancel').addEventListener('click', () => { rsState.promote = null; box.innerHTML = ''; });
  }
  count();
}

function rsPromoteBackup() {
  const blob = new Blob([JSON.stringify(state.students, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `KMMS_학생명단_학년올리기전_${rsTodayIso()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function rsPromoteApply() {
  const plan = (rsState.promote || []).filter(x => x.checked && x.kind !== 'skip');
  if (!plan.length) { toast('체크한 학생이 없어요.'); return; }
  if (window.KMMS && window.KMMS.demo) { toast('체험(guest) 모드에서는 바꾸지 않아요.'); return; }
  const up = plan.filter(x => x.kind === 'up').length, grad = plan.filter(x => x.kind === 'grad').length;
  if (!confirm(`학년 올리기: ${up}명${grad ? ` · 졸업(숨김) ${grad}명` : ''}\n\n채점 기록은 그대로 남아요. 반영 직전에 지금 학생 명단 백업 파일을 내려받아요.\n이대로 반영할까요?`)) return;
  rsPromoteBackup();
  plan.forEach(x => {
    if (x.kind === 'grad') { x.s.hidden = true; return; }
    const levelChange = x.from[0] !== x.to[0];
    if (setStudentGrade(x.s, x.to) && levelChange) x.s.school = '';
  });
  saveState();
  try { renderAll(); } catch (e) {}
  rsState.promote = null;
  const box = document.getElementById('rsPromotePreview'); if (box) box.innerHTML = '';
  toast(`학년을 올렸어요 (${up}명${grad ? ' · 졸업 숨김 ' + grad + '명' : ''}). 이제 시트 동기화로 반·담당·학교를 맞춰 주세요.`);
}

document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('rsPromoteBtn');
  if (btn) btn.addEventListener('click', rsPromoteRender);
});
