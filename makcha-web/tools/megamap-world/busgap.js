// 버스는 서지만 막차 시각 자료를 구하지 못한 정류장 (도쿄). OSM 에서 정류장 위치와 회사 이름만 가져온다. 시각은 지어내지 않는다.
// node busgap.js tokyo   → ../../megamap-world/bus/tokyo_nodata.json   (먼저 pipeline/international/build_megamap_bus.py tokyo 를 돌려 둘 것)
// 넣는 조건: ① 자료 없는 회사가 서는 정류장이고 ② 50m 안에 시각 자료가 있는 정류장이 없다.
//   회사 이름이 안 적힌 정류장, 자료 있는 회사만 적힌 정류장(없어졌거나 위치가 어긋난 곳)은 넣지 않고 개수만 알린다.
const fs = require('fs');
const path = require('path');
const { Writable } = require('stream');
const parseOSM = require('osm-pbf-parser');
const CITIES = require('./cities');
const { OSM } = require('./work');

const NEAR = 20, MERGE = 8; // 지도 px. 1px = 2.5m → 50m, 20m
// 시각 자료가 있는 회사·자치구 버스 (build_megamap_bus.py 의 SOURCES)
const HAVE = /東京都交通局|都営|東急|小田急バス|西武バス|関東バス|京王バス|京王電鉄バス|川崎市|川崎鶴見臨港|京成バス千葉ウエスト|京成トランジット|朝日自動車|横浜市|横浜交通開発|中央区|江戸バス|千代田区|風ぐるま|文京区|Bーぐる|台東区|めぐりん|^北区|Kバス|荒川区|葛飾区|さくら|目黒区|大田区|品川区|杉並区|西東京市|和光市|松戸市|三芳町/;
// 동네 정류장이 아닌 고속·공항·관광 버스
const COACH = /ハイウェイ|東京空港交通|リムジン|はとバス|ジェイアールバス|関東鉄道|新常磐|クルーザー|高速/;
// 화면 설명에 쓸 이름. 위에서부터 먼저 맞는 것 하나.
const NAMES = [
  [/国際興業/, '고쿠사이코교'], [/東武バス/, '도부'], [/京成タウンバス/, '게이세이 타운'], [/京成バス/, '게이세이 본사·도쿄·지바센트럴'],
  [/東京ベイシティ/, '도쿄 베이시티'], [/京浜急行/, '게이큐'], [/戸田市/, '도다시'], [/浦安市|おさんぽ/, '우라야스시'],
  [/日立自動車|新日本観光|はるかぜ/, '아다치구 하루카제 등'], [/マイスカイ/, '마이스카이'], [/草加市/, '소카시'], [/川口市/, '가와구치시'],
  [/朝霞市/, '아사카시'], [/渋谷区|ハチ公/, '시부야구'], [/東京BRT/, '도쿄 BRT'], [/港区/, '미나토구 지이버스'], [/墨田区/, '스미다구'],
];

const id = process.argv[2], city = CITIES[id];
if (!city) throw new Error('도시 이름을 적어 주세요: node busgap.js tokyo');
const DIR = path.resolve(__dirname, '..', '..', 'megamap-world', 'bus');
const have = JSON.parse(fs.readFileSync(path.join(DIR, `${id}.json`), 'utf8'));

// 가까운 점 찾기: 20px 칸에 나눠 담는다
const grid = () => {
  const cells = new Map(), key = (x, y) => `${Math.floor(x / NEAR)},${Math.floor(y / NEAR)}`;
  return {
    add(x, y) { const k = key(x, y); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([x, y]); },
    near(x, y, d) {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [a, b] of cells.get(key(x + i * NEAR, y + j * NEAR)) || []) if ((a - x) ** 2 + (b - y) ** 2 <= d * d) return true;
      return false;
    },
  };
};

const stops = new Map(), routes = [];
const split = (s) => (s || '').split(/[;；/、]/).map((v) => v.trim()).filter(Boolean);
fs.createReadStream(path.join(OSM, city.pbf)).pipe(new parseOSM()).pipe(new Writable({
  objectMode: true,
  write(items, _, done) {
    for (const o of items) {
      const t = o.tags || {};
      if (o.type === 'node' && t.highway === 'bus_stop') {
        const x = Math.round(city.px(o.lon)), y = Math.round(city.py(o.lat));
        if (x >= 0 && y >= 0 && x < city.width && y < city.height) stops.set(o.id, { x, y, ops: new Set([...split(t.operator), ...split(t.network)]) });
      } else if (o.type === 'relation' && t.route === 'bus') routes.push([split(t.operator || t.network), o.members]);
    }
    done();
  },
})).on('finish', () => {
  // 정류장에 회사가 안 적혀 있어도 노선에 묶여 있으면 그 노선의 회사를 쓴다
  for (const [ops, members] of routes) for (const m of members) if (m.type === 'node' && stops.has(m.id)) ops.forEach((v) => stops.get(m.id).ops.add(v));
  const known = grid(), used = grid(), out = [], count = {};
  have.x.forEach((x, i) => known.add(x, have.y[i]));
  let noname = 0, only = 0;
  for (const { x, y, ops } of stops.values()) {
    if (known.near(x, y, NEAR)) continue;
    const miss = [...ops].filter((v) => !HAVE.test(v) && !COACH.test(v));
    if (!ops.size) { noname++; continue; }
    if (!miss.length) { only++; continue; }
    if (used.near(x, y, MERGE)) continue;
    used.add(x, y); out.push([x, y]);
    for (const n of new Set(miss.map((v) => (NAMES.find(([re]) => re.test(v)) || [0, '그 밖'])[1]))) count[n] = (count[n] || 0) + 1;
  }
  out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const operators = Object.fromEntries(Object.entries(count).sort((a, b) => b[1] - a[1]));
  const file = path.join(DIR, `${id}_nodata.json`);
  fs.writeFileSync(file, JSON.stringify({ city: id, unit: 'x, y 는 메가맵 그림 픽셀', credit: '© OpenStreetMap contributors (ODbL)', operators, noname, x: out.map((p) => p[0]), y: out.map((p) => p[1]) }) + '\n');
  console.log(`${id}: 시각 자료 없는 정류장 ${out.length} · 회사 이름 없음 ${noname} · 자료 있는 회사만 ${only} · ${(fs.statSync(file).size / 1000).toFixed(0)}KB`);
  console.log(operators);
});
