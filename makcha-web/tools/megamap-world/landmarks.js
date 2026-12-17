// 03 입체 랜드마크 / 06 랜드마크 이름 / 07 노란 네모 위치 표시
const { hex, Canvas } = require('./raster');
const { textMask, stamp } = require('./labels');

const listOf = (id) => require('./lm_' + id);

// OSM 에서 같은 이름의 장소를 찾아 위치를 맞춘다 (없으면 적어 둔 위도·경도)
function place(city, F, L) {
  let x = city.px(L.lon), y = city.py(L.lat), src = 'coord';
  if (L.re) {
    let best = null, bd = 600 ** 2;
    for (const p of F.meta.pois) {
      if (!(L.re.test(p.name) || L.re.test(p.en))) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    if (best) { x = best.x; y = best.y; src = 'osm:' + best.name; }
  }
  return { x: Math.round(x + (L.dx || 0)), y: Math.round(y + (L.dy || 0)), src };
}

let memo = null;
function build(ctx) {
  if (memo) return memo;
  const { city, F } = ctx;
  memo = listOf(city.id).map((L) => {
    const s = L.draw().pad(2).outline();
    const at = place(city, F, L);
    // 기준점: 스프라이트 바닥의 ax 지점(없으면 가운데)이 실제 위치에 오도록
    const ax = (L.ax != null ? L.ax : (s.w - 4) / 2) + 2;
    return { L, s, ...at, left: at.x - Math.round(ax), top: at.y - s.h + 3 };
  });
  for (const m of memo) console.log(`  ${m.L.ko.padEnd(12)} ${m.s.w}x${m.s.h} ${m.src}`);
  return memo;
}

async function sprites(ctx) {
  const { city } = ctx, cv = new Canvas(city.width, city.height);
  const shadow = hex('#05070dA0');
  const list = build(ctx).slice().sort((a, b) => a.y - b.y);
  for (const m of list) {
    // 땅 그림자 (타원)
    const rx = Math.max(8, m.s.w * 0.45), ry = Math.max(3, rx * 0.22);
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x / rx) ** 2 + (y / ry) ** 2 <= 1) cv.blend(Math.round(m.left + m.s.w / 2 + x + 3), Math.round(m.top + m.s.h - 3 + y), shadow);
    for (let y = 0; y < m.s.h; y++) for (let x = 0; x < m.s.w; x++) { const c = m.s.px[y * m.s.w + x]; if (c) cv.blend(m.left + x, m.top + y, c); }
  }
  return cv;
}

async function names(ctx) {
  const { city } = ctx, cv = new Canvas(city.width, city.height);
  const bg = hex('#0f1424'), line = hex('#cca35b'), fg = hex('#ffe3a6');
  for (const m of build(ctx)) {
    const t = await textMask(m.L.ko, 12);
    const bw = t.w + 8, bh = t.h + 4, x0 = m.left + Math.round(m.s.w / 2 - bw / 2), y0 = m.top + m.s.h + 2;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) cv.blend(x0 + x, y0 + y, x === 0 || y === 0 || x === bw - 1 || y === bh - 1 ? line : bg);
    stamp(cv, t, x0 + 4, y0 + 2, fg);
  }
  return cv;
}

async function marks(ctx) {
  const { city } = ctx, cv = new Canvas(city.width, city.height), c = hex('#ffd329');
  for (const m of build(ctx)) for (let i = -6; i <= 6; i++) for (const [x, y] of [[i, -6], [i, 6], [-6, i], [6, i]]) { cv.set(m.x + x, m.y + y, c); cv.set(m.x + x + (x === -6 ? 1 : x === 6 ? -1 : 0), m.y + y + (y === -6 ? 1 : y === 6 ? -1 : 0), c); }
  return cv;
}

module.exports = { sprites, names, marks, build, listOf };
