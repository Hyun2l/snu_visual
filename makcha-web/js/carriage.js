// 호박마차 도트 그림. story.html(4막)과 index.html(?ride, 우주로 날아가는 장면)이 같이 쓴다.
const Carriage = (() => {
  const OUT = '#121733';
  // 도트 타원: 안티앨리어싱 없이 한 줄씩 칠한다
  function oval(g, cx, cy, rx, ry, c) { g.fillStyle = c; for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(1 - (y / (ry + .5)) ** 2)); g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1); } }
  const px = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
  function wheel(g, x, y, r, roll) {
    oval(g, x, y, r + 1, r + 1, OUT); oval(g, x, y, r, r, '#f6c27a'); oval(g, x, y, r - 2, r - 2, '#2a2140');
    for (let i = 0; i < 3; i++) { const a = roll + i * Math.PI / 3; for (let k = -(r - 2); k <= r - 2; k++) px(g, x + Math.cos(a) * k, y + Math.sin(a) * k, 1, 1, '#c98d45'); }
    oval(g, x, y, 1, 1, '#fff1c8');
  }
  // (x, y) = 바퀴 아래 가운데. 폭 약 62, 높이 약 60
  function draw(g, x, y, { t = 0, roll = 0, rider = null, row = 0, shadow = false } = {}) {
    x = Math.round(x); y = Math.round(y);
    const by = y - 33;
    if (shadow) { g.globalAlpha = .45; px(g, x - 28, y - 1, 56, 2, '#05070f'); g.globalAlpha = 1; }
    // 창에서 새는 불빛
    if (shadow) { g.globalAlpha = .10; oval(g, x, by, 38, 27, '#ffe3a6'); g.globalAlpha = 1; }
    px(g, x - 20, y - 15, 41, 6, OUT); px(g, x - 19, y - 12, 39, 2, '#c98d45');
    // 호박: 바깥 골부터 안쪽 골로
    oval(g, x, by, 28, 19, OUT);
    oval(g, x - 17, by, 10, 15, '#c9622f'); oval(g, x + 17, by, 10, 15, '#b9532b');
    oval(g, x - 10, by, 11, 17, '#e8833a'); oval(g, x + 10, by, 11, 17, '#d8712f');
    oval(g, x, by, 11, 18, '#f6a04d');
    px(g, x - 21, by - 7, 2, 5, '#e8833a'); px(g, x - 12, by - 12, 2, 6, '#f9b768'); px(g, x - 5, by - 15, 3, 3, '#ffd08a');
    // 꼭지와 덩굴
    px(g, x - 3, by - 25, 7, 8, OUT); px(g, x - 2, by - 24, 5, 6, '#3ab56a'); px(g, x - 2, by - 24, 2, 5, '#8be0a8');
    px(g, x + 4, by - 22, 6, 3, OUT); px(g, x + 4, by - 21, 5, 1, '#3ab56a'); px(g, x + 9, by - 25, 3, 5, OUT); px(g, x + 10, by - 24, 1, 3, '#3ab56a');
    px(g, x - 12, by - 20, 9, 4, OUT); px(g, x - 11, by - 19, 7, 2, '#2f8f57');
    // 창문
    oval(g, x, by - 4, 10, 9, OUT); oval(g, x, by - 4, 9, 8, '#f6c27a'); oval(g, x, by - 4, 7, 6, '#fff1c8');
    if (rider) g.drawImage(rider, 0, row * 32 + 3, 24, 12, x - 12, by - 9, 24, 12);
    else { px(g, x, by - 10, 1, 13, '#f6c27a'); px(g, x - 7, by - 4, 15, 1, '#f6c27a'); }
    // 행선판
    px(g, x - 21, by + 7, 43, 11, OUT); px(g, x - 20, by + 8, 41, 9, '#0a0d1c');
    label(g, x, by + 7);
    // 등불
    const lit = Math.floor(t * 5) % 6 ? '#fff1c8' : '#f6c27a';
    px(g, x + 27, by + 3, 5, 7, OUT); px(g, x + 28, by + 4, 3, 5, lit);
    wheel(g, x - 18, y - 8, 7, roll); wheel(g, x + 18, y - 8, 7, roll);
  }
  let sign = null;
  function label(g, x, y) {
    if (!sign) {
      if (!document.fonts.check('9px Galmuri9', '막')) return;
      const c = document.createElement('canvas'), k = c.getContext('2d', { willReadFrequently: true }); c.width = 44; c.height = 12;
      k.font = '9px Galmuri9'; k.textAlign = 'center'; k.textBaseline = 'top'; k.fillText('막지노선', 22, 1);
      const d = k.getImageData(0, 0, 44, 12); for (let i = 0; i < d.data.length; i += 4) { const on = d.data[i + 3] > 119; d.data[i] = 255; d.data[i + 1] = 179; d.data[i + 2] = 71; d.data[i + 3] = on ? 255 : 0; }
      k.putImageData(d, 0, 0); sign = c;
    }
    g.drawImage(sign, x - 22, y);
  }
  // 지나온 길에 남는 반짝이
  function trail(g, at, t) {
    for (let i = 1; i < 34; i++) { const p = at(t - i * .045); if (!p) continue; const a = 1 - i / 34, j = Math.sin(i * 12.9 + Math.floor(t * 9)) ; g.globalAlpha = a; px(g, p.x - 22 + j * 14, p.y - 12 + Math.cos(i * 7.3) * 14, i % 4 ? 1 : 2, i % 4 ? 1 : 2, i % 3 ? '#f6c27a' : '#fff6d8'); g.globalAlpha = 1; }
  }
  return { draw, trail };
})();
