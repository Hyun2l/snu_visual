// 런던 랜드마크 (밤 조명 기준 픽셀 스프라이트)
const { S, C, mix, hash } = require('./sprite');
const ST = { l: '#ead9a8', m: '#c8b585', d: '#958660' }; // 조명 받은 돌
const SLATE = '#3c4660', GOLD = '#f2c14e';

function gothic(s, x, y, w, h, seed) { // 돌 벽 + 세로 기둥 + 뾰족 창
  s.rectF(x, y, w, h, (X, Y, i) => (i % 4 === 0 ? ST.l : i % 4 === 3 ? ST.d : ST.m));
  s.win(x + 1, y + 2, w - 2, h - 3, { sx: 4, sy: 5, wh: 3, lit: 0.7, seed, on: ['#ffd88a', '#ffc46b'], off: '#6e6248' });
}

module.exports = [
  { ko: '빅벤·국회의사당', re: /^(Elizabeth Tower|Big Ben)$/, lat: 51.5007, lon: -0.1246, ax: 104, draw() {
    const s = new S(112, 100);
    gothic(s, 0, 70, 98, 28, 3);
    for (let x = 1; x < 98; x += 6) s.rect(x, 64, 1, 6, ST.l);
    s.rect(0, 67, 98, 3, SLATE);
    s.rect(48, 44, 3, 24, ST.m).rect(49, 36, 1, 8, ST.l); // 가운데 첨탑
    // 빅토리아 타워 (왼쪽)
    gothic(s, 2, 30, 18, 66, 5); s.rect(2, 26, 2, 6, ST.l).rect(18, 26, 2, 6, ST.l).rect(4, 28, 14, 2, ST.d);
    // 엘리자베스 타워
    gothic(s, 98, 30, 12, 68, 9);
    s.rect(97, 17, 14, 13, ST.m);
    s.circle(104, 23, 4, '#fff4cc').p(104, 21, '#3a3020').p(104, 22, '#3a3020').p(105, 23, '#3a3020');
    s.rect(98, 12, 12, 5, ST.l).win(98, 12, 12, 5, { sx: 3, sy: 2, lit: 1, on: ['#ffd88a'] });
    s.poly([98, 12, 110, 12, 104, 1], SLATE).rect(104, 0, 1, 3, GOLD);
    return s;
  } },
  { ko: '런던아이', re: /London Eye/, lat: 51.5033, lon: -0.1196, draw() {
    const s = new S(80, 88), cx = 40, cy = 40;
    for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; s.line(cx, cy, cx + Math.cos(a) * 35, cy + Math.sin(a) * 35, '#8fa6c8'); }
    s.ring(cx, cy, 36, '#58b4ff', 2).ring(cx, cy, 33, '#3a78c0');
    for (let k = 0; k < 32; k++) { const a = k * Math.PI / 16; const x = cx + Math.cos(a) * 38, y = cy + Math.sin(a) * 38; s.rect(Math.round(x) - 1, Math.round(y) - 1, 3, 2, k % 4 ? '#e8f4ff' : '#ffe3a6'); }
    s.line(cx, cy, 28, 86, '#c8ccd8', 2).line(cx, cy, 52, 86, '#c8ccd8', 2);
    s.circle(cx, cy, 3, '#dfe6f2');
    s.rect(20, 84, 40, 3, '#6a7a98');
    return s;
  } },
  { ko: '타워브리지', re: /^Tower Bridge$/, lat: 51.5055, lon: -0.0754, draw() {
    const s = new S(132, 66), BL = '#4a78c8';
    for (let x = 0; x < 132; x++) { const y = 50; s.rect(x, y, 1, 4, x % 6 ? '#6a7a98' : '#8a9ab8'); }
    // 양쪽 매단 사슬
    for (let x = 0; x <= 38; x++) { const t = x / 38, y = 48 - 30 * t * t; s.rect(x, Math.round(y), 1, 2, BL); if (x % 5 === 0) s.rect(x, Math.round(y) + 2, 1, 50 - Math.round(y) - 2, '#36578f'); }
    for (let x = 94; x < 132; x++) { const t = (131 - x) / 37, y = 48 - 30 * t * t; s.rect(x, Math.round(y), 1, 2, BL); if (x % 5 === 0) s.rect(x, Math.round(y) + 2, 1, 50 - Math.round(y) - 2, '#36578f'); }
    // 윗 보도
    s.rect(54, 12, 24, 6, BL); for (let x = 55; x < 78; x += 3) s.p(x, 14, '#9cc4ff').p(x + 1, 15, '#9cc4ff');
    for (const tx of [38, 78]) {
      s.rectF(tx, 10, 16, 48, (X, Y, i) => (i < 6 ? ST.l : i < 12 ? ST.m : ST.d));
      s.win(tx + 2, 14, 12, 34, { sx: 4, sy: 6, wh: 3, lit: 0.8, seed: tx, off: '#6e6248' });
      s.rect(tx + 5, 44, 6, 14, '#1c2236'); // 아치 아래
      s.poly([tx + 2, 10, tx + 14, 10, tx + 8, 0], '#3a4a70');
      for (const c of [tx - 1, tx + 15]) s.rect(c, 4, 2, 8, ST.m).p(c, 3, '#3a4a70').p(c + 1, 3, '#3a4a70').p(c, 2, GOLD);
      s.p(tx + 8, 0, GOLD);
    }
    return s;
  } },
  { ko: '세인트폴 대성당', re: /St\.? Paul's Cathedral/, lat: 51.5138, lon: -0.0984, draw() {
    const s = new S(70, 74);
    s.rectF(4, 50, 62, 22, (X, Y, i) => (i % 5 === 0 ? ST.l : ST.m)).win(5, 52, 60, 18, { sx: 5, sy: 6, wh: 3, lit: 0.8, seed: 2, off: '#6e6248' });
    for (const x of [6, 56]) { s.rect(x, 36, 8, 16, ST.l).rect(x + 7, 36, 1, 16, ST.d).rect(x + 2, 30, 4, 6, ST.m).p(x + 4, 28, GOLD); }
    s.rectF(22, 34, 26, 16, (X, Y, i) => (i % 3 === 0 ? ST.d : ST.l));
    s.rect(20, 33, 30, 2, ST.d);
    s.dome(35, 32, 15, 16, '#c8c8c0', '#9c9c96', 4);
    s.rect(32, 8, 6, 9, ST.l).rect(36, 8, 2, 9, ST.d).rect(33, 5, 4, 3, ST.m);
    s.rect(34, 1, 2, 4, GOLD).rect(33, 2, 4, 1, GOLD);
    s.poly([28, 50, 42, 50, 35, 44], ST.l).rect(28, 50, 14, 2, ST.d);
    return s;
  } },
  { ko: '더 샤드', re: /^The Shard$/, lat: 51.5045, lon: -0.0865, draw() {
    const s = new S(38, 152), cx = 19;
    s.body(cx, 10, 151, (y) => 2 + (y - 10) / 141 * 15, '#bcd6f2', '#6f8fb8', (x, y, u) => {
      if (y % 4 === 0 && hash(x, y, 5) < 0.45) return hash(x, y, 6) < 0.5 ? '#ffe3a6' : '#e8f4ff';
      return u < -0.2 ? '#c8def6' : u < 0.25 ? '#98b8dc' : '#5f7fa8';
    });
    for (const [x, t] of [[16, 0], [19, 3], [22, 1], [18, 6]]) s.rect(x, t, 1, 12 - t, '#e8f4ff');
    return s;
  } },
  { ko: '거킨', re: /30 St\.? Mary Axe|Gherkin/, lat: 51.5145, lon: -0.0803, draw() {
    const s = new S(28, 74), cx = 14;
    s.body(cx, 2, 73, (y) => (y < 44 ? 12.5 * Math.sqrt(Math.max(0, 1 - ((44 - y) / 42) ** 2)) : 12.5 - (y - 44) / 30 * 3), '', '', (x, y, u) => {
      const band = ((x + y * 0.8) | 0) % 9;
      if (y < 8) return '#cfe6ff';
      return band < 3 ? '#20405e' : u < -0.3 ? '#7fb0d6' : u > 0.4 ? '#3f6a90' : '#5a8ab0';
    });
    return s;
  } },
  { ko: '버킹엄 궁전', re: /^Buckingham Palace$/, lat: 51.5014, lon: -0.1419, draw() {
    const s = new S(92, 34);
    s.rectF(0, 14, 92, 18, (X, Y, i) => (i % 6 === 0 ? '#f0e8d0' : '#d8d0b4')).win(1, 15, 90, 15, { sx: 3, sy: 5, wh: 2, lit: 0.85, seed: 4, off: '#8a826a' });
    s.rect(0, 12, 92, 2, '#bfb698').rect(0, 32, 92, 2, '#a89e80');
    s.rect(36, 14, 20, 18, '#e8e0c4'); for (let x = 37; x < 56; x += 4) s.rect(x, 16, 2, 16, '#fff6dc');
    s.poly([34, 14, 58, 14, 46, 7], '#e8e0c4');
    s.rect(46, 0, 1, 8, '#c8ccd8').rect(47, 0, 6, 2, '#d23c32').rect(47, 2, 6, 2, '#f2c14e').rect(47, 4, 6, 1, '#2a4ab0');
    return s;
  } },
  { ko: '런던탑', re: /^Tower of London$/, lat: 51.5081, lon: -0.0759, dy: -20, draw() {
    const s = new S(56, 46);
    s.rectF(10, 14, 36, 24, (X, Y, i) => (i < 12 ? '#f0ece0' : i < 26 ? '#d8d2c0' : '#b8b2a0')).win(12, 16, 32, 20, { sx: 5, sy: 7, wh: 3, lit: 0.6, seed: 8, off: '#7a7466' });
    for (const x of [8, 42]) for (const y of [6]) { s.rect(x, y + 2, 6, 10, '#e8e4d8').poly([x, y + 2, x + 6, y + 2, x + 3, y - 3], '#5a6478').p(x + 3, y - 5, GOLD).p(x + 3, y - 4, GOLD); }
    for (let x = 10; x < 46; x += 3) s.rect(x, 12, 2, 2, '#e8e4d8');
    s.rectF(0, 36, 56, 9, (X, Y, i) => (i % 7 < 1 ? '#8a7e64' : '#a89c80'));
    for (let x = 0; x < 56; x += 3) s.rect(x, 34, 2, 2, '#a89c80');
    return s;
  } },
  { ko: '웸블리 스타디움', re: /^Wembley Stadium$/, lat: 51.5560, lon: -0.2796, draw() {
    const s = new S(96, 62);
    for (let x = 6; x <= 90; x++) { const t = (x - 48) / 42, y = 4 + 52 * t * t; s.rect(x, Math.round(y), 1, 3, '#f0f4fa'); if (x % 4 === 0) s.p(x, Math.round(y) + 1, '#b8c4d8'); }
    s.rectF(8, 42, 80, 16, (X, Y, i, j) => (j < 2 ? '#cfe6ff' : j < 4 ? '#9aa4b8' : (i % 4 === 0 ? '#5a6478' : '#7a8498')));
    s.win(8, 46, 80, 12, { sx: 4, sy: 4, lit: 0.5, seed: 3 });
    return s;
  } },
  { ko: '대영박물관', re: /^British Museum$/, lat: 51.5194, lon: -0.1270, draw() {
    const s = new S(70, 36);
    for (const x0 of [0, 56]) s.rectF(x0, 14, 14, 18, (X, Y, i) => (i % 5 === 0 ? ST.l : ST.m)).win(x0, 15, 14, 16, { sx: 4, sy: 6, wh: 3, lit: 0.6, seed: x0, off: '#6e6248' });
    s.rect(14, 12, 42, 3, ST.l);
    for (let x = 15; x < 56; x += 5) s.rect(x, 15, 3, 17, '#f4e8c0').rect(x + 2, 15, 1, 17, ST.d);
    s.rect(14, 15, 42, 17, ST.d).rect(14, 15, 42, 17, 0);
    for (let x = 15; x < 56; x += 5) s.rect(x, 15, 3, 17, '#f4e8c0').rect(x + 3, 15, 2, 17, '#5a4c30');
    s.poly([12, 12, 58, 12, 35, 3], ST.m).poly([18, 11, 52, 11, 35, 5], ST.l);
    s.rect(10, 32, 50, 2, ST.d).rect(8, 34, 54, 2, ST.m);
    return s;
  } },
  { ko: 'O2 아레나', re: /^The O2$|O2 Arena|Millennium Dome/, lat: 51.5030, lon: 0.0032, draw() {
    const s = new S(94, 36);
    s.dome(47, 32, 40, 16, '#f0f0f4', '#c8c8d0', 5);
    for (let k = 0; k < 12; k++) { const a = Math.PI * (0.08 + k * 0.077), x0 = 47 - Math.cos(a) * 34, y0 = 32 - Math.sin(a) * 13; s.line(x0, y0, 47 - Math.cos(a) * 44, 32 - Math.sin(a) * 30, '#f0c030', 2); }
    s.rect(6, 32, 82, 3, '#5a6478');
    return s;
  } },
];
