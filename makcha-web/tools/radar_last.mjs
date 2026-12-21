// 레이더(02 꺼지는 내 지도)가 쓰는 역별 막차 자료 만들기 → js/radar-last.js
//   저장소 최상위에서: node makcha-web/tools/radar_last.mjs
// 막차 = 끝까지 가는 마지막 열차 (중간 역에서 끝나는 늦은 열차는 뺀다).
// - 1~8호선: 첫 레이더(PR #68)와 같은 web/data.js 의 fullLast() 를 그대로 쓴다 (data/out, 서울 열린데이터광장)
// - 그 밖의 노선과 1~8호선 코레일 구간(web/ 범위 밖 역): KRIC 시간표(js/conns.js, conns_we.js)에서 종점까지 또는 그 방향으로 가장 멀리 가는 마지막 열차
// - 시간표가 없는 노선(GTX-A·에버라인·인천2호선): js/raillast.js 의 평일 막차. 주말 자료가 없어 주말에는 뺀다
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// 막차웹 자료 (브라우저용 파일을 그대로 읽는다)
const box = { console }; box.window = box; vm.createContext(box);
for (const f of ['data', 'nbus', 'night-stops', 'rail', 'geo', 'raillast', 'conns', 'conns_we']) vm.runInContext(read(`makcha-web/js/${f}.js`), box);
const { MAP, CONNS, CONNS_WE } = vm.runInContext('({ MAP, CONNS, CONNS_WE })', box);
const RAILLAST = box.RAILLAST;

// legacy/web/data.js(첫 버전)는 브라우저용이라 주소로 자료를 읽는다 → 저장소 파일로 바꿔 준다
globalThis.location = { search: '', href: 'http://localhost/web/', hostname: 'localhost' };
globalThis.document = { getElementById: () => null };
globalThis.fetch = async (u) => {
  const p = path.join(root, String(u).replace(/^.*data\//, 'data/').replace(/\?.*/, ''));
  return fs.existsSync(p) ? { ok: true, json: async () => JSON.parse(fs.readFileSync(p, 'utf8')) } : { ok: false, status: 404 };
};
const W = await import(path.join(root, 'legacy/web/data.js'));

// 1~8호선: 역 이름 → 21:00 기준 분
async function metro(week) {
  const D = await W.loadData(week);
  if (String(D.week) !== week) throw new Error(`요일 ${week} 자료가 없어요`);
  const out = {};
  for (const n of D.inScope) { const f = W.fullLast(D, n), t = f ? f.t : W.stationLast(D, n); if (t != null) out[n] = t - 1260; }
  return out;
}
// 그 밖의 노선: 역 번호 → 분
function others(trips, pick) {
  const list = trips.filter((t) => pick(t[0]) && !t[2].every((x) => x === t[2][0]));
  const next = {}, far = {}, out = {};
  const link = (l, a, b) => { const k = l + '|' + a; (next[k] = next[k] || new Set()).add(b); };
  list.forEach(([l, ss]) => { for (let k = 0; k < ss.length - 1; k++) {
    link(l, ss[k], ss[k + 1]); link(l, ss[k + 1], ss[k]);
    const key = [l, ss[k], ss[k + 1]].join('|'); far[key] = Math.max(far[key] || 0, ss.length - 1 - k);
  } });
  list.forEach(([l, ss, ts]) => {
    const toEnd = next[l + '|' + ss[ss.length - 1]].size === 1;
    for (let k = 0; k < ss.length - 1; k++)
      if (toEnd || ss.length - 1 - k === far[[l, ss[k], ss[k + 1]].join('|')]) out[ss[k]] = Math.max(out[ss[k]] ?? -1e9, ts[k]);
  });
  return out;
}

const bare = (s) => s.replace(/\(.*/, '');
function build(metros, trips, rail) {
  const rest = others(trips, (l) => !/^[1-8]/.test(l)), korail = others(trips, (l) => /^[1-8]/.test(l)), out = {};
  MAP.st.forEach(([name], i) => {
    const ts = [];
    const m = metros.map((o) => o[name] ?? o[Object.keys(o).find((n) => bare(n) === bare(name))]).filter((t) => t != null);
    if (m.length) ts.push(Math.min(...m));            // 토요일·휴일이 다르면 이른 쪽 (놓치지 않게)
    else if (korail[i] != null) ts.push(korail[i]);
    if (rest[i] != null) ts.push(rest[i]);
    if (rail) for (const id of MAP.stLines[i] || []) if (RAILLAST[id]?.[name] != null) ts.push(RAILLAST[id][name]);
    if (ts.length) out[name] = Math.floor(Math.max(...ts));
  });
  return out;
}
const [wk, sat, hol] = [await metro('1'), await metro('2'), await metro('3')];
const data = { wk: build([wk], CONNS, true), we: build([sat, hol], CONNS_WE, false) };
fs.writeFileSync(path.join(root, 'makcha-web/js/radar-last.js'),
  '// 레이더용 역별 막차: 끝까지 가는 마지막 열차가 떠나는 시각 (21:00 기준 분). 요일 wk 평일 / we 주말·공휴일\n' +
  '// 만들기: node makcha-web/tools/radar_last.mjs (직접 고치지 않기)\n' +
  'window.RADAR_LAST = ' + JSON.stringify(data) + ';\n');
const names = new Set(MAP.st.map((s) => s[0]));
console.log(`평일 ${Object.keys(data.wk).length}역, 주말 ${Object.keys(data.we).length}역 / 지도 ${names.size}역`);
console.log('평일 자료 없는 역:', [...names].filter((n) => data.wk[n] == null).join(', ') || '없음');
console.log('1~8호선 중 지도에서 이름을 못 찾은 역:', Object.keys(wk).filter((n) => ![...names].some((m) => bare(m) === bare(n))).join(', ') || '없음');
