// 08 심야 버스 (도쿄만): 밤 11시~새벽 3시 사이에 출발하는 운행이 있는 버스 노선.
// 09 버스 노선 전체 (도쿄만, 기본 꺼짐): 시간 상관없이 모든 경로를 얇게.
// 자료: ODPT(도쿄 공공교통 오픈데이터) — <작업폴더>/odpt/ 의 busroute_<회사>.json, busstop_<회사>.json, bustrips_<회사>.json
// ODPT 라이선스상 원본·가공 데이터는 저장소에 올리지 않고, 그림(타일)으로만 지도에 넣는다.
const fs = require('fs');
const path = require('path');
const { hex, Canvas, strokeLine } = require('./raster');
const { textMask, stamp, Boxes } = require('./labels');
const { DIR } = require('./odpt');

const OPS = ['Toei', 'TokyuBus', 'SeibuBus'];
const read = (f) => { const p = path.join(DIR, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; };
// "23:40" → 1420분, "24:10"·"00:10" → 밤 시간으로
const isNight = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); if (!m) return false; const h = +m[1]; return h >= 23 || h < 3; };

const memo = {};
function routes(city, all = false) {
  if (memo[all]) return memo[all];
  const out = [];
  for (const op of OPS) {
    const pats = read(`busroute_${op}.json`), poles = read(`busstop_${op}.json`), trips = read(`bustrips_${op}.json`);
    if (!pats || !poles || (!trips && !all)) { console.log(`  ${op}: ODPT 자료 없음 (건너뜀)`); continue; }
    const night = new Map(); // 패턴 → 밤 출발 운행 수
    for (const t of trips || []) if (isNight(t.dep) || t.mid) night.set(t.p, (night.get(t.p) || 0) + 1);
    const at = new Map(poles.map((p) => [p['owl:sameAs'], [city.px(p['geo:long']), city.py(p['geo:lat'])]]));
    for (const p of pats) {
      const id = p['owl:sameAs'];
      if (!all && !night.has(id)) continue;
      const stops = (p['odpt:busstopPoleOrder'] || []).slice().sort((a, b) => a['odpt:index'] - b['odpt:index']).map((o) => at.get(o['odpt:busstopPole'])).filter(Boolean);
      const g = p['ug:region'];
      // 도에이는 실제 길 모양(LineString), 나머지는 정류장을 순서대로 이은 선
      const line = g && g.type === 'LineString' ? g.coordinates.map(([lon, lat]) => [city.px(lon), city.py(lat)]) : stops;
      const inside = line.filter(([x, y]) => x >= 0 && y >= 0 && x < city.width && y < city.height).length;
      if (line.length < 2 || inside < 2) continue;
      const code = (p['dc:title'] || '').split(/[\s　]/)[0].normalize('NFKC'); // "深夜０２ 渋谷駅前行" → "深夜02"
      out.push({ op, id, code, route: p['odpt:busroute'], trips: night.get(id) || 0, seg: line.flat(), stops });
    }
  }
  console.log(`  ${all ? '버스 전체' : '심야 버스'} 경로 ${out.length}개 (노선 ${new Set(out.map((r) => r.route)).size}개)`);
  return (memo[all] = out);
}

async function layer({ city }) {
  const cv = new Canvas(city.width, city.height), W = city.width, H = city.height;
  const rs = routes(city);
  const dark = hex('#0a0c16'), col = hex('#ffb000'), white = hex('#ffffff');
  const put = (c) => (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) cv.px[y * W + x] = c; };
  for (const r of rs) strokeLine(r.seg, 5, put(dark));
  for (const r of rs) strokeLine(r.seg, 3, put(col));
  const seen = new Set();
  for (const r of rs) for (const [sx, sy] of r.stops) {
    const x = Math.round(sx), y = Math.round(sy), k = `${x >> 2},${y >> 2}`;
    if (seen.has(k)) continue; seen.add(k);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d = dx * dx + dy * dy; if (d <= 9) cv.set(x + dx, y + dy, d <= 3 ? white : dark); }
  }
  // 노선 번호: 노선마다 한 번, 경로 가운데쯤
  const boxes = new Boxes(), done = new Set();
  for (const r of rs) {
    if (done.has(r.route) || !r.code) continue;
    const n = r.seg.length / 2, i = Math.floor(n / 2) * 2, x = Math.round(r.seg[i]), y = Math.round(r.seg[i + 1]);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const m = await textMask(r.code, 12), bx = x - (m.w >> 1), by = y - m.h - 6;
    if (boxes.hit(bx - 3, by - 2, bx + m.w + 3, by + m.h + 2)) continue;
    boxes.add(bx - 3, by - 2, bx + m.w + 3, by + m.h + 2);
    for (let yy = by - 2; yy < by + m.h + 2; yy++) for (let xx = bx - 3; xx < bx + m.w + 3; xx++) cv.set(xx, yy, yy === by - 2 || yy === by + m.h + 1 || xx === bx - 3 || xx === bx + m.w + 2 ? col : dark);
    stamp(cv, m, bx, by, hex('#ffe3a6'));
    done.add(r.route);
  }
  return cv;
}

// 09: 모든 버스 경로를 얇은 선(2px)으로. 같은 길을 여러 경로가 지나도 한 번만 칠한다.
async function all({ city }) {
  const cv = new Canvas(city.width, city.height), W = city.width, H = city.height;
  const col = hex('#9c7a4a');
  for (const r of routes(city, true)) strokeLine(r.seg, 2, (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) cv.px[y * W + x] = col; });
  return cv;
}

module.exports = { layer, all, routes };
