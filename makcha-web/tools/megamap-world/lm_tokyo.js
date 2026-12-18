// 도쿄 랜드마크
const { S, C, mix, hash } = require('./sprite');
const GOLD = '#f2c14e';

module.exports = [
  { ko: '도쿄타워', re: /^(東京タワー|Tokyo Tower)$/, lat: 35.6586, lon: 139.7454, draw() {
    const s = new S(52, 126), cx = 26, top = 18, bot = 125;
    const hw = (y) => 1.5 + 23 * Math.pow((y - top) / (bot - top), 1.6);
    s.body(cx, top, bot, hw, '', '', (x, y, u) => {
      const band = Math.floor((bot - y) / 13) % 2, red = band ? '#f0f0f0' : '#ef5a2b', redD = band ? '#c8c8cc' : '#b8401c';
      const edge = Math.abs(u) > 0.82, lat = ((y + Math.round(x - cx)) % 7 === 0) || ((y - Math.round(x - cx)) % 7 === 0) || y % 9 === 0;
      if (y > 106 && Math.abs(u) < 0.62 * ((y - 106) / 19) + 0.0) return null; // 다리 사이 아치
      if (edge || lat) return u < 0 ? red : redD;
      return null;
    });
    s.rect(cx - 9, 76, 19, 6, '#f0f0f0').win(cx - 9, 76, 19, 6, { sx: 2, sy: 2, lit: 0.9, on: ['#ffe3a6', '#ffd88a'] });
    s.rect(cx - 4, 44, 9, 4, '#f0f0f0').win(cx - 4, 44, 9, 4, { sx: 2, sy: 2, lit: 0.9 });
    s.rect(cx, 2, 1, 16, '#f0f0f0'); for (let y = 2; y < 18; y += 4) s.p(cx, y, '#ef5a2b');
    return s;
  } },
  { ko: '도쿄 스카이트리', re: /^(東京スカイツリー|Tokyo Skytree)$/, lat: 35.7101, lon: 139.8107, draw() {
    const s = new S(32, 170), cx = 16;
    s.body(cx, 40, 169, (y) => (y < 100 ? 4 : 4 + (y - 100) / 69 * 11), '', '', (x, y, u) => {
      if ((y + x) % 5 === 0 || (y - x) % 5 === 0) return u < 0 ? '#9ab8e0' : '#6a88b8';
      return u < 0 ? '#e4eefa' : '#b8c8e4';
    });
    s.rect(cx - 7, 96, 15, 6, '#dfe8f6').win(cx - 7, 96, 15, 6, { sx: 2, sy: 2, lit: 1, on: ['#7ec8ff', '#b8e0ff'] });
    s.rect(cx - 5, 62, 11, 4, '#dfe8f6').win(cx - 5, 62, 11, 4, { sx: 2, sy: 2, lit: 1, on: ['#c8a0ff', '#7ec8ff'] });
    s.rect(cx - 1, 6, 3, 34, '#e4eefa').rect(cx + 1, 6, 1, 34, '#b8c8e4').rect(cx, 0, 1, 6, '#e4eefa').p(cx, 0, '#ff6b6b');
    return s;
  } },
  { ko: '도쿄역', re: /^(東京駅|Tokyo Station|東京ステーションホテル)$/ /* OSM 에 역사 건물 이름이 없어 마루노우치 역사 안의 호텔 위치를 씀 */, lat: 35.6812, lon: 139.7671, draw() {
    const s = new S(124, 36), BR = '#b04a38', BRD = '#8a3428', W = '#efe8d6';
    s.rectF(0, 16, 124, 18, (X, Y, i, j) => (j % 6 === 5 ? W : i % 8 === 0 ? BRD : BR));
    s.win(0, 17, 124, 16, { sx: 4, sy: 6, wh: 2, lit: 0.85, seed: 3, off: '#5a2a22' });
    s.rect(0, 14, 124, 2, '#3a4256');
    for (const x of [14, 110]) {
      s.rectF(x - 10, 8, 21, 26, (X, Y, i, j) => (j % 6 === 5 ? W : BR)).win(x - 10, 9, 21, 24, { sx: 4, sy: 6, wh: 2, lit: 0.9, seed: x, off: '#5a2a22' });
      s.dome(x, 8, 10, 8, '#5a6478', '#3a4256').rect(x, -1, 1, 2, GOLD).p(x, 0, GOLD);
    }
    s.rectF(52, 10, 20, 24, (X, Y, i, j) => (j % 6 === 5 ? W : BR)).poly([50, 10, 74, 10, 62, 3], '#3a4256');
    s.rect(0, 34, 124, 2, '#6a6a72');
    return s;
  } },
  { ko: '도쿄도청', re: /^(東京都庁(第一本庁舎)?|Tokyo Metropolitan Government Building)/, lat: 35.6896, lon: 139.6922, draw() {
    const s = new S(60, 116), G = '#b4b8c4', GD = '#7c8294';
    s.rectF(0, 64, 60, 50, (X, Y, i) => (i < 30 ? G : GD)).win(1, 65, 58, 48, { sx: 2, sy: 3, lit: 0.55, seed: 2 });
    for (const x of [4, 36]) {
      s.rectF(x, 14, 20, 52, (X, Y, i) => (i < 10 ? G : GD)).win(x + 1, 16, 18, 48, { sx: 2, sy: 3, lit: 0.6, seed: x });
      s.rect(x + 2, 6, 16, 8, G).rect(x + 10, 6, 8, 8, GD).win(x + 2, 7, 16, 6, { sx: 2, sy: 2, lit: 0.8 });
      s.rect(x + 6, 0, 8, 6, '#cfd3dc').rect(x + 9, 2, 2, 3, '#ff6b6b');
    }
    s.rect(24, 30, 12, 34, GD).rect(26, 30, 8, 2, '#cfd3dc');
    return s;
  } },
  { ko: '센소지', re: /^(浅草寺|Sensō-ji|Senso-ji)$/, lat: 35.7148, lon: 139.7967, draw() {
    const s = new S(76, 76), R = '#c8392b', RD = '#962a20', RF = '#3c3a44', RFL = '#5a5866';
    // 본당
    s.rect(4, 56, 40, 18, R).win(5, 58, 38, 14, { sx: 4, sy: 5, wh: 3, lit: 0.9, on: ['#ffc46b'], off: RD });
    s.poly([0, 57, 48, 57, 40, 44, 8, 44], RF).rect(8, 44, 32, 2, RFL).poly([14, 44, 34, 44, 30, 38, 18, 38], RF);
    // 오층탑
    const cx = 60;
    for (let k = 0; k < 5; k++) {
      const y = 70 - k * 11, w = 16 - k * 1.6;
      s.rect(Math.round(cx - w / 2 + 2), y - 6, Math.round(w - 4), 7, k % 2 ? R : RD).win(Math.round(cx - w / 2 + 2), y - 6, Math.round(w - 4), 6, { sx: 3, sy: 3, lit: 0.8, on: ['#ffc46b'], off: RD });
      s.poly([cx - w - 1, y - 6, cx + w + 1, y - 6, cx + w - 3, y - 10, cx - w + 3, y - 10], RF);
      s.p(cx - w - 1, y - 7, RFL).p(cx + w + 1, y - 7, RFL);
    }
    s.rect(cx, 4, 1, 22, GOLD); for (let y = 8; y < 22; y += 3) s.rect(cx - 1, y, 3, 1, GOLD);
    s.rect(0, 74, 76, 2, '#8a8478');
    return s;
  } },
  { ko: '메이지 신궁', re: /^(明治神宮|Meiji Jingu|Meiji Shrine)$/, lat: 35.6764, lon: 139.6993, draw() {
    const s = new S(48, 38), WD = '#8a6a48', WDL = '#a8865c', WDD = '#5e4630';
    s.rect(9, 8, 4, 29, WDL).rect(12, 8, 1, 29, WDD).rect(35, 8, 4, 29, WDL).rect(38, 8, 1, 29, WDD);
    s.rect(4, 14, 40, 3, WD);
    s.poly([0, 4, 48, 4, 46, 8, 2, 8], WDL).rect(2, 7, 44, 1, WDD);
    s.rect(1, 2, 3, 3, WDL).rect(44, 2, 3, 3, WDL);
    s.rect(22, 8, 4, 6, WD);
    return s;
  } },
  { ko: '레인보우 브리지', re: /^(レインボーブリッジ|Rainbow Bridge)$/, lat: 35.6365, lon: 139.7633, draw() {
    const s = new S(144, 50), RB = ['#ff6b6b', '#ffa94d', '#ffd93d', '#6bcb77', '#4d96ff', '#9b5de5'];
    s.rect(0, 38, 144, 5, '#8a94ac').rect(0, 43, 144, 2, '#5a6478');
    for (let x = 0; x < 144; x += 4) s.p(x, 39, '#ffe3a6');
    const cable = (x) => { if (x < 44) { const t = (44 - x) / 44; return 4 + 32 * t * t * 0 + (36 - 4) * Math.pow(t, 1.6); } if (x > 100) { const t = (x - 100) / 43; return 4 + 32 * Math.pow(t, 1.6); } const t = (x - 72) / 28; return 4 + 26 * (1 - t * t); };
    for (let x = 0; x < 144; x++) { const y = Math.round(cable(x)); s.rect(x, y, 1, 2, '#dfe6f2'); if (x % 3 === 0) s.p(x, y - 1, RB[Math.floor(x / 6) % 6]); if (x % 6 === 0) s.rect(x, y + 2, 1, Math.max(0, 38 - y - 2), '#9aa6c0'); }
    for (const x of [42, 98]) s.rect(x, 0, 5, 38, '#f0f4fa').rect(x + 3, 0, 2, 38, '#b8c4d8').rect(x, 12, 5, 2, '#9aa6c0').rect(x, 26, 5, 2, '#9aa6c0').p(x + 2, 0, '#ff6b6b');
    return s;
  } },
  { ko: '시부야 스크램블', re: /^(SHIBUYA109|渋谷109|Shibuya 109)$/, lat: 35.6595, lon: 139.7005, draw() {
    const s = new S(60, 56), G = '#9aa0b0';
    s.rectF(0, 18, 22, 36, (X, Y, i) => (i < 11 ? '#5a6478' : '#454e62')).win(1, 20, 20, 32, { sx: 2, sy: 3, lit: 0.6, seed: 4 });
    s.rect(2, 22, 18, 10, '#2bd1ff').rect(4, 24, 14, 6, '#ff5fa2');
    s.rectF(38, 10, 22, 44, (X, Y, i) => (i < 11 ? '#6a7488' : '#505a70')).win(39, 12, 20, 40, { sx: 2, sy: 3, lit: 0.6, seed: 5 });
    s.rect(40, 14, 18, 12, '#ffd93d').rect(42, 16, 14, 8, '#4d96ff');
    // 109 원통
    s.rectF(22, 4, 16, 50, (X, Y, i) => (i < 5 ? '#e4e8f0' : i < 11 ? G : '#6e7484')).win(23, 14, 14, 38, { sx: 2, sy: 3, lit: 0.5, seed: 6 });
    s.rect(23, 4, 14, 8, '#1c2236'); s.rect(24, 6, 3, 4, '#ff3b5c').rect(28, 6, 3, 4, '#ff3b5c').rect(32, 6, 3, 4, '#ff3b5c');
    for (let x = 0; x < 60; x += 2) s.rect(x, 54, 1, 2, '#f0f0f0');
    return s;
  } },
  { ko: '도쿄돔', re: /^(東京ドーム|Tokyo Dome)$/, lat: 35.7056, lon: 139.7519, draw() {
    const s = new S(68, 28);
    s.rect(2, 18, 64, 8, '#9aa4b8').win(2, 19, 64, 6, { sx: 3, sy: 3, lit: 0.7, seed: 1 });
    s.dome(34, 18, 32, 14, '#f4f6fa', '#d4d8e2');
    for (let k = -3; k <= 3; k++) for (let y = 5; y < 18; y++) s.p(34 + k * 8 * Math.sqrt(1 - ((18 - y) / 14) ** 2) / 1.0 * 0.5 + 0, y, '#b8bfcc');
    return s;
  } },
  { ko: '황거', re: /^(皇居|Tokyo Imperial Palace|Imperial Palace)$/, lat: 35.6852, lon: 139.7528, dy: 40, draw() {
    const s = new S(64, 42), WL = '#f2f2ec', RF = '#4a5262', STN = '#8a8274';
    s.rectF(14, 22, 36, 8, (X, Y, i, j) => ((i + j * 3) % 5 === 0 ? '#6e6658' : STN));
    s.rect(18, 12, 28, 10, WL).win(18, 13, 28, 8, { sx: 5, sy: 4, lit: 0.5, on: ['#ffd88a'], off: '#c8c8c0' });
    s.poly([14, 13, 50, 13, 44, 7, 20, 7], RF).rect(22, 4, 20, 4, WL).poly([19, 5, 45, 5, 40, 1, 24, 1], RF);
    // 이중교
    s.rect(0, 34, 64, 3, '#9aa0ac');
    for (const x of [8, 26, 44]) { for (let i = 0; i < 12; i++) { const y = 37 + Math.round(4 * Math.sin(Math.PI * i / 11)); s.rect(x + i, 37, 1, y - 37, '#9aa0ac'); } }
    for (let x = 0; x < 64; x += 8) s.rect(x, 31, 1, 3, '#cfd3dc').p(x, 30, '#ffd88a');
    return s;
  } },
  { ko: '후지TV 본사', re: /^(フジテレビ本社ビル|Fuji Television Building|FCG Building)/, lat: 35.6270, lon: 139.7745, draw() {
    const s = new S(52, 54), G = '#b8bfcc', GD = '#7c8498';
    s.rectF(0, 14, 52, 38, (X, Y, i, j) => (i % 8 < 2 || j % 8 < 2 ? G : null));
    s.win(2, 16, 48, 34, { sx: 4, sy: 4, lit: 0.5, seed: 2 });
    s.rect(0, 50, 52, 3, GD);
    s.circle(30, 16, 10, (x, y) => (x + y < -4 ? '#f4f6fa' : x + y > 6 ? '#8a94a8' : '#c8ced8'));
    s.rect(24, 15, 12, 1, '#ffd88a');
    return s;
  } },
];
