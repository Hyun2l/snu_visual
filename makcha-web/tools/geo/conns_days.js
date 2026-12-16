// 요일별(평일·주말) 밤 열차를 js/conns.js · js/conns_we.js 로 뽑는다. tools/geo/conns.py 를 Node 로 옮긴 것 (같은 규칙, 평일 결과가 conns.js 와 같음).
//
// 실행 (makcha-web 폴더에서, xlsx 패키지 필요: npm i xlsx):
//   node tools/geo/conns_days.js [KRIC 엑셀 경로]
//   기본 경로: ../data/raw/kric/all-urban-rail-operation-20260630.xlsx  (원본은 커밋하지 않음)
// 만드는 파일: js/conns.js (평일, CONNS) · js/conns_we.js (토요일·일요일·공휴일, CONNS_WE) · js/first.js (요일별 첫차, FIRSTS)
//
// 요일 구분은 운영기관마다 달라서 노선별로 고른다
//   토요일: '토'·'주말'이 들어간 구분, 없으면 '휴일'   (1~8호선 '토요일+공휴일', 코레일·9호선 '휴일', 신분당선 '토요일')
//   휴일  : '공휴일'·'휴일'이 들어간 구분, 없으면 '일요일'·'주말' (신분당선은 '공휴일')
// 2026-06-30 원본은 수도권에서 토요일과 휴일 밤 열차가 똑같아서 한 파일(conns_we.js)로 낸다. 달라지면 멈추고 알린다.
const fs = require('fs'), path = require('path'), vm = require('vm');
const XLSX = require('xlsx');
const ROOT = path.resolve(__dirname, '../..');
const SRC = process.argv[2] || path.join(ROOT, '../data/raw/kric/all-urban-rail-operation-20260630.xlsx');

// ---------- 화면과 같은 역 목록: data.js 역 다음에 geo.js 새 역 ----------
const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/data.js'), 'utf8') + ';this.MAP0 = JSON.parse(JSON.stringify({ st: MAP.st, stLines: MAP.stLines }));', ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/geo.js'), 'utf8') + ';this.GEO = GEO;', ctx);
const MAP0 = ctx.MAP0, GEO = ctx.GEO;
const ST = MAP0.st.map((q) => [q[0], q[1], q[2]]).concat(GEO.st.map((s) => [s[0], s[1], s[2]]));
const STL = MAP0.stLines.map((ls) => ls.map((l) => String(l).replace(/[ab]$/, ''))).concat(GEO.st.map((s) => s[3].map(String)));
const M = GEO.M, a = M[0][0], b = M[0][1], c = M[1][0], d = M[1][1], det = a * d - b * c;
const LL = ST.map(([, x0, y0]) => { const x = x0 - M[2][0], y = y0 - M[2][1]; return [(-c * x + a * y) / det, (d * x - b * y) / det]; });
const rad = (v) => v * Math.PI / 180;
const km = (p, q) => 6371 * Math.hypot(rad(q[0] - p[0]), rad(q[1] - p[1]) * Math.cos(rad((p[0] + q[0]) / 2)));

// ---------- conns.py 와 같은 노선 정의 ----------
const LINES = {
  '서울 도시철도 1호선': '1', '경부선': '1', '경인선': '1', '서울 도시철도 2호선': '2', '서울 도시철도 3호선': '3', '일산선': '3',
  '서울 도시철도 4호선': '4', '안산과천선': '4', '서울 도시철도 5호선': '5', '서울 도시철도 6호선': '6', '서울 도시철도 7호선': '7',
  '수도권 도시철도 7호선': '7', '서울 도시철도 8호선': '8', '서울 도시철도 9호선': '9', '인천국제공항선': 'AR', '경의중앙선': 'KJ',
  '수인분당선': 'SB', '신분당선': 'DX', '수도권 경량도시철도 우이신설선': 'UI', '수도권 경량도시철도 신림선': 'SL', '서해선': 'WS',
  '경춘선': 'GC', '경강선': 'GG', '김포골드라인': 'GL', '의정부': 'UJ', '에버라인': 'EV', '인천지하철 1호선': 'I1', '인천지하철 2호선': 'I2',
};
const KORAIL = new Set(['경부선', '경인선', '일산선', '안산과천선', '경의중앙선', '수인분당선', '경춘선', '경강선', '서해선']);
const ALIAS = { '서울': '서울역', '지하서': '서울역', '1동대': '동대문', '1종로': '종로3가', '1지청': '청량리', '종로5': '종로5가', '디엠시': '디지털미디어시티',
  '홍대입': '홍대입구', '효창공': '효창공원앞', '강남구': '강남구청', '항공대': '한국항공대', '1양원': '양원', '1양정': '양정', '구룡역': '구룡',
  '시흥연': '구일', '한국항공대': '화전', '대모산': '대모산입구', '로데오': '압구정로데오', '평지제': '평택지제', '성균관': '성균관대',
  '가산디': '가산디지털단지', '미아4': '미아사거리', '자양': '뚝섬유원지', '평촌동': '평촌', '신판교': '판교', '신이매': '이매', '세종릉': '세종대왕릉', '신소사': '소사', '신신천': '신천', '신신현': '신현', '시흥청': '시흥시청', '신초지': '초지', '신김포': '김포공항', '시청·용인대': '시청.용인대', '전대·에버랜드': '전대.에버랜드', '센럴파크': '센트럴파크', '과천청': '정부과천청사', '경광주': '경기광주', '별가람': '별내별가람', '동두중': '동두천중앙', '당고개': '불암산', '금호3': '금호', '동운': '동대문역사문화공원', '인천가좌': '가좌', '도예촌': '도예촌', '금천구': '금천구청', '온양온': '온양온천', '쌍용나': '쌍용', '1양주': '양주' };
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// 파이썬 round(x, 1) 과 같게 (반올림 짝수)
const round1 = (x) => {
  const y = x * 10;
  if (Number.isInteger(y * 2) && !Number.isInteger(y)) { const f = Math.floor(y); return (f % 2 === 0 ? f : f + 1) / 10; }   // 딱 반일 때만 짝수 쪽
  return Number(x.toFixed(1));   // 나머지는 이진수 값 그대로 가까운 쪽 (파이썬과 같음)
};
function tmin(v) {
  const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(v == null ? '' : v));
  if (!m) return null;
  const h = +m[1], mi = +m[2], s = +(m[3] || 0);
  let t = h * 60 + mi + s / 60;
  if (h < 4) t += 1440;
  return round1(t - 1260);   // 21:00 부터 지난 분
}
function pairs(field) {
  const out = {};
  String(field == null ? '' : field).split(/[+,/]/).forEach((x) => { const i = x.indexOf('-'); if (i >= 0) out[x.slice(0, i).trim()] = tmin(x.slice(i + 1)); });
  return out;
}

// ---------- 원본 읽기 ----------
const wb = XLSX.readFile(SRC, { dense: true });
const all = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: null });
const rows = new Map();
all.slice(1).forEach((r) => { if (!rows.has(r[2])) rows.set(r[2], []); rows.get(r[2]).push(r.slice(0, 13)); });

const DAYS = {
  wk: { file: 'conns.js', name: 'CONNS', label: '평일', pick: (ks) => ks.filter((k) => k.includes('평일')) },
  we: { file: 'conns_we.js', name: 'CONNS_WE', label: '주말(토요일·일요일·공휴일)', pick: (ks) => { const o = ks.filter((k) => !k.startsWith('평일') && /토|주말/.test(k)); return o.length ? o : ks.filter((k) => !k.startsWith('평일') && /휴일/.test(k)); } },
  hol: { check: 'we', label: '일요일·공휴일', pick: (ks) => { const o = ks.filter((k) => !k.startsWith('평일') && /공휴일|휴일/.test(k)); return o.length ? o : ks.filter((k) => !k.startsWith('평일') && /일요일|주말/.test(k)); } },
};

// ---------- 역 이름 → 화면 역 번호 ----------
const norm = (n) => String(n).replace(/\(.*?\)/g, '').trim().replace(/ /g, '');
const byName = {};
ST.forEach(([n], i) => { (byName[norm(n)] = byName[norm(n)] || []).push(i); });
function find(raw, lid, prev, korail) {
  let n = norm(raw); n = has(ALIAS, n) ? ALIAS[n] : n;
  if (!has(byName, n)) { const n2 = n.replace(/^\d+/, '') || n; n = has(ALIAS, n2) ? ALIAS[n2] : n2; }
  if (n.endsWith('역') && n !== '서울역' && has(byName, n.slice(0, -1))) n = n.slice(0, -1);
  let cands = (byName[n] || []).slice();
  const exact = cands.length > 0;
  if (!cands.length && korail && n.length >= 2) { const p = n.replace(/^1+/, ''); cands = Object.keys(byName).filter((k) => k.startsWith(p)).flatMap((k) => byName[k]); }
  if (!cands.length) return null;
  const key = (i) => [STL[i].includes(lid) ? 0 : 1, prev != null ? km(LL[prev], LL[i]) : 0];
  let best = cands[0], bk = key(best);
  for (const i of cands.slice(1)) { const k = key(i); if (k[0] < bk[0] || (k[0] === bk[0] && k[1] < bk[1])) { best = i; bk = k; } }
  if (prev != null && km(LL[prev], LL[best]) > (exact ? 13 : 12)) return null;
  return best;
}

function build(day) {
  const trains = [];
  for (const [L, rs] of rows) {
    if (!has(LINES, L)) continue;
    const lid = LINES[L];
    const keys = DAYS[day].pick([...new Set(rs.map((r) => String(r[6] || '')).filter(Boolean))]);
    const wk = rs.filter((r) => r[6] && keys.includes(String(r[6])));
    if (KORAIL.has(L)) {
      const g = new Map();
      wk.forEach((r) => { const k = r[0] + '\u0001' + r[3] + '\u0001' + r[4]; if (!g.has(k)) g.set(k, []); g.get(k).push(r); });
      for (const rr of g.values()) {
        const sq = rr.map((r) => [r[7], tmin(r[9]) != null ? tmin(r[9]) : tmin(r[8])]);
        let run = [], last = null;
        for (const x of sq) {
          if (x[1] == null) continue;
          if (last != null && (x[1] < last || x[1] - last > 30)) { trains.push([L, lid, run]); run = []; }
          run.push(x); last = x[1];
        }
        if (run.length) trains.push([L, lid, run]);
      }
    } else {
      for (const r of wk) {
        const items = String(r[7]).split(/[+,]/).filter(Boolean);
        const codes = items.map((x) => (x.includes('-') ? x.slice(0, x.indexOf('-')) : x));
        const names = items.map((x) => (x.includes('-') ? x.slice(x.indexOf('-') + 1) : x));
        let dep, arr;
        if (L === '인천국제공항선') { const p = String(r[9]).split('+'); dep = {}; arr = {}; for (let i = 0; i < p.length - 1; i += 2) dep[p[i]] = tmin(p[i + 1]); }
        else { dep = pairs(r[9]); arr = pairs(r[8]); }
        if (L === '에버라인') { dep = {}; arr = {}; }
        // 출발 시각을 쓰되, 없거나 도착보다 이르면(종착역의 '00:00' 같은 빈 값) 도착 시각을 쓴다
        const pick = (cd) => { const dv = has(dep, cd) ? dep[cd] : null, av = has(arr, cd) ? arr[cd] : null; return dv != null && (av == null || dv >= av) ? dv : av; };
        trains.push([L, lid, codes.map((cd, k) => [names[k], pick(cd)])]);
      }
    }
  }
  const out = [], unmatched = {}, first = {};
  for (const [L, lid, seq] of trains) {
    let prev = null; const stops = [];
    for (const [raw, t] of seq) {
      const i = find(raw, lid, prev, KORAIL.has(L));
      if (i == null) { unmatched[L + '|' + raw] = (unmatched[L + '|' + raw] || 0) + 1; stops.push(null); continue; }
      prev = i; stops.push([i, t]);
    }
    // 첫차: 04:00~10:00 에 역을 떠나는 가장 이른 열차 (역·노선마다). 종착역 도착은 떠나는 게 아니라 뺀다
    const lastI = stops.map((x) => x && x[0]).filter((x) => x != null).pop();
    const toName = lastI != null ? ST[lastI][0] : String(seq[seq.length - 1][0]);
    stops.forEach((x, k) => {
      if (!x || x[1] == null || x[1] < -1020 || x[1] > -660 || k === stops.length - 1 || x[0] === lastI) return;
      const f = (first[x[0]] = first[x[0]] || {});
      if (!f[lid] || x[1] < f[lid][1]) f[lid] = [lid, x[1], toName];
    });
    // 21:00~02:30 사이 시각이 있는 역만, 이웃 역이 13km 넘게 떨어지면 끊는다(잘못 붙은 자료)
    let run = [];
    const flush = () => { if (run.length >= 2) out.push([lid, run.map((s) => s[0]), run.map((s) => s[1])]); };
    for (const s of stops) {
      const bad = !s || s[1] == null || !(s[1] >= -60 && s[1] <= 330);
      if (bad || (run.length && (s[0] === run[run.length - 1][0] || km(LL[run[run.length - 1][0]], LL[s[0]]) > 13 || s[1] < run[run.length - 1][1]))) {
        flush(); run = bad ? [] : [s]; continue;
      }
      run.push(s);
    }
    flush();
  }
  // 역마다 노선별 첫차를 이른 순으로: { 역 번호: [[노선id, 21:00부터 분(음수 = 그날 아침), 행선지], ...] }
  const firstOut = {};
  Object.keys(first).forEach((i) => { firstOut[i] = Object.values(first[i]).sort((a, b) => a[1] - b[1]); });
  return { out, unmatched: Object.keys(unmatched).length, first: firstOut };
}

const only = process.env.DAYS ? process.env.DAYS.split(',') : Object.keys(DAYS);
const FIRSTS = {};
for (const day of only) {
  const D = DAYS[day];
  if (D.check) {   // 휴일 시간표가 주말 파일과 같은지만 확인
    const A = build(day), B = build(D.check);
    const same = JSON.stringify(A.out) === JSON.stringify(B.out) && JSON.stringify(A.first) === JSON.stringify(B.first);
    console.log(D.label, same ? '= 토요일과 같음' : '≠ 토요일과 다름: 휴일 파일을 따로 내야 함');
    if (!same) process.exitCode = 1;
    continue;
  }
  const { out, unmatched, first } = build(day);
  FIRSTS[day] = first;
  console.log(D.label, '열차 토막', out.length, '연결', out.reduce((s, t) => s + t[1].length - 1, 0), '못 맞춘 이름', unmatched);
  const body = '// 수도권 지하철 ' + D.label + ' 밤 열차(21:00~02:30), KRIC 전체_도시철도운행정보(2026-06-30). 만들기: node tools/geo/conns_days.js\n' +
    '// [노선id, [역 번호...], [21:00부터 지난 분...]]  역 번호는 MAP.st(data.js + geo.js) 순서\n' +
    'const ' + D.name + ' = ' + JSON.stringify(out) + ';\n';
  const dest = process.env.OUT_DIR ? path.join(process.env.OUT_DIR, D.file) : path.join(ROOT, 'js', D.file);
  fs.writeFileSync(dest, body);
  console.log('saved', dest, fs.statSync(dest).size, 'bytes');
}
// 요일별 첫차 → js/first.js
if (FIRSTS.wk && FIRSTS.we) {
  const dest = process.env.OUT_DIR ? path.join(process.env.OUT_DIR, 'first.js') : path.join(ROOT, 'js', 'first.js');
  fs.writeFileSync(dest, '// 역마다 노선별 첫차 (04:00~10:00 에 떠나는 가장 이른 열차), KRIC 전체_도시철도운행정보(2026-06-30). 만들기: node tools/geo/conns_days.js\n' +
    '// FIRSTS[요일 wk|we][역 번호] = [[노선id, 21:00부터 분(음수 = 그날 아침, -928 = 05:32), 행선지], ...] 이른 순\n' +
    'window.FIRSTS = ' + JSON.stringify(FIRSTS) + ';\n');
  console.log('saved', dest, fs.statSync(dest).size, 'bytes');
}
