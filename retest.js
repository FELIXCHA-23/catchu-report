/* 재시험지 자동 생성 — 회차에 미리 올려 둔 "재시험지 PDF"에서, 학생이 틀린 번호의 문제만 잘라 모아
   그 학생 전용 재시험지(PDF)를 만든다. 문제는 한 장에 4문제씩 2단(시험지 모양)으로 배치하고,
   재시험지 PDF 맨 뒤의 빠른정답 쪽(또는 예전 방식으로 따로 올린 빠른정답 PDF)에서 같은 번호의 정답만 잘라 끝에 붙인다.
   - PDF 읽기·자르기: pdf.js (필요할 때만 CDN에서 불러옴), PDF 만들기: jsPDF(이미 페이지에 있음)
   - 한글 글꼴 문제를 피하려고 머리말·배치는 전부 캔버스에 그려서 이미지로 PDF에 넣음 */
(function () {
  'use strict';

  const PDFJS_VER = '3.11.174';
  const PDFJS_URL = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VER}/pdf.min.js`;
  const PDFJS_WORKER = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VER}/pdf.worker.min.js`;
  const RENDER_SCALE = 2.78;                 // PDF 1pt = 2.78px (200dpi)
  const ANS_ZOOM = 3;                        // 빠른정답 칸은 3배 해상도로 잘라서, 크게 키워 붙여도 글씨가 또렷하게
  const PAGE_W = 1654, PAGE_H = 2339;        // A4 @200dpi
  const FOOTER_PT = 56;                      // 쪽 아래 여백(pt) — 쪽 번호가 있는 곳은 문제로 안 침

  let pdfjsPromise = null;
  function loadPdfJs() {
    if (window.pdfjsLib) { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; return Promise.resolve(window.pdfjsLib); }
    if (!pdfjsPromise) {
      pdfjsPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = PDFJS_URL;
        s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; resolve(window.pdfjsLib); };
        s.onerror = () => reject(new Error('PDF 도구(pdf.js)를 불러오지 못했어요. 인터넷을 확인해주세요.'));
        document.head.appendChild(s);
      });
    }
    return pdfjsPromise;
  }

  async function openPdf(buf) {
    const lib = await loadPdfJs();
    return lib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;   // 원본이 비워지지 않게 복사본을 넘김
  }

  // 문제지: 쪽마다 "큰 번호표(01, 02…)"를 찾아 각 문제가 차지하는 칸을 계산함. 정답·해설 쪽은 건너뜀.
  // 한 쪽은 2단(왼쪽 열 / 오른쪽 열)이고, 문제는 번호표 위치부터 같은 열의 다음 문제 직전까지임.
  // 문제 위에는 "| 유형명 | 정답률 64%" 와 "[유사] 출처" 두 줄(머리글)이 붙어 있는데, 재시험지에는 필요 없으므로
  //  - 위쪽: 이 문제의 머리글 바로 아래부터 자르고
  //  - 아래쪽: 다음 문제의 머리글이 시작하는 곳 직전에서 끊음 (다음 문제의 유형명이 딸려 들어오지 않게)
  // 번호표(01 같은 큰 숫자)는 나중에 1번부터 다시 그리도록 위치를 같이 기록함.
  async function scanProblems(pdf) {
    const found = {};
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      if (tc.items.some(it => it.str.trim() === '해설')) continue;
      const half = vp.width / 2;
      const colOf = x => (x < half ? 0 : 1);
      // 모든 글자 조각의 위치 (위에서부터 y, 글자 크기, 아랫선)
      const items = tc.items.filter(it => it.str && it.str.trim()).map(it => {
        const size = Math.hypot(it.transform[0], it.transform[1]);
        const base = vp.height - it.transform[5];
        return { str: it.str.trim(), x: it.transform[4], w: it.width || 0, size, base, top: base - size * 0.8 };
      });
      const marks = [];
      // 번호표 자리: 왼쪽 열은 왼쪽 가장자리, 오른쪽 열은 가운데선 바로 오른쪽 (제목·머리말에 들어 있는 큰 숫자를 번호로 잘못 읽지 않게)
      const nearColLeft = x => (x >= 14 && x <= 70) || (x >= half + 2 && x <= half + 50);
      items.forEach(it => {
        if (!/^(0\d|[1-9]\d)$/.test(it.str) || it.size < 15 || !nearColLeft(it.x)) return;      // 큰 번호표만 (쪽 번호·본문 숫자는 작음)
        marks.push({ num: parseInt(it.str, 10), x: it.x, w: it.w, size: it.size, base: it.base, y: it.top });
      });
      // 각 문제의 머리글: 번호표 위쪽 가까이에서 "|" 로 시작하는 줄부터 번호표 위까지
      marks.forEach(m => {
        const pipes = items.filter(it => it.str.startsWith('|') && Math.abs(it.x - m.x) < 14 && it.top < m.y - 4 && m.y - it.top < 70);
        if (!pipes.length) { m.headTop = null; m.headBottom = null; return; }
        m.headTop = Math.min(...pipes.map(it => it.top)) - 2;
        const lines = items.filter(it => it.top >= m.headTop + 1 && it.top < m.y - 1 && it.x >= (colOf(m.x) === 0 ? 0 : half) && it.x < (colOf(m.x) === 0 ? half : vp.width));
        m.headBottom = Math.max(...lines.map(it => it.base)) + 3;
      });
      marks.forEach(m => {
        const col = colOf(m.x);
        const same = marks.filter(o => colOf(o.x) === col && o.y > m.y + 10).sort((a, b) => a.y - b.y);
        const next = same[0];
        const bottom = next ? (next.headTop != null ? next.headTop - 2 : next.y - 6) : vp.height - FOOTER_PT;
        if (found[m.num]) return;                               // 같은 번호가 또 나오면 처음 것만
        const top = Math.max(0, m.headBottom != null ? Math.max(m.headBottom, m.y - 6) : m.y - 6);
        found[m.num] = {
          page: p, top, bottom,
          left: col === 0 ? 24 : half + 4, right: col === 0 ? half - 4 : vp.width - 24,
          mark: { left: m.x - 1.5, right: m.x + m.w + 2, top: m.y - 1, bottom: m.base + 2, base: m.base, size: m.size },
          align: true,   // 번호 높이를 맞춰 붙이기 위해 위·옆 여백을 자르지 않음
          headTop: m.headTop,
        };
      });
    }
    return found;
  }

  // 빠른정답 표의 가로줄 위치(pt, 위→아래)를 찾음: 쪽을 그림으로 그려서, 표 너비의 대부분을 가로로 가로지르는 가는 줄을 찾음
  async function findTableRules(page, vp, marks, colGap, rows) {
    const S = 2;
    const v2 = page.getViewport({ scale: S });
    const cv = document.createElement('canvas'); cv.width = Math.ceil(v2.width); cv.height = Math.ceil(v2.height);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: v2 }).promise;
    const minX = Math.min(...marks.map(m => m.x)), maxX = Math.max(...marks.map(m => m.x));
    const x0 = Math.max(0, minX - 2), x1 = Math.min(vp.width, maxX + colGap - 10);
    const yMin = Math.max(0, rows[0].y - 60), yMax = Math.min(vp.height, rows[rows.length - 1].y + 60);
    const px0 = Math.floor(x0 * S), px1 = Math.ceil(x1 * S), py0 = Math.floor(yMin * S), py1 = Math.ceil(yMax * S);
    const W = px1 - px0, H = py1 - py0;
    if (W < 20 || H < 20) return [];
    const data = ctx.getImageData(px0, py0, W, H).data;
    const hits = [];
    for (let y = 0; y < H; y++) {
      let dark = 0, n = 0;
      for (let x = 0; x < W; x += 2) { const i = (y * W + x) * 4; n++; if (data[i] < 215 || data[i + 1] < 215 || data[i + 2] < 215) dark++; }
      if (dark / n > 0.8) hits.push(yMin + y / S);
    }
    // 붙어 있는 줄(굵은 줄은 여러 픽셀)은 하나로 묶어 가운데 위치를 씀
    const lines = [];
    hits.forEach(y => { const l = lines[lines.length - 1]; if (l && y - l.end < 1.2) { l.end = y; } else lines.push({ start: y, end: y }); });
    return lines.map(l => (l.start + l.end) / 2);
  }

  // 빠른정답: 번호표(두 자리 숫자)가 표 모양으로 늘어서 있음. 각 번호의 칸 = 번호 오른쪽 ~ 다음 열 번호 앞, 위아래는 이웃 행과의 가운데까지.
  async function scanAnswers(pdf, pageNo) {
    pageNo = pageNo || 1;
    const found = {};
    const page = await pdf.getPage(pageNo);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const marks = [];
    tc.items.forEach(it => {
      const s = it.str.trim();
      if (!/^\d{2}$/.test(s)) return;
      const size = Math.hypot(it.transform[0], it.transform[1]);
      if (size < 7 || size > 14) return;
      const top = vp.height - (it.transform[5] + size * 0.8);
      if (top > vp.height - 70) return;                         // 아래 쪽 번호
      marks.push({ num: parseInt(s, 10), x: it.transform[4], y: top + size / 2, w: it.width || size * 1.2, size, base: vp.height - it.transform[5] });
    });
    if (!marks.length) return found;
    // 머리말의 "30문제" 같은 숫자를 번호표로 오인하지 않도록, 표가 시작하는 "01"보다 위에 있는 것은 버림
    const firstOne = marks.filter(m => m.num === 1).sort((a, b) => b.y - a.y)[0];
    if (firstOne) { for (let i = marks.length - 1; i >= 0; i--) if (marks[i].y < firstOne.y - 8) marks.splice(i, 1); }
    // 정답 안에 든 두 자리 숫자(예: "x=12")를 번호표로 오인하지 않게: 같은 번호가 두 번 나오면
    // 번호표가 많이 늘어선 세로줄(열)에 있는 쪽만 번호로 씀
    {
      const colCount = {};
      marks.forEach(m => { const k = Math.round(m.x / 8); colCount[k] = (colCount[k] || 0) + 1; });
      const colScore = m => [-1, 0, 1].reduce((s, d) => s + (colCount[Math.round(m.x / 8) + d] || 0), 0);
      const best = {};
      marks.forEach(m => { const b = best[m.num]; if (!b || colScore(m) > colScore(b)) best[m.num] = m; });
      for (let i = marks.length - 1; i >= 0; i--) if (best[marks[i].num] !== marks[i]) marks.splice(i, 1);
    }
    const rows = []; // 같은 줄끼리 묶음
    marks.slice().sort((a, b) => a.y - b.y).forEach(m => {
      const r = rows.find(r => Math.abs(r.y - m.y) < 6);
      if (r) { r.items.push(m); r.y = (r.y * (r.items.length - 1) + m.y) / r.items.length; } else rows.push({ y: m.y, items: [m] });
    });
    rows.sort((a, b) => a.y - b.y);
    const colXs = Array.from(new Set(marks.map(m => Math.round(m.x / 8) * 8))).sort((a, b) => a - b);
    const colGap = colXs.length > 1 ? (colXs[colXs.length - 1] - colXs[0]) / (colXs.length - 1) : 80;
    // 표의 오른쪽 끝: 답이 길면 원본 표에서 칸 여러 개를 합쳐 한 줄에 쓰므로, 줄의 마지막 번호는 표 끝까지 잘라 와야 답이 안 잘림
    const tableRight = Math.max(...marks.map(m => m.x)) + colGap - 6;
    // 분수(1/10, 75/4)처럼 키가 큰 정답은 칸(줄)이 더 높고 글자 위치만으로는 높이를 알 수 없어서,
    // 표의 가로줄을 직접 찾아 "줄과 줄 사이"를 한 칸으로 씀. 못 찾으면 예전처럼 이웃 줄과의 거리로 짐작함
    let rules = [];
    try { rules = await findTableRules(page, vp, marks, colGap, rows); } catch (e) { console.warn('표 가로줄을 못 찾았어요', e && e.message); }
    rows.forEach((r, ri) => {
      const prev = rows[ri - 1], next = rows[ri + 1];
      // 이웃 줄과의 가운데까지 자르되, 표의 가로줄이 같이 잘려 들어오지 않게 조금 덜 자름
      let up = (prev ? (r.y - prev.y) / 2 : (next ? (next.y - r.y) / 2 : 14)) * 0.82;
      let down = (next ? (next.y - r.y) / 2 : (prev ? (r.y - prev.y) / 2 : 14)) * 0.82;
      const above = rules.filter(y => y < r.y - 3).pop(), below = rules.find(y => y > r.y + 3);
      if (above != null && below != null && below - above > 12 && below - above < 100) {   // 줄과 줄 사이 (줄 자체는 빼려고 1.5pt 안쪽)
        up = r.y - (above + 1.5); down = (below - 1.5) - r.y;
      }
      r.items.sort((a, b) => a.x - b.x).forEach((m, ci, arr) => {
        if (found[m.num]) return;
        found[m.num] = { page: pageNo, eraseRules: true, top: r.y - up, bottom: r.y + down, left: m.x - 2.5, right: ci + 1 < arr.length ? arr[ci + 1].x - 6 : Math.max(m.x + colGap - 6, tableRight),
          mark: { left: m.x - 1, right: m.x + m.w + 1.5, top: m.base - m.size * 0.85, bottom: m.base + m.size * 0.25, base: m.base, size: m.size } };
      });
    });
    return found;
  }

  // 해설 쪽에서 정답만 따오기: 재시험지 끝에 빠른정답 표가 없고 "정답 ⑤ + 해설"만 붙어 있을 때,
  // 각 문제의 첫 줄(번호표 + "정답 ⑤")만 잘라서 빠른정답으로 씀
  async function scanExplanations(pdf) {
    const found = {};
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      if (!tc.items.some(it => it.str.trim() === '해설')) continue;
      const half = vp.width / 2;
      const items = tc.items.filter(it => it.str && it.str.trim()).map(it => {
        const size = Math.hypot(it.transform[0], it.transform[1]);
        const base = vp.height - it.transform[5];
        return { str: it.str.trim(), x: it.transform[4], w: it.width || 0, size, base, top: base - size * 0.8 };
      });
      items.filter(it => /^(0\d|[1-9]\d)$/.test(it.str) && it.size >= 15 && ((it.x >= 14 && it.x <= 70) || (it.x >= half + 2 && it.x <= half + 50))).forEach(m => {
        const num = parseInt(m.str, 10);
        if (found[num]) return;
        const col = m.x < half ? 0 : 1;
        // 번호표와 같은 줄(번호표보다 작은 글자)
        const row = items.filter(it => it !== m && it.x > m.x + m.w - 1 && (col === 1 || it.x < half) && it.top < m.base - 1 && it.base > m.top + 2 && it.size < m.size);
        if (!row.some(it => /정답/.test(it.str))) return;
        // 보기 번호(①~⑤)·분수(4/3) 같은 정답은 글자가 아니라 그림이라서 글자 위치로는 안 잡힘 —
        // 오른쪽은 칸 끝까지(여백은 trim이 잘라 줌), 아래는 정답 밑 가로줄 바로 위까지(= 아래쪽 "해설" 글자 머리 위 12pt) 잡음.
        // 정답이 분수처럼 키가 크면 번호줄 밑으로 내려오기 때문에, 예전처럼 번호 밑줄(base+1)에서 자르면 아랫부분이 잘림.
        const colEnd = col === 0 ? half - 4 : vp.width - 24;
        const below = items.filter(it => it.str === '해설' && it.top > m.base && (col === 1 ? it.x >= half : it.x < half)).sort((a, b) => a.top - b.top)[0];
        const bottom = below ? Math.min(Math.max(below.top - 12, m.base + 1), m.base + 70) : m.base + 1;
        found[num] = {
          page: p, top: Math.max(0, m.top - 3), bottom,
          left: m.x - 4, right: colEnd,
          mark: { left: m.x - 1.5, right: m.x + m.w + 2, top: m.top - 1, bottom: m.base + 2, base: m.base, size: m.size },
        };
      });
    }
    return found;
  }

  // 재시험지 PDF 맨 뒤에 빠른정답 표가 붙어 있음 — 뒤쪽 쪽부터 거슬러 올라가며 "정답"이라는 글자가 있고
  // 번호표가 여러 개 늘어선 쪽을 찾음 (못 찾으면 null)
  async function findAnswerPage(pdf) {
    for (let p = pdf.numPages; p >= 1 && p > pdf.numPages - 4; p--) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      if (!tc.items.some(it => /정답/.test(it.str))) continue;
      if (tc.items.some(it => it.str.trim() === '해설')) continue;   // 해설 쪽은 빠른정답 표가 아님
      const spots = await scanAnswers(pdf, p);
      if (Object.keys(spots).length >= 5) return { page: p, spots };
    }
    // 빠른정답 표가 맨 뒤가 아니라 문제 쪽 바로 뒤(해설 쪽보다 앞)에 있는 시험지도 있음 — 그 앞쪽에서 "빠른정답" 제목이 있는 쪽을 찾음
    for (let p = Math.max(pdf.numPages - 4, 0); p >= 1; p--) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      if (!tc.items.some(it => /빠른\s*정답/.test(it.str))) continue;
      if (tc.items.some(it => it.str.trim() === '해설')) continue;
      const spots = await scanAnswers(pdf, p);
      if (Object.keys(spots).length >= 5) return { page: p, spots };
    }
    return null;
  }

  // 잘라낸 그림의 흰 여백을 줄임
  function trim(cv, pad) {
    const ctx = cv.getContext('2d');
    const { width: w, height: h } = cv;
    const d = ctx.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3] > 10 && (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235)) {
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return cv;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    const octx = out.getContext('2d');
    octx.fillStyle = '#fff'; octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  // 빠른정답 칸을 넓게 잘라 왔을 때 딸려 들어온 표의 세로줄(칸 높이 거의 전체를 차지하는 가는 줄)을 하얗게 지움
  function eraseVerticalRules(cv) {
    const ctx = cv.getContext('2d');
    const { width: w, height: h } = cv;
    if (w < 3 || h < 10) return;
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    const maxRun = Math.max(3, Math.round(h * 0.06));   // 줄은 가늚 (글자 획보다 훨씬 김)
    let x = 0, changed = false;
    const isRule = x => { let dark = 0; for (let y = 0; y < h; y++) { const i = (y * w + x) * 4; if (d[i] < 200 || d[i + 1] < 200 || d[i + 2] < 200) dark++; } return dark >= h * 0.9; };
    while (x < w) {
      if (!isRule(x)) { x++; continue; }
      let e = x; while (e + 1 < w && isRule(e + 1)) e++;
      if (e - x + 1 <= maxRun) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, e + 1); xx++) for (let y = 0; y < h; y++) { const i = (y * w + xx) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 255; }
        changed = true;
      }
      x = e + 1;
    }
    if (changed) ctx.putImageData(img, 0, 0);
  }

  // 아래쪽의 흰 여백만 줄임 (위·옆은 그대로 둠)
  function trimBottom(cv, pad) {
    const ctx = cv.getContext('2d');
    const { width: w, height: h } = cv;
    const d = ctx.getImageData(0, 0, w, h).data;
    let y1 = -1;
    for (let y = h - 1; y >= 0 && y1 < 0; y--) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3] > 10 && (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235)) { y1 = y; break; }
      }
    }
    if (y1 < 0) return cv;
    const nh = Math.min(h, y1 + 1 + pad);
    const out = document.createElement('canvas');
    out.width = w; out.height = nh;
    const octx = out.getContext('2d');
    octx.fillStyle = '#fff'; octx.fillRect(0, 0, w, nh);
    octx.drawImage(cv, 0, 0, w, nh, 0, 0, w, nh);
    return out;
  }

  // PDF 쪽을 한 번만 그려서 재사용하며 영역을 잘라냄
  // zoom > 1 이면 (빠른정답처럼 작은 글씨를 크게 키워 붙일 때) 쪽 전체 대신 필요한 영역만 더 높은 해상도로 그려서 글씨가 흐려지지 않게 함
  function makeCropper(pdf, zoom) {
    const cache = {};
    const Z = zoom && zoom > 1 ? zoom : 1;
    return async (spec) => {
      const S = RENDER_SCALE * Z;
      let src, bx = 0, by = 0;   // src 캔버스의 (0,0)이 쪽 전체 좌표로 (bx, by)
      if (Z === 1) {
        if (!cache[spec.page]) {
          const page = await pdf.getPage(spec.page);
          const vp = page.getViewport({ scale: RENDER_SCALE });
          const cv = document.createElement('canvas');
          cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
          const ctx = cv.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          cache[spec.page] = cv;
        }
        src = cache[spec.page];
      } else {
        const page = await pdf.getPage(spec.page);
        const vp = page.getViewport({ scale: S });
        bx = Math.max(0, Math.floor(spec.left * S) - 4); by = Math.max(0, Math.floor(spec.top * S) - 4);
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.min(Math.ceil(vp.width) - bx, Math.ceil((spec.right - spec.left) * S) + 8));
        cv.height = Math.max(1, Math.min(Math.ceil(vp.height) - by, Math.ceil((spec.bottom - spec.top) * S) + 8));
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        await page.render({ canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, -bx, -by] }).promise;
        src = cv;
      }
      const fullW = Z === 1 ? src.width : bx + src.width, fullH = Z === 1 ? src.height : by + src.height;
      const x = Math.max(0, Math.floor(spec.left * S)), y = Math.max(0, Math.floor(spec.top * S));
      const w = Math.min(fullW - x, Math.ceil((spec.right - spec.left) * S)), h = Math.min(fullH - y, Math.ceil((spec.bottom - spec.top) * S));
      if (!(w > 0 && h > 0)) console.warn('crop 영역이 이상해요', JSON.stringify({ spec: { ...spec, mark: undefined }, x, y, w, h, sw: fullW, sh: fullH }));
      const out = document.createElement('canvas');
      out.width = Math.max(1, w); out.height = Math.max(1, h);
      const octx = out.getContext('2d');
      octx.fillStyle = '#fff'; octx.fillRect(0, 0, out.width, out.height);
      octx.drawImage(src, x - bx, y - by, w, h, 0, 0, w, h);
      if (spec.mark && spec.label) {
        // 원래 번호표(03 같은 숫자)를 지우고, 같은 자리·같은 색으로 재시험지 번호(1, 2, 3…)를 다시 씀
        const mk = spec.mark;
        const mx = Math.floor(mk.left * S), my = Math.floor(mk.top * S), mw = Math.ceil((mk.right - mk.left) * S), mh = Math.ceil((mk.bottom - mk.top) * S);
        let best = null, bestC = 40;
        try {
          const d = src.getContext('2d').getImageData(Math.max(0, mx - bx), Math.max(0, my - by), Math.max(1, mw), Math.max(1, mh)).data;
          for (let k = 0; k < d.length; k += 4) { const c = Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2]); if (c > bestC) { bestC = c; best = [d[k], d[k + 1], d[k + 2]]; } }
        } catch (e) { /* 색을 못 읽으면 검정 */ }
        const ox = mx - x, oy = my - y;
        octx.fillStyle = '#fff'; octx.fillRect(ox - 2, oy - 2, mw + 6, mh + 4);
        octx.fillStyle = best ? `rgb(${best[0]},${best[1]},${best[2]})` : '#111';
        octx.font = `900 ${Math.round(mk.size * S * 0.98)}px ${FONT}`;
        octx.textBaseline = 'alphabetic'; octx.textAlign = 'left';
        octx.fillText(spec.label, ox, Math.round(mk.base * S) - y);
      }
      if (spec.eraseRules) eraseVerticalRules(out);
      if (spec.align) {
        // 문제 칸: 아래 빈 곳만 줄이고, 번호 윗선이 칸 위에서 몇 px 떨어져 있는지 기록 (붙일 때 번호 높이를 똑같이 맞추는 데 씀)
        const o = trimBottom(out, 10);
        o.markTopPx = spec.mark ? Math.max(0, spec.mark.top * S - y) : 0;
        return o;
      }
      return trim(out, 6);
    };
  }

  // 긴 문제를 나눌 자리: [from, to) 사이에서 가로줄 전체가 하얀 줄(글줄 사이 빈 곳)을 아래쪽부터 찾음. 없으면 to에서 자름
  function findBreakRow(cv, from, to) {
    const w = cv.width;
    from = Math.max(0, Math.floor(from)); to = Math.min(cv.height, Math.floor(to));
    if (to - from < 4) return to;
    const d = cv.getContext('2d').getImageData(0, from, w, to - from).data;
    let run = 0;
    for (let y = to - from - 1; y >= 0; y--) {
      let white = true;
      for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4; if (d[i] < 225 || d[i + 1] < 225 || d[i + 2] < 225) { white = false; break; } }
      if (white) { run++; if (run >= 6) return from + y + run - 1 - Math.floor(run / 2); } else run = 0;   // 빈 줄이 몇 px 이어지는 곳의 가운데
    }
    return to;
  }

  // 가로로 너무 긴 답 그림을 띄어쓰기(세로로 하얀 틈) 자리에서 여러 줄로 나눠 세로로 쌓음 (줄마다 maxW 이하)
  function wrapImage(cv, maxW) {
    maxW = Math.floor(maxW);
    if (cv.width <= maxW || maxW < 20) return cv;
    const { width: w, height: h } = cv;
    const d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    const white = new Uint8Array(w);
    for (let x = 0; x < w; x++) {
      let ok = 1;
      for (let y = 0; y < h; y++) { const i = (y * w + x) * 4; if (d[i] < 225 || d[i + 1] < 225 || d[i + 2] < 225) { ok = 0; break; } }
      white[x] = ok;
    }
    const minGap = Math.max(3, Math.round(h * 0.12));   // 글자 사이 틈보다 넓은 틈(띄어쓰기·쉼표 뒤)
    const pieces = [];
    let start = 0;
    while (w - start > maxW) {
      let cut = -1, fallback = -1;
      for (let x = start + maxW; x > start + maxW * 0.4; x--) {
        if (!white[x]) continue;
        let a = x; while (a > start && white[a - 1]) a--;
        if (fallback < 0) fallback = x;
        if (x - a + 1 >= minGap) { cut = x; break; }
        x = a;
      }
      if (cut < 0) cut = fallback > 0 ? fallback : start + maxW;
      pieces.push([start, cut]);
      start = cut;
      while (start < w - 1 && white[start]) start++;   // 다음 줄 앞의 빈 곳은 뺌
    }
    pieces.push([start, w]);
    const lineGap = Math.round(h * 0.15);
    const out = document.createElement('canvas');
    out.width = Math.max(...pieces.map(([a, b]) => b - a));
    out.height = pieces.length * h + (pieces.length - 1) * lineGap;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
    pieces.forEach(([a, b], i) => ctx.drawImage(cv, a, 0, b - a, h, 0, i * (h + lineGap), b - a, h));
    return out;
  }

  // 초등부 풀이 줄: 문제 아래 빈 곳(contentBottom ~ cellBottom)에 연한 회색 가는 가로줄 5줄.
  // 1~4번째 줄은 칸 전체 너비, 5번째 줄은 오른쪽 절반에 "답 :" + 밑줄.
  // 줄 간격은 빈 곳을 5등분한 값 — 10mm보다 넓으면 15% 줄여 아래 여백을 조금 남기고, 10mm 이하면 줄이지 않고 빈 곳에 꼭 맞춤
  const WORK_MM = PAGE_W / 210;          // 1mm = 약 7.9px
  const WORK_TOP_PAD = WORK_MM * 2;      // 문제 끝과 첫 줄 위 칸 사이에 둘 여유
  const WORK_BOT_PAD = WORK_MM * 1.5;    // 칸 아래 끝(다음 문제·쪽 아래)과의 여유
  function workLineGap(room) {
    const d = room / 5;
    return d > WORK_MM * 10 ? d * 0.85 : d;
  }
  function drawWorkLines(ctx, x, w, contentBottom, cellBottom) {
    const start = contentBottom + WORK_TOP_PAD;
    const room = cellBottom - WORK_BOT_PAD - start;
    const d = workLineGap(room);
    if (!(d >= WORK_MM * 4)) return;       // 줄을 그을 자리가 거의 없으면(4mm 미만) 긋지 않음
    ctx.save();
    ctx.strokeStyle = '#c4c4c4'; ctx.lineWidth = 2; ctx.lineCap = 'butt';
    ctx.beginPath();
    for (let i = 1; i <= 4; i++) {
      const ly = Math.round(start + d * i) + 0.5;
      ctx.moveTo(x, ly); ctx.lineTo(x + w, ly);
    }
    // 5번째 줄: 오른쪽 절반에 "답 : ______"
    const ly5 = Math.round(start + d * 5) + 0.5;
    const half = x + w / 2;
    const fs = Math.round(Math.min(34, Math.max(24, d * 0.42)));
    ctx.font = `500 ${fs}px ${FONT}`;
    const label = '답 :';
    const lw = ctx.measureText(label).width;
    ctx.moveTo(half + lw + 14, ly5); ctx.lineTo(x + w, ly5);
    ctx.stroke();
    ctx.fillStyle = '#8a8a8a'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.fillText(label, half, ly5 - 6);
    ctx.restore();
  }

  function fitImage(ctx, img, x, y, maxW, maxH, maxScale) {
    const s = Math.min(maxW / img.width, maxH / img.height, maxScale || 1.6);
    const w = img.width * s, h = img.height * s;
    ctx.drawImage(img, x, y, w, h);
    return { w, h };
  }

  async function ensureFont() {
    try { await document.fonts.load('700 40px "Noto Sans KR"'); await document.fonts.load('400 24px "Noto Sans KR"'); } catch (e) { /* 글꼴이 없으면 기본 글꼴로 */ }
  }
  const FONT = '"Noto Sans KR", "Malgun Gothic", sans-serif';

  function newPage() {
    const cv = document.createElement('canvas'); cv.width = PAGE_W; cv.height = PAGE_H;
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    return { cv, ctx };
  }

  // 우리 CI(로고 + KASTLE MATH). 흑백 출력용이라 로고는 회색조로 그림
  let logoPromise = null;
  function loadLogo() {
    if (!logoPromise) {
      logoPromise = new Promise(res => {
        const img = new Image();
        // 깨진 그림이면(크기 0) 로고 없이 만들고, 다음 번에 다시 불러봄 (깨진 채로 저장해 두면 재시험지가 계속 실패함)
        const ok = () => (img.naturalWidth > 0 && img.naturalHeight > 0) ? res(img) : fail();
        const fail = () => { logoPromise = null; res(null); };
        img.onload = ok;
        img.onerror = fail;
        img.src = 'logo.png?r=' + Date.now();
      });
    }
    return logoPromise;
  }

  function drawHeader(ctx, o) {
    const L = 90, R = PAGE_W - 90;
    ctx.fillStyle = '#111'; ctx.textBaseline = 'alphabetic';
    let tx = L;
    let logoOk = !!o.logo;
    if (o.logo) {
      const lh = 78, lw = o.logo.width * (lh / o.logo.height);
      ctx.save();
      try { ctx.drawImage(o.logo, L, 120 - lh + 14, lw, lh); }
      catch (e) { logoOk = false; logoPromise = null; console.warn('로고를 그리지 못했어요', e && e.message); }
      ctx.restore();
      if (logoOk) tx = L + lw + 16;
    }
    ctx.font = `900 46px ${FONT}`; ctx.fillStyle = '#111'; ctx.fillText('KASTLE MATH', tx, 120);
    ctx.fillStyle = '#111'; ctx.font = `900 64px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(o.kind, PAGE_W / 2, 215);
    ctx.textAlign = 'left';
    ctx.font = `400 28px ${FONT}`; ctx.fillStyle = '#555';
    ctx.textAlign = 'center'; ctx.fillText(o.title, PAGE_W / 2, 262); ctx.textAlign = 'left';
    // 이름 칸
    ctx.strokeStyle = '#222'; ctx.lineWidth = 2;
    ctx.strokeRect(L, 290, 330, 70); ctx.strokeRect(L + 330, 290, 470, 70);
    ctx.font = `700 26px ${FONT}`; ctx.fillStyle = '#111'; ctx.fillText('이름', L + 120, 336);
    ctx.font = `500 30px ${FONT}`; ctx.fillText(o.studentName || '', L + 360, 336);
    ctx.strokeRect(R - 520, 290, 200, 70); ctx.strokeRect(R - 320, 290, 320, 70);
    ctx.font = `700 26px ${FONT}`; ctx.fillText('날짜', R - 470, 336);
    ctx.font = `500 26px ${FONT}`; ctx.fillText(o.dateText || '', R - 300, 336);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(L, 392); ctx.lineTo(R, 392); ctx.stroke();
  }
  function drawFooter(ctx, text) {
    ctx.fillStyle = '#888'; ctx.font = `400 22px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(text, PAGE_W / 2, PAGE_H - 50); ctx.textAlign = 'left';
  }

  // 시험지 PDF에서 틀린 번호의 문제(와 정답)를 잘라 옴. startNo: 앞에서 이미 쓴 문항 수 — 번호를 이어서 1, 2, 3… 으로 다시 씀
  // src.paperBuf = 재시험지 PDF, src.mainBuf = 본시험지 PDF. 둘 다 있으면 문항마다 둘 중 하나를 무작위로 골라 씀
  async function collectSource(src, startNo) {
    const nums = Array.from(new Set((src.nums || []).map(Number))).filter(n => n > 0).sort((a, b) => a - b);
    const streams = [];
    const mk = async (paperBuf, ansBuf, kind) => {
      const paper = await openPdf(paperBuf);
      const spots = await scanProblems(paper);
      // 빠른정답: 따로 올린 빠른정답 PDF(예전 방식)가 있으면 그것을, 없으면 시험지 PDF 맨 뒤의 정답 쪽에서 같은 번호의 정답 칸만 잘라 둠
      let ans = paper, aspots = {};
      try {
        if (ansBuf) { ans = await openPdf(ansBuf); aspots = await scanAnswers(ans, 1); }
        else {
          const f = await findAnswerPage(paper);
          aspots = f ? f.spots : {};
          if (!Object.keys(aspots).length) aspots = await scanExplanations(paper);   // 빠른정답 표가 없으면 해설 쪽의 "정답"에서 따옴
        }
      } catch (e) { console.warn('빠른정답을 읽지 못했어요', e && (e.stack || e.message || String(e))); aspots = {}; }
      streams.push({ kind, spots, crop: makeCropper(paper), aspots, acrop: makeCropper(ans, ANS_ZOOM) });
    };
    if (src.mainBuf) await mk(src.mainBuf, null, 'main');
    if (src.paperBuf) await mk(src.paperBuf, src.ansBuf, 'retest');
    const seq = [];
    // 본시험지·재시험지가 둘 다 있으면(섞기) 문항마다 둘 중 하나를 무작위로 골라 한 문제씩만 넣음
    nums.forEach(n => {
      const has = streams.filter(st => st.spots[n]);
      if (has.length) seq.push({ n, st: has[Math.floor(Math.random() * has.length)] });
    });
    const crops = [], acs = [];
    for (let k = 0; k < seq.length; k++) {
      const { n, st } = seq[k];
      const label = String(startNo + k + 1);
      crops.push({ n, img: await st.crop({ ...st.spots[n], label }) });
      if (st.aspots[n]) {
        try { acs.push({ n, img: await st.acrop({ ...st.aspots[n], label }) }); }
        catch (e) { console.warn('빠른정답을 붙이지 못했어요', e && (e.stack || e.message || String(e))); }
      }
    }
    const found = seq.map(x => x.n);
    const missing = nums.filter(n => !streams.some(st => st.spots[n]));
    // used: 새 번호 순서대로 원래 번호와, 본시험지('main')·재시험지('retest') 중 어디서 뽑았는지
    return { crops, acs, found, missing, used: seq.map(x => ({ n: x.n, kind: x.st.kind })) };
  }

  /**
   * 한 회차: opts = { paperBuf: ArrayBuffer(재시험지 PDF), ansBuf?: ArrayBuffer(빠른정답 PDF), nums: [틀린 번호], title, studentName, dateText }
   * 여러 회차를 한 장으로 모을 때(오답 모음): opts.sources = [{ paperBuf, ansBuf?, nums, label }] 를 순서대로 이어 붙임 (opts.onProgress(i, total) 가능)
   * 돌려주는 값: { blob, pageCount, problemPages, answerPages, found: [번호], missing: [번호 또는 "라벨 번호"], answersFound: [번호], previews: [canvas] }
   */
  async function build(opts) {
    const sources = opts.sources && opts.sources.length ? opts.sources : [{ paperBuf: opts.paperBuf, ansBuf: opts.ansBuf, nums: opts.nums }];
    if (!sources.some(s => (s.nums || []).length)) throw new Error('틀린 번호가 없어요.');
    await ensureFont();
    const logo = await loadLogo();
    const crops = [], acs = [], found = [], missing = [], items = [];
    for (let si = 0; si < sources.length; si++) {
      const src = sources[si];
      if (!(src.nums || []).length) continue;
      if (opts.onProgress) opts.onProgress(si, sources.length);
      let r;
      try { r = await collectSource(src, crops.length); }
      catch (e) { if (sources.length === 1) throw e; missing.push(...(src.nums || []).map(n => `${src.label || ''} ${n}번`.trim())); continue; }
      crops.push(...r.crops); acs.push(...r.acs); found.push(...r.found); items.push(...r.used.map(u => ({ ...u, src: si })));
      missing.push(...r.missing.map(n => (src.label ? `${src.label} ${n}번` : n)));
    }
    if (!crops.length) throw new Error('재시험지에서 해당 번호의 문제를 찾지 못했어요. 재시험지 PDF가 맞는지 확인해주세요.');
    const answersFound = acs.map(a => a.n);

    // 문제 쪽: 한 쪽에 4칸(왼쪽 열 위·아래, 오른쪽 열 위·아래) — 시험지와 같은 배치, 순서대로 채움
    // 첫 쪽에만 머릿말(로고·제목·이름·날짜)을 두고, 2쪽부터는 머릿말을 빼고 그만큼 위로 당겨서 문제를 배치함
    // 긴 문제는 글씨를 줄이지 않고 칸을 더 씀: 한 칸에 안 들어가면 열 하나(위아래 두 칸)를 통째로 쓰고,
    // 열 하나에도 안 들어가면 문장 사이 빈 줄에서 나눠 다음 열(다음 쪽)로 이어서 붙임
    const L = 90, R = PAGE_W - 90, TOP = 420, TOP_NEXT = 150, BOT = PAGE_H - 110, GAP = 34;
    const colW = (R - L - 2 * GAP) / 2;
    const hasAns = acs.length > 0;
    const metaTitle = opts.title || '';
    const geo = pi => { const top = pi === 0 ? TOP : TOP_NEXT; return { top, cellH: (BOT - top - GAP) / 2, colH: BOT - top }; };
    // 초등부 재시험지: 문제마다 아래 빈 곳에 식을 쓰는 풀이 줄 5줄(마지막 줄은 "답 :")을 그림.
    // 한 칸에 넣으면 줄 간격이 7mm도 안 나오는 긴 문제는 열 하나(위아래 두 칸)를 통째로 씀
    const workLines = !!opts.workLines;
    const LINE_MIN = WORK_MM * 7, LINE_ROOM = 5 * LINE_MIN + WORK_TOP_PAD + WORK_BOT_PAD;
    // 모든 문제를 같은 배율로 붙여서 글자·번호 크기가 문제마다 달라지지 않게 함
    const baseScale = Math.min(1.6, ...crops.map(c => colW / c.img.width));
    const placed = [];   // { pi, col, row, img, sy, sh, sc, first }
    let pi = 0, col = 0, row = 0;
    const nextCol = () => { row = 0; col++; if (col > 1) { col = 0; pi++; } };
    crops.forEach(c => {
      const img = c.img, mt = img.markTopPx || 0;
      if (row > 1) nextCol();
      let g = geo(pi);
      const needH = (img.height - mt) * baseScale;
      if (workLines ? needH + LINE_ROOM <= g.cellH : needH <= g.cellH * 1.12) {
        // 한 칸 (살짝 넘치는 것만 그 칸에 맞게 조금 줄임)
        const sc = Math.min(baseScale, (g.cellH + mt * baseScale) / img.height);
        placed.push({ pi, col, row, img, sy: 0, sh: img.height, sc, mt, first: true });
        row++;
        return;
      }
      // 두 칸 이상: 새 열의 맨 위에서 시작
      if (row !== 0) nextCol();
      g = geo(pi);
      if (needH <= g.colH * 1.08) {
        const sc = Math.min(baseScale, (g.colH + mt * baseScale) / img.height);
        placed.push({ pi, col, row: 0, img, sy: 0, sh: img.height, sc, mt, first: true, whole: true });
        row = 2;
        return;
      }
      // 열 하나보다 긴 문제: 빈 줄에서 나눠 여러 열에 이어 붙임
      const sc = baseScale;
      let sy = 0, first = true;
      while (sy < img.height - 2) {
        g = geo(pi);
        const room = Math.floor((g.colH + (first ? mt * sc : 0)) / sc);
        let ey = img.height;
        if (sy + room < img.height) ey = findBreakRow(img, sy + Math.floor(room * 0.55), sy + room);
        placed.push({ pi, col, row: 0, img, sy, sh: ey - sy, sc, mt: first ? mt : 0, first, whole: true });
        first = false;
        sy = ey;
        row = 2;
        if (sy < img.height - 2) nextCol();
      }
    });
    const totalProblemPages = placed.length ? placed[placed.length - 1].pi + 1 : 1;
    const totalPages = totalProblemPages + (hasAns ? 1 : 0);
    const pages = [];
    for (let p = 0; p < totalProblemPages; p++) {
      const { cv, ctx } = newPage();
      const { top, cellH } = geo(p);
      if (p === 0) drawHeader(ctx, { kind: '캐치유 재시험', title: metaTitle, studentName: opts.studentName, dateText: opts.dateText, logo });
      ctx.strokeStyle = '#999'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(PAGE_W / 2, top - 10); ctx.lineTo(PAGE_W / 2, BOT); ctx.stroke();
      placed.filter(o => o.pi === p).forEach(o => {
        const x = o.col === 0 ? L : PAGE_W / 2 + GAP / 2;
        const y = top + o.row * (cellH + GAP) - o.mt * o.sc;   // 번호 윗선이 칸 맨 위에 오도록
        ctx.save();
        ctx.beginPath(); ctx.rect(x - 4, top - 6, colW + 8, BOT - top + 6); ctx.clip();   // 옆 열·아래 여백으로 넘치지 않게
        ctx.drawImage(o.img, 0, o.sy, o.img.width, o.sh, x, y, o.img.width * o.sc, o.sh * o.sc);
        ctx.restore();
        // 풀이 줄: 문제의 마지막 조각 아래, 그 문제가 쓰는 칸(한 칸이면 그 칸, 열 전체면 열 끝)의 빈 곳에 덧그림
        if (workLines && o.sy + o.sh >= o.img.height - 2) {
          drawWorkLines(ctx, x, colW, y + o.sh * o.sc, o.whole ? BOT : top + o.row * (cellH + GAP) + cellH);
        }
      });
      drawFooter(ctx, `재시험 ${opts.studentName || ''} · ${p + 1}/${totalPages}`);
      pages.push(cv);
    }

    // 빠른정답 쪽: 같은 번호의 정답 칸만 모아 붙임 (정답은 따로 한 장으로 나가므로 머릿말을 둠)
    if (hasAns) {
      const { cv, ctx } = newPage();
      drawHeader(ctx, { kind: '캐치유 재시험 · 빠른 정답', title: metaTitle, studentName: opts.studentName, dateText: opts.dateText, logo });
      // 빠른정답: 왼쪽 위부터 가로로 1번, 2번, 3번… 쭉 채우고 한 줄이 차면 다음 줄에서 이어서 씀
      // 인쇄했을 때 잘 보이도록, 정답 개수에 맞춰 칸 높이를 한 장 안에서 최대한 크게 잡고 답 글씨도 칸에 맞게 키움
      // 가로로 긴 답은 글씨를 줄이지 않고 옆 칸까지 이어서 넓게 쓰고, 한 줄을 다 써도 안 들어가면 띄어쓰기 자리에서 줄을 바꿈
      const N = acs.length, cols = N > 12 ? 4 : 3;
      const gapX = 26, cw = (R - L - (cols - 1) * gapX) / cols;
      const spanW = k => k * cw + (k - 1) * gapX;
      const pad = 14;   // 칸 테두리 안쪽 여백
      const availH = BOT - TOP - 20;
      const innerH = rh => rh - 14 - 2 * pad;
      // 대부분의 답이 같은 크기로 보이도록 공통 배율을 정함 (분수·그림처럼 큰 칸 하나 때문에 전체가 작아지지 않게). 원래 크기의 최대 3배까지.
      const commonScale = rh => {
        const fits = acs.map(a => Math.min((cw - 4) / a.img.width, innerH(rh) / a.img.height)).sort((p, q) => p - q);
        return Math.min(3.0 / ANS_ZOOM, fits[Math.floor(fits.length * 0.3)] || 1);
      };
      // 배율 s에서 각 답이 차지할 칸 수(가로)와 그림(긴 답은 줄을 바꾼 그림)을 정하고, 몇 줄이 되는지 셈
      const plan = s => {
        let r = 0, c = 0;
        const items = acs.map(a => {
          let img = a.img;
          let k = 1;
          while (k < cols && img.width * s > spanW(k) - 4) k++;
          // 한 줄 전체를 써도 안 들어가면: 조금만 줄이면 되는 답은 줄여서 한 줄로, 아주 긴 답만 줄을 바꿈
          if (img.width * s > spanW(k) - 4 && (spanW(k) - 4) / img.width < s * 0.7) img = wrapImage(a.img, (spanW(cols) - 4) / (s * 0.85));
          if (c + k > cols) { r++; c = 0; }
          const it = { a, img, k, r, c };
          c += k;
          if (c >= cols) { r++; c = 0; }
          return it;
        });
        return { items, rows: r + (c > 0 ? 1 : 0) };
      };
      let rowH = Math.min(320, availH / Math.ceil(N / cols));
      let s = commonScale(rowH);
      let lay = plan(s);
      for (let t = 0; t < 2; t++) {
        const rh = Math.min(320, availH / Math.max(1, lay.rows));
        if (Math.abs(rh - rowH) < 1) break;
        rowH = rh; s = commonScale(rowH); lay = plan(s);
      }
      lay.items.forEach(it => {
        const x = L + it.c * (cw + gapX), y = TOP + 10 + it.r * rowH, w = spanW(it.k);
        ctx.strokeStyle = '#ccc'; ctx.lineWidth = 2; ctx.strokeRect(x - 8, y - 8, w + 16, rowH - 14);
        const sc = Math.min(s, (w - 4) / it.img.width, innerH(rowH) / it.img.height);
        const h = it.img.height * sc;
        // 칸 안에서 세로 가운데에 놓음
        ctx.drawImage(it.img, x + 2, y - 8 + Math.max(pad, (rowH - 14 - h) / 2), it.img.width * sc, h);
      });
      drawFooter(ctx, `빠른 정답 ${opts.studentName || ''} · ${pages.length + 1}/${totalPages}`);
      pages.push(cv);
    }

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    pages.forEach((cv, i) => { if (i) pdf.addPage(); pdf.addImage(cv.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297); });
    return { blob: pdf.output('blob'), pageCount: pages.length, problemPages: totalProblemPages, answerPages: hasAns ? 1 : 0, found, missing, answersFound, previews: pages, items };
  }

  // PDF 글자 조각들을 한 줄 글로 이음. 조각 사이에 공백을 무조건 넣으면 "함 수 의 증 가"처럼 글자마다 띄어지므로,
  // 실제 공백 조각이 있거나 조각 사이가 눈에 띄게 벌어졌을 때만 띄움. 한글·영문·숫자·기본 기호 말고 PDF에 섞인 특수 문자는 공백으로 바꿈.
  function cleanPdfText(s) {
    return String(s || '').replace(/[^ -~·‐-―①-⑳ㄱ-ㆎ가-힣～]/g, ' ');
  }
  function joinPdfItems(its) {
    const a = its.slice().sort((p, q) => p.x - q.x);
    let out = '';
    a.forEach((it, i) => {
      const s = cleanPdfText(it.str);
      if (i > 0) {
        const p = a[i - 1], gap = it.x - (p.x + (p.w || 0));
        // 공백 조각은 앞 단계에서 버려지므로 실제 간격으로 판단: 글자끼리는 붙거나 겹치고(≤0), 띄어쓰기는 글자 크기의 약 15% 벌어짐
        if (gap > (it.size || 10) * 0.08 && !/\s$/.test(out) && !/^\s/.test(s)) out += ' ';
      }
      out += s;
    });
    return out.replace(/\s+/g, ' ').trim();
  }

  // 재시험지(또는 본시험지) PDF에서 "어떤 시험인지" 알 수 있는 정보를 읽음: 제목 · 범위(부제) · 문항 번호별 유형명.
  // 문제마다 번호표 위에 "| 유형명 | 정답률 64%" 줄이 있으므로, 그 유형명을 번호대로 모아 둠 (본시험지의 문항별 유형과 맞춰 볼 때 씀)
  async function describePaper(paperBuf) {
    const pdf = await openPdf(paperBuf);
    const types = {};
    const rates = {};   // 문항 번호 → 시험지에 인쇄된 정답률(%)
    let title = '', range = '';
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      if (tc.items.some(it => it.str.trim() === '해설')) continue;
      const half = vp.width / 2;
      const items = tc.items.filter(it => it.str && it.str.trim()).map(it => {
        const size = Math.hypot(it.transform[0], it.transform[1]);
        const base = vp.height - it.transform[5];
        return { str: it.str.trim(), x: it.transform[4], w: it.width || 0, size, base, top: base - size * 0.8 };
      });
      if (p === 1) {
        // 맨 위 두 줄: 제목(큰 글씨)과 범위(부제)
        const head = items.filter(it => it.top < 95).sort((a, b) => a.top - b.top || a.x - b.x);
        const lines = [];
        head.forEach(it => { const l = lines.find(l => Math.abs(l.top - it.top) < 4); if (l) l.items.push(it); else lines.push({ top: it.top, items: [it] }); });
        lines.sort((a, b) => a.top - b.top);
        const txt = l => l ? joinPdfItems(l.items) : '';
        title = txt(lines[0]); range = txt(lines[1]);
      }
      const nearColLeft = x => (x >= 14 && x <= 70) || (x >= half + 2 && x <= half + 50);
      items.filter(it => /^(0\d|[1-9]\d)$/.test(it.str) && it.size >= 15 && nearColLeft(it.x)).forEach(m => {
        const num = parseInt(m.str, 10);
        if (types[num]) return;
        const pipes = items.filter(it => it.str.startsWith('|') && Math.abs(it.x - m.x) < 14 && it.top < m.top - 4 && m.top - it.top < 70);
        if (!pipes.length) return;
        const first = pipes.sort((a, b) => a.top - b.top)[0];
        const line = items.filter(it => Math.abs(it.top - first.top) < 4 && it.x >= first.x - 1 && (m.x < half ? it.x < half : true)).sort((a, b) => a.x - b.x).map(it => it.str).join(' ');
        const rm = /정답률\s*(\d{1,3}(?:\.\d+)?)\s*%/.exec(line);
        if (rm && rates[num] === undefined) rates[num] = parseFloat(rm[1]);
        const mm = /^\|\s*(.*?)\s*(?:\||정답률|$)/.exec(line);
        const name = (mm ? mm[1] : '').replace(/\s+/g, ' ').trim();
        if (name) types[num] = name;
      });
    }
    return { title, range, types, rates };
  }

  // 시험지 PDF에서 한 문제를 그림으로 뽑음 (유형명 머리글 포함, 번호는 그대로) — 오답 순위에서 문항을 눌러 볼 때 씀. 못 찾으면 null
  async function renderProblem(paperBuf, num) {
    const pdf = await openPdf(paperBuf);
    const spots = await scanProblems(pdf);
    const sp = spots[num];
    if (!sp) return null;
    const crop = makeCropper(pdf);
    return crop({ ...sp, align: false, mark: undefined, label: undefined, top: sp.headTop != null ? Math.max(0, sp.headTop) : sp.top });
  }

  // 한 시험지에서 여러 문제를 한 번에 그림 (시험지는 한 번만 읽음). 못 찾은 번호는 null. 하나 그릴 때마다 onEach(번호, 캔버스)
  async function renderProblems(paperBuf, nums, onEach) {
    const pdf = await openPdf(paperBuf);
    const spots = await scanProblems(pdf);
    const crop = makeCropper(pdf);
    const out = {};
    for (const num of nums) {
      const sp = spots[num];
      out[num] = sp ? await crop({ ...sp, align: false, mark: undefined, label: undefined, top: sp.headTop != null ? Math.max(0, sp.headTop) : sp.top }) : null;
      if (onEach) await onEach(num, out[num]);
    }
    return out;
  }

  // 재시험지 PDF에 정답이 붙어 있는지 검사: 맨 뒤 빠른정답 표('quick') > 해설 쪽의 정답('explain') > 없음('none')
  async function checkAnswers(paperBuf) {
    const pdf = await openPdf(paperBuf);
    const f = await findAnswerPage(pdf);
    if (f) return { kind: 'quick', n: Object.keys(f.spots).length };
    const e = await scanExplanations(pdf);
    const n = Object.keys(e || {}).length;
    return n >= 5 ? { kind: 'explain', n } : { kind: 'none', n: 0 };
  }

  // 올려 둔 재시험지에서 찾을 수 있는 문제 번호 목록(검사용)
  async function listProblemNumbers(paperBuf) {
    const pdf = await openPdf(paperBuf);
    return Object.keys(await scanProblems(pdf)).map(Number).sort((a, b) => a - b);
  }

  window.RETEST = { build, listProblemNumbers, describePaper, renderProblem, renderProblems, checkAnswers, loadPdfJs };
})();
