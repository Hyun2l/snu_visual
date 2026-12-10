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

// ── 요일: 1 평일, 2 토요일, 3 휴일 (서울교통공사 시간표 구분. 금요일은 평일 시간표) ──
const WEEK_FILE = { "1": "last_trains.json", "2": "last_trains_saturday.json", "3": "last_trains_holiday.json" };
export const WEEK_NAME = { "1": "평일", "2": "토요일", "3": "휴일" };
// 오늘 운행일의 요일. 새벽 6시 전은 전날 운행일로 본다 (토요일 밤 00:30 = 토요일 시간표).
// 공휴일 달력은 없어서 일요일만 휴일로 고른다. 공휴일엔 화면에서 직접 '휴일'을 고르면 된다.
export function todayWeek(d = new Date()) {
  const day = new Date(d.getTime() - 6 * 3600e3).getDay();
  return day === 6 ? "2" : day === 0 ? "3" : "1";
}

let found = null;   // 처음 찾은 데이터 폴더와 역 목록 (요일을 바꿔도 다시 찾지 않음)
export async function loadData(week = "1") {
  if (!found) {
    const q = new URLSearchParams(location.search).get("data");
    const dirs = q ? [`../data/${q}/`] : ["../data/out/", "../data/fixtures/"];
    for (const dir of dirs) {
      const st = await getJSON(dir + "stations.json").catch(() => null);
      if (st && st.length) { found = { dir, st }; break; }
    }
    if (!found) throw new Error("데이터 파일을 못 읽었어요. 로컬 서버로 열었는지 확인해 주세요.");
  }
  return build(found.dir, found.st, week);
}

async function build(dir, stations, week) {
  // 토요일·휴일 파일이 없으면(예시 데이터 등) 평일로
  let trains = await getJSON(dir + WEEK_FILE[week]).catch(() => null);
  if (!trains) { week = "1"; trains = await getJSON(dir + WEEK_FILE[week]); }
  const [lines, ride, nbus, first] = await Promise.all([
    getJSON(dir + "lines.json"),
    optional(dir + "ridership.json", { days: 30, rows: [] }),
    optional(dir + "nbus.json", []),
    optional(dir + "first_trains.json", []),
  ]);
  const D = { dir, week, isSample: dir.includes("fixtures"), ST: {}, LINES: lines, LINE: {}, trains: {}, first: {}, ride: {}, NB: {}, seg: {}, dirSign: {}, loopStep: {} };
  for (const s of stations) D.ST[s.id] = s;
  for (const L of lines) D.LINE[L.id] = L;

  // 역마다 막차 목록 (늦은 순)
  for (const r of trains) if (D.ST[r.station]) (D.trains[r.station] ||= []).push(r);
  for (const n in D.trains) D.trains[n].sort((a, b) => b.t - a.t);

  // 역마다 첫차 (이른 순). 같은 요일 것만.
  for (const r of first) if (r.week === week && D.ST[r.station]) (D.first[r.station] ||= []).push(r);
  for (const n in D.first) D.first[n].sort((a, b) => a.t - b.t);

  // 승차 인원: 월 합계 → 하루 평균 (시간당)
  const days = ride.days || 30;
  for (const r of ride.rows || []) D.ride[r.station] = { h23: r.on_23 / days, h0: r.on_0 / days, h1: r.on_1 / days };
  D.maxH23 = Math.max(1, ...Object.values(D.ride).map(r => r.h23));

  for (const b of nbus) if (D.ST[b.station] && b.routes && b.routes.length) D.NB[b.station] = b.routes;

  // 구간별 막차 (아래 segments 설명)
  for (const L of lines) if (!L.excluded) { D.seg[L.id] = segments(L, D.trains); if (!L.loop) D.dirSign[L.id] = learnDirs(L, D.trains); }

  D.inScope = Object.keys(D.trains);
  markFull(D);
  return D;
}

// ── 끝까지 가는 열차 표시 (r.full = true) ──
// 강남 막차 00:54 는 삼성까지만 간다. 큰 숫자만 보고 있으면 집 방향 막차를 놓칠 수 있다.
// 그래서 열차마다 "종점까지 가는지"를 표시한다.
//   - 일반 노선: 행선지가 노선의 첫 역·끝 역이거나, 지도 밖(코레일 구간 등)이면 끝까지 가는 열차
//   - 순환선(2호선): 종점이 없어서, 그 방향 열차 중 가장 멀리 가는 행선지(예: 성수)까지 가면 끝까지 가는 열차
function markFull(D) {
  const ends = new Set(), loops = D.LINES.filter(L => L.loop && !L.excluded);
  for (const L of D.LINES) if (!L.loop) { ends.add(L.id[0] + "/" + L.stops[0]); ends.add(L.id[0] + "/" + L.stops[L.stops.length - 1]); }
  const onLine = (base, s) => D.LINES.some(L => L.id[0] === base && L.stops.includes(s));

  // 순환선 방향 배우기: 방향 태그(dir)마다, 앞으로 도는 쪽과 뒤로 도는 쪽 중 행선지까지 거리 합이 짧은 쪽
  const loopStep = {};   // "노선/dir" → +1 또는 -1
  for (const L of loops) {
    const n = L.stops.length, idx = new Map(L.stops.map((s, i) => [s, i])), sum = {};
    for (const s of L.stops) for (const r of D.trains[s] || []) {
      if (r.line !== L.id[0] || !idx.has(r.dest)) continue;
      const f = (idx.get(r.dest) - idx.get(s) + n) % n, a = (sum[r.dir] ||= [0, 0]);
      a[0] += f; a[1] += n - f;
    }
    for (const d in sum) loopStep[L.id + "/" + d] = sum[d][0] <= sum[d][1] ? 1 : -1;
  }
  D.loopStep = loopStep;   // 도달 범위 계산에서도 씀
  for (const n in D.trains) {
    const rows = D.trains[n];
    for (const r of rows) r.full = ends.has(r.line + "/" + r.dest) || !onLine(r.line, r.dest);
    for (const L of loops) {
      if (!L.stops.includes(n)) continue;
      const k = L.stops.length, i = L.stops.indexOf(n), far = {};
      for (const r of rows) {
        const j = L.stops.indexOf(r.dest), st = loopStep[L.id + "/" + r.dir];
        if (r.line !== L.id[0] || j < 0 || !st) continue;
        r.reach = ((j - i) * st + k) % k;                 // 이 역에서 행선지까지 몇 정거장
        far[r.dir] = Math.max(far[r.dir] || 0, r.reach);
      }
      for (const r of rows) if (r.reach !== undefined) r.full = r.reach === far[r.dir];
    }
  }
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
  const signs = learnDirs(L, trains), dirSign = d => signs[d] || 0;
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

// 행선지가 노선 밖(범위 밖 종착역)이면 방향을 모른다 → 같은 방향 태그(dir)의 다른 열차들로 배운다.
// 결과: { "1": +1(노선 순서 앞쪽으로) 또는 -1, "2": ... }
function learnDirs(L, trains) {
  const base = L.id[0], idx = new Map(L.stops.map((s, i) => [s, i])), vote = {}, out = {};
  L.stops.forEach((s, i) => {
    for (const r of trains[s] || []) {
      const j = idx.get(r.dest);
      if (r.line === base && j !== undefined && j !== i) (vote[r.dir] ||= [0, 0])[j > i ? 0 : 1]++;
    }
  });
  for (const d in vote) out[d] = vote[d][0] >= vote[d][1] ? 1 : -1;
  return out;
}

// ── 화면에서 쓰는 계산 ──

// 이 역 첫차 (이른 순 첫 줄). 막차가 다 끊긴 뒤 "첫차 05:30"으로 보여 줌.
export const firstTrain = (D, n) => (D.first[n] || [])[0] || null;

// ── 지금 이 역에서 환승 없이 갈 수 있는 역 ──
// 시각 t 뒤에 떠나는 열차마다, 이 역에서 행선지까지 지나는 역을 모은다. 환승은 계산하지 않는다
// (환승역 도착 시각을 알려면 열차별 시간표가 필요해서). 막차 자료는 행선지마다 가장 늦은 열차라서,
// t 뒤에 떠나는 줄이 하나라도 있으면 그 행선지까지는 아직 갈 수 있다.
// 결과: Map(역 → 그 역까지 가는 가장 늦은 열차의 출발 시각)
export function reachable(D, n, t) {
  const out = new Map();
  const add = (s, tt) => { if (s !== n && !(out.get(s) >= tt)) out.set(s, tt); };
  const paint = (L, i, j, tt) => { const st = Math.sign(j - i); for (let k = i + st; st && k !== j + st; k += st) add(L.stops[k], tt); };
  for (const r of D.trains[n] || []) {
    if (r.t <= t) continue;
    for (const L of D.LINES) {
      if (L.excluded || L.id[0] !== r.line || !L.stops.includes(n)) continue;
      const i = L.stops.indexOf(n), j = L.stops.indexOf(r.dest);
      if (L.loop) {        // 2호선 순환: markFull 이 센 '행선지까지 몇 정거장'과 방향으로
        const st = D.loopStep[L.id + "/" + r.dir], k = L.stops.length;
        if (r.reach !== undefined && st) for (let m = 1; m <= r.reach; m++) add(L.stops[((i + st * m) % k + k) % k], r.t);
        continue;
      }
      if (j >= 0) { paint(L, i, j, r.t); continue; }
      // 행선지가 같은 호선의 다른 가지(지선·본선)에 있으면: 갈라지는 역까지 + 그 가지에서 행선지까지
      const B = D.LINES.find(x => x !== L && !x.excluded && !x.loop && x.id[0] === r.line && x.stops.includes(r.dest));
      const jn = B && B.stops.find(s => L.stops.includes(s));
      if (jn) { paint(L, i, L.stops.indexOf(jn), r.t); add(jn, r.t); paint(B, B.stops.indexOf(jn), B.stops.indexOf(r.dest), r.t); continue; }
      // 행선지가 지도 밖(코레일 구간 등): 배운 방향으로 노선 끝까지
      const s = L.id.length > 1 ? 0 : (D.dirSign[L.id] || {})[r.dir];
      if (s) paint(L, i, s > 0 ? L.stops.length - 1 : 0, r.t);
    }
  }
  return out;
}
export const stationLast = (D, n) => (D.trains[n] && D.trains[n][0] ? D.trains[n][0].t : null);
export const lineOf = (D, n) => (D.trains[n] && D.trains[n][0] ? D.trains[n][0].line : Object.keys((D.ST[n] || {}).lines || {})[0] || "2");

// 끝까지 가는 마지막 열차 (없으면 null). 내 역 카드의 큰 숫자는 이 열차 기준.
export const fullLast = (D, n) => (D.trains[n] || []).find(r => r.full) || null;

// 끝까지 가는 막차보다 늦게 떠나지만 중간에서 끝나는 열차들 (카드에 작게)
export const partialAfter = (D, n, t) => (D.trains[n] || []).filter(r => !r.full && r.t > t);

// ── 막차 뒤에도 타는 역 ──
// 1시대 승차는 거의 모든 역이 0명이라, 0시대(00:00~00:59) 승차로 본다.
// "끝까지 가는 막차가 떠난 뒤 ~ 이 역 마지막 열차 사이에 타는 사람"을 23시대·0시대 하루 평균으로 어림한다.
// 이 사람들은 중간까지만 가는 열차밖에 못 탄다. 한 시간 안에서는 고르게 탄다고 가정한 추정값.
export function afterFullRiders(D, n) {
  const f = fullLast(D, n), r = D.ride[n], end = stationLast(D, n);
  if (!f || !r) return 0;
  const part = (h0, h1, perHour) => Math.max(0, Math.min(h1, end) - Math.max(h0, f.t)) / 60 * perHour;
  return part(1380, 1440, r.h23) + part(1440, 1500, r.h0);
}
export function strandedRank(D, k = 10) {
  return D.inScope.map(n => ({ n, v: afterFullRiders(D, n), full: fullLast(D, n) }))
    .filter(x => x.v >= 1).sort((a, b) => b.v - a.v).slice(0, k);
}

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
