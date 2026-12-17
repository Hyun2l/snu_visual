// 뉴욕 랜드마크
const { S, C, mix, hash } = require('./sprite');
const GOLD = '#f2c14e', DECO = { l: '#e8dcc0', m: '#c4b898', d: '#948a70' };

module.exports = [
  { ko: '엠파이어 스테이트 빌딩', re: /^Empire State Building$/, lat: 40.7484, lon: -73.9857, draw() {
    const s = new S(44, 158), cx = 22;
    const tier = (y0, y1, hw) => s.rectF(cx - hw, y0, hw * 2 + 1, y1 - y0, (X, Y, i) => (i < hw * 0.8 ? DECO.l : i < hw * 1.4 ? DECO.m : DECO.d)).win(cx - hw + 1, y0 + 1, hw * 2 - 1, y1 - y0 - 2, { sx: 2, sy: 3, lit: 0.65, seed: y0, on: ['#ffe3a6', '#ffd88a', '#cfe6ff'], off: '#4a4438' });
    tier(138, 158, 21); tier(118, 138, 17); tier(60, 118, 13); tier(42, 60, 10); tier(32, 42, 7);
    s.rect(cx - 4, 22, 9, 10, '#cfe6ff').rect(cx - 3, 24, 7, 6, '#7ec8ff');
    s.rect(cx - 2, 14, 5, 8, '#e8f4ff').rect(cx - 1, 0, 3, 14, '#dfe6f2').p(cx, 0, '#ff6b6b');
    for (let y = 33; y < 41; y += 2) s.rect(cx - 6, y, 13, 1, '#7ec8ff');
    return s;
  } },
  { ko: '크라이슬러 빌딩', re: /^Chrysler Building$/, lat: 40.7516, lon: -73.9755, draw() {
    const s = new S(30, 138), cx = 15, ST = '#d4d8e0';
    s.rectF(3, 60, 25, 78, (X, Y, i) => (i < 9 ? '#cfd3dc' : i < 17 ? '#a8aebc' : '#7c8294')).win(4, 61, 23, 76, { sx: 2, sy: 3, lit: 0.6, seed: 3 });
    for (let k = 0; k < 6; k++) { // 겹겹 아치 왕관
      const y = 58 - k * 6, hw = 11 - k * 1.7;
      for (let x = -hw; x <= hw; x++) { const yy = y - Math.round(Math.sqrt(Math.max(0, hw * hw - x * x)) * 0.5); s.rect(Math.round(cx + x), yy, 1, y - yy + 2, ST); }
      for (let x = -hw + 2; x <= hw - 2; x += 3) s.p(Math.round(cx + x), y - 1, '#fff2c0');
    }
    s.rect(cx, 4, 1, 22, '#e8ecf4').rect(cx - 1, 18, 3, 6, '#e8ecf4');
    return s;
  } },
  { ko: '원 월드 트레이드 센터', re: /^One World Trade Center$/, lat: 40.7130, lon: -74.0132, draw() {
    const s = new S(38, 178), cx = 19;
    s.rect(cx - 16, 160, 33, 18, '#8a94a8');
    s.body(cx, 40, 160, (y) => 6 + (y - 40) / 120 * 10, '', '', (x, y, u) => {
      const tri = Math.abs(u) < (160 - y) / 120;
      if (y % 3 === 0 && hash(x, y, 2) < 0.35) return '#ffe3a6';
      return tri ? (u < 0 ? '#c8dcf0' : '#8aa8c8') : (u < 0 ? '#9ab8d8' : '#5a7898');
    });
    s.rect(cx - 3, 36, 7, 4, '#dfe6f2').rect(cx, 2, 1, 34, '#f0f4fa').p(cx, 1, '#ffffff');
    return s;
  } },
  { ko: '자유의 여신상', re: /^Statue of Liberty$/, lat: 40.6892, lon: -74.0445, draw() {
    const s = new S(56, 96), cx = 28, CU = '#6fb39b', CUD = '#4a8a74', CUL = '#9ad4bc', STN = '#cfc6b0';
    s.poly([0, 95, 56, 95, 50, 84, 6, 84], '#a89e86').rect(12, 80, 32, 5, '#bdb49a');
    s.rectF(18, 52, 20, 28, (X, Y, i) => (i < 8 ? '#e8e0cc' : i < 14 ? STN : '#a89e86'));
    s.rect(16, 50, 24, 3, '#e8e0cc').win(20, 56, 16, 20, { sx: 5, sy: 7, wh: 3, lit: 0.8, on: ['#ffe3a6'], off: '#8a826e' });
    // 몸 (옷자락)
    s.poly([22, 50, 34, 50, 32, 24, 24, 24], (x, y) => (x < 27 ? CUL : x < 31 ? CU : CUD));
    s.rect(25, 16, 6, 8, CU).rect(25, 16, 2, 8, CUL); // 머리
    for (const [x, y] of [[22, 15], [24, 13], [28, 12], [32, 13], [34, 15]]) s.line(28, 17, x, y, CUL);
    s.line(30, 26, 38, 10, CU, 2).rect(37, 6, 3, 4, CU); // 든 팔
    s.rect(36, 1, 5, 5, '#ffcc4d').rect(37, 0, 3, 2, '#fff2a6');
    s.rect(20, 30, 4, 6, CUD); // 책
    return s;
  } },
  { ko: '브루클린 브리지', re: /^Brooklyn Bridge$/, lat: 40.7061, lon: -73.9969, draw() {
    const s = new S(148, 54), STN = '#c4b48c', STL = '#e0d0a4', CB = '#d8dce6';
    s.rect(0, 42, 148, 4, '#8a7e66').rect(0, 46, 148, 2, '#5e5644');
    for (let x = 0; x < 148; x += 5) s.p(x, 43, '#ffe3a6');
    const tops = [[42, 6], [106, 6]];
    for (let x = 0; x < 148; x++) {
      let y; if (x < 44) { const t = (44 - x) / 44; y = 8 + 32 * Math.pow(t, 0.9); } else if (x > 106) { const t = (x - 106) / 41; y = 8 + 32 * Math.pow(t, 0.9); } else { const t = (x - 75) / 31; y = 8 + 22 * (1 - t * t); }
      s.p(x, Math.round(y), CB); if (x % 4 === 0) s.rect(x, Math.round(y) + 1, 1, 42 - Math.round(y) - 1, '#8a94a8');
    }
    for (const [tx] of tops) {
      s.rectF(tx - 7, 4, 15, 42, (X, Y, i) => (i < 7 ? STL : STN));
      for (const ax of [tx - 5, tx + 2]) { s.rect(ax, 16, 4, 16, '#1c2236'); s.p(ax + 1, 15, '#1c2236').p(ax + 2, 15, '#1c2236'); }
      s.rect(tx - 8, 2, 17, 3, STN);
      for (const d of [-30, 30]) s.line(tx, 6, tx + d, 42, '#aab4c8');
    }
    return s;
  } },
  { ko: '타임스스퀘어', re: /^(One Times Square|Times Square)$/, lat: 40.7580, lon: -73.9855, draw() {
    const s = new S(56, 70), BB = ['#ff3b5c', '#2bd1ff', '#ffd93d', '#ff5fa2', '#6bcb77', '#9b5de5', '#ff8c42'];
    s.rectF(0, 20, 16, 50, (X, Y, i) => (i < 8 ? '#5a6478' : '#454e62')).win(1, 22, 14, 46, { sx: 2, sy: 3, lit: 0.5, seed: 1 });
    s.rectF(40, 14, 16, 56, (X, Y, i) => (i < 8 ? '#6a7488' : '#505a70')).win(41, 16, 14, 52, { sx: 2, sy: 3, lit: 0.5, seed: 2 });
    s.rectF(18, 8, 20, 62, (X, Y, i) => (i < 10 ? '#7a8498' : '#5a6478'));
    let k = 0;
    for (const [x, y, w, h] of [[19, 12, 18, 8], [19, 22, 18, 12], [19, 36, 9, 10], [28, 36, 9, 10], [19, 48, 18, 8], [1, 26, 14, 9], [41, 20, 14, 10], [41, 34, 14, 8], [1, 40, 14, 6], [41, 46, 14, 9], [19, 58, 18, 6]])
      { const c = BB[k++ % BB.length]; s.rect(x, y, w, h, c).rect(x + 1, y + 1, w - 2, 1, mix(C(c), 1.4)); }
    s.circle(28, 4, 3, '#f4f6fa').rect(28, 0, 1, 2, '#f4f6fa');
    return s;
  } },
  { ko: '플랫아이언 빌딩', re: /^Flatiron Building$/, lat: 40.7411, lon: -73.9897, draw() {
    const s = new S(28, 62);
    s.poly([1, 61, 27, 61, 20, 6, 8, 6], (x, y) => (x < 14 ? '#e8dcc0' : '#b8ac90'));
    s.win(4, 10, 21, 50, { sx: 2, sy: 3, lit: 0.6, seed: 9, off: '#6e6450' });
    s.rect(7, 4, 14, 3, '#d8ccb0');
    return s;
  } },
  { ko: '그랜드 센트럴 터미널', re: /^Grand Central Terminal$/, lat: 40.7527, lon: -73.9772, draw() {
    const s = new S(60, 40), STN = '#d8ceb0', STD = '#a89e80';
    s.rectF(0, 12, 60, 26, (X, Y, i) => (i % 15 < 2 ? STD : STN));
    for (const x of [8, 24, 40]) { s.rect(x, 16, 12, 18, '#ffd88a'); s.rect(x + 1, 15, 10, 1, '#ffd88a'); for (let i = 0; i < 12; i += 3) s.rect(x + i, 16, 1, 18, '#c8a060'); for (let j = 20; j < 34; j += 4) s.rect(x, j, 12, 1, '#c8a060'); }
    s.rect(0, 10, 60, 2, STD);
    s.poly([18, 10, 42, 10, 30, 2], STN).circle(30, 7, 2, '#fff4cc');
    s.rect(26, 0, 8, 3, '#6fb39b');
    s.rect(0, 38, 60, 2, '#6a6a72');
    return s;
  } },
  { ko: '양키 스타디움', re: /^Yankee Stadium$/, lat: 40.8296, lon: -73.9262, draw() {
    const s = new S(80, 40);
    s.poly([2, 38, 78, 38, 72, 14, 8, 14], (x, y) => (y < 18 ? '#e8ecf4' : (x + y) % 6 < 1 ? '#5a6478' : '#8a94a8'));
    s.win(8, 20, 64, 16, { sx: 3, sy: 4, lit: 0.6, seed: 4 });
    s.poly([14, 14, 66, 14, 60, 8, 20, 8], '#2a8a46');
    for (const x of [6, 74]) s.rect(x, 0, 2, 14, '#9aa4b8').rect(x - 3, 0, 8, 4, '#fffbe0');
    return s;
  } },
  { ko: '베슬 (허드슨 야드)', re: /^Vessel$/, lat: 40.7538, lon: -74.0022, draw() {
    const s = new S(40, 38), CU = '#d08a4c', CUD = '#8a5428';
    for (let y = 0; y < 36; y++) { const hw = 8 + y * 0; const w = 19 - (35 - y) * 0.3; for (let x = -Math.round(w); x <= Math.round(w); x++) { const lat = ((x + y) & 3) === 0 || ((x - y) & 3) === 0; s.p(20 + x, 36 - y, lat ? (x < 0 ? CU : CUD) : (y % 4 === 0 ? '#ffe3a6' : null)); } }
    s.rect(4, 36, 32, 2, '#6a6a72');
    return s;
  } },
  { ko: '원더 휠 (코니아일랜드)', re: /^Deno's Wonder Wheel|Wonder Wheel$/, lat: 40.5740, lon: -73.9787, draw() {
    const s = new S(52, 54), cx = 26, cy = 24, LT = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#ff5fa2'];
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; s.line(cx, cy, cx + Math.cos(a) * 21, cy + Math.sin(a) * 21, '#c8ccd8'); }
    s.ring(cx, cy, 21, '#e8ecf4').ring(cx, cy, 14, '#ff5fa2');
    for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12; s.p(cx + Math.cos(a) * 21, cy + Math.sin(a) * 21, LT[k % 5]); }
    for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; s.rect(Math.round(cx + Math.cos(a) * 23) - 1, Math.round(cy + Math.sin(a) * 23), 3, 3, LT[k % 5]); }
    s.line(cx, cy, 14, 52, '#c8ccd8', 2).line(cx, cy, 38, 52, '#c8ccd8', 2);
    s.rect(8, 51, 36, 3, '#6a7488');
    return s;
  } },
];
