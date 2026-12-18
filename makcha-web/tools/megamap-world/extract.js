// OSM .pbf → 도시 지도에 쓸 도형(픽셀 좌표) 추출
// node extract.js <city>   (cities.js 의 키)
// 출력: ../out/<city>/feat/{coords.f32, rings.u32, fring.u32, fkind.u8, fval.f32, meta.json}
const fs = require('fs');
const path = require('path');
const parseOSM = require('osm-pbf-parser');
const { Writable } = require('stream');
const CITIES = require('./cities');

const city = CITIES[process.argv[2]];
if (!city) throw new Error('city? ' + Object.keys(CITIES).join(','));
const W = city.width, H = city.height, MG = 200;
const OUT = path.join(require('./work').OUT, city.id, 'feat');
fs.mkdirSync(OUT, { recursive: true });

// ---- 자라는 typed array ----
class Grow {
  constructor(T, n = 1 << 20) { this.T = T; this.a = new T(n); this.n = 0; }
  push(v) { if (this.n === this.a.length) { const b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }
  get(i) { return this.a[i]; }
  out() { return this.a.subarray(0, this.n); }
}

// ---- 노드: id 는 정렬되어 들어온다 → 이진 탐색 ----
const nid = new Grow(Float64Array, 1 << 24), nx = new Grow(Float32Array, 1 << 24), ny = new Grow(Float32Array, 1 << 24);
let lastId = -Infinity, unsorted = 0;
function findNode(id) {
  const a = nid.a; let lo = 0, hi = nid.n - 1;
  while (lo <= hi) { const m = (lo + hi) >>> 1, v = a[m]; if (v === id) return m; if (v < id) lo = m + 1; else hi = m - 1; }
  return -1;
}

// ---- 도형 저장소 ----
const coords = new Grow(Float32Array, 1 << 24); // x,y,x,y...
const rings = new Grow(Uint32Array, 1 << 22);   // 각 고리의 시작 (좌표 쌍 번호). 끝은 다음 시작.
const fring = new Grow(Uint32Array, 1 << 21);   // 각 도형의 첫 고리 번호
const fkind = new Grow(Uint8Array, 1 << 21);
const fval = new Grow(Float32Array, 1 << 21);
const wayRing = new Map(); // way id → 고리 번호 (관계에서 다시 쓰려고)

function addRingFromRefs(refs) {
  const r = rings.n; rings.push(coords.n / 2);
  let miss = 0;
  for (const ref of refs) {
    const i = findNode(ref);
    if (i < 0) { miss++; continue; }
    coords.push(nx.a[i]); coords.push(ny.a[i]);
  }
  return { r, miss };
}
function ringBox(r) {
  const s = rings.a[r] * 2, e = (r + 1 < rings.n ? rings.a[r + 1] : coords.n / 2) * 2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = s; i < e; i += 2) { const x = coords.a[i], y = coords.a[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1, (e - s) / 2];
}
function dropLastRing() { coords.n = rings.a[rings.n - 1] * 2; rings.n--; }
function addFeat(kind, val, ringList) {
  // 고리들이 연속이어야 한다: 관계는 고리를 새로 복사한다
  fring.push(ringList); fkind.push(kind); fval.push(val);
}

// ---- 태그 분류 ----
const HW = { motorway: 1, motorway_link: 1, trunk: 2, trunk_link: 2, primary: 3, primary_link: 3, secondary: 4, secondary_link: 4,
  tertiary: 5, tertiary_link: 5, residential: 6, unclassified: 6, living_street: 6, road: 6, service: 7,
  pedestrian: 8, footway: 8, path: 8, cycleway: 8, steps: 8, track: 8 };
const RW = { rail: 1, narrow_gauge: 1, subway: 2, light_rail: 3, tram: 4, monorail: 5, funicular: 4 };
const num = (s) => { const v = parseFloat(String(s || '').replace(',', '.')); return isFinite(v) ? v : NaN; };
function areaKind(t) {
  if (t.building && t.building !== 'no') {
    let h = num(t.height);
    if (!(h > 0)) { const l = num(t['building:levels']); if (l > 0) h = l * 3.2 + 1; }
    return [1, h > 0 ? h : 0];
  }
  if (t.natural === 'water' || t.waterway === 'riverbank' || t.waterway === 'dock' || t.landuse === 'reservoir' || t.landuse === 'basin' || t.leisure === 'swimming_pool' && false) return [2, 0];
  if (t.landuse === 'forest' || t.natural === 'wood') return [3, 0];
  if (/^(park|garden|nature_reserve|common|dog_park)$/.test(t.leisure) || /^(recreation_ground|village_green|allotments|orchard|vineyard|farmland)$/.test(t.landuse)) return [4, 0];
  if (/^(grass|meadow|greenfield|flowerbed)$/.test(t.landuse) || /^(grassland|scrub|heath|wetland)$/.test(t.natural)) return [5, 0];
  if (/^(pitch|golf_course|stadium|track|miniature_golf)$/.test(t.leisure)) return [6, 0];
  if (t.landuse === 'cemetery' || t.amenity === 'grave_yard') return [7, 0];
  if (/^(apron|terminal|runway|taxiway)$/.test(t.aeroway) && t.area !== 'no' && (t.aeroway === 'apron' || t.aeroway === 'terminal')) return [8, 0];
  if (/^(railway|industrial|construction|brownfield)$/.test(t.landuse)) return [9, 0];
  if (t.natural === 'beach' || t.natural === 'sand' || t.natural === 'bare_rock') return [10, 0];
  if (t.amenity === 'parking' && t.parking !== 'underground' && t.parking !== 'multi-storey') return [11, 0];
  if (t.man_made === 'pier' || t.man_made === 'breakwater') return [12, 0];
  if (t.highway === 'pedestrian' && t.area === 'yes' || t.place === 'square') return [13, 0];
  return null;
}
function lineKind(t) {
  if (t.highway && HW[t.highway] && t.area !== 'yes') {
    let v = HW[t.highway];
    if (t.tunnel && t.tunnel !== 'no') v += 32; else if (t.bridge && t.bridge !== 'no') v += 16;
    return [20, v];
  }
  if (t.railway && RW[t.railway] && !t['railway:preserved']) {
    let v = RW[t.railway];
    if (t.tunnel && t.tunnel !== 'no') v += 32; else if (t.bridge && t.bridge !== 'no') v += 16;
    if (t.service) v += 64; // 측선·차량기지: 얇게
    return [21, v];
  }
  if (t.waterway === 'river') return [22, 1];
  if (t.waterway === 'canal') return [22, 2];
  if (/^(stream|ditch|drain)$/.test(t.waterway) && t.tunnel !== 'culvert' && !t.tunnel) return [22, 3];
  if (t.natural === 'coastline') return [23, 0];
  if (t.aeroway === 'runway') return [24, 1];
  if (t.aeroway === 'taxiway') return [24, 2];
  if (t.man_made === 'pier' || t.man_made === 'breakwater') return [25, 0];
  return null;
}
const BORING = new Set(['source', 'note', 'fixme', 'FIXME', 'created_by', 'layer', 'source:geometry', 'check_date', 'description']);
const untagged = (t) => { for (const k in t) if (!BORING.has(k)) return false; return true; };

const nm = (t) => ({ name: t.name || '', ko: t['name:ko'] || '', en: t['name:en'] || '', ja: t['name:ja'] || '' });
const meta = { city: { id: city.id, name: city.name, width: W, height: H, lon0: city.lon0, lon_span: city.lon_span, lat0: city.lat0, lat_span: city.lat_span },
  stations: [], places: [], pois: [], routes: [], masters: {} };
const POI_KEYS = /^(tourism|historic|man_made|building|amenity|leisure|bridge|railway|aeroway|shop|office|landuse|natural)$/;
function poiOf(t) {
  if (!t.name || !t.wikidata) return false;
  for (const k in t) if (POI_KEYS.test(k)) return true;
  return false;
}

let cnt = { node: 0, way: 0, rel: 0, feat: 0, keptWays: 0 }, phase = '';
const t0 = Date.now();
const log = () => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${phase} nodes ${nid.n} ways ${cnt.way} kept ${cnt.keptWays} feats ${fkind.n} rels ${cnt.rel}`);
const timer = setInterval(log, 15000);

function onNode(it) {
  if (it.id < lastId) unsorted++;
  lastId = it.id;
  const x = city.px(it.lon), y = city.py(it.lat);
  nid.push(it.id); nx.push(x); ny.push(y);
  const t = it.tags;
  let any = false; for (const _ in t) { any = true; break; }
  if (!any) return;
  if (x < -MG || y < -MG || x > W + MG || y > H + MG) return;
  if ((t.railway === 'station' || t.railway === 'halt' || t.public_transport === 'station') && t.name)
    meta.stations.push({ ...nm(t), x: +x.toFixed(1), y: +y.toFixed(1), rw: t.railway || '', st: t.station || '', sub: t.subway || '', net: t.network || '', op: t.operator || '',
      // 무엇이 서는 역인지 (버스터미널·배 선착장을 역명에서 빼려고)
      mode: ['train', 'subway', 'light_rail', 'monorail', 'tram', 'bus', 'ferry'].filter((k) => t[k] === 'yes').join(','), am: t.amenity || '' });
  if (t.place && /^(city|borough|suburb|quarter|neighbourhood|town|village|island|islet)$/.test(t.place) && t.name)
    meta.places.push({ ...nm(t), x: +x.toFixed(1), y: +y.toFixed(1), place: t.place, pop: +t.population || 0 });
  if (poiOf(t)) meta.pois.push({ ...nm(t), wd: t.wikidata, x: +x.toFixed(1), y: +y.toFixed(1), area: 0, tags: pick(t) });
}
const pick = (t) => { const o = {}; for (const k of ['tourism', 'historic', 'man_made', 'building', 'amenity', 'leisure', 'bridge', 'height']) if (t[k]) o[k] = t[k]; return o; };

function onWay(it) {
  cnt.way++;
  const t = it.tags, refs = it.refs;
  if (refs.length < 2) return;
  const closed = refs[0] === refs[refs.length - 1];
  const ak = closed ? areaKind(t) : null;
  const lk = ak ? null : lineKind(t);
  const blank = !ak && !lk; // 다각형 관계의 일부일 수 있으니 태그가 있어도 모양은 남긴다
  const poi = poiOf(t);
  if (!ak && !lk && !blank && !poi) return;
  const { r } = addRingFromRefs(refs);
  const [x0, y0, x1, y1, n] = ringBox(r);
  const okY = y1 >= -MG && y0 <= H + MG && x0 <= W + MG;
  const okLine = okY && x1 >= -MG;
  if (n < 2 || !(lk ? okLine : okY) || (poi && !ak && !lk && !blank && !okLine)) { dropLastRing(); return; }
  cnt.keptWays++;
  wayRing.set(it.id, r);
  if (ak && okLine) addFeat(ak[0], ak[1], r);
  else if (lk) addFeat(lk[0], lk[1], r);
  if (poi && okLine) {
    let a = 0, cx = 0, cy = 0; const s = rings.a[r] * 2, e = coords.n;
    for (let i = s; i < e; i += 2) { cx += coords.a[i]; cy += coords.a[i + 1]; }
    const k = (e - s) / 2; a = (x1 - x0) * (y1 - y0);
    meta.pois.push({ ...nm(t), wd: t.wikidata, x: +(cx / k).toFixed(1), y: +(cy / k).toFixed(1), area: Math.round(a), box: [x0, y0, x1, y1].map((v) => Math.round(v)), tags: pick(t), way: it.id });
  }
}

function copyRing(r) {
  const s = rings.a[r] * 2, e = (r + 1 < rings.n ? rings.a[r + 1] : coords.n / 2) * 2;
  const nr = rings.n; rings.push(coords.n / 2);
  for (let i = s; i < e; i++) coords.push(coords.a[i]);
  return nr;
}

function wantRoute(t) {
  const r = t.route;
  if (r === 'subway' || r === 'light_rail' || r === 'monorail') return true;
  if (r === 'train' || r === 'tram') {
    const f = city.trains || {};
    if (f.name && f.name.test(t.name || '')) return true;
    if (f.network && f.network.test(t.network || '')) return r === 'train';
    if (f.ref && f.ref.test(t.ref || '') && f.network && f.network.test(t.network || '')) return true;
  }
  return false;
}

function onRel(it) {
  cnt.rel++;
  const t = it.tags;
  if (t.type === 'route_master' && t.colour) { for (const m of it.members) if (m.type === 'relation') meta.masters[m.id] = { colour: t.colour, ref: t.ref || '', name: t.name || '' }; return; }
  if (t.type === 'route' && wantRoute(t)) {
    const ways = it.members.filter((m) => m.type === 'way' && !/platform|stop/.test(m.role)).map((m) => m.id);
    const stops = it.members.filter((m) => m.type === 'node' && /stop|station/.test(m.role)).map((m) => m.id);
    const segs = [];
    for (const id of ways) {
      const r = wayRing.get(id); if (r === undefined) continue;
      const s = rings.a[r] * 2, e = (r + 1 < rings.n ? rings.a[r + 1] : coords.n / 2) * 2;
      const pts = []; for (let i = s; i < e; i++) pts.push(+coords.a[i].toFixed(1));
      segs.push(pts);
    }
    const stopXY = [];
    for (const id of stops) { const i = findNode(id); if (i >= 0) stopXY.push([+nx.a[i].toFixed(1), +ny.a[i].toFixed(1)]); }
    if (segs.length) meta.routes.push({ id: it.id, route: t.route, ref: t.ref || '', name: t.name || '', ko: t['name:ko'] || '', en: t['name:en'] || '', colour: t.colour || '', network: t.network || '', operator: t.operator || '', segs, stops: stopXY });
    return;
  }
  if (t.type !== 'multipolygon') return;
  const ak = areaKind(t);
  if (!ak && !poiOf(t)) return;
  const rs = [];
  for (const m of it.members) if (m.type === 'way') { const r = wayRing.get(m.id); if (r !== undefined) rs.push(r); }
  if (!rs.length) return;
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rs) { const b = ringBox(r); box = [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])]; }
  if (box[2] < -MG || box[0] > W + MG || box[3] < -MG || box[1] > H + MG) return;
  if (poiOf(t)) meta.pois.push({ ...nm(t), wd: t.wikidata, x: Math.round((box[0] + box[2]) / 2), y: Math.round((box[1] + box[3]) / 2), area: Math.round((box[2] - box[0]) * (box[3] - box[1])), box: box.map((v) => Math.round(v)), tags: pick(t), rel: it.id });
  if (!ak) return;
  // 한 도형 = 연속된 고리 묶음 → 복사해서 이어 붙인다. 고리 수는 fval 옆 별도 배열에.
  const first = rings.n;
  for (const r of rs) copyRing(r);
  addFeat(ak[0] | 128, ak[1], first); // 128 = 여러 고리 (홀짝 채우기)
  relRingCount.push(rs.length);
  relFeatIdx.push(fkind.n - 1);
}
const relRingCount = [], relFeatIdx = [];

const makeSink = () => new Writable({
  objectMode: true, highWaterMark: 4,
  write(items, enc, next) {
    for (const it of items) {
      if (it.type === 'node') { if (phase !== 'nodes') { phase = 'nodes'; } onNode(it); }
      else if (it.type === 'way') { if (phase !== 'ways') { phase = 'ways'; log(); } onWay(it); }
      else if (it.type === 'relation') { if (phase !== 'rels') { phase = 'rels'; log(); } onRel(it); }
    }
    next();
  },
});
function finish() {
  clearInterval(timer); log();
  if (unsorted) console.warn('경고: 정렬 안 된 노드', unsorted);
  // 여러 고리 도형의 고리 수
  const fcount = new Uint32Array(fkind.n).fill(1);
  relFeatIdx.forEach((f, i) => { fcount[f] = relRingCount[i]; });
  const wr = (f, a) => fs.writeFileSync(path.join(OUT, f), Buffer.from(a.buffer, a.byteOffset, a.byteLength));
  wr('coords.f32', coords.out()); wr('rings.u32', rings.out()); wr('fring.u32', fring.out());
  wr('fkind.u8', fkind.out()); wr('fval.f32', fval.out()); wr('fcount.u32', fcount);
  meta.counts = { coords: coords.n / 2, rings: rings.n, feats: fkind.n };
  const kinds = {}; for (let i = 0; i < fkind.n; i++) { const k = fkind.a[i]; kinds[k] = (kinds[k] || 0) + 1; }
  meta.kinds = kinds;
  fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta));
  console.log('done', JSON.stringify(meta.counts), JSON.stringify(kinds), 'stations', meta.stations.length, 'places', meta.places.length, 'pois', meta.pois.length, 'routes', meta.routes.length);
}
// 여러 파일: 파일마다 노드 표를 새로 만든다 (Geofabrik 추출본은 길이 쓰는 노드를 모두 담고 있음)
const files = [].concat(city.pbf);
const sinks = files.map(() => makeSink());
sinks[sinks.length - 1].on('finish', finish);
(async () => {
  for (let i = 0; i < files.length; i++) {
    nid.n = 0; nx.n = 0; ny.n = 0; lastId = -Infinity; phase = '';
    console.log('file', files[i]);
    await new Promise((ok, bad) => { sinks[i].on('finish', ok).on('error', bad); fs.createReadStream(path.join(require('./work').OSM, files[i]), { highWaterMark: 1 << 20 }).pipe(parseOSM()).pipe(sinks[i]); });
  }
})();
