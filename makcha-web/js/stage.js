// 내 막차 화면의 승강장 그림 (예전 lasttrain.mp4 자리).
// 비스듬히 내려다본 승강장 바닥에 이번 열차 시각을 칠하고, 실시간 열차가 내 역에 들어오고 서고 떠난다.
// 바닥·선로·글자는 벡터(글꼴 프리텐다드), 열차만 작은 캔버스에 그린 뒤 색을 팔레트에 맞춰 픽셀 그림으로 만든다.
// app.js 가 html() 로 틀을 만들고 train() 으로 지금 열차 상태를 알려 주면, 여기 rAF 가 캔버스만 다시 그린다.
(function () {
  const INK = '#111214', FG = '#F3F1E7';
  // 평면 좌표 (x: 선로를 가로지름, y: 선로 방향, z: 높이) → 화면 (viewBox 664×240)
  const P = (x, y, z = 0) => [540 + 0.866 * (x - y), 30 + 0.5 * (x + y) - z];
  const pts = (a) => a.map(([x, y, z]) => P(x, y, z).map((v) => v.toFixed(1)).join(',')).join(' ');
  const box = (x0, x1, y0, y1, fill) => '<polygon points="' + pts([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) + '" fill="' + fill + '"/>';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // 바닥 + 선로 + 바닥 글씨 (big: 크게 칠한 시각, small: 그 위 작은 줄)
  function html({ big, small, c, last, label }) {
    let bg = '<rect width="664" height="240" fill="' + INK + '"/>' + box(-520, -12, -700, 900, '#1C1D20');
    for (let y = -700; y < 900; y += 70) bg += box(-520, -12, y, y + 1.5, '#26272B');
    bg += box(-40, -20, -700, 900, '#2E2F33') + box(-12, -4, -700, 900, c);   // 점자 블록 줄, 안전선(노선색)
    const [fx, fy] = P(-96, 405), [gx, gy] = P(-176, 405);
    bg += '<g transform="matrix(.866,-.5,.866,.5,' + fx + ',' + fy + ')"><text font-family="Zalando Sans Expanded, Pretendard" font-weight="700" font-size="84" letter-spacing="-2" fill="#C2C1BB">' + esc(big) + '</text></g>';
    if (small) bg += '<g transform="matrix(.866,-.5,.866,.5,' + gx + ',' + gy + ')"><text font-family="Pretendard" font-weight="700" font-size="32" fill="' + (last ? c : '#9A9993') + '">' + esc(small) + '</text></g>';
    for (const x0 of [0, 130]) {
      bg += box(x0, x0 + 100, -700, 900, '#0B0C0E');
      for (let y = -700; y < 900; y += 28) bg += box(x0 + 8, x0 + 92, y, y + 10, '#26272B');
      bg += box(x0 + 22, x0 + 27, -700, 900, '#77766F') + box(x0 + 73, x0 + 78, -700, 900, '#77766F');
    }
    const svg = (k, inner) => '<svg data-k="' + k + '" viewBox="0 0 664 240" aria-hidden="true" style="position: absolute; inset: 0; width: 100%; height: 100%">' + inner + '</svg>';
    return '<div data-k="ltstage" role="img" aria-label="' + esc(label) + '" style="position: relative; width: 100%; aspect-ratio: 166 / 60; margin-top: 16px; border-radius: 8px; border: 1px solid #323338; overflow: hidden; background: ' + INK + '">' +
      svg('ltbg', bg) + '<canvas data-k="ltcv" data-stage="1" width="266" height="96" aria-hidden="true" style="position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated"></canvas>' + '</div>';
  }

  // ---- 열차 상태: '내 역에서' 상태 (0 진입, 1 도착, 2 출발). 지금은 app.js 가 시간표로 정해 준다. 바뀐 순간부터 실제 시간으로 움직인다 ----
  const APP = 9000, DEP = 7000;   // 진입·출발 장면 길이 (ms). 60초마다 오는 값 사이를 이어 주는 연출이라 실제보다 짧다
  let cur = { key: '', status: null, since: 0, last: false, c: '#00A84D' };
  function train(t) {   // t = { no, status, last, c } 또는 null (내 역에 열차 없음)
    const key = t ? t.no + ':' + t.status : '';
    if (key === cur.key) return;
    if (!t && cur.status === '1') { cur = { key: '', status: '2', since: performance.now(), last: cur.last, c: cur.c }; return; }   // 서 있던 열차가 사라지면 떠난 것
    cur = t ? { key, status: String(t.status), since: performance.now(), last: !!t.last, c: t.c } : { key: '', status: cur.status === '2' ? '2' : null, since: cur.since, last: cur.last, c: cur.c };
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const eOut = (p) => 1 - Math.pow(1 - p, 3), eIn = (p) => p * p * p;
  function prog() {   // 열차 앞머리: -1(멀리) → 0(정차) → +1(떠남). 화면에 없으면 null
    const e = performance.now() - cur.since;
    if (cur.status === '0') return reduce ? null : -(1 - eOut(Math.min(1, e / APP)));
    if (cur.status === '1') return 0;
    if (cur.status === '2') return reduce || e > DEP ? null : eIn(e / DEP);
    return null;
  }

  // ---- 픽셀 열차 그리기 ----
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  let pal = null, palC = '';
  function draw(cv) {
    const cx = cv.getContext('2d', { willReadFrequently: true }), K = cv.width / 664;
    cx.clearRect(0, 0, cv.width, cv.height);
    const p = prog(); if (p == null) return;
    if (palC !== cur.c) { palC = cur.c; pal = ['#D9D7CD', '#ECEAE0', FG, '#2A2B2F', cur.c, INK].map(hex); }
    const poly = (a, fill, line) => {
      cx.beginPath(); a.forEach(([x, y, z], i) => { const [u, v] = P(x, y, z); cx[i ? 'lineTo' : 'moveTo'](u * K, v * K); }); cx.closePath();
      cx.fillStyle = fill; cx.fill(); if (line) { cx.strokeStyle = INK; cx.lineWidth = 1; cx.stroke(); }
    };
    const car = (y0, y1, lead) => {
      const x0 = 12, x1 = 88, h = 50;
      poly([[x1, y0, 0], [x1, y1, 0], [x1, y1, h], [x1, y0, h]], '#D9D7CD', true);                               // 옆면
      for (let y = y0 + 26; y < y1 - 30; y += 54) poly([[x1, y, 24], [x1, y + 34, 24], [x1, y + 34, 40], [x1, y, 40]], '#2A2B2F');
      poly([[x1, y0, 12], [x1, y1, 12], [x1, y1, 17], [x1, y0, 17]], cur.c);                                      // 노선색 띠
      poly([[x0, y1, 0], [x1, y1, 0], [x1, y1, h], [x0, y1, h]], FG, true);                                       // 앞면
      poly([[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]], '#ECEAE0', true);                                // 지붕
      if (!lead) return;
      poly([[x0 + 8, y1, 24], [x0 + 34, y1, 24], [x0 + 34, y1, 42], [x0 + 8, y1, 42]], '#2A2B2F');
      poly([[x1 - 34, y1, 24], [x1 - 8, y1, 24], [x1 - 8, y1, 42], [x1 - 34, y1, 42]], '#2A2B2F');
      if (cur.last) poly([[x0 + 30, y1, 6], [x1 - 30, y1, 6], [x1 - 30, y1, 18], [x0 + 30, y1, 18]], cur.c);       // 막차 앞면 띠
    };
    const STOP = 400, LEN = 250, f = STOP + (p < 0 ? p * 1100 : p * 900);
    car(f - 2 * LEN - 8, f - LEN - 8, false); car(f - LEN, f, true);
    // 경계의 섞인 색을 팔레트 색 하나로 맞춰 도트 그림으로
    const d = cx.getImageData(0, 0, cv.width, cv.height), q = d.data;
    for (let i = 0; i < q.length; i += 4) {
      if (q[i + 3] < 110) { q[i + 3] = 0; continue; }
      const a = q[i + 3] / 255; let best = 0, bd = 1e9;
      for (let j = 0; j < pal.length; j++) { const c = pal[j], e = (q[i] / a - c[0]) ** 2 + (q[i + 1] / a - c[1]) ** 2 + (q[i + 2] / a - c[2]) ** 2; if (e < bd) { bd = e; best = j; } }
      q[i] = pal[best][0]; q[i + 1] = pal[best][1]; q[i + 2] = pal[best][2]; q[i + 3] = 255;
    }
    cx.putImageData(d, 0, 0);
  }
  let shown = false;
  (function loop() {
    const cv = document.querySelector('canvas[data-stage]');
    if (cv && (prog() != null || shown)) { draw(cv); shown = prog() != null; }   // 열차가 없으면 한 번 지우고 쉰다
    requestAnimationFrame(loop);
  })();

  window.MAKCHA_STAGE = { html, train };
})();
