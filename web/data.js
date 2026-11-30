// 데이터 읽기와 계산. 화면은 이 파일이 만든 D 만 본다.
//
// 어느 폴더를 읽나:
//   ?data=fixtures  → 가짜 데이터 강제
//   ?data=out       → 실데이터 강제
//   (없으면)         → data/out 에 역이 있으면 실데이터, 없으면 가짜 데이터

async function getJSON(url) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}
const optional = (url, fallback) => getJSON(url).catch(() => fallback);

export async function loadData() {
  const q = new URLSearchParams(location.search).get("data");
  const dirs = q ? [`../data/${q}/`] : ["../data/out/", "../data/fixtures/"];
  for (const dir of dirs) {
    const st = await getJSON(dir + "stations.json").catch(() => null);
    if (st && st.length) return build(dir, st);
  }
  throw new Error("데이터 파일을 못 읽었어요. 로컬 서버로 열었는지 확인해 주세요.");
}

async function build(dir, stations) {
  const [lines, trains, ride, nbus] = await Promise.all([
    getJSON(dir + "lines.json"),
    getJSON(dir + "last_trains.json"),
    optional(dir + "ridership.json", { days: 30, rows: [] }),
    optional(dir + "nbus.json", []),
  ]);
  const D = { dir, isSample: dir.includes("fixtures"), ST: {}, LINES: lines, LINE: {}, trains: {}, ride: {}, NB: {}, seg: {} };
  for (const s of stations) D.ST[s.id] = s;
  for (const L of lines) D.LINE[L.id] = L;

  // 역마다 막차 목록 (늦은 순)
  for (const r of trains) if (D.ST[r.station]) (D.trains[r.station] ||= []).push(r);
  for (const n in D.trains) D.trains[n].sort((a, b) => b.t - a.t);

  // 승차 인원: 월 합계 → 하루 평균 (시간당)
  const days = ride.days || 30;
  for (const r of ride.rows || []) D.ride[r.station] = { h23: r.on_23 / days, h0: r.on_0 / days, h1: r.on_1 / days };
  D.maxH23 = Math.max(1, ...Object.values(D.ride).map(r => r.h23));

  for (const b of nbus) if (D.ST[b.station] && b.routes && b.routes.length) D.NB[b.station] = b.routes;

  // 구간별 막차 (아래 segments 설명)
  for (const L of lines) if (!L.excluded) D.seg[L.id] = segments(L, D.trains);

  D.inScope = Object.keys(D.trains);
  return D;
}

// ── 구간이 언제까지 살아 있나 ──
// "역의 막차"만 보면 틀린다. 영등포구청 5호선은 00:39 열차가 있지만 애오개까지만 간다.
// 그래서 구간 k(역 k ↔ 역 k+1)는, 역 k 에서 앞쪽으로 가는 열차나 역 k+1 에서 뒤쪽으로 가는 열차 중
// 가장 늦은 출발 시각까지 살아 있다고 본다. 방향은 행선지가 노선의 몇 번째 역인지로 판단한다.
function segments(L, trains) {
  const base = L.id[0];                       // "2a" 같은 지선도 데이터는 "2"
  const n = L.stops.length;
  const idx = new Map(L.stops.map((s, i) => [s, i]));
  const rowsAt = i => (trains[L.stops[i]] || []).filter(r => r.line === base);
  const seg = new Array(L.loop ? n : n - 1).fill(-Infinity);

  if (L.loop) { // 순환선은 행선지로 방향을 알기 어려워서, 양 끝 역 중 늦은 막차로 본다
    for (let k = 0; k < n; k++) seg[k] = Math.max(-Infinity, ...rowsAt(k).map(r => r.t), ...rowsAt((k + 1) % n).map(r => r.t));
    return seg;
  }
  // 행선지가 노선 밖(범위 밖 종착역)이면, 같은 방향 태그(dir)의 다른 열차들로 방향을 배운다
  const vote = {};
  for (let i = 0; i < n; i++) for (const r of rowsAt(i)) {
    const j = idx.get(r.dest);
    if (j !== undefined && j !== i) (vote[r.dir] ||= [0, 0])[j > i ? 0 : 1]++;
  }
  const dirSign = d => (vote[d] ? (vote[d][0] >= vote[d][1] ? 1 : -1) : 0);
  const isBranch = L.id.length > 1;
  for (let i = 0; i < n; i++) for (const r of rowsAt(i)) {
    const j = idx.get(r.dest);
    if (j === undefined && isBranch) continue;  // 지선에서는 본선 행선지를 무시
    const s = j === undefined ? dirSign(r.dir) : Math.sign(j - i);
    if (s > 0 && i < n - 1) seg[i] = Math.max(seg[i], r.t);
    else if (s < 0 && i > 0) seg[i - 1] = Math.max(seg[i - 1], r.t);
  }
  return seg;
}

// ── 화면에서 쓰는 계산 ──
export const stationLast = (D, n) => (D.trains[n] && D.trains[n][0] ? D.trains[n][0].t : null);
export const lineOf = (D, n) => (D.trains[n] && D.trains[n][0] ? D.trains[n][0].line : Object.keys((D.ST[n] || {}).lines || {})[0] || "2");

// 노선·방향마다 가장 늦은 열차 하나씩 (내 역 카드에 보여 줌)
export function lastByDir(D, n) {
  const out = [], seen = new Set();
  for (const r of D.trains[n] || []) { const k = r.line + "/" + r.dir; if (!seen.has(k)) { seen.add(k); out.push(r); } }
  return out;
}

// 평소 이 시각 이 역에서 1분에 타는 사람 (하루 평균)
export function ratePerMin(D, n, t) {
  const r = D.ride[n]; if (!r) return 0;
  return (t < 1440 ? r.h23 : t < 1500 ? r.h0 : r.h1) / 60;
}

// 시각 t 에 막차가 남아 있는 역 수
export const openCount = (D, t) => D.inScope.filter(n => stationLast(D, n) > t).length;

const KX = Math.cos(37.55 * Math.PI / 180);
const dist = (a, b) => Math.hypot((a.lat - b.lat), (a.lon - b.lon) * KX);

// 내 역의 심야버스. 없으면 가장 가까운 버스 역
export function busFor(D, n) {
  if (D.NB[n]) return { station: n, route: D.NB[n][0], routes: D.NB[n] };
  const near = Object.keys(D.NB).sort((a, b) => dist(D.ST[a], D.ST[n]) - dist(D.ST[b], D.ST[n]))[0];
  return near ? { station: near, route: D.NB[near][0], routes: D.NB[near] } : null;
}

// 지금 막차가 남은 가장 가까운 역
export function nearestOpen(D, n, t) {
  return D.inScope.filter(m => m !== n && stationLast(D, m) > t).sort((a, b) => dist(D.ST[a], D.ST[n]) - dist(D.ST[b], D.ST[n]))[0] || null;
}
