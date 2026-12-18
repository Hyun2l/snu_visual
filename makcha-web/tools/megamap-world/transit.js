// 02 지하철 노선(+역 표시) / 05 역명
const { hex, Canvas, strokeLine } = require('./raster');
const { textMask, stamp, Boxes } = require('./labels');

const lum = (h) => { const n = parseInt(h.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
const norm = (c) => {
  if (!c) return '';
  c = c.trim().toLowerCase();
  const named = { black: '#000000', red: '#e42313', blue: '#0a5bd8', green: '#00a166', yellow: '#ffd329', orange: '#ff8c00', purple: '#9364cc', brown: '#ae6017', grey: '#949699', gray: '#949699', pink: '#f4a9be' };
  if (named[c]) c = named[c];
  if (/^#[0-9a-f]{3}$/.test(c)) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
  return /^#[0-9a-f]{6}$/.test(c) ? c : '';
};
const FALLBACK = ['#e4572e', '#29a3d6', '#8cc63f', '#f4b400', '#a05ebf', '#ff7aa8', '#00b3a4', '#c48a3a'];

let memo = null;
function network({ city, F }) {
  if (memo) return memo;
  const meta = F.meta, groups = new Map();
  for (const r of meta.routes) {
    let col = norm(r.colour) || norm((meta.masters[r.id] || {}).colour);
    const key = (r.network || '') + '|' + (r.ref || r.name);
    if (!col) col = FALLBACK[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % FALLBACK.length];
    if (lum(col) < 0.18) col = '#c9ccd6'; // 검정 노선(런던 노던선 등)은 밤 지도에서 안 보여서 밝은 회색
    let g = groups.get(key);
    if (!g) groups.set(key, g = { key, col, route: r.route, ref: r.ref, segs: new Map(), stops: [] });
    for (const s of r.segs) { const k = s.slice(0, 4).join(',') + '/' + s.length; if (!g.segs.has(k)) g.segs.set(k, s); }
    g.stops.push(...r.stops);
  }
  const G = [...groups.values()];
  // 역 ↔ 노선: 역 노드 주변 14px 안에 노선 선이 지나거나 정차 지점이 30px 안에 있으면
  const near = (st, g) => {
    for (const [x, y] of g.stops) if ((x - st.x) ** 2 + (y - st.y) ** 2 < 900) return true;
    for (const s of g.segs.values()) for (let i = 0; i + 3 < s.length; i += 2) {
      const ax = s[i], ay = s[i + 1], bx = s[i + 2], by = s[i + 3];
      if (Math.min(ax, bx) - 14 > st.x || Math.max(ax, bx) + 14 < st.x || Math.min(ay, by) - 14 > st.y || Math.max(ay, by) + 14 < st.y) continue;
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((st.x - ax) * dx + (st.y - ay) * dy) / L));
      if ((ax + t * dx - st.x) ** 2 + (ay + t * dy - st.y) ** 2 < 196) return true;
    }
    return false;
  };
  // 도쿄: ODPT 공식 한국어 역명 (같은 일본어 이름이 500px≈1.2km 안에 있으면)
  const official = require('./odpt').stations(city).filter((o) => o.ko);
  const tidy = (s) => (s || '').replace(/(駅|\s+역)$/, '').trim(); // "다케바시 역" → "다케바시"
  const jaKey = (s) => tidy((s || '').replace(/[\s　]*[(（][^)）]*[)）]$/, '')); // 맞춰 보기용: 괄호 설명도 뺌
  const label = (s) => {
    const ja = jaKey(s.ja || s.name);
    const o = ja && official.find((q) => jaKey(q.ja) === ja && (q.x - s.x) ** 2 + (q.y - s.y) ** 2 < 500 ** 2);
    return tidy((o && o.ko) || s.ko || s.en || s.name);
  };
  // 철도역만: railway=station/halt, 또는 public_transport=station 이면서 열차가 서는 곳.
  // 버스터미널·배 선착장(예: 도쿄 THE Access Narita, 파리 바토뷔스)은 뺀다.
  const RAIL = /train|subway|light_rail|monorail|tram/;
  const isRail = (s) => {
    if (/^(bus_station|ferry_terminal)$/.test(s.am)) return false;
    if (s.rw === 'station' || s.rw === 'halt') return !(s.mode && !RAIL.test(s.mode));
    return RAIL.test(s.mode || '');
  };
  let st = [], dropped = 0;
  for (const s of meta.stations) {
    if (s.x < 0 || s.y < 0 || s.x > city.width || s.y > city.height) continue;
    if (!isRail(s)) { dropped++; continue; }
    const lines = G.filter((g) => near(s, g)).map((g) => g.key);
    if (lines.length) st.push({ x: s.x, y: s.y, name: label(s), raw: s.name, lines: new Set(lines) });
  }
  // 같은 역이 여러 점이면 하나로 (300px≈750m 안):
  //  보이는 이름이 같거나 앞의 도시 이름만 다를 때 (London Waterloo ↔ Waterloo),
  //  또는 OSM 원래 이름이 같을 때 (한 점만 한국어 이름이 있는 파리 Pont Neuf ↔ 퐁뇌프)
  const key = (n) => n.replace(/^(London|런던)\s+/, '').toLowerCase();
  const HANGUL = /[가-힣]/;
  const better = (a, b) => (HANGUL.test(a) !== HANGUL.test(b) ? HANGUL.test(a) : a.length < b.length); // 한국어 우선, 그다음 짧은 쪽
  const merged = [];
  for (const s of st) {
    const m = merged.find((q) => (key(q.name) === key(s.name) || q.raws.has(s.raw)) && (q.x - s.x) ** 2 + (q.y - s.y) ** 2 < 300 ** 2);
    if (m) {
      m.n++; m.x += (s.x - m.x) / m.n; m.y += (s.y - m.y) / m.n; s.lines.forEach((l) => m.lines.add(l)); m.raws.add(s.raw);
      if (better(s.name, m.name)) m.name = s.name;
    } else merged.push({ ...s, n: 1, raws: new Set([s.raw]) });
  }
  console.log(`  역 아닌 곳 ${dropped}개 뺌, 합친 뒤 ${merged.length}개 (ODPT 한국어 역명 ${official.length}개 사용 가능)`);
  memo = { groups: G, stations: merged };
  console.log(`  lines ${G.length}, stations ${merged.length} (환승 ${merged.filter((s) => s.lines.size > 1).length})`);
  return memo;
}

async function lines(ctx) {
  const { city } = ctx, { groups, stations } = network(ctx);
  const cv = new Canvas(city.width, city.height);
  const W = city.width, H = city.height;
  const wOf = (g) => (g.route === 'subway' ? 6 : g.route === 'tram' ? 3 : g.route === 'light_rail' || g.route === 'monorail' ? 4 : 5);
  const order = groups.slice().sort((a, b) => wOf(a) - wOf(b));
  const dark = hex('#0a0c16');
  for (const g of order) for (const s of g.segs.values()) strokeLine(s, wOf(g) + 2, (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) cv.px[y * W + x] = dark; });
  for (const g of order) {
    const c = hex(g.col);
    for (const s of g.segs.values()) strokeLine(s, wOf(g), (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) cv.px[y * W + x] = c; });
  }
  const white = hex('#ffffff');
  for (const s of stations) {
    const x = Math.round(s.x), y = Math.round(s.y);
    if (s.lines.size > 1) {
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) cv.set(x + dx, y + dy, Math.abs(dx) >= 5 || Math.abs(dy) >= 5 ? dark : white);
    } else {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = dx * dx + dy * dy; if (d <= 18) cv.set(x + dx, y + dy, d <= 8 ? white : dark); }
    }
  }
  return cv;
}

async function names(ctx) {
  const { city } = ctx, { stations } = network(ctx);
  const cv = new Canvas(city.width, city.height);
  const boxes = new Boxes();
  for (const s of stations) { const q = s.lines.size > 1 ? 7 : 5; boxes.add(Math.round(s.x) - q, Math.round(s.y) - q, Math.round(s.x) + q, Math.round(s.y) + q); }
  const list = stations.slice().sort((a, b) => b.lines.size - a.lines.size);
  let placed = 0;
  for (const s of list) {
    const m = await textMask(s.name, 12);
    const x = Math.round(s.x), y = Math.round(s.y), r = s.lines.size > 1 ? 10 : 8;
    const cand = [[x + r, y - (m.h >> 1)], [x - r - m.w, y - (m.h >> 1)], [x - (m.w >> 1), y + r], [x - (m.w >> 1), y - r - m.h]];
    for (const [cx, cy] of cand) {
      if (boxes.hit(cx - 1, cy - 1, cx + m.w + 1, cy + m.h + 1)) continue;
      boxes.add(cx - 1, cy - 1, cx + m.w + 1, cy + m.h + 1);
      stamp(cv, m, cx, cy, hex('#ffffff'), hex('#0a0c16'));
      placed++; break;
    }
  }
  console.log(`  station names ${placed}/${stations.length}`);
  return cv;
}

module.exports = { lines, names, network };
