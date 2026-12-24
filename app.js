/* 캐치유테스트 리포트 — 이 컴퓨터 저장(IndexedDB, store.js) + 서버 동기화(cloud.js) */

const STORAGE_KEY = 'catchu_v1';
const TYPE_COLORS = ['#3a3a3a', '#c8102e', '#1e7a3c', '#1f4e8c', '#8a5a00', '#6b6b6b', '#7b2d8b', '#b36b00'];
const COMPETENCY_LABELS = { '문제해결': '문제해결역량', '추론': '추론역량', '의사소통': '의사소통역량', '연결': '연결역량', '정보처리': '정보처리역량' };
// 2022 개정 수학과 교육과정의 '교수·학습 방법'에서 각 역량을 기르는 방법으로 제시한 내용을 바탕으로 요약함
const COMPETENCY_DESCRIPTIONS = {
  '문제해결': '풀이법이나 답이 하나로 정해지지 않은 문제를 통해\n조건 분석 → 계획 → 실행 → 반성의 과정으로 풀어보며 기르는 능력',
  '추론': '규칙을 찾고 "왜", "어떻게"를 따져 수학적 사실을 논리적으로 정당화하고 그 과정을 되돌아보며 기르는 능력',
  '의사소통': '수학 용어·기호·표·그래프를 정확히 쓰고\n자신의 생각과 풀이 전략을 수학적 표현으로 나타내며 기르는 능력',
  '연결': '영역·학년군 안팎의 개념을 유기적으로 연계해 새 지식을 만들고\n실생활·타 교과와 이어 수학의 쓸모를 깨달으며 기르는 능력',
  '정보처리': '실생활·수학적 상황의 자료를 탐색·수집·처리해 합리적으로 판단하고, 교구·공학 도구로 추상적 내용을 시각화해 직관적으로 이해하며 기르는 능력',
};
// 시험지 파일은 두 가지로 다룸:
// - 분석용(AI에 보내기): 최대 50MB까지 받음(서버 저장소 Free 플랜 한도). 큰 사진은 자동으로 줄여서(AI가 받는 이미지 한도 5MB 이내) 쓰고,
//   큰 PDF(18MB 넘음)는 AI 한 번 요청 한도(32MB) 안에 들도록 쪽마다 사진으로 바꿔 가벼운 PDF로 줄여서 씀
// - 보관용(이 컴퓨터 저장공간에 남기기): 1MB 이하일 때만. 브라우저 저장공간이 총 5MB 정도라, 큰 파일을 남기면 학생·채점 기록 저장이 실패함
const MAX_ANALYZE_FILE_BYTES = 50 * 1024 * 1024;
const MAX_PDF_FOR_AI_BYTES = 18 * 1024 * 1024;
const MAX_IMAGE_FOR_AI_BYTES = 3.5 * 1024 * 1024;
const MAX_EXAM_FILE_BYTES = 1 * 1024 * 1024;
const STANDARD_CLASSES = ['MM1-BETA','MM2-GAMMA','MM3-BETA','MH1-GAMMA','MH2-ALPHA','MH2-GAMMA','MH3-정시','TM1-GAMMA','TM2-GAMMA','TM3-GAMMA','TH1-BETA','TH2-BETA','TH1-ALPHA','SH2-ALPHA','SH2-기하','MP-INDV1','MP-INDV2','TP-INDV1','TP-INDV2','입학테스트'];
const TEACHER_OPTIONS = ['차성빈','방희진','문태민','목윤재','오민경'];
const CLASS_TEACHER_MAP = {
  'MM1-BETA': '문태민', 'MM2-GAMMA': '문태민', 'TM1-GAMMA': '문태민', 'TM2-GAMMA': '문태민',
  'MP-INDV1': '문태민', 'TP-INDV1': '문태민', 'MP-INDV2': '오민경', 'TP-INDV2': '오민경',
  'MH1-GAMMA': '목윤재', 'TH1-BETA': '목윤재', 'MM3-BETA': '목윤재', 'TM3-GAMMA': '목윤재',
  'MH2-GAMMA': '방희진', 'TH2-BETA': '방희진',
  'MH2-ALPHA': '차성빈', 'TH1-ALPHA': '차성빈', 'SH2-ALPHA': '차성빈',
  'MH3-정시': '방희진', 'SH2-기하': '목윤재',
};
let DIRECTOR_NAME = '차성빈';
function teacherTitle(name) { return name === DIRECTOR_NAME ? '원장' : '선생님'; }
// guest 체험 모드: 선생님 이름·담당 반·원장 권한을 전부 가짜 이름으로 바꿔 끼움 (체험 모드는 새로고침으로만 나가므로 원래대로 되돌릴 필요 없음)
let demoTeacherPick = '';
function applyDemoTeachers(t) {
  TEACHER_OPTIONS.splice(0, TEACHER_OPTIONS.length, ...t.options);
  Object.keys(CLASS_TEACHER_MAP).forEach(k => delete CLASS_TEACHER_MAP[k]); Object.assign(CLASS_TEACHER_MAP, t.classMap);
  Object.keys(TEACHER_ENGLISH_NAME).forEach(k => delete TEACHER_ENGLISH_NAME[k]); Object.assign(TEACHER_ENGLISH_NAME, t.english);
  ALL_ACCESS_TEACHERS.splice(0, ALL_ACCESS_TEACHERS.length, t.director);
  ELEMENTARY_ALL_ACCESS_TEACHERS.splice(0, ELEMENTARY_ALL_ACCESS_TEACHERS.length, ...t.elementary);
  DIRECTOR_NAME = t.director; EXAMPLE_STUDENT.teacher = t.director;
  const ts = document.getElementById('stuTeacher');
  if (ts) { const first = ts.options[0] ? ts.options[0].outerHTML : ''; ts.innerHTML = first + TEACHER_OPTIONS.map(x => `<option value="${x}">${x}</option>`).join(''); }
  const sn = document.getElementById('stuName'); if (sn) sn.placeholder = '이름 (예: 홍길동)';
}

// 학부모용 화면·PDF에 선생님 이름을 영어 이름과 함께 "차성빈(Felix)" 형식으로 보여줌
const TEACHER_ENGLISH_NAME = { '차성빈': 'Felix', '문태민': 'Lucas', '방희진': 'Celina', '목윤재': 'Dave', '오민경': 'Lia' };
function teacherDisplayName(name) {
  const en = TEACHER_ENGLISH_NAME[name];
  return en ? `${name}(${en})` : name;
}

// 이 컴퓨터에서 로그인한 선생님이 누구인지 (계산기록/백업 파일에는 안 들어가고, 이 브라우저에만 저장됨)
const CURRENT_TEACHER_KEY = 'catchu_current_teacher';
// 로그인한 선생님(서버 계정의 이름)이 곧 담당 선생님 — 로그인돼 있으면 그 선생님으로 고정되고 선택칸에서 바꿀 수 없음
function lockedTeacher() { return (window.KMMS && window.KMMS.teacherName) || ''; }
function getCurrentTeacher() { if (window.KMMS && window.KMMS.demo) return demoTeacherPick; return lockedTeacher() || localStorage.getItem(CURRENT_TEACHER_KEY) || ''; }
function teacherSelectHtml() {
  if (isAssistantAccount()) return '<option value="">조교 · 전체 학생</option>';
  const lt = lockedTeacher();
  return lt ? `<option value="${lt}">${lt}</option>`
    : '<option value="">담당 선생님 선택 (전체 보기)</option>' + TEACHER_OPTIONS.map(t => `<option value="${t}">${t}</option>`).join('');
}
function refreshTeacherSelects() {
  const asst = isAssistantAccount();
  document.body.classList.toggle('kmms-assistant', asst);   // 조교 계정: 담당 반 없이 초등·중등·고등 전체
  if (asst) setCurrentTeacher('');
  const lt = asst ? '조교' : lockedTeacher();
  if (lt && !asst) setCurrentTeacher(lt);
  ['landingTeacherSel', 'currentTeacherSel', 'textbookTeacherSel', 'studentsTeacherSel'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = teacherSelectHtml();
    el.disabled = !!lt;
    el.title = lt ? '로그인한 선생님이 담당 선생님으로 고정돼요' : '';
    el.value = getCurrentTeacher();
  });
}
function setCurrentTeacher(t) {
  if (window.KMMS && window.KMMS.demo) { demoTeacherPick = t || ''; return; }
  if (t) localStorage.setItem(CURRENT_TEACHER_KEY, t);
  else localStorage.removeItem(CURRENT_TEACHER_KEY);
}
// 원장님처럼 모든 학년·모든 학생을 채점/조회해야 하는 선생님 — 이 선생님을 고르면 담당 학생 제한 없이 전체가 다 보임
const ALL_ACCESS_TEACHERS = ['차성빈'];
// 조교 계정 — 담당 반 없이 초등·중등·고등 모든 학생을 채점/조회할 수 있음 (아이디 기준, 소문자)
const ASSISTANT_ACCOUNTS = ['kastle-6@kastlemath.local', 'kastle-7@kastlemath.local'];
function isAssistantAccount() {
  if (window.KMMS && window.KMMS.demo) return false;
  const s = window.KMMS && window.KMMS.staff;
  return !!(s && s.approved && ASSISTANT_ACCOUNTS.includes(String(s.email || '').toLowerCase()));
}
function hasAllAccess() { return isAssistantAccount() || ALL_ACCESS_TEACHERS.includes(getCurrentTeacher()); }
// 담당 선생님이 선택되어 있으면 그 선생님 학생만 남기고, 선택 안 했거나 전체 권한 선생님이면 그대로 반환
// 지금 화면이 어떤 범위의 데이터를 보여줘야 하는지: 입학테스트 화면은 'entrance', 학생 관리·대문은 'all'(전부), 나머지(캐치유테스트·교재)는 'regular'(입학테스트 제외)
function appScope() {
  const cl = document.body.classList;
  if (cl.contains('view-entrance')) return 'entrance';
  if (cl.contains('view-elem')) return 'elem';   // 데일리테스트 초등/중등 (화면 이름은 예전 그대로 'elem')
  if (cl.contains('view-students') || cl.contains('view-landing')) return 'all';
  return 'regular';
}
// 데일리테스트 회차: 데일리테스트 화면에서 만든 회차에 daily: true 를 붙여 둠.
// (2026-12-21 이전의 "캐치유테스트 초등" 회차(elem: true)는 미니캐치유라서 데일리가 아니라 캐치유테스트로 봄)
function isDailyRound(r) { return !!(r && r.daily); }
// 지금 화면에서 새로 만드는 회차에 그 화면의 표시를 붙임 (데일리테스트 화면 → daily)
function tagRoundForScope(r) { if (r && appScope() === 'elem') r.daily = true; return r; }
// 데일리테스트를 보는 학생: 초등·중등 (입학테스트 반 제외)
function isDailyStudent(st) { return !isEntranceStudent(st) && /^(초|중)/.test(st.examGrade || st.grade || ''); }
let studentsShowHidden = false;   // 학생 관리 화면에서만 켜지는 "숨긴 학생도 보기"
function inStudentScope(st) {
  const sc = appScope();
  if (st.hidden && !(sc === 'all' && studentsShowHidden)) return false;
  if (sc === 'all') return true;
  if (sc === 'elem') return isDailyStudent(st);
  if (sc === 'entrance') return isEntranceStudent(st);
  // 캐치유테스트: 초등반도 중고등과 똑같이 여기서 관리 (입학테스트 반만 뺌)
  return !isEntranceStudent(st);
}
function inRoundScope(r) {
  const sc = appScope();
  if (sc === 'all') return true;
  if (sc === 'elem') return isDailyRound(r);
  if (sc === 'entrance') return isEntranceRound(r);
  // 캐치유테스트: 초등 캐치유(예전 미니캐치유 포함)도 함께. 데일리테스트·입학테스트 회차는 뺌
  return !isEntranceRound(r) && !isDailyRound(r);
}
// retestOnly: 본시험지 없이 재시험지만 먼저 올려서 만든 임시 회차 — 업로드 현황판·재시험지 올리기에서만 쓰고, 채점·보고서에는 나오지 않음
function scopedRoundsAll() { return state.rounds.filter(inRoundScope); }
function scopedRounds() { return scopedRoundsAll().filter(r => !r.retestOnly); }
function filterByCurrentTeacher(students) {
  const t = getCurrentTeacher();
  const scoped = students.filter(inStudentScope);
  return t && !hasAllAccess() ? scoped.filter(s => s.teacher === t) : scoped;
}
// 학생 관리 목록·데일리 반별 현황판의 "담당 선생님 보기" 칸 (전체 / 다섯 선생님) — 로그인 선생님 고정과 별개로 원장·조교도 골라 볼 수 있게.
// 두 화면이 같은 값을 쓰고 이 컴퓨터에 기억함
const VIEW_TEACHER_KEY = 'kmms_view_teacher';
function viewTeacher() { try { const v = localStorage.getItem(VIEW_TEACHER_KEY) || ''; return TEACHER_OPTIONS.includes(v) ? v : ''; } catch (e) { return ''; } }
function fillViewTeacherSelects() {
  const v = viewTeacher();
  document.querySelectorAll('.view-teacher-sel').forEach(sel => {
    sel.innerHTML = '<option value="">담당 선생님: 전체</option>' + TEACHER_OPTIONS.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)} 선생님 반</option>`).join('');
    sel.value = v;
  });
}
function byViewTeacher(list) { const t = viewTeacher(); return t ? list.filter(s => s.teacher === t) : list; }
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.view-teacher-sel').forEach(sel => sel.addEventListener('change', () => {
    try { localStorage.setItem(VIEW_TEACHER_KEY, sel.value); } catch (e) {}
    fillViewTeacherSelects();
    try { renderStudents(); } catch (e) {}
    try { renderElemStatus(); } catch (e) {}
  }));
});
// 드롭다운용: 담당 선생님을 고르면 그 선생님 학생이 맨 위, 다른 선생님 반 학생은 아래에 따로 묶여서 함께 보임
// (숨기지 않아서 다른 반 학생도 바로 채점·조회할 수 있음). 담당 선생님을 안 고르면 전부 한 줄로.
function splitMineAndOthers(students) {
  const scoped = students.filter(inStudentScope);
  const t = getCurrentTeacher();
  if (!t) return { mine: scoped, others: [], t };
  return { mine: scoped.filter(s => s.teacher === t), others: scoped.filter(s => s.teacher !== t), t };
}
// 학생 드롭다운: 선생님별로 묶어서 보여줌. 로그인한(담당) 선생님 반이 맨 위, 그다음은 선생님 순서대로, 담당이 없는 학생은 맨 아래.
// 한 선생님 반 학생만 있으면 묶음 없이 그냥 목록으로 보여줌. 묶음 안의 순서는 넘겨받은 순서 그대로(예: 채점 완료 학생이 위).
function groupedOptions(mine, others, t, optFn) {
  const all = mine.concat(others);
  const byT = new Map();
  all.forEach(s => { const k = s.teacher || ''; if (!byT.has(k)) byT.set(k, []); byT.get(k).push(s); });
  const GR = ['초1','초2','초3','초4','초5','초6','중1','중2','중3','고1','고2','고3'];
  const gIdx = s => { const i = GR.indexOf(s.examGrade || s.grade); return i < 0 ? 99 : i; };
  // 선생님 안에서 반별로 묶음 — 반은 (그 반 학생들의) 가장 낮은 학년 순, 같으면 반 이름 순. 반이 하나뿐이면 묶지 않음
  const byClass = list => {
    const m = new Map();
    list.forEach(s => { const c = s.class || ''; if (!m.has(c)) m.set(c, []); m.get(c).push(s); });
    const keys = [...m.keys()].sort((a, b) => {
      if (a === '' || b === '') return a === '' ? 1 : -1;
      const ga = Math.min(...m.get(a).map(gIdx)), gb = Math.min(...m.get(b).map(gIdx));
      return ga - gb || a.localeCompare(b, 'ko');
    });
    return keys.map(c => ({ c, list: m.get(c) }));
  };
  if (byT.size <= 1) {
    const cl = byClass(all);
    if (cl.length <= 1) return all.map(optFn).join('');
    return cl.map(x => `<optgroup label="${x.c ? escapeHtml(x.c) : '반 미지정'}">${x.list.map(optFn).join('')}</optgroup>`).join('');
  }
  const rank = k => { const i = TEACHER_OPTIONS.indexOf(k); return k === '' ? 999 : (i < 0 ? 500 : i); };
  const keys = [...byT.keys()].sort((a, b) => (t && a === t ? -1 : t && b === t ? 1 : rank(a) - rank(b)));
  return keys.map(k => {
    const head = k ? escapeHtml(k) + (k === t ? ' (내 반)' : '') : '담당 미지정';
    return byClass(byT.get(k)).map(x => `<optgroup label="${head} · ${x.c ? escapeHtml(x.c) : '반 미지정'}">${x.list.map(optFn).join('')}</optgroup>`).join('');
  }).join('');
}

// 정답률 기준 난이도 6단계 (문항 하나 또는 시험지 전체 정답률에 공통으로 사용)
// 구간을 5%p씩 위로 옮겨서(예전 기준보다 높은 정답률이어야 "쉬움"으로 분류됨), 같은 정답률이라도
// 난이도 숫자가 예전보다 대략 0.4~0.6 정도 더 높게 나오도록 조정함
function difficultyTierByAccuracy(pct) {
  if (pct >= 95) return { n: 1, label: '하' };
  if (pct >= 85) return { n: 2, label: '중하' };
  if (pct >= 70) return { n: 3, label: '중' };
  if (pct >= 60) return { n: 4, label: '중상' };
  if (pct >= 50) return { n: 5, label: '상' };
  return { n: 6, label: '최상' };
}

// 난이도 숫자(1~6)를 라벨로 — 문항별 태그된 난이도 평균처럼 "정답률 기반"이 아닌 값을 표시할 때 씀
const DIFFICULTY_LABELS_BY_N = ['하', '중하', '중', '중상', '상', '최상'];
function difficultyLabelByN(n) { return DIFFICULTY_LABELS_BY_N[Math.round(n) - 1] || ''; }

// 회차(시험지) 전체의 정답률을 계산해 난이도로 환산 — 그 회차를 본 모든 학생의 실제 채점 결과 기반
function computeRoundOverallDifficulty(roundId) {
  const round = state.rounds.find(r => r.id === roundId);
  if (!round) return null;
  let correct = 0, total = 0;
  state.results.filter(r => r.roundId === roundId).forEach(r => {
    correct += round.total - new Set(r.wrong).size;
    total += round.total;
  });
  if (!total) return null;
  const pct = Math.round((correct / total) * 100);
  const tier = difficultyTierByAccuracy(pct);
  return { pct, ...tier };
}

function logoBlock() { return `<div class="logo-mark"><img src="logo.png" alt="KASTLE MATH" class="logo-icon"><span class="wordmark">KASTLE MATH</span></div>`; }

/* ---------- AI 연동 (Anthropic API, 브라우저에서 직접 호출) ---------- */

const API_KEY_STORAGE = 'catchu_api_key'; // 별도 저장 — 백업 파일(state)에는 절대 포함하지 않음

function getApiKey() { try { return localStorage.getItem(API_KEY_STORAGE) || ''; } catch (e) { return ''; } }
function setApiKey(key) { try { localStorage.setItem(API_KEY_STORAGE, key); } catch (e) {} }

// effort: 모델이 답하기 전에 "생각"하는 깊이(low/medium/high). 이 모델은 생각에 쓴 토큰도 max_tokens에서 같이 깎이므로,
// 단순 분류·글쓰기에는 낮춰야 생각만 하다가 한도가 차서 답이 잘리는 일이 없음
async function callClaudeAPI({ content, maxTokens = 16000, effort = 'medium' }) {
  if (window.KMMS && window.KMMS.demo) throw new Error('체험(guest) 모드에서는 AI 분석을 쓸 수 없어요.');
  const key = getApiKey();
  if (!key) throw new Error('API 키가 설정되지 않았어요. "API 키 설정"에서 먼저 입력해주세요.');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-5',
      max_tokens: maxTokens,
      output_config: { effort },
      messages: [{ role: 'user', content }],
    }),
  });
  if (!res.ok) {
    let msg = res.status + ' ' + res.statusText;
    try { const body = await res.json(); if (body?.error?.message) msg = body.error.message; } catch (e) {}
    throw new Error(msg);
  }
  const data = await res.json();
  const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text || '').join('');
  return { text, stopReason: data.stop_reason, usage: data.usage || null };
}

// 사용량(토큰)과 예상 비용 표시 — 모델 단가(100만 토큰당 입력 $2, 출력 $10)와 환율(1달러=1,400원 가정) 기준의 어림값.
// 출력 토큰에는 AI가 "생각"하는 데 쓴 토큰도 포함되어 있음(같은 단가로 청구됨)
const API_PRICE_USD_PER_MTOK = { input: 2, output: 10 };
const KRW_PER_USD = 1400;
function addUsage(a, b) {
  return { input_tokens: (a?.input_tokens || 0) + (b?.input_tokens || 0), output_tokens: (a?.output_tokens || 0) + (b?.output_tokens || 0) };
}
function usageCostText(u) {
  if (!u) return '';
  const inTok = u.input_tokens || 0, outTok = u.output_tokens || 0;
  const won = (inTok * API_PRICE_USD_PER_MTOK.input + outTok * API_PRICE_USD_PER_MTOK.output) / 1e6 * KRW_PER_USD;
  const wonTxt = won < 1 ? '1원 미만' : `약 ${Math.round(won).toLocaleString('ko-KR')}원`;
  return ` · 사용량: 입력 ${inTok.toLocaleString('ko-KR')} + 출력 ${outTok.toLocaleString('ko-KR')} 토큰, ${wonTxt}`;
}

function extractJson(text, stopReason) {
  let t = (text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch (err) {
    if (stopReason === 'max_tokens') throw new Error('AI가 분석하다가 길이 한도에 걸려 답이 잘렸어요. 다시 한 번 눌러주세요.');
    throw new Error('AI 응답을 이해하지 못했어요. 다시 시도해주세요.');
  }
}

// 이 학년에서 이미 등록된 시험지가 쓰고 있는 "대단원 - 중단원" 이름 목록 — 같은 단원은 항상 같은 이름으로 쓰게 해서
// 보고서 카드가 이름 차이(띄어쓰기·표현) 때문에 쪼개지지 않게 함
function knownUnitsForGrade(grade) {
  if (!grade) return [];
  const set = new Set();
  state.rounds.filter(r => r.grade === grade).forEach(r => (r.types || []).forEach(t => {
    const parts = (t.unit || '').split(' - ').map(s => s.trim()).filter(Boolean);
    if (parts.length >= 2) set.add(parts.slice(0, 2).join(' - '));
  }));
  return Array.from(set).sort().slice(0, 60);
}

// 학년을 아직 안 골랐을 때(시험지에 적힌 학년을 AI가 읽어서 채움) 쓰는, 학년별로 이미 등록된 "대단원 - 중단원" 목록
function knownUnitsByGrade() {
  const out = {};
  state.rounds.forEach(r => (r.types || []).forEach(t => {
    const parts = (t.unit || '').split(' - ').map(s => s.trim()).filter(Boolean);
    if (parts.length < 2 || !r.grade) return;
    (out[r.grade] = out[r.grade] || new Set()).add(parts.slice(0, 2).join(' - '));
  }));
  Object.keys(out).forEach(g => { out[g] = Array.from(out[g]).sort().slice(0, 30); });
  return out;
}

const EXAM_ANALYSIS_PROMPT_TEMPLATE = (total, knownUnits = [], grade = '', gradeUnits = null) => `다음은 초·중·고 수학 시험지 이미지입니다. 이 시험지는 총 ${total}문항입니다. (시험지에 표시된 실제 총 문항 수가 다르면 total에 실제 문항 수를 적어주세요.)
시험지에 표시된 유형(또는 단원) 구분을 참고하여 문항 번호를 유형별로 묶고, 각 유형이 대한민국 2022 개정 수학과 교육과정의 어떤 단원에 해당하는지 "대단원 - 중단원 - 소단원" 3단계로 판단해주세요 (예: "도함수의 활용 - 접선의 방정식과 평균값 정리 - 접선의 기울기"). 대단원·중단원은 교과서의 큰 챕터/절 단위로 크게 잡고, 소단원에 문항의 구체적인 개념을 적으세요.
유형명(name)은 시험지에 문항마다 인쇄된 유형 이름이 있으면 그 이름을 그대로 쓰세요. 이름이 같거나 "(1)", "(2)", "①"처럼 번호만 다른 것은 하나의 유형으로 합쳐서 문항 번호를 한데 묶으세요 (예: "원의 접선의 방정식(1)", "(2)", "(3)" → "원의 접선의 방정식" 하나). 인쇄된 유형 이름이 없을 때만 직접 굵직하게 묶어주세요 (같은 단원 안에서 유형이 2~3개를 넘지 않게).
유형은 중단원 이름이 아니라 소단원(구체적인 개념·풀이) 수준으로 구분하세요. 중단원 하나를 통째로 유형 하나로 만들지 말고, 개념이나 풀이 방식이 다른 문항은 서로 다른 유형으로 나누되(예: 접선이면 "접선의 길이", "기울기가 주어진 접선", "원 밖의 한 점에서 그은 접선"처럼), 개념과 풀이가 같은 문항만 하나로 묶으세요. 대단원은 초·중등은 교과서의 대단원 이름(예: 소인수분해, 정수와 유리수, 문자와 식, 기본 도형, 입체도형, 통계), 고등은 과목의 대단원 이름(예: 도형의 방정식, 집합과 명제)으로 쓰고, "수와 연산", "기하", "함수", "확률과 통계" 같은 영역 이름은 대단원으로 쓰지 마세요.${knownUnits.length ? `
같은 단원은 항상 같은 이름으로 써야 합니다. 이 학년(${grade})에서 이미 쓰고 있는 "대단원 - 중단원" 목록이에요. 문항이 이 중 어느 단원에 해당하면 철자와 띄어쓰기까지 목록의 이름을 글자 그대로 쓰고, 어느 것에도 맞지 않는 새 단원일 때만 새 이름을 만드세요:
${knownUnits.map(u => '- ' + u).join('\n')}` : (gradeUnits && Object.keys(gradeUnits).length ? `
같은 단원은 항상 같은 이름으로 써야 합니다. 아래는 학년별로 이미 쓰고 있는 "대단원 - 중단원" 목록이에요. 시험지의 학년에 해당하는 목록 중 문항이 맞는 단원이 있으면 철자와 띄어쓰기까지 글자 그대로 쓰고, 어느 것에도 맞지 않는 새 단원일 때만 새 이름을 만드세요:
${Object.keys(gradeUnits).map(g => '[' + g + ']\n' + gradeUnits[g].map(u => '- ' + u).join('\n')).join('\n')}` : '')}
또한 문항 하나하나마다(전체 문항 각각에 대해) 다음 두 가지를 판단해주세요:
- 난이도: 문항별 정답률이 시험지에 표시되어 있다면 그 정답률을 기준으로 아래 표에 따라 매겨주세요. 정답률 정보가 없다면(신규 시험지 등) 문제 내용을 보고 합리적으로 추정해주세요.
  95% 이상 → 1(하) · 85~95% → 2(중하) · 70~85% → 3(중) · 60~70% → 4(중상) · 50~60% → 5(상) · 50% 미만 → 6(최상)
- 핵심역량: 문제해결/추론/의사소통/연결/정보처리 중 그 문항을 푸는 데 "주로 요구되는 사고 과정"이 무엇인지 하나를 판단해주세요. 객관식/단답형이라도 상관없어요 — 서술형인지 여부가 아니라, 문제를 푸는 데 어떤 역량이 핵심인지로 판단하세요. 같은 유형 안에서도 문항마다 다를 수 있으니 문항별로 판단하고, 아래 기준을 참고해 다섯 역량이 실제 문항 성격에 맞게 고루 나오도록 해주세요 (문제해결/추론 두 가지로만 쏠리지 않게 주의):
  - 문제해결: 여러 단계의 풀이 전략을 세워야 답이 나오는 복합적인 문제, 배운 개념을 낯선 상황에 응용해야 하는 문제
  - 추론: 주어진 조건에서 논리적으로 결론을 이끌어내거나 성질·공식이 성립하는 이유를 따져야 하는 문제
  - 의사소통: 그래프·표·도형 등 수학적 표현을 읽고 해석하는 문제, 식↔그래프↔표 사이를 변환하는 문제 (서술형이 아니라 객관식이어도 해당됩니다)
  - 연결: 실생활 소재의 문장제(word problem)처럼 수학을 현실 상황과 이어서 푸는 문제, 서로 다른 단원·영역의 개념이 한 문제에 함께 쓰이는 융합 문제(예: 함수+도형, 방정식+통계), 배운 개념을 다른 단원 개념과 연결지어야 하는 문제는 모두 연결로 판단하세요
  - 정보처리: 표·통계·여러 조건 등 주어진 자료를 정리·계산해서 처리하는 문제, 공식에 값을 대입해 기계적으로 계산하는 문제

문항마다 그 문항이 속한 교육과정 학년-학기를 terms에 "중1-1"(학년-학기) 형식으로 적어주세요. 시험지에 출제 출처(예: "중1 1학기", "중2 1학기중간")가 인쇄돼 있으면 그대로 따르고, 없으면 문항 내용이 속한 교육과정(2022 개정)의 학년·학기를 판단하세요. 고등 공통수학1은 "고1-1", 공통수학2는 "고1-2"로 적고, 학기를 알 수 없으면 해당 문항은 빼세요.

시험지 맨 위 제목에 "9월 5주차"처럼 주차가 인쇄돼 있으면, 그 주차를 week에 "9-5" 형식(월-주차 숫자)으로, 시험지에 인쇄된 제목을 printedTitle에 그대로 적어주세요. 주차가 인쇄돼 있지 않으면 week는 빈 문자열("")로 두세요 (파일 이름이나 추측으로 채우지 마세요).

이 시험지가 몇 학년 교육과정인지 반드시 grade에 ${gradeRangeText()} 중 하나로("고1" 형식) 적어주세요. 제목이나 머리글에 학년이 인쇄돼 있으면("고1", "중2", "초5-1", "중1 LEVEL TEST" 같은 표기) 그대로 따르고 gradeBasis에 "printed"를, 인쇄돼 있지 않으면 문항 내용이 속한 대한민국 2022 개정 교육과정(단원·개념·난이도)을 보고 가장 알맞은 학년 하나를 판단해서 gradeBasis에 "content"를 적어주세요. grade는 절대 비워두지 마세요 (여러 학년에 걸친 시험지면 문항 대부분이 속한 학년으로).
시험지에 실시일자(예: 2026.09.17)가 인쇄돼 있으면 date에 "YYYY-MM-DD" 형식으로, 없거나 "-"이면 빈 문자열("")로 적어주세요 (추측으로 채우지 마세요).

아래 JSON 형식으로만 응답하세요. 다른 설명이나 마크다운 없이 JSON 객체만 출력하세요:
{
  "grade": "고1",
  "gradeBasis": "printed",
  "date": "2026-09-17",
  "week": "9-5",
  "printedTitle": "[캐치유] 9월 5주차",
  "total": ${total},
  "types": [
    { "name": "유형명", "unit": "대단원 - 중단원 - 소단원", "questions": [1,2,3] }
  ],
  "difficulty": { "1": 2, "2": 3 },
  "competency": { "1": "문제해결", "2": "추론" },
  "terms": { "1": "중1-1", "2": "중1-2" }
}`;

// "9-5주차" 같은 표기에 해당하는 금요일을 날짜 목록에서 찾음. 주차에는 연도가 없어서 같은 표기가 다른 해에도 있으므로,
// 오늘 기준 최근 10주 ~ 앞으로 5주 안에서 오늘과 가장 가까운 금요일만 고름 (엉뚱하게 먼 날짜로 맞추는 실수를 막기 위함)
function findFridayOptionForWeek(dateSel, label) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const DAY = 86400000;
  const candidates = Array.from(dateSel.options).filter(o => {
    if (dateToWeekLabel(o.value) !== label) return false;
    const diffDays = (new Date(o.value + 'T00:00:00') - today) / DAY;
    return diffDays >= -70 && diffDays <= 35;
  });
  candidates.sort((a, b) => Math.abs(new Date(a.value + 'T00:00:00') - today) - Math.abs(new Date(b.value + 'T00:00:00') - today));
  return candidates[0] || null;
}

// AI가 시험지에서 읽은 주차(week "9-5")로 날짜를 그 주 금요일에 맞추고, 제목에 주차가 없으면 시험지에 인쇄된 제목을 넣음.
// 파일 이름 등으로 이미 들어간 제목의 주차와 시험지에 인쇄된 주차가 다르면 인쇄된 쪽을 따르고 경고 문구를 돌려줌.
// 시험지에 인쇄된 학년을 읽어서 학년 칸을 자동으로 채움 (고르지 않아도 됨). 이미 다른 학년이 골라져 있으면 시험지에 적힌 학년을 따름.
let roundGradeLocked = false;   // 선생님이 학년을 직접 지정한 경우 — AI가 시험지 내용으로 학년을 바꾸지 못하게 함
function applyPrintedGrade(json) {
  if (editingRoundId) return '';
  // 캐치유테스트 초등: 초등 학생이 윗학년(중1 등) 과정을 배워도 시험 학년은 초등 그대로 둠 — 학년을 시험지 내용으로 바꾸지 않음
  if (appScope() === 'elem' && isElementaryGrade(document.getElementById('roundGrade').value)) return ' · 초등 학생이라 학년은 ' + document.getElementById('roundGrade').value + ' 그대로 두고 시험지 내용 기준으로 분석했어요.';
  const m = String(json.grade || '').match(/(초|중|고)\s*([1-6])/);
  if (!m) return '';
  const g = m[1] + m[2];
  const sel = document.getElementById('roundGrade');
  if (roundGradeLocked && sel.value) return sel.value === g ? '' : ` · AI는 ${g} 과정으로 봤지만 지정하신 ${sel.value} 그대로 뒀어요.`;
  if (!gradeAllowed(g)) return ` · AI는 ${g}로 봤지만 이 계정은 ${allowedLevels().join('·')}등 시험지만 올려서 학년을 바꾸지 않았어요. 학년을 직접 골라주세요.`;
  if (sel.value === g || !Array.from(sel.options).some(o => o.value === g)) return '';
  const prev = sel.value;
  sel.value = g;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  const how = json.gradeBasis === 'content' ? '문항 내용(교육과정)을 보고' : '시험지에 적힌 대로';
  return prev
    ? ` · ${how} 학년을 ${g}(으)로 바꿨어요 (골라둔 ${prev}와 달라서 확인해주세요).`
    : ` · ${how} 학년을 ${g}(으)로 자동 선택했어요.`;
}
// 시험지에 인쇄된 실시일자(YYYY-MM-DD) — 오늘 기준 너무 먼 날짜(예전 양식에 남은 날짜 등)는 믿지 않음
function printedDateOf(json) {
  const s = String(json.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const diff = (new Date(s + 'T00:00:00') - new Date(toISODate(new Date()) + 'T00:00:00')) / 86400000;
  return diff >= -120 && diff <= 45 ? s : '';
}
function applyPrintedWeek(json) {
  if (editingRoundId) return '';
  const gradeNow = document.getElementById('roundGrade').value;
  if (appScope() === 'elem') {   // 데일리테스트: 주차가 아니라 날짜별 회차
    const pd = printedDateOf(json);
    if (pd) { setRoundDate(pd); return ` · 시험지에 적힌 날짜 ${pd}로 선택했어요.`; }
    const d = defaultRoundDate(gradeNow); setRoundDate(d);
    return ` · 시험지에 날짜가 없어서 올린 날(${d})로 정했어요.`;
  }
  const wk = String(json.week || '').match(/^\s*(\d{1,2})\s*[-월]\s*(\d)/);
  if (!wk) {
    const pd = printedDateOf(json);
    if (pd) { setRoundDate(pd); return ` · 시험지에 적힌 날짜 ${pd}로 선택했어요.`; }
    const d = defaultRoundDate(gradeNow); setRoundDate(d);
    return ` · 시험지에 주차·날짜가 없어서 올린 날 이후 가장 가까운 금요일(${d})로 정했어요.`;
  }
  const label = `${parseInt(wk[1], 10)}-${wk[2]}주차`;
  const titleInput = document.getElementById('roundTitle');
  const weekRe = /(\d{1,2})\s*(?:월|-)\s*(\d)\s*주\s*차/;
  let note = '';
  const typed = titleInput.value.match(weekRe);
  const typedLabel = typed ? `${parseInt(typed[1], 10)}-${typed[2]}주차` : '';
  if (typedLabel && typedLabel !== label) note = ` ⚠ 제목(${typedLabel})과 시험지에 적힌 주차(${label})가 달라요. 시험지 기준으로 맞췄으니 확인해주세요.`;
  const printed = String(json.printedTitle || '').trim();
  const dateSel = document.getElementById('roundDate');
  const opt = findFridayOptionForWeek(dateSel, label);
  // 날짜를 못 찾았으면 제목도 바꾸지 않음 (제목과 날짜가 서로 다른 주차를 가리키는 일이 없도록)
  if (!opt) { const d = defaultRoundDate(gradeNow); setRoundDate(d); return ` (시험지의 ${label}에 맞는 날짜를 못 찾아서 올린 날 이후 가장 가까운 금요일(${d})로 정했어요)`; }
  if ((!typedLabel || typedLabel !== label) && printed && weekRe.test(printed)) titleInput.value = printed;
  setRoundDate(opt.value);
  return ` · 시험지에 적힌 ${label}에 맞춰 날짜를 ${opt.textContent}로 선택했어요.` + note;
}

// 토·일요일에 올린 시험지에 주차·날짜가 없으면 "올린 날 이후 금요일"로 추측하지 않고 몇 주차 시험지인지 물어봄
// (초등은 날짜별 회차라 당일로 정하고, 입학테스트는 주차를 쓰지 않으므로 묻지 않음)
function needsWeekAsk(json) {
  if (editingRoundId || appScope() === 'entrance' || pendingElemExtras) return false;
  const g = document.getElementById('roundGrade').value;
  if (!g || appScope() === 'elem') return false;
  const day = new Date().getDay();
  if (day !== 0 && day !== 6) return false;
  if (/^\s*(\d{1,2})\s*[-월]\s*(\d)/.test(String(json.week || ''))) return false;
  return !printedDateOf(json);
}
// 주차를 고르는 작은 창 — 고르면 그 주 금요일 날짜(YYYY-MM-DD)를, "건너뛰기"면 빈 문자열을 돌려줌
function askWhichWeek() {
  return new Promise(resolve => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const base = new Date(today); base.setDate(today.getDate() + (5 - today.getDay() + 7) % 7); // 다가오는 금요일
    let opts = '<option value="">주차를 선택하세요</option>';
    for (let i = -2; i <= 5; i++) {
      const d = new Date(base); d.setDate(base.getDate() + i * 7);
      opts += `<option value="${toISODate(d)}">${dateToWeekLabel(toISODate(d))} · ${d.getMonth() + 1}/${d.getDate()}(금)</option>`;
    }
    const wrap = document.createElement('div');
    wrap.id = 'askWeekModal';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;';
    wrap.innerHTML = `<div style="background:#fff;border-radius:10px;padding:20px;width:100%;max-width:360px;font-family:inherit;">
      <div style="font-size:17px;font-weight:700;margin-bottom:6px;">몇 주차 시험지인가요?</div>
      <div class="field-hint" style="margin-bottom:12px;">주말에 올렸고 시험지에 주차·날짜가 없어서 직접 알려주셔야 해요.</div>
      <select id="askWeekSel" style="width:100%;padding:10px;font-size:15px;margin-bottom:14px;">${opts}</select>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn ghost" id="askWeekSkip">건너뛰기 (다음 금요일)</button>
        <button type="button" class="btn primary" id="askWeekOk" disabled>확인</button>
      </div></div>`;
    document.body.appendChild(wrap);
    const sel = wrap.querySelector('#askWeekSel'), ok = wrap.querySelector('#askWeekOk');
    const done = v => { wrap.remove(); resolve(v); };
    sel.addEventListener('change', () => { ok.disabled = !sel.value; });
    ok.addEventListener('click', () => done(sel.value));
    wrap.querySelector('#askWeekSkip').addEventListener('click', () => done(''));
  });
}

// 분석이 끝나면 (새 시험지이고 학년·날짜가 정해져 있으면) 항상 회차로 자동 저장함
function maybeAutoSaveRound(status) {
  if (editingRoundId) return false;
  if (!document.getElementById('roundGrade').value || !document.getElementById('roundDate').value) {
    status.textContent += ' · 학년을 판단하지 못했어요. 학년을 고른 뒤 "회차 저장"을 눌러주세요.';
    return false;
  }
  document.getElementById('roundForm').requestSubmit();
  return true;
}

async function analyzeExamWithAI() {
  const btn = document.getElementById('aiAnalyzeBtn');
  const status = document.getElementById('aiAnalyzeStatus');
  if (!pendingExamFile || !pendingExamFile.dataUrl) {
    status.textContent = '먼저 시험지를 업로드해주세요 (이미지나 PDF, 50MB 이하).';
    status.style.color = 'var(--critical)';
    return;
  }
  const total = parseInt(document.getElementById('roundTotal').value, 10) || 30;
  const mediaMatch = pendingExamFile.dataUrl.match(/^data:([^;]+);base64,(.*)$/s);
  if (!mediaMatch) { status.textContent = '시험지 파일을 읽을 수 없어요.'; return; }
  const [, mediaType, base64] = mediaMatch;
  const isPdf = mediaType === 'application/pdf';
  const fileBlock = isPdf
    ? { type: 'document', source: { type: 'base64', media_type: mediaType, data: base64 } }
    : { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } };

  btn.disabled = true;
  status.style.color = 'var(--muted)';
  status.textContent = '분석 중이에요... (몇 초에서 1분 정도 걸려요)';
  let usage = null;
  try {
    const examGrade = document.getElementById('roundGrade').value;
    const analysisContent = [fileBlock, { type: 'text', text: EXAM_ANALYSIS_PROMPT_TEMPLATE(total, knownUnitsForGrade(examGrade), examGrade, examGrade ? null : knownUnitsByGrade()) }];
    let { text, stopReason, usage: u1 } = await callClaudeAPI({ content: analysisContent, maxTokens: 16000, effort: 'medium' });
    usage = u1;
    if (stopReason === 'max_tokens') {
      // 생각에 토큰을 다 써서 답이 잘린 경우 — 생각을 줄이고 한도를 늘려 자동으로 한 번 더 시도함
      status.textContent = '분석이 길어져서 한 번 더 시도하고 있어요...';
      const retry = await callClaudeAPI({ content: analysisContent, maxTokens: 24000, effort: 'low' });
      text = retry.text; stopReason = retry.stopReason;
      usage = addUsage(usage, retry.usage); // 재시도분까지 합산
    }
    const json = extractJson(text, stopReason);
    if (!Array.isArray(json.types) || !json.types.length) throw new Error('분석 결과가 비어있어요. 시험지 사진이 잘 보이는지 확인해주세요.');
    document.getElementById('typeRows').innerHTML = '';
    json.types.forEach(t => addTypeRow(t.name || '', rangeToString(t.questions || []), t.unit || ''));
    if (json.total) document.getElementById('roundTotal').value = json.total;
    pendingDifficulty = (json.difficulty && typeof json.difficulty === 'object') ? json.difficulty : null;
    pendingCompetency = (json.competency && typeof json.competency === 'object') ? json.competency : null;
    pendingTerms = (json.terms && typeof json.terms === 'object') ? json.terms : null;
    updateCoverageHint();
    let weekNote = applyPrintedGrade(json); // 시험지에 적힌 학년을 먼저 채우고, 그 학년 기준으로 날짜를 맞춤
    if (needsWeekAsk(json)) {
      status.textContent = '몇 주차 시험지인지 알려주세요…';
      const picked = await askWhichWeek();
      if (picked) { setRoundDate(picked); weekNote += ` · 선택하신 ${dateToWeekLabel(picked)}(${picked})로 정했어요.`; }
      else weekNote += applyPrintedWeek(json);
    } else {
      weekNote += applyPrintedWeek(json);
    }
    if (isElementaryGrade(document.getElementById('roundGrade').value)) {
      pendingDifficulty = elementaryFixedDifficulty(parseInt(document.getElementById('roundTotal').value, 10) || total);
      weekNote += ' · 초등 시험지라 난이도는 "중하"로 고정했어요.';
    }
    document.getElementById('manualFallback').open = true;
    status.style.color = weekNote.includes('⚠') || weekNote.includes('직접') ? 'var(--warn-ink)' : 'var(--good)';
    status.textContent = '분석 완료! 아래에서 내용을 확인하고 회차를 저장하세요.' + weekNote + usageCostText(usage);
    toast('AI 분석이 끝났어요.');
    // 분석 결과를 바로 회차로 저장 (잘못됐으면 목록의 "수정"으로 고치면 됨)
    if (maybeAutoSaveRound(status)) {
      status.style.color = 'var(--good)';
      status.textContent = '분석 완료! 회차로 자동 저장했어요.' + weekNote + usageCostText(usage) + ' (고칠 곳은 아래 목록에서 "수정")';
    }
  } catch (err) {
    console.error(err);
    status.style.color = 'var(--critical)';
    status.textContent = '분석 실패: ' + err.message + usageCostText(usage);
  } finally {
    btn.disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const keyInput = document.getElementById('apiKeyInput');
  const keyStatus = document.getElementById('apiKeyStatus');
  if (keyInput) {
    keyInput.value = getApiKey();
    if (getApiKey()) keyStatus.textContent = '저장된 키가 있어요.';
    document.getElementById('saveApiKeyBtn').addEventListener('click', () => {
      setApiKey(keyInput.value.trim());
      keyStatus.textContent = '저장했어요.';
      toast('API 키를 저장했어요.');
    });
  }
  const analyzeBtn = document.getElementById('aiAnalyzeBtn');
  if (analyzeBtn) analyzeBtn.addEventListener('click', analyzeExamWithAI);
});

/* ---------- 공용 회차 내보내기용 (GitHub 자동 공유·토큰 기능은 없앰 — 회차는 서버가 모든 선생님에게 동기화함) ---------- */
// 예전에 이 컴퓨터에 저장해 둔 GitHub 토큰은 지움
try { localStorage.removeItem('catchu_gh_token'); } catch (e) {}

// 공용 파일에 올릴 회차 내용 — 시험지 원본(examFile)과 이 컴퓨터 학생 연결(studentId)은 빼고,
// 이름 전체가 들어간 예전 방식 개별시험지는 개인정보라서 아예 올리지 않음(null)
function sharedRoundPayload(r) {
  if (r.retestOnly || (r.studentName && !r.individual)) return null;
  const { examFile, studentId, examPath, examName, examBy, examAt, retestPath, retestName, retestBy, retestAt, retestAnsPath, retestAnsName, retestAnsBy, retestAnsAt, retestInfo, mainInfo, examRange, mainInfoTried, diffRepairTried, ...rest } = r;   // 서버 파일 경로·읽어 둔 유형표는 공용(GitHub) 파일에 넣지 않음
  return rest;
}

// 큰 앱 데이터는 IndexedDB에 저장함 (store.js). store.js가 없으면 예전처럼 localStorage를 씀
const appStore = window.KMMSStore || { getItem: k => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v), removeItem: k => { localStorage.removeItem(k); return Promise.resolve(); } };
if (window.KMMSStore) window.KMMSStore.onError = () => { try { toast('저장 실패: 이 컴퓨터에 저장하지 못했어요. 새로고침 후에도 계속되면 원장님께 알려 주세요.'); } catch (e) {} };
let state = loadState();
let editingRoundId = null;
let editingStudentId = null;
let pendingExamFile = null;
let pendingDifficulty = null;
let pendingCompetency = null;
let pendingTerms = null;
let pendingAnswers = null;
let pendingElemExtras = null;   // 데일리테스트: 반 칸에서 올린 시험지를 그 반의 데일리 회차로(dailyClass), 예전 방식은 학생 개별 회차로 저장할 때 쓰는 값
// 채점 입력에서 마지막으로 저장한 학생 — 재시험 탭으로 넘어갔을 때 그 학생이 바로 선택되어 있게 씀
let lastScoredStudentId = null;

// 보고서 탭의 "기간" 드롭다운 기본값 — 이번 배포 기준 보고서 발행 기간(8-3주차~9-3주차)을 고정으로 기본 설정함.
// 다음 달 배치에는 이 두 날짜만 그때 기간의 시작/끝 회차 날짜로 바꿔주면 됨.
const DEFAULT_REPORT_FROM_DATE = '2026-09-28'; // 10-1주차가 시작되는 월요일 (보고서 기본 기간의 시작)
const DEFAULT_REPORT_TO_DATE = '9999-12-31';   // 최신 주차까지
// 보고서 탭에서 마지막으로 기간을 세팅해준 학생 — 같은 학생이면 선생님이 고른 기간을 유지하고,
// 다른 학생으로 바뀌면 항상 위 기본 기간으로 다시 리셋되게 함
let lastReportRangeStudentId = undefined;
// 보고서 기간 안에서 선생님이 체크를 끈(보고서에서 뺀) 회차들 — 학생별로 기억 { studentId: Set(roundId) }
const reportExcludedRounds = {};
function reportExcludedSet(studentId) {
  if (!reportExcludedRounds[studentId]) reportExcludedRounds[studentId] = new Set();
  return reportExcludedRounds[studentId];
}

/* ---------- state ---------- */

function loadState() {
  try {
    const raw = appStore.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (!data.teacherNotes) data.teacherNotes = {};
      if (!data.retests) data.retests = [];
      if (!data.gradeOverrides) data.gradeOverrides = {};
      if (!data.difficultyOverrides) data.difficultyOverrides = {};
      if (!data.reportHidden) data.reportHidden = {};
      if (!data.textbook) data.textbook = { books: [], results: [] };
      if (!Array.isArray(data.textbook.results)) data.textbook.results = [];
      if (!data.sharedRoundIds) data.sharedRoundIds = [];
      if (!data.studentDone) data.studentDone = {};
      if (!data.studentMemo) data.studentMemo = {};
      if (!data.studentMemoRetest) data.studentMemoRetest = {};
      if (!Array.isArray(data.reportLog)) data.reportLog = [];
      if (!data.feedbackUnits) data.feedbackUnits = {};
      return data;
    }
  } catch (e) { console.warn('load failed', e); }
  return { students: [], rounds: [], results: [], teacherNotes: {}, retests: [], gradeOverrides: {}, difficultyOverrides: {}, reportHidden: {}, textbook: { books: [], results: [] }, sharedRoundIds: [], studentDone: {}, studentMemo: {}, studentMemoRetest: {} };
}

// 서버(비공개 저장소)에 이미 올라간 시험지는 이 컴퓨터에 파일 사본을 남기지 않음 — 사본이 쌓이면 브라우저 저장공간(약 5MB)이 차서 저장이 실패함
function freeLocalExamCopies() {
  let n = 0;
  (state.rounds || []).forEach(r => {
    if (r.examFile && r.examFile.dataUrl && r.examPath) { r.examFile = { name: r.examFile.name, dataUrl: null, size: r.examFile.size }; n++; }
  });
  return n;
}
function saveState() {
  try {
    appStore.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    // (예전 localStorage 방식으로 동작할 때만) 저장공간이 부족하면 서버에 올라간 시험지의 이 컴퓨터 사본부터 정리하고 한 번 더 시도함
    const n = freeLocalExamCopies();
    try {
      appStore.setItem(STORAGE_KEY, JSON.stringify(state));
      toast(`저장공간이 부족해서 이 컴퓨터에 남아 있던 시험지 사본 ${n}개를 정리했어요 (서버에는 그대로 있어요).`);
    } catch (e2) {
      toast('저장 실패: 이 컴퓨터의 브라우저 저장공간이 가득 찼어요. 원장님께 알려 주세요.');
    }
  }
}

/* ---------- utils ---------- */

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 동명이인 구분용으로 이름 뒤에 붙인 숫자(예: "황서윤2")는 학원 관리 화면에서만 필요하고
// 학부모에게 나가는 리포트/PDF에는 보이면 안 되므로, 리포트를 만들 때만 이 함수로 떼어내서 씀
function displayName(name) {
  return String(name || '').replace(/\d+$/, '');
}

// 학교명 끝의 초/중/고와 학년 앞의 초/중/고가 겹치면(예: "도담초"+"초5") 하나로 합침 — "도담초5"
function schoolGradeText(school, grade) {
  school = String(school || '').trim();
  grade = String(grade || '').trim();
  if (!school) return grade || '-';
  if (!grade) return school;
  if (['초', '중', '고'].includes(school.slice(-1)) && school.slice(-1) === grade.slice(0, 1)) {
    return school + grade.slice(1);
  }
  return school + grade;
}

function hasBatchim(str) {
  const c = String(str).trim().slice(-1).charCodeAt(0);
  if (c < 0xAC00 || c > 0xD7A3) return false;
  return (c - 0xAC00) % 28 !== 0;
}
function josa(word, withB, withoutB) { return escapeHtml(word) + (hasBatchim(word) ? withB : withoutB); }

function shortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d)) return iso;
  return (d.getMonth() + 1) + '.' + d.getDate();
}

function toISODate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// 캐치유테스트는 매주 금요일만 봄 — 금요일만 고를 수 있는 선택지를 만들어줌 (지난 8주 ~ 앞으로 26주)
function populateFridaySelect(selectEl, keepValue) {
  const today = new Date();
  const day = today.getDay(); // 0=일 ... 5=금 ... 6=토
  const diffToFriday = (5 - day + 7) % 7;
  const nearestFriday = new Date(today);
  nearestFriday.setDate(today.getDate() + diffToFriday);

  const fridays = [];
  for (let i = -8; i <= 26; i++) {
    const d = new Date(nearestFriday);
    d.setDate(nearestFriday.getDate() + i * 7);
    fridays.push(d);
  }
  const options = fridays.map(d => {
    const iso = toISODate(d);
    // 월/일을 항상 2자리로 맞춰서(예: 09월 05일) 글자 수가 날짜마다 달라도 (금) 위치가 흔들리지 않게 함
    return `<option value="${iso}">${String(d.getMonth() + 1).padStart(2, '0')}월 ${String(d.getDate()).padStart(2, '0')}일 (금)</option>`;
  });
  // 기존 데이터의 날짜가 금요일이 아니거나 목록 범위 밖이면(과거 회차 등) 선택 유지를 위해 추가해둠
  if (keepValue && !fridays.some(d => toISODate(d) === keepValue)) {
    options.unshift(`<option value="${keepValue}">${keepValue} (금요일 아님)</option>`);
  }
  selectEl.innerHTML = options.join('');
  if (keepValue) selectEl.value = keepValue;
  else selectEl.value = toISODate(nearestFriday);
}

const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
function weekdayKo(iso) { return WEEKDAY_KO[new Date(iso + 'T00:00:00').getDay()]; }
// 초등은 금요일 주간 시험이 아니라 등원하는 날마다 시험을 보므로 회차를 날짜(요일)로 지정함
function isElementaryGrade(g) { return /^초/.test(g || ''); }
// 초등부 학생의 재시험지·오답 모음에는 문제마다 식을 쓰는 풀이 줄(5줄)을 넣음 — 학생 학년(없으면 회차 학년)이 초등일 때만
function retestWorkLines(student, round) { const g = (student && (student.examGrade || student.grade)) || (round && round.grade) || ''; return isElementaryGrade(g); }
const ELEMENTARY_DAILY_UNTIL = '2026-12-18'; // 이 날짜까지는 등원일마다 시험
// 초등 시험지의 문항별 난이도는 전부 2("중하")로 고정
function elementaryFixedDifficulty(total) {
  const d = {};
  for (let q = 1; q <= (total || 30); q++) d[q] = 2;
  return d;
}

// 초등: 월~금 모든 평일을 고를 수 있는 목록 (지난 30일 ~ 12월 18일, 그 뒤여도 최소 2주 앞까지). 기본 선택은 오늘(평일이 아니면 다음 평일)
function populateDailySelect(selectEl, keepValue) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = new Date(today); start.setDate(today.getDate() - 30);
  const minEnd = new Date(today); minEnd.setDate(today.getDate() + 14);
  const until = new Date(ELEMENTARY_DAILY_UNTIL + 'T00:00:00');
  const end = until > minEnd ? until : minEnd;
  const days = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    if (d.getDay() >= 1 && d.getDay() <= 5) days.push(new Date(d));
  }
  const options = days.map(d => `<option value="${toISODate(d)}">${String(d.getMonth() + 1).padStart(2, '0')}월 ${String(d.getDate()).padStart(2, '0')}일 (${WEEKDAY_KO[d.getDay()]})</option>`);
  // 기본값은 당일 (주말이라 평일 목록에 없으면 따로 끼워 넣음)
  const must = keepValue || toISODate(today);
  if (!days.some(d => toISODate(d) === must)) {
    options.unshift(`<option value="${must}">${must} (${weekdayKo(must)})</option>`);
  }
  selectEl.innerHTML = options.join('');
  selectEl.value = must;
}

// 시험지에 주차·날짜가 없을 때 쓰는 기본 날짜 — 올리는 날 기준: 초등은 당일, 그 외는 오늘 이후 가장 가까운 금요일(오늘이 금요일이면 오늘)
function defaultRoundDate(grade) {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  if (appScope() !== 'elem') t.setDate(t.getDate() + (5 - t.getDay() + 7) % 7);
  return toISODate(t);
}

// 날짜 목록: 데일리테스트 화면은 요일별(매일, 초등·중등 모두), 캐치유테스트는 금요일만 (초등 캐치유도 중고등과 똑같이)
function populateRoundDateSelect(selectEl, grade, keepValue) {
  const daily = appScope() === 'elem';
  if (daily) populateDailySelect(selectEl, keepValue);
  else populateFridaySelect(selectEl, keepValue);
  selectEl.dataset.mode = daily ? 'daily' : 'friday';
  if (selectEl.id === 'roundDate') updateRoundDateUI();
}

// 회차 날짜는 "몇월 몇주차" 드롭다운과 날짜 직접 선택(아무 날짜나 가능) 두 가지로 고름.
// 실제 값은 숨겨진 목록(roundDate)이 들고 있고, 아래 두 함수가 세 칸을 항상 같은 날짜로 맞춤
function updateRoundDateUI() {
  const sel = document.getElementById('roundDate'), wk = document.getElementById('roundWeek'), dp = document.getElementById('roundDatePick');
  if (!sel || !wk || !dp) return;
  wk.style.display = appScope() === 'entrance' ? 'none' : ''; // 입학테스트는 주차 없이 날짜만 씀
  const cur = sel.value;
  const dates = Array.from(sel.options).map(o => o.value).filter(Boolean);
  if (cur && !dates.includes(cur)) dates.push(cur);
  dates.sort();
  const labels = [];
  dates.forEach(d => { const l = dateToWeekLabel(d); if (!labels.includes(l)) labels.push(l); });
  wk.innerHTML = labels.map(l => `<option value="${l}">${l}</option>`).join('');
  if (cur) wk.value = dateToWeekLabel(cur);
  dp.value = cur || '';
}
function setRoundDate(iso) {
  const sel = document.getElementById('roundDate');
  if (!sel || !iso) return;
  if (!Array.from(sel.options).some(o => o.value === iso)) {
    const opt = document.createElement('option');
    opt.value = iso; opt.textContent = `${iso} (${weekdayKo(iso)})`;
    sel.insertBefore(opt, Array.from(sel.options).find(o => o.value > iso) || null); // 날짜순 자리에 끼워 넣음
  }
  sel.value = iso;
  updateRoundDateUI();
}
document.addEventListener('DOMContentLoaded', () => {
  const wk = document.getElementById('roundWeek'), dp = document.getElementById('roundDatePick');
  if (wk) wk.addEventListener('change', () => {
    // 고른 주차의 날짜: 금요일이 있으면 금요일, 없으면 그 주차의 첫 날짜
    const sel = document.getElementById('roundDate');
    const cands = Array.from(sel.options).map(o => o.value).filter(d => d && dateToWeekLabel(d) === wk.value);
    if (!cands.length) return;
    sel.dataset.picked = '1';
    setRoundDate(cands.find(d => new Date(d + 'T00:00:00').getDay() === 5) || cands[0]);
  });
  if (dp) dp.addEventListener('change', () => { if (dp.value) { document.getElementById('roundDate').dataset.picked = '1'; setRoundDate(dp.value); } });
});

function parseRange(str) {
  const set = new Set();
  String(str || '').split(',').map(s => s.trim()).filter(Boolean).forEach(tok => {
    const m = tok.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      let a = parseInt(m[1], 10), b = parseInt(m[2], 10);
      if (a > b) [a, b] = [b, a];
      for (let i = a; i <= b; i++) set.add(i);
    } else if (/^\d+$/.test(tok)) {
      set.add(parseInt(tok, 10));
    }
  });
  return Array.from(set).sort((a, b) => a - b);
}

function rangeToString(arr) {
  if (!arr || !arr.length) return '';
  const sorted = [...new Set(arr)].sort((a, b) => a - b);
  const parts = [];
  let start = sorted[0], prev = sorted[0];
  for (let i = 1; i <= sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) { prev = cur; continue; }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = prev = cur;
  }
  return parts.join(',');
}

let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ---------- tabs ---------- */

function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
}
function switchTab(name) {
  // 예시보고서는 별도 패널 없이 보고서 패널을 그대로 재사용 — 포맷이 바뀌어도 항상 실제 보고서와 동일하게 유지됨
  const panelId = name === 'example' ? 'report' : name;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + panelId));
  if (name === 'score') renderScoreTab();
  if (name === 'retest') renderRetestTab();
  if (name === 'report') renderReportTab();
  if (name === 'entstatus') { try { renderEntranceStatus(); } catch (e) { console.warn(e); } }
  if (name === 'collect') { try { populateCollectCard(); } catch (e) { console.warn(e); } }
  if (name === 'feedback') { try { renderFeedbackTab(); } catch (e) { console.warn(e); } }
  if (name === 'example') openExampleReport();
}

// 어느 브라우저에서 열어도 항상 같은 모습으로 보이는 고정 예시 학생 — 실제 학생이 아니라 코드에 박아둔
// 가상의 데이터라서 localStorage 용량을 전혀 쓰지 않고, 학생목록·채점입력 등 실제 데이터 화면에는 나타나지 않음
const EXAMPLE_STUDENT_ID = 'ex_student_hong';
const EXAMPLE_STUDENT = { id: EXAMPLE_STUDENT_ID, name: '차캐슬', grade: '중2', class: '', teacher: '차성빈', school: '' };
const EXAMPLE_TYPES = [
  { name: '부등식의 해', unit: '일차부등식 - 일차부등식의 풀이 - 부등식의 해와 성질', questions: [1, 2, 3, 4] },
  { name: '연립방정식의 풀이', unit: '연립일차방정식 - 연립방정식의 풀이 - 가감법과 대입법', questions: [5, 6, 7, 8] },
  { name: '일차함수의 그래프', unit: '일차함수와 그래프 - 일차함수의 그래프 - 그래프의 절편과 기울기', questions: [9, 10, 11, 12] },
  { name: '도형의 닮음', unit: '도형의 닮음 - 닮은 도형의 성질 - 삼각형의 닮음 조건', questions: [13, 14, 15, 16] },
  { name: '자료의 정리와 해석', unit: '확률과 통계 - 자료의 정리와 해석 - 도수분포표와 히스토그램', questions: [17, 18, 19, 20] },
];
const EXAMPLE_DIFFICULTY = { 1: 2, 2: 3, 3: 2, 4: 4, 5: 3, 6: 4, 7: 2, 8: 3, 9: 2, 10: 3, 11: 4, 12: 3, 13: 3, 14: 2, 15: 4, 16: 3, 17: 2, 18: 3, 19: 3, 20: 4 };
const EXAMPLE_COMPETENCY = { 1: '문제해결', 2: '문제해결', 3: '문제해결', 4: '문제해결', 5: '추론', 6: '추론', 7: '추론', 8: '추론', 9: '의사소통', 10: '의사소통', 11: '의사소통', 12: '의사소통', 13: '연결', 14: '연결', 15: '연결', 16: '연결', 17: '정보처리', 18: '정보처리', 19: '정보처리', 20: '정보처리' };
// 기간 누적으로 실력이 느는 흐름(특히 "도형의 닮음"은 처음엔 약했다가 강점으로)과, 끝까지 보완이 필요한
// "자료의 정리와 해석"을 함께 보여주도록 오답을 일부러 짜 넣음 — 날짜는 보고서 기본 기간 안에 들어오게 맞춤
const EXAMPLE_ROUND_DEFS = [
  { id: 'ex_r1', date: '2026-08-21', title: '8월3주차 중2(예시)', wrong: [3, 6, 8, 14, 15, 16, 18, 19] },
  { id: 'ex_r2', date: '2026-08-28', title: '8월4주차 중2(예시)', wrong: [3, 8, 14, 15, 18, 19] },
  { id: 'ex_r3', date: '2026-09-04', title: '9월1주차 중2(예시)', wrong: [8, 14, 19, 20] },
  { id: 'ex_r4', date: '2026-09-11', title: '9월2주차 중2(예시)', wrong: [6, 19, 20] },
  { id: 'ex_r5', date: '2026-09-18', title: '9월3주차 중2(예시)', wrong: [8, 19, 20] },
];
const EXAMPLE_ROUNDS = EXAMPLE_ROUND_DEFS.map(r => ({
  id: r.id, date: r.date, title: r.title, grade: EXAMPLE_STUDENT.grade, total: 20,
  types: EXAMPLE_TYPES, difficulty: EXAMPLE_DIFFICULTY, competency: EXAMPLE_COMPETENCY,
}));
const EXAMPLE_RESULTS = EXAMPLE_ROUND_DEFS.map(r => ({ id: 'ex_res_' + r.id, studentId: EXAMPLE_STUDENT_ID, roundId: r.id, wrong: r.wrong }));

// 예시보고서 탭 전용 — 고정 예시 학생을 보고서 선택창에 골라두기만 하면, 나머지는 실제 보고서와 완전히 동일한
// 경로(renderReportTab)로 그려짐
function openExampleReport() {
  document.getElementById('reportStudentSel').value = EXAMPLE_STUDENT_ID;
  renderReportTab();
}

/* ================= 학생 관리 ================= */

// 한글 음절에서 초성만 뽑아냄 (완성형 한글이 아닌 글자는 그대로 둠) — "최유빈" → "ㅊㅇㅂ"
const CHOSEONG_LIST = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
function toChoseong(str) {
  return Array.from(str).map(ch => {
    const code = ch.charCodeAt(0);
    return (code >= 0xAC00 && code <= 0xD7A3) ? CHOSEONG_LIST[Math.floor((code - 0xAC00) / 588)] : ch;
  }).join('');
}
// 검색어가 전부 초성 자음이면(예: "ㅊㅇㅎ") 이름의 초성끼리 비교하고, 아니면 이름에 그대로 포함되는지 봄
function studentMatchesSearch(name, query) {
  const q = query.trim();
  if (!q) return true;
  if (name.includes(q)) return true;
  if (/^[ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ]+$/.test(q)) return toChoseong(name).includes(q);
  return false;
}

function renderStudents() {
  const wrap = document.getElementById('studentListWrap');
  const searchInput = document.getElementById('studentSearchInput');
  const query = searchInput ? searchInput.value : '';
  const showHiddenBox = document.getElementById('studentShowHidden');
  studentsShowHidden = !!(showHiddenBox && showHiddenBox.checked);
  const hiddenCount = state.students.filter(s => s.hidden).length;
  const hiddenLabel = document.getElementById('studentHiddenCount');
  if (hiddenLabel) hiddenLabel.textContent = hiddenCount ? `(숨긴 학생 ${hiddenCount}명)` : '';
  fillViewTeacherSelects();
  const filtered = byViewTeacher(filterByCurrentTeacher(state.students)).filter(s => studentMatchesSearch(s.name, query));
  if (!state.students.length) {
    wrap.innerHTML = '<div class="empty-state">아직 등록된 학생이 없어요. 위에서 학생을 추가해보세요.</div>';
  } else if (!filtered.length) {
    wrap.innerHTML = `<div class="empty-state">${query.trim() ? '검색 결과가 없어요.' : '해당 선생님 담당 학생이 없어요.'}</div>`;
  } else {
    // 정렬: 담당 선생님 → 반 → 이름 (기본), 반 → 이름, 이름순, 등록순. 담당·반 별 보기에서는 묶음마다 제목 줄을 넣음
    const sortMode = (document.getElementById('studentSortSel') || {}).value || 'teacher';
    try { localStorage.setItem('kmms_student_sort', sortMode); } catch (e) {}
    const byName = (x, y) => (x.name || '').localeCompare(y.name || '', 'ko');
    const tKey = s => { const i = TEACHER_OPTIONS.indexOf(s.teacher); return i === -1 ? TEACHER_OPTIONS.length : i; };
    const cmpClass = (x, y) => classSortKey(x.class) - classSortKey(y.class) || (x.class || '').localeCompare(y.class || '', 'ko');
    const sorted = sortMode === 'added' ? filtered.slice()
      : sortMode === 'name' ? filtered.slice().sort(byName)
      : sortMode === 'class' ? filtered.slice().sort((x, y) => cmpClass(x, y) || byName(x, y))
      : filtered.slice().sort((x, y) => tKey(x) - tKey(y) || (x.teacher || '').localeCompare(y.teacher || '', 'ko') || cmpClass(x, y) || byName(x, y));
    const groupOf = s => sortMode === 'teacher' ? `${s.teacher || '담당 없음'} · ${s.class || '반 없음'}` : sortMode === 'class' ? (s.class || '반 없음') : '';
    const groupCount = new Map(); sorted.forEach(s => { const g = groupOf(s); groupCount.set(g, (groupCount.get(g) || 0) + 1); });
    let lastGroup = null;
    const rows = sorted.map(s => {
      const g = groupOf(s);
      const head = g && g !== lastGroup ? `<tr class="student-group-row"><td colspan="5"><b>${escapeHtml(g)}</b> <span class="field-hint">${groupCount.get(g)}명</span></td></tr>` : '';
      lastGroup = g;
      return head + `
      <tr${s.hidden ? ' style="opacity:0.55;"' : ''}>
        <td>${escapeHtml(s.name)}${s.hidden ? ' <span class="badge watch" style="font-size:11px;">숨김(퇴원)</span>' : ''}${s.school ? `<br><span class="type-unit-caption">${escapeHtml(s.school)}</span>` : ''}</td>
        <td>${escapeHtml(s.grade || '-')}${s.examGrade ? `<br><span class="type-unit-caption">시험 ${escapeHtml(s.examGrade)}</span>` : ''}</td>
        <td>${escapeHtml(s.class || '-')}</td>
        <td>${escapeHtml(s.teacher || '-')}</td>
        <td class="row-actions">
          <button class="icon-btn" data-report="${s.id}">보고서</button>
          <button class="icon-btn" data-edit-student="${s.id}">수정</button>
          ${s.hidden ? `<button class="icon-btn" data-unhide-student="${s.id}">복구</button>` : `<button class="icon-btn" data-hide-student="${s.id}" title="퇴원생 등을 목록에서 숨겨요 (기록은 그대로 남아요)">숨김</button>`}
          <button class="icon-btn" data-del-student="${s.id}">삭제</button>
        </td>
      </tr>`; }).join('');
    wrap.innerHTML = `<table class="data-table"><thead><tr><th>이름</th><th>학년</th><th>반</th><th>담당 선생님</th><th>관리</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  wrap.querySelectorAll('[data-del-student]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.delStudent;
    const s = state.students.find(x => x.id === id);
    if (!confirm(`"${s.name}" 학생과 채점 기록을 모두 삭제할까요?`)) return;
    state.students = state.students.filter(x => x.id !== id);
    state.results = state.results.filter(r => r.studentId !== id);
    if (editingStudentId === id) resetStudentForm();
    saveState(); renderStudents(); populateSelects();
    toast('학생을 삭제했어요.');
  }));
  wrap.querySelectorAll('[data-hide-student]').forEach(b => b.addEventListener('click', () => {
    const s = state.students.find(x => x.id === b.dataset.hideStudent);
    if (!s) return;
    if (!confirm(`"${s.name}" 학생을 숨길까요?\n(퇴원생 처리 — 목록과 선택 칸에서 사라지고, 채점 기록은 그대로 남아요. 나중에 "숨긴 학생도 보기"에서 복구할 수 있어요)`)) return;
    s.hidden = true;
    saveState(); renderAll();
    toast(`"${s.name}" 학생을 숨겼어요.`);
  }));
  wrap.querySelectorAll('[data-unhide-student]').forEach(b => b.addEventListener('click', () => {
    const s = state.students.find(x => x.id === b.dataset.unhideStudent);
    if (!s) return;
    delete s.hidden;
    saveState(); renderAll();
    toast(`"${s.name}" 학생을 다시 보이게 했어요.`);
  }));
  wrap.querySelectorAll('[data-report]').forEach(b => b.addEventListener('click', () => {
    switchTab('report');
    document.getElementById('reportStudentSel').value = b.dataset.report;
    renderReportTab();
  }));
  wrap.querySelectorAll('[data-edit-student]').forEach(b => b.addEventListener('click', () => {
    const s = state.students.find(x => x.id === b.dataset.editStudent);
    if (!s) return;
    editingStudentId = s.id;
    document.getElementById('stuName').value = s.name;
    document.getElementById('stuGrade').value = s.grade || '';
    document.getElementById('stuClass').value = s.class || '';
    document.getElementById('stuTeacher').value = s.teacher || '';
    document.getElementById('stuSchool').value = s.school || '';
    document.getElementById('stuExamGrade').value = s.examGrade || '';
    document.getElementById('stuSubmitBtn').textContent = '학생 수정 저장';
    document.getElementById('stuCancelBtn').style.display = '';
    document.getElementById('stuName').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
}

function resetStudentForm() {
  editingStudentId = null;
  document.getElementById('studentForm').reset();
  document.getElementById('stuSubmitBtn').textContent = '학생 추가';
  document.getElementById('stuCancelBtn').style.display = 'none';
}

document.addEventListener('DOMContentLoaded', () => {
  const classSel = document.getElementById('stuClass');
  STANDARD_CLASSES.forEach(c => classSel.insertAdjacentHTML('beforeend', `<option value="${c}">${c}</option>`));
  const teacherSel = document.getElementById('stuTeacher');
  TEACHER_OPTIONS.forEach(t => teacherSel.insertAdjacentHTML('beforeend', `<option value="${t}">${t}</option>`));
  classSel.addEventListener('change', () => {
    if (CLASS_TEACHER_MAP[classSel.value]) teacherSel.value = CLASS_TEACHER_MAP[classSel.value];
    // 입학테스트 반을 고르면 담당은 원장(차성빈)으로 자동 선택 — 선택칸에서 직접 바꿀 수 있음.
    // (반 기준 일괄 적용·명단 가져오기에는 넣지 않아 기존 입학테스트 학생 담당은 그대로 둠)
    else if (classSel.value === '입학테스트') teacherSel.value = DIRECTOR_NAME;
  });

  document.getElementById('studentForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = document.getElementById('stuName').value.trim();
    if (!name) return;
    const grade = document.getElementById('stuGrade').value.trim();
    const cls = document.getElementById('stuClass').value.trim();
    const teacher = document.getElementById('stuTeacher').value.trim();
    const school = document.getElementById('stuSchool').value.trim();
    const examGrade = document.getElementById('stuExamGrade').value.trim();
    if (editingStudentId) {
      const s = state.students.find(x => x.id === editingStudentId);
      s.name = name; s.class = cls; s.teacher = teacher; s.school = school;
      // 학년은 setStudentGrade 로 바꿔 예전 학년을 남김 (옛 채점 기록에 "학년이 달라요" 경고가 안 뜨게). 시험 학년은 입력한 값 그대로
      if (typeof setStudentGrade === 'function') setStudentGrade(s, grade); else s.grade = grade;
      if (!grade) s.grade = '';
      s.examGrade = examGrade || undefined;
      toast('학생 정보를 수정했어요.');
    } else {
      state.students.push({ id: uid(), name, grade, class: cls, teacher, school, examGrade: examGrade || undefined });
      toast('학생을 추가했어요.');
    }
    saveState();
    resetStudentForm();
    renderStudents(); populateSelects();
  });
  document.getElementById('stuCancelBtn').addEventListener('click', resetStudentForm);

  document.getElementById('importRosterFile').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const list = JSON.parse(reader.result);
        if (!Array.isArray(list)) throw new Error('형식 오류');
        let added = 0, skipped = 0;
        list.forEach(s => {
          if (!s.name) return;
          const exists = state.students.some(x => x.name === s.name && x.class === s.class);
          if (exists) { skipped++; return; }
          // 담당 선생님을 안 적어서 가져와도, 반 이름이 매칭표에 있으면 그 자리에서 바로 채워줌 (버튼을 따로 안 눌러도 되게)
          const teacher = s.teacher || CLASS_TEACHER_MAP[s.class] || '';
          state.students.push({ id: uid(), name: s.name, grade: s.grade || '', class: s.class || '', teacher, school: s.school || '' });
          added++;
        });
        saveState();
        renderStudents(); populateSelects();
        toast(`학생 ${added}명 추가했어요${skipped ? ` (중복 ${skipped}명 건너뜀)` : ''}.`);
      } catch (err) {
        alert('올바른 명단 파일이 아니에요.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('applyClassTeacherBtn').addEventListener('click', () => {
    let changed = 0;
    state.students.forEach(s => {
      const t = CLASS_TEACHER_MAP[s.class];
      if (t && s.teacher !== t) { s.teacher = t; changed++; }
    });
    if (!changed) { toast('이미 다 적용되어 있거나, 매핑된 반의 학생이 없어요.'); return; }
    saveState(); renderStudents(); populateSelects();
    toast(`${changed}명의 담당 선생님을 반 기준으로 일괄 적용했어요.`);
  });
});

/* ================= 회차 · 시험지 ================= */

// 핵심역량은 문항별로 AI가 정한 값(round.competency)을 그대로 쓰고, 유형 줄에서 따로 고르지 않음
function addTypeRow(name = '', range = '', unit = '') {
  const wrap = document.getElementById('typeRows');
  const idx = wrap.children.length;
  const row = document.createElement('div');
  row.className = 'type-row';
  row.innerHTML = `
    <span class="type-swatch" style="background:${TYPE_COLORS[idx % TYPE_COLORS.length]}"></span>
    <input type="text" class="type-name" placeholder="유형명 (예: 도형)" value="${escapeHtml(name)}">
    <input type="text" class="type-range" placeholder="문항 번호 (예: 7-12)" value="${escapeHtml(range)}">
    <input type="text" class="type-unit" placeholder="교육과정 단원 (선택, 예: 분수의 덧셈과 뺄셈)" value="${escapeHtml(unit)}">
    <button type="button" class="icon-btn" data-remove-type>✕</button>
  `;
  row.querySelector('[data-remove-type]').addEventListener('click', () => { row.remove(); updateCoverageHint(); });
  row.querySelectorAll('input').forEach(inp => inp.addEventListener('input', updateCoverageHint));
  wrap.appendChild(row);
  updateCoverageHint();
}

function readTypeRows() {
  return Array.from(document.querySelectorAll('#typeRows .type-row')).map((row, i) => {
    const name = row.querySelector('.type-name').value.trim();
    const questions = parseRange(row.querySelector('.type-range').value);
    const unit = row.querySelector('.type-unit').value.trim();
    return { name, questions, unit, color: TYPE_COLORS[i % TYPE_COLORS.length] };
  }).filter(t => t.name && t.questions.length);
}

function updateCoverageHint() {
  const total = parseInt(document.getElementById('roundTotal').value, 10) || 0;
  const types = readTypeRows();
  const covered = new Set();
  types.forEach(t => t.questions.forEach(q => covered.add(q)));
  const hint = document.getElementById('coverageHint');
  hint.textContent = `${covered.size} / ${total} 문항 배정됨`;
  hint.style.color = covered.size === total && total > 0 ? 'var(--good)' : 'var(--warn-ink)';
}

function readFileAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

// 사진을 AI가 받는 한도(이미지 5MB) 안으로 줄임 — 긴 변 2400px부터 시작해 용량이 안 들어오면 더 줄임. 글자·수식이 읽히는 선에서 멈춤
async function shrinkImageForAI(file) {
  const bitmap = await createImageBitmap(file);
  let maxSide = 2400, quality = 0.85, blob = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', quality));
    if (blob && blob.size <= MAX_IMAGE_FOR_AI_BYTES) break;
    maxSide = Math.round(maxSide * 0.8);
    quality = Math.max(0.7, quality - 0.05);
  }
  if (bitmap.close) bitmap.close();
  return blob;
}

// 큰 PDF를 쪽마다 JPEG로 그려 가벼운 PDF로 다시 만듦 (AI 요청 한도 안에 들게). 화질을 조금씩 낮추며 18MB 아래가 될 때까지
async function shrinkPdfForAI(file) {
  if (!window.RETEST || !window.RETEST.loadPdfJs || !(window.jspdf && window.jspdf.jsPDF)) throw new Error('pdf tools missing');
  const lib = await window.RETEST.loadPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  for (const [scale, q] of [[2, 0.8], [1.6, 0.7], [1.3, 0.6]]) {
    let doc = null;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const vp1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale });
      const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const orient = vp1.width > vp1.height ? 'l' : 'p';
      if (!doc) doc = new window.jspdf.jsPDF({ orientation: orient, unit: 'pt', format: [vp1.width, vp1.height] });
      else doc.addPage([vp1.width, vp1.height], orient);
      doc.addImage(c.toDataURL('image/jpeg', q), 'JPEG', 0, 0, vp1.width, vp1.height);
    }
    const blob = doc.output('blob');
    if (blob.size <= MAX_PDF_FOR_AI_BYTES) return blob;
  }
  throw new Error('pdf too large');
}
// 올린 파일을 분석에 쓸 수 있는 형태로 준비함. 큰 사진은 줄이고, 큰 PDF(18MB 넘음)도 가벼운 PDF로 줄임(50MB 이하만 여기까지 옴)
async function prepareExamFileForAI(file) {
  const isImage = (file.type || '').startsWith('image/');
  if (!isImage && /pdf/i.test(file.type || file.name) && file.size > MAX_PDF_FOR_AI_BYTES) {
    const blob = await shrinkPdfForAI(file);
    return { name: file.name, dataUrl: await readFileAsDataUrl(blob), size: blob.size, resized: true, originalSize: file.size };
  }
  if (isImage && file.size > MAX_IMAGE_FOR_AI_BYTES) {
    const blob = await shrinkImageForAI(file);
    if (!blob || blob.size > 5 * 1024 * 1024) throw new Error('image too large');
    return { name: file.name, dataUrl: await readFileAsDataUrl(blob), size: blob.size, resized: true, originalSize: file.size };
  }
  return { name: file.name, dataUrl: await readFileAsDataUrl(file), size: file.size };
}

// 이 컴퓨터에 남겨둘 시험지 정보 — 작은 파일만 내용까지 보관하고, 큰 파일은 이름·용량만 남김(저장공간 보호)
function storableExamFile(f) {
  if (!f) return null;
  // 로그인한 상태에서는 시험지 파일이 서버에 올라가므로 이 컴퓨터에는 이름·용량만 남김 (저장공간 보호)
  if (window.KMMS && !window.KMMS.demo) return { name: f.name, dataUrl: null, size: f.originalSize || f.size };
  if (f.dataUrl && f.size <= MAX_EXAM_FILE_BYTES) return { name: f.name, dataUrl: f.dataUrl, size: f.size };
  return { name: f.name, dataUrl: null, size: f.originalSize || f.size };
}

function renderExamFileInfo() {
  const info = document.getElementById('examFileInfo');
  const thumb = document.getElementById('examThumb');
  if (!pendingExamFile) {
    info.textContent = '아직 업로드된 시험지가 없어요. 위 버튼을 누르거나, 파일을 이 상자 위로 끌어다 놓아도 돼요.';
    thumb.style.display = 'none';
    return;
  }
  const sizeTxt = (pendingExamFile.size / 1024 / 1024).toFixed(1) + 'MB';
  const bigNote = pendingExamFile.size > MAX_EXAM_FILE_BYTES ? ' · AI 분석에는 쓸 수 있고, 용량이 커서 이 컴퓨터에는 저장하지 않아요' : '';
  if (pendingExamFile.dataUrl && pendingExamFile.dataUrl.startsWith('data:image')) {
    thumb.src = pendingExamFile.dataUrl;
    thumb.style.display = 'block';
    const resizedNote = pendingExamFile.resized ? ` (원본 ${(pendingExamFile.originalSize / 1024 / 1024).toFixed(1)}MB를 줄임)` : '';
    info.textContent = `${pendingExamFile.name} (${sizeTxt})${resizedNote}${bigNote}`;
  } else if (pendingExamFile.dataUrl) {
    thumb.style.display = 'none';
    info.textContent = `${pendingExamFile.name} (${sizeTxt}) · PDF 첨부됨${bigNote}`;
  } else {
    thumb.style.display = 'none';
    info.textContent = `${pendingExamFile.name} (${sizeTxt}) · 용량이 커서 파일 내용은 저장하지 않았어요 (이름만 기록)`;
  }
}

function resetRoundForm() {
  editingRoundId = null;
  pendingExamFile = null;
  pendingDifficulty = null;
  pendingCompetency = null;
  pendingTerms = null;
  pendingAnswers = null;
  document.getElementById('roundForm').reset();
  document.getElementById('roundDate').dataset.picked = '';
  populateRoundDateSelect(document.getElementById('roundDate'), '');
  document.getElementById('roundGrade').value = '';
  roundGradeLocked = false;
  document.getElementById('roundTotal').value = 30;
  document.getElementById('roundTitle').value = '';
  document.getElementById('typeRows').innerHTML = '';
  updateCoverageHint();
  renderExamFileInfo();
  const details = document.getElementById('manualFallback');
  if (details) details.open = false;
}

// "1회차, 2회차..." 순번 대신, 시험지에 인쇄된 것과 같은 "월-주차"로 표기 (그 달의 몇 번째 금요일인지로 계산)
function dateToWeekLabel(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  // 입학테스트는 주차 없이 당일 날짜만 씀
  if (typeof appScope === 'function' && appScope() === 'entrance') return `${d.getMonth() + 1}/${d.getDate()}`;
  // 월~일을 한 주로 보고, 그 주 금요일이 그 달의 몇 번째 금요일인지로 셈 — 10/2=10-1, 10/9=10-2, 10/16=10-3, 10/23=10-4
  const mondayIdx = (d.getDay() + 6) % 7;
  const fri = new Date(d.getFullYear(), d.getMonth(), d.getDate() - mondayIdx + 4);
  return `${fri.getMonth() + 1}-${Math.ceil(fri.getDate() / 7)}주차`;
}

// 오늘이 속한 주(월~일)의 주차 이름 — 11월 첫째 금요일 주간이면 "11-1주차". 날짜가 바뀌면 자동으로 다음 주차(11-2주차…)가 됨
function currentWeekLabel() { return dateToWeekLabel(toISODate(new Date())); }
function currentWeekYear() { return String(new Date().getFullYear()); }

// 시험지 이름에 "9월3주차" / "9-3주차"처럼 적힌 주차를 읽음 (없으면 빈 문자열)
function weekFromTitle(t) {
  const s = String(t || '');
  let m = s.match(/(\d{1,2})\s*월\s*(\d)\s*주\s*차?/);
  if (!m) m = s.match(/(?<!\d)(\d{1,2})\s*-\s*(\d)\s*주\s*차/);
  // "…_9-5중3", "…_10-1중3"처럼 '주차' 글자 없이 "월-주" 뒤에 학년이 바로 붙은 이름도 읽음
  if (!m) { const x = s.match(/(?<![\d-])(\d{1,2})-([1-5])(?=[가-힣])/); if (x && +x[1] >= 1 && +x[1] <= 12) m = x; }
  return m ? `${parseInt(m[1], 10)}-${parseInt(m[2], 10)}주차` : '';
}
// 회차의 주차: 선생님이 직접 고른 주차(round.week) > 시험지 이름에 적힌 주차 > 날짜로 계산한 주차.
// 입학테스트는 주차 없이 날짜만 씀
function roundWeekLabel(round) {
  if (typeof appScope === 'function' && appScope() === 'entrance') return dateToWeekLabel(round.date);
  return round.week || weekFromTitle(round.title) || dateToWeekLabel(round.date);
}
function roundWeekSource(round) {
  if (round.week) return '선생님이 직접 고름';
  if (weekFromTitle(round.title)) return '시험지 이름에 적힌 주차';
  return '날짜 기준';
}
function roundLabel(round) {
  return roundWeekLabel(round) + (round.session ? ' ' + round.session + '회' : '');
}
// 주차 범위("OO부터 OO까지")용: 같은 주차(같은 해)의 회차를 한 칸으로 묶고, 그 주차에서 가장 이른 날짜를 대표 날짜로 씀
function roundWeekKey(r) { return (r.date || '').slice(0, 4) + '|' + roundWeekLabel(r); }
function weekStartMap() {
  const m = new Map();
  scopedRounds().forEach(r => { const k = roundWeekKey(r); if (!m.has(k) || r.date < m.get(k)) m.set(k, r.date); });
  return m;
}
function roundWeekDate(r, map) { return (map || weekStartMap()).get(roundWeekKey(r)) || r.date; }
function weekRangeOptions() {
  const m = weekStartMap();
  const list = [...m.entries()].map(([k, d]) => ({ d, label: k.split('|').slice(1).join('|') })).sort((x, y) => x.d.localeCompare(y.d));
  return { map: m, dates: list.map(x => x.d), html: list.map(x => `<option value="${x.d}">${escapeHtml(x.label)} (${shortDate(x.d)})</option>`).join('') };
}

// 개별시험지(그 학생 전용 회차)는 이름을 같이 표시. 아직 학생이 배정 안 됐으면(공용으로 막 들어온 경우) "미지정"으로 표시
function roundStudentTag(round) {
  if (round.studentId) {
    const s = state.students.find(x => x.id === round.studentId);
    return s ? ` · ${escapeHtml(s.name)} 개별` : ' · 개별(학생 삭제됨)';
  }
  if (round.individual) return ' · 개별(미지정)';
  return round.studentName ? ` · ${escapeHtml(round.studentName)} 개별` : '';
}

// 같은 날짜·학년에 진도가 다른 시험지가 여러 개일 수 있어, 이름(또는 첫 유형명)을 같이 보여줘 구분되게 함
function roundTopicHint(round) {
  if (round.title) return ` · ${escapeHtml(round.title)}`;
  if (!round.types || !round.types.length) return '';
  return ` · ${escapeHtml(round.types[0].name)}${round.types.length > 1 ? ' 외' : ''}`;
}

function populateRoundGradeFilter() {
  const sel = document.getElementById('roundGradeFilter');
  if (!sel) return;
  const prev = sel.value;
  const grades = Array.from(new Set(scopedRounds().map(r => r.grade).filter(Boolean)));
  const order = ['초1','초2','초3','초4','초5','초6','중1','중2','중3','고1','고2','고3'];
  grades.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  sel.innerHTML = '<option value="">학년 전체</option>' + grades.map(g => `<option value="${g}">${g}</option>`).join('');
  if (grades.includes(prev)) sel.value = prev;
}

// 유형 목록을 대단원별로 묶어서 대단원명은 한 번만 보여주고, 그 아래 유형들만 나열 (같은 단원 반복 표기 방지)
function renderTypesByUnit(types) {
  const groups = [];
  (types || []).forEach(t => {
    const major = t.unit ? t.unit.split(' - ')[0].trim() : '(단원 미지정)';
    let g = groups.find(g => g.major === major);
    if (!g) { g = { major, names: [] }; groups.push(g); }
    g.names.push(t.name);
  });
  return groups.map(g => `<div class="unit-group"><b>${escapeHtml(g.major)}</b><br>${g.names.map(escapeHtml).join(', ')}</div>`).join('');
}

// 누가 언제 올렸는지 ("방희진 · 10/23 14:05") — 기록이 없는 예전 파일은 빈 문자열
function uploadWho(round, kind) {
  const by = round[kind === 'main' ? 'examBy' : kind === 'retestAns' ? 'retestAnsBy' : 'retestBy'];
  const at = round[kind === 'main' ? 'examAt' : kind === 'retestAns' ? 'retestAnsAt' : 'retestAt'];
  if (!by && !at) return '';
  let when = '';
  if (at) { const d = new Date(at); when = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
  return `${escapeHtml(by || '')}${by && when ? ' · ' : ''}${when}`;
}
function uploadWhoHtml(round, kind) {
  const w = uploadWho(round, kind);
  return w ? `<span class="ws-who" title="올린 사람 · 올린 시각">${w}</span>` : '';
}

// 시험지 칸: 서버(비공개 저장소)에 올라간 시험지는 이 화면 안에서 바로 열고, 없으면 올리기 버튼을 보여줌
function examCellHtml(r) {
  const up = window.KMMS ? `<button class="icon-btn" data-exam-upload="${r.id}">${r.examPath ? '교체' : '올리기'}</button>` : '';
  if (r.examPath) return `<div class="drop-part"><a href="#" data-exam-open="${r.id}">시험지 보기</a> ${up}${uploadWhoHtml(r, 'main')}</div>`;
  const local = r.examFile ? (r.examFile.dataUrl ? `<a href="${r.examFile.dataUrl}" target="_blank" rel="noopener">시험지 보기</a>` : escapeHtml(r.examFile.name)) : '—';
  return `<div class="drop-part">${local} ${up}</div>`;
}

// 재시험지 칸: 재시험지 PDF 한 개 (맨 뒤에 빠른정답 쪽 포함)
function retestCellHtml(r) {
  const can = window.KMMS && !window.KMMS.demo;
  const part = (kind, label, path) => {
    const btn = can ? `<button class="icon-btn" data-exam-upload="${r.id}" data-kind="${kind}">${path ? '교체' : '올리기'}</button>` : '';
    return `<div class="drop-part">${path ? `<a href="#" data-aux-open="${r.id}" data-kind="${kind}">${label} 보기</a>` : `<span class="field-hint">${label} 없음</span>`} ${btn}${path ? uploadWhoHtml(r, kind) : ''}</div>`;
  };
  return part('retest', '재시험지', r.retestPath);
}

/* ===== 캐치유테스트 초등: 학생별 시험지 업로드 현황 (이번 주 1회 · 2회) =====
 * 초등은 미니캐치유를 한 주에 두 번 보고 시험지가 학생마다 달라서, 학생 줄마다 "1회 · 2회" 칸에 본시험지·재시험지를 올림.
 * 본시험지는 AI가 유형을 분석해서 그 학생의 개별 시험지로 저장함: round = { individual, studentId, elem, week, session, ... } */
let elemWeekOffset = 0;
function elemWeekInfo() {
  const iso = wsDateOf(elemWeekOffset);
  const slot = new Date(); slot.setHours(0, 0, 0, 0);
  if (elemWeekOffset !== 0) { slot.setTime(new Date(iso + 'T00:00:00').getTime()); slot.setDate(slot.getDate() - ((slot.getDay() + 6) % 7)); }   // 이번 주가 아니면 그 주 월요일 날짜로 저장
  return { label: dateToWeekLabel(iso), date: toISODate(slot), year: String(slot.getFullYear()) };
}
function elemSlotRound(studentId, info, n) {
  return state.rounds.find(r => r.elem && isDailyRound(r) && !r.retestOnly && r.studentId === studentId && r.week === info.label && r.session === n && (r.date || '').slice(0, 4) === info.year);
}
// 채점 입력(학생 먼저 고르기): 이 학생의 개별 시험지가 위, 같은 학년 공용 시험지는 그 아래
function elemRoundsFor(student) {
  const g = student && (student.examGrade || student.grade);
  const mine = r => roundOwnerId(r) === (student && student.id);
  return scopedRounds().filter(r => { if (r.dailyClass) return !!student && r.dailyClass === student.class; const o = roundOwnerId(r); return o ? mine(r) : (!!g && r.grade === g); })
    .sort((x, y) => (mine(y) - mine(x)) || (y.date || '').localeCompare(x.date || '') || ((y.session || 0) - (x.session || 0)));
}
function esCell(r, s, n, kind) {
  const can = window.KMMS && !window.KMMS.demo;
  const path = r && (kind === 'main' ? r.examPath : r.retestPath);
  const attr = `data-es-cell data-es-sid="${s.id}" data-es-n="${n}" data-es-kind="${kind}"`;
  if (path) {
    const view = kind === 'main' ? `data-exam-open="${r.id}"` : `data-aux-open="${r.id}" data-kind="retest"`;
    return `<td ${attr}><span class="ws-badge ws-ok">✓ 완료</span> <a href="#" ${view}>보기</a>${uploadWhoHtml(r, kind === 'main' ? 'main' : 'retest')}
      ${can ? `<button type="button" class="icon-btn" data-es-up>교체</button> <button type="button" class="icon-btn ws-del" data-es-del="${r.id}" data-kind="${kind}" title="잘못 올렸을 때 파일만 지워요">삭제</button>` : ''}
      ${kind === 'main' && r.types && r.types.length ? `<button type="button" class="icon-btn" data-es-score="${s.id}" data-n="${n}">채점</button>` : ''}</td>`;
  }
  if (kind === 'retest' && !(r && r.types && r.types.length)) return `<td ${attr}><span class="field-hint">본시험지 먼저</span></td>`;
  return `<td ${attr}><span class="ws-badge ws-no">✗ 없음</span> ${can ? '<button type="button" class="icon-btn" data-es-up>올리기</button>' : ''}${kind === 'main' && r && r.types && r.types.length ? ` <button type="button" class="icon-btn" data-es-score="${s.id}" data-n="${n}">채점</button>` : ''}</td>`;
}
/* ===== 데일리테스트: 반별 시험지 업로드 현황 (날짜별, 한 반에 여러 장, 재시험지 없음) =====
 * 같은 반은 같은 시험지를 보므로 학생마다가 아니라 반마다 올림. 올리면 AI가 유형을 분류해서
 * 그 반의 데일리 회차로 저장함: round = { daily: true, dailyClass: '반 이름', date, grade, types, ... }
 * 채점은 아래 채점 입력에서 그 반 학생을 골라서 하고, 보고서에는 기록용으로 들어감 */
let esDate = '';   // 현황판에서 보고 있는 날짜 (비면 오늘)
function esDateNow() { return esDate || toISODate(new Date()); }
function esShiftDate(n) {
  const d = new Date(esDateNow() + 'T00:00:00');
  do { d.setDate(d.getDate() + n); } while (d.getDay() === 0 || d.getDay() === 6);   // 주말은 건너뜀
  esDate = toISODate(d);
}
function dailyClassRounds(cls, date) {
  return state.rounds.filter(r => isDailyRound(r) && r.dailyClass === cls && !r.retestOnly && (!date || r.date === date))
    .sort((x, y) => (x.date || '').localeCompare(y.date || '') || (x.session || 0) - (y.session || 0));
}
// 반 학년: 그 반 학생들의 (시험)학년 중 가장 많은 것
function dailyClassGrade(cls) {
  const cnt = {};
  state.students.filter(s => !s.hidden && s.class === cls).forEach(s => { const g = s.examGrade || s.grade; if (g) cnt[g] = (cnt[g] || 0) + 1; });
  return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || '';
}
function dailyClassGroups() {
  const kids = byViewTeacher(filterByCurrentTeacher(state.students)).filter(s => s.class);
  const by = new Map();
  kids.forEach(s => { if (!by.has(s.class)) by.set(s.class, []); by.get(s.class).push(s); });
  return [...by.entries()].map(([cls, list]) => ({ cls, list: list.sort((x, y) => (x.name || '').localeCompare(y.name || '', 'ko')), teacher: list[0].teacher || '' }))
    .sort((x, y) => (x.teacher || '힣').localeCompare(y.teacher || '힣', 'ko') || classSortKey(x.cls) - classSortKey(y.cls) || x.cls.localeCompare(y.cls, 'ko'));
}
function renderElemStatus() {
  const card = document.getElementById('elemStatusCard');
  if (!card) return;
  if (appScope() !== 'elem') { card.style.display = 'none'; return; }
  card.style.display = '';
  fillViewTeacherSelects();
  const date = esDateNow();
  document.getElementById('esLabel').textContent = `${shortDate(date)} (${weekdayKo(date)})` + (date === toISODate(new Date()) ? ' · 오늘' : '');
  const can = window.KMMS && !window.KMMS.demo;
  const groups = dailyClassGroups();
  const body = document.getElementById('esBody');
  if (!groups.length) { body.innerHTML = '<div class="field-hint">초등·중등 반 학생이 없어요. 학생 관리에서 학생의 반을 정해 주세요.</div>'; return; }
  const scored = r => state.results.filter(x => x.roundId === r.id).length;
  const paper = (r, n, size) => `<div class="es-paper" data-round="${r.id}">
      <b>${n}번</b> <span class="field-hint">${escapeHtml(r.title || '')}</span>
      ${r.types && r.types.length ? `<span class="ws-badge ws-ok">유형 ${r.types.length}개</span>` : '<span class="ws-badge ws-no">유형 분류 전</span>'}
      ${r.examPath ? `<a href="#" data-exam-open="${r.id}">보기</a>` : ''}${uploadWhoHtml(r, 'main')}
      <span class="field-hint">채점 ${scored(r)}/${size}명</span>
      ${r.types && r.types.length ? `<button type="button" class="icon-btn" data-dc-score="${r.id}">채점</button>` : ''}
      ${can ? `<button type="button" class="icon-btn ws-del" data-dc-del="${r.id}" title="잘못 올렸을 때 지워요 (채점 기록이 있으면 파일만 지워요)">삭제</button>` : ''}</div>`;
  body.innerHTML = `<div class="table-wrap"><table class="data-table es-table"><thead><tr><th>반 · 담당</th><th>학생</th><th>${escapeHtml(shortDate(date))} 시험지 (여러 장 가능)</th></tr></thead><tbody>
    ${groups.map(gp => { const rs = dailyClassRounds(gp.cls, date); return `<tr>
      <td class="es-name"><b>${escapeHtml(gp.cls)}</b><br><span class="field-hint">${escapeHtml(gp.teacher || '담당 없음')} · ${escapeHtml(dailyClassGrade(gp.cls) || '')}</span></td>
      <td style="font-size:12px;">${gp.list.map(s => escapeHtml(s.name)).join(', ')} <span class="field-hint">(${gp.list.length}명)</span></td>
      <td data-dc-cell data-dc-class="${escapeHtml(gp.cls)}">${rs.map((r, i) => paper(r, i + 1, gp.list.length)).join('') || '<span class="ws-badge ws-no">✗ 없음</span>'}
        ${can ? ' <button type="button" class="icon-btn" data-dc-up>올리기</button>' : ''}</td></tr>`; }).join('')}
    </tbody></table></div>`;
}
// 쌍둥이·형제처럼 같은 시험지를 보는 학생: 파일 이름에 이름(성 뺀 두 글자 이상)이 들어 있는 다른 초등 학생 (예: "…문제지 우리두리.pdf" → 임우리·임두리)
function elemNamedSiblings(s, fileName) {
  const fn = String(fileName || '').replace(/\s+/g, '');
  return filterByCurrentTeacher(state.students).filter(o => {
    if (!o || o.id === s.id || o.deleted) return false;
    const g = o.examGrade || o.grade;
    if (g !== (s.examGrade || s.grade)) return false;
    const nm = String(o.name || '').replace(/\s+/g, '');
    const given = nm.length >= 3 ? nm.slice(1) : '';
    return given.length >= 2 && fn.includes(given);
  });
}
// 같은 주·같은 회차에 다른 학생이 이미 올려 분석해 둔 똑같은 시험지 (유형이 90% 이상 같으면 같은 시험지로 봄)
function elemTwinRound(info, n, finfo, exceptId) {
  if (!finfo || !finfo.types || Object.keys(finfo.types).length < 5) return null;
  const cands = state.rounds.filter(r => r.elem && isDailyRound(r) && !r.retestOnly && !r.collect && r.id !== exceptId && r.week === info.label && r.session === n && (r.date || '').slice(0, 4) === info.year && r.types && r.types.length);
  let best = null;
  cands.forEach(r => {
    const tr = typeRatio(finfo.types, (r.mainInfo && r.mainInfo.types) || roundTypeMap(r));
    const tr2 = typeRatio(finfo.types, roundTypeMap(r));
    const ok = tr.n >= 5 && tr.ratio >= 0.9 && tr2.n >= 5 && tr2.ratio >= 0.9;   // 읽어 둔 유형표와 분석된 유형이 둘 다 맞아야 함
    if (ok && (!best || tr2.ratio > best.ratio)) best = { r, ratio: tr2.ratio };
  });
  return best ? best.r : null;
}
// 분석 결과(유형·문항 수·난이도·역량·학기·정답)를 다른 회차에서 그대로 가져옴
function copyRoundAnalysis(src, dst) {
  dst.total = src.total;
  dst.types = JSON.parse(JSON.stringify(src.types || []));
  ['difficulty', 'competency', 'terms', 'answers'].forEach(k => { if (src[k]) dst[k] = JSON.parse(JSON.stringify(src[k])); else delete dst[k]; });
}
function isRetestFileInfo(name, finfo) {
  return /\[\s*오답\s*\]/.test(String(name || '')) || /\[\s*오답\s*\]|오답\s*오답/.test(String((finfo && finfo.title) || ''));
}
// 이 학생 칸에 올린 본시험지를, 파일 이름에 함께 적힌 다른 학생(쌍둥이 등)에게도 똑같이 올림 (이미 본시험지가 있으면 건드리지 않음)
async function elemShareMainToSiblings(s, n, info, src, file, dataUrl) {
  const done = [];
  for (const o of elemNamedSiblings(s, file.name)) {
    if (elemSlotRound(o.id, info, n)) continue;
    const g = o.examGrade || o.grade;
    const nr = tagRoundForScope({ id: uid(), date: src.date || info.date, grade: g, title: `${info.label} ${n}회`, individual: true, studentId: o.id, week: info.label, session: n, elem: true });
    copyRoundAnalysis(src, nr);
    if (src.mainInfo) nr.mainInfo = src.mainInfo;
    if (src.examRange) nr.examRange = src.examRange;
    state.rounds.push(nr);
    saveState();
    if (await window.KMMS.uploadExam(nr, { name: file.name, dataUrl })) done.push(o.name);
  }
  if (done.length) { toast(`파일 이름에 함께 적힌 ${done.join('·')} 학생에게도 같은 본시험지를 올렸어요.`); renderElemStatus(); }
}
// 재시험지도 똑같이: 파일 이름에 함께 적힌 학생의 같은 회차 본시험지와 유형이 맞고 재시험지가 아직 없으면 같이 올림
async function elemShareRetestToSiblings(s, n, info, file, dataUrl, finfo) {
  const done = [];
  for (const o of elemNamedSiblings(s, file.name)) {
    const r2 = elemSlotRound(o.id, info, n);
    if (!r2 || r2.retestPath || !(r2.types && r2.types.length)) continue;
    if (finfo && finfo.types && Object.keys(finfo.types).length >= 5) {
      const tr = typeRatio(finfo.types, await infoOfRound(r2));
      if (tr.n >= 5 && tr.ratio < 0.5) continue;   // 그 학생 시험지와 유형이 다르면 올리지 않음
    }
    window.__lastRetestInfo = finfo || null;
    if (await window.KMMS.uploadAux(r2, 'retest', { name: file.name, dataUrl, __matched: true, __answersOk: true })) done.push(o.name);
  }
  if (done.length) { toast(`파일 이름에 함께 적힌 ${done.join('·')} 학생에게도 같은 재시험지를 올렸어요.`); renderElemStatus(); }
}
async function elemHandleFile(sid, n, kind, file) {
  if (!window.KMMS) { toast('로그인한 뒤에 올릴 수 있어요.'); return; }
  if (window.KMMS.demo) { toast('체험(guest) 모드에서는 시험지를 올릴 수 없어요.'); return; }
  if (!file || !/^(application\/pdf|image\/)/.test(file.type)) { toast('PDF나 사진 파일만 올릴 수 있어요.'); return; }
  if (file.size > MAX_ANALYZE_FILE_BYTES) { toast(`파일이 너무 커요 (${(file.size / 1024 / 1024).toFixed(1)}MB). 50MB 이하로 올려주세요.`); return; }
  const s = state.students.find(x => x.id === sid);
  if (!s) return;
  const info = elemWeekInfo();
  let r = elemSlotRound(sid, info, n);
  const dataUrl = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(file); });
  const finfo = await describeFile({ name: file.name, dataUrl });   // PDF면 제목·문항별 유형을 읽어 둠 (사진이면 null)
  // 본시험지 칸에 재시험지([오답] 파일)를 놓았으면: 본시험지가 있으면 재시험지로 올리고, 없으면 알려 줌
  if (kind === 'main' && isRetestFileInfo(file.name, finfo)) {
    if (!(r && r.types && r.types.length)) { toast('이 파일은 재시험지([오답])예요. 본시험지를 먼저 올린 뒤 재시험지 칸에 올려 주세요.'); return; }
    toast('이 파일은 재시험지([오답])라서 재시험지 칸에 올릴게요.');
    kind = 'retest';
  }
  if (kind === 'retest') {
    if (!r || !(r.types && r.types.length)) { toast('본시험지를 먼저 올려 주세요. 재시험지는 본시험지를 올린 뒤에 올려요.'); return; }
    toast('재시험지를 올리는 중…');
    const ok = await window.KMMS.uploadAux(r, 'retest', { name: file.name, dataUrl });
    if (ok) await elemShareRetestToSiblings(s, n, info, file, dataUrl, finfo || window.__lastRetestInfo);
    return;
  }
  // 이미 있는 회차에 다른 시험지로 교체: 파일만 바꾸면 예전 시험지의 유형이 그대로 남아 재시험지가 안 맞게 되므로, 내용이 다르면 유형도 새로 맞춤
  if (r) {
    const differs = !r.collect && finfo && Object.keys(finfo.types || {}).length >= 5 && (() => { const tr = typeRatio(finfo.types, roundTypeMap(r)); return tr.n >= 5 && tr.ratio < 0.8; })();
    if (!differs) {
      toast('시험지를 올리는 중…');
      if (await window.KMMS.uploadExam(r, { name: file.name, dataUrl }) && finfo && Object.keys(finfo.types || {}).length >= 5 && !r.collect) { r.mainInfo = finfo; if (finfo.range) r.examRange = String(finfo.range); saveState(); }
      return;
    }
    const twin = elemTwinRound(info, n, finfo, r.id);
    if (twin) {
      toast('시험지를 올리는 중…');
      if (!(await window.KMMS.uploadExam(r, { name: file.name, dataUrl }))) return;
      copyRoundAnalysis(twin, r);
      r.mainInfo = finfo; if (finfo.range) r.examRange = String(finfo.range);
      saveState(); refreshAfterFileChange();
      const tw = state.students.find(x => x.id === twin.studentId);
      toast(`새 시험지가 ${tw ? tw.name + ' 학생과' : '다른 학생과'} 같은 시험지라서 유형도 그대로 맞췄어요.`);
      return;
    }
    // 같은 시험지를 가진 학생이 없으면 새 파일을 AI가 다시 분석해서 이 회차의 유형을 바꿈 (채점 기록은 그대로 둠)
    await startMainExamAnalysis(file, r.grade, { statusId: 'esAnalyzeStatus', elem: { studentId: s.id, grade: r.grade, week: r.week, session: r.session, date: r.date, title: r.title || `${info.label} ${n}회`, replaceRoundId: r.id } });
    return;
  }
  // 새 시험지: 같은 주·같은 회차에 똑같은 시험지를 다른 학생이 이미 올렸으면 그 분석을 그대로 씀 (AI 분석 없이)
  const twin = elemTwinRound(info, n, finfo, null);
  const g = s.examGrade || s.grade;
  if (twin && twin.grade === g) {
    const nr = tagRoundForScope({ id: uid(), date: twin.date || info.date, grade: g, title: `${info.label} ${n}회`, individual: true, studentId: s.id, week: info.label, session: n, elem: true });
    copyRoundAnalysis(twin, nr);
    nr.mainInfo = finfo; if (finfo.range) nr.examRange = String(finfo.range);
    state.rounds.push(nr);
    saveState();
    toast('시험지를 올리는 중…');
    if (await window.KMMS.uploadExam(nr, { name: file.name, dataUrl })) {
      const tw = state.students.find(x => x.id === twin.studentId);
      toast(`${tw ? tw.name + ' 학생과' : '다른 학생과'} 같은 시험지라서 분석 결과를 그대로 썼어요.`);
      renderElemStatus();
      await elemShareMainToSiblings(s, n, info, nr, file, dataUrl);
    }
    return;
  }
  // 처음 보는 시험지: AI가 유형을 분석해서 이 학생의 개별 시험지로 저장
  await startMainExamAnalysis(file, g, { statusId: 'esAnalyzeStatus', elem: { studentId: s.id, grade: g, week: info.label, session: n, date: info.date, title: `${info.label} ${n}회` } });
  // 분석이 끝나 회차가 생기면, 파일 이름에 함께 적힌 학생(쌍둥이 등)에게도 같은 시험지로 올림
  if (elemNamedSiblings(s, file.name).length) {
    for (let k = 0; k < 120; k++) {
      const made = elemSlotRound(sid, info, n);
      if (made && made.types && made.types.length && made.examPath) { await elemShareMainToSiblings(s, n, info, made, file, dataUrl); break; }
      const btn = document.getElementById('aiAnalyzeBtn');
      if (k > 5 && btn && !btn.disabled && !made) break;   // 분석이 끝났는데 회차가 안 생겼으면(실패) 그만
      await new Promise(res => setTimeout(res, 1000));
    }
  }
}
// 데일리 시험지 올리기: 여러 파일을 차례로 하나씩 AI 유형 분류 → 그 반의 데일리 회차로 저장 (분석은 한 번에 하나씩만 돌아서 줄을 세움)
const dailyQueue = [];
let dailyQueueBusy = false;
function dailyEnqueue(cls, files) {
  if (!window.KMMS) { toast('로그인한 뒤에 올릴 수 있어요.'); return; }
  if (window.KMMS.demo) { toast('체험(guest) 모드에서는 시험지를 올릴 수 없어요.'); return; }
  const ok = [...files].filter(f => /^(application\/pdf|image\/)/.test(f.type) && f.size <= MAX_ANALYZE_FILE_BYTES);
  if (ok.length < files.length) toast('PDF·사진(50MB 이하)만 올려요. 나머지 파일은 건너뛰어요.');
  const date = esDateNow();
  ok.forEach(file => dailyQueue.push({ cls, file, date }));
  if (ok.length) toast(`${cls} 시험지 ${ok.length}개를 차례로 올리고 유형을 분류해요.`);
  dailyRunQueue();
}
async function dailyRunQueue() {
  if (dailyQueueBusy) return;
  dailyQueueBusy = true;
  try {
    while (dailyQueue.length) {
      const job = dailyQueue.shift();
      try { await dailyUploadOne(job); } catch (e) { console.warn(e); toast('시험지를 올리지 못했어요: ' + (e.message || e)); }
      renderElemStatus();
    }
  } finally { dailyQueueBusy = false; }
}
async function dailyUploadOne({ cls, file, date }) {
  const grade = dailyClassGrade(cls);
  if (!grade) { toast(`${cls} 반 학생의 학년을 알 수 없어요.`); return; }
  const n = dailyClassRounds(cls, date).length + 1;
  const title = `${shortDate(date)} ${cls} ${n}번`;
  const dataUrl = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(file); });
  const finfo = await describeFile({ name: file.name, dataUrl });
  // 같은 날 다른 반에 똑같은 시험지가 이미 분류돼 있으면 그 분석을 그대로 씀 (AI 분석 없이)
  if (finfo && finfo.types && Object.keys(finfo.types).length >= 5) {
    const twin = state.rounds.filter(r => isDailyRound(r) && r.dailyClass && r.date === date && r.grade === grade && r.types && r.types.length && r.mainInfo && r.mainInfo.types)
      .find(r => { const tr = typeRatio(finfo.types, r.mainInfo.types); return tr.n >= 5 && tr.ratio >= 0.9; });
    if (twin) {
      const nr = { id: uid(), date, grade, title, daily: true, dailyClass: cls, session: n };
      copyRoundAnalysis(twin, nr);
      nr.mainInfo = finfo; if (finfo.range) nr.examRange = String(finfo.range);
      state.rounds.push(nr); saveState();
      await window.KMMS.uploadExam(nr, { name: file.name, dataUrl });
      toast(`${twin.dailyClass} 반과 같은 시험지라서 유형 분류를 그대로 썼어요.`);
      return;
    }
  }
  // 처음 보는 시험지: AI가 유형을 분류하고 자동으로 회차 저장 (저장 때 이 반의 데일리 회차로 붙음 — roundForm submit 의 dailyClass)
  const before = new Set(state.rounds.map(r => r.id));
  await startMainExamAnalysis(file, grade, { statusId: 'esAnalyzeStatus', elem: { dailyClass: cls, grade, date, title, session: n } });
  // 분석·저장이 끝날 때까지 기다린 뒤 다음 파일로 (최대 3분)
  for (let k = 0; k < 180; k++) {
    await new Promise(res => setTimeout(res, 1000));
    const made = state.rounds.find(r => !before.has(r.id) && r.dailyClass === cls && r.date === date);
    const btn = document.getElementById('aiAnalyzeBtn');
    if (made) return;
    if (k > 5 && btn && !btn.disabled && !pendingElemExtras) { toast(`${file.name}: 유형 분류를 끝내지 못했어요. 시험지 탭에서 확인해 주세요.`); return; }
  }
}
document.addEventListener('DOMContentLoaded', () => {
  const card = document.getElementById('elemStatusCard');
  if (!card) return;
  const go = n => { if (n === 0) esDate = ''; else esShiftDate(n); renderElemStatus(); };
  document.getElementById('esPrev').addEventListener('click', () => go(-1));
  document.getElementById('esNext').addEventListener('click', () => go(1));
  document.getElementById('esToday').addEventListener('click', () => go(0));
  const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  card.addEventListener('dragover', e => { const c = e.target.closest('[data-dc-cell]'); if (c && hasFiles(e)) { e.preventDefault(); c.classList.add('es-hot'); } });
  card.addEventListener('dragleave', e => { const c = e.target.closest('[data-dc-cell]'); if (c) c.classList.remove('es-hot'); });
  card.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const c = e.target.closest('[data-dc-cell]');
    if (!c) { toast('올릴 반 줄의 시험지 칸 위에 파일을 놓아 주세요.'); return; }
    c.classList.remove('es-hot');
    dailyEnqueue(c.dataset.dcClass, e.dataTransfer.files);
  });
  card.addEventListener('click', e => {
    const up = e.target.closest('[data-dc-up]');
    if (up) {
      const c = up.closest('[data-dc-cell]');
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'application/pdf,image/*'; input.multiple = true;
      input.onchange = () => { if (input.files.length) dailyEnqueue(c.dataset.dcClass, input.files); };
      input.click();
      return;
    }
    const del = e.target.closest('[data-dc-del]');
    if (del) {
      const r = state.rounds.find(x => x.id === del.dataset.dcDel);
      if (!r || !window.KMMS) return;
      const n = state.results.filter(x => x.roundId === r.id).length;
      if (n) {
        if (!confirm(`${r.title || roundLabel(r)}에는 채점 기록이 ${n}명 있어요. 채점 기록은 남기고 시험지 파일만 지울까요?`)) return;
        window.KMMS.deleteFile(r, 'main');
        return;
      }
      if (!confirm(`${r.title || roundLabel(r)} 시험지를 지울까요? (아직 채점 기록이 없어요)`)) return;
      if (r.examPath) window.KMMS.deleteFile(r, 'main');
      state.rounds = state.rounds.filter(x => x.id !== r.id);
      saveState(); renderAll();
      return;
    }
    const sc = e.target.closest('[data-dc-score]');
    if (sc) {
      const r = state.rounds.find(x => x.id === sc.dataset.dcScore);
      if (!r) return;
      const ssel = document.getElementById('scoreStudentSel'), rsel = document.getElementById('scoreRoundSel');
      const first = [...ssel.options].map(o => state.students.find(s => s.id === o.value)).find(s => s && s.class === r.dailyClass && !state.results.some(x => x.roundId === r.id && x.studentId === s.id))
        || state.students.find(s => !s.hidden && s.class === r.dailyClass);
      if (first) { ssel.value = first.id; ssel.dispatchEvent(new Event('change')); }
      rsel.value = r.id; rsel.dispatchEvent(new Event('change'));
      const mc = document.getElementById('scoreMainCard'); if (mc) mc.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
});

/* ===== 입학테스트 현황: 학년별 시험지 업로드 + 유형별 분류 (입학테스트 화면의 "입학테스트 현황" 탭) ===== */
const ENT_GRADE_ORDER = ['초1','초2','초3','초4','초5','초6','중1','중2','중3','고1','고2','고3'];
function renderEntranceStatus() {
  const body = document.getElementById('entStatusBody');
  if (!body) return;
  const up = document.getElementById('entUploadBox');
  if (up) up.style.display = (window.KMMS && !window.KMMS.demo) ? '' : 'none';
  if (appScope() !== 'entrance') { body.innerHTML = ''; return; }
  const can = window.KMMS && !window.KMMS.demo;
  const rounds = scopedRoundsAll().filter(r => isEntranceRound(r) && !r.retestOnly);
  const pending = (state.examUploads || []).filter(u => !u.roundId).sort((x, y) => y.at - x.at);
  const grades = [...new Set(rounds.map(r => r.grade || '학년 없음'))]
    .sort((x, y) => (ENT_GRADE_ORDER.indexOf(x) + 1 || 99) - (ENT_GRADE_ORDER.indexOf(y) + 1 || 99));
  const pendHtml = pending.length ? `<div class="ws-grade"><b>아직 시험지로 등록되지 않은 업로드</b> <span class="field-hint">분석만 하고 저장하지 않은 파일이에요. 시험지 탭에서 회차를 저장하면 학년별로 들어가요.</span>${pending.map(u => { const d = new Date(u.at); return `<div class="ws-round"><span>${escapeHtml(u.name)}</span> <span class="field-hint">${escapeHtml(u.by || '')} · ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}</span> <a href="#" data-upload-open="${escapeHtml(u.id)}">보기</a></div>`; }).join('')}</div>` : '';
  if (!grades.length) { body.innerHTML = pendHtml || '<div class="field-hint">아직 등록된 입학테스트 시험지가 없어요. 채점 입력 탭에서 시험지를 올려 분석하면 여기에 나타나요.</div>'; return; }
  const kids = state.students.filter(isEntranceStudent);
  body.innerHTML = grades.map(g => {
    const rs = rounds.filter(r => (r.grade || '학년 없음') === g).sort((x, y) => (y.date || '').localeCompare(x.date || ''));
    const done = rs.filter(r => r.examPath).length;
    const n = kids.filter(s => (s.examGrade || s.grade) === g).length;
    const items = rs.map(r => {
      // 유형별 분류: 대단원(unit) 단위로 묶고 그 아래 유형과 문항 번호·개수를 보여줌
      // 교육과정표(curriculum.js)에서 찾으면 "중1 1학기 · 1단원 소인수분해"로 묶고 단원 순서대로, 유형 앞에 단원-중단원 번호
      const groups = [];
      const minQ = t => Math.min(...(t.questions || []).map(Number).filter(n => !isNaN(n)), 999);
      (r.types || []).map(t => ({ t, cur: curInfoForRoundType(r, t) }))
        .sort((a, b) => ((a.cur ? a.cur.sortKey : Infinity) - (b.cur ? b.cur.sortKey : Infinity)) || (minQ(a.t) - minQ(b.t)))
        .forEach(({ t, cur }) => {
          const major = cur ? `${curTermLabel(cur)} · ${cur.unitNo}단원 ${cur.unitName}` : (t.unit ? t.unit.split(' - ')[0].trim() : '(단원 미지정)');
          let gr = groups.find(x => x.major === major);
          if (!gr) { gr = { major, list: [], cnt: 0 }; groups.push(gr); }
          gr.list.push({ t, cur }); gr.cnt += (t.questions || []).length;
        });
      const typeHtml = groups.length ? groups.map(gr => `<div class="ent-unit"><b>${escapeHtml(gr.major)}</b> <span class="field-hint">${gr.cnt}문항</span>
        <div class="ent-types">${gr.list.map(({ t, cur }) => `<span class="ent-type" title="${escapeHtml(cur ? curCaption(cur) + ' › ' + t.name : (t.unit || ''))}">${cur ? `<span class="cur-no">${escapeHtml(cur.code)}</span>` : ''}${escapeHtml(t.name)} <i>${rangeToString(t.questions || [])}</i></span>`).join('')}</div></div>`).join('')
        : '<div class="field-hint">유형 정보가 아직 없어요 (분석 전)</div>';
      const upBtn = can ? `<button class="icon-btn" data-exam-upload="${r.id}">${r.examPath ? '교체' : '올리기'}</button>` : '';
      const editBtn = can ? ` <button class="icon-btn" data-ent-edit="${r.id}" title="제목·학년을 바꾸거나 공용 시험지로 바꿔요">이름·학년·공용</button> <button class="icon-btn" data-ent-del="${r.id}">삭제</button>` : '';
      return `<div class="ws-round" data-round="${r.id}"><div class="ent-head"><span class="ent-title">${escapeHtml(r.title || '입학테스트')}${roundStudentTag(r)}</span>
        <span class="ws-badge ${r.examPath ? 'ws-ok' : 'ws-no'}">${r.examPath ? '✓ 업로드완료' : '✗ 시험지없음'}</span>
        ${r.examPath ? `<a href="#" data-exam-open="${r.id}">보기</a>${uploadWhoHtml(r, 'main')}` : ''}${upBtn}${editBtn}
        <span class="field-hint">${r.total || ''}문항</span></div>
        <details class="ent-details"><summary class="field-hint" style="cursor:pointer;">유형별 문항 보기${groups.length ? ` (단원 ${groups.length}개)` : ''}</summary>${typeHtml}</details></div>`;
    }).join('');
    return `<div class="ws-grade" data-grade="${escapeHtml(g)}"><b>${escapeHtml(g)}</b> <span class="field-hint">시험지 ${rs.length}개 중 ${done}개 업로드 · 입학테스트 학생 ${n}명</span>${items}</div>`;
  }).join('') + pendHtml;
}

/* ===== 채점 입력: 주간 시험지 업로드 현황 (중1~고3) ===== */
let wsWeekOffset = 0;
const WS_GRADES_ALL = ['중1', '중2', '중3', '고1', '고2', '고3'];
// 선생님마다 맡는 학년대를 제한하려면 여기에 적음 (예: { '선생님': ['고'] }).
// 2026-11-20 원장님 요청: 모든 선생님이 모든 학년 시험지를 올릴 수 있게 — 제한 없음
const TEACHER_ONLY_LEVEL = {};
function allowedLevels() { return TEACHER_ONLY_LEVEL[getCurrentTeacher()] || null; }
function gradeAllowed(g) { const l = allowedLevels(); return !l || !g || l.includes(String(g).charAt(0)); }
// 캐치유테스트 초등반: 지금 학생이 있는 초등 학년도 맨 앞에 함께 보여줌 (중고등과 똑같이 학년별 주간 시험지)
function wsGradesNow() {
  const elem = ELEMENTARY_GRADES.filter(g => state.students.some(s => !s.hidden && inStudentScope(s) && (s.examGrade || s.grade) === g));
  return [...elem, ...WS_GRADES_ALL].filter(gradeAllowed);
}
function gradeRangeText() { const l = allowedLevels(); return l && l.length === 1 && l[0] === '고' ? '"고1"~"고3"' : '"초3"~"고3"'; }
// 시험지 탭 학년 선택칸에서 맡지 않는 학년대는 숨김
function applyGradeOptionLimit() {
  document.querySelectorAll('#roundGrade option').forEach(o => { if (!o.value) return; const ok = gradeAllowed(o.value); o.hidden = !ok; o.disabled = !ok; });
}
function wsDateOf(offset) {
  const d = new Date(); d.setDate(d.getDate() + offset * 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function renderWeeklyStatus() {
  try { renderElemStatus(); } catch (e) { console.warn(e); }
  const card = document.getElementById('weeklyStatusCard');
  if (!card) return;
  if (typeof appScope === 'function' && (appScope() === 'entrance' || appScope() === 'elem')) { card.style.display = 'none'; return; }
  card.style.display = '';
  const label = dateToWeekLabel(wsDateOf(wsWeekOffset));
  document.getElementById('wsLabel').textContent = label + (wsWeekOffset === 0 ? ' (이번 주)' : '');
  const can = window.KMMS && !window.KMMS.demo;
  // 중고등은 캐치유(30문제)만 보여줌. 초등반 캐치유는 문항 수가 달라도 보여줌
  const all = scopedRoundsAll().filter(r => !r.individual && (r.total === 30 || isElementaryGrade(r.grade)) && roundWeekLabel(r) === label);
  const chip = (r, name, path, upAttrs, viewAttrs, kind) => `<div class="ws-row" data-wskind="${kind}"><span class="ws-name">${name}</span><span class="ws-badge ${path ? 'ws-ok' : 'ws-no'}">${path ? '✓ 업로드완료' : '✗ 시험지없음'}</span>${path && fileGradeMismatch(r, kind) ? `<span class="ws-badge ws-no" title="파일 이름에 ${fileGradeMismatch(r, kind)}라고 적혀 있어요. 다른 학년 시험지가 올라간 것 같아요. 교체해 주세요.">⚠ 파일은 ${fileGradeMismatch(r, kind)}</span>` : ''}${path ? `<a href="#" ${viewAttrs}>보기</a>` : ''}${path ? uploadWhoHtml(r, kind) : ''}${can && !(r.retestOnly && kind === 'main') ? `<button class="icon-btn" ${upAttrs}>${path ? '교체' : '올리기'}</button>` : ''}${r.retestOnly && kind === 'main' ? `<button class="icon-btn" data-ph-link="${r.id}">본시험지에 연결</button><span class="field-hint">또는 끌어다 놓아 분석</span>` : ''}${can && path ? `<button class="icon-btn ws-del" data-exam-del="${r.id}" data-kind="${kind}" title="잘못 올렸을 때 삭제">삭제</button>` : ''}</div>`;
  document.getElementById('weeklyStatusBody').innerHTML = wsGradesNow().map(g => {
    const rs = all.filter(r => r.grade === g).sort((a, b) => a.date.localeCompare(b.date));
    const body = rs.length ? rs.map(r => `<div class="ws-round" data-round="${r.id}"><div class="field-hint">${r.title ? escapeHtml(r.title) : shortDate(r.date)}</div>
      ${chip(r, '본시험지', r.examPath, `data-exam-upload="${r.id}"`, `data-exam-open="${r.id}"`, 'main')}
      ${chip(r, '재시험지', r.retestPath, `data-exam-upload="${r.id}" data-kind="retest"`, `data-aux-open="${r.id}" data-kind="retest"`, 'retest')}</div>`).join('')
      : '<div class="ws-round field-hint">이 주 시험지 회차가 없어요</div>';
    return `<div class="ws-grade" data-grade="${g}"><b>${g}</b>${body}</div>`;
  }).join('');
}
document.addEventListener('DOMContentLoaded', () => {
  const go = n => { wsWeekOffset = n; renderWeeklyStatus(); };
  document.getElementById('wsPrev').addEventListener('click', () => go(wsWeekOffset - 1));
  document.getElementById('wsNext').addEventListener('click', () => go(wsWeekOffset + 1));
  document.getElementById('wsToday').addEventListener('click', () => go(0));
});

// 본시험지가 아직 없어도 재시험지를 먼저 올릴 수 있게, 재시험지만 가진 임시 회차를 만듦.
// 나중에 같은 학년·주차의 본시험지를 등록하면 자동으로 합쳐짐(아래 mergeRetestOnlyInto)
function createRetestOnlyRound(grade, date, fileName) {
  const r = tagRoundForScope({ id: uid(), date, grade, total: 30, types: [], title: String(fileName || '').replace(/\.[^.]+$/, '') || undefined, week: dateToWeekLabel(date), retestOnly: true });
  state.rounds.push(r);
  return r;
}
// 한 회차가 속할 수 있는 주차 표기들: 직접 고른 주차 · 시험지(파일) 이름에 적힌 주차 · 날짜로 계산한 주차
function weekLabelsOf(r) {
  const s = new Set();
  [r.week, weekFromTitle(r.title), r.date ? dateToWeekLabel(r.date) : ''].forEach(x => { if (x) s.add(x); });
  return s;
}
const RETEST_FIELDS = ['retestPath', 'retestName', 'retestBy', 'retestAt', 'retestAnsPath', 'retestAnsName', 'retestAnsBy', 'retestAnsAt', 'retestInfo'];
// 같은 시험의 본시험지 회차 후보: 같은 학년이고 주차가 하나라도 겹치는 정식 회차 (개별시험지·임시 회차 제외)
function findRealRounds(grade, labels, date) {
  const L = new Set([].concat(labels).filter(Boolean));
  return scopedRounds().filter(r => !r.individual && r.grade === grade && ([...weekLabelsOf(r)].some(x => L.has(x)) || (date && r.date === date)));
}
// 후보가 여러 개면 아직 재시험지가 없는 회차를 우선하고, 그래도 하나로 못 정하면 null (직접 연결하도록 둠)
function pickReal(cands) {
  if (cands.length === 1) return cands[0];
  const empty = cands.filter(r => !r.retestPath);
  return empty.length === 1 ? empty[0] : null;
}
function moveRetestFields(from, to, force) {
  RETEST_FIELDS.forEach(k => { if (from[k] && (force || !to[k])) to[k] = from[k]; });
}
const hasTypeInfo = p => !!(p.retestInfo && p.retestInfo.types && Object.keys(p.retestInfo.types).length >= 5);
function mergeRetestOnlyInto(round) {
  const labels = weekLabelsOf(round);
  const ps = state.rounds.filter(x => x.retestOnly && !hasTypeInfo(x) && x.id !== round.id && x.grade === round.grade && ([...weekLabelsOf(x)].some(l => labels.has(l)) || x.date === round.date));
  if (!ps.length) return false;
  ps.sort((x, y) => (y.date || '').localeCompare(x.date || ''));
  ps.forEach(p => moveRetestFields(p, round, false));
  const ids = new Set(ps.map(p => p.id));
  state.rounds = state.rounds.filter(x => !ids.has(x.id));
  return true;
}

/* ===== 본시험지 ↔ 재시험지 한 세트 찾기 =====
 * 재시험지 PDF에는 문제마다 "| 유형명 | 정답률" 줄이 있고, 본시험지에도 같은 유형명이 있음.
 * 그래서 문항 번호별 유형명을 맞춰 보면(숫자만 바뀐 유사 문제면 거의 전부 일치) 같은 시험인지 알 수 있음.
 * 기본은 이 유형 일치도, 보조로 주차·범위(부제)를 보고, 확실하지 않으면 선생님께 어느 시험지인지 물어봄. */
const normT = s => String(s || '').replace(/[\s·.,()\[\]'"“”‘’~|\-–—:]/g, '');
function typeRatio(a, b) {
  let n = 0, hit = 0;
  Object.keys(a || {}).forEach(k => {
    const x = normT(a[k]), y = normT((b || {})[k]);
    if (!x || !y) return;
    n++;
    if (x === y || x.includes(y) || y.includes(x)) hit++;
  });
  return { n, hit, ratio: n ? hit / n : 0 };
}
function roundTypeMap(round) {
  const m = {};
  for (let q = 1; q <= (round.total || 30); q++) { const t = typeForQuestion(round, q); if (t && t.name) m[q] = t.name; }
  return m;
}
function dataUrlToBuf(du) {
  const b64 = String(du || '').split(',')[1] || '';
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}
// 파일에서 제목·범위·문항별 유형명 읽기 (PDF일 때만. 사진은 읽지 못하므로 빈 값)
async function describeFile(file) {
  try {
    if (!(window.RETEST && window.RETEST.describePaper) || !/^data:application\/pdf/.test(file.dataUrl || '')) return null;
    const info = await window.RETEST.describePaper(dataUrlToBuf(file.dataUrl));
    return info && Object.keys(info.types || {}).length ? info : (info && (info.title || info.range) ? info : null);
  } catch (e) { console.warn('describe failed', e); return null; }
}
// 이 회차의 본시험지 유형표: 저장해 둔 것 > 서버의 본시험지 PDF에서 읽은 것 > 분석해 둔 유형 이름
async function infoOfRound(round) {
  if (round.mainInfo && round.mainInfo.types && Object.keys(round.mainInfo.types).length >= 5) return round.mainInfo.types;
  // 같은 시험지 파일은 한 번만 서버에서 읽음 (읽어 봤는데 유형이 적으면 다시 받지 않고 분석해 둔 유형 이름으로)
  if (round.mainInfoTried && round.mainInfoTried === round.examPath) return roundTypeMap(round);
  if (round.examPath && window.KMMS && window.KMMS.ready && window.RETEST && window.RETEST.describePaper) {
    try {
      const buf = await window.KMMS.fetchBuf(round.examPath);
      const info = await window.RETEST.describePaper(buf.slice(0));
      if (info && info.range && !round.examRange) round.examRange = String(info.range);
      if (Object.keys(info.types || {}).length >= 5) { round.mainInfo = info; saveState(); return info.types; }
      round.mainInfoTried = round.examPath; saveState();
    } catch (e) { /* 파일을 못 읽으면 분석해 둔 유형 이름으로 */ }
  }
  return roundTypeMap(round);
}
// 재시험지 정보(info)와 후보 회차들을 견줘 점수를 매김
async function scoreRounds(info, rounds) {
  const out = [];
  for (const r of rounds) {
    const tr = typeRatio(info.types, await infoOfRound(r));
    const wk = weekFromTitle(info.title);
    const weekHit = !!wk && weekLabelsOf(r).has(wk);
    const rg = normT(info.range);
    const rangeHit = rg.length >= 4 && normT(r.title || '').includes(rg);
    out.push({ round: r, n: tr.n, hit: tr.hit, ratio: tr.ratio, weekHit, rangeHit, score: (tr.n >= 5 ? tr.ratio * 10 : 0) + (weekHit ? 1 : 0) + (rangeHit ? 2 : 0) });
  }
  return out.sort((x, y) => y.score - x.score);
}
// 확실한가? 유형이 5개 이상 견줘지고 거의 다 맞으며 2등과 차이가 클 때 (유형을 못 읽었으면 주차+범위가 둘 다 맞고 하나뿐일 때)
function confidentBest(ranked) {
  const b = ranked[0], s = ranked[1];
  if (!b) return null;
  if (b.n >= 5) return b.ratio >= 0.8 && (!s || s.n < 5 || s.ratio <= b.ratio - 0.25) ? b : null;
  if (b.weekHit && b.rangeHit && (!s || !(s.weekHit && s.rangeHit))) return b;
  return null;
}
function matchLabel(c) { return (c.n >= 5 ? `유형 ${c.hit}/${c.n} 일치` : '유형은 비교 못 했어요') + (c.weekHit ? ' · 주차 일치' : '') + (c.rangeHit ? ' · 범위 일치' : ''); }
// 선생님께 물어봄: 이 재시험지가 어느 본시험지의 것인지. 돌려주는 값: { round } | { placeholder: true } | null(취소)
function askRetestTarget(fileName, ranked, opt) {
  opt = opt || {};
  return new Promise(resolve => {
    closeWsModal();
    const ov = document.createElement('div');
    ov.id = 'wsModal'; ov.className = 'ws-modal';
    ov.innerHTML = `<div class="ws-modal-box"><h3>${escapeHtml(opt.title || '어느 본시험지의 재시험지인가요?')}</h3>
      <div class="ws-modal-file">${escapeHtml(fileName || '')}</div>
      ${opt.note ? `<div class="field-hint">${escapeHtml(opt.note)}</div>` : ''}
      <div class="ws-choices">${ranked.slice(0, 8).map((c, i) => `<button type="button" class="ws-bigbtn" data-pick="${c.round.id}">${i === 0 && c.score >= 8 ? '⭐ ' : ''}${escapeHtml(c.round.grade)} · ${escapeHtml(roundLabel(c.round))} · ${shortDate(c.round.date)}<small>${escapeHtml(c.round.title || (c.round.types[0] ? c.round.types[0].name : ''))}<br>${escapeHtml(matchLabel(c))}${c.round.retestPath ? ' · 이미 재시험지가 있어요(바뀌어요)' : ''}</small></button>`).join('')}
        ${opt.allowPlaceholder ? '<button type="button" class="ws-bigbtn" data-placeholder>어디에도 없어요 — 본시험지는 나중에 올릴게요<small>재시험지만 먼저 올려 두고, 본시험지를 올리면 자동으로 찾아서 합쳐요</small></button>' : ''}</div>
      <div class="ws-modal-btns"><button type="button" class="btn ghost" id="wsModalCancel">취소</button></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.closest('#wsModalCancel')) { closeWsModal(); resolve(null); return; }
      const b = e.target.closest('[data-pick]');
      if (b) { const r = state.rounds.find(x => x.id === b.dataset.pick); closeWsModal(); resolve(r ? { round: r } : null); return; }
      if (e.target.closest('[data-placeholder]')) { closeWsModal(); resolve({ placeholder: true }); }
    });
  });
}
// 같은 학년의 최근 본시험지 후보
function recentRealRounds(grade) {
  const since = new Date(Date.now() - 100 * 86400000).toISOString().slice(0, 10);
  return scopedRounds().filter(r => !r.individual && r.grade === grade && (r.date || '') >= since);
}
// 재시험지 업로드 직전에 호출됨(cloud.js uploadAux): 맨 뒤에 빠른정답(정답 쪽)이 있는지 보고, 없으면 알려 줌. 돌려주는 값: 올려도 되면 true
async function confirmRetestAnswers(file) {
  if (!(window.RETEST && window.RETEST.checkAnswers) || !/^data:application\/pdf/.test(file.dataUrl || '')) return true;
  let r = null;
  try { r = await window.RETEST.checkAnswers(dataUrlToBuf(file.dataUrl)); } catch (e) { console.warn('answer check failed', e); return true; }
  if (!r || r.kind !== 'none') return true;
  return new Promise(resolve => {
    closeWsModal();
    const ov = document.createElement('div');
    ov.id = 'wsModal'; ov.className = 'ws-modal';
    ov.innerHTML = `<div class="ws-modal-box"><h3>이 재시험지에는 빠른정답이 없어요</h3>
      <div class="ws-modal-file">${escapeHtml(file.name || '')}</div>
      <div class="field-hint">재시험지 PDF 맨 뒤에서 정답 쪽을 찾지 못했어요. 이대로 올리면 재시험지를 출력할 때 <b>빠른정답 1장이 빠져요.</b><br>정답 쪽을 맨 뒤에 붙인 파일이 따로 있다면 취소하고 그 파일을 올려 주세요.</div>
      <div class="ws-choices">
        <button type="button" class="ws-bigbtn" data-ans="cancel">취소 — 정답 쪽이 있는 파일로 다시 올릴게요</button>
        <button type="button" class="ws-bigbtn" data-ans="go">빠른정답 없이 그대로 올리기</button>
      </div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', e => {
      const b = e.target.closest('[data-ans]');
      if (b) { closeWsModal(); resolve(b.dataset.ans === 'go'); return; }
      if (e.target === ov) { closeWsModal(); resolve(false); }
    });
  });
}
// 재시험지 업로드 직전에 호출됨(cloud.js uploadAux): 파일의 제목·범위·유형표만 읽어 두고(나중에 같은 시험 찾기에 씀) 고른 회차에 그대로 붙임.
// 예전에는 유형 이름을 견줘 "선택한 회차와 유형이 달라 보여요" 창을 띄웠는데, 본시험지 유형 이름(AI 분석)과 재시험지 PDF의 유형 이름이
// 표현만 달라도 틀렸다고 나와서 원장님 요청으로 없앰 (2026-12-18). 돌려주는 값: 붙일 회차
async function checkRetestMatch(round, file) {
  window.__lastRetestInfo = null;
  try { const info = await describeFile(file); if (info) window.__lastRetestInfo = info; } catch (e) { /* 못 읽어도 그대로 올림 */ }
  return round;
}
// 본시험지를 등록한 직후: 먼저 올려 둔 재시험지(임시 회차) 중 이 시험지의 것을 찾아 합침. 확실하지 않으면 물어봄
async function matchPlaceholdersFor(round) {
  const phs = state.rounds.filter(p => p.retestOnly && p.grade === round.grade && p.retestPath);
  if (!phs.length) return;
  const mine = await infoOfRound(round);
  const scored = phs.map(p => {
    const tr = typeRatio(p.retestInfo && p.retestInfo.types, mine);
    const wk = p.retestInfo && weekFromTitle(p.retestInfo.title);
    const weekHit = [...weekLabelsOf(p)].some(l => weekLabelsOf(round).has(l)) || (!!wk && weekLabelsOf(round).has(wk));
    const rg = p.retestInfo ? normT(p.retestInfo.range) : '';
    const rangeHit = rg.length >= 4 && normT(round.title || '').includes(rg);
    return { p, n: tr.n, hit: tr.hit, ratio: tr.ratio, weekHit, rangeHit, score: (tr.n >= 5 ? tr.ratio * 10 : 0) + (weekHit ? 1 : 0) + (rangeHit ? 2 : 0) };
  }).sort((x, y) => y.score - x.score);
  const b = scored[0], s = scored[1];
  const sure = b.n >= 5 ? (b.ratio >= 0.8 && (!s || s.n < 5 || s.ratio <= b.ratio - 0.25)) : (b.weekHit && (!s || !s.weekHit));
  let pick = sure ? b.p : null;
  if (!pick) {
    const plausible = scored.filter(c => c.n >= 5 ? c.ratio >= 0.4 : c.weekHit);
    if (!plausible.length) return;   // 관련 있어 보이는 게 없으면 그대로 둠
    const ans = await askRetestTarget('', plausible.map(c => ({ round: c.p, n: c.n, hit: c.hit, ratio: c.ratio, weekHit: c.weekHit, rangeHit: c.rangeHit, score: c.score })), {
      title: '먼저 올려 둔 재시험지가 있어요',
      note: `방금 등록한 시험지(${round.title || roundLabel(round)})의 재시험지는 어느 것인가요? 해당 없으면 취소하세요.`,
    });
    if (!ans || !ans.round) return;
    pick = ans.round;
  }
  moveRetestFields(pick, round, true);
  if (pick.retestInfo) round.retestInfo = pick.retestInfo;
  state.rounds = state.rounds.filter(x => x.id !== pick.id);
  saveState();
  refreshAfterFileChange();
  toast('먼저 올려 둔 재시험지를 이 본시험지와 한 세트로 합쳤어요.');
}

/* ===== 같은 시험이 두 번 등록되어 따로 잡힌 정식 회차 합치기 =====
 * 예) 공용 목록에서 온 "…(10월4주차)" 회차와 직접 올려 분석한 "…10월4주차" 회차 — 하나에는 본시험지, 다른 하나에는 재시험지만 붙어 있는 경우.
 * 같은 학년 · 날짜가 비슷하고(7일 이내) · 제목이 괄호·띄어쓰기만 다르거나 문항별 유형이 거의 같으면 같은 시험으로 보고 하나로 합침.
 * 채점·재시험 기록과 시험지·재시험지 파일은 남기는 회차로 모두 옮기고, 합쳐진 회차는 공용 목록에서 다시 살아나지 않게 기억해 둠. */
function sameExamRounds(a, b) {
  if (a.id === b.id || a.individual || b.individual || a.retestOnly || b.retestOnly) return false;
  if (a.grade !== b.grade || !a.date || !b.date) return false;
  if (!(Math.abs((new Date(a.date) - new Date(b.date)) / 86400000) <= 7)) return false;
  // 제목이 (괄호·띄어쓰기만 빼고) 똑같을 때만 같은 시험으로 봄.
  // 예전에는 문항별 유형이 90% 이상 비슷해도 같은 시험으로 봤는데, 같은 주의 1회·2회나 같은 단원을 이어서 보는 주(중3 등)의
  // 서로 다른 시험까지 하나로 합쳐 버려서 학생의 채점 기록이 지워졌음 (2026-11-17). 그래서 유형 비교는 쓰지 않음.
  return !!normT(a.title) && normT(a.title) === normT(b.title);
}
function reconcileDuplicateRounds() {
  const list = state.rounds.filter(r => !r.individual && !r.retestOnly);
  const used = new Set();
  let merged = 0;
  for (let i = 0; i < list.length; i++) {
    if (used.has(list[i].id)) continue;
    const group = [list[i]];
    for (let j = i + 1; j < list.length; j++) if (!used.has(list[j].id) && sameExamRounds(list[i], list[j])) group.push(list[j]);
    if (group.length < 2) continue;
    group.forEach(g => used.add(g.id));
    // 한 학생이 두 회차 모두에 채점 기록이 있으면 실제로는 서로 다른 시험임 — 기록이 지워지지 않게 합치지 않음
    const ids = new Set(group.map(g => g.id));
    const seen = new Map(); let clash = false;
    state.results.forEach(x => { if (!ids.has(x.roundId)) return; const prev = seen.get(x.studentId); if (prev && prev !== x.roundId) clash = true; else seen.set(x.studentId, x.roundId); });
    if (clash) continue;
    // 남길 회차: 파일이 많이 붙어 있고 채점 기록이 많은 것 (같으면 id가 작은 것)
    const score = r => (r.examPath ? 1000 : 0) + (r.retestPath ? 100 : 0) + state.results.filter(x => x.roundId === r.id).length;
    group.sort((x, y) => score(y) - score(x) || String(x.id).localeCompare(String(y.id)));
    const keep = group[0];
    group.slice(1).forEach(o => {
      ['examPath', 'examName', 'examFile', 'mainInfo', 'retestPath', 'retestName', 'retestAnsPath', 'retestAnsName', 'retestInfo', 'difficulty', 'competency', 'week', 'hintName', 'examRange', 'mainInfoTried', 'diffRepairTried'].forEach(k => { if (keep[k] === undefined && o[k] !== undefined) keep[k] = o[k]; });
      state.results.forEach(r => { if (r.roundId === o.id) r.roundId = keep.id; });   // 위에서 겹치는 학생이 없음을 확인했으므로 지우지 않고 옮기기만 함
      (state.retests || []).forEach(r => { if (r.roundId === o.id) r.roundId = keep.id; });
      state.rounds = state.rounds.filter(x => x.id !== o.id);
      if (!state.mergedRoundIds) state.mergedRoundIds = {};
      state.mergedRoundIds[o.id] = keep.id;
      merged++;
    });
  }
  if (merged) { saveState(); try { toast(`같은 시험으로 따로 등록돼 있던 회차 ${merged}개를 하나로 합쳤어요 (본시험지·재시험지·채점 기록 모두 유지).`); } catch (e) {} }
  return merged;
}
// 이미 따로 잡혀 있는 "재시험지만 있는 회차"를 같은 시험의 본시험지에 자동으로 합침 (후보가 하나로 정해질 때만)
function reconcileRetestOnly() {
  let n = 0;
  state.rounds.filter(r => r.retestOnly && !hasTypeInfo(r)).forEach(p => {
    const real = pickReal(findRealRounds(p.grade, [...weekLabelsOf(p)], p.date));
    if (!real || (real.retestPath && p.retestPath)) return;
    moveRetestFields(p, real, false);
    state.rounds = state.rounds.filter(x => x.id !== p.id);
    n++;
  });
  if (n) { saveState(); try { toast(`따로 올라가 있던 재시험지 ${n}개를 본시험지와 한 세트로 합쳤어요.`); } catch (e) {} }
  return n;
}
async function reconcileRetestTyped() {
  let n = 0;
  for (const p of state.rounds.filter(r => r.retestOnly && hasTypeInfo(r))) {
    const ranked = await scoreRounds(p.retestInfo, recentRealRounds(p.grade));
    const sure = confidentBest(ranked);
    if (!sure) continue;
    moveRetestFields(p, sure.round, false);
    state.rounds = state.rounds.filter(x => x.id !== p.id);
    n++;
  }
  if (n) { saveState(); refreshAfterFileChange(); toast(`따로 올라가 있던 재시험지 ${n}개를 같은 시험의 본시험지와 합쳤어요.`); }
  return n;
}
// 본시험지 연결: 임시 회차(재시험지만 있는 것)를 사용자가 고른 본시험지 회차에 합침
function openLinkRetestOnly(phId) {
  const ph = state.rounds.find(r => r.id === phId);
  if (!ph) return;
  closeWsModal();
  const cands = scopedRounds().filter(r => !r.individual && r.grade === ph.grade).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 12);
  const ov = document.createElement('div');
  ov.id = 'wsModal'; ov.className = 'ws-modal';
  ov.innerHTML = `<div class="ws-modal-box"><h3>어느 본시험지의 재시험지인가요?</h3>
    <div class="ws-modal-file">${escapeHtml(ph.title || '재시험지')}</div>
    <div class="ws-choices">${cands.length ? cands.map(r => `<button type="button" class="ws-bigbtn" data-link-to="${r.id}">${escapeHtml(r.grade)} · ${escapeHtml(roundLabel(r))} · ${shortDate(r.date)}<small>${escapeHtml(r.title || (r.types[0] ? r.types[0].name : ''))}${r.retestPath ? ' — 이미 재시험지가 있어요 (바뀌어요)' : ''}</small></button>`).join('') : '<div class="field-hint">같은 학년의 본시험지가 아직 없어요. 먼저 본시험지를 올려 등록하세요.</div>'}</div>
    <div class="ws-modal-btns"><button type="button" class="btn ghost" id="wsModalCancel">취소</button></div></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', e => {
    if (e.target === ov || e.target.closest('#wsModalCancel')) { closeWsModal(); return; }
    const b = e.target.closest('[data-link-to]');
    if (!b) return;
    const to = state.rounds.find(r => r.id === b.dataset.linkTo);
    if (!to) return;
    moveRetestFields(ph, to, true);
    state.rounds = state.rounds.filter(x => x.id !== ph.id);
    saveState();
    closeWsModal();
    refreshAfterFileChange();
    toast('본시험지와 한 세트로 연결했어요.');
  });
}
/* ===== 파일 이름에 적힌 학년(중1, 고1…)이 시험지·학생의 학년과 다르면 알려 줌 (엉뚱한 학년 시험지가 붙는 실수 방지) ===== */
function gradeInName(name) {
  const m = String(name || '').match(/(?<![가-힣])(초[1-6]|중[1-3]|고[1-3])(?![0-9])/);
  return m ? m[1] : '';
}
// 시험지(회차)에 올라간 파일의 이름이 다른 학년이면 그 학년을, 아니면 ''
function fileGradeMismatch(round, kind) {
  const g = gradeInName(kind === 'main' ? round.examName : round.retestName);
  return g && round.grade && g !== round.grade ? g : '';
}
// 업로드 직전: 올리려는 파일 이름의 학년이 고른 시험지 학년과 다르면 물어봄. 올려도 되면 true
function confirmFileGrade(round, file) {
  const g = gradeInName(file && file.name);
  if (!g || !round || !round.grade || g === round.grade) return Promise.resolve(true);
  return new Promise(resolve => {
    closeWsModal();
    const ov = document.createElement('div');
    ov.id = 'wsModal'; ov.className = 'ws-modal';
    ov.innerHTML = `<div class="ws-modal-box"><h3>학년이 다른 것 같아요</h3>
      <div class="ws-modal-file">${escapeHtml(file.name || '')}</div>
      <div class="field-hint">이 파일 이름에는 <b>${escapeHtml(g)}</b>라고 적혀 있는데, 올리려는 시험지는 <b>${escapeHtml(round.grade)}</b> ${escapeHtml(roundLabel(round))}이에요.<br>잘못 올리면 ${escapeHtml(round.grade)} 학생에게 ${escapeHtml(g)} 재시험지가 나와요.</div>
      <div class="ws-choices">
        <button type="button" class="ws-bigbtn" data-fg="cancel">취소 — 다시 확인할게요</button>
        <button type="button" class="ws-bigbtn" data-fg="go">${escapeHtml(round.grade)} 시험지가 맞아요, 그대로 올리기</button>
      </div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', e => {
      const b = e.target.closest('[data-fg]');
      if (b) { closeWsModal(); resolve(b.dataset.fg === 'go'); return; }
      if (e.target === ov) { closeWsModal(); resolve(false); }
    });
  });
}
// 만든 재시험지가 어느 회차·파일에서 나왔는지 한 줄로 보여 줌 (잘못된 시험지가 나올 때 원인을 바로 알 수 있게)
function retestSourceLine(round, student) {
  const sg = student && (student.examGrade || student.grade);
  return `<div class="field-hint">출처: <b>${escapeHtml(round.grade || '-')}</b> ${escapeHtml(roundLabel(round))} · ${escapeHtml(round.title || '')} · 파일 ${escapeHtml(round.retestName || '(이름 없음)')}${sg ? ' · 학생 학년 ' + escapeHtml(sg) : ''}</div>`;
}
// 재시험지 내용(유형 이름)과 본시험지 유형을 견줘 띄우던 빨간 경고는 잘못 나오는 경우가 많아 없앰 (2026-12-18)
async function retestContentWarn() { return ''; }
// 학생 재시험지를 만들 때 쓰는 경고 (학생 학년 · 시험지 학년 · 파일 이름 학년 비교)
function retestGradeWarn(round, student) {
  const fg = gradeInName(round.retestName);
  const sg = student && (student.examGrade || student.grade);
  const can = window.KMMS && !window.KMMS.demo;
  // 학생 학년과 이 회차의 학년이 다르면(예: 중1 학생이 고1 시험지로 채점돼 있음) 파일과 상관없이 알려 줌
  // 단, 학년이 올라가기 전(예전 학년)의 시험지로 채점된 기록은 정상이므로 경고하지 않음
  if (student && sg && round.grade && sg !== round.grade && !(typeof isPastGradeOf === 'function' && isPastGradeOf(student, round.grade))) {
    return `<div class="field-hint" style="color:#c0392b;font-weight:700;">⚠ ${escapeHtml(student.name)} 학생은 ${escapeHtml(sg)}인데, 이 채점 기록은 <b>${escapeHtml(round.grade)}</b> 시험지(${escapeHtml(roundLabel(round))})예요. 그래서 ${escapeHtml(round.grade)} 재시험지가 나와요. 채점 입력 탭 아래 "학생별 채점 현황"에서 이 회차 기록을 취소하고, ${escapeHtml(sg)} 시험지로 다시 채점하세요.</div>`;
  }
  const bad = fg && ((round.grade && fg !== round.grade) || (sg && fg !== sg));
  if (!bad) return '';
  return `<div class="field-hint" style="color:#c0392b;font-weight:700;">⚠ 이 재시험지 파일 이름은 "${escapeHtml(fg)}"인데, ${student ? escapeHtml(student.name) + ' 학생은 ' + escapeHtml(sg || round.grade || '') + ' · ' : ''}시험지는 ${escapeHtml(round.grade || '')}이에요. 학년이 다른 재시험지가 올라간 것 같아요. ${can ? `<button type="button" class="icon-btn" data-exam-upload="${round.id}" data-kind="retest">재시험지 교체</button>` : ''}</div>`;
}

// 지금 현황판에서 보고 있는 주차의 금요일(YYYY-MM-DD)
function wsFridayIso() {
  const d = new Date(wsDateOf(wsWeekOffset) + 'T00:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 4);
  return toISODate(d);
}
async function uploadRetestOnly(grade, date, file) {
  const fr = await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(file); });
  // 이 재시험지가 어느 본시험지의 것인지: 문항 번호별 유형명이 맞는 시험지를 우선, 그다음 주차·범위. 확실하지 않으면 선생님께 물어봄.
  // 같은 학년에 시험지 종류가 여러 개여도(예: M반·T반) 유형이 다르면 구별됨.
  const info = await describeFile({ name: file.name, dataUrl: fr });
  const cands = recentRealRounds(grade);
  let real = null, forcePlaceholder = false;
  if (cands.length) {
    const ranked = info ? await scoreRounds(info, cands) : [];
    const sure = info ? confidentBest(ranked) : null;
    if (sure) real = sure.round;
    else if (!info || ranked.every(c => c.n < 5)) {
      // 유형을 견줄 수 없으면(사진 등) 이름·날짜의 주차로 하나로 정해질 때만 자동으로
      const fileWeek = weekFromTitle(file.name);
      real = pickReal(findRealRounds(grade, [fileWeek], null)) || pickReal(findRealRounds(grade, [dateToWeekLabel(date)], date));
    }
    if (!real) {
      const list = ranked.length ? ranked : cands.map(r => ({ round: r, n: 0, hit: 0, ratio: 0, weekHit: false, rangeHit: false, score: 0 }));
      const ans = await askRetestTarget(file.name, list, { allowPlaceholder: true, note: '자동으로 정하기 어려워요. 이 재시험지가 속한 본시험지를 골라 주세요.' });
      if (!ans) return false;
      if (ans.round) real = ans.round; else forcePlaceholder = true;
    }
  }
  const r = real || createRetestOnlyRound(grade, date, file.name);
  if (!real) { const fw = weekFromTitle(file.name); if (fw) r.week = fw; }
  window.__lastRetestInfo = info || null;
  toast('재시험지를 올리는 중…');
  const ok = await window.KMMS.uploadAux(r, 'retest', { name: file.name, dataUrl: fr, __matched: true });
  if (!ok) { if (!real) { state.rounds = state.rounds.filter(x => x.id !== r.id); saveState(); renderRounds(); } return false; }
  toast(real ? `${grade} 재시험지를 올렸어요.` : `${grade} 재시험지를 올렸어요. 본시험지는 나중에 올리면 자동으로 합쳐져요.`);
  return true;
}

/* ===== 채점 입력 · 시험지 업로드 현황: 바로 올리기 / 끌어다 놓기(본시험지·재시험지 고르는 팝업) / 삭제 ===== */
function wsRounds() {
  const label = dateToWeekLabel(wsDateOf(wsWeekOffset));
  return scopedRoundsAll().filter(r => !r.individual && (r.total === 30 || isElementaryGrade(r.grade)) && wsGradesNow().includes(r.grade) && roundWeekLabel(r) === label)
    .sort((x, y) => wsGradesNow().indexOf(x.grade) - wsGradesNow().indexOf(y.grade) || x.date.localeCompare(y.date));
}
function closeWsModal() { const m = document.getElementById('wsModal'); if (m) m.remove(); }
// 본시험지를 시험지 탭의 "본시험지 등록"과 똑같이 처리: 시험지 탭 양식에 파일을 넣고 → AI 분석 → 회차 자동 저장 → 서버 업로드 → 공용 파일 공유.
// 주차는 시험지(제목·인쇄된 주차)가 우선, 없으면 현황판에서 보고 있는 주차의 금요일로 정함
async function startMainExamAnalysis(file, grade, opt) {
  opt = opt || {};
  const btn = document.getElementById('aiAnalyzeBtn');
  if (btn && btn.disabled) { toast('분석 중인 시험지가 있어요. 끝난 뒤 다시 올려주세요.'); return; }
  resetRoundForm();
  const gsel = document.getElementById('roundGrade');
  if (grade) { gsel.value = grade; gsel.dispatchEvent(new Event('change', { bubbles: true })); }
  roundGradeLocked = !!grade;   // 학년을 지정해서 올렸으면 그 학년 그대로
  const input = document.getElementById('examFileInput');
  const dt = new DataTransfer(); dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  const st = document.getElementById(opt.statusId || 'wsAnalyzeStatus');
  if (st) { st.style.color = 'var(--ink)'; st.textContent = '⏳ AI가 유형을 분석하는 중이에요. 끝날 때까지 잠시만 기다려 주세요 (몇 초~1분)'; }
  for (let n = 0; n < 150 && !(pendingExamFile && pendingExamFile.dataUrl); n++) await new Promise(r => setTimeout(r, 100));
  if (!(pendingExamFile && pendingExamFile.dataUrl)) { if (st) st.textContent = '시험지 파일을 읽지 못했어요.'; return; }
  if (opt.elem) pendingElemExtras = { ...opt.elem, file: pendingExamFile };   // 이 파일의 분석 결과는 그 학생의 개별 시험지로 저장함
  // 제목(파일명)에 주차가 없으면 현황판에서 보고 있는 주차의 금요일로 날짜를 맞춰둠 (이후 AI가 시험지에서 읽은 주차가 있으면 그쪽이 우선)
  if (!/(\d{1,2})\s*(?:월|-)\s*(\d)\s*주\s*차/.test(document.getElementById('roundTitle').value) && appScope() !== 'elem') {
    const d = new Date(wsDateOf(wsWeekOffset) + 'T00:00:00');
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 4);
    setRoundDate(toISODate(d));
  }
  analyzeExamWithAI();
}
// 시험지 탭의 분석 진행 문구를 현황판에도 보여줌 (채점 입력 화면에서 진행 상황을 볼 수 있게)
document.addEventListener('DOMContentLoaded', () => {
  const src = document.getElementById('aiAnalyzeStatus');
  const dsts = ['wsAnalyzeStatus', 'esAnalyzeStatus'].map(id => document.getElementById(id)).filter(Boolean);
  if (!src || !dsts.length) return;
  new MutationObserver(() => { const t = src.textContent; dsts.forEach(dst => { dst.textContent = /분석 중이에요/.test(t) ? '⏳ AI가 유형 분석 중이에요. 끝날 때까지 기다려 주세요 (몇 초~1분)' : t; dst.style.color = src.style.color; }); }).observe(src, { childList: true, characterData: true, subtree: true });
});

// 끌어다 놓은(또는 고른) 파일이 본시험지인지 재시험지인지 물어봄.
// 본시험지 → 바로 AI 유형 분석(시험지 탭과 동일) / 재시험지 → 바로 업로드(회차가 여러 개라 헷갈릴 때만 어느 회차인지 한 번 더 물음)
// opt: { kind('main'|'retest') 이미 정해졌으면 묻지 않음, roundId, grade }
function openWsUpload(file, opt) {
  opt = opt || {};
  if (!window.KMMS) { toast('로그인한 뒤에 올릴 수 있어요.'); return; }
  if (!/^(application\/pdf|image\/)/.test(file.type)) { toast('PDF나 사진 파일만 올릴 수 있어요.'); return; }
  if (file.size > MAX_ANALYZE_FILE_BYTES) { toast(`파일이 너무 커요 (${(file.size / 1024 / 1024).toFixed(1)}MB). 50MB 이하로 올려주세요.`); return; }
  closeWsModal();
  const uploadRetest = r => {
    closeWsModal();
    const fr = new FileReader();
    fr.onload = async () => {
      toast('재시험지를 올리는 중…');
      await window.KMMS.uploadAux(r, 'retest', { name: file.name, dataUrl: fr.result });
    };
    fr.readAsDataURL(file);
  };
  const chooseRetestRound = () => {
    // 파일 이름에 적힌 주차("[캐치유] 10월4주차 재시험.pdf")와 같은 주차의 본시험지가 하나로 정해지면 그 회차에 바로 붙임
    const fw = weekFromTitle(file.name);
    if (fw) {
      const hit = scopedRounds().filter(r => !r.individual && wsGradesNow().includes(r.grade) && (!opt.grade || r.grade === opt.grade) && weekLabelsOf(r).has(fw));
      if (hit.length === 1) { uploadRetest(hit[0]); return; }
    }
    const rounds = wsRounds();
    const exact = opt.roundId && rounds.find(r => r.id === opt.roundId);
    const inGrade = opt.grade ? rounds.filter(r => r.grade === opt.grade) : [];
    let only = exact || (inGrade.length === 1 ? inGrade[0] : null);
    if (!only && !opt.grade && rounds.length === 1) only = rounds[0];
    if (only) { uploadRetest(only); return; }
    // 학년을 알고 그 주에 그 학년 회차가 없으면 본시험지 없이 바로 만들어서 올림
    if (opt.grade && !inGrade.length) { closeWsModal(); uploadRetestOnly(opt.grade, wsFridayIso(), file); return; }
    const noRound = wsGradesNow().filter(g => !rounds.some(r => r.grade === g));
    const box = document.querySelector('#wsModal .ws-modal-box');
    box.innerHTML = `<h3>어느 학년·회차의 재시험지인가요?</h3><div class="ws-modal-file">${escapeHtml(file.name)}</div>
      <div class="ws-choices">${rounds.map(r => `<button type="button" class="ws-bigbtn" data-pick-round="${r.id}">${escapeHtml(r.grade)} · ${escapeHtml(r.title || shortDate(r.date))}${r.retestPath ? '<small>이미 재시험지가 있어요 (교체돼요)</small>' : ''}</button>`).join('')}
      ${noRound.map(g => `<button type="button" class="ws-bigbtn" data-new-grade="${g}">${g}<small>본시험지 없이 재시험지만 먼저 올려요</small></button>`).join('')}</div>
      <div class="ws-modal-btns"><button type="button" class="btn ghost" id="wsModalCancel">취소</button></div>`;
    box.querySelectorAll('[data-pick-round]').forEach(b => b.addEventListener('click', () => uploadRetest(state.rounds.find(r => r.id === b.dataset.pickRound))));
    box.querySelectorAll('[data-new-grade]').forEach(b => b.addEventListener('click', () => { closeWsModal(); uploadRetestOnly(b.dataset.newGrade, wsFridayIso(), file); }));
  };
  const handle = kind => {
    if (kind === 'main') { const pg = (document.getElementById('wsPickGrade') || {}).value || opt.grade || ''; closeWsModal(); startMainExamAnalysis(file, pg); return; }
    // 모달이 아직 없으면(버튼으로 종류를 이미 정한 경우) 회차 고르는 창을 띄울 틀부터 만듦
    if (!document.getElementById('wsModal')) {
      const m = document.createElement('div'); m.id = 'wsModal'; m.className = 'ws-modal';
      m.innerHTML = '<div class="ws-modal-box"></div>';
      m.addEventListener('click', e => { if (e.target === m || e.target.closest('#wsModalCancel')) closeWsModal(); });
      document.body.appendChild(m);
    }
    chooseRetestRound();
  };
  if (opt.kind) { handle(opt.kind); return; }
  const ov = document.createElement('div');
  ov.id = 'wsModal'; ov.className = 'ws-modal';
  ov.innerHTML = `<div class="ws-modal-box" role="dialog" aria-label="시험지 올리기">
    <h3>어떤 시험지인가요?</h3>
    <div class="ws-modal-file">${escapeHtml(file.name)}</div>
    <div class="field-hint" style="margin:8px 0 4px;">학년 지정 (본시험지일 때 · 정하면 AI가 학년을 바꾸지 않아요)</div>
    <select id="wsPickGrade" style="width:100%;padding:8px;font-size:15px;margin-bottom:10px;"><option value="">AI가 자동으로 판단</option>${ALL_GRADES.filter(g => gradeAllowed(g)).map(g => `<option value="${g}"${g === opt.grade ? ' selected' : ''}>${g}</option>`).join('')}</select>
    <div class="ws-choices">
      <button type="button" class="ws-bigbtn" data-wskind-pick="main">본시험지<small>AI가 문항별 유형을 분석해서 등록해요 (몇 초~1분, 기다리면 돼요)</small></button>
      <button type="button" class="ws-bigbtn" data-wskind-pick="retest">재시험지<small>분석 없이 바로 업로드해요</small></button>
    </div>
    <div class="ws-modal-btns"><button type="button" class="btn ghost" id="wsModalCancel">취소</button></div>
  </div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', e => {
    if (e.target === ov || e.target.closest('#wsModalCancel')) { closeWsModal(); return; }
    const b = e.target.closest('[data-wskind-pick]');
    if (b) handle(b.dataset.wskindPick);
  });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeWsModal(); });
document.addEventListener('DOMContentLoaded', () => {
  const card = document.getElementById('weeklyStatusCard');
  if (!card) return;
  const wsTitle = card.querySelector('h2');
  if (wsTitle) wsTitle.addEventListener('click', () => card.classList.toggle('ws-open'));
  const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  // 채점 입력 화면(업로드 현황 카드 안팎, 고3 아래 빈 곳까지)의 어디에 놓아도 받음. 다른 탭에서는 동작하지 않음
  const inZone = e => {
    const panel = document.getElementById('panel-score');
    return !!panel && panel.classList.contains('active') && document.body.classList.contains('view-catchu')
      && !document.getElementById('wsModal') && !(e.target.closest && e.target.closest('input[type=file]'));
  };
  document.addEventListener('dragover', e => { if (hasFiles(e) && inZone(e)) { e.preventDefault(); card.classList.add('drop-hot'); } });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) card.classList.remove('drop-hot'); });
  document.addEventListener('dragend', () => card.classList.remove('drop-hot'));
  document.addEventListener('drop', e => {
    if (!hasFiles(e) || !inZone(e)) return;
    e.preventDefault(); card.classList.remove('drop-hot');
    const files = e.dataTransfer.files;
    if (files.length > 1) toast('한 번에 한 파일씩 올려 주세요. 첫 번째 파일만 올려요.');
    const rnd = e.target.closest('.ws-round'), gr = e.target.closest('.ws-grade');
    openWsUpload(files[0], { roundId: rnd ? rnd.dataset.round : '', grade: gr ? gr.dataset.grade : '' });
  });
  card.addEventListener('click', async e => {
    const pickBtn = e.target.closest('[data-ws-pick]');
    if (pickBtn) {
      e.preventDefault();
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'application/pdf,image/*';
      input.onchange = () => { if (input.files[0]) openWsUpload(input.files[0], { kind: pickBtn.dataset.wsPick }); };
      input.click();
      return;
    }
    const link = e.target.closest('[data-ph-link]');
    if (link) { e.preventDefault(); openLinkRetestOnly(link.dataset.phLink); return; }
    const del = e.target.closest('[data-exam-del]');
    if (del) {
      e.preventDefault();
      const r = state.rounds.find(x => x.id === del.dataset.examDel);
      if (!r || !window.KMMS) return;
      const nm = del.dataset.kind === 'main' ? '본시험지' : '재시험지';
      if (!confirm(`${r.grade || ''} ${r.title || shortDate(r.date)}의 ${nm} 파일을 삭제할까요?\n(잘못 올렸을 때 지우는 용도예요. 삭제 후 다시 올릴 수 있어요.)`)) return;
      await window.KMMS.deleteFile(r, del.dataset.kind);
    }
  });
});

// KMMS 데스크톱 앱 설치 파일(GitHub 릴리스의 최신 버전) — 앱에서는 재시험지를 인쇄 창 없이 바로, 문제 쪽은 양면 + 왼쪽 위 스테이플까지 출력함
const APP_DOWNLOAD_URL = 'https://github.com/FELIXCHA-23/catchu-report/releases/latest/download/KMMS-Setup.exe';
const APP_LATEST_VERSION = '1.2.0';   // 새 설치 파일을 릴리스에 올릴 때 이 값도 같이 올림 (설치된 앱이 이보다 낮으면 새 버전 안내가 뜸)
const IS_WINDOWS = /Windows/i.test(navigator.userAgent || '');
function cmpVer(a, b) {
  const x = String(a || '0').split('.').map(n => parseInt(n, 10) || 0), y = String(b || '0').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); }
  return 0;
}
const installedAppVersion = () => window.KMMS_DESKTOP ? (window.KMMS_DESKTOP.version || '1.0.0') : '';
function showAppBanner(html) {
  const bar = document.createElement('div');
  bar.className = 'autoprint-banner no-print';
  bar.innerHTML = html;
  bar.addEventListener('click', e => { if (e.target.closest('[data-app-later], [data-app-close]')) setTimeout(() => bar.remove(), 50); });
  document.body.appendChild(bar);
}
// 로그인한 뒤: 앱이 없으면 이 컴퓨터에서 처음 한 번 설치 안내, 앱이 이미 있으면 새 버전이 나왔을 때 한 번 업데이트 안내
function maybeOfferApp() {
  if (!(window.KMMS && window.KMMS.ready) || window.KMMS.demo) return false;
  const inst = installedAppVersion();
  if (inst) {
    if (cmpVer(inst, APP_LATEST_VERSION) >= 0) return true;
    let seen = '';
    try { seen = localStorage.getItem('kmms_app_update_seen') || ''; } catch (e) {}
    if (seen === APP_LATEST_VERSION) return true;
    try { localStorage.setItem('kmms_app_update_seen', APP_LATEST_VERSION); } catch (e) {}
    showAppBanner(`<div><b>KMMS 앱 새 버전이 있어요</b> (설치된 버전 ${inst} → 최신 ${APP_LATEST_VERSION})<br>재시험지 문제 쪽을 <b>양면 + 왼쪽 위 스테이플</b>로 인쇄하는 등 인쇄 기능이 바뀌었어요. 받은 설치 파일을 실행하면 지금 앱 위에 덮어 설치되고, 로그인은 그대로 유지돼요.<br><span class="field-hint">윈도우가 "PC를 보호했습니다"라고 하면 "추가 정보 → 실행"을 누르세요. 설치 전에 앱은 꺼 두세요.</span></div><div class="autoprint-btns"><button type="button" class="btn ghost" data-app-later>나중에</button><a class="btn primary" href="${APP_DOWNLOAD_URL}" data-app-close style="text-decoration:none;">새 버전 받기</a></div>`);
    return true;
  }
  let seen = false;
  try { seen = !!localStorage.getItem('kmms_app_offered'); } catch (e) {}
  if (seen) return true;
  try { localStorage.setItem('kmms_app_offered', '1'); } catch (e) {}
  if (!IS_WINDOWS) return true;
  showAppBanner(`<div><b>KMMS 앱을 설치하면 재시험지가 인쇄 창 없이 바로 출력돼요.</b><br>8층 고속복사기로 A4 1부, 문제 쪽은 양면 + 왼쪽 위 스테이플까지 자동으로 지정됩니다. 설치는 한 번만 하면 되고, 사이트가 업데이트되면 앱도 자동으로 최신이 돼요.<br><span class="field-hint">처음 설치할 때 윈도우가 "PC를 보호했습니다"라고 하면 "추가 정보 → 실행"을 누르세요.</span></div><div class="autoprint-btns"><button type="button" class="btn ghost" data-app-later>나중에</button><a class="btn primary" href="${APP_DOWNLOAD_URL}" data-app-close style="text-decoration:none;">KMMS 앱 받기</a></div>`);
  return true;
}
document.addEventListener('DOMContentLoaded', () => {
  const timer = setInterval(() => { if (maybeOfferApp()) clearInterval(timer); }, 3000);
  // 대문의 "KMMS 앱 받기" 링크: 앱을 이미 쓰는 사람도 새 버전을 받을 수 있게 항상 보임 (앱 안에서는 설치된 버전과 최신 버전을 같이 표시)
  const box = document.getElementById('landingApp');
  if (box) {
    const inst = installedAppVersion();
    const a = box.querySelector('a'), sp = box.querySelector('span');
    if (inst) {
      a.textContent = cmpVer(inst, APP_LATEST_VERSION) < 0 ? 'KMMS 앱 새 버전 받기' : 'KMMS 앱 다시 받기';
      sp.textContent = `설치된 버전 ${inst} · 최신 버전 ${APP_LATEST_VERSION}${cmpVer(inst, APP_LATEST_VERSION) < 0 ? ' — 업데이트할 수 있어요' : ' — 최신이에요'}`;
    } else {
      a.textContent = 'KMMS 앱 받기 (Windows)';
      sp.textContent = `설치하면 재시험지가 인쇄 창 없이 바로, 양면·스테이플까지 출력돼요 · 최신 버전 ${APP_LATEST_VERSION}`;
    }
  }
});
const AUTOPRINT_HINT = window.KMMS_DESKTOP ? '' : `<div class="field-hint">인쇄 창 없이 바로 출력(스테이플 포함)하려면 <a href="${APP_DOWNLOAD_URL}">KMMS 앱 받기</a> (컴퓨터마다 처음 한 번만)</div>`;

// 만든 재시험지를 A4로 인쇄: 문제 쪽(1부)을 먼저 인쇄하고, 이어서 빠른정답 1장을 인쇄함. 인쇄 창을 거치므로 프린터 설정(스테이플·부수)은 프린터 기본값을 따름
// (인쇄 창 없이 바로 나가게 하려면 크롬을 --kiosk-printing 으로 연 창에서 쓰면 됨 — "KMMS_자동인쇄_실행.bat")
function printCanvases(canvases, opts) {
  // KMMS 데스크톱 앱에서 열었으면 인쇄 창 없이 바로 프린터로 보냄 (A4 · 1부, opts.staple 이면 왼쪽 위 스테이플)
  if (window.KMMS_DESKTOP && window.KMMS_DESKTOP.print) {
    return window.KMMS_DESKTOP.print(canvases.map(c => c.toDataURL('image/jpeg', 0.92)), '재시험지', opts || {})
      .then(r => {
        if (r && r.ok === false) toast('인쇄하지 못했어요: ' + (r.reason || '프린터를 확인해 주세요'));
        else if (r && r.duplexRequested && r.duplexApplied === false) toast('양면 인쇄를 지정하지 못해서 프린터 기본값으로 인쇄했어요. 앱 위쪽 "인쇄 설정"에서 프린터를 확인해 보세요.');
        else if (r && r.stapleRequested && !r.stapleApplied) toast('스테이플을 지정하지 못해서 스테이플 없이 인쇄했어요. 앱 위쪽 "인쇄 설정 → 스테이플 설정 확인"을 눌러 보세요.');
        return true;
      })
      .catch(() => true);
  }
  return new Promise(async resolve => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(f);
    const d = f.contentDocument;
    d.open();
    d.write(`<!doctype html><html><head><meta charset="utf-8"><title>재시험지</title><style>@page{size:A4 portrait;margin:0}html,body{margin:0;padding:0;background:#fff}img{display:block;width:210mm;height:297mm;break-after:page;page-break-after:always}img:last-child{break-after:auto;page-break-after:auto}</style></head><body>${canvases.map(c => `<img src="${c.toDataURL('image/jpeg', 0.92)}">`).join('')}</body></html>`);
    d.close();
    await Promise.all([...d.images].map(img => img.complete ? null : new Promise(r => { img.onload = r; img.onerror = r; })));
    const w = f.contentWindow;
    let finished = false;
    const done = () => { if (finished) return; finished = true; setTimeout(() => { f.remove(); resolve(true); }, 400); };
    w.onafterprint = done;
    setTimeout(done, 180000);
    w.focus();
    w.print();
  });
}
// 보낸 출력 요청이 실제로 출력됐는지 지켜보고 결과를 알려줌 (화면은 막지 않음)
function watchPrintJobs(jobs, say) {
  (async () => {
    let bad = '';
    for (const j of jobs) {
      const st = await window.KMMS.waitPrint(j.id, x => { if (x.status === 'printing') say('8층 PC에서 출력하는 중…'); });
      const cur = (state.printJobs || []).find(x => x.id === j.id) || j;
      if (st === 'failed') bad = '출력 PC에서 출력하지 못했어요: ' + (cur.note || '프린터를 확인해 주세요');
      else if (st === 'expired') bad = '요청이 오래돼서 출력되지 않았어요. 다시 보내 주세요.';
      else if (st === 'timeout' || st === 'gone') bad = bad || '아직 출력되지 않았어요. 8층 PC가 켜져 있고 KMMS 앱이 열려 있는지 확인해 주세요. (켜지면 30분 안에 자동 출력돼요)';
      else if (cur.note) say('출력했어요 (' + cur.note + ')');
    }
    say(bad || '8층 복사기에서 출력했어요 ✓');
    if (bad) toast(bad);
  })();
}
async function printRetestSet(which) {
  const L = retestGenLast;
  if (!L) return;
  const say = t => document.querySelectorAll('#rtPrintStatus, .rt-status').forEach(el => { el.textContent = t; });
  const prob = L.res.previews.slice(0, L.res.problemPages), ans = L.res.previews.slice(L.res.problemPages);
  const K = window.KMMS;
  // 앱이 없는 기기(아이패드 등)에서는 묻지 않고 바로 8층 출력 PC로 보냄
  const remote = !window.KMMS_DESKTOP && !!(K && K.ready && !K.demo && K.sendPrint);
  const jobs = [];
  const out = async (cvs, opts, title) => {
    if (!remote) return printCanvases(cvs, opts);
    const job = await K.sendPrint(cvs, { ...opts, title });
    if (!job) throw new Error('send');
    jobs.push(job);
    return true;
  };
  try {
    if (which !== 'ans') {
      say(remote ? '8층 PC로 문제를 보내는 중…' : window.KMMS_DESKTOP ? '문제를 인쇄하고 있어요 (A4 · 1부 · 양면 · 왼쪽 위 스테이플)…' : '문제를 인쇄하고 있어요 (A4 · 1부)…');
      await out(prob, { staple: true, duplex: true }, '재시험지 문제');   // 문제 쪽: 양면 · 왼쪽 위 스테이플
    }
    if (ans.length) {
      if (which !== 'ans' && !remote) await new Promise(r => setTimeout(r, 1000));
      say(remote ? '8층 PC로 빠른정답을 보내는 중…' : '빠른정답 1장을 인쇄하고 있어요…');
      await out(ans, { staple: false, duplex: false }, '재시험 빠른정답');   // 빠른정답 1장: 단면 · 스테이플 없음
    }
  } catch (e) {
    if (remote) { say('보내지 못했어요. 다시 눌러 주세요.'); return; }
    throw e;
  }
  if (remote) { say(K.printHostAlive() ? '8층 PC로 보냈어요. 출력되는지 확인 중…' : '8층 PC로 보냈어요. 다만 출력 PC가 켜져 있는지 확인되지 않아요 — 켜지면 30분 안에 출력돼요.'); watchPrintJobs(jobs, say); return; }
  say('인쇄를 보냈어요.');
}
document.addEventListener('click', e => {
  const b = e.target.closest ? e.target.closest('[data-rt-print]') : null;
  if (!b) return;
  e.preventDefault();
  const host = b.closest('#retestPrintWrap, #retestGenWrap, #colPrintWrap');
  if (host && host._rtLast) retestGenLast = host._rtLast;
  b.disabled = true;
  printRetestSet(b.dataset.rtPrint).finally(() => { b.disabled = false; });
});

const COLLECT_RETEST_NOTE = '<div class="field-hint">오답 모음 시험지라서, 틀린 문제를 원래 문제(본시험지)로 뽑았어요. (처음에 본시험지 문제로 나갔던 문항은 재시험지 문제로)</div>';
/* ===== 채점 후 학생별 재시험지 자동 생성 ===== */
let retestGenTimer = null, retestGenSeq = 0, retestGenUrl = '', retestGenLast = null;
function todayText() { const d = new Date(); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; }
function renderRetestGen(html) { const w = document.getElementById('retestGenWrap'); if (w) w.innerHTML = html; }
function scheduleRetestGen(round, student, wrong) {
  clearTimeout(retestGenTimer);
  retestGenSeq++;
  if (!wrong.length) { renderRetestGen('<div class="field-hint">오답을 체크하면 여기에 재시험지 PDF와 <b>출력</b> 버튼이 나와요.</div>'); return; }
  if (!round.collect && !round.retestPath && mergeRetestOnlyInto(round)) { saveState(); renderRounds(); }
  if (!round.collect && !round.retestPath) {
    const can = window.KMMS && !window.KMMS.demo;
    renderRetestGen(`<div class="field-hint">이 회차는 재시험지가 아직 없어요. ${can ? `<button class="icon-btn" data-exam-upload="${round.id}" data-kind="retest">재시험지 올리기</button>` : ''}</div>`);
    return;
  }
  if (!(window.KMMS && window.KMMS.ready && window.RETEST)) return;
  const cacheKey = `${round.id}|${student.id}|${wrong.join(',')}|${round.retestPath}|${round.retestAnsPath || ''}`;
  if (retestGenLast && retestGenLast.key === cacheKey && retestGenLast.html) { renderRetestGen(retestGenLast.html); const hw = document.getElementById('retestGenWrap'); if (hw) hw._rtLast = retestGenLast; return; }
  renderRetestGen('<div class="field-hint">재시험지를 만드는 중…</div>');
  const seq = retestGenSeq;
  retestGenTimer = setTimeout(async () => {
    try {
      const paperBuf = round.collect ? null : await window.KMMS.fetchBuf(round.retestPath);
      const ansBuf = !round.collect && round.retestAnsPath ? await window.KMMS.fetchBuf(round.retestAnsPath) : null;
      const res = round.collect ? await buildCollectRetest(round, student, wrong) : await window.RETEST.build({ paperBuf: paperBuf.slice(0), ansBuf: ansBuf ? ansBuf.slice(0) : null, nums: wrong, title: `${round.grade || ''} ${roundLabel(round)}`.trim(), studentName: student.name, dateText: todayText(), workLines: retestWorkLines(student, round) });
      if (seq !== retestGenSeq) return;
      if (retestGenUrl) URL.revokeObjectURL(retestGenUrl);
      retestGenUrl = URL.createObjectURL(res.blob);
      const miss = (round.collect ? COLLECT_RETEST_NOTE : retestSourceLine(round, student) + retestGradeWarn(round, student) + await retestContentWarn(round, paperBuf)) + (res.missing && res.missing.length ? `<div class="field-hint" style="color:#c0392b;">재시험지에서 못 찾은 번호: ${res.missing.join(', ')}</div>` : '');
      const noAns = res.answersFound && res.answersFound.length ? '' : '<div class="field-hint">재시험지 맨 뒤에서 정답 쪽을 찾지 못해 정답 페이지는 빠졌어요.</div>';
      retestGenLast = { res, student, round, key: cacheKey };
      { const hw = document.getElementById('retestGenWrap'); if (hw) hw._rtLast = retestGenLast; }
      renderRetestGen(retestGenLast.html = `<div class="rt-print"><b>${escapeHtml(student.name)} 재시험지</b> <span class="field-hint">오답 ${wrong.length}문항 · 문제 ${res.problemPages}쪽${res.answerPages ? ' + 빠른정답 1장' : ''}</span><div class="rt-print-btns"><button type="button" class="btn primary" data-rt-print="all">출력</button>${res.answerPages ? '<button type="button" class="btn ghost" data-rt-print="ans">빠른정답만 출력</button>' : ''}<a class="btn ghost" href="${retestGenUrl}" target="_blank" rel="noopener">PDF 열기</a><a class="btn ghost" href="${retestGenUrl}" download="재시험_${escapeHtml(student.name)}_${roundLabel(round)}.pdf">PDF 저장</a></div><div class="field-hint" id="rtPrintStatus">A4 · 문제 1부를 먼저 출력하고, 이어서 빠른정답 1장을 출력해요. 왼쪽 위 스테이플은 프린터 기본 설정에서 켜 두세요.</div>${AUTOPRINT_HINT}${miss}${noAns}</div>`);
    } catch (e) {
      console.warn('retest gen failed', e);
      if (seq === retestGenSeq) renderRetestGen(`<div class="field-hint">재시험지를 만들지 못했어요: ${escapeHtml(e.message || String(e))}</div>`);
    }
  }, 700);
}


/* ===== 시험지 탭: 재시험지 등록 (본시험지와 같은 업로드 칸, 유형 분석 없음) ===== */
function renderRetestUpload() {
  const card = document.getElementById('retestUploadCard');
  if (!card) return;
  const gSel = document.getElementById('rtGradeSel'), rSel = document.getElementById('rtRoundSel'), body = document.getElementById('rtBody');
  const all = [...scopedRoundsAll()].sort((a, b) => b.date.localeCompare(a.date));
  const grades = [...new Set(all.map(r => r.grade).filter(Boolean))];
  const gPrev = gSel.value;
  gSel.innerHTML = '<option value="">전체 학년</option>' + grades.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
  gSel.value = grades.includes(gPrev) ? gPrev : '';
  const list = gSel.value ? all.filter(r => r.grade === gSel.value) : all;
  const rPrev = rSel.value;
  rSel.innerHTML = list.map(r => `<option value="${r.id}">${escapeHtml((r.grade || '-') + ' · ' + shortDate(r.date) + (r.title ? ' · ' + r.title : '') + (r.retestOnly ? ' (재시험지만)' : ''))}</option>`).join('') + '<option value="__new">＋ 본시험지 없이 새로 올리기</option>';
  if (rPrev === '__new' || !list.length) rSel.value = '__new'; else if (list.some(r => r.id === rPrev)) rSel.value = rPrev;
  const can = window.KMMS && !window.KMMS.demo;
  if (rSel.value === '__new') {
    const base = new Date(); base.setHours(0, 0, 0, 0); base.setDate(base.getDate() - ((base.getDay() + 6) % 7) + 4); // 이번 주 금요일
    let weeks = '';
    for (let k = -4; k <= 2; k++) { const d = new Date(base); d.setDate(base.getDate() + k * 7); const iso = toISODate(d); weeks += `<option value="${iso}"${k === 0 ? ' selected' : ''}>${dateToWeekLabel(iso)} · ${d.getMonth() + 1}/${d.getDate()}(금)</option>`; }
    body.innerHTML = `<div class="upload-box drop-part" id="rtNewBox">
      <div class="inline-form"><select id="rtNewGrade">${ALL_GRADES.map(g => `<option value="${g}">${g}</option>`).join('')}</select><select id="rtNewWeek">${weeks}</select></div>
      <div class="field-hint">본시험지를 아직 안 올렸어도 재시험지를 먼저 올릴 수 있어요. 나중에 같은 학년·주차의 본시험지를 등록하면 자동으로 합쳐져요. 정답은 재시험지 맨 뒤에 붙여서 올리세요.</div>
      ${can ? '<button type="button" class="btn ghost" id="rtNewPick">재시험지 업로드 (이미지 · PDF)</button>' : '<div class="field-hint">이 모드에서는 올릴 수 없어요.</div>'}
    </div>`;
    const go = f => {
      if (!f) return;
      if (!/^(application\/pdf|image\/)/.test(f.type)) { toast('PDF나 사진 파일만 올릴 수 있어요.'); return; }
      if (f.size > MAX_ANALYZE_FILE_BYTES) { toast('파일이 너무 커요. 50MB 이하로 올려주세요.'); return; }
      uploadRetestOnly(document.getElementById('rtNewGrade').value, document.getElementById('rtNewWeek').value, f);
    };
    const pick = document.getElementById('rtNewPick');
    if (pick) pick.addEventListener('click', () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/pdf,image/*'; i.onchange = () => go(i.files[0]); i.click(); });
    const box = document.getElementById('rtNewBox');
    box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drop-hot'); });
    box.addEventListener('dragleave', () => box.classList.remove('drop-hot'));
    box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('drop-hot'); if (can) go(e.dataTransfer.files[0]); });
    return;
  }
  const r = list.find(x => x.id === rSel.value);
  if (!r) { body.innerHTML = ''; return; }
  body.innerHTML = `<div class="upload-box drop-part">
      <div><b>재시험지</b> <span class="ws-badge ${r.retestPath ? 'ws-ok' : 'ws-no'}">${r.retestPath ? '✓ 업로드완료' : '✗ 없음'}</span></div>
      ${r.retestPath ? `<div class="field-hint">${escapeHtml(r.retestName || '')}${uploadWho(r, 'retest') ? ' · ' + uploadWho(r, 'retest') : ''}</div><a href="#" data-aux-open="${r.id}" data-kind="retest">재시험지 보기</a>` : '<div class="field-hint">업로드된 재시험지 없음 (맨 뒤에 정답 쪽 포함). 버튼 클릭 또는 이 영역에 파일을 끌어다 놓기.</div>'}
      ${can ? `<button type="button" class="btn ghost" data-exam-upload="${r.id}" data-kind="retest">재시험지 ${r.retestPath ? '교체' : '업로드'} (이미지 · PDF)</button>` : '<div class="field-hint">이 모드에서는 올릴 수 없어요.</div>'}
    </div>`;
}
document.addEventListener('DOMContentLoaded', () => {
  ['rtGradeSel', 'rtRoundSel'].forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener('change', renderRetestUpload); });
});

// 시험지·재시험지 파일이 올라가거나 지워진 뒤: 채점 입력 · 재시험 · 시험지 탭을 모두 다시 그려서 어디서 올렸든 바로 반영되게 함
function refreshAfterFileChange() {
  try { renderRounds(); } catch (e) { console.warn(e); }
  try { renderScoreTab(); } catch (e) { console.warn(e); }
  try { renderRetestTab(); } catch (e) { console.warn(e); }
}

function renderRounds() {
  try { reconcileDuplicateRounds(); } catch (e) { console.warn(e); }
  try { reconcileRetestOnly(); } catch (e) { console.warn(e); }
  renderWeeklyStatus();
  try { renderEntranceStatus(); } catch (e) { console.warn(e); }
  try { renderRetestUpload(); } catch (e) { console.warn(e); }
  const wrap = document.getElementById('roundListWrap');
  populateRoundGradeFilter();
  const gradeFilter = document.getElementById('roundGradeFilter')?.value || '';
  const sorted = [...scopedRounds()].sort((a, b) => a.date.localeCompare(b.date));
  const filtered = gradeFilter ? sorted.filter(r => r.grade === gradeFilter) : sorted;
  if (!filtered.length) {
    wrap.innerHTML = '<div class="empty-state">해당하는 회차가 없어요.</div>';
  } else {
    // 학년별로 묶어서 보여줌(채점 입력 현황판처럼) — 학년·회차는 한 줄로, 난이도 열은 없앰
    const GORDER = ['초1','초2','초3','초4','초5','초6','중1','중2','중3','고1','고2','고3'];
    const byGrade = new Map();
    [...filtered].reverse().forEach(r => { const g = r.grade || '학년 없음'; if (!byGrade.has(g)) byGrade.set(g, []); byGrade.get(g).push(r); });
    const grades = [...byGrade.keys()].sort((x, y) => (GORDER.indexOf(x) < 0 ? 99 : GORDER.indexOf(x)) - (GORDER.indexOf(y) < 0 ? 99 : GORDER.indexOf(y)));
    const rowHtml = r => `
      <tr>
        <td class="nw"><b>${roundLabel(r)}</b>${roundStudentTag(r)}</td>
        <td>${r.title ? escapeHtml(r.title) : '<span class="field-hint">—</span>'}</td>
        <td class="nw">${shortDate(r.date)}</td>
        <td class="nw">${r.total}문항</td>
        <td>${(r.types || []).length ? `<details class="types-fold"><summary style="cursor:pointer;color:var(--muted);font-size:13px;white-space:nowrap">유형 ${r.types.length}개</summary>${renderTypesByUnit(r.types)}</details>` : '<span class="field-hint">—</span>'}</td>
        <td>${examCellHtml(r)}</td>
        <td>${retestCellHtml(r)}</td>
        <td class="row-actions nw">
          <button class="icon-btn" data-edit-round="${r.id}">수정</button>
          ${r.individual && !r.elem ? `<button class="icon-btn" data-share-round="${r.id}" title="한 학생 전용이던 시험지를 같은 학년 학생 모두가 고를 수 있는 공용 시험지로 바꿔요">공용으로</button>` : ''}
          <button class="icon-btn" data-del-round="${r.id}">삭제</button>
        </td>
      </tr>`;
    wrap.innerHTML = grades.map(g => `
      <div class="rounds-grade">
        <h3 class="rounds-grade-title">${escapeHtml(g)} <span class="field-hint">${byGrade.get(g).length}개</span></h3>
        <div class="table-wrap"><table class="data-table rounds-table"><thead><tr><th>회차</th><th>이름</th><th>날짜</th><th>문항수</th><th>유형</th><th>시험지</th><th>재시험지</th><th>관리</th></tr></thead><tbody>${byGrade.get(g).map(rowHtml).join('')}</tbody></table></div>
      </div>`).join('');
  }
  // 한 학생 전용(개별) 시험지를 공용으로 — 채점 기록은 그대로 두고, 이제 같은 학년의 다른 학생도 이 시험지를 골라 채점할 수 있음
  wrap.querySelectorAll('[data-share-round]').forEach(b => b.addEventListener('click', () => {
    const r = state.rounds.find(x => x.id === b.dataset.shareRound);
    if (!r) return;
    if (!confirm(`"${r.title || '이 시험지'}"를 공용 시험지로 바꿀까요?
같은 학년의 다른 학생도 이 시험지를 골라서 채점할 수 있어요. (이미 채점한 기록은 그대로 남아요)`)) return;
    delete r.individual; delete r.studentId; delete r.studentName; delete r.hintName;
    saveState(); renderRounds(); populateSelects();
    toast('공용 시험지로 바꿨어요.');
  }));
  wrap.querySelectorAll('[data-del-round]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.delRound;
    if (!confirm('이 회차와 관련된 채점 기록도 함께 삭제됩니다. 계속할까요?')) return;
    state.rounds = state.rounds.filter(r => r.id !== id);
    state.results = state.results.filter(r => r.roundId !== id);
    saveState(); renderRounds(); populateSelects();
    toast('회차를 삭제했어요.');
  }));
  wrap.querySelectorAll('[data-edit-round]').forEach(b => b.addEventListener('click', () => {
    const r = state.rounds.find(x => x.id === b.dataset.editRound);
    if (!r) return;
    editingRoundId = r.id;
    pendingExamFile = r.examFile || null;
    populateRoundDateSelect(document.getElementById('roundDate'), r.grade, r.date);
    document.getElementById('roundGrade').value = r.grade || '';
    document.getElementById('roundTotal').value = r.total;
    document.getElementById('roundTitle').value = r.title || '';
    document.getElementById('typeRows').innerHTML = '';
    r.types.forEach(t => addTypeRow(t.name, rangeToString(t.questions), t.unit || ''));
    updateCoverageHint();
    renderExamFileInfo();
    document.getElementById('manualFallback').open = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
}

// 시험지 제목에 "9월5주차", "[9-5주차]" 같은 주차가 적혀 있으면 날짜를 그 주 금요일로 자동 선택함 —
// 날짜 목록은 오늘 기준 "다가오는 금요일"이 기본이라, 지난 금요일 시험지를 올릴 때 날짜를 잘못 두는 일을 막기 위함.
// 새 회차를 만들 때만 적용하고(수정 중인 회차의 날짜는 건드리지 않음), 목록에서 찾지 못하면 아무것도 바꾸지 않음
function syncRoundDateFromTitle() {
  if (editingRoundId) return;
  if (appScope() === 'elem') return; // 데일리테스트는 금요일 주간 시험이 아니라 날짜별 회차
  const title = document.getElementById('roundTitle').value;
  const m = title.match(/(\d{1,2})\s*(?:월|-)\s*(\d)\s*주\s*차/);
  if (!m) return;
  const label = `${parseInt(m[1], 10)}-${m[2]}주차`;
  const dateSel = document.getElementById('roundDate');
  const opt = findFridayOptionForWeek(dateSel, label);
  if (!opt || dateSel.value === opt.value) return;
  setRoundDate(opt.value);
  toast(`제목의 ${label}에 맞춰 날짜를 ${opt.textContent}로 선택했어요.`);
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('addTypeRowBtn').addEventListener('click', () => addTypeRow());
  document.getElementById('roundTotal').addEventListener('input', updateCoverageHint);
  document.getElementById('roundGradeFilter').addEventListener('change', renderRounds);
  document.getElementById('roundTitle').addEventListener('change', syncRoundDateFromTitle);
  // 학년을 바꾸면 날짜 목록도 바뀜 (초등: 매일 / 그 외: 금요일만).
  // 같은 종류끼리(초등→초등, 금요일 목록→금요일 목록) 바꿀 땐 고른 날짜를 유지하고,
  // 종류가 바뀔 땐 새 목록의 기본값(초등은 오늘, 그 외는 가까운 금요일)으로 시작함
  document.getElementById('roundGrade').addEventListener('change', ev => {
    if (ev && ev.isTrusted) roundGradeLocked = true;   // 사람이 직접 고른 학년은 AI가 바꾸지 않음
    const dateSel = document.getElementById('roundDate');
    const grade = document.getElementById('roundGrade').value;
    const wasDaily = dateSel.dataset.mode === 'daily';
    const willBeDaily = appScope() === 'elem';
    // 선생님이 날짜를 직접 골랐으면(주차·달력) 학년을 바꿔도 그 날짜를 그대로 둠 — 오늘 날짜로 되돌리지 않음
    populateRoundDateSelect(dateSel, grade, (wasDaily === willBeDaily || dateSel.dataset.picked) ? dateSel.value : undefined);
    if (dateSel.dataset.picked) updateRoundDateUI();
    else syncRoundDateFromTitle();
    // 초등은 15문항, 그 외 학년은 30문항이 기본 (새 회차를 만들 때만, 수정 중인 회차의 문항수는 건드리지 않음)
    if (!editingRoundId && grade) {
      const totalInp = document.getElementById('roundTotal');
      const cur = parseInt(totalInp.value, 10);
      if (willBeDaily && cur === 30) { totalInp.value = 15; updateCoverageHint(); }
      else if (!willBeDaily && cur === 15) { totalInp.value = 30; updateCoverageHint(); }
    }
  });

  // 파일을 마우스로 끌어다 놓기 — 업로드 상자 위에 놓으면 "파일 선택"과 똑같이 처리됨(같은 입력칸에 넣고 change 이벤트 전달).
  // 상자를 놓치면 브라우저가 파일을 열어버려서 작업 중이던 화면이 사라지므로, 파일을 끄는 동안에는 페이지 전체에서 기본 동작을 막음
  const dropBox = document.querySelector('#panel-rounds .upload-box');
  const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  ['dragover', 'drop'].forEach(type => window.addEventListener(type, e => { if (hasFiles(e)) e.preventDefault(); }));
  if (dropBox) {
    ['dragenter', 'dragover'].forEach(type => dropBox.addEventListener(type, e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dropBox.classList.add('drag-over');
    }));
    dropBox.addEventListener('dragleave', e => {
      if (!dropBox.contains(e.relatedTarget)) dropBox.classList.remove('drag-over');
    });
    dropBox.addEventListener('drop', e => {
      dropBox.classList.remove('drag-over');
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (!files.length) return;
      const file = files.find(f => f.type === 'application/pdf' || (f.type || '').startsWith('image/'));
      if (!file) { toast('이미지(JPG·PNG)나 PDF 파일만 올릴 수 있어요.'); return; }
      if (files.length > 1) toast('시험지는 한 번에 한 개씩만 올릴 수 있어서 첫 파일만 넣었어요.');
      const input = document.getElementById('examFileInput');
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  document.getElementById('examFileInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const titleInput = document.getElementById('roundTitle');
    if (titleInput && !titleInput.value.trim()) { titleInput.value = file.name.replace(/\.[^.]+$/, ''); syncRoundDateFromTitle(); }
    if (file.size > MAX_ANALYZE_FILE_BYTES) {
      pendingExamFile = null;
      renderExamFileInfo();
      toast(`파일이 너무 커요 (${(file.size / 1024 / 1024).toFixed(1)}MB). 50MB 이하로 올려주세요. 사진이면 해상도를 낮춰 다시 찍거나, PDF면 용량을 줄여주세요.`);
      return;
    }
    prepareExamFileForAI(file).then(prepared => {
      prepared.fresh = true;
      // 분석 요청으로 올린 시험지는 고르는 즉시 서버 보관함에 PDF로 저장 (회차를 저장하지 않아도 남음)
      if (window.KMMS) prepared.stagedPromise = window.KMMS.stageExam(prepared);
      pendingExamFile = prepared;
      renderExamFileInfo();
      if (prepared.resized) toast(`${/pdf/i.test(file.type || file.name) ? 'PDF' : '사진'}가 커서 ${(prepared.originalSize / 1024 / 1024).toFixed(1)}MB → ${(prepared.size / 1024 / 1024).toFixed(1)}MB로 줄여서 올려요.`);
    }).catch(err => {
      console.error(err);
      pendingExamFile = null;
      renderExamFileInfo();
      toast('파일을 읽지 못했어요. 다른 파일로 다시 시도해주세요.');
    });
  });

  document.getElementById('mappingFileInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!Array.isArray(data.types) || !data.types.length) throw new Error('형식 오류');
        // 학년·제목·날짜가 들어 있으면 같이 채움 (Claude 채팅에서 만든 분석 파일)
        const gSel = document.getElementById('roundGrade');
        if (data.grade && [...gSel.options].some(x => x.value === data.grade)) gSel.value = data.grade;
        if (data.title) document.getElementById('roundTitle').value = data.title;
        if (data.date) { try { setRoundDate(data.date); } catch (e) { if (!document.getElementById('roundDate').value) document.getElementById('roundDate').value = data.date; } }
        if (data.total) document.getElementById('roundTotal').value = data.total;
        document.getElementById('typeRows').innerHTML = '';
        data.types.forEach(t => addTypeRow(t.name || '', rangeToString(t.questions || []), t.unit || ''));
        pendingDifficulty = (data.difficulty && typeof data.difficulty === 'object') ? data.difficulty : null;
        pendingCompetency = (data.competency && typeof data.competency === 'object') ? data.competency : null;
        pendingTerms = (data.terms && typeof data.terms === 'object') ? data.terms : null;
        pendingAnswers = (data.answers && typeof data.answers === 'object') ? data.answers : null;
        updateCoverageHint();
        document.getElementById('manualFallback').open = true;
        toast('AI 분석 결과를 불러왔어요. 확인 후 회차를 저장하세요.');
      } catch (err) {
        alert('올바른 유형 매핑 파일이 아니에요.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('roundForm').addEventListener('submit', e => {
    e.preventDefault();
    const ex = (pendingElemExtras && pendingElemExtras.file === pendingExamFile) ? pendingElemExtras : null;   // 캐치유테스트 초등 학생 칸에서 올린 시험지
    const date = ex ? ex.date : document.getElementById('roundDate').value;
    const grade = ex ? ex.grade : document.getElementById('roundGrade').value;
    const total = parseInt(document.getElementById('roundTotal').value, 10) || 30;
    let title = ex ? ex.title : document.getElementById('roundTitle').value.trim();
    if (!date) { toast('날짜를 선택해주세요.'); return; }
    if (!grade) { toast('학년을 선택해주세요.'); return; }
    const ENTRANCE_TITLE = /입학\s*(테스트|TEST)/i;
    if (appScope() === 'entrance' && !ENTRANCE_TITLE.test(title)) title = title ? '입학테스트 ' + title : grade + ' 입학테스트';
    else if (appScope() === 'regular' && ENTRANCE_TITLE.test(title)) toast('제목에 "입학테스트"가 들어 있어서 입학테스트 탭의 시험지로 분류돼요. 캐치유테스트에서는 보이지 않아요.');
    const types = readTypeRows();
    if (!types.length) { toast('유형을 최소 1개 이상 입력해주세요.'); return; }
    const covered = new Set();
    types.forEach(t => t.questions.forEach(q => covered.add(q)));
    if (covered.size !== total) toast(`참고: ${covered.size}/${total} 문항만 유형에 배정되었어요.`);

    // 문항별 역량은 AI/JSON이 정한 값을 그대로 저장 (수정할 때 새로 분석하지 않으면 기존 값 유지)
    const mergedCompetency = pendingCompetency || null;

    // 초등 시험지는 문항별 난이도를 따로 매기지 않고 전부 "중하"(2)로 고정함
    const finalDifficulty = isElementaryGrade(grade) ? elementaryFixedDifficulty(total) : pendingDifficulty;

    let savedRound;
    const replaceRound = ex && ex.replaceRoundId ? state.rounds.find(x => x.id === ex.replaceRoundId) : null;
    if (replaceRound) {
      // 초등 학생 칸에서 다른 시험지로 교체: 새로 분석한 유형으로 바꿈 (날짜·주차·회차·학생·채점 기록은 그대로)
      const r = replaceRound;
      r.total = total; r.types = types;
      if (finalDifficulty) r.difficulty = finalDifficulty;
      if (mergedCompetency) r.competency = mergedCompetency; else delete r.competency;
      if (pendingTerms) r.terms = pendingTerms;
      if (pendingAnswers) r.answers = pendingAnswers; else delete r.answers;
      delete r.mainInfo; delete r.examRange; delete r.mainInfoTried; delete r.diffRepairTried;
      savedRound = r;
    } else if (editingRoundId) {
      const r = state.rounds.find(x => x.id === editingRoundId);
      r.date = date; r.grade = grade; r.total = total; r.types = types; r.examFile = storableExamFile(pendingExamFile); r.title = title || undefined;
      if (finalDifficulty) r.difficulty = finalDifficulty;
      if (mergedCompetency) r.competency = mergedCompetency;
      if (pendingTerms) r.terms = pendingTerms;
      if (pendingAnswers) r.answers = pendingAnswers;
      savedRound = r;
    } else {
      savedRound = { id: uid(), date, grade, total, types, title: title || undefined, examFile: storableExamFile(pendingExamFile), difficulty: finalDifficulty || undefined, competency: mergedCompetency || undefined, terms: pendingTerms || undefined, answers: pendingAnswers || undefined };
      if (ex && ex.dailyClass) Object.assign(savedRound, { daily: true, dailyClass: ex.dailyClass, session: ex.session });   // 데일리테스트 반 시험지
      else if (ex) Object.assign(savedRound, { individual: true, studentId: ex.studentId, week: ex.week, session: ex.session, elem: true });
      tagRoundForScope(savedRound);
      state.rounds.push(savedRound);
      const rtInfoless = !ex && state.rounds.some(x => x.retestOnly && x.grade === savedRound.grade && x.retestPath && !(x.retestInfo && x.retestInfo.types && Object.keys(x.retestInfo.types).length >= 5));
      if (rtInfoless && mergeRetestOnlyInto(savedRound)) toast('먼저 올려 둔 재시험지를 이 회차에 합쳤어요.');
    }
    saveState();
    // 새로 고른 시험지 파일은 서버의 비공개 저장소에도 올림 (로그인한 선생님만 볼 수 있음)
    // 파일을 고른 순간 이미 보관함에 올려 두었으면(stagedPromise) 그 파일을 회차에 연결하고, 못 올렸으면 지금 올림
    const examToUpload = pendingExamFile && pendingExamFile.fresh ? pendingExamFile : null;
    if (examToUpload && window.KMMS) {
      Promise.resolve(examToUpload.stagedPromise).then(rec => rec ? window.KMMS.attachStaged(savedRound, rec) : window.KMMS.uploadExam(savedRound, examToUpload));
    }
    const editingRoundIdWas = editingRoundId;
    const mainFileForInfo = pendingExamFile;
    pendingDifficulty = null;
    pendingCompetency = null;
    pendingTerms = null;
    pendingAnswers = null;
    pendingElemExtras = null;
    resetRoundForm();
    renderRounds(); populateSelects();
    toast('회차를 저장했어요.');
    if (!editingRoundIdWas) (async () => {
      try {
        const info = mainFileForInfo ? await describeFile(mainFileForInfo) : null;
        if (info && info.range) { savedRound.examRange = String(info.range); saveState(); }
        if (info && info.types && Object.keys(info.types).length >= 5) { savedRound.mainInfo = info; saveState(); }
        if (!savedRound.individual && !savedRound.dailyClass) await matchPlaceholdersFor(savedRound);
      } catch (e) { console.warn('match failed', e); }
    })();
  });
});

/* ================= 채점 입력 ================= */

function populateSelects() {
  try { applyGradeOptionLimit(); } catch (e) {}
  populateReportStudentSel();
  populateScoreGradeSel();
  populateResetPanelDateSel();
}

// 학생별 채점 현황 위의 "OO부터 OO까지" 드롭다운 — 회차가 계속 쌓여도 보고 싶은 기간만 골라서 볼 수 있게 함.
// 선택값은 다시 그려도 유지되고, 기본값은 전체 기간(가장 이른 회차 ~ 가장 늦은 회차)임
function populateResetPanelDateSel() {
  const fromSel = document.getElementById('resetPanelFromSel');
  const toSel = document.getElementById('resetPanelToSel');
  if (!fromSel || !toSel) return;
  const wr = weekRangeOptions(), dates = wr.dates;
  const prevFrom = fromSel.value, prevTo = toSel.value;
  const opts = wr.html;
  fromSel.innerHTML = opts || '<option value="">회차가 없어요</option>';
  toSel.innerHTML = opts || '<option value="">회차가 없어요</option>';
  // 처음 설정: 시작은 10-1주차(그 이후 첫 주차), 끝은 가장 늦은 주차. 고른 값이 있으면 그대로 유지
  const startDate = defaultFromWeekDate(wr);
  fromSel.value = dates.includes(prevFrom) ? prevFrom : (startDate || dates[0] || '');
  toSel.value = dates.includes(prevTo) ? prevTo : (dates[dates.length - 1] || '');
}

// 상단에서 고른 담당 선생님 학생만 남김 (선택 안 하면 전체 보기)
function populateReportStudentSel() {
  const sel = document.getElementById('reportStudentSel');
  const prev = sel.value;
  // 채점 입력 탭에서 "완료" 표시해둔 학생을 목록 맨 위로 올리고 "(완)"을 붙여서, 다 끝난 학생 보고서를
  // 바로 찾을 수 있게 함 (정렬은 안정 정렬이라 완료 여부 말고는 원래 순서 그대로 유지됨)
  // 선택한 담당 선생님의 학생이 맨 위, 다른 반 학생은 아래에 함께 보임. 각 묶음 안에서는 "완료" 학생이 위로 감
  const sp = splitMineAndOthers(state.students);
  const doneFirst = (a, b) => (state.studentDone[b.id] ? 1 : 0) - (state.studentDone[a.id] ? 1 : 0);
  const mine = sp.mine.slice().sort(doneFirst), others = sp.others.slice().sort(doneFirst);
  const eligible = mine.concat(others);
  const realOptionsHtml = eligible.length
    ? groupedOptions(mine, others, sp.t, s => `<option value="${s.id}">${escapeHtml(s.name)}${s.grade ? ' · ' + escapeHtml(s.grade) : ''}${state.studentDone[s.id] ? ' (완)' : ''}</option>`)
    : `<option value="">${getCurrentTeacher() ? escapeHtml(getCurrentTeacher()) + ' 선생님 학생이 없어요' : '학생을 먼저 등록하세요'}</option>`;
  // 실제 학생이 없어도 예시보고서는 항상 고를 수 있도록 고정 옵션을 하나 더 붙여둠
  sel.innerHTML = realOptionsHtml + (appScope() === 'entrance' ? '' : `<option value="${EXAMPLE_STUDENT_ID}">${escapeHtml(EXAMPLE_STUDENT.name)} (예시보고서 샘플)</option>`);
  if (eligible.some(s => s.id === prev) || prev === EXAMPLE_STUDENT_ID) sel.value = prev;
}

// 학년 안에서 주차별로 회차를 묶음 (주차는 직접 고른 값 > 시험지 이름에 적힌 값 > 날짜 순으로 정해짐)
// "학생별 채점 현황"의 시작 주차 드롭다운 첫 설정은 10-1주차 (예전 주차도 드롭다운에는 그대로 있고, 처음 보이는 위치만 10-1주차부터)
const SCORE_WEEK_START = { year: 2026, month: 10, week: 1 };
function weekAtOrAfterStart(year, label) {
  const m = String(label || '').match(/^(\d{1,2})-(\d)주차$/);
  if (!m) return false;
  const v = (y, mo, w) => y * 10000 + mo * 100 + w;
  return v(+year || SCORE_WEEK_START.year, +m[1], +m[2]) >= v(SCORE_WEEK_START.year, SCORE_WEEK_START.month, SCORE_WEEK_START.week);
}
// 기간 드롭다운("OO부터 OO까지")의 시작 기본값: 10-1주차(없으면 그 이후 첫 주차). 끝 기본값은 가장 최근 주차.
function defaultFromWeekDate(wr) {
  return [...wr.map.entries()].filter(([k]) => { const i = k.indexOf('|'); return weekAtOrAfterStart(k.slice(0, i), k.slice(i + 1)); }).map(([, d]) => d).sort()[0] || '';
}
function scoreRoundGroups(grade) {
  const rounds = scopedRounds().filter(r => r.grade === grade);
  const by = new Map();
  rounds.forEach(r => {
    const k = roundWeekKey(r);
    if (!by.has(k)) by.set(k, { key: k, label: roundWeekLabel(r), rounds: [], dates: [] });
    const g = by.get(k); g.rounds.push(r); if (!g.dates.includes(r.date)) g.dates.push(r.date);
  });
  const groups = [...by.values()];
  groups.forEach(g => { g.dates.sort(); g.date = g.dates[g.dates.length - 1]; g.first = g.dates[0]; });
  return groups.sort((x, y) => x.first.localeCompare(y.first));   // 예전 주차도 목록에 그대로 둠 (지우거나 숨기지 않음)
}

// 담당 학생이 아직 없는 학년이라도 초등 학년은 항상 다 열어두는 선생님 — 신입생 입학테스트를
// 학년 상관없이 바로바로 채점해야 해서, 학생이 배정되기 전에도 학년 선택지가 미리 떠 있어야 함
const ELEMENTARY_GRADES = ['초3', '초4', '초5', '초6'];
const ELEMENTARY_ALL_ACCESS_TEACHERS = ['문태민', '오민경'];
// 초3~고3 전체 — 전체 권한 선생님(차성빈)은 아직 등록된 시험지가 하나도 없는 학년도 다 보이게 함
const ALL_GRADES = ['초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];

function populateScoreGradeSel() {
  const sel = document.getElementById('scoreGradeSel');
  const prev = sel.value;
  const order = ['초1','초2','초3','초4','초5','초6','중1','중2','중3','고1','고2','고3'];
  const roundGrades = Array.from(new Set(scopedRounds().map(r => r.grade).filter(Boolean)));
  // 담당 선생님이 선택돼 있으면, 그 선생님 학생이 있는 학년을 맨 위(내 반)에 두고 나머지 학년은 그 아래(다른 반)에 함께 보여줌
  // (시험 응시 학년이 따로 설정된 학생은 examGrade 기준으로 매칭 — 위 채점 대상 매칭 로직과 동일)
  const myStudents = filterByCurrentTeacher(state.students);
  let grades = roundGrades;
  if (appScope() === 'regular') {
    // 캐치유테스트: 초등반도 중고등과 똑같이 관리 — 초등 학년은 학생이나 시험지가 있는 학년만 보여줌 (빈 초3 등이 맨 위에 먼저 잡히지 않게)
    const elemNow = ELEMENTARY_GRADES.filter(g => grades.includes(g) || state.students.some(s => inStudentScope(s) && (s.examGrade || s.grade) === g));
    grades = Array.from(new Set([...grades, ...ALL_GRADES])).filter(g => !isElementaryGrade(g) || elemNow.includes(g));
  } else if (hasAllAccess()) {
    // 전체 권한 선생님은 학년 전부(초3~고3)를 항상 열어둠 — 시험지가 아직 없는 학년도 미리 보여야 함
    grades = Array.from(new Set([...grades, ...ALL_GRADES]));
  } else if (ELEMENTARY_ALL_ACCESS_TEACHERS.includes(getCurrentTeacher())) {
    // 그 학년에 아직 등록된 시험지(회차)가 없어도 학년 자체는 미리 열어둠 — 학생이 들어오면 바로 쓸 수 있게
    grades = Array.from(new Set([...grades, ...ELEMENTARY_GRADES]));
  }
  grades.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const mineGrades = getCurrentTeacher() && !hasAllAccess() ? grades.filter(g => myStudents.some(s => (s.examGrade || s.grade) === g)) : [];
  const otherGrades = grades.filter(g => !mineGrades.includes(g));
  const gradeOpt = g => `<option value="${g}">${g}</option>`;
  sel.innerHTML = grades.length
    ? (mineGrades.length && otherGrades.length
      ? `<optgroup label="내 반 · ${escapeHtml(getCurrentTeacher())}">${mineGrades.map(gradeOpt).join('')}</optgroup><optgroup label="다른 반">${otherGrades.map(gradeOpt).join('')}</optgroup>`
      : grades.map(gradeOpt).join(''))
    : '<option value="">회차를 먼저 등록하세요</option>';
  if (grades.includes(prev)) sel.value = prev;
  // 처음 열 때는(고른 적 없음) 내 반 학년이 없으면 중고등 학년부터 — 초등반이 생겨도 기본값이 초등으로 잡히지 않게
  else if (!mineGrades.length && appScope() === 'regular') { const first = grades.find(g => !isElementaryGrade(g)); if (first) sel.value = first; }
  populateScoreRoundGroupSel();
}

// 주차를 쭉 펼쳐 놓은 목록(몇월 몇주차) + 달력(날짜)로 회차를 고름. 실제 값은 숨은 입력(scoreRoundGroupSel)에 주차 키로 저장됨.
// req: { key } 그 주차로 / { date } 그 날짜의 시험지로 — 그 날 시험이 없으면 알려주고 지금 선택을 유지함
let scoreWeekUserPicked = false;   // 선생님이 채점 입력에서 주차를 직접 골랐는지 (고르기 전엔 이번 주가 자동 지정)
function populateScoreRoundGroupSel(req) {
  const grade = document.getElementById('scoreGradeSel').value;
  const hidden = document.getElementById('scoreRoundGroupSel');
  const list = document.getElementById('scoreWeekList');
  const dateInp = document.getElementById('scoreDateInput');
  const hint = document.getElementById('scoreDateHint');
  const groups = grade ? scoreRoundGroups(grade) : [];
  const dayTxt = d => `${shortDate(d)}(${weekdayKo(d)})`;
  const entrance = appScope() === 'entrance';

  let use = '', note = '', prefDate = '';
  if (groups.length) {
    if (req && req.key && groups.some(g => g.key === req.key)) use = req.key;
    else if (req && req.date) {
      const hit = groups.find(g => g.rounds.some(r => r.date === req.date));
      if (hit) { use = hit.key; prefDate = req.date; }
      else {
        const lbl = dateToWeekLabel(req.date);
        const same = groups.find(g => g.label === lbl && g.key.slice(0, 4) === req.date.slice(0, 4));
        if (same) { use = same.key; note = `${dayTxt(req.date)}에는 시험이 없어서, 같은 주차(${same.label})의 시험지를 보여드려요.`; }
        else note = entrance ? `${dayTxt(req.date)}에는 등록된 시험지가 없어요.` : `${lbl}(${dayTxt(req.date)})에는 등록된 시험지가 없어요.`;
      }
    }
    if (!use) use = hidden.value && groups.some(g => g.key === hidden.value) ? hidden.value : groups[groups.length - 1].key;
    // 선생님이 주차를 직접 고르기 전에는 "이번 주" 주차가 우선 지정됨 (이번 주 시험지가 등록돼 있을 때)
    if (req && (req.key || req.date)) scoreWeekUserPicked = true;
    if (!scoreWeekUserPicked && !entrance) {
      const thisWeek = groups.find(g => g.label === currentWeekLabel() && g.key.slice(0, 4) === currentWeekYear());
      if (thisWeek) use = thisWeek.key;
    }
  }
  hidden.value = use;

  // 주차 목록은 드롭다운으로 접어 두지 않고 전부 펼쳐 보여줌 (최근 주차가 맨 앞)
  const labelCount = {};
  groups.forEach(g => { labelCount[g.label] = (labelCount[g.label] || 0) + 1; });
  list.innerHTML = groups.length
    ? [...groups].reverse().map(g => `<button type="button" class="week-chip${g.key === use ? ' on' : ''}" data-key="${escapeHtml(g.key)}" title="${g.dates.map(shortDate).join(', ')}">${escapeHtml(g.label)}${labelCount[g.label] > 1 ? `<small>${g.key.slice(0, 4)}</small>` : ''}<small>${shortDate(g.first)}</small></button>`).join('')
    : '<span class="field-hint">회차가 없어요</span>';

  const g = groups.find(x => x.key === use);
  dateInp.value = prefDate || (g ? g.date : (req && req.date) || '');
  const weekDates = g ? g.dates.map(dayTxt) : [];
  hint.textContent = note || (entrance ? '' : weekDates.length ? `이 주차 시험일: ${weekDates.join(' · ')}` : (groups.length ? '' : '이 학년은 아직 등록된 시험지가 없어요.'));
  populateScoreExamSel(prefDate);
}

// 입학테스트 화면: 학생을 먼저 고르고, 그 학생에게 맞는 시험지만 오른쪽에 보여줌
function roundOwnerId(r) {
  if (r.studentId) return r.studentId;
  const nm = r.studentName || r.hintName;
  if (!nm) return '';
  const same = state.students.filter(s => s.name === nm);
  return same.length === 1 ? same[0].id : '';
}
function entranceRoundsFor(student) {
  const lvl = ((student && (student.examGrade || student.grade)) || '').charAt(0);
  return scopedRounds().filter(r => {
    const owner = roundOwnerId(r);
    if (owner && student && owner !== student.id) return false;          // 다른 학생의 개별 시험지는 안 보임
    if (lvl === '고' && !owner && /^(초|중)/.test(r.grade || '')) return false;   // 고등학생에게는 초등·중등 시험지를 자동으로 뺌
    return true;
  }).sort((x, y) => ((roundOwnerId(y) === (student && student.id)) - (roundOwnerId(x) === (student && student.id))) || (y.date || '').localeCompare(x.date || '') || (x.grade || '').localeCompare(y.grade || ''));
}
// 학생을 먼저 고르고 그 학생의 시험지를 오른쪽에서 고르는 화면: 입학테스트, 캐치유테스트 초등
function isStudentFirstScope() { const s = appScope(); return s === 'entrance' || s === 'elem'; }
function studentFirstRounds(stu) { return appScope() === 'elem' ? elemRoundsFor(stu) : entranceRoundsFor(stu); }
function populateEntranceStudentSelect() {
  const sel = document.getElementById('scoreStudentSel');
  const prev = sel.value;
  let list = state.students.filter(inStudentScope);
  const sp = splitMineAndOthers(list);
  list = sp.mine.concat(sp.others);
  sel.innerHTML = list.length
    ? groupedOptions(sp.mine, sp.others, sp.t, s => `<option value="${s.id}">${escapeHtml(s.name)}${s.grade ? ' · ' + escapeHtml(s.grade) : ''}</option>`)
    : `<option value="">${appScope() === 'elem' ? '초등·중등 학생이 없어요' : '입학테스트 반 학생이 없어요'}</option>`;
  if (list.some(s => s.id === prev)) sel.value = prev;
}
// 입학테스트 화면에서 시험지 파일을 놓거나 고르면 시험지 탭의 등록 칸에 넣고 바로 AI 분석(분석 뒤 회차로 자동 저장)
function entranceUploadFile(file) {
  if (!file) return;
  if (!(file.type === 'application/pdf' || (file.type || '').startsWith('image/'))) { toast('이미지(JPG·PNG)나 PDF 파일만 올릴 수 있어요.'); return; }
  switchTab('rounds');
  const input = document.getElementById('examFileInput');
  const dt = new DataTransfer(); dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  toast('시험지를 올리고 분석을 시작해요. 끝나면 입학테스트 현황에 나타나요.');
  let tries = 0;
  const wait = setInterval(() => {
    tries++;
    if (pendingExamFile && pendingExamFile.fresh && pendingExamFile.dataUrl) { clearInterval(wait); analyzeExamWithAI(); }
    else if (tries > 50) { clearInterval(wait); toast('시험지를 읽지 못했어요. 시험지 탭에서 다시 올려주세요.'); }
  }, 300);
}
document.addEventListener('DOMContentLoaded', () => {
  const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  const inEntZone = e => appScope() === 'entrance'
    && ['panel-score', 'panel-entstatus'].some(id => { const el = document.getElementById(id); return el && el.classList.contains('active'); })
    && !(e.target.closest && e.target.closest('input[type=file]'));
  document.addEventListener('drop', e => {
    if (!hasFiles(e) || !inEntZone(e)) return;
    e.preventDefault();
    const files = e.dataTransfer.files;
    if (files.length > 1) toast('한 번에 한 파일씩 올려 주세요. 첫 번째 파일만 올려요.');
    entranceUploadFile(files[0]);
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('#entPickBtn');
    if (!b) return;
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/pdf,image/*';
    input.onchange = () => entranceUploadFile(input.files[0]);
    input.click();
  });
});

// 같은 주차에 시험지가 여러 개인 경우(진도가 다른 반, 날짜가 다른 시험 등) 어떤 시험지인지 고름
function populateScoreExamSel(prefDate) {
  const grade = document.getElementById('scoreGradeSel').value;
  const key = document.getElementById('scoreRoundGroupSel').value;
  const sel = document.getElementById('scoreRoundSel');
  const prev = sel.value;
  // 입학테스트 화면은 학년·날짜와 상관없이 등록된 입학테스트 시험지를 전부 고를 수 있음 (최신순)
  const entranceAll = isStudentFirstScope();
  if (entranceAll) populateEntranceStudentSelect();
  const rounds = entranceAll
    ? studentFirstRounds(state.students.find(s => s.id === document.getElementById('scoreStudentSel').value))
    : scopedRounds().filter(r => r.grade === grade && roundWeekKey(r) === key).sort((x, y) => x.date.localeCompare(y.date));
  const multiDate = new Set(rounds.map(r => r.date)).size > 1;
  sel.innerHTML = rounds.length
    ? rounds.map(r => `<option value="${r.id}">${entranceAll ? escapeHtml(appScope() === 'elem' ? shortDate(r.date) + ' · ' : (r.grade || '') + ' · ') : (multiDate ? shortDate(r.date) + ' · ' : '')}${r.title ? escapeHtml(r.title) : escapeHtml(r.types[0] ? r.types[0].name : '시험지') + (r.types.length > 1 ? ' 외' : '')}${roundStudentTag(r)}</option>`).join('')
    : `<option value="">${appScope() === 'elem' ? '이 학생의 시험지가 없어요 (위 표에서 올려 주세요)' : '시험지를 먼저 등록하세요'}</option>`;
  if (entranceAll && !rounds.some(r => r.id === prev)) {
    const stu = state.students.find(s => s.id === document.getElementById('scoreStudentSel').value);
    const m = rounds.find(r => stu && roundOwnerId(r) === stu.id) || rounds.find(r => stu && r.grade === (stu.examGrade || stu.grade)) || rounds[0];
    if (m) sel.value = m.id;
  }
  if (rounds.some(r => r.id === prev)) sel.value = prev;
  if (prefDate) { const m = rounds.find(r => r.date === prefDate); if (m) sel.value = m.id; }
  populateScoreWeekFix();
  populateScoreStudentSelect();
}

// 선택한 시험지의 주차를 선생님이 직접 바꿀 수 있게 함 (시험지에 주차가 안 적혀 있고 날짜와 다를 때 등)
function populateScoreWeekFix() {
  const wrap = document.getElementById('scoreWeekFixWrap');
  const sel = document.getElementById('scoreRoundWeekSel');
  if (!wrap || !sel) return;
  const round = currentScoreRound();
  if (!round || appScope() === 'entrance') { wrap.style.display = 'none'; return; }
  wrap.style.display = '';
  const auto = weekFromTitle(round.title) || dateToWeekLabel(round.date);
  const labels = [];
  for (let k = -8; k <= 8; k++) {
    const d = new Date(round.date + 'T00:00:00'); d.setDate(d.getDate() + k * 7);
    const l = dateToWeekLabel(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    if (!labels.includes(l)) labels.push(l);
  }
  if (round.week && !labels.includes(round.week)) labels.push(round.week);
  sel.innerHTML = `<option value="">자동 · ${auto} (${weekFromTitle(round.title) ? '시험지 이름' : '날짜'} 기준)</option>` + labels.map(l => `<option value="${l}">${l}</option>`).join('');
  sel.value = round.week || '';
  sel.title = '지금 주차: ' + roundWeekLabel(round) + ' (' + roundWeekSource(round) + ')';
}

const ENTRANCE_CLASS = '입학테스트';
function isEntranceRound(r) {
  if (/입학\s*(테스트|TEST)/i.test(r.title || '')) return true;
  // 제목에 "입학테스트"가 없어도, 입학테스트 반 학생에게 배정된 개별 시험지면 입학테스트 시험지로 봄
  const sts = state.students || [];
  let st = r.studentId ? sts.find(s => s.id === r.studentId) : null;
  const nm = r.studentName || r.hintName; if (!st && nm) { const same = sts.filter(s => s.name === nm); if (same.length === 1) st = same[0]; }
  return !!st && st.class === ENTRANCE_CLASS;
}
function isEntranceStudent(s) { return !!s && s.class === ENTRANCE_CLASS; }

// 회차에 등록된 학년과 같은 학년의 학생만 채점 대상으로 보여줌 (학년별로 시험지가 다르므로 잘못 매칭되지 않게)
// 개별시험지(studentId 지정된 회차)는 그 학생 한 명만 보여줌
function populateScoreStudentSelect() {
  if (isStudentFirstScope()) { populateEntranceStudentSelect(); return; }
  const round = state.rounds.find(r => r.id === document.getElementById('scoreRoundSel').value);
  const sel = document.getElementById('scoreStudentSel');
  const prev = sel.value;
  // 개별시험지도 한번 배정됐다고 그 학생 하나로 고정해버리지 않고 같은 학년 학생을 전부 보여줌 —
  // 실수로 잘못 배정했을 때 여기서 바로 다른 학생으로 바꿀 수 있게 함(배정된 학생이 기본 선택값)
  // 시험 응시 학년(examGrade)이 따로 설정된 학생은(예: 중3인데 고1 시험지를 보는 경우) 그 학년 기준으로 매칭
  // 새 학년으로 올라간 학생도, 올라가기 전 날짜의 예전 학년 시험지에는 그대로 보임 (늦게 채점하거나 기존 채점을 고칠 수 있게)
  const wasThisGrade = s => typeof isPastGradeOf === 'function' && isPastGradeOf(s, round.grade) && (!s.gradeChangedAt || !round.date || round.date <= s.gradeChangedAt);
  let eligible = round && round.grade ? state.students.filter(s => (s.examGrade || s.grade) === round.grade || wasThisGrade(s)) : state.students;
  const entrance = !!round && isEntranceRound(round);
  // 입학테스트는 학년이 달라도 입학테스트 반 학생을 전부 보여줌 (학년 등록이 시험지와 달라도 바로 고를 수 있게)
  if (entrance) eligible = state.students;
  // 입학테스트 시험지는 "입학테스트" 반 학생에게만 보임
  if (entrance) eligible = eligible.filter(s => s.class === ENTRANCE_CLASS);
  // 데일리테스트 날짜별 회차: M으로 시작하는 반(월수반)은 월·수 시험지에만, T로 시작하는 반(화목반)은 화·목 시험지에만 열림.
  // 반이 M/T로 시작하지 않는 학생과 개별시험지·입학테스트, 그리고 월수/화목이 아닌 날(금 등)의 시험지는 제한하지 않음
  if (round && isDailyRound(round) && !round.individual && !entrance) {
    const wd = new Date(round.date + 'T00:00:00').getDay();
    if (wd === 1 || wd === 3) eligible = eligible.filter(s => !/^T/i.test(s.class || ''));
    else if (wd === 2 || wd === 4) eligible = eligible.filter(s => !/^M/i.test(s.class || ''));
  }
  // 선택한 담당 선생님의 학생이 맨 위, 다른 선생님 반 학생은 그 아래 "다른 반"에 함께 보임 (숨기지 않음)
  const sp = splitMineAndOthers(eligible);
  eligible = sp.mine.concat(sp.others);
  sel.innerHTML = eligible.length
    ? groupedOptions(sp.mine, sp.others, sp.t, s => `<option value="${s.id}">${escapeHtml(s.name)}${s.class ? ' · ' + escapeHtml(s.class) : ''}</option>`)
    : `<option value="">${round && round.grade ? (entrance ? ENTRANCE_CLASS + ' 반 ' : '') + escapeHtml(round.grade) + ' 학생이 없어요' : '학생을 먼저 등록하세요'}</option>`;
  // 시험지에 학생 힌트(이름 한 글자)가 있으면, 후보 중 그 글자가 이름에 들어간 학생이 딱 한 명일 때 그 학생을 기본으로 골라줌
  // (공용 파일에는 이름 전체를 올리지 않으므로 힌트만 담김. 틀리면 선생님이 바로 다른 학생을 고르면 됨)
  const hint = round ? (round.hintName || (round.individual && !round.studentId ? round.studentName : '')) : '';
  const hinted = hint ? eligible.filter(s => (s.name || '').includes(hint)) : [];
  if (round && round.individual && round.studentId && eligible.some(s => s.id === round.studentId)) sel.value = round.studentId;
  else if (hinted.length === 1) sel.value = hinted[0].id;
  else if (eligible.some(s => s.id === prev)) sel.value = prev;
}

function currentScoreRound() { return state.rounds.find(r => r.id === document.getElementById('scoreRoundSel').value); }
function currentScoreStudent() { return state.students.find(s => s.id === document.getElementById('scoreStudentSel').value); }

function typeForQuestion(round, q) {
  for (let i = 0; i < round.types.length; i++) if (round.types[i].questions.includes(q)) return { ...round.types[i], idx: i };
  return null;
}

// 반 정렬 순서 — STANDARD_CLASSES에 정의된 순서를 그대로 씀(대략 학년 진행 순서를 따름).
// 목록에 없는 반(개별시험지 등)은 맨 뒤로 보냄
function classSortKey(cls) {
  const idx = STANDARD_CLASSES.indexOf(cls);
  return idx === -1 ? STANDARD_CLASSES.length : idx;
}

// 학생별로 지금까지 채점된 시험지 현황을 보여주고, 회차별로(또는 학생 전체) 지울 수 있는 패널.
// 위에서 채점을 저장하면 그 학생이 자동으로 여기 나타남(따로 고를 필요 없음) — 반 순서대로 묶어서 보여줌.
// "완료" 버튼을 누른 학생은 진행중 목록에서 빠져서 맨 아래 완료 섹션으로 따로 모여, 아직 관리가
// 안 끝난 학생과 한눈에 구분됨(state.studentDone에 학생 id별로 표시 여부를 저장 — 회차와 무관한 수동 플래그).
const scoredThisSession = new Set();
function renderStudentResetPanel() {
  const wrap = document.getElementById('studentResetWrap');
  if (!wrap) return;
  if (!state.studentDone) state.studentDone = {};

  // 채점을 한 번도 안 한 학생도 반에 있으면 "0개 회차 채점됨"으로 그대로 보여줘서, 진행중 목록만 봐도
  // 그 반 학생이 전부 다 있는지(아직 손도 안 댄 학생이 누군지) 알 수 있게 함
  // 전체 권한 선생님(차성빈)은 여기서만 예외 — 다른 선생님 담당으로 이미 정해진 학생은 안 보이게 하고,
  // 담당이 아직 없는 학생과 본인 담당 학생만 보여줌 (다른 선생님 현황까지 여기 다 뒤섞이지 않게)
  const studentsForPanel = hasAllAccess() && !isAssistantAccount()
    ? state.students.filter(inStudentScope).filter(s => !s.teacher || s.teacher === getCurrentTeacher())
    : filterByCurrentTeacher(state.students);
  // 다른 선생님 반 학생도 채점 드롭다운에는 뜨는데, 내 담당이 아니라는 이유로 여기서만 빠지면 저장했는데 안 보이는 것처럼 됨 —
  // 내가 채점한 학생(이번 접속 중 채점했거나 결과에 채점자 기록이 있는 학생)은 담당이 달라도 같이 보여줌
  const me = getCurrentTeacher();
  const have = new Set(studentsForPanel.map(s => s.id));
  const extra = me ? state.students.filter(inStudentScope).filter(s => !have.has(s.id) &&
    (scoredThisSession.has(s.id) || state.results.some(r => r.studentId === s.id && r.by === me))) : [];
  const allStudents = studentsForPanel.concat(extra)
    .sort((a, b) => classSortKey(a.class) - classSortKey(b.class) || (a.class || '').localeCompare(b.class || '') || a.name.localeCompare(b.name, 'ko'));

  if (!allStudents.length) {
    wrap.innerHTML = `<div class="empty-state">${getCurrentTeacher() ? escapeHtml(getCurrentTeacher()) + ' 선생님 담당 학생이 없어요.' : '학생을 먼저 등록하세요.'}</div>`;
    return;
  }

  const groupByClass = list => {
    const groups = [];
    list.forEach(s => {
      const cls = s.class || '(반 미지정)';
      let g = groups.find(g => g.cls === cls);
      if (!g) { g = { cls, students: [] }; groups.push(g); }
      g.students.push(s);
    });
    return groups;
  };

  // 위 "OO부터 OO까지" 드롭다운으로 고른 기간 — 계속 쌓이는 회차 중 이 기간에 속하는 것만 학생 카드에 보여줌
  if (!state.studentMemo) state.studentMemo = {};
  const fromRaw = document.getElementById('resetPanelFromSel')?.value || '';
  const toRaw = document.getElementById('resetPanelToSel')?.value || '';
  const rangeStart = fromRaw && toRaw && fromRaw > toRaw ? toRaw : fromRaw;
  const rangeEnd = fromRaw && toRaw && fromRaw > toRaw ? fromRaw : toRaw;
  const inRange = date => !rangeStart || !rangeEnd || (date >= rangeStart && date <= rangeEnd);
  const wmap = weekStartMap();
  const rdate = round => roundWeekDate(round, wmap);

  const studentCardHTML = (student, done) => {
    const allMyResults = state.results.filter(r => r.studentId === student.id);
    const myResults = allMyResults
      .map(r => ({ result: r, round: state.rounds.find(x => x.id === r.roundId) }))
      .filter(({ round }) => !round || inRange(rdate(round)))
      .sort((a, b) => (a.round?.date || '').localeCompare(b.round?.date || ''));
    const rows = myResults.length ? myResults.map(({ result, round }) => {
      const label = round ? `${escapeHtml(round.grade || '')} ${roundLabel(round)}${roundTopicHint(round)}` : '(삭제된 회차)';
      const wrongTxt = result.wrong.length ? `오답 ${result.wrong.length}개 (${escapeHtml(rangeToString(result.wrong))})` : '전부 정답';
      return `<tr>
        <td>${label}</td>
        <td>${wrongTxt}</td>
        <td class="row-actions"><button class="icon-btn" data-clear-result="${result.id}" data-owner="${student.id}">취소</button></td>
      </tr>`;
    }).join('') : `<tr><td colspan="3">${allMyResults.length ? '이 기간엔 채점 기록이 없어요.' : '아직 채점 기록이 없어요.'}</td></tr>`;
    const memo = state.studentMemo[student.id] || '';
    return `<details class="manual-fallback${done ? ' is-done' : ''}">
      <summary>
        <span class="reset-summary-text">${done ? '✅ ' : ''}${escapeHtml(student.name)}${student.grade ? ' · ' + escapeHtml(student.grade) : ''} (${myResults.length}개 회차 채점됨)</span>
        <input type="text" class="student-memo no-print" data-memo="${student.id}" placeholder="메모 한 줄" maxlength="60" value="${escapeHtml(memo)}">
        <button type="button" class="btn-done-toggle no-print${done ? ' is-done' : ''}" data-toggle-done="${student.id}">${done ? '✅ 완료' : '완료'}</button>
      </summary>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>회차</th><th>채점(오답 문항)</th><th>관리</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${myResults.length ? `<div class="inline-form" style="margin:10px 0;">
        <button type="button" class="btn danger" data-clear-all="${student.id}">${escapeHtml(student.name)} 학생 채점 초기화 (위 기간만, ${myResults.length}건)</button>
      </div>` : ''}
    </details>`;
  };

  const activeStudents = allStudents.filter(s => !state.studentDone[s.id]);
  const doneStudents = allStudents.filter(s => state.studentDone[s.id]);

  // 담당 선생님(위 상단에서 고른 선생님) 기준으로, 완료/미완료 학생 이름을 한눈에 볼 수 있는 명단 줄
  const totalDoneCount = Object.keys(state.studentDone).filter(id => state.studentDone[id]).length;
  const rosterHTML = `<div class="reset-roster-bar">
    <div class="reset-roster-group todo"><b>진행중 ${activeStudents.length}명</b><span>${activeStudents.length ? activeStudents.map(s => escapeHtml(s.name)).join(', ') : '없음'}</span></div>
    <div class="reset-roster-group done"><b>완료 ${doneStudents.length}명</b><span>${doneStudents.length ? doneStudents.map(s => escapeHtml(s.name)).join(', ') : '없음'}</span></div>
    ${totalDoneCount ? `<button type="button" class="btn danger no-print" id="resetAllDoneBtn" style="margin-top:8px; align-self:flex-start;">전체완료해제 (${totalDoneCount}명)</button>` : ''}
  </div>`;

  const activeHTML = groupByClass(activeStudents).map(g => `
    <div class="reset-class-group">
      <h3 class="reset-class-title">${escapeHtml(g.cls)}</h3>
      ${g.students.map(s => studentCardHTML(s, false)).join('')}
    </div>`).join('') || '<div class="empty-state">진행 중인 학생이 없어요 — 전부 완료 표시됐어요.</div>';

  const doneHTML = doneStudents.length ? `
    <div class="reset-done-section">
      <h3 class="reset-class-title reset-done-title">완료 (${doneStudents.length}명)</h3>
      ${groupByClass(doneStudents).map(g => `
        <div class="reset-class-group">
          <h3 class="reset-class-title">${escapeHtml(g.cls)}</h3>
          ${g.students.map(s => studentCardHTML(s, true)).join('')}
        </div>`).join('')}
    </div>` : '';

  wrap.innerHTML = rosterHTML + activeHTML + doneHTML;

  // 새 기간(다음 달 등) 데이터를 다시 모으기 시작할 때, 지난번에 표시해둔 완료를 한 번에 다 풀 수 있게 함 —
  // 지금 선택된 선생님 필터와 무관하게 이 컴퓨터에 있는 완료를 다 풀어줌 (선생님마다 컴퓨터가 따로라 "전체"라고 안 써도 됨)
  const resetAllDoneBtn = document.getElementById('resetAllDoneBtn');
  if (resetAllDoneBtn) {
    resetAllDoneBtn.addEventListener('click', () => {
      if (!confirm(`완료 표시 ${totalDoneCount}명을 모두 진행중으로 되돌릴까요? (되돌릴 수 없어요)`)) return;
      state.studentDone = {};
      saveState();
      renderStudentResetPanel();
      populateReportStudentSel();
      toast(`완료 표시 ${totalDoneCount}명을 모두 풀었어요.`);
    });
  }

  wrap.querySelectorAll('[data-clear-result]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.clearResult;
    const student = state.students.find(s => s.id === b.dataset.owner);
    const result = state.results.find(r => r.id === id);
    if (!result || !student) return;
    const round = state.rounds.find(x => x.id === result.roundId);
    if (!confirm(`${student.name} 학생의 ${round ? roundLabel(round) : '이'} 채점 기록을 지울까요?`)) return;
    state.results = state.results.filter(r => r.id !== id);
    state.retests = state.retests.filter(rt => !(rt.studentId === student.id && rt.roundId === result.roundId));
    saveState();
    renderScoreTab();
    toast('채점 기록을 지웠어요.');
  }));

  // 회차가 계속 누적될 거라, "전체 초기화"가 이전 달까지 다 날려버리지 않도록 위 "OO부터 OO까지" 필터에
  // 걸리는 기록만 지움 — 화면에 지금 보이는 회차만 정확히 지워지고, 필터 밖(이전에 쌓아둔) 기록은 안전함
  wrap.querySelectorAll('[data-clear-all]').forEach(b => b.addEventListener('click', () => {
    const student = state.students.find(s => s.id === b.dataset.clearAll);
    if (!student) return;
    const idsToDelete = state.results
      .filter(r => r.studentId === student.id)
      .filter(r => { const round = state.rounds.find(x => x.id === r.roundId); return !round || inRange(rdate(round)); })
      .map(r => r.id);
    if (!idsToDelete.length) return;
    const periodTxt = (rangeStart && rangeEnd) ? `${rangeStart} ~ ${rangeEnd} 기간의 ` : '';
    if (!confirm(`${student.name} 학생의 ${periodTxt}채점 기록(${idsToDelete.length}건)을 지울까요? 되돌릴 수 없어요.`)) return;
    const idSet = new Set(idsToDelete);
    const roundIdsToDelete = new Set(state.results.filter(r => idSet.has(r.id)).map(r => r.roundId));
    state.results = state.results.filter(r => !idSet.has(r.id));
    state.retests = state.retests.filter(rt => !(rt.studentId === student.id && roundIdsToDelete.has(rt.roundId)));
    saveState();
    renderScoreTab();
    toast(`${student.name} 학생의 채점 기록 ${idsToDelete.length}건을 지웠어요.`);
  }));

  wrap.querySelectorAll('[data-toggle-done]').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation();
    e.preventDefault();
    const id = b.dataset.toggleDone;
    const student = state.students.find(s => s.id === id);
    if (!student) return;
    state.studentDone[id] = !state.studentDone[id];
    saveState();
    renderStudentResetPanel();
    // 보고서 탭 학생 드롭다운의 "(완)" 표시·정렬도 바로 반영되게 함(안 하면 채점 등 다른 동작을 해야만 갱신됐음)
    populateReportStudentSel();
    toast(state.studentDone[id] ? `${student.name} 학생을 완료로 표시했어요.` : `${student.name} 학생을 다시 진행중으로 옮겼어요.`);
  }));

  // 메모는 한 글자 칠 때마다 바로 저장(자동저장) — 채점 중엔 번호를 누를 때마다 이 패널 전체가
  // 다시 그려지므로, blur까지 기다리면 그 사이에 타이핑한 내용이 다시 그려지며 날아갈 수 있어서
  // 클릭으로 details가 접히거나 펼쳐지지 않도록 클릭 전파는 막아둠
  wrap.querySelectorAll('.student-memo').forEach(inp => {
    inp.addEventListener('click', e => e.stopPropagation());
    inp.addEventListener('input', () => {
      state.studentMemo[inp.dataset.memo] = inp.value;
      saveState();
    });
    // Enter 누르면 그냥 저장(이미 input에서 저장 중)하고 커서만 빠져나가게 함
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      inp.blur();
    });
  });
}

function renderScoreTab() {
  renderStudentResetPanel();
  renderWeeklyStatus();
  clearTimeout(retestGenTimer); retestGenSeq++; renderRetestGen('');
  const round = currentScoreRound();
  const wrap = document.getElementById('scoreGridWrap');
  if (!round) {
    wrap.innerHTML = '<div class="empty-state">회차와 학생을 먼저 선택하세요.</div>';
    return;
  }
  const student = currentScoreStudent();
  const existing = student ? state.results.find(r => r.studentId === student.id && r.roundId === round.id) : null;
  const wrongSet = new Set(existing ? existing.wrong : []);

  let btns = '';
  for (let q = 1; q <= round.total; q++) {
    const t = typeForQuestion(round, q);
    const style = t ? `box-shadow: inset 3px 0 0 ${t.color};` : '';
    btns += `<button type="button" class="qbtn${wrongSet.has(q) ? ' wrong' : ''}" style="${style}" data-q="${q}">${q}</button>`;
  }
  const legend = round.types.map((t, i) => `<span class="legend-item"><span class="type-swatch" style="background:${TYPE_COLORS[i % TYPE_COLORS.length]}"></span>${escapeHtml(t.name)}</span>`).join('');

  wrap.innerHTML = `<div class="score-grid">${btns}</div><div class="type-legend">${legend}</div>`;
  // "채점 저장" 버튼을 안 눌러도, 번호 하나 클릭할 때마다 바로바로 저장해서 다른 회차/학생으로
  // 넘어가도 방금 클릭한 게 날아가지 않게 함(빠른입력 Enter 저장과 동일한 방식)
  wrap.querySelectorAll('.qbtn').forEach(b => b.addEventListener('click', () => {
    b.classList.toggle('wrong');
    syncQuickInputFromGrid();
    updateScoreSummary();
    saveCurrentScore(true);
  }));
  document.getElementById('quickWrongInput').value = rangeToString(Array.from(wrongSet));
  updateScoreSummary();
  if (student) scheduleRetestGen(round, student, [...wrongSet].sort((x, y) => x - y));
}

function syncQuickInputFromGrid() {
  const wrong = Array.from(document.querySelectorAll('#scoreGridWrap .qbtn.wrong')).map(b => parseInt(b.dataset.q, 10));
  document.getElementById('quickWrongInput').value = rangeToString(wrong);
}

function updateScoreSummary() {
  const round = currentScoreRound();
  if (!round) { document.getElementById('scoreSummary').textContent = ''; return; }
  const wrongCount = document.querySelectorAll('#scoreGridWrap .qbtn.wrong').length;
  const correct = round.total - wrongCount;
  const pct = round.total ? Math.round((correct / round.total) * 100) : 0;
  document.getElementById('scoreSummary').textContent = `정답 ${correct} / ${round.total} (${pct}%)`;
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('scoreGradeSel').addEventListener('change', () => { populateScoreRoundGroupSel(); renderScoreTab(); });
  // 주차 목록에서 주차를 누르면 그 주차의 시험지로, 달력에서 날짜를 고르면 그 날짜의 시험지로 이동
  document.getElementById('scoreWeekList').addEventListener('click', e => {
    const b = e.target.closest('.week-chip');
    if (!b) return;
    populateScoreRoundGroupSel({ key: b.dataset.key });
    renderScoreTab();
  });
  document.getElementById('scoreDateInput').addEventListener('change', () => {
    const v = document.getElementById('scoreDateInput').value;
    if (v) { populateScoreRoundGroupSel({ date: v }); renderScoreTab(); }
  });
  document.getElementById('scoreRoundWeekSel').addEventListener('change', () => {
    const round = currentScoreRound();
    if (!round) return;
    const v = document.getElementById('scoreRoundWeekSel').value;
    if (v) round.week = v; else delete round.week;
    saveState();
    populateScoreRoundGroupSel({ key: roundWeekKey(round) });
    renderScoreTab(); renderRounds();
    toast(`이 시험지를 ${roundWeekLabel(round)}로 분류했어요.`);
  });
  document.getElementById('scoreRoundSel').addEventListener('change', () => { if (!isStudentFirstScope()) populateScoreStudentSelect(); renderScoreTab(); });
  document.getElementById('scoreStudentSel').addEventListener('change', () => {
    // 개별시험지를 실수로 잘못된 학생에게 배정했을 때, 여기서 다른 학생을 고르면 바로 재배정함.
    // 이미 채점해둔 기록이 있으면 지우지 않고 새 학생 쪽으로 그대로 옮겨서 다시 채점할 필요 없게 함
    if (isStudentFirstScope()) { document.getElementById('scoreRoundSel').value = ''; populateScoreExamSel(); renderScoreTab(); return; }   // 입학테스트: 학생을 먼저 고르면 그 학생의 시험지 목록으로 바뀜(개별시험지 재배정 안 함)
    const round = currentScoreRound();
    const newStudentId = document.getElementById('scoreStudentSel').value;
    if (round && round.individual && round.studentId && newStudentId && round.studentId !== newStudentId) {
      const oldStudentId = round.studentId;
      const newStudent = state.students.find(s => s.id === newStudentId);
      state.results.forEach(r => { if (r.studentId === oldStudentId && r.roundId === round.id) r.studentId = newStudentId; });
      state.retests.forEach(rt => { if (rt.studentId === oldStudentId && rt.roundId === round.id) rt.studentId = newStudentId; });
      round.studentId = newStudentId;
      saveState();
      renderRounds();
      const nameTxt = newStudent ? newStudent.name : '다른 학생';
      toast(`개별시험지를 ${nameTxt}${hasBatchim(nameTxt) ? '으로' : '로'} 다시 배정했어요.`);
    }
    renderScoreTab();
  });
  document.getElementById('resetPanelFromSel').addEventListener('change', renderStudentResetPanel);
  document.getElementById('resetPanelToSel').addEventListener('change', renderStudentResetPanel);

  // (주의) 예전엔 여기에 'input' 이벤트로 타이핑할 때마다 그리드 전체를 현재 입력값 기준으로
  // 다시 그리는 실시간 미리보기가 있었는데, 그게 "번호 하나 입력 → Enter" 누적 입력과 충돌해서
  // 다음 번호를 타이핑하는 순간 방금 Enter로 찍은 이전 번호가 지워지는 버그가 있었음 — 그래서 제거함.
  // 빠른입력 칸에 문항 번호를 쓰고 Enter를 누르면 그 문항을 바로 오답으로 지정하고 즉시 저장함
  // (Enter마다 저장하는 방식이라 번호 하나만 딱 입력해도 되고, 기존에 표시된 오답은 그대로 유지됨)
  document.getElementById('quickWrongInput').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const round = currentScoreRound(), student = currentScoreStudent();
    if (!round || !student) { toast('학년 · 회차 · 학생을 먼저 선택해주세요.'); return; }
    const nums = parseRange(e.target.value);
    if (!nums.length) { e.target.value = ''; return; }
    nums.forEach(q => {
      if (q < 1 || q > round.total) return;
      const btn = document.querySelector(`#scoreGridWrap .qbtn[data-q="${q}"]`);
      if (btn) btn.classList.add('wrong');
    });
    e.target.value = '';
    updateScoreSummary();
    saveCurrentScore(true);
  });

  document.getElementById('clearScoreBtn').addEventListener('click', () => {
    document.querySelectorAll('#scoreGridWrap .qbtn.wrong').forEach(b => b.classList.remove('wrong'));
    document.getElementById('quickWrongInput').value = '';
    updateScoreSummary();
    saveCurrentScore(true);
  });

  document.getElementById('saveScoreBtn').addEventListener('click', () => saveCurrentScore());

  // 채점취소: 이 학생의 이 회차 채점 기록을 지움 (화면·서버 목록에서만 빠지고, 서버 채점 이력에는 그대로 보관되어 "채점 이력"에서 되살릴 수 있음)
  document.getElementById('cancelScoreBtn').addEventListener('click', () => {
    if (window.KMMS && window.KMMS.demo) { toast('체험(guest) 모드에서는 채점취소를 할 수 없어요.'); return; }
    const round = currentScoreRound(), student = currentScoreStudent();
    if (!round || !student) { toast('회차와 학생을 선택해주세요.'); return; }
    const existing = state.results.filter(r => r.studentId === student.id && r.roundId === round.id);
    if (!existing.length) { toast(`${student.name} 학생의 이 회차에는 저장된 채점 기록이 없어요.`); return; }
    if (!confirm('정말로 삭제하시겠습니까?\n\n' + `${student.name} 학생 · ${roundLabel(round)} 채점 기록\n(지워도 서버의 채점 이력에는 남아서 "채점 이력"에서 되살릴 수 있어요)`)) return;
    const ids = new Set(existing.map(r => r.id));
    state.results = state.results.filter(r => !ids.has(r.id));
    saveState();
    renderRounds(); populateSelects();
    renderScoreTab();
    toast(`${student.name} 학생의 채점 기록을 취소했어요. (채점 이력에서 되살릴 수 있어요)`);
  });

  document.getElementById('scoreHistoryBtn').addEventListener('click', () => {
    if (!window.KMMS || !window.KMMS.openHistory) { toast('로그인해서 서버에 연결된 뒤에 볼 수 있어요.'); return; }
    const round = currentScoreRound(), student = currentScoreStudent();
    window.KMMS.openHistory(round && student ? { studentId: student.id, roundId: round.id } : {});
  });
});

// 채점 그리드의 현재 상태를 저장 — "채점 저장" 버튼과 빠른입력 Enter 저장이 공용으로 씀.
// silent가 true면 토스트를 안 띄움(Enter를 연달아 눌러도 알림이 스팸처럼 뜨지 않게)
function saveCurrentScore(silent) {
  const round = currentScoreRound(), student = currentScoreStudent();
  if (!round || !student) { if (!silent) toast('회차와 학생을 선택해주세요.'); return false; }
  // 이 학생을 마지막으로 채점한 걸로 기록해둠 — 재시험 탭으로 넘어가면 바로 이 학생이 선택되게 함
  lastScoredStudentId = student.id;
  // 개별시험지인데 아직 이 학생으로 배정되지 않았으면(처음 채점하는 거면) 지금 배정을 확정함
  if (round.individual && !round.studentId) round.studentId = student.id;
  const wrong = [...new Set(Array.from(document.querySelectorAll('#scoreGridWrap .qbtn.wrong')).map(b => parseInt(b.dataset.q, 10)))];
  const existing = state.results.find(r => r.studentId === student.id && r.roundId === round.id);
  const by = getCurrentTeacher();
  scoredThisSession.add(student.id);
  // at = 처음 채점한 날 (입학테스트 보고서에 시험 본 날짜로 나옴). 이미 있으면 다시 채점해도 바꾸지 않음
  if (existing) { existing.wrong = wrong; if (by) existing.by = by; if (!existing.at && isEntranceStudent(student)) existing.at = toISODate(new Date()); }
  else state.results.push({ id: uid(), studentId: student.id, roundId: round.id, wrong, at: toISODate(new Date()), ...(by ? { by } : {}) });
  saveState();
  renderRounds(); populateSelects();
  // 보고서 탭의 학생 드롭다운도 방금 채점한 학생으로 바로 맞춰둠 (보고서 탭을 열면 이 학생 보고서가 바로 뜸)
  { const rs = document.getElementById('reportStudentSel'); if (rs && [...rs.options].some(o => o.value === student.id)) rs.value = student.id; }
  // 학생별 채점 현황 패널을 바로 갱신해서, 저장 후 시간차 없이 곧바로 반영되게 함
  renderStudentResetPanel();
  if (!silent) toast(`${student.name} 학생의 채점을 저장했어요.`);
  scheduleRetestGen(round, student, wrong.slice().sort((a, b) => a - b));
  return true;
}

/* ================= 재시험 ================= */

// 재시험은 새 유형표가 필요 없음 — 원래 회차에서 틀린 문항 번호를 그대로 재사용해서
// "쌍둥이문제를 다시 풀었을 때도 틀렸는지"만 기록. 유형·단원·난이도·역량은 원래 회차 것을 그대로 물려받음.

// 채점 입력에서 마지막으로 "새로" 채점한 학생을 재시험 탭에서 한 번 자동 선택해줬는지 추적 — 이걸 안 두면
// 재시험 탭 안에서 선생님이 직접 다른 학생을 골라도, 탭을 오갈 때마다 다시 그 학생으로 튕겨버리게 됨
let lastAppliedRetestStudentId = null;
let lastAppliedScoreSelId = null;   // 재시험 탭에 마지막으로 맞춰준 "채점 입력 탭의 선택 학생"

// 학생을 먼저 고르고, 그 학생이 오답을 가진 회차만 골라서 재시험을 채점하는 흐름 — 이름 가나다순 정렬로
// 목록 순서가 매번 안정적이게 함. 채점 입력에서 새로 채점한 학생이 있으면(아직 여기서 안 반영했다면)
// 그 학생을 우선 선택해서 바로 이어서 재시험을 채점할 수 있게 하고, 그 다음엔 기존 선택을 유지함
function populateRetestStudentSelect() {
  const sel = document.getElementById('retestStudentSel');
  const prev = sel.value;
  const studentIdsWithWrong = new Set(state.results.filter(r => r.wrong.length).map(r => r.studentId));
  // 담당 선생님이 고른 "내 학생"을 맨 위(내 반)에, 다른 선생님 반 학생은 그 아래(다른 반)에 가나다순으로 보여줌 (채점 입력과 같은 방식)
  const byName = (x, y) => x.name.localeCompare(y.name, 'ko');
  const sp = splitMineAndOthers(state.students.filter(s => studentIdsWithWrong.has(s.id)));
  const mine = sp.mine.slice().sort(byName), others = sp.others.slice().sort(byName);
  const students = mine.concat(others);
  sel.innerHTML = students.length
    ? groupedOptions(mine, others, sp.t, s => `<option value="${s.id}">${escapeHtml(s.name)}${s.class ? ' · ' + escapeHtml(s.class) : ''}</option>`)
    : '<option value="">오답이 있는 학생이 없어요</option>';
  // 채점 입력에서 지금 고른 학생이 있으면(바뀐 뒤 처음 열 때) 재시험도 그 학생이 먼저 뜸
  const scoreSelId = (document.getElementById('scoreStudentSel') || {}).value || '';
  if (scoreSelId && scoreSelId !== lastAppliedScoreSelId && students.some(s => s.id === scoreSelId)) {
    sel.value = scoreSelId;
    lastAppliedScoreSelId = scoreSelId;
    lastAppliedRetestStudentId = lastScoredStudentId;
    return;
  }
  const freshFromScoring = lastScoredStudentId && lastScoredStudentId !== lastAppliedRetestStudentId && students.some(s => s.id === lastScoredStudentId);
  if (freshFromScoring) {
    sel.value = lastScoredStudentId;
    lastAppliedRetestStudentId = lastScoredStudentId;
  } else if (students.some(s => s.id === prev)) {
    sel.value = prev;
  }
}

// 선택된 학생이 오답을 가진 회차만 최신순으로 보여줌
function populateRetestRoundSelect() {
  const studentId = document.getElementById('retestStudentSel').value;
  const sel = document.getElementById('retestRoundSel');
  const withWrong = state.results
    .filter(r => r.studentId === studentId && r.wrong.length)
    .map(r => ({ r, round: state.rounds.find(x => x.id === r.roundId) }))
    .filter(x => x.round)
    .sort((a, b) => b.round.date.localeCompare(a.round.date));
  sel.innerHTML = withWrong.length
    ? withWrong.map(({ r, round }) => { const st = state.students.find(s => s.id === studentId); const sg = st && (st.examGrade || st.grade); return `<option value="${round.id}">${sg && round.grade && sg !== round.grade ? '⚠ 학년 다름 · ' : ''}${escapeHtml(round.grade || '')} · ${roundLabel(round)} (${shortDate(round.date)}) · 오답 ${r.wrong.length}개</option>`; }).join('')
    : '<option value="">오답이 있는 회차가 없어요</option>';
}

function currentRetestRound() { return state.rounds.find(r => r.id === document.getElementById('retestRoundSel').value); }
function currentRetestStudent() { return state.students.find(s => s.id === document.getElementById('retestStudentSel').value); }

/* ===== 재시험 탭: 학생별 오답 모음 — 한 학생이 고른 기간(몇 주차~몇 주차)에 틀린 문항만 여러 회차에서 모아 재시험지 한 부(1번부터)로 만듦 ===== */
let colSeq = 0;
// 오답 모음에 넣을 문제: 'retest' 재시험지(유사 문제) · 'main' 본시험지(원래 문제) · 'mix' 문항마다 둘 중 하나를 무작위로
let colMode = (() => { try { const m = localStorage.getItem('kmms_col_mode'); return ['retest', 'main', 'mix'].includes(m) ? m : 'retest'; } catch (e) { return 'retest'; } })();
const COL_MODE_TEXT = { retest: '재시험지', main: '본시험지', mix: '본시험지+재시험지' };
// 이 회차에서 현재 방식으로 쓸 수 있는 파일이 있는지
function colUsable(round) {
  return colMode === 'retest' ? !!round.retestPath : colMode === 'main' ? !!round.examPath : !!(round.retestPath || round.examPath);
}
function colMissingText(round) {
  if (colMode === 'main') return '본시험지가 없어서';
  if (colMode === 'mix') return (!round.examPath && !round.retestPath) ? '본시험지·재시험지가 없어서' : '';
  return '재시험지가 없어서';
}
function collectItemsFor(studentId) {
  const fromRaw = document.getElementById('colFrom').value, toRaw = document.getElementById('colTo').value;
  const lo = fromRaw && toRaw && fromRaw > toRaw ? toRaw : fromRaw, hi = fromRaw && toRaw && fromRaw > toRaw ? fromRaw : toRaw;
  const wmap = weekStartMap();
  return state.results.filter(r => r.studentId === studentId && r.wrong.length)
    .map(r => ({ result: r, round: scopedRounds().find(x => x.id === r.roundId) }))
    .filter(x => x.round && !x.round.collect && (!lo || !hi || (roundWeekDate(x.round, wmap) >= lo && roundWeekDate(x.round, wmap) <= hi)))
    .sort((x, y) => roundWeekDate(x.round, wmap).localeCompare(roundWeekDate(y.round, wmap)) || x.round.date.localeCompare(y.round.date));
}
// 담당 선생님이 오답 모음에서 뺀 문항 — '학생id|회차id|번호' (처음엔 아무것도 안 뺌 = 전부 넣음).
// 이 컴퓨터(브라우저)에 저장해 두어서 다른 학생·기간으로 갔다 오거나 새로고침해도 그대로 남음
const colExcluded = (() => { try { return new Set(JSON.parse(localStorage.getItem('kmms_col_excluded') || '[]')); } catch (e) { return new Set(); } })();
function saveColExcluded() { try { localStorage.setItem('kmms_col_excluded', JSON.stringify([...colExcluded])); } catch (e) {} }
// 문제 그림 보관 (같은 시험지·번호는 한 번만 그림): '파일경로|번호' → 그림 주소(없으면 '')
const colImgCache = new Map();
let colImgSeq = 0;
// 화면에 보여 줄 문제 파일: 출력할 문제 방식에 맞춰 (섞어서는 본시험지 우선, 없으면 재시험지)
function colViewPath(round) { return colMode === 'retest' ? round.retestPath : colMode === 'main' ? round.examPath : (round.examPath || round.retestPath); }
const colKey = (sid, roundId, q) => sid + '|' + roundId + '|' + q;
// 이 회차에서 실제로 오답 모음에 넣을 번호 (선생님이 뺀 번호 제외, 겹치는 번호 정리)
function colPickedNums(sid, x) { return [...new Set(x.result.wrong)].filter(q => !colExcluded.has(colKey(sid, x.round.id, q))); }
let colTeacherPick = '';   // 오답 모음 탭에서 고른 담당 선생님 (비어 있으면 처음 열 때 로그인한 선생님으로 자동 지정)
function populateCollectCard() {
  const sSel = document.getElementById('colStudent'), fSel = document.getElementById('colFrom'), tSel = document.getElementById('colTo');
  if (!sSel) return;
  const withWrong = new Set(state.results.filter(r => r.wrong.length).map(r => r.studentId));
  const byName = (x, y) => x.name.localeCompare(y.name, 'ko');
  // 선생님 선택칸: 처음엔 로그인한 선생님이 자동으로 골라지고(observer 계정·담당 없음은 observer=전체), 바꾸면 그 선생님 반 학생만 나옴
  const teacherSel = document.getElementById('colTeacher');
  const teacherOpts = [...TEACHER_OPTIONS, 'observer'];
  if (!teacherOpts.includes(colTeacherPick)) { const me = getCurrentTeacher(); colTeacherPick = teacherOpts.includes(me) ? me : 'observer'; }
  teacherSel.innerHTML = teacherOpts.map(t => `<option value="${t}">${t === 'observer' ? 'observer (전체 학생)' : escapeHtml(t) + ' 선생님 반'}</option>`).join('');
  teacherSel.value = colTeacherPick;
  const pool = state.students.filter(inStudentScope).filter(s => withWrong.has(s.id) && (colTeacherPick === 'observer' || s.teacher === colTeacherPick)).sort(byName);
  const prevS = sSel.value, prevF = fSel.value, prevT = tSel.value;
  sSel.innerHTML = pool.length
    ? groupedOptions(pool, [], colTeacherPick === 'observer' ? getCurrentTeacher() : '', s => `<option value="${s.id}">${escapeHtml(s.name)}${s.class ? ' · ' + escapeHtml(s.class) : ''}</option>`)   // 전체 보기(observer)일 땐 선생님별로 묶어서
    : '<option value="">이 선생님 반에는 오답이 있는 학생이 없어요</option>';
  if (pool.some(s => s.id === prevS)) sSel.value = prevS;
  const wr = weekRangeOptions();
  fSel.innerHTML = wr.html || '<option value="">회차가 없어요</option>'; tSel.innerHTML = wr.html || '<option value="">회차가 없어요</option>';
  // 기간 기본값: 10-1주차 ~ 최신 주차 (이미 고른 값이 있으면 유지)
  fSel.value = wr.dates.includes(prevF) ? prevF : (defaultFromWeekDate(wr) || wr.dates[0] || '');
  tSel.value = wr.dates.includes(prevT) ? prevT : (wr.dates[wr.dates.length - 1] || '');
  updateCollectInfo();
}
function updateCollectInfo() {
  const info = document.getElementById('colInfo'), btn = document.getElementById('colBuildBtn'), qBox = document.getElementById('colQList');
  if (!info) return;
  const sid = document.getElementById('colStudent').value;
  const items = sid ? collectItemsFor(sid) : [];
  const ok = items.filter(x => colUsable(x.round)), no = items.filter(x => !colUsable(x.round));
  const total = ok.reduce((n, x) => n + new Set(x.result.wrong).size, 0);
  const picked = ok.reduce((n, x) => n + colPickedNums(sid, x).length, 0);
  btn.disabled = !picked;
  info.innerHTML = !sid ? '' : !items.length ? '이 기간에는 틀린 문항이 없어요.'
    : `${COL_MODE_TEXT[colMode]}가 있는 ${ok.length}개 회차의 오답 ${total}문항 중 <b>${picked}문항</b>을 모아요${colMode === 'mix' ? '(문항마다 본시험지·재시험지 중 무작위로 하나)' : ''}.`
      + (no.length ? `<br><span style="color:#c0392b;">${colMissingText(no[0].round) || '파일이 없어서'} 빠지는 회차: ${no.map(x => escapeHtml(roundLabel(x.round))).join(', ')}</span>` : '');
  // 문항별 넣기·빼기: 회차마다 틀린 문제를 그림으로 전부 펼쳐 보여 주고, 문제를 누르면 넣기↔빼기
  if (!qBox) return;
  if (!ok.length) { qBox.innerHTML = ''; qBox.dataset.sig = ''; colImgSeq++; return; }
  const sig = sid + '|' + colMode + '|' + ok.map(x => x.round.id + ':' + x.result.wrong.join(',')).join(';');
  if (qBox.dataset.sig !== sig) {
    qBox.dataset.sig = sig;
    qBox.innerHTML = `<div class="col-q-head"><span class="field-hint">문제를 누르면 넣기·빼기가 바뀌어요. <b class="col-q-total"></b></span>
        <button type="button" class="btn ghost btn-sm" data-col-all="1">전부 넣기</button> <button type="button" class="btn ghost btn-sm" data-col-all="0">전부 빼기</button> <button type="button" class="btn primary btn-sm" data-col-build="1">고른 문항으로 오답 모음 만들기</button></div>`
      + ok.map(x => {
        const nums = [...new Set(x.result.wrong)].sort((a, b) => a - b);
        return `<div class="col-q-round" data-col-round="${x.round.id}"><div class="col-q-rlabel">${escapeHtml(roundLabel(x.round))} <small>${shortDate(x.round.date)} · <span class="col-q-rcnt"></span></small>
            ${colMode === 'mix' && !(x.round.examPath && x.round.retestPath) ? '<small style="color:#c0392b;">' + (x.round.examPath ? '재시험지 없음' : '본시험지 없음') + '</small>' : ''}</div>
          <div class="col-q-cards">${nums.map(q => {
            const t = typeForQuestion(x.round, q);
            return `<div class="col-q" role="button" tabindex="0" data-col-r="${x.round.id}" data-col-q="${q}">
              <div class="col-q-top"><span class="col-q-check"></span><b>${q}번</b>${t ? `<small>${escapeHtml(t.name)}</small>` : ''}<span class="col-q-state"></span></div>
              <div class="col-q-img" data-col-img="${escapeHtml((colViewPath(x.round) || '') + '|' + q)}"><span class="field-hint">문제를 불러오는 중…</span></div></div>`;
          }).join('')}</div></div>`;
      }).join('');
    loadColImages(ok);
  }
  refreshColMarks(sid, ok, picked, total);
}
// 넣기·빼기 표시만 바꿈 (문제 그림은 그대로)
function refreshColMarks(sid, ok, picked, total) {
  const qBox = document.getElementById('colQList');
  if (!qBox) return;
  qBox.querySelectorAll('.col-q').forEach(el => {
    const on = !colExcluded.has(colKey(sid, el.dataset.colR, Number(el.dataset.colQ)));
    el.classList.toggle('on', on);
    el.querySelector('.col-q-check').textContent = on ? '✓' : '';
    el.querySelector('.col-q-state').textContent = on ? '넣음' : '뺌';
  });
  const tot = qBox.querySelector('.col-q-total');
  if (tot) tot.textContent = `${picked} / ${total}문항 넣음`;
  ok.forEach(x => {
    const el = qBox.querySelector(`[data-col-round="${x.round.id}"] .col-q-rcnt`);
    if (el) el.textContent = `${colPickedNums(sid, x).length} / ${new Set(x.result.wrong).size}문항 넣음`;
  });
}
// 회차마다 시험지를 한 번 읽어서 틀린 문제들을 그림으로 채움 (다른 학생·기간을 고르면 멈춤)
async function loadColImages(ok) {
  const seq = ++colImgSeq;
  const fill = (key, url) => document.querySelectorAll(`[data-col-img="${CSS.escape(key)}"]`).forEach(box => {
    box.innerHTML = url ? `<img src="${url}" alt="">` : '<span class="field-hint">시험지에서 이 번호의 문제를 찾지 못했어요.</span>';
  });
  const notReady = !(window.KMMS && window.KMMS.ready && window.RETEST && window.RETEST.renderProblems);
  for (const x of ok) {
    if (seq !== colImgSeq) return;
    const path = colViewPath(x.round);
    const nums = [...new Set(x.result.wrong)].sort((a, b) => a - b);
    const todo = nums.filter(q => !colImgCache.has(path + '|' + q));
    nums.filter(q => colImgCache.has(path + '|' + q)).forEach(q => fill(path + '|' + q, colImgCache.get(path + '|' + q)));
    if (!todo.length) continue;
    if (notReady || !path) {
      document.querySelectorAll(`[data-col-round="${x.round.id}"] .col-q-img`).forEach(b => { b.innerHTML = '<span class="field-hint">' + (notReady ? '로그인한 뒤에 문제가 보여요.' : '시험지 파일이 없어요.') + '</span>'; });
      continue;
    }
    try {
      const buf = await window.KMMS.fetchBuf(path);
      if (seq !== colImgSeq) return;
      await window.RETEST.renderProblems(buf.slice(0), todo, (q, cv) => {
        const url = cv ? cv.toDataURL('image/jpeg', 0.85) : '';
        colImgCache.set(path + '|' + q, url);
        fill(path + '|' + q, url);
      });
    } catch (e) {
      console.warn('collect preview failed', e);
      document.querySelectorAll(`[data-col-round="${x.round.id}"] .col-q-img`).forEach(b => { if (!b.querySelector('img')) b.innerHTML = `<span class="field-hint">문제를 불러오지 못했어요: ${escapeHtml(e.message || String(e))}</span>`; });
    }
  }
}
async function buildCollect() {
  const sid = document.getElementById('colStudent').value;
  const student = state.students.find(s => s.id === sid);
  const wrap = document.getElementById('colPrintWrap'), btn = document.getElementById('colBuildBtn');
  if (!student) return;
  if (!(window.KMMS && window.KMMS.ready && window.RETEST)) { wrap.innerHTML = '<span class="field-hint">로그인한 뒤에 만들 수 있어요.</span>'; return; }
  const items = collectItemsFor(sid).filter(x => colUsable(x.round) && colPickedNums(sid, x).length);   // 선생님이 문항을 전부 뺀 회차는 통째로 빠짐
  if (!items.length) return;
  const seq = ++colSeq;
  btn.disabled = true;
  try {
    const sources = [];
    for (let i = 0; i < items.length; i++) {
      const { round, result } = items[i];
      wrap.innerHTML = `<span class="field-hint">시험지를 불러오는 중… (${i + 1}/${items.length})</span>`;
      const useRetest = colMode !== 'main' && !!round.retestPath, useMain = colMode !== 'retest' && !!round.examPath;
      const paperBuf = useRetest ? await window.KMMS.fetchBuf(round.retestPath) : null;
      const ansBuf = useRetest && round.retestAnsPath ? await window.KMMS.fetchBuf(round.retestAnsPath) : null;
      const mainBuf = useMain ? await window.KMMS.fetchBuf(round.examPath) : null;
      sources.push({ paperBuf: paperBuf ? paperBuf.slice(0) : null, mainBuf: mainBuf ? mainBuf.slice(0) : null, ansBuf: ansBuf ? ansBuf.slice(0) : null, nums: colPickedNums(sid, items[i]), label: roundLabel(round), roundId: round.id });
    }
    const first = roundLabel(items[0].round), last = roundLabel(items[items.length - 1].round);
    const res = await window.RETEST.build({
      sources, studentName: student.name, dateText: todayText(), workLines: retestWorkLines(student, items[0].round),
      title: `${student.grade || items[0].round.grade || ''} 오답 모음${colMode === 'retest' ? '' : colMode === 'main' ? '(원래 문제)' : '(원래·유사 섞음)'} · ${first === last ? first : first + ' ~ ' + last}`.trim(),
      onProgress: (i, n) => { wrap.innerHTML = `<span class="field-hint">문제를 뽑는 중… (${i + 1}/${n})</span>`; },
    });
    if (seq !== colSeq) return;
    if (colUrl) URL.revokeObjectURL(colUrl);
    colUrl = URL.createObjectURL(res.blob);
    const miss = res.missing && res.missing.length ? ` <span class="field-hint" style="color:#c0392b;">못 찾은 번호: ${res.missing.join(', ')}</span>` : '';
    const html = `<button type="button" class="btn" data-rt-print="all">오답 모음 출력</button>${res.answerPages ? ' <button type="button" class="btn ghost" data-rt-print="ans">빠른정답만</button>' : ''} <a class="btn ghost" href="${colUrl}" download="오답모음_${escapeHtml(student.name)}${colMode === 'retest' ? '' : '_' + COL_MODE_TEXT[colMode]}.pdf">PDF 저장</a> <span class="field-hint rt-status">${res.found.length}문항 · 문제 ${res.problemPages}쪽${res.answerPages ? ' + 빠른정답 1장' : ''}</span>${miss}`;
    wrap._rtLast = { res, student, round: null, key: 'collect|' + sid + '|' + seq };
    wrap.innerHTML = html + '<div class="field-hint col-reg" style="flex-basis:100%;">이번 주 시험지로 등록하는 중…</div>';
    // 만든 오답 모음을 이 학생의 이번 주 캐치유 시험지(개별)로 등록 → 채점 입력에서 맞음/틀림을 찍고, 거기서 틀린 문제의 재시험지는 원래 문제로 나옴
    const reg = await registerCollectRound(student, sources, res, first, last).catch(e => { console.warn('collect register failed', e); return { error: e.message || String(e) }; });
    const regEl = wrap.querySelector('.col-reg');
    if (regEl) regEl.innerHTML = reg && reg.round
      ? `✓ <b>${escapeHtml(student.name)}</b> 학생의 <b>${escapeHtml(roundLabel(reg.round))}</b> 시험지로 ${reg.updated ? '다시 ' : ''}등록했어요 (${reg.round.total}문항). 채점 입력에서 ${escapeHtml(reg.round.grade)} · ${escapeHtml(roundWeekLabel(reg.round))}를 고르면 나와요.`
      : `<span style="color:#c0392b;">이번 주 시험지로 등록하지 못했어요: ${escapeHtml((reg && reg.error) || '')}</span>`;
  } catch (e) {
    console.warn('collect failed', e);
    wrap.innerHTML = `<span class="field-hint">만들지 못했어요: ${escapeHtml(e.message || String(e))}</span>`;
  } finally { btn.disabled = false; updateCollectInfo(); }
}
let colUrl = '';
// 오답 모음 시험지 등록: 학생의 이번 주 개별 시험지로. 한 학생이 같은 주에 캐치유 시험지·오답 모음을 여러 장 가질 수 있음
// round.collect[새 번호 - 1] = { r: 원래 회차 id, q: 원래 번호, k: 'retest'(재시험지 문제) | 'main'(본시험지 문제) }
async function registerCollectRound(student, sources, res, first, last) {
  const items = (res.items || []).map(it => ({ r: sources[it.src].roundId, q: Number(it.n), k: it.kind || 'retest' }));
  if (!items.length) throw new Error('문항이 없어요');
  const date = toISODate(new Date()), week = currentWeekLabel(), year = date.slice(0, 4);
  const grade = student.examGrade || student.grade || (state.rounds.find(r => r.id === items[0].r) || {}).grade || '';
  const mine = state.rounds.filter(r => r.collect && r.studentId === student.id && roundWeekLabel(r) === week && (r.date || '').slice(0, 4) === year);
  // 같은 주에 여러 장 가능: 기간(제목)이 같고 아직 채점 전인 것만 새 내용으로 바꾸고, 기간이 다르거나 이미 채점했으면 새 회차(2회, 3회…)로 하나 더 만듦
  const title = `${student.name} 오답 모음 (${first === last ? first : first + '~' + last})`;
  let round = mine.find(r => r.title === title && !state.results.some(x => x.roundId === r.id));
  const updated = !!round;
  // 문항별 유형·난이도·역량·학기: 원래 회차의 그 번호 값을 새 번호로 옮겨 옴 (보고서 분석이 그대로 되게)
  const types = [], difficulty = {}, competency = {}, terms = {};
  items.forEach((it, i) => {
    const src = state.rounds.find(r => r.id === it.r), nq = i + 1;
    if (!src) return;
    const t = typeForQuestion(src, it.q);
    const name = t ? t.name : '오답 모음';
    let tt = types.find(x => x.name === name);
    if (!tt) { tt = { ...(t ? { ...t } : { name }), questions: [] }; delete tt.idx; types.push(tt); }
    tt.questions.push(nq);
    const pick = m => m && (m[it.q] ?? m[String(it.q)]);
    if (pick(src.difficulty) != null) difficulty[nq] = pick(src.difficulty);
    if (pick(src.competency) != null) competency[nq] = pick(src.competency);
    if (pick(src.terms) != null) terms[nq] = pick(src.terms);
  });
  const fields = {
    date, grade, total: items.length, types, week, individual: true, studentId: student.id, collect: items,
    title,
    difficulty: Object.keys(difficulty).length ? difficulty : undefined, competency: Object.keys(competency).length ? competency : undefined, terms: Object.keys(terms).length ? terms : undefined,
    mainInfoTried: 'collect', diffRepairTried: 'collect',   // 자동 유형 분석·난이도 다시 읽기는 하지 않음 (원래 회차 값을 그대로 씀)
  };
  if (round) Object.assign(round, fields);
  else {
    round = tagRoundForScope({ id: uid(), ...fields });
    if (mine.length) round.session = Math.max(1, ...mine.map(r => r.session || 1)) + 1;
    state.rounds.push(round);
  }
  saveState();
  // 시험지 파일(PDF)도 서버에 올려 둠 — 채점 입력·시험지 탭에서 볼 수 있게
  const dataUrl = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(res.blob); });
  const up = await window.KMMS.uploadExam(round, { name: `오답모음_${student.name}_${week}.pdf`, dataUrl });
  round.mainInfoTried = round.examPath || 'collect'; round.diffRepairTried = round.examPath || 'collect';
  saveState();
  try { renderRounds(); populateSelects(); } catch (e) {}
  if (!up) throw new Error('시험지 파일을 올리지 못했어요 (회차는 만들어졌어요)');
  return { round, updated };
}
// 오답 모음 시험지에서 틀린 문제로 재시험지 만들기: 처음 나간 문제가 재시험지(유사) 문제였으면 원래 문제(본시험지)로, 본시험지 문제였으면 재시험지 문제로
// 원래 번호 순서를 지키면서 같은 회차·같은 종류가 이어지는 문항끼리 한 묶음으로
async function buildCollectRetest(round, student, wrong) {
  const groups = [];
  [...wrong].map(Number).sort((a, b) => a - b).forEach(n => {
    const it = round.collect[n - 1];
    if (!it) return;
    const src = state.rounds.find(r => r.id === it.r);
    if (!src) return;
    const want = it.k === 'main' ? 'retest' : 'main';
    const kind = want === 'main' ? (src.examPath ? 'main' : src.retestPath ? 'retest' : '') : (src.retestPath ? 'retest' : src.examPath ? 'main' : '');
    if (!kind) return;
    const last = groups[groups.length - 1];
    if (last && last.src.id === src.id && last.kind === kind && last.nums[last.nums.length - 1] < it.q) last.nums.push(it.q);
    else groups.push({ src, kind, nums: [it.q] });
  });
  if (!groups.length) throw new Error('원래 시험지 파일을 찾지 못했어요.');
  const sources = [];
  for (const g of groups) {
    const buf = await window.KMMS.fetchBuf(g.kind === 'main' ? g.src.examPath : g.src.retestPath);
    const ans = g.kind === 'retest' && g.src.retestAnsPath ? await window.KMMS.fetchBuf(g.src.retestAnsPath) : null;
    sources.push({ paperBuf: g.kind === 'retest' ? buf.slice(0) : null, mainBuf: g.kind === 'main' ? buf.slice(0) : null, ansBuf: ans ? ans.slice(0) : null, nums: g.nums, label: roundLabel(g.src) });
  }
  return window.RETEST.build({ sources, title: `${round.grade || ''} ${roundLabel(round)} 오답 모음 재시험`.trim(), studentName: student.name, dateText: todayText(), workLines: retestWorkLines(student, round) });
}
document.addEventListener('DOMContentLoaded', () => {
  const s = document.getElementById('colStudent');
  if (!s) return;
  document.getElementById('colTeacher').addEventListener('change', e => {
    colTeacherPick = e.target.value;
    document.getElementById('colFrom').value = ''; document.getElementById('colTo').value = ''; document.getElementById('colPrintWrap').innerHTML = '';
    populateCollectCard();
  });
  s.addEventListener('change', () => { document.getElementById('colFrom').value = ''; document.getElementById('colTo').value = ''; document.getElementById('colPrintWrap').innerHTML = ''; populateCollectCard(); });
  ['colFrom', 'colTo'].forEach(id => document.getElementById(id).addEventListener('change', () => { document.getElementById('colPrintWrap').innerHTML = ''; updateCollectInfo(); }));
  document.getElementById('colBuildBtn').addEventListener('click', buildCollect);
  document.getElementById('colQList').addEventListener('click', e => {
    const sid = document.getElementById('colStudent').value;
    if (!sid) return;
    if (e.target.closest('[data-col-build]')) { const bb = document.getElementById('colBuildBtn'); if (!bb.disabled) { bb.scrollIntoView({ block: 'center' }); buildCollect(); } return; }
    const all = e.target.closest('[data-col-all]'), chip = e.target.closest('[data-col-q]');
    if (all) {
      collectItemsFor(sid).filter(x => colUsable(x.round)).forEach(x => x.result.wrong.forEach(q => {
        const k = colKey(sid, x.round.id, q);
        if (all.dataset.colAll === '1') colExcluded.delete(k); else colExcluded.add(k);
      }));
    } else if (chip) {
      const k = colKey(sid, chip.dataset.colR, Number(chip.dataset.colQ));
      if (colExcluded.has(k)) colExcluded.delete(k); else colExcluded.add(k);
    } else return;
    saveColExcluded();
    document.getElementById('colPrintWrap').innerHTML = '';
    updateCollectInfo();
  });
  document.getElementById('colQList').addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-col-q]')) { e.preventDefault(); e.target.closest('[data-col-q]').click(); }
  });
  const modeWrap = document.getElementById('colModeWrap');
  const paintMode = () => modeWrap.querySelectorAll('[data-col-mode]').forEach(b => b.classList.toggle('active', b.dataset.colMode === colMode));
  paintMode();
  modeWrap.addEventListener('click', e => {
    const b = e.target.closest('[data-col-mode]');
    if (!b) return;
    colMode = b.dataset.colMode;
    try { localStorage.setItem('kmms_col_mode', colMode); } catch (err) {}
    paintMode();
    document.getElementById('colPrintWrap').innerHTML = '';
    updateCollectInfo();
  });
});

/* ===== 재시험 탭 왼쪽: 시험지(학년)별 오답 순위 — 가장 많이 틀린 문항 번호를 오답 인원수 순으로, 가로막대 + 오답률 ===== */
// 오답 순위에서 문항을 누르면 그 문제를 바로 보여줌 (올라가 있는 본시험지 PDF에서 뽑음, 없으면 재시험지, 둘 다 없으면 유형 이름만)
async function showRankProblem(round, q, n, pct, N) {
  closeWsModal();
  const t = typeForQuestion(round, q);
  const ov = document.createElement('div');
  ov.id = 'wsModal'; ov.className = 'ws-modal';
  ov.innerHTML = `<div class="ws-modal-box rk-modal"><h3>${escapeHtml(roundLabel(round))} · ${q}번</h3>
    <div class="field-hint">오답 ${n}명 / ${N}명 (${pct}%)${t ? ' · ' + escapeHtml(t.name) + (t.unit ? ' · ' + escapeHtml(t.unit) : '') : ''}</div>
    <div id="rkProblem" class="rk-problem"><span class="field-hint">문제를 불러오는 중…</span></div>
    <div class="ws-modal-btns"><button type="button" class="btn ghost" id="wsModalCancel">닫기</button></div></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('#wsModalCancel')) closeWsModal(); });
  const box = () => document.getElementById('rkProblem');
  const path = round.examPath || round.retestPath;
  if (!path || !(window.KMMS && window.KMMS.ready && window.RETEST)) { box().innerHTML = '<div class="field-hint">시험지 파일이 올라가 있고 로그인한 상태에서 문제가 보여요.</div>'; return; }
  try {
    const buf = await window.KMMS.fetchBuf(path);
    const cv = await window.RETEST.renderProblem(buf.slice(0), q);
    if (!document.getElementById('rkProblem')) return;
    if (!cv) { box().innerHTML = '<div class="field-hint">시험지 파일에서 이 번호의 문제를 찾지 못했어요.</div>'; return; }
    box().innerHTML = '';
    const img = new Image(); img.src = cv.toDataURL('image/jpeg', 0.9); img.alt = `${q}번 문제`; img.style.cssText = 'max-width:100%;height:auto;display:block;border:1px solid var(--line);';
    box().appendChild(img);
    if (!round.examPath) box().insertAdjacentHTML('beforeend', '<div class="field-hint">본시험지 파일이 없어 재시험지(유사 문제)를 보여줘요.</div>');
  } catch (e) {
    console.warn(e);
    if (box()) box().innerHTML = `<div class="field-hint">문제를 불러오지 못했어요: ${escapeHtml(e.message || String(e))}</div>`;
  }
}
let rkShowAll = false;
function renderRetestRank() {
  const card = document.getElementById('retestRankCard');
  if (!card) return;
  const gSel = document.getElementById('rkGrade'), rSel = document.getElementById('rkRound'), body = document.getElementById('rkBody');
  const mineWrap = document.getElementById('rkMineWrap'), mineBox = document.getElementById('rkMine');
  const order = ['초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];
  const rounds = scopedRounds().filter(r => !r.individual && r.grade);
  const grades = [...new Set(rounds.map(r => r.grade))].sort((x, y) => order.indexOf(x) - order.indexOf(y));
  if (!grades.length) { body.innerHTML = '<div class="empty-state">등록된 시험지가 없어요.</div>'; gSel.innerHTML = ''; rSel.innerHTML = ''; return; }
  // 처음에는 지금 재시험 채점 중인 회차의 학년을, 그 뒤에는 고른 값을 유지
  const prevG = gSel.value, prevR = rSel.value;
  const cur = typeof currentRetestRound === 'function' ? currentRetestRound() : null;
  gSel.innerHTML = grades.map(g => `<option value="${g}">${g}</option>`).join('');
  gSel.value = grades.includes(prevG) ? prevG : (cur && grades.includes(cur.grade) ? cur.grade : grades[grades.length - 1]);
  const list = rounds.filter(r => r.grade === gSel.value).sort((x, y) => y.date.localeCompare(x.date));
  rSel.innerHTML = '<option value="__range">주차 범위로 전체 보기</option>' + list.map(r => `<option value="${r.id}">${escapeHtml(roundLabel(r))} · ${shortDate(r.date)}${r.title ? ' · ' + escapeHtml(r.title.length > 18 ? r.title.slice(0, 18) + '…' : r.title) : ''}</option>`).join('');
  // 처음 열 때는 "이번 주" 주차의 시험지가 우선 지정됨 (없으면 지금 재시험 채점 중인 시험지 → 가장 최근 시험지)
  const thisWeekRound = list.find(r => roundWeekLabel(r) === currentWeekLabel() && (r.date || '').slice(0, 4) === currentWeekYear());
  rSel.value = prevR === '__range' ? '__range' : list.some(r => r.id === prevR) ? prevR : (thisWeekRound ? thisWeekRound.id : (cur && list.some(r => r.id === cur.id) ? cur.id : (list[0] ? list[0].id : '')));
  const isRange = rSel.value === '__range';
  const round = isRange ? list[0] : list.find(r => r.id === rSel.value);
  // 주차 범위 선택칸: 이 학년 시험지가 있는 주차들
  const fSel = document.getElementById('rkFrom'), tSel = document.getElementById('rkTo'), rangeWrap = document.getElementById('rkRangeWrap');
  rangeWrap.style.display = isRange ? '' : 'none';
  const wmap = weekStartMap();
  const weeks = [...new Map(list.map(r => [roundWeekKey(r), { d: roundWeekDate(r, wmap), label: roundWeekLabel(r) }])).values()].sort((x, y) => x.d.localeCompare(y.d));
  const prevF = fSel.value, prevT = tSel.value;
  const wopts = weeks.map(w => `<option value="${w.d}">${escapeHtml(w.label)} (${shortDate(w.d)})</option>`).join('');
  fSel.innerHTML = wopts; tSel.innerHTML = wopts;
  // 주차 범위 처음 값: 10-1주차 ~ 최신 주차
  const startWeek = weeks.find(w => weekAtOrAfterStart(w.d.slice(0, 4), w.label));
  fSel.value = weeks.some(w => w.d === prevF) ? prevF : (startWeek ? startWeek.d : (weeks[0] ? weeks[0].d : ''));
  tSel.value = weeks.some(w => w.d === prevT) ? prevT : (weeks.length ? weeks[weeks.length - 1].d : '');
  const teacher = getCurrentTeacher();
  mineWrap.style.display = teacher ? '' : 'none';
  const onlyMine = !!teacher && mineBox.checked;
  if (!round) { body.innerHTML = '<div class="empty-state">이 학년에는 시험지가 없어요.</div>'; return; }
  // "내 학생만"은 전체 권한 선생님(원장 등)이어도 그 선생님이 담당인 학생만 남김 (filterByCurrentTeacher는 전체 권한이면 모두 돌려줘서 쓰지 않음)
  const pool = new Set((onlyMine ? state.students.filter(inStudentScope).filter(s => s.teacher === teacher) : state.students.filter(inStudentScope)).map(s => s.id));
  // 보는 회차들: 한 시험지, 또는 고른 주차 범위 안의 모든 시험지
  let from = fSel.value, to = tSel.value;
  if (from > to) [from, to] = [to, from];
  const targets = isRange ? list.filter(r => { const d = roundWeekDate(r, wmap); return d >= from && d <= to; }) : [round];
  const multi = isRange;
  const rows = [];
  let N = 0, nRounds = 0;
  targets.forEach(rd => {
    const rs = state.results.filter(r => r.roundId === rd.id && pool.has(r.studentId));
    if (!rs.length) return;
    nRounds++; N += rs.length;
    const counts = {};
    rs.forEach(r => new Set(r.wrong).forEach(q => { counts[q] = (counts[q] || 0) + 1; }));
    Object.entries(counts).forEach(([q, n]) => rows.push({ q: Number(q), n, round: rd, N: rs.length }));
  });
  if (!nRounds) { body.innerHTML = `<div class="empty-state">${multi ? '이 범위에는' : '이 시험지는 아직'} 채점 기록이 없어요.</div>`; return; }
  // 오답 인원수 순 (같으면 오답률, 그다음 최근 시험지, 번호 순)
  rows.sort((x, y) => y.n - x.n || (y.n / y.N) - (x.n / x.N) || y.round.date.localeCompare(x.round.date) || x.q - y.q);
  if (!rows.length) { body.innerHTML = `<div class="field-hint">채점 ${N}명 · 틀린 문항이 없어요.</div>`; return; }
  const max = rows[0].n, TOP = 10;
  const shown = rkShowAll ? rows : rows.slice(0, TOP);
  const html = shown.map((row, i) => {
    const t = typeForQuestion(row.round, row.q);
    const pct = Math.round(row.n / row.N * 100);
    return `<div class="rk-row${multi ? ' rk-multi' : ''}" data-rk-i="${i}" data-rk-q="${row.q}" data-rk-n="${row.n}" data-rk-pct="${pct}" title="${multi && row.round.title ? escapeHtml(row.round.title) + ' · ' : ''}${t ? escapeHtml(t.name) + ' — ' : ''}눌러서 문제 보기">
      <span class="rk-rank">${i + 1}</span><span class="rk-q">${multi ? `<small>${escapeHtml(roundLabel(row.round))}</small>` : ''}${row.q}번</span>
      <span class="rk-bar"><i style="width:${Math.max(6, Math.round(row.n / max * 100))}%;${t ? `background:${t.color || TYPE_COLORS[t.idx % TYPE_COLORS.length]};` : ''}"></i></span>
      <span class="rk-n">${row.n}명</span><span class="rk-pct">${pct}%</span></div>`;
  }).join('');
  body.innerHTML = `<div class="field-hint rk-sum">${multi ? `시험지 ${nRounds}개 · ` : ''}채점 ${multi ? '연인원 ' : ''}${N}명 · 오답이 나온 문항 ${rows.length}개 · 오답 인원수 순</div>
    <div class="rk-head${multi ? ' rk-multi' : ''}"><span></span><span>번호</span><span>오답 인원</span><span>인원</span><span>오답률</span></div>${html}
    ${rows.length > TOP ? `<button type="button" class="icon-btn rk-more" id="rkMore">${rkShowAll ? '상위 ' + TOP + '개만 보기' : '전체 ' + rows.length + '개 보기'}</button>` : ''}`;
  body.querySelectorAll('.rk-row').forEach(el => el.addEventListener('click', () => showRankProblem(rows[+el.dataset.rkI].round, +el.dataset.rkQ, +el.dataset.rkN, +el.dataset.rkPct, rows[+el.dataset.rkI].N)));
  const more = document.getElementById('rkMore');
  if (more) more.addEventListener('click', () => { rkShowAll = !rkShowAll; renderRetestRank(); });
}
document.addEventListener('DOMContentLoaded', () => {
  const g = document.getElementById('rkGrade'), r = document.getElementById('rkRound'), m = document.getElementById('rkMine');
  if (g) g.addEventListener('change', () => { document.getElementById('rkRound').value = ''; rkShowAll = false; renderRetestRank(); });
  if (r) r.addEventListener('change', () => { rkShowAll = false; renderRetestRank(); });
  const rkTitle = document.querySelector('#retestRankCard h2');
  if (rkTitle) rkTitle.addEventListener('click', () => document.getElementById('retestRankCard').classList.toggle('rk-open'));
  ['rkFrom', 'rkTo'].forEach(id => { const e = document.getElementById(id); if (e) e.addEventListener('change', () => { rkShowAll = false; renderRetestRank(); }); });
  if (m) m.addEventListener('change', renderRetestRank);
});

function renderRetestTab() {
  populateRetestRangeSel();
  populateRetestStudentSelect();
  populateRetestRoundSelect();
  renderRetestGrid();
  renderRetestList();
  try { renderRetestRank(); } catch (e) { console.warn(e); }
  try { populateCollectCard(); } catch (e) { console.warn(e); }
}

// 재시험 탭: "재시험 결과 저장" 바로 옆에 — 이 학생이 본시험지에서 틀린 문제만 재시험지에서 뽑아 만든 PDF를 바로 출력/저장
let rtTabSeq = 0, rtTabTimer = null, rtTabUrl = "";
function renderRetestTabPdf() {
  const wrap = document.getElementById('retestPrintWrap');
  if (!wrap) return;
  clearTimeout(rtTabTimer);
  const seq = ++rtTabSeq;
  const round = currentRetestRound(), student = currentRetestStudent();
  const result = round && student ? state.results.find(r => r.studentId === student.id && r.roundId === round.id) : null;
  const wrong = result ? [...result.wrong].sort((x, y) => x - y) : [];
  if (!wrong.length) { wrap.innerHTML = ''; return; }
  const can = window.KMMS && !window.KMMS.demo;
  if (!round.collect && !round.retestPath && mergeRetestOnlyInto(round)) { saveState(); renderRounds(); }
  if (!round.collect && !round.retestPath) {
    wrap.innerHTML = `<span class="field-hint">이 회차는 재시험지가 없어요. ${can ? `<button type="button" class="icon-btn" data-exam-upload="${round.id}" data-kind="retest">재시험지 올리기</button>` : ''}</span>`;
    return;
  }
  if (!(window.KMMS && window.KMMS.ready && window.RETEST)) { wrap.innerHTML = ''; return; }
  const key = `${round.id}|${student.id}|${wrong.join(',')}|${round.retestPath}|${round.retestAnsPath || ''}|tab`;
  if (retestGenLast && retestGenLast.key === key && retestGenLast.tabHtml) { wrap.innerHTML = retestGenLast.tabHtml; wrap._rtLast = retestGenLast; return; }
  wrap.innerHTML = '<span class="field-hint">재시험지를 만드는 중…</span>';
  rtTabTimer = setTimeout(async () => {
    try {
      const paperBuf = round.collect ? null : await window.KMMS.fetchBuf(round.retestPath);
      const ansBuf = !round.collect && round.retestAnsPath ? await window.KMMS.fetchBuf(round.retestAnsPath) : null;
      const res = round.collect ? await buildCollectRetest(round, student, wrong) : await window.RETEST.build({ paperBuf: paperBuf.slice(0), ansBuf: ansBuf ? ansBuf.slice(0) : null, nums: wrong, title: `${round.grade || ''} ${roundLabel(round)}`.trim(), studentName: student.name, dateText: todayText(), workLines: retestWorkLines(student, round) });
      if (seq !== rtTabSeq) return;
      if (rtTabUrl) URL.revokeObjectURL(rtTabUrl);
      rtTabUrl = URL.createObjectURL(res.blob);
      const miss = (res.missing && res.missing.length ? ` <span class="field-hint" style="color:#c0392b;">못 찾은 번호: ${res.missing.join(', ')}</span>` : '') + `<div style="flex-basis:100%">${round.collect ? COLLECT_RETEST_NOTE : retestSourceLine(round, student) + retestGradeWarn(round, student) + await retestContentWarn(round, paperBuf)}</div>`;
      const html = `<button type="button" class="btn" data-rt-print="all">재시험지 출력</button>${res.answerPages ? ' <button type="button" class="btn ghost" data-rt-print="ans">빠른정답만</button>' : ''} <a class="btn ghost" href="${rtTabUrl}" download="재시험_${escapeHtml(student.name)}_${roundLabel(round)}.pdf">PDF 저장</a> <span class="field-hint rt-status">A4 · 문제 ${res.problemPages}쪽 먼저, 이어서 빠른정답 ${res.answerPages}장</span>${miss}<div style="flex-basis:100%">${AUTOPRINT_HINT}</div>`;
      retestGenLast = { res, student, round, key, tabHtml: html };
      wrap._rtLast = retestGenLast;
      wrap.innerHTML = html;
    } catch (e) {
      console.warn('retest tab pdf failed', e);
      if (seq === rtTabSeq) wrap.innerHTML = `<span class="field-hint">재시험지를 만들지 못했어요: ${escapeHtml(e.message || String(e))}</span>`;
    }
  }, 300);
}

function renderRetestGrid() {
  renderRetestTabPdf();
  const wrap = document.getElementById('retestGridWrap');
  const round = currentRetestRound();
  const student = currentRetestStudent();
  if (!round || !student) { wrap.innerHTML = '<div class="empty-state">회차와 학생을 선택하세요.</div>'; updateRetestSummary(); return; }
  const result = state.results.find(r => r.studentId === student.id && r.roundId === round.id);
  const originalWrong = result ? [...result.wrong].sort((a, b) => a - b) : [];
  if (!originalWrong.length) { wrap.innerHTML = '<div class="empty-state">이 학생은 이 회차에 틀린 문항이 없어요.</div>'; updateRetestSummary(); return; }
  // 채점 입력과 똑같이, 이미 채점해둔 재시험 기록이 있으면 그 틀린 번호가 다시 봐도 그대로 눌려있게 불러옴
  const existingRetest = state.retests.find(rt => rt.studentId === student.id && rt.roundId === round.id);
  const stillWrongSet = new Set(existingRetest ? existingRetest.stillWrong : []);
  const legend = round.types.map((t, i) => `<span class="legend-item"><span class="type-swatch" style="background:${TYPE_COLORS[i % TYPE_COLORS.length]}"></span>${escapeHtml(t.name)}</span>`).join('');
  // 재시험지는 오답 문항만 다시 1번부터 순서대로 인쇄되므로, 버튼도 그 순서(1,2,3…)로 크게 보여주고
  // 원본 시험지 문항 번호는 괄호 안에 작게만 곁들임 — 채점할 때 재시험지에 적힌 번호를 그대로 누르면 됨
  const btns = originalWrong.map((q, i) => {
    const t = typeForQuestion(round, q);
    const style = t ? `box-shadow: inset 3px 0 0 ${t.color};` : '';
    return `<button type="button" class="qbtn qbtn-retest${stillWrongSet.has(q) ? ' wrong' : ''}" style="${style}" data-q="${q}" data-idx="${i + 1}">${i + 1}<span class="qbtn-orig">(${q})</span></button>`;
  }).join('');
  wrap.innerHTML = `<p class="card-sub" style="margin-top:10px;">원래 오답 ${originalWrong.length}문항 · 번호는 재시험지에 적힌 순서(1,2,3…)예요 — 괄호 안 작은 숫자가 원본 문항 번호. 재시험에서도 틀린 문항만 클릭하세요 (기본값: 전부 정답)</p><div class="score-grid">${btns}</div><div class="type-legend">${legend}</div>`;
  // "재시험 결과 저장" 버튼을 안 눌러도, 번호 하나 클릭할 때마다 바로바로 저장함(채점 입력과 동일한 방식)
  wrap.querySelectorAll('.qbtn').forEach(b => b.addEventListener('click', () => {
    b.classList.toggle('wrong');
    updateRetestSummary();
    saveCurrentRetest(true);
  }));
  updateRetestSummary();
}

function updateRetestSummary() {
  const total = document.querySelectorAll('#retestGridWrap .qbtn').length;
  const stillWrong = document.querySelectorAll('#retestGridWrap .qbtn.wrong').length;
  const summary = document.getElementById('retestSummary');
  if (!total) { summary.textContent = ''; return; }
  const corrected = total - stillWrong;
  summary.textContent = `정답 전환 ${corrected} / ${total} (${Math.round((corrected / total) * 100)}%)`;
}

// 재시험 탭의 "OO부터 OO까지" — 재시험 현황만 따로 기간을 정함 (채점 입력 탭의 기간과는 별개).
// 선택값은 다시 그려도 유지되고, 기본값은 전체 기간임
function populateRetestRangeSel() {
  const fromSel = document.getElementById('retestFromSel'), toSel = document.getElementById('retestToSel');
  if (!fromSel || !toSel) return;
  const wr = weekRangeOptions(), dates = wr.dates;
  const prevFrom = fromSel.value, prevTo = toSel.value;
  const opts = wr.html || '<option value="">회차가 없어요</option>';
  fromSel.innerHTML = opts; toSel.innerHTML = opts;
  fromSel.value = dates.includes(prevFrom) ? prevFrom : (defaultFromWeekDate(wr) || dates[0] || '');   // 처음엔 10-1주차 ~ 최신 주차
  toSel.value = dates.includes(prevTo) ? prevTo : (dates[dates.length - 1] || '');
}

// 학생별 재시험 채점 현황 — 고른 기간 안에서 원 시험에 오답이 있는(=재시험 대상) 회차마다
// 재시험을 쳤는지(정답 전환 몇 문항) / 아직인지(미실시)를 학생별로 묶어 보여줌. 학생은 반 순서대로 묶음
function renderRetestList() {
  const wrap = document.getElementById('retestListWrap');
  if (!wrap) return;
  if (!state.studentMemoRetest) state.studentMemoRetest = {};
  const fromRaw = document.getElementById('retestFromSel')?.value || '';
  const toRaw = document.getElementById('retestToSel')?.value || '';
  const rs = fromRaw && toRaw && fromRaw > toRaw ? toRaw : fromRaw;
  const re = fromRaw && toRaw && fromRaw > toRaw ? fromRaw : toRaw;
  const inRange = date => !rs || !re || (date >= rs && date <= re);
  const wmap = weekStartMap();

  const currentTeacher = getCurrentTeacher();
  const students = state.students.filter(inStudentScope)
    .filter(s => !currentTeacher || hasAllAccess() || s.teacher === currentTeacher)
    .sort((a, b) => (a.teacher === currentTeacher ? 0 : 1) - (b.teacher === currentTeacher ? 0 : 1) || classSortKey(a.class) - classSortKey(b.class) || (a.class || '').localeCompare(b.class || '') || a.name.localeCompare(b.name, 'ko'));   // 내 학생이 맨 위

  // 학생별 재시험 대상 회차 (기간 안, 오답이 있는 것만) — 최신 회차가 위
  const info = students.map(s => {
    const items = state.results
      .filter(r => r.studentId === s.id && r.wrong.length)
      .map(r => ({ result: r, round: state.rounds.find(x => x.id === r.roundId) }))
      .filter(x => x.round && inRange(roundWeekDate(x.round, wmap)))
      .map(x => ({ ...x, rt: state.retests.find(t => t.studentId === s.id && t.roundId === x.round.id) }))
      .sort((a, b) => b.round.date.localeCompare(a.round.date));
    return { s, items, done: items.filter(x => x.rt).length };
  }).filter(x => x.items.length);

  const sum = document.getElementById('retestStatusSum');
  const totalItems = info.reduce((n, x) => n + x.items.length, 0), totalDone = info.reduce((n, x) => n + x.done, 0);
  if (sum) sum.textContent = info.length ? `재시험 대상 ${info.length}명 · ${totalItems}건 중 ${totalDone}건 완료, ${totalItems - totalDone}건 미실시` : '';
  if (!info.length) { wrap.innerHTML = '<div class="empty-state">이 기간엔 재시험 대상(오답이 있는 채점 기록)이 없어요.</div>'; return; }

  const pending = info.filter(x => x.done < x.items.length), allDone = info.filter(x => x.done === x.items.length);
  const roster = `<div class="reset-roster-bar">
    <div class="reset-roster-group todo"><b>재시험 남음 ${pending.length}명</b><span>${pending.length ? pending.map(x => escapeHtml(x.s.name) + `(${x.items.length - x.done})`).join(', ') : '없음'}</span></div>
    <div class="reset-roster-group done"><b>모두 완료 ${allDone.length}명</b><span>${allDone.length ? allDone.map(x => escapeHtml(x.s.name)).join(', ') : '없음'}</span></div>
  </div>`;

  const card = x => {
    const rows = x.items.map(({ result, round, rt }) => {
      const label = `${escapeHtml(round.grade || '')} ${roundLabel(round)}${roundTopicHint(round)}`;
      const orig = result.wrong.length;
      if (!rt) return `<tr><td>${label}</td><td>${shortDate(round.date)}</td><td><span class="ws-badge ws-no">미실시</span> <span class="field-hint">오답 ${orig}개</span></td><td class="row-actions"><button class="icon-btn" data-rt-go="${x.s.id}" data-round="${round.id}">채점하기</button></td></tr>`;
      const corrected = orig - rt.stillWrong.length, pct = orig ? Math.round(corrected / orig * 100) : 0;
      const sw = rt.stillWrong.length ? `아직 틀림: ${escapeHtml(rangeToString(rt.stillWrong))}` : '전부 정답 전환';
      return `<tr><td>${label}</td><td>${shortDate(rt.date)} 재시험</td><td class="tnum"><span class="ws-badge ws-ok">완료</span> ${corrected} / ${orig} (${pct}%)<br><span class="field-hint">${sw}</span></td><td class="row-actions"><button class="icon-btn" data-rt-go="${x.s.id}" data-round="${round.id}">수정</button><button class="icon-btn" data-del-retest="${rt.id}">삭제</button></td></tr>`;
    }).join('');
    const memo = state.studentMemoRetest[x.s.id] || '';
    return `<details class="manual-fallback${x.done === x.items.length ? ' is-done' : ''}">
      <summary>
        <span class="reset-summary-text">${x.done === x.items.length ? '✅ ' : ''}${escapeHtml(x.s.name)}${x.s.grade ? ' · ' + escapeHtml(x.s.grade) : ''} (재시험 ${x.done} / ${x.items.length}건)</span>
        <input type="text" class="student-memo no-print" data-memo="${x.s.id}" placeholder="메모 한 줄" maxlength="60" value="${escapeHtml(memo)}">
      </summary>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>회차</th><th>날짜</th><th>재시험 결과</th><th>관리</th></tr></thead><tbody>${rows}</tbody></table></div>
    </details>`;
  };

  const groups = [];
  info.forEach(x => {
    const cls = x.s.class || '(반 미지정)';
    let g = groups.find(g => g.cls === cls);
    if (!g) { g = { cls, list: [] }; groups.push(g); }
    g.list.push(x);
  });
  wrap.innerHTML = roster + groups.map(g => `<div class="reset-class-group"><h3 class="reset-class-title">${escapeHtml(g.cls)}</h3>${g.list.map(card).join('')}</div>`).join('');

  wrap.querySelectorAll('[data-del-retest]').forEach(b => b.addEventListener('click', () => {
    if (!confirm('이 재시험 기록을 삭제할까요?')) return;
    state.retests = state.retests.filter(rt => rt.id !== b.dataset.delRetest);
    saveState(); renderRetestList(); renderRetestGrid();
    toast('삭제했어요.');
  }));
  // "채점하기/수정" — 위 재시험 채점 칸에 그 학생·회차를 바로 맞춰줌
  wrap.querySelectorAll('[data-rt-go]').forEach(b => b.addEventListener('click', () => {
    const ss = document.getElementById('retestStudentSel');
    ss.value = b.dataset.rtGo;
    populateRetestRoundSelect();
    document.getElementById('retestRoundSel').value = b.dataset.round;
    renderRetestGrid();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));

  // 채점입력 탭의 메모(state.studentMemo)와는 별도 데이터(state.studentMemoRetest) — 재시험 탭 메모는 독립적으로 관리됨
  wrap.querySelectorAll('.student-memo').forEach(inp => {
    inp.addEventListener('click', e => e.stopPropagation());
    inp.addEventListener('input', () => {
      state.studentMemoRetest[inp.dataset.memo] = inp.value;
      saveState();
    });
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      inp.blur();
    });
  });
}
document.addEventListener('DOMContentLoaded', () => {
  ['retestFromSel', 'retestToSel'].forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener('change', renderRetestList); });
});

// 재시험 결과 저장 — "재시험 결과 저장" 버튼과 빠른입력 Enter 저장이 공용으로 씀.
// 같은 학생 · 같은 회차 기록이 이미 있으면 새로 쌓지 않고 그 기록을 덮어씀(중복 방지)
function saveCurrentRetest(silent) {
  const round = currentRetestRound(), student = currentRetestStudent();
  if (!round || !student) { if (!silent) toast('회차와 학생을 선택해주세요.'); return false; }
  const stillWrong = [...new Set(Array.from(document.querySelectorAll('#retestGridWrap .qbtn.wrong')).map(b => parseInt(b.dataset.q, 10)))];
  const date = new Date().toISOString().slice(0, 10);
  const existing = state.retests.find(rt => rt.studentId === student.id && rt.roundId === round.id);
  if (existing) { existing.date = date; existing.stillWrong = stillWrong; }
  else state.retests.push({ id: uid(), studentId: student.id, roundId: round.id, date, stillWrong });
  saveState();
  renderRetestList();
  if (!silent) toast(`${student.name} 학생의 재시험 결과를 저장했어요.`);
  return true;
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('retestStudentSel').addEventListener('change', () => { populateRetestRoundSelect(); renderRetestGrid(); });
  document.getElementById('retestRoundSel').addEventListener('change', renderRetestGrid);
  document.getElementById('saveRetestBtn').addEventListener('click', () => saveCurrentRetest());

  // 여전히 틀린 문항 번호를 쓰고 Enter를 누르면 바로 그 문항을 체크하고 즉시 저장함
  // 버튼이 재시험지 순서(1,2,3…)로 표시되므로, 여기 입력하는 번호도 원본 문항 번호가 아니라 그 순서 번호(data-idx)임
  document.getElementById('retestQuickWrongInput').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const round = currentRetestRound(), student = currentRetestStudent();
    if (!round || !student) { toast('회차와 학생을 먼저 선택해주세요.'); return; }
    const nums = parseRange(e.target.value);
    if (!nums.length) { e.target.value = ''; return; }
    let unknown = [];
    nums.forEach(idx => {
      const btn = document.querySelector(`#retestGridWrap .qbtn[data-idx="${idx}"]`);
      if (btn) btn.classList.add('wrong');
      else unknown.push(idx);
    });
    e.target.value = '';
    updateRetestSummary();
    saveCurrentRetest(true);
    if (unknown.length) toast(`${unknown.join(',')}번은 재시험지 문항 번호 범위를 벗어나서 반영 안 됐어요.`);
  });
});

/* ================= 리포트 ================= */

function gradeTier(pct) {
  let tier;
  if (pct >= 90) tier = { n: 1, label: '1등급' };
  else if (pct >= 80) tier = { n: 2, label: '2등급' };
  else if (pct >= 70) tier = { n: 3, label: '3등급' };
  else if (pct >= 50) tier = { n: 4, label: '4등급' };
  else tier = { n: 5, label: '5등급' };
  // 등급 경계(90/80/70/50%) 앞뒤 3%p 안이면 한 등급으로 딱 잘라 말하기 어려우니 "1~2등급"처럼 범위로 표시
  const boundary = [[90, 1], [80, 2], [70, 3], [50, 4]].find(([b]) => pct >= b - 3 && pct < b + 3);
  if (boundary) tier.label = `${boundary[1]}~${boundary[1] + 1}등급`;
  return tier;
}

// 선생님이 예상 등급을 직접 수정해둔 게 있으면 그걸 우선 사용
function displayGradeTier(studentId, pct) {
  const override = state.gradeOverrides[studentId];
  // 수정값은 숫자(예: 2) 또는 범위 문자열(예: "1-2")로 저장됨 — 범위는 "1~2등급"으로 표시
  if (override) return { n: override, label: `${String(override).replace('-', '~')}등급` };
  return gradeTier(pct);
}

// 보고서에 데일리테스트를 넣을지 (보고서 탭의 "데일리테스트 포함" 체크 — 이 컴퓨터에 기억, 기본은 빼기)
const REPORT_DAILY_KEY = 'kmms_report_daily';
function reportIncludeDaily() { try { return localStorage.getItem(REPORT_DAILY_KEY) === '1'; } catch (e) { return false; } }
document.addEventListener('DOMContentLoaded', () => {
  const cb = document.getElementById('reportDailyToggle');
  if (!cb) return;
  cb.checked = reportIncludeDaily();
  cb.addEventListener('change', () => {
    try { localStorage.setItem(REPORT_DAILY_KEY, cb.checked ? '1' : '0'); } catch (e) {}
    // 기간 끝이 마지막 회차였으면, 데일리를 넣거나 뺀 뒤에도 끝을 새 마지막 회차로 맞춤 (안 그러면 그 뒤의 데일리가 기간 밖이라 안 들어감)
    const toSel = document.getElementById('reportToSel');
    const wasLast = toSel && toSel.options.length && toSel.selectedIndex === toSel.options.length - 1;
    renderReportTab();
    if (wasLast && toSel.options.length && toSel.selectedIndex !== toSel.options.length - 1) { toSel.selectedIndex = toSel.options.length - 1; renderReportTab(); }
  });
});
// 학생이 실제로 채점 기록을 가진 회차만, 날짜순으로 반환 (리포트 기간 선택 드롭다운에 사용)
function studentScoredRounds(studentId) {
  if (studentId === EXAMPLE_STUDENT_ID) {
    return EXAMPLE_ROUNDS.map(r => ({ round: r, label: roundLabel(r), result: EXAMPLE_RESULTS.find(x => x.roundId === r.id) }));
  }
  // 데일리테스트 화면의 보고서는 데일리테스트만, 그 밖(캐치유테스트 등)은 "데일리테스트 포함"을 체크했을 때만 데일리 회차도 넣음
  const dailyView = appScope() === 'elem';
  const keep = r => dailyView ? isDailyRound(r) : (!isDailyRound(r) || reportIncludeDaily());
  const ascRounds = [...state.rounds].filter(keep).sort((a, b) => a.date.localeCompare(b.date) || (a.session || 0) - (b.session || 0));
  const student = state.students.find(s => s.id === studentId);
  const list = ascRounds
    .map(r => ({ round: r, label: isDailyRound(r) ? (dailyView ? '' : '데일리 ') + shortDate(r.date) : roundLabel(r), date: r.date, result: state.results.find(x => x.studentId === studentId && x.roundId === r.id) }))
    .filter(x => x.result);
  // 입학테스트 학생은 시험지 회차에 적힌 날짜(9/30 같은 고정값)가 아니라 실제로 시험 보고 채점한 날로 보여줌
  if (isEntranceStudent(student)) {
    list.forEach(x => { x.date = entranceTestDate(x.result); const d = new Date(x.date + 'T00:00:00'); x.label = `${d.getMonth() + 1}/${d.getDate()}`; });
    list.sort((a, b) => a.date.localeCompare(b.date));
  }
  return list;
}
// 입학테스트 학생이 시험 본 날: 채점 기록에 적힌 날짜(at), 없으면 보고서 출력일
function entranceTestDate(result) { return (result && /^\d{4}-\d{2}-\d{2}$/.test(result.at || '')) ? result.at : printDateISO(); }

function computeStudentReport(studentId, fromRoundId, toRoundId, excludedIds) {
  const student = studentId === EXAMPLE_STUDENT_ID ? EXAMPLE_STUDENT : state.students.find(s => s.id === studentId);
  if (!student) return null;
  const withResult = studentScoredRounds(studentId);
  let fromIdx = fromRoundId ? withResult.findIndex(x => x.round.id === fromRoundId) : 0;
  let toIdx = toRoundId ? withResult.findIndex(x => x.round.id === toRoundId) : withResult.length - 1;
  if (fromIdx === -1) fromIdx = 0;
  if (toIdx === -1) toIdx = withResult.length - 1;
  if (fromIdx > toIdx) { const t = fromIdx; fromIdx = toIdx; toIdx = t; }
  // 기간 안에서 선생님이 체크를 끈 회차는 보고서 계산에서 뺌 (채점 기록 자체는 그대로 둠)
  const windowed = withResult.slice(fromIdx, toIdx + 1).filter(x => !(excludedIds && excludedIds.has(x.round.id)));
  const roundIds = windowed.map(x => x.round.id);

  const points = windowed.map(x => {
    const wrongSet = new Set(x.result.wrong);
    const correct = x.round.total - wrongSet.size;
    const pct = x.round.total ? Math.round((correct / x.round.total) * 100) : 0;
    return { label: isEntranceStudent(student) ? '입학테스트' : x.label, date: shortDate(x.date || x.round.date), pct, correct, total: x.round.total, roundId: x.round.id };
  });

  // 유형명이 아니라 중단원 기준으로 묶음 (typeGroupKey) — 유형명 그대로 묶으면 주차마다 이름이 조금씩
  // 달라 붙어서 너무 잘게 쪼개지고, 대단원까지만 묶으면 반대로 너무 뭉뚱그려져서 중단원 단위로 묶음
  // 캐치유테스트 보고서는 회차가 여러 개라 3단계(세부 개념)까지 나누면 유형이 너무 많아짐 → 소단원(대단원 - 중단원
  // 2단계, typeGroupKey) 단위로 묶어서 보여줌. 입학테스트는 시험지 한 장이라 지금처럼 세부 개념까지 나눔
  const reportKey = isEntranceStudent(student) ? typeDetailKey : typeGroupKey;
  const reportLabel = isEntranceStudent(student) ? typeDetailLabel : typeGroupLabel;
  const groupKeys = [];
  // 각 묶음이 교육과정의 몇 학년 몇 학기 몇 단원(중단원)인지 (curriculum.js) + 가장 앞 문항 번호(같은 중단원 안 순서용)
  const keyCur = {}, keyMinQ = {};
  windowed.forEach(x => x.round.types.forEach(t => {
    const key = reportKey(t);
    if (!groupKeys.includes(key)) groupKeys.push(key);
    if (!(key in keyCur)) keyCur[key] = curInfoForRoundType(x.round, t);
    const mq = Math.min(...(t.questions || []).map(Number).filter(n => !isNaN(n)));
    if (isFinite(mq) && !(keyMinQ[key] <= mq)) keyMinQ[key] = mq;
  }));
  // 항상 "단원 순서대로" 보이도록 정렬 — 대단원이 먼저 기준이 되고(같은 대단원끼리는 반드시 붙어서 나오고),
  // 그 안에서는 중단원이 교육과정상 처음 나간 날짜 순. 복습 주차에 새 소단원이 섞여 들어와도 순서가 안 흔들림
  const majorOrder = buildUnitOrderMap(t => t.unit ? t.unit.split(' - ')[0].trim() : null);
  const typeOrder = buildUnitOrderMap(reportKey);
  groupKeys.sort((a, b) => {
    const majorCmp = (majorOrder[a.split(' - ')[0]] || '9999').localeCompare(majorOrder[b.split(' - ')[0]] || '9999');
    if (majorCmp !== 0) return majorCmp;
    return (typeOrder[a] || '9999').localeCompare(typeOrder[b] || '9999');
  });
  // 교육과정 순서(학년·학기 → 단원 → 중단원)로 다시 정렬. 같은 중단원 안에서는 입학테스트는 문항 번호 순, 나머지는 위 순서 그대로
  // 교육과정표에서 못 찾은 유형은 맨 뒤에 예전 순서대로
  const baseOrder = new Map(groupKeys.map((k, i) => [k, i]));
  const curKey = k => keyCur[k] ? keyCur[k].sortKey : Infinity;
  groupKeys.sort((a, b) => {
    const ca = curKey(a), cb = curKey(b);
    if (ca !== cb) return ca < cb ? -1 : 1;
    if (isEntranceStudent(student) && keyMinQ[a] !== keyMinQ[b]) return (keyMinQ[a] ?? 999) - (keyMinQ[b] ?? 999);
    return baseOrder.get(a) - baseOrder.get(b);
  });

  const typeStats = groupKeys.map((key, i) => {
    const series = windowed.map(x => {
      const matching = x.round.types.filter(tt => reportKey(tt) === key);
      const questions = matching.flatMap(tt => tt.questions);
      if (!questions.length) return null;
      const wrongSet = new Set(x.result.wrong);
      const wrongInType = questions.filter(q => wrongSet.has(q)).length;
      const pct = Math.round(((questions.length - wrongInType) / questions.length) * 100);
      return pct;
    });
    const vals = series.filter(v => v !== null);
    const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    const first = vals.length ? vals[0] : null;
    const last = vals.length ? vals[vals.length - 1] : null;
    const delta = (first !== null && last !== null) ? last - first : null;
    const classAvg = computeClassAverageByType(roundIds, key, studentId, reportKey);
    const { title, caption } = reportLabel(key);
    // 단원 설명: 교육과정표에서 찾으면 "중1 1학기 · 2단원 정수와 유리수 › 2-3 …", 못 찾으면 예전처럼 대단원 - 중단원
    const cur = keyCur[key] || null;
    const unit = cur ? curCaption(cur, isEntranceStudent(student) || curNorm(cur.midName) !== curNorm(title)) : caption;
    return { name: title, unit, cur, color: TYPE_COLORS[i % TYPE_COLORS.length], series, avg, first, last, delta, classAvg };
  });

  // weighted overall accuracy across the window (more correct than averaging per-round %)
  const totalCorrect = points.reduce((a, p) => a + p.correct, 0);
  const totalQ = points.reduce((a, p) => a + p.total, 0);
  const overallPct = totalQ ? Math.round((totalCorrect / totalQ) * 100) : 0;
  const classAvgOverall = computeClassAverageOverall(roundIds, studentId);

  // difficulty (optional; only present if the round data was tagged via AI-import)
  // 강사가 보고서 화면에서 "평균 난이도"를 직접 정해둔 경우(시험지에 난이도가 없어도) 그 값을 전체 평균으로 씀
  const rawDiff = computeDifficultyBreakdown(windowed);
  const diffOverride = state.difficultyOverrides ? state.difficultyOverrides[studentId] : null;
  const diff = diffOverride ? { avgCorrect: null, avgWrong: null, ...(rawDiff || {}), avgAll: +diffOverride, manual: true } : rawDiff;

  // curriculum-unit rollup (optional; only present once types carry a `unit`)
  const unitBreakdown = computeUnitBreakdown(windowed);

  // competency rollup — 2022개정 5대 역량 5축 고정. 태그된 적 없는 역량은 value:null("데이터 없음")로 구분함
  const compRaw = computeCompetencyBreakdown(windowed);
  const competencyStats = Object.values(compRaw).map(c => ({ label: COMPETENCY_LABELS[c.competency] || c.competency, value: c.total ? Math.round((c.correct / c.total) * 100) : null }));
  const competencyHasAnyData = competencyStats.some(c => c.value !== null);

  // 재시험 (원래 회차의 오답 문항을 쌍둥이문제로 재검사한 기록) — 메인 정답률과는 별도로 집계
  const retest = computeRetestSummary(studentId, points);
  const termStats = computeTermBreakdown(windowed);
  const focusUnits = computeFocusUnits(windowed);

  return { student, points, typeStats, overallPct, classAvgOverall, difficulty: diff, unitBreakdown, competencyStats, competencyHasAnyData, retest, termStats, focusUnits };
}

function computeRetestSummary(studentId, points) {
  const items = [];
  let sumOriginal = 0, sumStillWrong = 0;
  const resultsSource = studentId === EXAMPLE_STUDENT_ID ? EXAMPLE_RESULTS : state.results;
  points.forEach(p => {
    const result = resultsSource.find(r => r.studentId === studentId && r.roundId === p.roundId);
    const originalWrong = result ? result.wrong.length : 0;
    if (!originalWrong) return;
    const attempts = state.retests.filter(rt => rt.studentId === studentId && rt.roundId === p.roundId).sort((a, b) => a.date.localeCompare(b.date));
    // 재시험을 따로 채점 안 한(기록이 없는) 회차는 전부 맞은 것으로 자동 처리함
    const auto = !attempts.length;
    const stillWrongCount = auto ? 0 : attempts[attempts.length - 1].stillWrong.length;
    const date = auto ? null : attempts[attempts.length - 1].date;
    const corrected = originalWrong - stillWrongCount;
    sumOriginal += originalWrong;
    sumStillWrong += stillWrongCount;
    items.push({ label: p.label, date, attempts: attempts.length, originalWrong, corrected, stillWrong: stillWrongCount, pct: Math.round((corrected / originalWrong) * 100), auto });
  });
  const overallPct = sumOriginal ? Math.round(((sumOriginal - sumStillWrong) / sumOriginal) * 100) : null;
  return { items, overallPct, sumOriginal, sumCorrected: sumOriginal - sumStillWrong };
}

// 유형(type)을 중단원 단위로 묶기 위한 키 — unit이 "대단원 - 중단원 - 소단원"(3단계)이면 대단원+중단원까지,
// 옛날 방식인 "대단원 - 소단원"(2단계)나 단원 미지정이면 있는 만큼만 씀.
// 소단원(또는 유형명) 그대로 묶으면 주차마다 이름이 조금씩 달라 붙어서(예: "접선의 방정식" / "접선의 기울기와
// 방정식") 카드가 너무 잘게 쪼개지고, 대단원까지만 묶으면 반대로 너무 뭉뚱그려져서 중단원 단위로 묶음
function typeGroupKey(type) {
  if (type.unit) {
    const parts = type.unit.split(' - ').map(s => s.trim()).filter(Boolean);
    if (parts.length >= 3) return parts.slice(0, 2).join(' - ');
    if (parts.length >= 1) return parts[0];
  }
  return type.name;
}

// 유형별 정답률용 세분화 키 — 대단원 - 중단원 - 소단원(3단계)까지 구분. 3단계가 아니면 중단원 기준 키를 그대로 씀
// 보고서를 출력(저장)하는 날 — 입학테스트 보고서의 날짜는 이 날짜로 표시함
function printDateISO() {
  const el = document.getElementById('reportPrintDate');
  if (el && /^\d{4}-\d{2}-\d{2}$/.test(el.value)) return el.value;
  const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function printDateText() { const [y, m, d] = printDateISO().split('-').map(Number); return `${y}.${m}.${d}`; }
function typeDetailKey(type) {
  if (type.unit) {
    const parts = type.unit.split(' - ').map(s => s.trim()).filter(Boolean);
    if (parts.length >= 3) return parts.slice(0, 3).join(' - ');
  }
  return typeGroupKey(type);
}
function typeDetailLabel(key) {
  const parts = key.split(' - ');
  return parts.length >= 3 ? { title: parts.slice(2).join(' - '), caption: parts.slice(0, 2).join(' - ') } : typeGroupLabel(key);
}
// 그룹 키에서 카드 제목(중단원, 없으면 대단원)과 캡션(대단원, 중단원이 있을 때만)을 분리함
function typeGroupLabel(groupKey) {
  const parts = groupKey.split(' - ');
  return parts.length >= 2 ? { title: parts[1], caption: parts[0] } : { title: parts[0], caption: '' };
}

// 이 학원 전체 회차(이 학생 것만이 아니라 전부)를 날짜순으로 훑어서, keyFn으로 묶었을 때 그 묶음이
// "처음 나온 날짜"를 기록함 — 이 날짜 순으로 정렬하면 복습 주차가 있어도 항상 원래 교육과정이 나간
// 순서(단원 순서)대로 보이고, 유형별 정답률 · 단원별 학습성과 · 회차별 상세 기록이 서로 같은 순서를 씀
function buildUnitOrderMap(keyFn) {
  const map = {};
  [...state.rounds].sort((a, b) => a.date.localeCompare(b.date)).forEach(r => {
    r.types.forEach(t => {
      const key = keyFn(t);
      if (key && !(key in map)) map[key] = r.date;
    });
  });
  return map;
}

// 소단원까지 너무 잘게 쪼개지지 않게, 대단원(" - " 앞부분) 기준으로 묶어서 집계
function computeUnitBreakdown(windowed) {
  const map = {};
  windowed.forEach(x => {
    const wrongSet = new Set(x.result.wrong);
    x.round.types.forEach(t => {
      if (!t.unit || !t.questions.length) return;
      const major = typeGroupKey(t);   // 대단원 - 중단원
      const wrongInType = t.questions.filter(q => wrongSet.has(q)).length;
      if (!map[major]) map[major] = { unit: major, total: 0, correct: 0, cur: curInfoForRoundType(x.round, t) };
      map[major].total += t.questions.length;
      map[major].correct += t.questions.length - wrongInType;
    });
  });
  const unitOrder = buildUnitOrderMap(t => t.unit ? typeGroupKey(t) : null);
  const curKey = u => u.cur ? u.cur.sortKey : Infinity;
  return Object.values(map).map(u => ({ ...u, pct: u.total ? Math.round((u.correct / u.total) * 100) : 0 }))
    .sort((a, b) => (unitOrder[a.unit] || '9999').localeCompare(unitOrder[b.unit] || '9999'))
    .sort((a, b) => curKey(a) === curKey(b) ? 0 : (curKey(a) < curKey(b) ? -1 : 1));
}

// 문항별 학년-학기 표기를 "중1-1" 꼴로 통일 ("중1 1학기", "중2 1학기중간" 등도 받음)
function normTerm(s) {
  const m = String(s || '').match(/(초|중|고)\s*([1-6])\s*[-·\s]?\s*([12])/);
  return m ? `${m[1]}${m[2]}-${m[3]}` : '';
}
function termSortKey(t) { const m = t.match(/(초|중|고)(\d)-(\d)/); return m ? ({ 초: 0, 중: 1, 고: 2 }[m[1]] * 100 + (+m[2]) * 10 + (+m[3])) : 999; }
// 학기별 정답률 — 시험지에 문항별 학기(round.terms)가 있을 때만 집계
function computeTermBreakdown(windowed) {
  const map = {};
  windowed.forEach(x => {
    const tm = x.round.terms;
    if (!tm) return;
    const wrongSet = new Set(x.result.wrong);
    for (let q = 1; q <= x.round.total; q++) {
      const t = normTerm(tm[q] ?? tm[String(q)]);
      if (!t) continue;
      if (!map[t]) map[t] = { term: t, total: 0, correct: 0 };
      map[t].total += 1;
      if (!wrongSet.has(q)) map[t].correct += 1;
    }
  });
  return Object.values(map).map(u => ({ ...u, pct: Math.round((u.correct / u.total) * 100) })).sort((x, y) => termSortKey(x.term) - termSortKey(y.term));
}
// 입학 후 먼저 채울 단원: 중단원 단위로 묶어 정답률이 낮은 순서(같으면 틀린 문항이 많은 순) 상위 3개, 만점 단원은 제외
function computeFocusUnits(windowed) {
  const map = {};
  windowed.forEach(x => {
    const wrongSet = new Set(x.result.wrong);
    x.round.types.forEach(t => {
      if (!t.questions || !t.questions.length) return;
      const key = typeGroupKey(t);
      if (!map[key]) map[key] = { key, total: 0, wrong: 0, cur: curInfoForRoundType(x.round, t) };
      map[key].total += t.questions.length;
      map[key].wrong += t.questions.filter(q => wrongSet.has(q)).length;
    });
  });
  return Object.values(map).filter(u => u.wrong > 0)
    .map(u => { const l = typeGroupLabel(u.key); return { ...u, pct: Math.round(((u.total - u.wrong) / u.total) * 100), ...l, caption: u.cur ? curCaption(u.cur, curNorm(u.cur.midName) !== curNorm(l.title)) : l.caption }; })
    .sort((x, y) => x.pct - y.pct || y.wrong - x.wrong).slice(0, 3);
}

// 역량은 문항 단위(round.competency: {문항번호: 역량})로 집계 — 같은 유형 안에서도 문항마다 다를 수 있음
// 2022개정 5대 역량을 항상 다 보여주되(레이더는 5축 고정), 한 번도 안 태그된 역량은 total=0으로 남겨둬서
// "안 풀어본 것"과 "못 푼 것"을 구분함 (호출부에서 total===0이면 0%가 아니라 "데이터 없음"으로 표시)
function computeCompetencyBreakdown(windowed) {
  const map = {};
  Object.keys(COMPETENCY_LABELS).forEach(c => { map[c] = { competency: c, total: 0, correct: 0 }; });
  windowed.forEach(x => {
    const compMap = x.round.competency;
    if (!compMap) return;
    const wrongSet = new Set(x.result.wrong);
    for (let q = 1; q <= x.round.total; q++) {
      const c = compMap[q] ?? compMap[String(q)];
      if (!c || !map[c]) continue;
      map[c].total += 1;
      if (!wrongSet.has(q)) map[c].correct += 1;
    }
  });
  return map;
}

/* class/원내 comparison — computed from this app's own local data, never invented "national" figures */
function computeClassAverageOverall(roundIds, excludeStudentId) {
  let correct = 0, total = 0;
  state.results.filter(r => roundIds.includes(r.roundId) && r.studentId !== excludeStudentId).forEach(r => {
    const round = state.rounds.find(x => x.id === r.roundId);
    if (!round) return;
    correct += round.total - new Set(r.wrong).size;
    total += round.total;
  });
  return total ? Math.round((correct / total) * 100) : null;
}

function computeClassAverageByType(roundIds, groupKey, excludeStudentId, keyFn = typeDetailKey) {
  let correct = 0, total = 0;
  state.results.filter(r => roundIds.includes(r.roundId) && r.studentId !== excludeStudentId).forEach(r => {
    const round = state.rounds.find(x => x.id === r.roundId);
    if (!round) return;
    const questions = round.types.filter(tt => keyFn(tt) === groupKey).flatMap(tt => tt.questions);
    if (!questions.length) return;
    const wrongSet = new Set(r.wrong);
    const wrongInType = questions.filter(q => wrongSet.has(q)).length;
    correct += questions.length - wrongInType;
    total += questions.length;
  });
  return total ? Math.round((correct / total) * 100) : null;
}

function computeDifficultyBreakdown(windowed) {
  let sumAll = 0, cntAll = 0, sumCorrect = 0, cntCorrect = 0, sumWrong = 0, cntWrong = 0;
  windowed.forEach(x => {
    const diffMap = x.round.difficulty;
    if (!diffMap) return;
    const wrongSet = new Set(x.result.wrong);
    // 난이도는 문항마다 1~6이어야 함. 1~6 밖의 값(예: 19)이 섞였거나 문항의 절반도 안 채워진 시험지는 잘못 저장된 값이라 계산에서 뺌
    const valid = [];
    for (let q = 1; q <= x.round.total; q++) {
      const d = Number(diffMap[q] ?? diffMap[String(q)]);
      if (d >= 1 && d <= 6) valid.push([q, d]);
    }
    if (valid.length < Math.ceil(x.round.total / 2)) return;
    for (const [q, d] of valid) {
      sumAll += d; cntAll++;
      if (wrongSet.has(q)) { sumWrong += d; cntWrong++; } else { sumCorrect += d; cntCorrect++; }
    }
  });
  if (!cntAll) return null;
  return {
    avgAll: +(sumAll / cntAll).toFixed(1),
    avgCorrect: cntCorrect ? +(sumCorrect / cntCorrect).toFixed(1) : null,
    avgWrong: cntWrong ? +(sumWrong / cntWrong).toFixed(1) : null,
  };
}

function mapY(v, top, bottom) { return top + (100 - v) / 100 * (bottom - top); }

// plotH: 그래프 그림 영역(0%~100% 축)의 세로 폭. PDF 내보낼 때 선생님 의견 길이에 맞춰
// 이 값을 줄여서 그래프를 플렉서블하게 납작하게 그릴 수 있음 (기본값 194 = 기존과 동일한 모양)
function buildMainChartSVG(points, plotH = 194) {
  const top = 30, bottom = top + plotH, x0 = 44, x1 = 620, w = 640, h = bottom + 38;
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `<svg viewBox="0 0 ${w} 140" role="img"><text x="${w/2}" y="60" text-anchor="middle" class="axis-label" font-size="13">${escapeHtml(p.label)} 정답률</text>
      <text x="${w/2}" y="100" text-anchor="middle" fill="var(--data)" font-size="34" font-weight="700" font-family="Noto Sans KR">${p.pct}%</text></svg>`;
  }
  const n = points.length;
  const xs = points.map((_, i) => x0 + i * (x1 - x0) / (n - 1));
  const ys = points.map(p => mapY(p.pct, top, bottom));
  const linePts = xs.map((x, i) => `${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' L');
  const areaPts = `M${xs[0]},${ys[0]} L${linePts.split('L').slice(1).join('L')} L${xs[n-1]},${bottom} L${xs[0]},${bottom} Z`;

  let dots = '';
  points.forEach((p, i) => {
    const always = ' always';
    const labelY = ys[i] - 16 < 14 ? ys[i] + 22 : ys[i] - 16;
    dots += `<g class="pt-group">
      <circle class="pt" cx="${xs[i]}" cy="${ys[i]}" r="4"/>
      <circle class="pt-hit" cx="${xs[i]}" cy="${ys[i]}" r="14"/>
      <text class="pt-label${always}" x="${xs[i]}" y="${labelY}" text-anchor="middle">${p.pct}%</text>
    </g>`;
  });

  let weekLabels = '';
  points.forEach((p, i) => {
    weekLabels += `<text class="week-label" x="${xs[i]}" y="${bottom + 22}" text-anchor="middle">${escapeHtml(p.label)}<tspan x="${xs[i]}" dy="13">${escapeHtml(p.date)}</tspan></text>`;
  });

  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="전체 정답률 추이">
    <line class="gridline" x1="${x0}" y1="${mapY(100,top,bottom)}" x2="${x1}" y2="${mapY(100,top,bottom)}"/><text class="axis-label" x="${x0-6}" y="${mapY(100,top,bottom)+4}" text-anchor="end">100%</text>
    <line class="gridline" x1="${x0}" y1="${mapY(50,top,bottom)}" x2="${x1}" y2="${mapY(50,top,bottom)}"/><text class="axis-label" x="${x0-6}" y="${mapY(50,top,bottom)+4}" text-anchor="end">50%</text>
    <line class="gridline" x1="${x0}" y1="${bottom}" x2="${x1}" y2="${bottom}" stroke="var(--baseline)"/><text class="axis-label" x="${x0-6}" y="${bottom+4}" text-anchor="end">0%</text>
    <path class="area-fill" d="${areaPts}"/>
    <path class="trend-line" d="M${linePts}"/>
    ${dots}
    ${weekLabels}
  </svg>`;
}

function buildBarRow(pct, color) {
  return `<div class="bar-track">
    <div class="bar-fill" style="width:${pct}%; background:${color}"></div>
  </div>`;
}

// items[i].value가 null이면 "그 역량이 태그된 문항이 아직 없다"는 뜻 — 0%(못 품)로 오해되지 않도록
// 폴리곤 정점은 나머지 역량들의 평균 위치에 두고(모양이 이상하게 찌그러지지 않게), 라벨은 %가 아니라 "데이터 없음"으로 표시함
function buildRadarSVG(items, classItems) {
  const n = items.length;
  if (n < 3) return '';
  const cx = 150, cy = 128, R = 66;
  const known = items.filter(it => it.value !== null && it.value !== undefined);
  const fallback = known.length ? Math.round(known.reduce((a, it) => a + it.value, 0) / known.length) : 50;
  const angleFor = i => -Math.PI / 2 + i * (2 * Math.PI / n);
  const pointAt = (i, frac) => {
    const a = angleFor(i);
    return [cx + R * frac * Math.cos(a), cy + R * frac * Math.sin(a)];
  };
  const ringPath = frac => Array.from({ length: n }, (_, i) => pointAt(i, frac)).map(p => p.join(',')).join(' ');
  const rings = [0.25, 0.5, 0.75, 1].map(f => `<polygon points="${ringPath(f)}" fill="none" stroke="var(--line)" stroke-width="1"/>`).join('');
  const axes = Array.from({ length: n }, (_, i) => {
    const [x, y] = pointAt(i, 1);
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--line)" stroke-width="1"/>`;
  }).join('');
  const studentPts = items.map((it, i) => pointAt(i, Math.max(0, Math.min(1, (it.value ?? fallback) / 100))).join(',')).join(' ');
  const classPts = classItems ? classItems.map((it, i) => pointAt(i, Math.max(0, Math.min(1, (it.value ?? fallback) / 100))).join(',')).join(' ') : '';
  const dots = items.map((it, i) => {
    const noData = it.value === null || it.value === undefined;
    const [x, y] = pointAt(i, Math.max(0, Math.min(1, (it.value ?? fallback) / 100)));
    return noData
      ? `<circle cx="${x}" cy="${y}" r="3.5" fill="var(--surface-card)" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="2 1.5"/>`
      : `<circle cx="${x}" cy="${y}" r="3.5" fill="var(--data)"/>`;
  }).join('');
  const labels = items.map((it, i) => {
    const [x, y] = pointAt(i, 1.32);
    const anchor = Math.abs(x - cx) < 4 ? 'middle' : (x > cx ? 'start' : 'end');
    const shortLabel = (it.label || '').replace(/역량$/, '');
    const valueTxt = (it.value === null || it.value === undefined) ? '데이터 없음' : `${it.value}%`;
    const valueFill = (it.value === null || it.value === undefined) ? 'var(--muted)' : 'var(--ink-soft)';
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" class="axis-label" font-size="11.5" font-weight="700" fill="var(--ink-soft)">${escapeHtml(shortLabel)}</text>
      <text x="${x}" y="${y + 13}" text-anchor="${anchor}" class="axis-label" font-size="11" fill="${valueFill}">${valueTxt}</text>`;
  }).join('');
  return `<svg viewBox="0 0 300 270" role="img" aria-label="역량별 성취도 레이더 차트">
    ${rings}${axes}
    ${classPts ? `<polygon points="${classPts}" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 3"/>` : ''}
    <polygon points="${studentPts}" fill="var(--data-fill)" stroke="var(--data)" stroke-width="2"/>
    ${dots}
    ${labels}
  </svg>`;
}

function computeStrengthWatch(typeStats) {
  const known = typeStats.filter(t => t.last !== null);
  const strengths = known.filter(t => t.last >= 90 && (t.delta === null || t.delta >= 0)).sort((a, b) => b.last - a.last).slice(0, 4);
  const watch = known.filter(t => t.last < 70 || (t.delta !== null && t.delta <= 0 && t.avg < 85))
    .sort((a, b) => a.last - b.last).slice(0, 4);
  return { strengths, watch };
}

// "[수업 태도 · 학습 성향]" 칸에 선생님이 눌러서 고를 수 있는 예시 문장들 — 이 앱은 태도 데이터가 없으므로
// 실제로 관찰하신 내용에 맞는 문장만 선생님이 골라 쓰도록 함 (자동으로 넣지 않음)
// text: 처음 넣을 때 쓰는 완결된 문장("-습니다." 등으로 끝남)
// clause: 뒤에 다른 문장을 같은 결로 이어 붙일 때 쓰는 연결형("-고,"로 끝남 — "-습니다/-ㅂ니다"를 떼고 고쳐 씀)
// polarity: 'positive'(강점·장점) / 'caution'(보완이 필요한 부분) — 문장을 이어 붙일 때 결이 바뀌는지 판단하는 데 씀
const ATTITUDE_PHRASES = [
  { cat: '수업 참여', items: [
    { text: '수업 시간에 적극적으로 참여하며 배운 내용을 스스로 정리하려는 모습이 좋습니다.', clause: '수업 시간에 적극적으로 참여하며 배운 내용을 스스로 정리하려는 모습이 좋고,', polarity: 'positive' },
    { text: '모르는 부분이 생기면 주저하지 않고 질문하는 태도가 큰 장점입니다.', clause: '모르는 부분이 생기면 주저하지 않고 질문하는 태도가 큰 장점이고,', polarity: 'positive' },
    { text: '차분하게 수업을 듣고 필기를 성실하게 해 나가고 있습니다.', clause: '차분하게 수업을 듣고 필기를 성실하게 해 나가고 있고,', polarity: 'positive' },
    { text: '처음에는 조용했지만 최근 들어 수업 중 발표와 질문이 눈에 띄게 늘었습니다.', clause: '처음에는 조용했지만 최근 들어 수업 중 발표와 질문이 눈에 띄게 늘었고,', polarity: 'positive' },
    { text: '설명을 들으면 바로 자기 방식으로 다시 풀어보려는 의욕이 느껴집니다.', clause: '설명을 들으면 바로 자기 방식으로 다시 풀어보려는 의욕이 느껴지고,', polarity: 'positive' },
  ]},
  { cat: '집중력', items: [
    { text: '문제를 풀 때 몰입하는 힘이 좋아 어려운 문제에도 끝까지 매달리는 편입니다.', clause: '문제를 풀 때 몰입하는 힘이 좋아 어려운 문제에도 끝까지 매달리는 편이고,', polarity: 'positive' },
    { text: '집중이 잘 되는 날은 실력이 그대로 나오는데, 컨디션에 따라 집중의 폭이 조금 달라지는 편입니다.', clause: '집중이 잘 되는 날은 실력이 그대로 나오는데, 컨디션에 따라 집중의 폭이 조금 달라지는 편이고,', polarity: 'caution' },
    { text: '수업 후반부에 집중력이 조금 흐트러지는 때가 있어 호흡을 나눠 지도하고 있습니다.', clause: '수업 후반부에 집중력이 조금 흐트러지는 때가 있어 호흡을 나눠 지도하고 있고,', polarity: 'caution' },
    { text: '한번 집중하면 주변에 흔들리지 않고 끝까지 풀어내는 힘이 있습니다.', clause: '한번 집중하면 주변에 흔들리지 않고 끝까지 풀어내는 힘이 있고,', polarity: 'positive' },
  ]},
  { cat: '풀이 습관', items: [
    { text: '풀이 과정을 꼼꼼하게 적는 습관이 잡혀 있어 실수가 적은 편입니다.', clause: '풀이 과정을 꼼꼼하게 적는 습관이 잡혀 있어 실수가 적은 편이고,', polarity: 'positive' },
    { text: '이해가 빠른 만큼 서두르다 아는 문제에서 실수하는 경우가 있어, 검산하는 습관을 함께 잡아가고 있습니다.', clause: '이해가 빠른 만큼 서두르다 아는 문제에서 실수하는 경우가 있어, 검산하는 습관을 함께 잡아가고 있고,', polarity: 'caution' },
    { text: '문제를 끝까지 읽고 조건을 정리하는 연습을 하며 눈에 띄게 안정되고 있습니다.', clause: '문제를 끝까지 읽고 조건을 정리하는 연습을 하며 눈에 띄게 안정되고 있고,', polarity: 'positive' },
    { text: '어려운 문제 앞에서 쉽게 포기하지 않고 다른 방법을 시도해 보는 끈기가 있습니다.', clause: '어려운 문제 앞에서 쉽게 포기하지 않고 다른 방법을 시도해 보는 끈기가 있고,', polarity: 'positive' },
    { text: '풀이 과정을 생략하고 답만 적는 경향이 있어, 과정을 차근차근 쓰도록 지도하고 있습니다.', clause: '풀이 과정을 생략하고 답만 적는 경향이 있어, 과정을 차근차근 쓰도록 지도하고 있고,', polarity: 'caution' },
  ]},
  { cat: '과제 · 재시험', items: [
    { text: '과제와 재시험을 빠짐없이 성실하게 해오고 있습니다.', clause: '과제와 재시험을 빠짐없이 성실하게 해오고 있고,', polarity: 'positive' },
    { text: '틀린 문제를 스스로 다시 풀어보며 오답을 바로잡으려는 자세가 좋습니다.', clause: '틀린 문제를 스스로 다시 풀어보며 오답을 바로잡으려는 자세가 좋고,', polarity: 'positive' },
    { text: '재시험에서 이전에 틀렸던 유형을 잘 바로잡는 모습을 보여 주고 있습니다.', clause: '재시험에서 이전에 틀렸던 유형을 잘 바로잡는 모습을 보여 주고 있고,', polarity: 'positive' },
    { text: '과제 수행이 들쑥날쑥한 편이라, 꾸준히 이어갈 수 있도록 함께 관리하고 있습니다.', clause: '과제 수행이 들쑥날쑥한 편이라, 꾸준히 이어갈 수 있도록 함께 관리하고 있고,', polarity: 'caution' },
  ]},
  { cat: '자신감 · 성향', items: [
    { text: '차분하고 신중한 성향으로, 확실히 이해한 뒤에 넘어가는 학습 스타일입니다.', clause: '차분하고 신중한 성향으로, 확실히 이해한 뒤에 넘어가는 학습 스타일이고,', polarity: 'positive' },
    { text: '도전적인 문제를 좋아해서 어려운 문제를 만났을 때 오히려 의욕을 보입니다.', clause: '도전적인 문제를 좋아해서 어려운 문제를 만났을 때 오히려 의욕을 보이고,', polarity: 'positive' },
    { text: '실력에 비해 자신감이 조금 낮은 편이라, 작은 성공 경험을 쌓아 주며 격려하고 있습니다.', clause: '실력에 비해 자신감이 조금 낮은 편이라, 작은 성공 경험을 쌓아 주며 격려하고 있고,', polarity: 'caution' },
    { text: '성취감을 느끼면 더 열심히 하는 성향이라 목표를 작게 나누어 지도하고 있습니다.', clause: '성취감을 느끼면 더 열심히 하는 성향이라 목표를 작게 나누어 지도하고 있고,', polarity: 'positive' },
    { text: '친구들과 함께 풀이를 공유하는 활동에서 특히 이해가 깊어지는 모습을 보입니다.', clause: '친구들과 함께 풀이를 공유하는 활동에서 특히 이해가 깊어지는 모습을 보이고,', polarity: 'positive' },
    { text: '스스로 목표를 세우고 꾸준히 노력하는 모습이 인상적입니다.', clause: '스스로 목표를 세우고 꾸준히 노력하는 모습이 인상적이고,', polarity: 'positive' },
  ]},
];

// 지금 의견 칸 맨 끝에 어떤 예시 문장이 붙어 있는지 찾을 때 씀 (카테고리 구분 없이 평평하게 모음)
const ATTITUDE_PHRASE_LIST = ATTITUDE_PHRASES.flatMap(g => g.items);
// 같은 결(긍정→긍정, 주의→주의)이 이어질 때 쓰는 접속어 — 문장을 그대로 두고 새 문장으로 이어붙일 때만 씀
const ATTITUDE_CONNECTORS_SAME = ['또한 ', '그리고 ', '특히 ', '아울러 '];
// 결이 바뀔 때(강점 다음에 보완할 점 등) 쓰는 역접 접속어
const ATTITUDE_CONNECTORS_CONTRAST = ['다만 ', '그러나 ', '하지만 '];

// 예전 초안에 들어가던 "[수업 태도 · 학습 성향]" 제목 줄과 안내 문구는 보고서(화면·PDF)에 절대 나오면 안 되므로 지움.
// 제목 아래에 선생님이 써 둔 문장은 그대로 남기고, 제목 줄만 빼서 빈 줄 하나로 문단을 나눔.
const ATTITUDE_GUIDE_PREFIX = '이 부분은 선생님이 직접 관찰하신';
function stripAttitudeHeading(text) {
  if (!text) return text;
  const lines = String(text).split('\n').filter(line => {
    const t = line.trim();
    if (/^[\[［【(]?\s*수업\s*태도\s*[·・•ㆍ,.\/]?\s*학습\s*성향\s*[\]］】)]?\s*:?$/.test(t)) return false;
    if (t.startsWith(ATTITUDE_GUIDE_PREFIX)) return false;
    return true;
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
}

// 예시 문장을 의견 맨 끝 문단에 이어붙임 (제목 없이). 맨 끝 문단이 이미 예시 문장으로 끝나면 그 문단에 이어 쓰고,
// 아니면 빈 줄을 두고 새 문단으로 시작함.
// 바로 앞에 붙은 문장과 같은 결이면 "-습니다"를 "-고,"로 바꿔 한 문장처럼 이어 붙이고, 결이 바뀌면 새 문장으로
// 끊고 역접 접속어로 시작함.
function insertAttitudePhrase(text, phrase) {
  text = stripAttitudeHeading(text || '');
  if (text.includes(phrase.text)) return text;
  if (!text.trim()) return phrase.text;
  const cut = text.lastIndexOf('\n\n');
  const head = cut >= 0 ? text.slice(0, cut) : '';
  const body = cut >= 0 ? text.slice(cut + 2) : text;
  const prev = ATTITUDE_PHRASE_LIST.find(p => body.endsWith(p.text));
  if (!prev) return text + '\n\n' + phrase.text;   // 태도 문단이 아직 없음 → 새 문단
  const sentenceCount = (body.match(/[.!?]\s*/g) || []).length;
  let merged;
  if (prev.polarity === phrase.polarity) merged = body.slice(0, body.length - prev.text.length) + prev.clause + ' ' + phrase.text;
  else merged = body + ' ' + ATTITUDE_CONNECTORS_CONTRAST[sentenceCount % ATTITUDE_CONNECTORS_CONTRAST.length] + phrase.text;
  return (head ? head + '\n\n' : '') + merged;
}

// 선생님 의견 칸의 기본 초안으로 쓰이는 평문 요약 (HTML 태그 없음 — textarea에 직접 들어감)
// 성적 데이터로 판단 가능한 부분(추이·유형·난이도·재시험)은 최대한 구체적으로 자동 작성하고,
// 수업 태도·학습 성향처럼 이 앱에 데이터가 없는 부분은 선생님이 직접 채워 넣도록 빈 자리를 남겨둠
// (실제로 관찰하지 않은 내용을 지어내지 않기 위함)
// 선생님 의견 맨 앞 인사말 — 학생 담당 선생님(없으면 지금 로그인한 선생님)으로 자동 작성.
// 이름은 성을 뺀 이름으로, 받침이 있으면 "이"를 붙임 (예: 민준 → 민준이, 서연 → 서연)
function studentGivenName(student) {
  const full = displayName(student.name).trim();
  return full.length === 3 ? full.slice(1) : full.length >= 4 ? full.slice(2) : full;
}
function buildGreeting(student, points) {
  const given = studentGivenName(student);
  const nick = given + (hasBatchim(given) ? '이' : '');
  const teacher = student.teacher || getCurrentTeacher();
  const teacherTxt = teacher ? `${teacherDisplayName(teacher)} ${teacherTitle(teacher)}` : '선생님';
  // 입학테스트 반 학생은 아직 다닌 적이 없으므로 "지난 N주간 / 담임" 대신 입학테스트 결과 안내로 시작함
  if (isEntranceStudent(student)) {
    return `안녕하세요! ${given} 학부모님. 캐슬수학${teacher ? ' ' + teacherTxt : ''}입니다.\n${nick}의 입학테스트 결과를 안내드립니다.`;
  }
  const dateOf = p => { const r = state.rounds.find(x => x.id === p.roundId); return r ? new Date(r.date + 'T00:00:00') : null; };
  const d1 = dateOf(points[0]), d2 = dateOf(points[points.length - 1]);
  const weeks = d1 && d2 ? Math.max(1, Math.round((d2 - d1) / (7 * 86400000)) + 1) : points.length;
  return `안녕하세요! ${given} 학부모님. 캐슬수학 ${nick} 담임 ${teacherTxt}입니다.\n${nick}의 지난 ${weeks}주간 캐치유테스트 종합 보고서를 드립니다.`;
}

function buildComment(student, points, typeStats, difficulty, unitBreakdown, retest) {
  const name = displayName(student.name);
  const greeting = buildGreeting(student, points);
  if (isEntranceStudent(student)) {
    // 입학테스트는 성장 추이가 아니라 "지금 실력의 첫 진단"이므로, 변화·추세 표현 없이 현재 수준과 앞으로의 출발점만 씀
    const overall = Math.round(points.reduce((a, p) => a + p.pct, 0) / points.length);
    const known = typeStats.filter(t => t.last !== null);
    const strong = known.filter(t => t.last >= 90).sort((a, b) => b.last - a.last);
    const weak = known.filter(t => t.last < 70).sort((a, b) => a.last - b.last);
    const nameList = arr => arr.map(t => t.name).join(', ');
    // 본문 첫 문장도 인사말처럼 성을 뺀 이름으로 부름 (예: 임라엘 → 라엘이는, 김지아 → 지아는)
    const givenE = studentGivenName(student);
    const nickE = givenE + (hasBatchim(givenE) ? '이' : '');
    const eParts = [];
    eParts.push(overall >= 90 ? `${josa(nickE, '은', '는')} 입학테스트에서 전반적으로 탄탄한 기본기를 보여주었습니다.`
      : overall >= 75 ? `${josa(nickE, '은', '는')} 입학테스트에서 대체로 안정적인 기본기를 보여주었습니다.`
      : overall >= 60 ? `${josa(nickE, '은', '는')} 입학테스트에서 기본 개념은 잡혀 있고, 조금 더 다져가면 좋을 부분도 함께 확인되었습니다.`
      : `${josa(nickE, '은', '는')} 입학테스트를 통해 지금 실력의 출발점을 정확히 확인했습니다. 기초부터 차근차근 함께 쌓아가면 충분히 좋아질 수 있습니다.`);
    if (strong.length) eParts.push(`특히 ${nameList(strong)} 유형은 이미 잘 갖추고 있었습니다.`);
    if (weak.length) eParts.push(`${nameList(weak)} 유형은 입학 후 가장 먼저 함께 다져갈 부분으로 보고 있습니다.`);
    if (!strong.length && !weak.length) eParts.push('유형별로 크게 두드러지는 부분 없이 고르게 확인되었습니다.');
    if (difficulty && difficulty.avgWrong !== null && difficulty.avgCorrect !== null && difficulty.avgWrong > difficulty.avgCorrect + 0.5) {
      eParts.push('어려운 문제에서는 조금 어려워하는 모습이 있어, 그 부분을 단계별로 지도할 계획입니다.');
    }
    eParts.push('이 결과를 바탕으로 학생에게 맞는 수업 계획을 세워 지도하겠습니다.');
    return greeting + '\n\n' + eParts.join(' ');   // 입학테스트는 수업 태도·학습 성향 칸 없음
  }
  if (points.length < 2) {
    return `${greeting}\n\n${josa(name, '은', '는')} 아직 비교할 회차가 부족합니다. 다음 회차 결과가 쌓이면 성장 추이를 함께 분석해 말씀드리겠습니다.`;
  }
  const first = points[0].pct, last = points[points.length - 1].pct;
  // 처음·마지막 두 회차만 비교하면 그 사이 기복에 따라 과장돼 보일 수 있어서,
  // 최근 흐름(최대 최근 3회차의 평균 변화량)도 함께 봐서 추세를 판단함
  const recentPts = points.slice(-4);
  const recentDeltas = [];
  for (let i = 1; i < recentPts.length; i++) recentDeltas.push(recentPts[i].pct - recentPts[i - 1].pct);
  const recentTrend = recentDeltas.length ? recentDeltas.reduce((a, b) => a + b, 0) / recentDeltas.length : (last - first);
  // 숫자·%는 거의 안 쓰고 선생님이 직접 쓴 편지처럼 — 상승폭 크기에 따라 표현 세기만 다르게 함
  const overallVerb = recentTrend > 5 ? '이번 기간 동안 눈에 띄게 좋아지는 모습을 보였습니다'
    : recentTrend > 1 ? '이번 기간 동안 조금씩 꾸준히 좋아지고 있습니다'
    : recentTrend < -5 ? '이번 기간 동안 조금 주춤하는 모습도 있었지만, 다시 끌어올리는 중입니다'
    : recentTrend < -1 ? '이번 기간 동안 살짝 흔들리는 모습도 있었습니다'
    : '이번 기간 동안 비슷한 수준을 꾸준히 유지하고 있습니다';

  const withDelta = typeStats.filter(t => t.delta !== null);
  const strengths = withDelta.filter(t => t.last >= 90 && t.delta >= 0).sort((a, b) => b.last - a.last);
  const improving = withDelta.filter(t => t.delta > 0 && !strengths.includes(t)).sort((a, b) => b.delta - a.delta);
  const watch = withDelta.filter(t => t.delta <= 0 && t.avg < 85).sort((a, b) => a.avg - b.avg);

  const nameList = arr => arr.map(t => t.name).join(', ');

  const parts = [];
  parts.push(`${josa(name, '은', '는')} ${overallVerb}.`);
  if (strengths.length) parts.push(`특히 ${nameList(strengths)} 유형은 이제 믿고 맡길 만큼 탄탄해졌습니다.`);
  if (improving.length) parts.push(`${nameList(improving)} 유형도 눈에 띄게 좋아지고 있습니다.`);
  if (watch.length) parts.push(`다만 ${nameList(watch)} 유형은 다음 학습에서 함께 좀 더 다져가면 좋을 부분입니다.`);
  if (!strengths.length && !improving.length && !watch.length) parts.push('아직 뚜렷한 강점·약점 유형을 판단하기에는 데이터가 조금 더 필요합니다.');

  if (difficulty && difficulty.avgWrong !== null && difficulty.avgCorrect !== null) {
    if (difficulty.avgWrong > difficulty.avgCorrect + 0.5) parts.push('어려운 문제에서 막히는 경향이 있어, 심화 개념 보완이 필요해 보입니다.');
    else if (difficulty.avgWrong < difficulty.avgCorrect - 0.5) parts.push('오답 중 비교적 쉬운 문제도 섞여 있어, 실수를 줄이는 연습이 도움이 될 것으로 보입니다.');
  }
  if (unitBreakdown && unitBreakdown.length) {
    const weakest = [...unitBreakdown].sort((a, b) => a.pct - b.pct)[0];
    if (weakest.pct < 70) parts.push(`단원 중에서는 ${josa(typeGroupLabel(weakest.unit).title, '을', '를')} 다음에 함께 좀 더 채워가면 좋겠습니다.`);
  }
  if (retest && retest.items.length) {
    const retestPhrase = retest.overallPct >= 90 ? '재시험에서는 틀렸던 문항들을 거의 다 스스로 바로잡아냈습니다.'
      : retest.overallPct >= 60 ? '재시험에서는 틀렸던 문항 중 상당수를 스스로 바로잡아냈습니다.'
      : '재시험에서는 틀렸던 문항들을 다시 짚어보며 차근차근 보완해가고 있습니다.';
    parts.push(retestPhrase);
  }

  return greeting + '\n\n' + parts.join(' ');
}

// 선택된 학생이 채점 기록을 가진 회차들로 시작/종료 드롭다운을 채움 (가능하면 기존 선택 유지)
function populateReportRoundSelects() {
  const studentId = document.getElementById('reportStudentSel').value;
  const fromSel = document.getElementById('reportFromSel');
  const toSel = document.getElementById('reportToSel');
  const rounds = studentId ? studentScoredRounds(studentId) : [];
  const opts = rounds.map(x => `<option value="${x.round.id}">${escapeHtml(x.label)} (${shortDate(x.date || x.round.date)})</option>`).join('');
  const studentChanged = studentId !== lastReportRangeStudentId;
  lastReportRangeStudentId = studentId;
  const prevFrom = fromSel.value, prevTo = toSel.value;
  fromSel.innerHTML = opts;
  toSel.innerHTML = opts;
  if (!rounds.length) { renderReportRoundChecks(studentId, []); return; }
  if (studentChanged) {
    // 학생이 바뀌면 이번 보고서 기본 기간(8-3주차~9-3주차)으로 다시 맞춤 — 그 기간에 있는 회차만 걸러서
    // 처음/끝을 정하므로, 그 학생이 8-3주차나 9-3주차에 채점 기록이 없으면 있는 데이터 선에서 자동으로 줄어듦
    const inWindow = rounds.filter(x => (x.date || x.round.date) >= DEFAULT_REPORT_FROM_DATE && (x.date || x.round.date) <= DEFAULT_REPORT_TO_DATE);
    const fromR = inWindow.length ? inWindow[0] : rounds[0];
    const toR = inWindow.length ? inWindow[inWindow.length - 1] : rounds[rounds.length - 1];
    fromSel.value = fromR.round.id;
    toSel.value = toR.round.id;
  } else {
    fromSel.value = rounds.some(x => x.round.id === prevFrom) ? prevFrom : rounds[0].round.id;
    toSel.value = rounds.some(x => x.round.id === prevTo) ? prevTo : rounds[rounds.length - 1].round.id;
  }
  let a = rounds.findIndex(x => x.round.id === fromSel.value), b = rounds.findIndex(x => x.round.id === toSel.value);
  if (a > b) { const t = a; a = b; b = t; }
  renderReportRoundChecks(studentId, rounds.slice(a, b + 1));
}

// 시작~끝 기간 안의 회차를 체크박스로 보여줌 — 체크를 끄면 그 회차는 보고서(그래프·정답률·표·PDF)에서 빠짐
function renderReportRoundChecks(studentId, inRange) {
  const box = document.getElementById('reportRoundChecks');
  if (!box) return;
  if (!studentId || !inRange.length) { box.innerHTML = ''; box.style.display = 'none'; return; }
  const ex = reportExcludedSet(studentId);
  const onCount = inRange.filter(x => !ex.has(x.round.id)).length;
  box.style.display = '';
  box.innerHTML = `<div class="rrc-head"><b>보고서에 넣을 회차</b> <span class="field-hint">${onCount}/${inRange.length}개 선택 · 체크를 끄면 그 회차는 보고서에서 빠져요${inRange.length < 2 ? ' · 위의 시작 회차를 더 앞으로 바꾸면 회차가 더 나와요' : ''}</span>
      <button type="button" class="btn small" data-rrc="all">모두 선택</button></div>
    <div class="rrc-list">${inRange.map(x => `<label class="rrc-item${ex.has(x.round.id) ? ' off' : ''}"><input type="checkbox" value="${x.round.id}"${ex.has(x.round.id) ? '' : ' checked'}> ${escapeHtml(x.label)} <span class="field-hint">${shortDate(x.date || x.round.date)}</span></label>`).join('')}</div>`;
  box.querySelectorAll('input[type=checkbox]').forEach(cb => cb.addEventListener('change', () => {
    if (cb.checked) ex.delete(cb.value); else ex.add(cb.value);
    renderReportTab();
  }));
  box.querySelector('[data-rrc=all]').addEventListener('click', () => { inRange.forEach(x => ex.delete(x.round.id)); renderReportTab(); });
}

// 보고서의 각 요소(카드·타일)마다 "PDF 포함" 체크박스를 달아서, 필요 없는 건 빼고 PDF로 저장할 수 있게 함.
// 체크를 끈 요소는 화면에서 흐리게 보이고 PDF에서 빠짐. 학생마다 따로 기억해둠(state.reportHidden)
const REPORT_PART_NAMES = {
  masthead: '제목 영역', pillGrade: '예상 등급', pillRate: '정답률', pillCount: '채점 문항 수', pillDiff: '시험 난이도', pillDelta: '상승/최고 기록',
  trend: '전체 정답률 추이', note: '선생님 의견', sw: '대표 강점·취약 유형', extend: '추가 추이 그래프', types: '유형별 정답률',
  weak: '보완이 필요한 문항', retest: '재시험 결과', unit: '단원별 학습성과', term: '학기별 정답률', first3: '입학 후 먼저 채울 단원', diff: '난이도 분석', radar: '핵심역량', table: '회차별 상세 기록',
};
function updateReportPillColumns(out) {
  const row = out.querySelector('.pill-row');
  if (!row) return;
  const n = Array.from(row.children).filter(el => !el.classList.contains('rk-off')).length;
  row.style.setProperty('--pill-n', Math.max(1, n));
}
function setupReportPartToggles(out, studentId) {
  const hiddenList = state.reportHidden[studentId] || [];
  out.querySelectorAll('[data-rkey]').forEach(el => {
    const key = el.dataset.rkey;
    const label = document.createElement('label');
    label.className = 'rk-toggle no-print';
    label.title = REPORT_PART_NAMES[key] ? `${REPORT_PART_NAMES[key]} — 체크를 끄면 PDF에서 빠져요` : 'PDF에 포함';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !hiddenList.includes(key);
    label.appendChild(cb);
    label.appendChild(document.createTextNode(' PDF 포함'));
    el.appendChild(label);
    el.classList.toggle('rk-off', !cb.checked);
    cb.addEventListener('change', () => {
      const list = (state.reportHidden[studentId] || []).filter(k => k !== key);
      if (!cb.checked) list.push(key);
      if (list.length) state.reportHidden[studentId] = list; else delete state.reportHidden[studentId];
      saveState();
      el.classList.toggle('rk-off', !cb.checked);
      updateReportPillColumns(out);
    });
  });
  updateReportPillColumns(out);

  // 겉표지도 요소 중 하나 — 보고서 생성 카드의 "겉표지 포함" 체크박스로 빼고 넣음
  const coverToggle = document.getElementById('pdfCoverToggle');
  if (coverToggle) {
    coverToggle.checked = !hiddenList.includes('cover');
    coverToggle.onchange = () => {
      const list = (state.reportHidden[studentId] || []).filter(k => k !== 'cover');
      if (!coverToggle.checked) list.push('cover');
      if (list.length) state.reportHidden[studentId] = list; else delete state.reportHidden[studentId];
      saveState();
    };
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const el = document.getElementById('reportPrintDate');
  if (!el) return;
  el.value = printDateISO();
  el.addEventListener('change', () => { if (!el.value) el.value = printDateISO(); renderReportTab(); });
});

function renderReportTab() {
  try { renderReportArchive(); } catch (e) { console.warn(e); }
  const out = document.getElementById('reportOutput');
  const studentId = document.getElementById('reportStudentSel').value;
  populateReportRoundSelects();
  if (!studentId) { out.innerHTML = '<div class="card empty-state">학생을 먼저 등록하고 채점을 입력하세요.</div>'; return; }
  const fromRoundId = document.getElementById('reportFromSel').value;
  const toRoundId = document.getElementById('reportToSel').value;

  const data = computeStudentReport(studentId, fromRoundId, toRoundId, reportExcludedSet(studentId));
  if (data && !data.points.length && studentScoredRounds(studentId).length) {
    out.innerHTML = '<div class="card empty-state">보고서에 넣을 회차가 하나도 선택되지 않았어요. 위에서 회차를 하나 이상 체크해주세요.</div>';
    return;
  }
  if (!data || !data.points.length) {
    out.innerHTML = `<div class="card empty-state">${escapeHtml(data ? displayName(data.student.name) : '')} 학생의 채점 기록이 아직 없어요. 채점 입력 탭에서 먼저 입력해주세요.</div>`;
    return;
  }
  const { student, points, typeStats, overallPct, classAvgOverall, difficulty, unitBreakdown, competencyStats, competencyHasAnyData, retest, termStats, focusUnits } = data;
  const first = points[0], last = points[points.length - 1];
  const totalQ = points.reduce((a, p) => a + p.total, 0);
  const delta = last.pct - first.pct;
  const grade = displayGradeTier(studentId, overallPct);

  const { strengths, watch } = computeStrengthWatch(typeStats);
  const strengthsHtml = strengths.length
    ? `<ul>${strengths.map(t => `<li>${escapeHtml(t.name)} <span class="tnum">${t.last}%</span></li>`).join('')}</ul>`
    : '<div class="empty">아직 뚜렷한 강점 유형이 없어요</div>';
  const watchHtml = watch.length
    ? `<ul>${watch.map(t => `<li>${escapeHtml(t.name)} <span class="tnum">${t.avg}%</span></li>`).join('')}</ul>`
    : '<div class="empty">대표 취약 유형이 없어요</div>';

  // 학년·학기·단원이 바뀌는 곳마다 "중1 1학기 · 2단원 정수와 유리수" 머리줄을 넣어 단원 순서가 한눈에 보이게 함
  const curHead = t => t.cur ? `${curTermLabel(t.cur)} · ${t.cur.unitNo}단원 ${t.cur.unitName}` : '';
  const curBadge = t => t.cur ? `<span class="cur-no">${escapeHtml(t.cur.code)}</span>` : '';
  const curSub = t => !t.cur ? t.unit : (t.cur.midNo && (isEntranceStudent(student) || curNorm(t.cur.midName) !== curNorm(t.name)) ? t.cur.midName : '');
  let prevCardHead = null;
  const typeCards = typeStats.map(t => {
    if (t.last === null) return '';
    const head = curHead(t);
    const headHtml = head !== prevCardHead && (head || prevCardHead) ? `<div class="type-group-head">${escapeHtml(head || '그 밖의 유형')}</div>` : '';
    prevCardHead = head;
    const isStrength = strengths.includes(t);
    const isWatch = watch.includes(t);
    const badge = isStrength ? `<span class="badge good"><span class="dot"></span>강점 유형</span>`
      : isWatch ? `<span class="badge watch"><span class="dot"></span>집중 필요</span>` : '';
    return `${headHtml}<div class="type-card">
      <div class="type-name">${curBadge(t)}${escapeHtml(t.name)}</div>
      ${curSub(t) ? `<div class="type-unit">${escapeHtml(curSub(t))}</div>` : ''}
      <div class="type-row2"><span class="type-pct tnum">${t.last}%</span></div>
      ${buildBarRow(t.last, isWatch ? 'var(--warn-dot)' : t.color)}
      ${badge}
    </div>`;
  }).join('');

  let prevRowHead = null;
  const tableRows = typeStats.map(t => {
    const head = curHead(t);
    const headRow = head !== prevRowHead && (head || prevRowHead) ? `<tr class="cur-head"><td colspan="${points.length + 2}">${escapeHtml(head || '그 밖의 유형')}</td></tr>` : '';
    prevRowHead = head;
    const cells = points.map((p, i) => {
      const v = t.series[i];
      if (v === null) return '<td>—</td>';
      const watchCell = watch.includes(t) ? ' class="watch-cell"' : '';
      return `<td${watchCell} class="tnum">${v}%</td>`;
    }).join('');
    return `${headRow}<tr><td>${curBadge(t)}${escapeHtml(t.name)}${curSub(t) ? `<span class="unit-sub">${escapeHtml(curSub(t))}</span>` : ''}</td>${cells}<td class="tnum">${t.avg !== null ? t.avg + '%' : '—'}</td></tr>`;
  }).join('');

  const totalRow = `<tr class="total"><td>전체</td>${points.map(p => `<td class="tnum">${p.pct}%<br>(${p.correct}/${p.total})</td>`).join('')}<td class="tnum">${overallPct}%</td></tr>`;
  const headCells = points.map(p => `<th>${escapeHtml(p.label)}<br>${escapeHtml(p.date)}</th>`).join('');

  const retestSection = (retest.items.length && !isEntranceStudent(student)) ? `
    <div class="card" data-rkey="retest">
      <h2>재시험 결과</h2>
      <p class="card-sub">오답 문항 쌍둥이문제 재시험 기록 · 메인 정답률과 별도 집계</p>
      <p class="card-sub">재시험에서의 재오답을 포함한 모든 오답 문항은 개별첨삭이 완료되었으며, 끝까지 추적 관리합니다.</p>
      <div class="pill-row" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); margin-bottom:12px;">
        <div class="pill-tile"><span class="pill-tag" style="background:var(--good)">재시험 정답률</span>
          <div class="pill-value tnum">${retest.overallPct}%(${retest.sumCorrected}/${retest.sumOriginal})</div>
        </div>
      </div>
      ${retest.items.map(it => `
        <div class="unit-row">
          <div class="unit-name">${escapeHtml(it.label)}</div>
          <div class="unit-count">오답 ${it.originalWrong}개</div>
          <div class="unit-bar-wrap">${buildBarRow(it.pct, it.pct < 70 ? 'var(--warn-dot)' : 'var(--good)')}</div>
          <div class="unit-pct tnum">${it.corrected}/${it.originalWrong}</div>
        </div>`).join('')}
    </div>` : '';

  // 학기가 둘 이상 섞인 시험지면 학기별 정답률 (체크박스로 PDF에서 뺄 수 있음)
  const termSection = (termStats && termStats.length >= 2) ? `
    <div class="card" data-rkey="term">
      <h2>학기별 정답률</h2>
      <p class="card-sub">시험지에 섞여 있는 학년·학기별로 나눈 정답률 · 기간 누적</p>
      ${termStats.map(u => `
        <div class="unit-row">
          <div class="unit-name">${escapeHtml(u.term.replace('-', ' ') + '학기')}</div>
          <div class="unit-count">${u.total}문항</div>
          <div class="unit-bar-wrap">${buildBarRow(u.pct, u.pct < 70 ? 'var(--warn-dot)' : 'var(--good)')}</div>
          <div class="unit-pct tnum">${u.pct}%</div>
        </div>`).join('')}
    </div>` : '';
  // 초등 입학테스트: 입학 후 먼저 채울 단원 상위 3개
  const firstFocusSection = (isEntranceStudent(student) && isElementaryGrade(student.examGrade || student.grade) && focusUnits && focusUnits.length) ? `
    <div class="card" data-rkey="first3">
      <h2>입학 후 먼저 채울 단원 TOP ${focusUnits.length}</h2>
      <p class="card-sub">이번 입학테스트에서 정답률이 낮았던 단원 순서 · 입학 후 가장 먼저 함께 다져갈 부분이에요</p>
      ${focusUnits.map((u, i) => `
        <div class="unit-row">
          <div class="unit-name"><b>${i + 1}</b> ${escapeHtml(u.title)}${u.caption ? `<span class="unit-sub">${escapeHtml(u.caption)}</span>` : ''}</div>
          <div class="unit-count">${u.total}문항 중 ${u.wrong}문항</div>
          <div class="unit-bar-wrap">${buildBarRow(u.pct, 'var(--warn-dot)')}</div>
          <div class="unit-pct tnum">${u.pct}%</div>
        </div>`).join('')}
    </div>` : '';

  const unitSection = unitBreakdown.length ? `
    <div class="card" data-rkey="unit">
      <h2>단원별 학습성과</h2>
      <p class="card-sub">교과서 중단원 기준 · 교육과정 단원 순서 · 기간 누적</p>
      ${unitBreakdown.map(u => `
        <div class="unit-row">
          <div class="unit-name">${u.cur ? `<span class="cur-no">${escapeHtml(u.cur.code)}</span>` : ''}${escapeHtml(typeGroupLabel(u.unit).title)}${u.cur ? `<span class="unit-sub">${escapeHtml(curCaption(u.cur, false))}</span>` : (typeGroupLabel(u.unit).caption ? `<span class="unit-sub">${escapeHtml(typeGroupLabel(u.unit).caption)}</span>` : '')}</div>
          <div class="unit-count">${u.total}문항</div>
          <div class="unit-bar-wrap">${buildBarRow(u.pct, u.pct < 70 ? 'var(--warn-dot)' : 'var(--data)')}</div>
          <div class="unit-pct tnum">${u.pct}%</div>
        </div>`).join('')}
    </div>` : '';

  const diffSection = difficulty ? `
    <div class="card" data-rkey="diff">
      <h2>난이도 분석</h2>
      <p class="card-sub no-print">문항별 난이도 1(하)~6(최상) · 시험지 분석 시 태그된 경우에만 표시${difficulty.manual ? ' · 전체 평균은 강사 지정값' : ''}</p>
      <div class="diff-row">
        <div class="diff-tile"><div class="label">전체 평균 난이도</div><div class="value tnum">${difficulty.avgAll}</div></div>
        ${difficulty.avgCorrect !== null ? `<div class="diff-tile"><div class="label">정답 문항 평균 난이도</div><div class="value tnum" style="color:var(--good)">${difficulty.avgCorrect}</div></div>` : ''}
        ${difficulty.avgWrong !== null ? `<div class="diff-tile"><div class="label">오답 문항 평균 난이도</div><div class="value tnum" style="color:var(--critical)">${difficulty.avgWrong}</div></div>` : ''}
      </div>
      ${difficulty.avgWrong !== null && difficulty.avgCorrect !== null ? `<p class="comment" style="margin-top:10px;">${
        difficulty.avgWrong > difficulty.avgCorrect + 0.5
          ? '오답 문항의 난이도가 정답 문항보다 뚜렷이 높아요 — 어려운 문제에서 막히는 경향이에요. 심화 개념 보완이 필요해 보여요.'
          : difficulty.avgWrong < difficulty.avgCorrect - 0.5
          ? '오답 문항 중 비교적 쉬운 문제가 섞여 있어요 — 실수(연산 실수, 문제 잘못 읽기 등)를 줄이는 훈련이 도움이 될 수 있어요.'
          : '정답·오답 문항의 난이도 차이가 크지 않아요 — 특정 난이도 구간보다는 유형 자체에 대한 이해를 더 살펴보면 좋겠어요.'
      }</p>` : ''}
    </div>` : '';

  const competencyLegend = `<div class="competency-legend">${Object.keys(COMPETENCY_LABELS).map(c => `
      <div class="competency-legend-item"><b>${escapeHtml(COMPETENCY_LABELS[c])}</b> — ${escapeHtml(COMPETENCY_DESCRIPTIONS[c]).replace(/\n/g, '<br>')}</div>`).join('')}</div>`;
  const radarSection = competencyStats.length >= 3 ? `
    <div class="card" data-rkey="radar">
      <h2>핵심역량</h2>
      <p class="card-sub">2022 개정 수학과목 5대 핵심역량 기준${competencyHasAnyData ? '' : ' · 역량이 태그된 시험지 없음'}</p>
      <div class="radar-wrap">${buildRadarSVG(competencyStats)}</div>
      ${competencyLegend}
    </div>` : '';

  const savedNote = stripAttitudeHeading(state.teacherNotes[studentId] || buildComment(student, points, typeStats, difficulty, unitBreakdown, retest));

  // "전체 정답률 추이" 그래프는 선택한 기간 그대로 항상 보여주고, 체크하면 원하는 기간을 직접 골라
  // 추이 그래프를 하나 더 "추가"로 붙일 수 있게 함 (기존 그래프를 대체하지 않음)
  const allScoredRounds = studentScoredRounds(studentId);
  const prevExtendToggle = document.getElementById('reportExtendTrendToggle');
  const extendChecked = prevExtendToggle ? prevExtendToggle.checked : false;
  let extendPoints = [], extendFromId = null, extendToId = null;
  if (extendChecked && allScoredRounds.length) {
    const prevFromSel = document.getElementById('reportExtendFromSel');
    const prevToSel = document.getElementById('reportExtendToSel');
    extendFromId = (prevFromSel && allScoredRounds.some(x => x.round.id === prevFromSel.value)) ? prevFromSel.value : allScoredRounds[0].round.id;
    extendToId = (prevToSel && allScoredRounds.some(x => x.round.id === prevToSel.value)) ? prevToSel.value : allScoredRounds[allScoredRounds.length - 1].round.id;
    extendPoints = computeStudentReport(studentId, extendFromId, extendToId).points;
  }

  // 평균 난이도 조절칸 — 1.0(하)~6.0(최상)을 0.5 단위로 고를 수 있음. 비워두면 시험지에 태그된 난이도로 자동 계산
  const diffOverrideVal = state.difficultyOverrides[studentId];
  const diffOptions = Array.from({ length: 11 }, (_, i) => 1 + i * 0.5).map(v => {
    const lo = difficultyLabelByN(Math.floor(v)), hi = difficultyLabelByN(Math.ceil(v));
    return `<option value="${v}"${Number(diffOverrideVal) === v ? ' selected' : ''}>${v.toFixed(1)} · ${lo === hi ? lo : lo + '~' + hi}</option>`;
  }).join('');

  // 또래 대비 보완 문항 (다른 학생들은 많이 맞힌 문제를 이 학생이 틀린 것) — 전체 인원수는 밝히지 않고 정답률(%)만 보여줌
  const weakSection = buildWeakSection(computeWeakQuestions(studentId, points), student);

  out.innerHTML = `
    <div class="sample-flag no-print">${studentId === EXAMPLE_STUDENT_ID
      ? '예시보고서 · 실제 학생이 아닌 가상의 예시(차캐슬)로 만든 보고서 형식 샘플이에요 · 어느 컴퓨터에서 열어도 항상 똑같이 보여요 · 학부모용 PDF에는 이 안내가 빠져요'
      : '실제 데이터 기반 보고서 미리보기 · 강사용 화면이며 학부모용 PDF에는 이 안내와 일부 내부 설명이 빠져요'}</div>
    <div class="card" data-rkey="masthead">
      <div class="masthead">
        <div>
          <div class="brand-line">${logoBlock()}</div>
          <h2>${isEntranceStudent(student) ? '입학테스트 분석보고서' : appScope() === 'elem' ? '데일리테스트 분석보고서' : '캐치유테스트 분석보고서'}${state.studentDone[studentId] ? '<span class="badge good no-print" style="margin-left:10px; vertical-align:middle;"><span class="dot"></span>채점입력 완료</span>' : ''}</h2>
        </div>
        <div class="meta">
          <div class="student-name-big">${escapeHtml(displayName(student.name))}</div>
          <div>${[student.school, student.grade].filter(Boolean).map(escapeHtml).join(' ')}</div>
          ${student.teacher ? `<div>담임: ${escapeHtml(teacherDisplayName(student.teacher))} ${teacherTitle(student.teacher)}</div>` : ''}
          <div>${isEntranceStudent(student) ? `출력일 ${escapeHtml(printDateText())}` : `기간 ${escapeHtml(first.date)} – ${escapeHtml(last.date)} (${points.length}회차)`}</div>
        </div>
      </div>
    </div>
    <div class="pill-row">
      <div class="pill-tile" data-rkey="pillGrade"><span class="pill-tag" style="background:var(--data)">예상 등급</span>
        <div class="pill-value tnum" style="font-size:${grade.label.includes('~') ? 17 : 21}px; white-space:nowrap;">${grade.label}</div>
        <div class="pill-compare">예상</div>
        <div class="no-print" style="margin-top:8px;">
          <select id="gradeOverrideSel" style="font-size:12px; padding:4px 6px; min-width:auto;">
            <option value="">예상 등급 자동 계산</option>
            ${['1', '2', '3', '4', '5', '1-2', '2-3', '3-4', '4-5'].map(v => `<option value="${v}"${String(state.gradeOverrides[studentId]) === v ? ' selected' : ''}>${v.replace('-', '~')}등급${v.includes('-') ? ' 예상' : '으로 수정'}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="pill-tile" data-rkey="pillRate"><span class="pill-tag" style="background:var(--good)">정답률</span>
        <div class="pill-value tnum">${overallPct}%</div>
      </div>
      <div class="pill-tile" data-rkey="pillCount"><span class="pill-tag" style="background:var(--type-2)">${totalQ}문항 채점</span>
        <div class="pill-value tnum">${totalQ}</div>
        <div class="pill-compare">기간 내 채점된 문항 수</div>
      </div>
      <div class="pill-tile" data-rkey="pillDiff"><span class="pill-tag" style="background:${!difficulty ? 'var(--muted)' : difficulty.avgAll <= 2 ? 'var(--good)' : difficulty.avgAll <= 4 ? 'var(--type-2)' : 'var(--critical)'}">시험 난이도</span>
        <div class="pill-value tnum">${difficulty ? difficultyLabelByN(difficulty.avgAll) : '—'}</div>
        <div class="pill-compare">${difficulty ? `평균 ${difficulty.avgAll} / 6` : '난이도 정보 없음'}</div>
        <div class="no-print" style="margin-top:8px;">
          <select id="difficultyOverrideSel" style="font-size:12px; padding:4px 6px; min-width:auto;">
            <option value="">평균 난이도 자동 계산</option>
            ${diffOptions}
          </select>
        </div>
      </div>
      ${delta <= 0 ? (() => {
        // 오르지 않은 경우(0 이하)엔 변화량 대신 이 기간 최고 기록을 보여줌 (학부모에게 굳이 부담되는 숫자를 앞세우지 않기 위함)
        const best = points.reduce((a, b) => (b.pct > a.pct ? b : a), points[0]);
        return `<div class="pill-tile" data-rkey="pillDelta"><span class="pill-tag" style="background:var(--good)">최고 기록</span>
        <div class="pill-value tnum up">${best.pct}%</div>
        <div class="pill-compare"><span style="white-space:nowrap;">${best.label}</span><br><span style="white-space:nowrap;">이 기간 가장 높은 정답률</span></div>
      </div>`;
      })() : `<div class="pill-tile" data-rkey="pillDelta"><span class="pill-tag" style="background:var(--good)">상승</span>
        <div class="pill-value tnum up">+${delta}%p</div>
        <div class="pill-compare"><span style="white-space:nowrap;">${first.label} ${first.pct}%</span><br><span style="white-space:nowrap;">→ ${last.label} ${last.pct}%</span></div>
      </div>`}
    </div>
    <div class="card" id="trendChartCard" data-rkey="trend">
      <h2>전체 정답률 추이</h2>
      <p class="card-sub">회차별 ${points[points.length-1].total}문항 기준</p>
      <div class="chart-wrap" id="trendChartWrap">${buildMainChartSVG(points)}</div>
      <label class="no-print" style="display:flex; align-items:center; gap:6px; font-size:12.5px; margin-top:10px;">
        <input type="checkbox" id="reportExtendTrendToggle"${extendChecked ? ' checked' : ''}> 다른 기간의 추이 그래프 추가로 보기
      </label>
    </div>
    <div class="card" id="teacherNoteCard" data-rkey="note">
      <h2>선생님 의견</h2>
      <p class="card-sub no-print">자동 요약 문장이 미리 입력되어 있음. 그대로 사용하거나 수정 가능하며, 버튼으로 AI가 이번 기간 데이터로 새 초안을 작성할 수도 있음.</p>
      <div class="inline-form no-print" style="margin-bottom:8px;">
        <button type="button" class="btn ghost" id="aiCommentBtn">AI 의견 초안 작성</button>
        <span id="aiCommentStatus" class="field-hint"></span>
      </div>
      <textarea class="teacher-note no-print" id="teacherNoteInput" placeholder="선생님 의견을 입력하거나 위 버튼으로 AI 초안을 작성하세요.">${escapeHtml(savedNote)}</textarea>
      ${isEntranceStudent(student) ? '' : `<details class="manual-fallback no-print attitude-picker">
        <summary>수업 태도 · 학습 성향 예시 문장 (눌러서 추가, 아래 의견에 그대로 들어가요)</summary>
        <p class="field-hint" style="margin:6px 0;">관찰한 내용과 맞는 문장만 선택. 추가한 뒤에도 수정 가능.</p>
        ${ATTITUDE_PHRASES.map((g, gi) => `<div class="attitude-group"><b>${g.cat}</b>${g.items.map((p, pi) => `<button type="button" class="phrase-chip" data-g="${gi}" data-p="${pi}">${escapeHtml(p.text)}</button>`).join('')}</div>`).join('')}
      </details>`}
      <p class="comment print-only">${savedNote ? escapeHtml(savedNote).replace(/\n/g, '<br>') : '(작성된 의견이 없어요)'}</p>
    </div>
    <div class="card" data-rkey="sw">
      <h2>대표 강점 · 취약 유형</h2>
      <p class="card-sub">선택한 기간 기준</p>
      <div class="summary-cols">
        <div class="summary-box good"><h3>대표 강점 유형</h3>${strengthsHtml}</div>
        <div class="summary-box watch"><h3>대표 취약 유형</h3>${watchHtml}</div>
      </div>
    </div>
    ${extendChecked ? `<div class="card" data-rkey="extend">
      <h2>추가 추이 그래프</h2>
      <p class="card-sub">${extendPoints.length ? `${escapeHtml(extendPoints[0].label)} – ${escapeHtml(extendPoints[extendPoints.length - 1].label)} 기준` : '채점 기록 없음'}</p>
      <div class="inline-form no-print" style="margin-bottom:10px;">
        <select id="reportExtendFromSel"></select>
        <span class="field-hint">부터</span>
        <select id="reportExtendToSel"></select>
        <span class="field-hint">까지</span>
      </div>
      <div class="chart-wrap">${buildMainChartSVG(extendPoints)}</div>
    </div>` : ''}
    <div class="card" data-rkey="types">
      <h2>유형별 정답률</h2>
      <p class="card-sub">최근 정답률${typeStats.some(t => t.cur) ? ' · 교육과정 단원 순서 · 번호는 단원-중단원 (예: 2-3 = 2단원의 3번째 중단원)' : ''}</p>
      <div class="type-grid">${typeCards}</div>
    </div>
    ${weakSection}
    ${firstFocusSection}
    ${termSection}
    ${retestSection}
    ${unitSection}
    ${diffSection}
    ${radarSection}
    <div class="card" data-rkey="table">
      <h2>회차별 상세 기록</h2>
      <p class="card-sub">유형별 정답률(%)</p>
      <div class="table-wrap">
        <table class="report-table">
          <thead><tr><th>유형</th>${headCells}<th>평균</th></tr></thead>
          <tbody>${totalRow}${tableRows}</tbody>
        </table>
      </div>
    </div>
  `;

  const difficultyOverrideSel = document.getElementById('difficultyOverrideSel');
  if (difficultyOverrideSel) {
    difficultyOverrideSel.addEventListener('change', () => {
      const v = difficultyOverrideSel.value;
      if (v) state.difficultyOverrides[studentId] = parseFloat(v);
      else delete state.difficultyOverrides[studentId];
      saveState();
      renderReportTab();
    });
  }

  setupReportPartToggles(out, studentId);
  weakImgPending = loadWeakImages(out).catch(e => console.warn(e));
  repairRoundDifficulties(points.map(p => p.roundId));

  const gradeOverrideSel = document.getElementById('gradeOverrideSel');
  if (gradeOverrideSel) {
    gradeOverrideSel.addEventListener('change', () => {
      const v = gradeOverrideSel.value;
      if (v) state.gradeOverrides[studentId] = v.includes('-') ? v : parseInt(v, 10);
      else delete state.gradeOverrides[studentId];
      saveState();
      renderReportTab();
    });
  }

  const extendTrendToggle = document.getElementById('reportExtendTrendToggle');
  if (extendTrendToggle) {
    extendTrendToggle.addEventListener('change', renderReportTab);
  }

  const extendFromSel = document.getElementById('reportExtendFromSel');
  const extendToSel = document.getElementById('reportExtendToSel');
  if (extendFromSel && extendToSel) {
    const opts = allScoredRounds.map(x => `<option value="${x.round.id}">${escapeHtml(x.label)} (${shortDate(x.date || x.round.date)})</option>`).join('');
    extendFromSel.innerHTML = opts;
    extendToSel.innerHTML = opts;
    extendFromSel.value = extendFromId;
    extendToSel.value = extendToId;
    extendFromSel.addEventListener('change', renderReportTab);
    extendToSel.addEventListener('change', renderReportTab);
  }

  const noteInput = document.getElementById('teacherNoteInput');
  if (noteInput) {
    noteInput.addEventListener('change', () => {
      noteInput.value = stripAttitudeHeading(noteInput.value);
      state.teacherNotes[studentId] = noteInput.value;
      saveState();
      out.querySelector('.print-only').innerHTML = noteInput.value ? escapeHtml(noteInput.value).replace(/\n/g, '<br>') : '(작성된 의견이 없어요)';
      toast('선생님 의견을 저장했어요.');
    });
  }

  out.querySelectorAll('.phrase-chip').forEach(chip => chip.addEventListener('click', () => {
    if (!noteInput) return;
    const phrase = ATTITUDE_PHRASES[chip.dataset.g].items[chip.dataset.p];
    noteInput.value = insertAttitudePhrase(noteInput.value, phrase);
    state.teacherNotes[studentId] = noteInput.value;
    saveState();
    out.querySelector('.print-only').innerHTML = escapeHtml(noteInput.value).replace(/\n/g, '<br>');
    chip.classList.add('used');
  }));

  const aiCommentBtn = document.getElementById('aiCommentBtn');
  if (aiCommentBtn) {
    aiCommentBtn.addEventListener('click', async () => {
      const status = document.getElementById('aiCommentStatus');
      aiCommentBtn.disabled = true;
      status.style.color = 'var(--muted)';
      status.textContent = '작성 중이에요...';
      let commentUsageText = '';
      try {
        const prompt = buildTeacherCommentPrompt(student, points, typeStats, overallPct, classAvgOverall, strengths, watch, difficulty, retest, unitBreakdown);
        const { text, stopReason, usage } = await callClaudeAPI({ content: [{ type: 'text', text: prompt }], maxTokens: 16000, effort: 'low' });
        commentUsageText = usageCostText(usage);
        if (!text.trim()) throw new Error(stopReason === 'max_tokens' ? 'AI가 답을 쓰기 전에 길이 한도에 걸렸어요. 다시 눌러주세요.' : 'AI 응답이 비어 있어요. 다시 눌러주세요.');
        noteInput.value = buildGreeting(student, points) + '\n\n' + stripPercentText(toFormalEndings(stripAttitudeHeading(text.trim())));
        state.teacherNotes[studentId] = noteInput.value;
        saveState();
        out.querySelector('.print-only').innerHTML = escapeHtml(noteInput.value).replace(/\n/g, '<br>');
        status.style.color = 'var(--good)';
        status.textContent = '작성 완료! 내용을 확인하고 필요하면 수정하세요.' + commentUsageText;
      } catch (err) {
        console.error(err);
        status.style.color = 'var(--critical)';
        status.textContent = '작성 실패: ' + err.message + commentUsageText;
      } finally {
        aiCommentBtn.disabled = false;
      }
    });
  }
}

function buildTeacherCommentPrompt(student, points, typeStats, overallPct, classAvgOverall, strengths, watch, difficulty, retest, unitBreakdown) {
  const period = `${points[0].date} ~ ${points[points.length - 1].date} (${points.length}회차)`;
  const typeLines = typeStats.filter(t => t.last !== null).map(t => `- ${t.name}${t.unit ? `(${t.unit})` : ''}: 최근 ${t.last}%, 기간평균 ${t.avg}%${t.delta !== null ? `, 변화 ${t.delta > 0 ? '+' : ''}${t.delta}%p` : ''}`).join('\n');
  const difficultyLine = difficulty ? `난이도: 전체 평균 ${difficulty.avgAll}/6, 정답 문항 평균 ${difficulty.avgCorrect ?? '—'}, 오답 문항 평균 ${difficulty.avgWrong ?? '—'}` : '';
  if (isEntranceStudent(student)) {
    const givenP = studentGivenName(student);
    const nickP = givenP + (hasBatchim(givenP) ? '이' : '');
    const entranceTypeLines = typeStats.filter(t => t.last !== null).map(t => `- ${t.name}${t.unit ? `(${t.unit})` : ''}: ${t.avg}%`).join('\n');
    return `당신은 수학학원 선생님입니다. 아래는 아직 학원에 다니지 않은 신입 예정 학생이 본 "입학테스트" 결과예요. 이 결과를 참고해서, 학부모님께 보여드릴 "선생님 의견"을 선생님이 손수 쓴 편지글처럼 4~6문장으로 써주세요.

[가장 중요한 점]
- 이 학생은 지금까지 우리 학원에 다닌 적이 없습니다. "그동안", "지난 몇 주간", "꾸준히 좋아지고 있다", "성장", "향상", "추이", "변화", "이전보다"처럼 다녀온 학생에게 쓰는 표현은 절대 쓰지 마세요. 오직 입학테스트 한 번으로 확인한 "지금의 실력"과 "앞으로 어떻게 시작할지"만 쓰세요.

[문체]
- 인사말("안녕하세요" 등)과 자기소개는 앞에 따로 붙으니 쓰지 말고, 바로 본문부터 시작하세요.
- 학생을 부를 때는 성을 빼고 "${nickP}"라고 부르세요 (예: "${nickP}${hasBatchim(nickP) ? '은' : '는'} 입학테스트에서 …"). 성까지 붙인 이름("${displayName(student.name)}")은 쓰지 마세요.
- 모든 문장은 "~습니다", "~입니다", "~하겠습니다"처럼 격식 있는 존댓말로 끝내고, "~어요/~에요/~해요"로 끝나는 문장은 쓰지 마세요. 선생님이 직접 쓴 편지처럼 쓰세요.
- [ ]로 감싼 제목이나 소제목은 절대 쓰지 마세요.
- 퍼센트(%)는 절대 쓰지 말고, 숫자도 거의 쓰지 마세요. 수준은 모두 말로 풀어서 아이를 분석하는 글로 쓰세요.
- "하락", "부진", "취약", "떨어진다" 같은 딱딱하거나 부정적인 단어는 피하고, 보완할 점은 "입학 후 함께 채워갈 부분", "차근차근 다져갈 부분"처럼 앞으로의 과제로 표현하세요. 다만 사실과 다르게 과장하거나 근거 없이 칭찬하지는 마세요.

[내용]
- 입학테스트에서 확인된 현재 수준과 잘 갖추고 있는 부분을 먼저, 그다음 입학 후 먼저 보완할 부분, 마지막에 이 결과를 바탕으로 한 수업 시작 계획을 한 문장으로 쓰세요.
- 데이터에 없는 사실(수업 태도, 숙제, 성격, 과거 학습 이력, 있었던 일 등)은 절대 지어내지 마세요. 이 앱은 그런 정보를 갖고 있지 않습니다.
- 결과는 본문 텍스트만 출력하세요 (따옴표, 마크다운, 별도 제목 없이).

학생: ${displayName(student.name)} (입학테스트 응시)
입학테스트 전체 정답률: ${overallPct}%
잘 갖춘 유형: ${strengths.length ? strengths.map(t => t.name).join(', ') : '없음'}
입학 후 먼저 다질 유형: ${watch.length ? watch.map(t => t.name).join(', ') : '없음'}
${difficultyLine}

유형별 상세:
${entranceTypeLines}`;
  }
  const wrongInfo = buildWrongAnalysisForPrompt(student, points);
  // 숫자·퍼센트를 그대로 넘기면 AI가 글에 그대로 옮겨 써서 숫자투성이가 되므로, 정답률은 말(수준)로 바꿔서 넘김
  const levelWord = pct => pct >= 95 ? '거의 완벽함' : pct >= 85 ? '탄탄함' : pct >= 70 ? '대체로 잘하지만 가끔 흔들림' : pct >= 50 ? '자주 흔들림, 보완 필요' : '아직 많이 어려워함';
  const trendWord = d => d === null ? '' : d >= 15 ? ', 처음보다 눈에 띄게 좋아짐' : d >= 5 ? ', 조금씩 좋아짐' : d <= -15 ? ', 최근 많이 흔들림' : d <= -5 ? ', 최근 조금 흔들림' : ', 비슷하게 유지';
  const unitLines = (unitBreakdown || []).map(u => `- ${u.unit}: ${levelWord(u.pct)}`).join('\n');
  const typeWordLines = typeStats.filter(t => t.last !== null).map(t => `- ${t.name}${t.unit ? `(${t.unit})` : ''}: 기간 전체 ${levelWord(t.avg)}, 최근 ${levelWord(t.last)}${trendWord(t.delta)}`).join('\n');
  // 재시험 기록이 없는 회차는 "재시험을 다 맞혀서 따로 적을 게 없었던 것"으로 봄 (보고서 재시험 표와 같은 기준)
  const rtDoneW = retest && retest.items ? retest.items : [];
  const rtWrong = rtDoneW.reduce((x, it) => x + it.originalWrong, 0), rtFixed = rtDoneW.reduce((x, it) => x + it.corrected, 0);
  const retestWord = !rtDoneW.length ? '틀린 문제가 거의 없어 재시험이 필요 없었음'
    : rtFixed >= rtWrong ? '틀린 문제를 재시험에서 전부 스스로 바로잡음'
    : rtFixed / rtWrong >= 0.7 ? '틀린 문제를 재시험에서 대부분 스스로 바로잡음, 몇 문제는 재시험에서도 다시 틀림'
    : rtFixed / rtWrong >= 0.4 ? '틀린 문제 중 절반 정도를 재시험에서 바로잡음, 나머지는 재시험에서도 다시 틀림'
    : '재시험에서도 다시 틀린 문제가 많음 (개념을 아직 확실히 잡지 못한 것으로 보임)';
  return `당신은 학생을 직접 가르치는 수학학원 담임 선생님(원장)입니다. 아래는 캐치유테스트에서 한 학생의 이번 기간 학습 데이터입니다. 이 데이터로 학생을 분석해서, 학부모님께 드릴 "선생님 의견" 본문을 써주세요.

[가장 중요한 점]
- 숫자로 보고하지 말고, 아이를 분석한 글을 쓰세요. 학부모님이 읽고 "우리 아이가 무엇을 잘하고, 어디서 왜 흔들리고, 앞으로 어떻게 해주실지"를 머리 아프지 않게 바로 알 수 있어야 합니다.
- 퍼센트(%)는 절대 쓰지 마세요. "몇 개 중 몇 개", "몇 번 문항", "난이도 몇", "몇 회차" 같은 숫자 나열도 쓰지 마세요. 숫자는 글 전체에서 꼭 필요할 때 한 번 정도만, 그것도 "매번 두세 문제 정도"처럼 말로 풀어서 쓰세요.
- 아래 데이터는 판단의 근거일 뿐입니다. 데이터를 그대로 옮기지 말고, 선생님이 아이를 지켜보고 내린 판단으로 바꿔 쓰세요 (예: "개념은 이해하고 있지만 조건이 여러 개 겹치면 마무리를 짓지 못하는 모습입니다", "아는 문제인데 서두르다 계산에서 놓치는 경우가 있습니다").

[문체 — 반드시 지킬 것]
- 모든 문장은 "~습니다", "~입니다", "~합니다", "~겠습니다", "~보입니다"처럼 격식 있는 존댓말로 끝내세요. "~어요", "~에요", "~해요", "~죠"로 끝나는 문장은 단 하나도 쓰지 마세요.
- 인사말("안녕하세요" 등)과 자기소개, 보고서 안내 문장은 앞에 따로 붙으니 쓰지 말고, "${studentGivenName(student)}${hasBatchim(studentGivenName(student)) ? '이는' : '는'} ..."처럼 학생 이름으로 바로 본문을 시작하세요.
- 학생을 직접 가르친 선생님이 학부모님께 쓰는 편지처럼, 따뜻하지만 막연한 칭찬 대신 구체적으로 짚어주세요. 필요하면 "저도 뿌듯합니다"처럼 선생님의 마음도 담으세요.
- "하락", "부진", "취약" 같은 딱딱한 단어는 피하고, 보완할 점은 "아직 완전히 자기 것으로 만들지 못한 부분", "조금 더 채워야 할 부분"처럼 표현하세요. 사실과 다르게 과장하지 마세요.
- [ ]로 감싼 제목, 소제목, 머리말, 따옴표, 마크다운을 절대 쓰지 마세요. 특히 "수업 태도", "학습 성향" 같은 제목 줄은 쓰지 마세요. 결과는 한 문단의 본문만 출력하세요.

[내용 — 아래 흐름으로 6~8문장, 단원 이름은 그대로 넣어서]
1. 잘하고 있는 단원: 탄탄한 단원을 이름으로 짚고, 처음보다 좋아진 단원이 있으면 함께 칭찬하세요.
2. 보완할 단원: 아직 흔들리는 단원을 이름으로 짚고, 왜 흔들리는지 분석하세요 — 개념이 아직 덜 잡힌 것인지, 여러 개념이 섞인 어려운 문제에서 마무리를 못 짓는 것인지, 아는 문제에서 실수하는 것인지.
3. 오답의 성격: 틀린 문제가 주로 "아직 모르는 것"인지 "실수"인지 말로 판단해 주세요. 판단 기준 — 재시험에서도 다시 틀렸거나 어려운 문제에서 틀린 것은 "아직 모르는 것", 쉬운~보통 문제인데 재시험에서 바로 맞힌 것은 "실수"로 보세요. 확실하지 않으면 "~로 보입니다"처럼 조심스럽게 쓰세요.
4. 재시험: 틀린 문제를 다시 풀 때 스스로 바로잡는 모습(또는 아직 다시 틀리는 부분)을 아이의 이해력·회복력과 연결해서 말하세요. 재시험에서 바로잡은 문제는 이제 이해한 것으로 보고 긍정적으로 써 주세요.
5. 앞으로의 지도 계획: 어느 단원을 어떤 방법으로 지도할지 구체적으로 쓰세요 (예: "모르는 것은 개념부터 다시 촘촘히 가르쳐 알 때까지, 실수는 검산 습관을 잡아 최대한 줄일 수 있도록 지도하겠습니다"). "~하겠습니다" 또는 "~하려고 합니다"로 마무리하세요.
- 데이터에 없는 사실(수업 태도, 숙제, 성격, 시험 등급, 있었던 일 등)은 절대 지어내지 마세요.

[참고할 글 예시 — 다른 학생 것이니 내용은 따라 하지 말고 말투와 분석하는 방식만 참고]
서윤이는 함수의 극한부터 미분계수와 미분가능성, 도함수의 계산, 접선의 방정식까지 미분의 핵심 흐름을 빠짐없이 이해하도록 탄탄하게 다져 놓았습니다. 특히 접선의 방정식 부분은 처음보다 눈에 띄게 좋아진 모습을 보여주어 지켜보는 저도 뿌듯합니다. 다만 속도·가속도 등 활용 부분은 아직 완벽히 이해하기까지 조금 더 노력이 필요한 모습이라, 얼른 채워가면 좋겠다고 생각합니다. 이 부분은 물리와도 관련이 깊기 때문에 서윤이는 곧 잘해낼 것이라고 봅니다. 아직 여러 개념이 합쳐진 복잡한 문제를 만나면 대부분 해결해 놓고도 마무리를 짓지 못하는 등 흔들리는 순간도 있지만, 부족한 부분을 지도해주고 다시 풀 때는 대부분 스스로 바로잡아내는 저력을 보여주어 확실히 이해하고 있다는 믿음이 들었습니다. 앞으로는 적분의 넓이와 속도·가속도 등 운동 관련 문제를 조금 더 집중적으로 다뤄서 전체적인 균형을 맞춰 보려고 합니다.

[학생 데이터 — 판단 근거로만 쓰고, 글에 숫자를 옮기지 말 것]
학생: ${displayName(student.name)}
측정 기간: ${points.length}회 시험
전체 수준: ${levelWord(overallPct)}
강점 유형: ${strengths.length ? strengths.map(t => t.name).join(', ') : '없음'}
보완할 유형: ${watch.length ? watch.map(t => t.name).join(', ') : '없음'}
${difficulty && difficulty.avgWrong !== null && difficulty.avgCorrect !== null ? (difficulty.avgWrong > difficulty.avgCorrect + 0.5 ? '오답 경향: 주로 어려운 문제에서 틀림' : difficulty.avgWrong < difficulty.avgCorrect - 0.5 ? '오답 경향: 쉬운 문제에서도 틀리는 경우가 섞여 있음 (실수 가능성)' : '오답 경향: 난이도와 크게 상관없이 고르게 틀림') : ''}
재시험: ${retestWord}

단원(중단원)별 수준:
${unitLines || '(단원 정보 없음)'}

유형별 수준과 변화:
${typeWordLines}

회차별 오답 문항 (판단 근거 — 난이도는 1 쉬움 ~ 6 아주 어려움, 글에 번호·개수를 쓰지 말 것):
${wrongInfo.roundLines || '(정보 없음)'}

오답 구성 요약 (판단 근거): ${wrongInfo.summary}`;
}

// AI 의견 프롬프트에 넣을 "회차별 오답 문항" 정리 — 각 오답이 어느 유형·몇 난이도였고 재시험에서 바로잡았는지를 적어서
// AI가 "모르는 것"과 "실수"를 근거를 가지고 나눠 쓸 수 있게 함 (채점 기록은 읽기만 함)
function buildWrongAnalysisForPrompt(student, points) {
  const resultsSource = student.id === EXAMPLE_STUDENT_ID ? EXAMPLE_RESULTS : state.results;
  const roundOf = id => state.rounds.find(r => r.id === id) || EXAMPLE_ROUNDS.find(r => r.id === id) || null;
  let easyWrong = 0, hardWrong = 0, fixedEasy = 0, stillAny = 0, fixedAny = 0, withRetest = 0;
  const lines = [];
  points.forEach(p => {
    const round = roundOf(p.roundId);
    const result = resultsSource.find(r => r.studentId === student.id && r.roundId === p.roundId);
    if (!round || !result) return;
    const wrong = [...new Set((result.wrong || []).map(Number))].sort((a, b) => a - b);
    const attempts = (state.retests || []).filter(rt => rt.studentId === student.id && rt.roundId === p.roundId).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const lastRt = attempts[attempts.length - 1];
    const stillSet = lastRt ? new Set((lastRt.stillWrong || []).map(Number)) : null;
    const items = wrong.map(q => {
      const t = (round.types || []).find(tt => (tt.questions || []).map(Number).includes(q));
      const name = t ? (t.unit ? typeGroupLabel(typeGroupKey(t)).title : t.name) : '유형 미지정';
      const dRaw = round.difficulty ? Number(round.difficulty[q] ?? round.difficulty[String(q)]) : NaN;
      const d = dRaw >= 1 && dRaw <= 6 ? dRaw : null;
      if (d !== null) { if (d >= 5) hardWrong++; else easyWrong++; }
      // 재시험 기록이 없으면 재시험을 다 맞힌 것(바로잡음)으로 봄 — 원장님 기준 (2026-11-18)
      let rt;
      withRetest++;
      if (stillSet && stillSet.has(q)) { rt = '재시험에서도 틀림'; stillAny++; }
      else { rt = '재시험에서 바로잡음'; fixedAny++; if (d !== null && d <= 4) fixedEasy++; }
      return `${q}번 ${name}${d !== null ? ` 난이도${d}` : ''} → ${rt}`;
    });
    lines.push(`- ${p.label} (${p.date}): ${p.total}문항 중 ${p.correct}개 정답, 오답 ${wrong.length}개${items.length ? `\n    ${items.join(' / ')}` : ''}`);
  });
  const sum = [];
  if (easyWrong || hardWrong) sum.push(`난이도 1~4 문항 오답 ${easyWrong}개, 난이도 5~6 문항 오답 ${hardWrong}개`);
  if (withRetest) sum.push(`재시험 본 오답 ${withRetest}개 중 ${fixedAny}개 바로잡음(그중 난이도 1~4라 실수로 볼 만한 것 ${fixedEasy}개), ${stillAny}개는 재시험에서도 틀림(아직 모르는 것)`);
  return { roundLines: lines.join('\n'), summary: sum.length ? sum.join(' · ') : '난이도·재시험 정보가 부족함' };
}

// AI가 혹시 "~어요/~에요"로 끝낸 문장을 격식체("~습니다/~입니다")로 바꿈 — 문장 끝(마침표·느낌표·줄끝 앞)만 고침
const FORMAL_ENDINGS = [
  ['있어요', '있습니다'], ['없어요', '없습니다'], ['겠어요', '겠습니다'], ['였어요', '였습니다'], ['었어요', '었습니다'],
  ['았어요', '았습니다'], ['했어요', '했습니다'], ['됐어요', '되었습니다'], ['줬어요', '주었습니다'], ['보였어요', '보였습니다'],
  ['거예요', '것입니다'], ['이에요', '입니다'], ['예요', '입니다'], ['보여요', '보입니다'], ['같아요', '같습니다'],
  ['싶어요', '싶습니다'], ['좋아요', '좋습니다'], ['돼요', '됩니다'], ['해요', '합니다'], ['봐요', '봅니다'],
];
// AI 초안에 퍼센트가 섞여 나오면 지움 — "(85%)", "(정답률 60%)"처럼 괄호 속 퍼센트는 괄호째 빼고,
// 문장 속 "80% 이상" 같은 표현은 그 앞뒤 말이 어색해지지 않게 "대부분"으로 바꿈 (선생님이 직접 쓴 글은 건드리지 않음)
function stripPercentText(text) {
  return String(text || '')
    .replace(/\s*[(（][^()（）]*\d+(?:\.\d+)?\s*%p?[^()（）]*[)）]/g, '')
    .replace(/\d+(?:\.\d+)?\s*%p?\s*(이상|넘게|가까이|정도|대|가량)?/g, '대부분');
}
function toFormalEndings(text) {
  let out = String(text || '');
  for (const [a, b] of FORMAL_ENDINGS) out = out.replace(new RegExp(a + '(?=\\s*(?:[.!?~^]|$))', 'gm'), b);
  // 남은 "맞혔어요/좋아졌어요"처럼 받침 ㅆ + 어요 → "~습니다"
  out = out.replace(/([가-힣])어요(?=\s*(?:[.!?~^]|$))/gm, (m, ch) => ((ch.charCodeAt(0) - 0xAC00) % 28 === 20 ? ch + '습니다' : m));
  return out;
}

// 이 요소를 더 쪼갤 수 있으면 쪼갤 자식 목록을 돌려줌 (표는 줄 단위로, 그 외엔 DOM 자식 단위로)
// — 페이지 넘어갈 때 문항/행 중간이 아니라 항상 "항목과 항목 사이"에서만 끊기게 하기 위함
function pdfSplittableChildren(el) {
  if (el.tagName === 'SVG') return [];
  if (el.tagName === 'TABLE') {
    const out = [];
    Array.from(el.children).forEach(c => {
      if (c.tagName === 'TBODY') Array.from(c.children).forEach(tr => out.push(tr));
      else out.push(c); // thead 등은 통째로
    });
    return out.filter(c => c.offsetHeight > 0);
  }
  if (el.classList && el.classList.contains('type-grid')) {
    // 그리드를 카드 한 장씩 쪼개서 캡처하면 좁은 카드 폭이 페이지 폭에 맞춰 억지로 확대돼 이상해 보이므로,
    // 여러 장씩 묶은 임시 그리드로 잘라서 원래처럼 여러 열로 보이게 캡처하고, 다 쓰고 나면 지움(data-pdf-temp로 표시)
    const items = Array.from(el.children).filter(c => c.offsetHeight > 0);
    if (items.length <= 1) return items;
    const width = el.getBoundingClientRect().width;
    const chunkSize = 6;
    const chunks = [];
    for (let i = 0; i < items.length; i += chunkSize) {
      const doc = el.ownerDocument;   // 아이폰용 숨은 창 안에서도 같은 문서에 붙여야 함
      const wrap = doc.createElement('div');
      wrap.className = 'type-grid';
      wrap.style.cssText = `position:fixed; left:-99999px; top:0; width:${width}px;`;
      wrap.dataset.pdfTemp = '1';
      items.slice(i, i + chunkSize).forEach(item => wrap.appendChild(item.cloneNode(true)));
      doc.body.appendChild(wrap);
      chunks.push(wrap);
    }
    return chunks;
  }
  return Array.from(el.children).filter(c => c.offsetHeight > 0);
}

// el을 캡처해서 ctx(페이지 커서)에 이어붙임. 한 페이지보다 크면 더 잘게 쪼갤 수 있는 만큼 재귀적으로 쪼개서
// 각 조각이 페이지 경계에서만 넘어가도록 함 — 정말 더 쪼갤 수 없는 조각만 최후 수단으로 강제 슬라이스함
async function pdfPlaceElement(pdf, el, ctx) {
  const canvas = await html2canvas(el, { scale: ctx.scale, backgroundColor: '#ffffff', useCORS: true });
  const imgH = canvas.height * ctx.contentWidth / canvas.width;

  if (imgH > ctx.pageContentH) {
    const kids = pdfSplittableChildren(el);
    if (kids.length > 1) {
      canvas.width = canvas.height = 0;   // 쪼개서 다시 찍을 거라 이 큰 그림은 바로 메모리에서 내림(폰 메모리 절약)
      for (const kid of kids) {
        await pdfPlaceElement(pdf, kid, ctx);
        if (kid.dataset && kid.dataset.pdfTemp === '1') kid.remove();
      }
      return;
    }
    // 더 쪼갤 수 없는데도 한 페이지보다 큰 경우에만 어쩔 수 없이 이미지째로 슬라이스
    pdfFlushPage(pdf, ctx, true);
    if (ctx.pageHasContent) { pdf.addPage(); ctx.y = ctx.marginY; ctx.pageHasContent = false; }
    let heightLeft = imgH, position = ctx.marginY;
    const imgData = canvas.toDataURL('image/jpeg', JPEG_Q);
    canvas.width = canvas.height = 0;
    pdf.addImage(imgData, 'JPEG', ctx.marginX, position, ctx.contentWidth, imgH, undefined, 'FAST');
    heightLeft -= ctx.pageContentH;
    while (heightLeft > 0) {
      position -= ctx.pageContentH;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', ctx.marginX, position, ctx.contentWidth, imgH, undefined, 'FAST');
      heightLeft -= ctx.pageContentH;
    }
    ctx.y = Infinity;
    ctx.pageHasContent = true;
    return;
  }

  if (ctx.pageHasContent && ctx.y + imgH > ctx.contentBottom) {
    pdfFlushPage(pdf, ctx, true);
    pdf.addPage();
    ctx.y = ctx.marginY;
    ctx.pageHasContent = false;
  }
  // 바로 그리지 않고 페이지에 모아뒀다가, 페이지가 다 찼을 때 남는 아래 여백을 요소 사이 간격에 나눠서 그림
  const pageImg = canvas.toDataURL('image/jpeg', JPEG_Q);
  canvas.width = canvas.height = 0;
  (ctx.pageItems = ctx.pageItems || []).push({ imgData: pageImg, y: ctx.y, h: imgH });
  ctx.y += imgH + ctx.gap;
  ctx.pageHasContent = true;
}

// 모아둔 요소들을 현재 PDF 페이지에 그림. justify가 켜져 있으면(=다음 페이지로 넘어가는 페이지) 아래에 남은 여백을
// 요소 사이 간격에 골고루 나눠서 아래만 휑하지 않게 함 (간격 하나당 최대 20mm까지만 벌려서 과하게 늘어지지 않게)
function pdfFlushPage(pdf, ctx, justify) {
  const items = ctx.pageItems || [];
  ctx.pageItems = [];
  if (!items.length) return;
  if (justify) {
    const last = items[items.length - 1];
    const leftover = Math.max(0, ctx.contentBottom - (last.y + last.h));
    const gapCount = items.length - 1;
    // 여백을 전부 요소 사이 간격에 몰아 위아래로 꽉 채우면 페이지가 너무 퍼져 보여서, 간격은 조금만
    // 벌리고(최대 10mm) 남는 여백은 블록 전체를 아래로 내려 페이지 가운데 쪽으로 모음
    const gapExtra = gapCount > 0 ? Math.min(leftover / gapCount, 10) : 0;
    const topOffset = (leftover - gapExtra * gapCount) / 2;
    items.forEach((it, i) => { it.y += topOffset + gapExtra * i; });
  }
  items.forEach(it => pdf.addImage(it.imgData, 'JPEG', ctx.marginX, it.y, ctx.contentWidth, it.h, undefined, 'FAST'));
}

// 리포트 맨 앞장 — 로고/학원명, 학생 이름, 측정 기간·회차 수, 담당 강사를 보여주는 표지 한 장
// 학원의 상징색인 빨간색 포인트 라인 + 페이지 대부분을 채우는 큰 테두리 박스로 격식있게 구성
async function pdfAddCoverPage(pdf, student, points) {
  const period = points.length ? `${points[0].date} – ${points[points.length - 1].date}` : '';
  const teacherTxt = student.teacher ? escapeHtml(teacherDisplayName(student.teacher)) + ' ' + teacherTitle(student.teacher) : '-';
  // 입학테스트 반 학생은 "캐치유테스트 분석보고서 / 측정 기간 N회차 / 담임" 대신 입학테스트 결과 표지를 따로 씀
  const entrance = isEntranceStudent(student);
  const fmtFull = iso => { const d = new Date(iso + 'T00:00:00'); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; };
  const testDates = Array.from(new Set(points.map(p => { const r = state.rounds.find(x => x.id === p.roundId); return r ? r.date : null; }).filter(Boolean))).sort();
  const takenTxt = testDates.length ? (testDates.length === 1 ? fmtFull(testDates[0]) : `${fmtFull(testDates[0])} – ${fmtFull(testDates[testDates.length - 1])}`) : escapeHtml(period);
  const coverTitle = entrance ? '입학테스트 분석보고서' : appScope() === 'elem' ? '데일리테스트 분석보고서' : '캐치유테스트 분석보고서';
  const infoItems = entrance
    ? [['학교/학년', escapeHtml(schoolGradeText(student.school, student.grade))], ['출력일', printDateText()], ['담당', student.teacher ? teacherTxt : '캐슬수학']]
    : [['학교/학년', escapeHtml(schoolGradeText(student.school, student.grade))], ['측정 기간', `${escapeHtml(period)} (${points.length}회차)`], ['담임', teacherTxt]];
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed; left:-99999px; top:0;';
  wrap.innerHTML = `
    <div style="width:794px; height:1123px; box-sizing:border-box; background:#fff; position:relative; font-family:'Noto Sans KR',sans-serif;">
      <div style="position:absolute; top:0; left:0; right:0; height:16px; background:#c8102e;"></div>
      <div style="position:absolute; top:52px; left:52px; right:52px; bottom:52px; border:3px solid #c8102e; box-sizing:border-box;">
        <div style="height:100%; box-sizing:border-box; display:flex; flex-direction:column; align-items:center; justify-content:space-between; padding:60px 48px;">
          <div style="display:flex; align-items:center; gap:12px;">
            <img src="logo.png" style="width:46px;height:46px;object-fit:contain;">
            <span style="font-weight:900; font-size:25px; letter-spacing:0.02em; color:#0b0b0b;">KASTLE MATH</span>
          </div>
          <div style="text-align:center;">
            <div style="width:70px; height:3px; background:#c8102e; margin:0 auto 30px;"></div>
            <div style="font-size:46px; font-weight:800; color:#0b0b0b; margin-bottom:16px;">${escapeHtml(displayName(student.name))}</div>
            <div style="font-weight:700; font-size:22px; color:#444444;">${coverTitle}</div>
            <div style="width:70px; height:3px; background:#c8102e; margin:30px auto 0;"></div>
          </div>
          <div style="width:100%;">
            <div style="border-top:1px solid #ddddd3; margin-bottom:22px;"></div>
            <div style="display:flex; justify-content:center; gap:64px; font-size:14px; color:#3a3a3a; text-align:center;">
              ${infoItems.map(([label, value]) => `<div><div style="color:#c8102e; font-weight:700; font-size:11.5px; letter-spacing:0.04em; margin-bottom:6px;">${label}</div>${value}</div>`).join('')}
            </div>
          </div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  try {
    const canvas = await html2canvas(wrap.firstElementChild, { scale: 2.5, backgroundColor: '#ffffff', useCORS: true });
    const imgData = canvas.toDataURL('image/jpeg', JPEG_Q);
    canvas.width = canvas.height = 0;
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  } finally {
    document.body.removeChild(wrap);
  }
}

/* ================= 보고서 모음 (보고서 탭 오른쪽) =================
 * 채점 데이터가 있는 학생을 모아 보여주고, PDF로 저장한 기록(state.reportLog)을 함께 보여줌.
 * 데이터가 남아 있으면 언제든 "보기"로 그 기간 보고서를 다시 열거나 "PDF 뽑기"로 바로 새 PDF를 저장할 수 있음 */
function reportArchiveStudents() {
  const ids = new Set(scopedRounds().map(r => r.id));
  const has = new Set(state.results.filter(x => ids.has(x.roundId)).map(x => x.studentId));
  return filterByCurrentTeacher(state.students).filter(s => has.has(s.id));
}
function renderReportArchive() {
  const box = document.getElementById('reportArchive');
  if (!box) return;
  if (!state.reportLog) state.reportLog = [];
  const q = ((document.getElementById('reportArchiveSearch') || {}).value || '').trim();
  const cur = document.getElementById('reportStudentSel').value;
  const withData = new Set(reportArchiveStudents().map(s => s.id));
  const logsBy = new Map();
  state.reportLog.forEach(l => { if (!logsBy.has(l.studentId)) logsBy.set(l.studentId, []); logsBy.get(l.studentId).push(l); });
  // 오른쪽에는 PDF 저장을 눌러 만든 보고서가 있는 학생만 보여줌 (현재 화면 범위·담당 선생님 기준)
  const students = filterByCurrentTeacher(state.students).filter(s => logsBy.has(s.id));
  const sid = new Set(students.map(s => s.id));
  const lastOf = s => { const a = logsBy.get(s.id); return a && a.length ? a[a.length - 1] : null; };
  const rows = students.filter(s => !q || (s.name || '').includes(q))
    .sort((a, b) => ((lastOf(b) ? lastOf(b).savedAt : 0) - (lastOf(a) ? lastOf(a).savedAt : 0)) || (a.name || '').localeCompare(b.name || '', 'ko'));
  const savedCount = state.reportLog.filter(l => sid.has(l.studentId)).length;
  const fmt = t => { const d = new Date(t); return `${d.getMonth() + 1}.${d.getDate()}`; };
  const rowHtml = s => {
    const l = lastOf(s), n = (logsBy.get(s.id) || []).length;
    const alive = withData.has(s.id);
    return `<div class="ra-row${s.id === cur ? ' active' : ''}" data-sid="${s.id}">
      <div class="ra-name">${escapeHtml(s.name)}<span>${s.class ? escapeHtml(s.class) : escapeHtml(s.grade || '')}</span></div>
      <div class="ra-sub">PDF ${fmt(l.savedAt)} 저장 · ${escapeHtml(l.fromDate || '')}~${escapeHtml(l.toDate || '')}${n > 1 ? ` · ${n}회` : ''}${alive ? '' : ' · 채점 데이터 없음'}</div>
      <div class="ra-actions">${alive ? '<button type="button" class="btn ghost" data-ra="open">보기</button><button type="button" class="btn" data-ra="pdf">PDF 저장</button>' : ''}</div>
    </div>`;
  };
  box.innerHTML = `<h2>보고서 모음</h2>
    <p class="card-sub">PDF 저장한 학생 ${students.length}명 · 저장한 보고서 ${savedCount}개</p>
    <input type="text" id="reportArchiveSearch" placeholder="이름 검색" value="${escapeHtml(q)}" style="width:100%; min-width:0; margin-bottom:8px;">
    <div class="ra-list">${rows.length ? rows.map(rowHtml).join('') : '<div class="empty-state">PDF 저장을 누르면 여기에 쌓여요.</div>'}</div>`;
  const search = document.getElementById('reportArchiveSearch');
  search.addEventListener('input', () => { const p = search.selectionStart; renderReportArchive(); const s2 = document.getElementById('reportArchiveSearch'); s2.focus(); try { s2.setSelectionRange(p, p); } catch (e) {} });
  box.querySelectorAll('.ra-row').forEach(row => {
    const o = row.querySelector('[data-ra=open]'), p = row.querySelector('[data-ra=pdf]');
    if (o) o.addEventListener('click', () => openArchivedReport(row.dataset.sid));
    if (p) p.addEventListener('click', async () => { openArchivedReport(row.dataset.sid); await exportReportPDF(); });
  });
}
// 그 학생의 보고서를 열음 — PDF로 저장했던 기간이 있으면 그 기간으로, 없으면 기본 기간으로
function openArchivedReport(studentId) {
  const rs = document.getElementById('reportStudentSel');
  if (![...rs.options].some(o => o.value === studentId)) { toast('이 학생은 지금 학생 목록에 없어요 (담당 선생님 선택을 확인하세요).'); return; }
  rs.value = studentId;
  populateReportRoundSelects();
  const l = (state.reportLog || []).filter(x => x.studentId === studentId).pop();
  const from = document.getElementById('reportFromSel'), to = document.getElementById('reportToSel');
  if (l && [...from.options].some(o => o.value === l.from) && [...to.options].some(o => o.value === l.to)) { from.value = l.from; to.value = l.to; }
  if (l && Array.isArray(l.excluded)) reportExcludedRounds[studentId] = new Set(l.excluded);
  renderReportTab();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function logReportPdf(data, fromId, toId) {
  if (!state.reportLog) state.reportLog = [];
  const pts = data.points;
  state.reportLog.push({ id: uid(), studentId: data.student.id, from: fromId, to: toId, excluded: [...reportExcludedSet(data.student.id)], fromDate: pts[0] ? pts[0].date : '', toDate: pts.length ? pts[pts.length - 1].date : '', savedAt: Date.now() });
  if (state.reportLog.length > 500) state.reportLog = state.reportLog.slice(-500);
  saveState();
  renderReportArchive();
}

const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const JPEG_Q = IS_IOS ? 0.82 : 0.95;   // 아이폰은 메모리가 작아서 그림 용량을 조금 줄임

// 아이폰: 진행 상황·완성 안내를 화면 위에 따로 띄움(보고서 화면이 다시 그려져도 안 사라지게). 만드는 중 사파리가 페이지를 다시 불러오면 어디서 끊겼는지 알 수 있게 기록해 둠
function pdfOverlay(msg, blob, name) {
  let box = document.getElementById('pdfOverlay');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pdfOverlay';
    box.className = 'no-print';
    box.style.cssText = 'position:fixed; left:12px; right:12px; bottom:70px; z-index:99999; background:#111; color:#fff; padding:14px 16px; border-radius:10px; font-size:15px; line-height:1.5; box-shadow:0 4px 20px rgba(0,0,0,.4);';
    document.body.appendChild(box);
  }
  box.textContent = '';
  const t = document.createElement('div'); t.textContent = msg; box.appendChild(t);
  if (blob) {
    const row = document.createElement('div'); row.style.cssText = 'display:flex; gap:8px; margin-top:10px;';
    const sb = document.createElement('button');
    sb.type = 'button'; sb.textContent = '📥 PDF 저장 · 공유';
    sb.style.cssText = 'flex:1; padding:12px; font-size:16px; font-weight:700; border:0; border-radius:8px; background:#c8102e; color:#fff;';
    sb.addEventListener('click', async () => {
      const file = new File([blob], name, { type: 'application/pdf' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
      } catch (e) { if (e && e.name === 'AbortError') return; }
      const url = URL.createObjectURL(blob);
      const w = window.open(url, '_blank');
      if (!w) { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    });
    const cb = document.createElement('button');
    cb.type = 'button'; cb.textContent = '닫기';
    cb.style.cssText = 'padding:12px 16px; font-size:16px; border:0; border-radius:8px; background:#444; color:#fff;';
    cb.addEventListener('click', () => box.remove());
    row.appendChild(sb); row.appendChild(cb); box.appendChild(row);
  }
}
async function pdfLiteFrame(target) {
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed; left:-10000px; top:0; width:900px; height:1400px; border:0; visibility:hidden;';
  document.body.appendChild(fr);
  const d = fr.contentDocument;
  const heads = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map(n => n.outerHTML).join('');
  const bodyCls = (document.body.className || '').replace(/\bexporting-pdf\b/g, '') + ' exporting-pdf';
  d.open();
  d.write(`<!doctype html><html><head><meta charset="utf-8"><base href="${location.href}">${heads}</head><body class="${bodyCls}"><div id="reportOutput">${target.innerHTML}</div></body></html>`);
  d.close();
  fr.style.visibility = 'visible';
  // 스타일·글꼴·그림이 다 불러와질 때까지 기다림
  await Promise.all(Array.from(d.querySelectorAll('link[rel="stylesheet"]')).map(l => (l.sheet ? null : new Promise(r => { l.addEventListener('load', r); l.addEventListener('error', r); setTimeout(r, 4000); }))));
  try { await Promise.race([d.fonts.ready, new Promise(r => setTimeout(r, 3000))]); } catch (e) {}
  await Promise.all(Array.from(d.images).map(im => (im.complete ? null : new Promise(r => { im.addEventListener('load', r); im.addEventListener('error', r); setTimeout(r, 4000); }))));
  await new Promise(r => setTimeout(r, 200));
  return fr;
}
function pdfProgress(step) {
  try { if (step) sessionStorage.setItem('pdfProgress', step); else sessionStorage.removeItem('pdfProgress'); } catch (e) {}
}
document.addEventListener('DOMContentLoaded', () => {
  let p = null;
  try { p = sessionStorage.getItem('pdfProgress'); } catch (e) {}
  if (p) {
    pdfProgress('');
    setTimeout(() => pdfOverlay('PDF를 만드는 중에 화면이 다시 불러와졌어요 (' + p + '에서 멈춤). 폰 메모리가 모자랐을 수 있어요.'), 800);
    setTimeout(() => { const b = document.getElementById('pdfOverlay'); if (b) b.remove(); }, 20000);
  }
});

async function exportReportPDF() {
  const btn = document.getElementById('pdfExportBtn');
  const status = document.getElementById('pdfExportStatus');
  let target = document.getElementById('reportOutput');
  let liteFrame = null;
  if (!target || !target.children.length) { status.textContent = '먼저 보고서를 생성하세요.'; return; }
  if (typeof html2canvas === 'undefined' || typeof window.jspdf === 'undefined') {
    status.style.color = 'var(--critical)';
    status.textContent = 'PDF 기능을 불러오지 못했어요 (인터넷 연결을 확인해주세요).';
    return;
  }
  const studentId = document.getElementById('reportStudentSel').value;
  const fromRoundId = document.getElementById('reportFromSel').value;
  const toRoundId = document.getElementById('reportToSel').value;
  const data = computeStudentReport(studentId, fromRoundId, toRoundId, reportExcludedSet(studentId));
  if (!data || !data.points.length) { status.textContent = '먼저 보고서를 생성하세요.'; return; }

  btn.disabled = true;
  status.style.color = 'var(--muted)';
  status.textContent = 'PDF 생성 중이에요...';
  const lite = IS_IOS || window.__PDF_LITE;
  if (!lite) document.body.classList.add('exporting-pdf');
  try {
    try { await weakImgPending; } catch (e) { /* 문제 그림을 못 불러와도 보고서는 만듦 */ }   // 보완 문항의 문제 그림이 다 뜬 뒤에 캡처
    if (lite) {
      // 아이폰: 앱 전체 화면을 매번 복사해서 찍으면 메모리가 모자라 사파리가 꺼지므로, 보고서만 담은 가벼운 숨은 창(너비 900)에서 찍음
      pdfProgress('보고서 준비 단계');
      liteFrame = await pdfLiteFrame(target);
      target = liteFrame.contentDocument.getElementById('reportOutput');
    }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4', true);
    const marginX = 10, marginY = 10, gap = 4;
    const ctx = {
      scale: IS_IOS ? 2 : 3, marginX, marginY, gap,
      contentWidth: 210 - marginX * 2,
      contentBottom: 297 - marginY,
      pageContentH: 297 - marginY * 2,
      y: marginY, pageHasContent: false,
    };

    // "겉표지 포함"을 끄면 겉표지와 뒷면 빈 페이지 없이 본문부터 바로 시작함
    const includeCover = !((state.reportHidden[studentId] || []).includes('cover'));
    if (includeCover) {
      if (IS_IOS) { pdfProgress('겉표지 만드는 단계'); pdfOverlay('PDF 만드는 중이에요… (겉표지)'); await new Promise(r => setTimeout(r, 60)); }
      await pdfAddCoverPage(pdf, data.student, data.points);
      pdf.addPage();
      // 겉표지 뒷면이 비도록 빈 페이지를 하나 더 끼워 넣음 — 양면 인쇄해도 겉표지는 단면으로 나오고,
      // 본문은 그다음 용지 앞면부터 시작하게 됨
      pdf.addPage();
    }

    // 카드(섹션) 단위로 따로 캡처해서, 한 페이지에 안 들어가면 카드 안의 항목(문항/행) 단위까지
    // 재귀적으로 쪼개 붙여서 어중간하게 잘리는 부분 없이 항상 항목 경계에서만 페이지가 넘어가게 함
    const blocks = Array.from(target.children).filter(el => !el.classList.contains('no-print') && el.offsetHeight > 0);

    // 첫 페이지(마스트헤드~전체 정답률 추이~선생님 의견)가 한 장에 다 들어가도록,
    // 선생님 의견이 길어서 넘칠 것 같으면 그래프(전체 정답률 추이)를 세로로 납작하게 줄여서 맞춤
    const chartCard = target.querySelector('#trendChartCard');
    const chartWrap = target.querySelector('#trendChartWrap');
    const noteCard = target.querySelector('#teacherNoteCard');
    const chartIdx = blocks.indexOf(chartCard);
    const noteIdx = blocks.indexOf(noteCard);
    let restoreChart = null;
    if (chartCard && chartWrap && noteCard && chartIdx !== -1 && noteIdx === chartIdx + 1) {
      const refWidthPx = chartCard.getBoundingClientRect().width || 1;
      const mmPerPx = ctx.contentWidth / refWidthPx;
      const measureOverflowMM = () => {
        let sumMM = 0;
        for (let i = 0; i <= noteIdx; i++) {
          if (i > 0) sumMM += ctx.gap;
          sumMM += blocks[i].getBoundingClientRect().height * mmPerPx;
        }
        return sumMM - ctx.pageContentH + 1; // 1mm 여유
      };
      let overflow = measureOverflowMM();
      if (overflow > 0) {
        const originalPlotH = 194, minPlotH = 30;
        restoreChart = chartWrap.innerHTML;
        // 그래프 카드는 그림 영역(plotH) 말고도 제목·여백·축 글자 높이가 고정이라 한 번에 비율로 계산하면 덜 줄어듦 —
        // 실제로 줄여보고 다시 재서, 한 페이지에 들어올 때까지 몇 번 더 줄임 (SVG 높이는 plotH+68에 비례)
        let plotH = originalPlotH;
        for (let i = 0; i < 8 && overflow > 0 && plotH > minPlotH; i++) {
          const svg = chartWrap.querySelector('svg');
          const pxPerPlotUnit = svg ? svg.getBoundingClientRect().height / (plotH + 68) : 1;
          plotH = Math.max(minPlotH, Math.floor(plotH - (overflow / mmPerPx) / pxPerPlotUnit));
          chartWrap.innerHTML = buildMainChartSVG(data.points, plotH);
          overflow = measureOverflowMM();
        }
        // 그래프를 최소로 줄여도 의견이 첫 페이지에 안 들어가서 어차피 다음 페이지로 넘어가는 경우엔,
        // 그래프를 괜히 납작하게 만들지 않고 원래 크기 그대로 둠
        if (overflow > 0) {
          chartWrap.innerHTML = restoreChart;
          restoreChart = null;
        }
      }
    }

    try {
      for (let i = 0; i < blocks.length; i++) {
        if (IS_IOS) {
          pdfProgress(`${i + 1}/${blocks.length}번째 칸`);
          pdfOverlay(`PDF 만드는 중이에요… (${i + 1}/${blocks.length}) 화면을 끄거나 다른 앱으로 가지 마세요.`);
          await new Promise(r => setTimeout(r, 60));   // 메모리 정리할 틈
        }
        await pdfPlaceElement(pdf, blocks[i], ctx);
        // 선생님 의견 바로 다음 블록(대표 강점·취약 유형)은 여백이 남더라도 항상 새 페이지에서 시작하게 함 —
        // "예상등급~전체 정답률 추이~선생님 의견"까지가 한 페이지, 그다음부터 새 페이지로 딱 나뉘도록
        if (i === noteIdx && i < blocks.length - 1) {
          pdfFlushPage(pdf, ctx, false);
          pdf.addPage();
          ctx.y = ctx.marginY;
          ctx.pageHasContent = false;
        }
      }
      pdfFlushPage(pdf, ctx, false);
    } finally {
      if (restoreChart !== null) chartWrap.innerHTML = restoreChart;
    }

    // 3번째 페이지(겉표지·공백페이지 다음, 본문 시작)부터 페이지 하단 가운데에 쪽번호를 매김 —
    // 겉표지·공백페이지는 숫자를 안 매기므로 본문 기준 1페이지부터 시작함
    const totalPages = pdf.getNumberOfPages();
    const bodyStart = includeCover ? 3 : 1;
    for (let p = bodyStart; p <= totalPages; p++) {
      pdf.setPage(p);
      pdf.setFontSize(9);
      pdf.setTextColor(150, 150, 150);
      pdf.text(`- ${p - bodyStart + 1} -`, 105, 291, { align: 'center' });
    }

    // 파일명 맨 앞에 "발행월"을 붙임 — 리포트에 포함된 마지막 회차가 속한 달 기준
    // (예: 8월4주차~9월4주차 리포트는 9월, 9월3주차~10월3주차 리포트는 10월)
    const lastPoint = data.points[data.points.length - 1];
    const lastRound = lastPoint ? state.rounds.find(r => r.id === lastPoint.roundId) : null;
    const reportMonth = lastRound ? new Date(lastRound.date + 'T00:00:00').getMonth() + 1 : '';
    const pdfName = isEntranceStudent(data.student)
      ? `캐슬수학입학테스트_${displayName(data.student.name)}.pdf`
      : `${reportMonth ? reportMonth + '월' : ''}캐치유분석보고서_${displayName(data.student.name)}.pdf`;
    status.style.color = 'var(--good)';
    if (IS_IOS) {
      // 아이폰·아이패드 사파리: 오래 걸린 뒤 자동 저장은 막히는 일이 많아서, 다 만든 뒤 "저장" 버튼을 새로 눌러 저장·공유하게 함
      pdfProgress('PDF 파일 합치는 단계');
      const blob = pdf.output('blob');
      pdfProgress('');
      status.textContent = 'PDF를 만들었어요. 화면 아래 버튼으로 저장하세요.';
      pdfOverlay('PDF를 다 만들었어요. 아래 버튼을 누르세요.', blob, pdfName);
    } else {
      pdf.save(pdfName);
      status.textContent = 'PDF를 저장했어요.';
    }
    logReportPdf(data, fromRoundId, toRoundId);
  } catch (err) {
    console.error(err);
    status.style.color = 'var(--critical)';
    status.textContent = 'PDF 생성 실패: ' + err.message;
    if (IS_IOS) { pdfProgress(''); pdfOverlay('PDF 생성 실패: ' + (err && err.message ? err.message : err)); }
  } finally {
    document.body.classList.remove('exporting-pdf');
    if (liteFrame) liteFrame.remove();
    btn.disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('reportStudentSel').addEventListener('change', renderReportTab);
  document.getElementById('reportFromSel').addEventListener('change', renderReportTab);
  document.getElementById('reportToSel').addEventListener('change', renderReportTab);
  document.getElementById('pdfExportBtn').addEventListener('click', exportReportPDF);
});

/* ================= 백업 (캐치유테스트 + 교재 채점이 한 파일) ================= */

function downloadTextFile(text, filename) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function textbookWrongCount() {
  return (state.textbook && state.textbook.results ? state.textbook.results : []).reduce((a, r) => a + (r.wrong ? r.wrong.length : 0), 0);
}
// "내보내기" 버튼 — 캐치유테스트 화면과 교재 화면 어디서 눌러도 같은 파일(모든 데이터)이 나옴
function exportBackupManual() {
  const d = new Date();
  const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  downloadTextFile(JSON.stringify(state, null, 2), `${stamp}학생누적채점데이터.json`);
  toast(`백업 파일을 내보냈어요 (학생 ${state.students.length}명 · 교재 틀린 문제 ${textbookWrongCount()}개 포함).`);
}
function importBackupFromFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data.students || !data.rounds || !data.results) throw new Error('형식 오류');
      if (!data.teacherNotes) data.teacherNotes = {};
      if (!data.retests) data.retests = [];
      if (!data.gradeOverrides) data.gradeOverrides = {};
      if (!data.difficultyOverrides) data.difficultyOverrides = {};
      if (!data.reportHidden) data.reportHidden = {};
      if (!data.textbook) data.textbook = { books: [], results: [] };
      if (!Array.isArray(data.textbook.results)) data.textbook.results = [];
      if (!data.studentDone) data.studentDone = {};
      if (!data.studentMemo) data.studentMemo = {};
      if (!data.studentMemoRetest) data.studentMemoRetest = {};
      if (!confirm('현재 데이터를 덮어씁니다. 계속할까요?')) return;
      state = data;
      saveState();
      renderAll();
      toast('데이터를 가져왔어요.');
    } catch (err) {
      alert('올바른 백업 파일이 아니에요.');
    }
  };
  reader.readAsText(file);
}

// 자동 백업: 대문에 들어올 때마다 백업 파일을 자동으로 내려받음. 파일 이름은 캐슬백업_0001.json처럼 번호만 올라가고 덮어쓰지 않음
// (번호는 이 컴퓨터 브라우저에 저장된 마지막 번호에서 이어짐)
const AUTO_BACKUP_KEY = 'catchu_auto_backup';
const AUTO_BACKUP_SEQ_KEY = 'catchu_backup_seq';
const AUTO_BACKUP_DATE_KEY = 'catchu_backup_date';
function todayKey() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function autoBackupEnabled() { try { return localStorage.getItem(AUTO_BACKUP_KEY) !== 'off'; } catch (e) { return true; } }
function setAutoBackupEnabled(on) { try { localStorage.setItem(AUTO_BACKUP_KEY, on ? 'on' : 'off'); } catch (e) {} }
function runAutoBackup() {
  if (!autoBackupEnabled()) return false;
  // 아직 아무 데이터도 없을 때는 빈 파일을 쌓지 않음
  if (!state.students.length && !state.results.length && !textbookWrongCount()) return false;
  // 오늘 이미 자동 백업을 했으면 건너뜀 (하루에 한 번만)
  try { if (localStorage.getItem(AUTO_BACKUP_DATE_KEY) === todayKey()) return false; } catch (e) {}
  let seq = 0;
  try { seq = parseInt(localStorage.getItem(AUTO_BACKUP_SEQ_KEY) || '0', 10) || 0; } catch (e) {}
  seq += 1;
  try { localStorage.setItem(AUTO_BACKUP_SEQ_KEY, String(seq)); localStorage.setItem(AUTO_BACKUP_DATE_KEY, todayKey()); } catch (e) {}
  const name = `캐슬백업_${String(seq).padStart(4, '0')}.json`;
  const text = JSON.stringify(state, null, 2);
  downloadTextFile(text, name);
  toast(`자동 백업 파일을 내려받았어요: ${name} (${(text.length / 1024 / 1024).toFixed(1)}MB)`);
  return name;
}

/* ================= 데이터 관리 ================= */

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('exportBtn').addEventListener('click', exportBackupManual);

  document.getElementById('exportRosterBtn').addEventListener('click', () => {
    // 채점 기록 없이 이름·학교·학년·반·담당 선생님만 담음 — "학생 명단 가져오기"에 그대로 쓸 수 있는 형식.
    // 상단에 담당 선생님이 선택되어 있어도 그 필터와 무관하게 항상 전체 학생을 내보냄
    const roster = state.students.map(s => ({
      name: s.name, grade: s.grade || '', school: s.school || '', class: s.class || '', teacher: s.teacher || '',
    }));
    const blob = new Blob([JSON.stringify(roster, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
    a.href = url; a.download = `${stamp}학생명단_전체.json`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    toast(`학생 명단 ${roster.length}명을 내보냈어요.`);
  });

  document.getElementById('seedBtn').addEventListener('click', () => {
    if (!confirm('예시 데이터를 불러올까요? (현재 데이터가 있다면 먼저 백업하세요)')) return;
    seedDemoData();
    renderAll();
    switchTab('report');
    document.getElementById('reportStudentSel').value = state.students[0].id;
    renderReportTab();
    toast('예시 데이터를 불러왔어요.');
  });
});

function seedDemoData() {
  const types = [
    { name: '수와 연산', unit: '자연수의 혼합계산', questions: [1,2,3,4,5,6] },
    { name: '도형', unit: '평면도형의 이동', questions: [7,8,9,10,11,12] },
    { name: '측정', unit: '어림하기와 들이·무게', questions: [13,14,15,16,17,18] },
    { name: '규칙성', unit: '규칙과 대응', questions: [19,20,21,22,23,24] },
    { name: '문장제/문제해결', unit: '문제해결 전략', questions: [25,26,27,28,29,30] },
  ].map((t, i) => ({ ...t, color: TYPE_COLORS[i % TYPE_COLORS.length] }));

  const difficulty = {};
  [1,7,13,19,25].forEach(q => difficulty[q] = 1);
  [2,3,8,9,14,15,20,21,26,27].forEach(q => difficulty[q] = 2);
  [4,5,10,11,16,17,22,23,28].forEach(q => difficulty[q] = 3);
  [6,12,18,24,29].forEach(q => difficulty[q] = 4);
  [30].forEach(q => difficulty[q] = 5);

  // 문항별 역량 — 같은 유형 안에서도 문항마다 다를 수 있음을 보여주는 예시
  const competency = {
    1:'문제해결', 2:'문제해결', 3:'추론', 4:'문제해결', 5:'문제해결', 6:'추론',
    7:'추론', 8:'추론', 9:'정보처리', 10:'추론', 11:'추론', 12:'추론',
    13:'정보처리', 14:'정보처리', 15:'정보처리', 16:'연결', 17:'정보처리', 18:'정보처리',
    19:'연결', 20:'연결', 21:'연결', 22:'추론', 23:'연결', 24:'연결',
    25:'의사소통', 26:'의사소통', 27:'의사소통', 28:'문제해결', 29:'의사소통', 30:'의사소통',
  };

  const dates = ['2026-08-14', '2026-08-21', '2026-08-28', '2026-09-04', '2026-09-11']; // 매주 금요일
  const rounds = dates.map(date => ({ id: uid(), date, grade: '초4', total: 30, types, difficulty, competency }));

  const wrongByRound = [
    [2,5, 7,9,11, 14,17, 20,23, 26,29],
    [3, 8,10,12, 15,18, 21, 27,30],
    [4, 9,11, 13,16,18, 22,24, 28,30],
    [7,10, 17, 23, 25,29],
    [12, 18, 26,30],
  ];
  const studentId = uid();
  const student = { id: studentId, name: '김민준', grade: '초4', class: 'A반' };
  const results = rounds.map((r, i) => ({ id: uid(), studentId, roundId: r.id, wrong: wrongByRound[i] }));

  // a couple of classmates on the same rounds, so 반 평균 comparisons have something to show
  const classmateNames = ['이서연', '박도윤'];
  const classmateWrongByRound = [
    [[1,6, 8,10, 15, 21,24, 28], [3, 9, 16,17, 22, 27,29,30], [2, 7,8, 14,16,18, 20, 26], [5, 11, 18, 26,27,28], [9, 16, 24, 28,29,30]],
    [[4, 10,12, 16, 19,20,22, 27], [2,6, 8, 17, 23, 28,29], [1, 8,10, 15,17, 21,23, 27,29], [8, 14, 22, 28], [6,11, 17, 23,25]],
  ];
  const classmates = classmateNames.map((name, ci) => {
    const id = uid();
    return { student: { id, name, grade: '초4', class: 'A반' }, results: rounds.map((r, i) => ({ id: uid(), studentId: id, roundId: r.id, wrong: classmateWrongByRound[ci][i] })) };
  });

  // 1회차 오답([2,5,7,9,11,14,17,20,23,26,29]) 중 대부분을 재시험에서 교정한 예시
  const retests = [
    { id: uid(), studentId, roundId: rounds[0].id, date: '2026-08-17', stillWrong: [9, 26] },
  ];

  state = {
    students: [student, ...classmates.map(c => c.student)],
    rounds,
    results: [...results, ...classmates.flatMap(c => c.results)],
    retests,
    teacherNotes: {
      [studentId]: '민준이는 이번 4주간 차분하게 문제를 풀어가는 흐름을 보였습니다. 수와 연산, 규칙성 유형은 기본기가 탄탄하게 자리 잡았고, 도형과 측정도 꾸준히 좋아지는 중입니다. 다만 문장제·문제해결 유형에서 정체가 이어지고 있어, 다음 학습에서는 문제를 끝까지 읽고 조건을 정리하는 연습을 함께 해보려 합니다.',
    },
    gradeOverrides: {},
    difficultyOverrides: {},
    reportHidden: {},
    textbook: { books: [], results: [] },
    sharedRoundIds: [],
    studentDone: {},
    studentMemo: {},
    studentMemoRetest: {},
  };
  saveState();
}

/* ================= 예시(가짜) 학생 정리 =================
 * "예시 데이터 불러오기"(seedDemoData)로 들어온 A반 가짜 학생(김민준·이서연·박도윤 등)을 찾아서,
 * 확인창에 이름을 보여주고 승인하면 채점·재시험·메모 기록과 함께 지움. 로그인한 상태에서만 확인하고,
 * "취소"를 누르면 이번 접속에서는 다시 묻지 않음 */
function isDemoSeedRound(r) {
  const t = r.types && r.types[0];
  return r.grade === '초4' && r.total === 30 && !r.title && !r.examPath && !!t && t.name === '수와 연산' && t.unit === '자연수의 혼합계산';
}
function deleteStudentsCompletely(ids, roundIds) {
  const has = x => ids.has(x);
  state.students = state.students.filter(s => !has(s.id));
  state.results = state.results.filter(r => !has(r.studentId));
  state.retests = (state.retests || []).filter(r => !has(r.studentId));
  [state.teacherNotes, state.studentMemo, state.studentMemoRetest, state.studentDone].forEach(o => {
    if (o) Object.keys(o).forEach(k => { if (has(k) || [...ids].some(id => k.startsWith(id + '|'))) delete o[k]; });
  });
  if (state.textbook && Array.isArray(state.textbook.results)) state.textbook.results = state.textbook.results.filter(r => !has(r.studentId));
  if (roundIds && roundIds.size) {
    state.rounds = state.rounds.filter(r => !roundIds.has(r.id));
    state.results = state.results.filter(r => !roundIds.has(r.roundId));
    state.retests = state.retests.filter(r => !roundIds.has(r.roundId));
  }
}
let demoCleanAsked = false, demoCleanMisses = 0;
function maybeCleanDemoStudents() {
  if (demoCleanAsked) return true;
  if (!(window.KMMS && window.KMMS.ready) || window.KMMS.demo || !window.__appReady) return false;
  const fake = state.students.filter(s => s.class === 'A반');
  if (!fake.length) { demoCleanMisses++; return demoCleanMisses >= 6; }
  demoCleanAsked = true;
  try { if (sessionStorage.getItem('catchu_demo_clean_skip')) return true; } catch (e) {}
  const ids = new Set(fake.map(s => s.id));
  const demoRounds = new Set(state.rounds.filter(r => isDemoSeedRound(r) && !state.results.some(x => x.roundId === r.id && !ids.has(x.studentId))).map(r => r.id));
  const msg = `예시(가짜) 데이터로 보이는 A반 학생 ${fake.length}명을 삭제할까요?\n\n${fake.map(s => `· ${s.name}${s.grade ? ' (' + s.grade + ')' : ''}`).join('\n')}\n\n이 학생들의 채점·재시험·메모 기록${demoRounds.size ? `과 예시 시험지 ${demoRounds.size}개` : ''}도 함께 지워져요.`;
  if (!confirm(msg)) { try { sessionStorage.setItem('catchu_demo_clean_skip', '1'); } catch (e) {} return true; }
  deleteStudentsCompletely(ids, demoRounds);
  saveState();
  renderAll();
  toast(`예시 학생 ${fake.length}명을 삭제했어요.`);
  return true;
}
document.addEventListener('DOMContentLoaded', () => {
  const timer = setInterval(() => { if (maybeCleanDemoStudents()) clearInterval(timer); }, 3000);
});

/* ================= init ================= */

function renderAll() {
  const logoEl = document.getElementById('topbarLogo');
  if (logoEl) logoEl.innerHTML = logoBlock();
  renderStudents();
  resetRoundForm();
  renderRounds();
  populateSelects();
  renderScoreTab();
  renderRetestTab();
  renderReportTab();
  if (typeof renderTextbook === 'function') renderTextbook();
  // 다른 선생님이 바꾼 단원명이 서버에서 들어오면 피드백 문자 탭도 최신으로
  try { const fp = document.getElementById('panel-feedback'); if (fp && fp.classList.contains('active')) renderFeedbackTab(); } catch (e) { console.warn(e); }
}

function populateCurrentTeacherSel() {
  const sel = document.getElementById('currentTeacherSel');
  sel.innerHTML = teacherSelectHtml();
  sel.value = getCurrentTeacher();
}

/* ================= 대문 / 화면 전환 ================= */

// 화면은 세 가지 — landing(대문), catchu(캐치유테스트 분석: 기존 앱 그대로), textbook(교재 채점 및 분석: 준비 중).
// 새로 들어오면 항상 대문부터 시작하고, 같은 탭에서 새로고침하면 보던 화면을 유지함.
// 나중에 교재 기능이 생기면 state.textbook(books/results)에 교재 오답을 저장하고, 보고서 계산(computeStudentReport)에서
// 캐치유 오답과 합쳐서 보여주면 됨 — 담당 선생님 선택(getCurrentTeacher)은 두 화면이 같이 씀.
const VIEW_KEY = 'catchu_view';
function currentView() {
  try { const v = sessionStorage.getItem(VIEW_KEY); if (v === 'catchu' || v === 'textbook' || v === 'entrance' || v === 'elem') return v; } catch (e) {}
  return 'landing';
}
function showView(name) {
  document.body.classList.remove('view-landing', 'view-catchu', 'view-textbook', 'view-students', 'view-entrance', 'view-elem');
  document.body.classList.add('view-' + name);
  // 학생 관리 전용 화면은 새로고침하면 열려 있던 곳이 아니라 대문으로 돌아가므로 저장하지 않음
  try { if (name === 'landing') sessionStorage.removeItem(VIEW_KEY); else if (name !== 'students') sessionStorage.setItem(VIEW_KEY, name); } catch (e) {}
  window.scrollTo(0, 0);
  if (name === 'textbook' && typeof renderTextbook === 'function') renderTextbook();
  if (name === 'students') renderStudents();
  // 화면마다 보여줄 학생·시험지 범위가 다르므로(입학테스트 / 그 외) 바뀔 때마다 다시 그림
  if (window.__appReady) renderAll();
}
// 학생 관리 화면에서 "돌아가기"를 누르면 열기 전에 있던 화면으로 감
let studentsReturnTo = 'landing';
function openStudentsView() {
  const cl = document.body.classList;
  studentsReturnTo = cl.contains('view-textbook') ? 'textbook' : cl.contains('view-entrance') ? 'entrance' : cl.contains('view-elem') ? 'elem' : cl.contains('view-catchu') ? 'catchu' : 'landing';
  showView('students');
}
// 대문과 앱 상단의 담당 선생님 드롭다운을 같은 값으로 맞춤
function syncTeacherSelects() {
  const t = getCurrentTeacher();
  ['landingTeacherSel', 'currentTeacherSel', 'textbookTeacherSel', 'studentsTeacherSel'].forEach(id => { const el = document.getElementById(id); if (el) el.value = t; });
}
function onTeacherChanged(value) {
  setCurrentTeacher(value);
  syncTeacherSelects();
  renderAll();
}

document.addEventListener('DOMContentLoaded', async () => {
  initTabs();
  populateCurrentTeacherSel();
  const landingSel = document.getElementById('landingTeacherSel');
  landingSel.innerHTML = teacherSelectHtml();
  landingSel.value = getCurrentTeacher();
  landingSel.addEventListener('change', e => onTeacherChanged(e.target.value));
  ['landingLogo', 'textbookLogo'].forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = logoBlock(); });
  // 처음 화면에서 들어올 때는 마지막으로 보던 탭이 아니라 항상 "채점 입력" 탭으로 열림
  document.getElementById('goCatchuBtn').addEventListener('click', () => { showView('catchu'); switchTab('score'); });
  document.getElementById('goEntranceBtn').addEventListener('click', () => { showView('entrance'); switchTab('score'); });
  document.getElementById('goElemBtn').addEventListener('click', () => { showView('elem'); switchTab('score'); });
  document.getElementById('goTextbookBtn').addEventListener('click', () => showView('textbook'));
  document.querySelectorAll('[data-go-home]').forEach(b => {
    b.addEventListener('click', () => showView('landing'));
    b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && b.getAttribute('role') === 'button') { e.preventDefault(); showView('landing'); } });
  });
  // 왼쪽 상단 캐슬 배너(로고)를 누르면 대문으로 돌아감
  const topLogo = document.getElementById('topbarLogo');
  topLogo.setAttribute('role', 'button');
  topLogo.setAttribute('tabindex', '0');
  topLogo.title = '첫 화면으로';
  topLogo.addEventListener('click', () => showView('landing'));
  topLogo.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showView('landing'); } });
  showView(currentView());
  document.getElementById('currentTeacherSel').addEventListener('change', e => onTeacherChanged(e.target.value));
  const tbTeacherSel = document.getElementById('textbookTeacherSel');
  tbTeacherSel.innerHTML = teacherSelectHtml();
  tbTeacherSel.value = getCurrentTeacher();
  tbTeacherSel.addEventListener('change', e => onTeacherChanged(e.target.value));
  const stTeacherSel = document.getElementById('studentsTeacherSel');
  stTeacherSel.innerHTML = teacherSelectHtml();
  stTeacherSel.value = getCurrentTeacher();
  stTeacherSel.addEventListener('change', e => onTeacherChanged(e.target.value));
  document.getElementById('goStudentsBtn').addEventListener('click', openStudentsView);
  document.getElementById('tbGoStudentsBtn').addEventListener('click', openStudentsView);
  document.getElementById('studentsLogo').innerHTML = logoBlock();
  document.getElementById('studentsBackBtn').addEventListener('click', () => { showView(studentsReturnTo); renderAll(); });
  document.getElementById('studentSearchInput').addEventListener('input', renderStudents);
  document.getElementById('studentShowHidden').addEventListener('change', () => { renderStudents(); });
  const sortSel = document.getElementById('studentSortSel');
  if (sortSel) { try { const v = localStorage.getItem('kmms_student_sort'); if (v && [...sortSel.options].some(o => o.value === v)) sortSel.value = v; } catch (e) {} sortSel.addEventListener('change', renderStudents); }
  document.getElementById('catchuGoStudentsBtn').addEventListener('click', openStudentsView);
  // 데이터는 서버에 자동 저장되므로 백업 파일 자동 다운로드와 화면 위쪽의 백업·가져오기 버튼은 없앰
  // (필요하면 관리자만 "데이터 관리" 탭에서 전체 내보내기를 씀)
  await syncSharedRounds();
  renderAll();
  window.__appReady = true;
});

/* ================= 공용 회차 공유 (관리자가 내보내고, 모든 선생님 컴퓨터가 자동으로 읽어옴) ================= */

// 회차 정의(날짜/학년/유형/단원/난이도/역량)만 공유 — 시험지 원본 이미지, 학생·채점 데이터는 이 파일에 안 들어감
// 이 기능(동기화 시 삭제 반영)이 생기기 전에 잘못 등록되어 이미 각자 브라우저에 들어가 있던
// 회차를 한 번만 강제로 정리함. 채점 기록이 있으면(이미 누가 썼으면) 안전하게 건너뜀.
const LEGACY_REMOVED_ROUND_IDS = ['r_er9f44ek6v'];

async function syncSharedRounds() {
  try {
    LEGACY_REMOVED_ROUND_IDS.forEach(id => {
      if (state.results.some(r => r.roundId === id)) return;
      state.rounds = state.rounds.filter(r => r.id !== id);
    });

    const res = await fetch('rounds-shared.json', { cache: 'no-store' });
    if (!res.ok) { saveState(); return; }
    const shared = await res.json();
    if (!Array.isArray(shared)) { saveState(); return; }
    if (!state.sharedRoundIds) state.sharedRoundIds = [];
    const sharedIds = new Set(shared.map(sr => sr.id));

    shared.forEach(sr => {
      if (state.mergedRoundIds && state.mergedRoundIds[sr.id]) return;   // 다른 회차에 합쳐진 회차는 다시 만들지 않음
      const idx = state.rounds.findIndex(r => r.id === sr.id);
      if (idx === -1) {
        state.rounds.push({ ...sr });
      } else {
        // examFile과, 개별시험지를 이 컴퓨터에서 이미 어느 학생에게 배정했는지(studentId)는
        // 이 컴퓨터에서만 의미 있는 정보라 공용 파일 동기화로 덮어쓰지 않고 그대로 유지함
        // 서버에 올린 시험지·재시험지 파일 정보(examPath/retestPath 등)와 직접 고른 주차(week)도 공용 파일로 덮어쓰면 안 됨 —
        // 예전에는 이걸 지워서, 올려 둔 재시험지가 앱을 열 때마다 없어졌음
        const old = state.rounds[idx];
        const merged = { ...sr, examFile: old.examFile, studentId: old.studentId };
        ['examPath', 'examName', 'retestPath', 'retestName', 'retestAnsPath', 'retestAnsName', 'retestInfo', 'mainInfo', 'examRange', 'mainInfoTried', 'diffRepairTried'].forEach(k => { if (old[k] !== undefined) merged[k] = old[k]; else delete merged[k]; });
        if (old.week !== undefined) merged.week = old.week;
        state.rounds[idx] = merged;
      }
      if (!state.sharedRoundIds.includes(sr.id)) state.sharedRoundIds.push(sr.id);
    });

    // 공용 파일에서 빠진(원장님이 지운) 회차는 이 브라우저에서도 같이 지움 — 단, 이미 채점 기록이
    // 있으면 실수로 데이터를 날리지 않도록 지우지 않고 알림만 띄움 (직접 확인 후 지우도록)
    let skippedWithResults = 0;
    state.sharedRoundIds.filter(id => !sharedIds.has(id)).forEach(id => {
      if (state.results.some(r => r.roundId === id)) { skippedWithResults++; return; }
      state.rounds = state.rounds.filter(r => r.id !== id);
    });
    state.sharedRoundIds = state.sharedRoundIds.filter(id => sharedIds.has(id) || state.results.some(r => r.roundId === id));

    saveState();
    if (skippedWithResults > 0) {
      toast(`공용 목록에서 지워진 회차 ${skippedWithResults}개는 채점 기록이 있어 자동으로 지우지 않았어요. 시험지 탭에서 확인해주세요.`);
    }
  } catch (e) {
    // 공용 파일이 아직 없거나(첫 배포) 오프라인인 경우 — 조용히 넘어감
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('importRoundsBatchFile');
  if (btn) btn.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const list = JSON.parse(reader.result);
        if (!Array.isArray(list)) throw new Error('형식 오류');
        let added = 0, updated = 0, unmatchedNames = [];
        list.forEach(r => {
          if (!r.date || !r.grade || !Array.isArray(r.types)) return;
          const topicKey = (r.types || []).map(t => t.name).join('|');
          let idx, studentId;

          if (r.individual) {
            // 개별시험지(학생 맞춤형): 이름 전체를 안 쓰고 성 등 힌트만 있음 — 실제 어느 학생 건지는
            // 선생님이 채점할 때 직접 고름. 한번 배정되면(studentId) 다시 가져와도 배정이 유지됨.
            idx = state.rounds.findIndex(x => x.date === r.date && x.grade === r.grade && x.individual && (x.studentName || '') === (r.studentName || '') && x.title === r.title);
            studentId = idx !== -1 ? state.rounds[idx].studentId : undefined;
          } else if (r.studentName) {
            // (예전 방식 호환) 풀네임이 와 있으면 그대로 자동 매칭
            const matched = state.students.find(s => s.name === r.studentName);
            if (matched) studentId = matched.id;
            else unmatchedNames.push(r.studentName);
            idx = studentId
              ? (() => {
                  const byId = state.rounds.findIndex(x => x.date === r.date && x.grade === r.grade && x.studentId === studentId);
                  if (byId !== -1) return byId;
                  return state.rounds.findIndex(x => x.date === r.date && x.grade === r.grade && !x.studentId && x.studentName === r.studentName);
                })()
              : -1;
          } else {
            // 같은 날짜·학년이어도 진도가 달라 시험지 내용(유형 구성)이 다르면 별개 회차로 취급
            // (같은 파일을 다시 가져올 때만 갱신되도록 유형명 시그니처까지 매칭 키에 포함)
            idx = state.rounds.findIndex(x => x.date === r.date && x.grade === r.grade && !x.studentId && !x.individual && (x.types || []).map(t => t.name).join('|') === topicKey);
          }

          const payload = { date: r.date, grade: r.grade, total: r.total || 30, types: r.types, title: r.title || undefined, difficulty: r.difficulty || undefined, competency: r.competency || undefined, individual: r.individual || undefined, studentId: studentId || undefined, studentName: r.studentName || undefined };
          if (idx === -1) {
            state.rounds.push({ id: uid(), ...payload });
            added++;
          } else {
            state.rounds[idx] = { ...state.rounds[idx], ...payload };
            updated++;
          }
        });
        saveState();
        renderRounds(); populateSelects();
        toast(`시험지 ${added}개 추가, ${updated}개 갱신했어요.${unmatchedNames.length ? ' (학생 미발견: ' + unmatchedNames.join(', ') + ')' : ''}`);
      } catch (err) {
        alert('올바른 시험지 분석 파일이 아니에요.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });
});

function exportSharedRounds() {
  if (!state.rounds.length) { toast('내보낼 회차가 없어요.'); return; }
  // 이름 전체가 들어간 예전 방식 개별시험지는 공용(GitHub) 파일에 절대 포함하지 않음 — 개인정보라서
  const legacyFullName = state.rounds.filter(r => r.studentName && !r.individual);
  // studentId는 이 컴퓨터에서만 의미 있는 값이라 공용 파일에는 빼고, 받는 쪽에서 각자 학생을 고르게 함
  const payload = state.rounds.map(sharedRoundPayload).filter(Boolean);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'rounds-shared.json';
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  toast(`공용 회차 파일을 내보냈어요.${legacyFullName.length ? ' (이름 전체가 들어간 개별시험지 ' + legacyFullName.length + '개는 제외됐어요)' : ''} Claude에게 전달해서 GitHub에 반영해달라고 하세요.`);
}

document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('exportRoundsBtn');
  if (btn) btn.addEventListener('click', exportSharedRounds);
});


/* ===== KMMS 앱 전용: 이 PC를 "아이패드·다른 기기 출력 담당"으로 ===== */
function renderPrintHostCard() {
  const card = document.getElementById('printHostCard');
  if (!card) return;
  const K = window.KMMS;
  if (!(window.KMMS_DESKTOP && window.KMMS_DESKTOP.print && K && K.ready && !K.demo)) { card.style.display = 'none'; return; }
  card.style.display = '';
  const box = document.getElementById('printHostBox');
  if (document.activeElement !== box && !box.disabled) box.checked = K.isPrintHost;
  const info = document.getElementById('printHostInfo');
  const h = K.printHostInfo;
  const jobs = (state.printJobs || []).slice().sort((x, y) => y.at - x.at).slice(0, 5);
  const lab = { pending: '대기', printing: '출력 중', done: '출력됨', failed: '실패', expired: '건너뜀' };
  const fmt = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  info.innerHTML = (K.isPrintHost ? '<b>이 PC가 출력 담당이에요.</b> 이 앱을 켜 두세요.' : (K.printHostAlive() && h && !K.printHostIsMine ? `지금 <b>${escapeHtml(h.name || '다른')} 선생님</b>의 다른 PC가 출력 담당으로 사용 중이라, 여기서는 켤 수 없어요.` : '출력 담당 PC가 아직 없어요.'))
    + (jobs.length ? '<br>최근 요청: ' + jobs.map(j => `${fmt(j.at)} ${escapeHtml(j.title || '')} (${lab[j.status] || j.status}${j.note ? ' · ' + escapeHtml(j.note) : ''})`).join(' / ') : '');
}
document.addEventListener('DOMContentLoaded', () => {
  const box = document.getElementById('printHostBox');
  if (box) box.addEventListener('change', async () => {
    const K = window.KMMS;
    if (!(K && K.setPrintHost)) return;
    const want = box.checked;
    box.disabled = true;
    const r = await K.setPrintHost(want, { manual: true });
    box.disabled = false;
    if (want && r && r.ok === false) {
      box.checked = false;
      const m = `${r.by} 선생님이 이미 다른 PC에서 출력 담당으로 사용 중이라서 이 PC에서는 사용할 수 없어요. 출력 담당은 한 대만 쓸 수 있어요.`;
      toast(m);
      alert(m);
    }
    renderPrintHostCard();
  });
  setInterval(() => { try { renderPrintHostCard(); } catch (e) {} }, 5000);
});

/* ===== 피드백 문자 탭: 채점 결과로 학부모 문자를 자동으로 만들어 복사·붙여넣기 ===== */
// 선생님마다 쓰던 양식이 조금씩 달라서 양식을 따로 둠 (소개 문구·주차 표기·재시험 줄·📌 줄)
const FB_PIN_RETEST = '오답 문항은 추후 개별 오답노트로 제작하여 확실히 내 것으로 만들 때까지 반복 RE-TEST 진행됩니다!';
const FB_PIN_DONE_ALL = '재시험 오답을 포함하여 오늘 틀린 모든 문항은 1:1 풀이 지도 후 완전 학습으로 마무리했습니다!';
const FB_PIN_ALL_RIGHT = '이번 TEST에서 모든 문항을 맞혔습니다! 앞으로도 꾸준히 관리하도록 하겠습니다.';
const FB_STYLES = {
  '차성빈': {
    intro: '캐슬수학원장 차성빈', week: 'dash',
    retest: (w, k) => `틀린 ${w}문항 중 ${k}문항 맞음`,
    pinsDone: (n, w, k) => [FB_PIN_RETEST, k >= w
      ? `${n}는 오늘 재시험에서 틀린 문항을 전부 맞혔습니다! 끝까지 추적관리 하도록 하겠습니다. 감사합니다.`
      : `${n}는 재시험에서 아직 맞히지 못한 문항이 있어, 확실히 맞힐 때까지 끝까지 추적관리 하도록 하겠습니다. 감사합니다.`],
    pinsNone: n => [`${n}는 이번 TEST에서 모든 문항을 맞혔습니다! 앞으로도 꾸준히 추적관리 하도록 하겠습니다. 감사합니다.`],
  },
  '목윤재': { intro: '캐슬수학 담임 Dave', week: 'spaced', retest: (w, k) => `오답 ${w}문항 중 ${k}문항 정답`, pinsDone: () => [FB_PIN_DONE_ALL, FB_PIN_RETEST], pinsNone: () => [FB_PIN_ALL_RIGHT] },
  '문태민': { intro: '캐슬수학 담임 LUCAS', week: 'tight', retest: (w, k) => `오답 ${w}문항 중 ${k}문항 정답`, pinsDone: () => [FB_PIN_DONE_ALL, FB_PIN_RETEST], pinsNone: () => [FB_PIN_ALL_RIGHT] },
  '방희진': { intro: '캐슬수학 담임 CELINA(희진T)', week: 'tight', retest: (w, k) => `${w}문항 중 ${k}문항`, pinsDone: () => ['오늘 틀린 모든 문항은 1:1 풀이 지도 후 완전 학습으로 마무리했습니다!', FB_PIN_RETEST], pinsNone: () => [FB_PIN_ALL_RIGHT] },
};
const fbRetestOk = new Map();   // 학생|회차 → 재시험에서 맞힌 개수 (칸에서 바꾼 값, 이 화면에서만 기억)
const fbUnitEdit = new Map();   // 학생|회차 → 직접 고친 단원명

// "황시원" → "시원이" (성 빼고, 받침 있으면 '이'). 동명이인 숫자는 뗌. 두 글자 이름은 그대로
function fbCallName(full) {
  let n = String(full || '').replace(/[0-9\s]/g, '');
  if (n.length >= 3) n = n.slice(1);
  const c = n.charCodeAt(n.length - 1);
  const batchim = c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0;
  return batchim ? n + '이' : n;
}
function fbWeekText(label, kind) {
  const m = String(label || '').match(/^(\d{1,2})-(\d)주차$/);
  if (!m) return label || '';
  return kind === 'dash' ? `${m[1]}-${m[2]}주차` : kind === 'spaced' ? `${m[1]}월 ${m[2]}주차` : `${m[1]}월${m[2]}주차`;
}
// 단원명: 시험지 이름의 " - " 뒤(예: "유리함수의 그래프 ~ 무리함수의 그래프") > 유형들의 대단원 첫~끝 > 비워 두면 "N월N주차 캐치유 TEST"
const fbRangeCache = new Map();   // 회차id → 시험지 PDF 첫 장 제목 바로 아래 줄(시험 범위). '' = 못 읽음
function fbUnitName(round) {
  const pdfRange = fbRangeCache.get(round.id) || fbCleanRange((round.mainInfo && round.mainInfo.range) || round.examRange || '');
  if (pdfRange) return pdfRange;
  const t = String(round.title || ''), i = t.indexOf(' - ');
  if (i >= 0) { const u = t.slice(i + 3).trim(); if (u) return u; }
  const big = [];
  (round.types || []).forEach(ty => { const p = String(ty.unit || '').split(' - ').map(s => s.trim()); if (p[0] && !big.includes(p[0])) big.push(p[0]); });
  if (big.length) return big.length > 1 ? `${big[0]} ~ ${big[big.length - 1]}` : big[0];
  return '';
}
function fbMessage(o) {
  const stl = FB_STYLES[o.teacher] || FB_STYLES['문태민'];
  const n = fbCallName(o.student.name);
  const wk = fbWeekText(roundWeekLabel(o.round), stl.week);
  const unit = o.unit || `${wk} 캐치유 TEST`;
  const lines = [`안녕하세요, ${stl.intro}입니다☺️`, `${n}의 ${wk} 클리닉 피드백 전송드립니다!`, '', `- 단원명 : ${unit}`, `✔️ TEST 결과 : ${o.total}문항 중 ${o.total - o.wrong}문항`];
  if (o.wrong > 0) {
    lines.push(`✔️ 재시험 결과 : ${stl.retest(o.wrong, o.retestOk)}`, '');
    stl.pinsDone(n, o.wrong, o.retestOk).forEach(p => lines.push('📌 ' + p));
  } else {
    lines.push('');
    stl.pinsNone(n).forEach(p => lines.push('📌 ' + p));
  }
  return lines.join('\n');
}
function fbItems() {
  const wk = document.getElementById('fbWeek').value;
  const sender = document.getElementById('fbSender').value;
  const wmap = weekStartMap();
  // 선생님 계정은 본인 담당 학생만, 원장(전체 권한)은 전체 (내 반이 위)
  const visible = new Set(filterByCurrentTeacher(state.students).map(s => s.id));
  const sp = splitMineAndOthers(state.students);
  const order = new Map(sp.mine.concat(sp.others).map((s, i) => [s.id, i]));
  const rounds = scopedRounds();
  return state.results
    .filter(r => visible.has(r.studentId))
    .map(r => ({ r, round: rounds.find(x => x.id === r.roundId), student: state.students.find(s => s.id === r.studentId) }))
    .filter(x => x.round && x.student && roundWeekDate(x.round, wmap) === wk)
    .sort((a, b) => (order.get(a.student.id) ?? 9999) - (order.get(b.student.id) ?? 9999))
    .map(x => {
      const key = x.student.id + '|' + x.round.id;
      const wrong = new Set(x.r.wrong).size, total = x.round.total || 30;
      // 재시험 맞힌 개수: 재시험 탭에 찍어 둔 "아직 틀린 번호"(stillWrong)대로, 재시험 기록이 없으면 전부 맞힌 것으로 둠
      const rt = (state.retests || []).find(t => t.studentId === x.student.id && t.roundId === x.round.id);
      const still = rt ? new Set((rt.stillWrong || []).map(Number)) : new Set();
      const stillCount = new Set((x.r.wrong || []).map(Number).filter(n => still.has(n))).size;
      const retestOk = Math.max(0, Math.min(wrong, fbRetestOk.has(key) ? fbRetestOk.get(key) : wrong - stillCount));
      // 단원명 우선순위: 이 카드에서 직접 고친 것 > 학년별로 지정해 둔 최신 단원명(모든 선생님 공통) > 시험지에서 읽은 범위
      const shared = fbSharedUnit(x.round);
      const unit = fbUnitEdit.has(key) ? fbUnitEdit.get(key) : (shared ? shared.unit : fbUnitName(x.round));
      const teacher = sender === 'principal' ? '차성빈' : (x.student.teacher || '');
      return { key, student: x.student, round: x.round, wrong, total, retestOk, unit, teacher, text: fbMessage({ student: x.student, round: x.round, wrong, total, retestOk, unit, teacher }) };
    });
}
function renderFeedbackTab() {
  const wSel = document.getElementById('fbWeek');
  if (!wSel) return;
  const prev = wSel.value;
  const wr = weekRangeOptions();
  wSel.innerHTML = wr.html || '<option value="">회차가 없어요</option>';
  if (wr.dates.includes(prev)) wSel.value = prev;
  else {
    // 기본: 채점 결과가 있는 가장 최근 주차 (매주 열면 이번 주가 바로 나옴)
    const wmap = weekStartMap(), rounds = scopedRounds();
    const have = new Set(state.results.map(r => { const rd = rounds.find(x => x.id === r.roundId); return rd ? roundWeekDate(rd, wmap) : ''; }).filter(Boolean));
    const last = wr.dates.filter(d => have.has(d)).pop();
    const thisWeekDate = wr.map.get(currentWeekYear() + '|' + currentWeekLabel());   // 이번 주 시험이 있으면 그 주차가 우선
    wSel.value = (thisWeekDate && wr.dates.includes(thisWeekDate)) ? thisWeekDate : (last || wr.dates[wr.dates.length - 1] || '');
  }
  paintFeedbackList();
}
/* ----- 학년별 단원명: 선생님 누구나 적을 수 있고, 모든 선생님의 해당 학년 학생 문자에 최신 내용이 반영됨 (서버 동기화: state.feedbackUnits) ----- */
function fbUnitKey(round) { return roundWeekKey(round) + '|' + (round.grade || ''); }
function fbSharedUnit(round) {
  const v = state.feedbackUnits && state.feedbackUnits[fbUnitKey(round)];
  return v && v.unit ? v : null;
}
function fbTimeText(ms) {
  const d = new Date(ms); if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}.${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fbWriterName() {
  const s = window.KMMS && window.KMMS.staff;
  return (s && (s.name || (s.email || '').split('@')[0])) || getCurrentTeacher() || '선생님';
}
function paintFbUnitRows() {
  const box = document.getElementById('fbUnitRows'), wk = document.getElementById('fbWeek').value;
  if (!box) return;
  const wmap = weekStartMap();
  const order = ['중1', '중2', '중3', '고1', '고2', '고3'];
  const byGrade = new Map();
  scopedRounds().filter(r => r.grade && !r.individual && roundWeekDate(r, wmap) === wk).forEach(r => { if (!byGrade.has(r.grade)) byGrade.set(r.grade, r); });
  const grades = [...byGrade.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  if (!grades.length) { box.innerHTML = '<div class="field-hint">이 주차에 등록된 시험지가 없어요.</div>'; return; }
  box.innerHTML = grades.map(g => {
    const r = byGrade.get(g), sh = fbSharedUnit(r);
    const auto = fbUnitName(r) || `${fbWeekText(roundWeekLabel(r), 'tight')} 캐치유 TEST`;
    return `<div class="fbu-row" data-grade="${escapeHtml(g)}" style="padding:8px 0;border-top:1px solid var(--line);">
      <div class="inline-form" style="align-items:center;">
        <b style="min-width:34px;">${escapeHtml(g)}</b>
        <input type="text" class="fbu-input" value="${escapeHtml(sh ? sh.unit : '')}" placeholder="${escapeHtml(auto)}" style="min-width:320px;flex:1;">
        <button type="button" class="btn primary fbu-save">적용</button>
      </div>
      <div class="field-hint" style="margin-top:4px;">${sh ? `작성: <b>${escapeHtml(sh.by || '')}</b> · ${fbTimeText(sh.at)} — 모든 선생님의 ${escapeHtml(g)} 학생 문자에 적용 중` : '지정 안 됨 — 시험지에서 읽은 범위를 써요 (회색 글씨)'}</div>
    </div>`;
  }).join('');
}
function saveFbUnit(grade, text) {
  const wk = document.getElementById('fbWeek').value, wmap = weekStartMap();
  const r = scopedRounds().find(x => x.grade === grade && !x.individual && roundWeekDate(x, wmap) === wk);
  if (!r) return;
  if (window.KMMS && window.KMMS.staff && window.KMMS.staff.role === 'observer') { toast('observer(읽기 전용) 계정에서는 할 수 없어요.'); return; }
  if (!state.feedbackUnits) state.feedbackUnits = {};
  const key = fbUnitKey(r), unit = String(text || '').replace(/\s+/g, ' ').trim();
  if (unit) state.feedbackUnits[key] = { unit, by: fbWriterName(), at: Date.now() };
  else delete state.feedbackUnits[key];
  // 그 학년 카드에서 따로 고쳐 둔 단원명은 지워서 방금 지정한 최신 단원명이 바로 반영되게 함
  [...fbUnitEdit.keys()].forEach(k => { const rid = k.split('|')[1]; const rr = state.rounds.find(x => x.id === rid); if (rr && rr.grade === grade && roundWeekKey(rr) === roundWeekKey(r)) fbUnitEdit.delete(k); });
  saveState();
  paintFeedbackList();
  toast(unit ? `${grade} 단원명을 적용했어요.` : `${grade} 단원명 지정을 풀었어요.`);
}
function paintFeedbackList() {
  const list = document.getElementById('fbList'), info = document.getElementById('fbInfo');
  paintFbUnitRows();
  const items = fbItems();
  info.textContent = items.length ? `${items.length}명 · 학생마다 담당 선생님 양식으로 만들었어요. 단원명·재시험 맞힌 개수는 칸에서 고칠 수 있어요.` : '이 주차에 채점된 학생이 없어요.';
  list.innerHTML = items.map(it => `<div class="card fb-card" data-fb-key="${escapeHtml(it.key)}">
    <div class="inline-form" style="align-items:center;">
      <b>${escapeHtml(it.student.name)}</b><span class="field-hint">${escapeHtml(it.student.class || '')} · ${escapeHtml(it.student.teacher || '담당 없음')} · ${escapeHtml(roundLabel(it.round))}</span>
      <span class="field-hint" style="margin-left:auto;">TEST ${it.total - it.wrong}/${it.total}</span>
    </div>
    <div class="inline-form" style="margin-top:6px;">
      <label class="field-hint">단원명 <input type="text" class="fb-unit" value="${escapeHtml(it.unit)}" placeholder="${escapeHtml(fbWeekText(roundWeekLabel(it.round), 'tight') + ' 캐치유 TEST')}" style="min-width:260px;"></label>
      ${it.wrong ? `<label class="field-hint">재시험 맞힌 문항 <input type="number" class="fb-ok" min="0" max="${it.wrong}" value="${it.retestOk}" style="width:64px;"> / ${it.wrong}</label>` : '<span class="field-hint">오답이 없어서 재시험 줄은 빠져요</span>'}
    </div>
    <textarea class="fb-text" rows="${it.wrong ? 11 : 9}" style="width:100%;margin-top:8px;font-family:inherit;">${escapeHtml(it.text)}</textarea>
    <div style="margin-top:6px;"><button type="button" class="btn primary fb-copy">복사</button> <span class="field-hint fb-done"></span></div>
  </div>`).join('');
  fbLoadRanges(items);
}
// 시험 범위(시험지 첫 장 제목 아래 줄)는 시험지를 올릴 때 읽어 둔 것만 씀.
// 문자 피드백 탭을 열 때마다 서버의 시험지 PDF를 내려받지 않음 (원장님 PC에서 PDF가 저절로 받아지고 열리던 문제)
function fbCleanRange(t) { return String(t || '').replace(/^\s*(시험\s*)?범위\s*[:：]?\s*/, '').trim(); }
function fbLoadRanges() { /* 일부러 아무것도 받지 않음 */ }
async function fbCopy(text, doneEl) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) { /* 복사 실패 */ }
    ta.remove();
  }
  if (doneEl) { doneEl.textContent = ok ? '복사했어요! 문자에 붙여넣기 하세요' : '복사하지 못했어요. 글을 직접 선택해서 복사해 주세요'; setTimeout(() => { doneEl.textContent = ''; }, 3500); }
}
document.addEventListener('DOMContentLoaded', () => {
  const list = document.getElementById('fbList');
  if (!list) return;
  ['fbWeek', 'fbSender'].forEach(id => document.getElementById(id).addEventListener('change', paintFeedbackList));
  list.addEventListener('input', e => {
    const card = e.target.closest('.fb-card');
    if (!card || e.target.classList.contains('fb-text')) return;
    const key = card.dataset.fbKey;
    if (e.target.classList.contains('fb-unit')) fbUnitEdit.set(key, e.target.value.trim());
    if (e.target.classList.contains('fb-ok')) fbRetestOk.set(key, Math.max(0, parseInt(e.target.value, 10) || 0));
    const it = fbItems().find(x => x.key === key);
    if (it) card.querySelector('.fb-text').value = it.text;   // 단원명·재시험 칸을 바꾸면 문자가 새로 만들어짐
  });
  list.addEventListener('click', e => {
    const b = e.target.closest('.fb-copy');
    if (!b) return;
    const card = b.closest('.fb-card');
    fbCopy(card.querySelector('.fb-text').value, card.querySelector('.fb-done'));
  });
  document.getElementById('fbCopyAllBtn').addEventListener('click', () => {
    const t = [...list.querySelectorAll('.fb-text')].map(x => x.value).join('\n\n――――――――――\n\n');
    fbCopy(t, document.getElementById('fbInfo'));
  });
  // 학년별 단원명: "적용"을 누르거나 입력칸에서 Enter
  const unitRows = document.getElementById('fbUnitRows');
  unitRows.addEventListener('click', e => {
    const b = e.target.closest('.fbu-save');
    if (!b) return;
    const row = b.closest('.fbu-row');
    saveFbUnit(row.dataset.grade, row.querySelector('.fbu-input').value);
  });
  unitRows.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.classList.contains('fbu-input')) return;
    e.preventDefault();
    const row = e.target.closest('.fbu-row');
    saveFbUnit(row.dataset.grade, e.target.value);
  });
});

/* ===== 보고서: 또래 대비 보완 문항 — 다른 학생들은 많이 맞혔는데 이 학생만 틀린 문항을 골라 문제·정답률과 함께 보여줌 ===== */
const WEAK_MIN_PEERS = 5;      // 비교할 다른 학생이 이보다 적으면 통계가 의미 없어서 항목을 만들지 않음
const WEAK_MIN_PEER_PCT = 70;  // 다른 학생의 이 % 이상이 맞힌 문제를 틀렸을 때만 "특별한 약점"으로 봄
const WEAK_MAX_ITEMS = 4;
function computeWeakQuestions(studentId, points) {
  if (!studentId || studentId === EXAMPLE_STUDENT_ID) return [];
  const items = [];
  points.forEach(p => {
    const round = state.rounds.find(r => r.id === p.roundId);
    if (!round || round.individual) return;
    const mine = state.results.find(r => r.studentId === studentId && r.roundId === round.id);
    if (!mine) return;
    const peers = state.results.filter(r => r.roundId === round.id && r.studentId !== studentId);
    if (peers.length < WEAK_MIN_PEERS) return;
    new Set(mine.wrong).forEach(q => {
      if (!(q >= 1 && q <= (round.total || 30))) return;
      const wrongN = peers.filter(r => (r.wrong || []).includes(q)).length;
      const peerPct = Math.round((peers.length - wrongN) / peers.length * 100);
      if (peerPct < WEAK_MIN_PEER_PCT) return;
      const t = typeForQuestion(round, q);
      items.push({ round, q, peerPct, typeName: t ? t.name : '', unit: t ? (t.unit || '') : '' });
    });
  });
  // 다른 학생들이 많이 맞힌 문제부터 (같으면 최근 시험지, 번호 순)
  items.sort((a, b) => b.peerPct - a.peerPct || b.round.date.localeCompare(a.round.date) || a.q - b.q);
  return items.slice(0, WEAK_MAX_ITEMS);
}
function buildWeakSection(items, student) {
  if (!items.length) return '';
  const call = fbCallName(student && student.name) || '우리 아이';   // 성을 뺀 호칭 (예: 황시원 → 시원이)
  const types = [...new Set(items.map(it => it.typeName).filter(Boolean))];
  // 문항마다 한 줄 머리글(회차·번호·유형·재원생 정답률) 아래에 문제 그림 — 두 칸으로 나란히 놓아 세로 길이를 줄임
  const cards = items.map(it => `
      <div class="weak-item">
        <div class="weak-head"><b>${escapeHtml(roundLabel(it.round))} · ${it.q}번</b>${it.typeName ? `<span class="type-unit">${escapeHtml(it.typeName)}</span>` : ''}<span class="weak-pct">재원생 정답률 <b class="tnum">${it.peerPct}%</b></span></div>
        <div class="weak-img" data-wr="${escapeHtml(it.round.id)}" data-wq="${it.q}"><span class="field-hint no-print">문제를 불러오는 중…</span></div>
      </div>`).join('');
  return `
    <div class="card" data-rkey="weak">
      <h2>보완이 필요한 문항</h2>
      <p class="card-sub" style="font-size:13px;">${escapeHtml(call)}의 오답 중, 재원생들의 정답률이 높은 문항들입니다.${types.length ? ` 특히 <b>${types.map(escapeHtml).join(', ')}</b> 유형을 먼저 다시 점검하면 좋아요.` : ''}</p>
      <div class="weak-grid">${cards}</div>
    </div>`;
}
// 보고서 안의 문제 그림 자리(.weak-img)를 올라간 본시험지 PDF에서 뽑은 그림으로 채움 (한 번 뽑은 건 기억해 둠)
// 시험지 난이도가 잘못 저장된 회차(1~6 밖의 값이거나 문항의 절반도 안 채워짐)를, 올라간 본시험지 PDF에 문항마다 인쇄된 "정답률"로 다시 매김
// (95%↑ 하 · 85~95 중하 · 70~85 중 · 60~70 중상 · 50~60 상 · 50 미만 최상). 인쇄된 정답률을 못 읽으면 그대로 둠
const diffRepairTried = new Set();
function roundDifficultyOk(round) {
  const m = round.difficulty;
  if (!m || typeof m !== 'object') return false;
  let n = 0;
  for (let q = 1; q <= (round.total || 30); q++) { const d = Number(m[q] ?? m[String(q)]); if (d >= 1 && d <= 6) n++; }
  return n >= Math.ceil((round.total || 30) / 2);
}
async function repairRoundDifficulties(roundIds) {
  if (!(window.KMMS && window.KMMS.ready && window.RETEST)) return;
  let changed = false;
  for (const id of new Set(roundIds)) {
    const round = state.rounds.find(r => r.id === id);
    if (!round || diffRepairTried.has(id) || !round.examPath || isElementaryGrade(round.grade) || roundDifficultyOk(round)) continue;
    if (round.diffRepairTried === round.examPath) continue;   // 이 시험지 파일은 이미 한 번 읽어 봤음 → 다시 받지 않음
    diffRepairTried.add(id);
    round.diffRepairTried = round.examPath; changed = true;
    try {
      const buf = await window.KMMS.fetchBuf(round.examPath);
      const info = buf ? await window.RETEST.describePaper(buf.slice(0)) : null;
      const qs = info ? Object.keys(info.rates || {}).map(Number).filter(q => q >= 1 && q <= (round.total || 30)) : [];
      if (qs.length >= Math.ceil((round.total || 30) / 2)) {
        const map = {};
        qs.forEach(q => { map[q] = difficultyTierByAccuracy(info.rates[q]).n; });
        round.difficulty = map;
        changed = true;
      }
    } catch (e) { console.warn('난이도를 시험지 정답률에서 읽지 못했어요', e); }
  }
  if (changed) { saveState(); renderReportTab(); }
}
const weakImgCache = new Map();   // 회차id|번호 → 그림 주소('' = 못 찾음)
const weakBufCache = new Map();   // 회차id → 시험지 파일(ArrayBuffer) 또는 null
let weakImgPending = Promise.resolve();
async function loadWeakImages(out) {
  const boxes = Array.from(out.querySelectorAll('.weak-img'));
  for (const box of boxes) {
    const rid = box.dataset.wr, q = +box.dataset.wq, key = rid + '|' + q;
    let url = weakImgCache.get(key);
    if (url === undefined) {
      url = '';
      try {
        const round = state.rounds.find(r => r.id === rid);
        if (round && round.examPath && window.KMMS && window.KMMS.ready && window.RETEST) {
          if (!weakBufCache.has(rid)) weakBufCache.set(rid, await window.KMMS.fetchBuf(round.examPath));
          const buf = weakBufCache.get(rid);
          const cv = buf ? await window.RETEST.renderProblem(buf.slice(0), q) : null;
          if (cv) url = cv.toDataURL('image/jpeg', 0.92);
        }
      } catch (e) { console.warn('문제 그림을 못 불러왔어요', e); }
      weakImgCache.set(key, url);
    }
    if (!box.isConnected) continue;   // 그 사이 보고서가 다시 그려졌으면 건너뜀
    if (url) {
      box.innerHTML = '';
      const img = new Image(); img.src = url; img.alt = `${q}번 문제`;
      img.style.cssText = 'width:100%; max-width:100%; height:auto; display:block; border:1px solid var(--line);';   // 원래 비율 그대로(안 잘리고 안 찌그러지게), 너비만 적당히
      box.appendChild(img);
      await (img.decode ? img.decode().catch(() => {}) : Promise.resolve());
    } else {
      box.replaceWith(Object.assign(document.createElement('div'), { className: 'field-hint no-print', textContent: '문제 그림이 없어요 (본시험지 파일이 없거나 문제를 찾지 못했어요)' }));
    }
  }
}

/* ===== 입학테스트 현황: 시험지 이름·학년 바꾸기, 한 학생 전용 시험지를 공용으로, 삭제 (입학테스트 화면에는 시험지 탭이 없어서 여기서 함) ===== */
function entEditRound(id) {
  const r = state.rounds.find(x => x.id === id);
  if (!r) return;
  closeWsModal();
  const ov = document.createElement('div');
  ov.id = 'wsModal'; ov.className = 'ws-modal';
  ov.innerHTML = `<div class="ws-modal-box"><h3>입학테스트 시험지 정보</h3>
    <div class="field-hint" style="margin:6px 0 4px;">제목 (앞에 "입학테스트"가 없으면 자동으로 붙어요)</div>
    <input type="text" id="entEdTitle" value="${escapeHtml(r.title || '')}" style="width:100%;box-sizing:border-box;padding:8px;font-size:15px;margin-bottom:10px;">
    <div class="field-hint" style="margin:0 0 4px;">학년</div>
    <select id="entEdGrade" style="width:100%;padding:8px;font-size:15px;margin-bottom:10px;">${ALL_GRADES.map(g => `<option value="${g}"${g === r.grade ? ' selected' : ''}>${g}</option>`).join('')}</select>
    ${r.individual ? `<label class="field-hint" style="display:flex;align-items:center;gap:6px;margin-bottom:10px;"><input type="checkbox" id="entEdShare" checked> <span>공용 시험지로 바꾸기 (같은 시험지를 보는 학생 누구나 채점 화면에서 고를 수 있어요)</span></label>` : ''}
    <div class="ws-modal-btns"><button type="button" class="btn ghost" id="entEdCancel">취소</button><button type="button" class="btn primary" id="entEdSave">저장</button></div></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', e => {
    if (e.target === ov || e.target.closest('#entEdCancel')) { closeWsModal(); return; }
    if (!e.target.closest('#entEdSave')) return;
    let title = document.getElementById('entEdTitle').value.trim();
    if (!title) { toast('제목을 입력해주세요.'); return; }
    if (!/입학\s*(테스트|TEST)/i.test(title)) title = '입학테스트 ' + title;
    r.title = title;
    r.grade = document.getElementById('entEdGrade').value;
    const share = document.getElementById('entEdShare');
    if (share && share.checked) { delete r.individual; delete r.studentId; delete r.studentName; delete r.hintName; }
    saveState(); closeWsModal(); renderRounds(); populateSelects();
    toast('시험지 정보를 바꿨어요.' + (share && share.checked ? ' 이제 공용 시험지예요.' : ''));
  });
}
document.addEventListener('DOMContentLoaded', () => {
  const body = document.getElementById('entStatusBody');
  if (!body) return;
  body.addEventListener('click', e => {
    const ed = e.target.closest('[data-ent-edit]');
    if (ed) { entEditRound(ed.dataset.entEdit); return; }
    const dl = e.target.closest('[data-ent-del]');
    if (!dl) return;
    const r = state.rounds.find(x => x.id === dl.dataset.entDel);
    if (!r) return;
    if (!confirm(`"${r.title || '이 시험지'}"를 지울까요?\n이 시험지로 채점한 기록도 함께 삭제돼요. 되돌릴 수 없어요.`)) return;
    state.rounds = state.rounds.filter(x => x.id !== r.id);
    state.results = state.results.filter(x => x.roundId !== r.id);
    state.retests = (state.retests || []).filter(x => x.roundId !== r.id);
    saveState(); renderRounds(); populateSelects();
    toast('시험지를 삭제했어요.');
  });
});

// 앱을 열면(서버 연결 후) 이미 서버에 올라간 시험지의 이 컴퓨터 사본을 한 번 정리함
document.addEventListener('DOMContentLoaded', () => {
  let tries = 0;
  const t = setInterval(() => {
    if (++tries > 60) { clearInterval(t); return; }
    if (!(window.KMMS && window.KMMS.ready) || window.KMMS.demo) return;
    clearInterval(t);
    if (freeLocalExamCopies()) saveState();
  }, 3000);
});
