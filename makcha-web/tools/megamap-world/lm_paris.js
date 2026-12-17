// 파리 랜드마크
const { S, C, mix, hash } = require('./sprite');
const GOLD = '#f2c14e', ST = { l: '#efe2bc', m: '#d2c49c', d: '#a4977a' }, ZINC = '#5a6478';

module.exports = [
  { ko: '에펠탑', re: /^(Tour Eiffel|Eiffel Tower)$/, lat: 48.8584, lon: 2.2945, draw() {
    const s = new S(80, 166), cx = 40, top = 22, bot = 165;
    const hw = (y) => 1.5 + 37 * Math.pow((y - top) / (bot - top), 2.4);
    s.body(cx, top, bot, hw, '', '', (x, y, u) => {
      if (y > 128 && Math.abs(u) < 0.78 * Math.sqrt(Math.max(0, (y - 128) / 37))) return null; // 큰 아치
      const lat = ((y + Math.round(x - cx)) % 6 === 0) || ((y - Math.round(x - cx)) % 6 === 0);
      if (Math.abs(u) > 0.8 || lat) return hash(x, y, 4) < 0.06 ? '#ffffff' : u < 0 ? '#f0b85a' : '#c88b3a';
      return null;
    });
    for (const [y, w] of [[126, 26], [94, 15], [52, 5]]) s.rect(cx - w, y, w * 2 + 1, 4, '#c88b3a').rect(cx - w, y, w * 2 + 1, 1, '#ffd88a');
    s.rect(cx - 2, 14, 5, 8, '#f0b85a').rect(cx, 2, 1, 12, '#e8ecf4').p(cx, 1, '#ff6b6b');
    return s;
  } },
  { ko: '개선문', re: /^Arc de Triomphe( de l'Étoile)?$/, lat: 48.8738, lon: 2.2950, draw() {
    const s = new S(52, 50);
    s.rectF(0, 8, 52, 42, (X, Y, i) => (i < 20 ? ST.l : i < 38 ? ST.m : ST.d));
    s.rect(0, 4, 52, 5, ST.m).rect(0, 8, 52, 1, ST.d);
    for (let x = 2; x < 50; x += 3) s.p(x, 6, ST.d);
    s.rect(17, 22, 18, 28, '#1c2236'); for (let i = 0; i < 9; i++) { const h = Math.round(4 * Math.sqrt(1 - ((i - 4) / 4.5) ** 2)); s.rect(17 + i * 2, 22 - h, 2, h, '#1c2236'); }
    for (const x of [3, 37]) s.rect(x, 26, 12, 10, ST.d).rect(x + 1, 27, 10, 8, '#bfae86');
    s.rect(24, 40, 4, 10, '#ff8c42').rect(25, 38, 2, 2, '#ffd93d');
    return s;
  } },
  { ko: '노트르담 대성당', re: /^Cathédrale Notre-Dame de Paris$/, lat: 48.8530, lon: 2.3499, draw() {
    const s = new S(74, 74);
    s.rectF(30, 44, 44, 28, (X, Y, i) => (i % 5 === 0 ? ST.l : ST.m)).win(31, 46, 42, 24, { sx: 5, sy: 8, wh: 4, lit: 0.7, seed: 2, off: '#6e6248' });
    s.poly([30, 45, 74, 45, 70, 36, 34, 36], ZINC);
    s.rect(54, 10, 2, 28, '#7c8294').poly([51, 30, 59, 30, 55, 12], '#5a6478').p(55, 8, GOLD);
    s.rectF(0, 18, 34, 54, (X, Y, i) => (i < 12 ? ST.l : i < 24 ? ST.m : ST.d));
    for (const x of [2, 22]) { s.rect(x, 8, 10, 12, ST.l).rect(x + 9, 8, 1, 12, ST.d); for (let k = 0; k < 10; k += 2) s.p(x + k, 7, ST.l); s.win(x + 1, 10, 8, 9, { sx: 3, sy: 9, wh: 7, lit: 0.9, on: ['#ffc46b'], off: '#6e6248' }); }
    s.circle(17, 32, 6, '#4a5a9a').circle(17, 32, 4, '#8a6ac8').circle(17, 32, 1, '#ffd93d');
    for (const x of [4, 13, 22]) { s.rect(x, 54, 8, 18, '#1c2236'); s.rect(x + 1, 52, 6, 2, '#1c2236'); s.rect(x + 1, 56, 6, 14, '#ffc46b'); }
    s.rect(0, 44, 34, 2, ST.d);
    return s;
  } },
  { ko: '사크레쾨르 대성당', re: /^Basilique du Sacré-Cœur( de Montmartre)?$/, lat: 48.8867, lon: 2.3431, draw() {
    const s = new S(66, 64), W = '#f6f4ee', WD = '#cfcabd';
    s.rectF(4, 40, 58, 22, (X, Y, i) => (i < 30 ? W : WD)).win(5, 42, 56, 18, { sx: 5, sy: 6, wh: 3, lit: 0.6, seed: 5, on: ['#ffe3a6'], off: '#a8a294' });
    s.rectF(22, 26, 22, 14, (X, Y, i) => (i % 4 === 0 ? WD : W));
    s.dome(33, 26, 11, 16, W, WD, 3).rect(31, 4, 5, 6, W).rect(33, 0, 1, 4, W);
    for (const x of [12, 54]) s.rect(x - 4, 30, 9, 10, W).dome(x, 30, 5, 8, W, WD).rect(x, 19, 1, 3, W);
    s.rect(54, 2, 0, 0, W);
    s.rect(26, 50, 14, 12, '#1c2236').rect(27, 51, 12, 10, '#ffd88a');
    return s;
  } },
  { ko: '루브르 피라미드', re: /^(Pyramide du Louvre|Louvre Pyramid)$/, lat: 48.8611, lon: 2.3358, draw() {
    const s = new S(96, 38);
    s.rectF(0, 8, 96, 22, (X, Y, i) => (i % 6 === 0 ? ST.l : ST.m)).win(0, 10, 96, 18, { sx: 3, sy: 5, wh: 3, lit: 0.85, seed: 3, on: ['#ffd88a', '#ffc46b'], off: '#7a6e54' });
    s.rect(0, 4, 96, 4, ZINC); for (let x = 2; x < 96; x += 8) s.rect(x, 1, 3, 3, ZINC);
    s.rect(0, 30, 96, 8, '#3a3d4f');
    s.poly([30, 37, 66, 37, 48, 14], (x, y) => ((x + y) % 4 === 0 || (x - y) % 4 === 0 ? '#c8a060' : x < 48 ? '#ffe9b0' : '#f0c878'));
    for (const x of [16, 80]) s.poly([x - 5, 37, x + 5, 37, x, 32], '#f0c878');
    return s;
  } },
  { ko: '몽파르나스 타워', re: /^Tour Montparnasse$/, lat: 48.8421, lon: 2.3219, draw() {
    const s = new S(32, 104);
    s.rectF(2, 6, 28, 96, (X, Y, i) => (i < 4 ? '#5a6478' : i < 18 ? '#3c4660' : '#2c3448')).win(3, 8, 26, 92, { sx: 2, sy: 3, lit: 0.45, seed: 6 });
    s.rect(4, 2, 24, 4, '#454e62').rect(12, 0, 8, 2, '#cfe6ff');
    return s;
  } },
  { ko: '그랑드 아르슈 (라데팡스)', re: /^(Grande Arche|La Grande Arche de la Défense)/, lat: 48.8925, lon: 2.2361, draw() {
    const s = new S(58, 58), W = '#f4f4f0', WD = '#c8ccd4';
    s.rectF(0, 2, 58, 52, (X, Y, i, j) => (i < 10 || i > 47 || j < 10 ? ((i + j) % 4 === 0 ? WD : W) : null));
    s.rect(10, 12, 38, 42, null);
    s.poly([0, 2, 6, 0, 58, 0, 58, 2], WD);
    s.win(1, 12, 8, 40, { sx: 2, sy: 3, lit: 0.6, seed: 1 }).win(49, 12, 8, 40, { sx: 2, sy: 3, lit: 0.6, seed: 2 }).win(10, 3, 38, 8, { sx: 2, sy: 3, lit: 0.6, seed: 3 });
    s.rect(18, 34, 22, 6, '#e8ecf4').rect(18, 34, 22, 1, '#ffffff');
    s.rect(0, 54, 58, 4, '#8a8f9c');
    return s;
  } },
  { ko: '팡테옹', re: /^Panthéon$/, lat: 48.8462, lon: 2.3464, draw() {
    const s = new S(54, 64);
    s.rectF(4, 40, 46, 22, (X, Y, i) => (i % 6 === 0 ? ST.l : ST.m));
    for (let x = 12; x < 42; x += 5) s.rect(x, 42, 3, 20, '#fff2cc').rect(x + 3, 42, 2, 20, '#5a4c30');
    s.poly([8, 41, 46, 41, 27, 32], ST.l);
    s.rectF(15, 20, 24, 12, (X, Y, i) => (i % 3 === 0 ? ST.d : ST.l));
    s.dome(27, 20, 12, 12, '#dfe2ea', '#a8aebc', 3).rect(25, 2, 5, 7, ST.l).rect(27, 0, 1, 2, GOLD);
    return s;
  } },
  { ko: '오페라 가르니에', re: /^(Palais Garnier|Opéra Garnier)$/, lat: 48.8720, lon: 2.3316, draw() {
    const s = new S(68, 46);
    s.rectF(0, 18, 68, 26, (X, Y, i) => (i % 7 === 0 ? ST.l : ST.m)).win(1, 20, 66, 22, { sx: 4, sy: 6, wh: 4, lit: 0.9, seed: 4, on: ['#ffd88a'], off: '#7a6e54' });
    for (let x = 6; x < 62; x += 7) s.rect(x, 18, 2, 14, '#fff2cc');
    s.rect(0, 16, 68, 2, GOLD);
    s.dome(34, 16, 14, 9, '#6fb39b', '#4a8a74');
    s.poly([44, 16, 60, 16, 52, 4], '#6fb39b');
    for (const x of [2, 64]) s.rect(x, 8, 2, 8, GOLD).rect(x - 1, 7, 4, 2, GOLD);
    s.rect(33, 4, 3, 3, GOLD);
    return s;
  } },
  { ko: '앵발리드', re: /^(Hôtel des Invalides|Dôme des Invalides)/, lat: 48.8550, lon: 2.3125, draw() {
    const s = new S(60, 70);
    s.rectF(0, 50, 60, 18, (X, Y, i) => (i % 6 === 0 ? ST.l : ST.m)).win(1, 52, 58, 14, { sx: 4, sy: 6, wh: 3, lit: 0.7, seed: 7, off: '#7a6e54' });
    s.rectF(16, 32, 28, 18, (X, Y, i) => (i % 4 === 0 ? ST.d : ST.l));
    s.dome(30, 32, 14, 18, '#ffd34d', '#d8a02c', 3);
    s.rect(28, 8, 5, 8, '#ffd34d').rect(30, 0, 1, 8, '#ffe58a');
    return s;
  } },
  { ko: '퐁피두 센터', re: /^Centre (Georges[- ])?Pompidou$/, lat: 48.8607, lon: 2.3522, draw() {
    const s = new S(64, 34);
    s.rect(0, 4, 64, 28, '#9aa4b8').win(1, 5, 62, 26, { sx: 3, sy: 4, lit: 0.7, seed: 8 });
    for (let x = 2; x < 64; x += 6) s.rect(x, 2, 2, 30, ['#2a6ad8', '#3aa65a', '#e84a3a', '#f0c030'][(x / 6 | 0) % 4]);
    for (let i = 0; i < 26; i++) s.rect(4 + i * 2, 30 - i, 3, 2, '#e8ecf4');
    s.rect(0, 0, 64, 3, '#e8ecf4');
    return s;
  } },
];
