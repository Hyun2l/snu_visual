// 랜드마크 스프라이트 모아 보기: node sheet.js <city> [배율]
const sharp = require('sharp');
const path = require('path');
const id = process.argv[2], z = +(process.argv[3] || 3);
const list = require('./lm_' + id).map((L) => ({ L, s: L.draw().pad(2).outline() }));
const W = list.reduce((a, m) => a + m.s.w + 8, 8), H = Math.max(...list.map((m) => m.s.h)) + 16;
const buf = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) buf.writeUInt32LE(0xff291a15, i * 4);
let x0 = 8;
for (const m of list) {
  const y0 = H - 8 - m.s.h;
  for (let y = 0; y < m.s.h; y++) for (let x = 0; x < m.s.w; x++) { const c = m.s.px[y * m.s.w + x]; if (c) buf.writeUInt32LE(c, ((y0 + y) * W + x0 + x) * 4); }
  x0 += m.s.w + 8;
}
sharp(buf, { raw: { width: W, height: H, channels: 4 } }).resize(W * z, H * z, { kernel: 'nearest' }).png().toFile(path.join(require('./work').OUT, `sheet_${id}.png`)).then(() => console.log('ok', W * z, H * z));
