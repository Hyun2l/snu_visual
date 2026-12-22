// 08 해외도시 막차지도: 메가맵(픽셀 야경 + 입체 랜드마크) 위에서 지하철이 꺼지는 모습을 보고, 역을 누르면 그 역 막차가 나온다.
// 막차 자료: data/international/metro.json (공식 예정 시간표에서 뽑은 역별 막차 + 공식 좌표). 새로 지어낸 값은 없다.
// 지도 타일: ../megamap-world/tiles/ (tiles.json 의 geo 로 위도·경도를 그림 자리로 옮긴다)
// 해외는 환승 경로 자료가 없어서 "목적지까지"가 아니라 "이 역에서 노선별 마지막 열차"만 보여 준다.
(() => {
const CITIES = [['tokyo', '도쿄'], ['nyc', '뉴욕'], ['london', '런던'], ['paris', '파리']];
const TILES = { tokyo: 'tokyo', nyc: 'newyork', london: 'london', paris: 'paris' };
const DAYS = [['평일', 0], ['토', 1], ['일', 2]];
const PICKS = {
  tokyo: ['新宿', '渋谷', '銀座', '六本木', '大手町', '浅草', '台場', '秋葉原'],
  nyc: ['Times Sq-42 St', 'Grand Central-42 St', '14 St-Union Sq', 'Fulton St'],
  london: ['Oxford Circus', "King's Cross St. Pancras", 'Westminster', 'Bank'],
  paris: ['Châtelet', 'Gare du Nord', 'Charles de Gaulle - Étoile', 'Opéra']
};
// 메가맵에 그려진 입체 랜드마크 자리 (tools/megamap-world/lm_*.js 와 같은 값)
const MARKS = {
  tokyo: [["도쿄타워", 35.6586, 139.7454], ["도쿄 스카이트리", 35.7101, 139.8107], ["도쿄역", 35.6812, 139.7671], ["도쿄도청", 35.6896, 139.6922], ["센소지", 35.7148, 139.7967], ["메이지 신궁", 35.6764, 139.6993], ["레인보우 브리지", 35.6365, 139.7633], ["시부야 스크램블", 35.6595, 139.7005], ["도쿄돔", 35.7056, 139.7519], ["황거", 35.6852, 139.7528], ["후지TV 본사", 35.627, 139.7745]], 
  nyc: [["엠파이어 스테이트 빌딩", 40.7484, -73.9857], ["크라이슬러 빌딩", 40.7516, -73.9755], ["원 월드 트레이드 센터", 40.713, -74.0132], ["자유의 여신상", 40.6892, -74.0445], ["브루클린 브리지", 40.7061, -73.9969], ["타임스스퀘어", 40.758, -73.9855], ["플랫아이언 빌딩", 40.7411, -73.9897], ["그랜드 센트럴 터미널", 40.7527, -73.9772], ["양키 스타디움", 40.8296, -73.9262], ["베슬 (허드슨 야드)", 40.7538, -74.0022], ["원더 휠 (코니아일랜드)", 40.574, -73.9787]], 
  london: [["빅벤·국회의사당", 51.5007, -0.1246], ["런던아이", 51.5033, -0.1196], ["타워브리지", 51.5055, -0.0754], ["세인트폴 대성당", 51.5138, -0.0984], ["더 샤드", 51.5045, -0.0865], ["거킨", 51.5145, -0.0803], ["버킹엄 궁전", 51.5014, -0.1419], ["런던탑", 51.5081, -0.0759], ["웸블리 스타디움", 51.556, -0.2796], ["대영박물관", 51.5194, -0.127], ["O2 아레나", 51.503, 0.0032]], 
  paris: [["에펠탑", 48.8584, 2.2945], ["개선문", 48.8738, 2.295], ["노트르담 대성당", 48.853, 2.3499], ["사크레쾨르 대성당", 48.8867, 2.3431], ["루브르 피라미드", 48.8611, 2.3358], ["몽파르나스 타워", 48.8421, 2.3219], ["그랑드 아르슈 (라데팡스)", 48.8925, 2.2361], ["팡테옹", 48.8462, 2.3464], ["오페라 가르니에", 48.872, 2.3316], ["앵발리드", 48.855, 2.3125], ["퐁피두 센터", 48.8607, 2.3522]]
};
// 도쿄 역 이름은 한글 읽기를 같이 적는다
const KO = { '日暮里': '닛포리', '西日暮里': '니시닛포리', '赤土小学校前': '아카도쇼갓코마에', '熊野前': '구마노마에', '足立小台': '아다치오다이', '扇大橋': '오기오하시', '高野': '고야', '江北': '고호쿠', '西新井大師西': '니시아라이다이시니시', '谷在家': '야자이케', '舎人公園': '도네리코엔', '舎人': '도네리', '見沼代親水公園': '미누마다이신스이코엔', '新宿': '신주쿠', '六本木': '롯폰기', '大手町': '오테마치', '浅草': '아사쿠사', '浅草橋': '아사쿠사바시', '新宿三丁目': '신주쿠산초메', '新宿西口': '신주쿠니시구치', '東新宿': '히가시신주쿠', '西新宿五丁目': '니시신주쿠고초메', '都庁前': '도초마에', '新橋': '신바시', '日本橋': '니혼바시', '日比谷': '히비야', '大門': '다이몬', '押上': '오시아게', '両国': '료고쿠', '築地市場': '쓰키지시조', '目黒': '메구로', '五反田': '고탄다', '九段下': '구단시타', '神保町': '진보초', '飯田橋': '이다바시', '青山一丁目': '아오야마잇초메', '麻布十番': '아자부주반', '汐留': '시오도메', '三田': '미타', '泉岳寺': '센가쿠지', '月島': '쓰키시마', '門前仲町': '몬젠나카초', '清澄白河': '기요스미시라카와', '練馬': '네리마', '代々木': '요요기', '国立競技場': '고쿠리쓰쿄기조', '蔵前': '구라마에', '本郷三丁目': '혼고산초메', '春日': '가스가', '水道橋': '스이도바시', '巣鴨': '스가모', '東銀座': '히가시긴자', '人形町': '닌교초', '勝どき': '가치도키', '中野坂上': '나카노사카우에', '市ヶ谷': '이치가야', '上野御徒町': '우에노오카치마치', '白金高輪': '시로카네타카나와', '白金台': '시로카네다이', '赤羽橋': '아카바네바시', '芝公園': '시바코엔', '御成門': '오나리몬', '内幸町': '우치사이와이초', '宝町': '다카라초', '東日本橋': '히가시니혼바시', '馬喰横山': '바쿠로요코야마', '岩本町': '이와모토초', '小川町': '오가와마치', '森下': '모리시타', '住吉': '스미요시', '本八幡': '모토야와타', '光が丘': '히카리가오카', '高島平': '다카시마다이라', '西馬込': '니시마고메', '一之江': '이치노에', '中井': '나카이', '中延': '나카노부', '千石': '센고쿠', '大島': '오지마', '志村三丁目': '시무라산초메', '志村坂上': '시무라사카우에', '戸越': '도고시', '新御徒町': '신오카치마치', '新板橋': '신이타바시', '新江古田': '신에고타', '新高島平': '신타카시마다이라', '曙橋': '아케보노바시', '本所吾妻橋': '혼조아즈마바시', '本蓮沼': '모토하스누마', '東中野': '히가시나카노', '東大島': '히가시오지마', '板橋区役所前': '이타바시쿠야쿠쇼마에', '板橋本町': '이타바시혼초', '浜町': '하마초', '牛込柳町': '우시고메야나기초', '牛込神楽坂': '우시고메카구라자카', '瑞江': '미즈에', '白山': '하쿠산', '篠崎': '시노자키', '練馬春日町': '네리마카스가초', '船堀': '후나보리', '若松河田': '와카마쓰카와다', '菊川': '기쿠카와', '落合南長崎': '오치아이미나미나가사키', '蓮根': '하스네', '西台': '니시다이', '西大島': '니시오지마', '西巣鴨': '니시스가모', '西高島平': '니시타카시마다이라', '豊島園': '도시마엔', '馬込': '마고메', '高輪台': '다카나와다이' };
const LINE_KO = { '浅草線': '아사쿠사선', '三田線': '미타선', '新宿線': '신주쿠선', '大江戸線': '오에도선', '日暮里・舎人ライナー': '닛포리·도네리 라이너', '銀座線': '긴자선', '丸ノ内線': '마루노우치선', '丸ノ内線支線': '마루노우치선 지선', '日比谷線': '히비야선', '東西線': '도자이선', '千代田線': '지요다선', '有楽町線': '유라쿠초선', '半蔵門線': '한조몬선', '南北線': '난보쿠선', '副都心線': '후쿠토신선', 'りんかい線': '린카이선', 'ゆりかもめ': '유리카모메', 'つくばエクスプレス': '쓰쿠바 익스프레스' };

const P = new URLSearchParams(location.search);
const today = new Date().toLocaleDateString('en-US', { timeZone: 'Asia/Seoul', weekday: 'short' });
const T0 = 21 * 60, T1 = 27 * 60, SPEED = 12, HOLD = 2500;   // 21시 → 새벽 3시, 1초에 12분
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const S = { city: CITIES.some(([id]) => id === P.get('city')) ? P.get('city') : 'tokyo', day: today === 'Sat' ? 1 : today === 'Sun' ? 2 : 0, st: P.get('st') || null, sel: -1, mark: null,
  t: P.has('t') ? clamp(+P.get('t') || T0, T0, T1) : T0, play: P.get('play') !== '0' && !matchMedia('(prefers-reduced-motion: reduce)').matches, hold: 0 };
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const C = { ink: '#05070d', fg: css('--fg'), fg2: css('--fg-2'), line2: css('--line-2'), fg3: css('--fg-3'), off: '#3A4254' };
const hhmm = (m) => { m = ((Math.floor(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const nameKo = (n) => (S.city === 'tokyo' ? KO[n] || koOf.get(n) || '' : '');   // 표에 없는 역은 자료에 든 공식 한국어 역 이름(ko)을 쓴다
const koOf = new Map();
const lineName = (n) => (S.city === 'tokyo' ? (LINE_KO[n] || n) : (S.city === 'paris' ? n + '호선' : S.city === 'nyc' ? n + ' 노선' : n));
const LIFT = { '#222D65': '#8C9BF0', '#0036B3': '#5B86FF' };
const ink = (c) => (c === '#000000' ? C.fg2 : LIFT[c] || c);   // 검정 노선(런던 노던선)과 짙은 남색 노선(린카이선·쓰쿠바 익스프레스)은 어두운 바탕에서 안 보여 밝게
const cityName = () => CITIES.find(([id]) => id === S.city)[1];

// ---------- 자료: 같은 이름이고 400m(도쿄는 신주쿠처럼 큰 역이 있어 500m) 안이면 한 역으로 묶는다 (뉴욕 86 St 처럼 이름만 같은 먼 역은 따로) ----------
let DATA = null, M = null, G = null, ready = 0;
const built = {};
function build(id, m) {
  const c = DATA.cities.find((x) => x.id === id), k = Math.cos((m.geo.lat0 - m.geo.lat_span / 2) * Math.PI / 180);
  const px = (lon, lat) => [(lon - m.geo.lon0) / m.geo.lon_span * m.width, (m.geo.lat0 - lat) / m.geo.lat_span * m.height];
  const dist = (a, b) => Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111200;
  const lineOf = new Map(c.lines.map((l) => [l.name, l]));
  const near0 = id === 'tokyo' ? 500 : 400, same = (n) => n.replace(/ケ/g, 'ヶ');   // 市ケ谷 = 市ヶ谷
  const sts = [];
  for (const s of c.stations) if (s.ko) koOf.set(s.name, s.ko);
  for (const s of c.stations) {
    let q = sts.find((x) => same(x.name) === same(s.name) && dist(x, s) < near0);
    if (!q) { const [x, y] = px(s.lon, s.lat); sts.push(q = { name: s.name, lon: s.lon, lat: s.lat, x, y, rows: new Map() }); }
    for (const r of s.last) {
      const row = q.rows.get(r.line) || { line: r.line, t: [null, null, null] };
      r.t.forEach((t, d) => { if (t != null && (row.t[d] == null || t > row.t[d])) row.t[d] = t; });
      q.rows.set(r.line, row);
    }
  }
  // 노선 그림: 선을 가장 가까운 역 몫으로 나눠, 그 역의 막차가 지나면 그 구간이 꺼진다
  // 같은 색 선은 한 줄로: 상·하행이나 행선지마다 조금씩 어긋난 선로를, 먼저 그린 같은 색 선이 SNAP(약 120m) 안에 있으면 그 위로 옮긴다
  const SNAP = 40, rails = new Map(), cell = (x, y) => Math.floor(x / SNAP) + ',' + Math.floor(y / SNAP);
  const lay = (color, a, b) => {
    const m = rails.get(color) || new Map(), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8)); rails.set(color, m);
    for (let i = 0; i <= n; i++) { const q = [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n], k = cell(q[0], q[1]); if (!m.has(k)) m.set(k, []); m.get(k).push(q); }
  };
  const snap = (color, p) => {
    const m = rails.get(color); let q = null, bd = SNAP * SNAP; if (!m) return null;
    for (const dx of [-SNAP, 0, SNAP]) for (const dy of [-SNAP, 0, SNAP]) for (const o of m.get(cell(p[0] + dx, p[1] + dy)) || []) { const d = (o[0] - p[0]) ** 2 + (o[1] - p[1]) ** 2; if (d < bd) { bd = d; q = o; } }
    return q;
  };
  const segs = c.lines.map((l) => {
    const own = sts.map((s, i) => i).filter((i) => sts[i].rows.has(l.name)), by = new Map(), done = new Set();
    const near = (p) => { let b = -1, bd = Infinity; for (const i of own) { const d = (sts[i].x - p[0]) ** 2 + (sts[i].y - p[1]) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
    const add = (i, a, b) => { if (!by.has(i)) by.set(i, new Path2D()); const q = by.get(i); q.moveTo(a[0], a[1]); q.lineTo(b[0], b[1]); };
    for (const path of l.paths) {
      let a = null, ai = -1; const fresh = [];
      path.forEach((q, n) => {
        const p = px(q[0], q[1]), on = snap(l.color, p), b = on || p;
        if (a && n < path.length - 1 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 8) return;   // 너무 촘촘한 점은 건너뛴다
        const bi = near(b);
        if (a) {
          const ka = a.map(Math.round).join(), kb = b.map(Math.round).join(), key = ka < kb ? ka + '|' + kb : kb + '|' + ka;
          if (!done.has(key)) { done.add(key); if (ai === bi) add(ai, a, b); else { const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; add(ai, a, mid); add(bi, mid, b); } }
        }
        if (a && !(on && a.on)) fresh.push([a, b]);
        a = [b[0], b[1]]; a.on = !!on; ai = bi;
      });
      for (const [p, q] of fresh) lay(l.color, p, q);   // 이 경로에서 새로 나온 선로만 다음 경로의 기준이 된다
    }
    return { l, by };
  });
  const xs = sts.map((s) => s.x), ys = sts.map((s) => s.y);
  const box = [Math.min(0, ...xs) - 200, Math.min(0, ...ys) - 200, Math.max(m.width, ...xs) + 200, Math.max(m.height, ...ys) + 200];
  return { c, sts, segs, lineOf, px, dist, box };
}
const nightLine = (n) => { const l = G.lineOf.get(n); return !!(l && l.night && l.night[S.day]); };
const rowOn = (r) => nightLine(r.line) || (r.t[S.day] != null && r.t[S.day] >= S.t);
const runs = (s) => [...s.rows.values()].some((r) => nightLine(r.line) || r.t[S.day] != null);
const isOn = (s) => [...s.rows.values()].some(rowOn);

// ---------- 지도 ----------
const cv = $('map'), g = cv.getContext('2d');
const view = { s: 0.1, x: 0, y: 0 };
let W = 0, H = 0, dpr = 1, raf = 0, minS = 0.01, fly = 0;
const cache = new Map(); let empty = {}, base = '';
const draw = () => { if (!raf) raf = requestAnimationFrame(render); };
function tile(L, z, x, y, load) {
  const k = base + L.id + '/' + z + '/' + x + '_' + y; let t = cache.get(k);
  if (t) { cache.delete(k); cache.set(k, t); return t; }
  if (!load) return null;
  t = { img: new Image(), ok: false }; t.img.decoding = 'async'; t.img.onload = () => { t.ok = true; draw(); }; t.img.src = k + '.webp';
  cache.set(k, t); while (cache.size > 400) cache.delete(cache.keys().next().value);
  return t;
}
function limit() {
  view.s = clamp(view.s, minS, 3 * dpr);
  const hw = W / 2 / view.s, hh = H / 2 / view.s, [x0, y0, x1, y1] = G.box;
  view.x = x1 - x0 > hw * 2 ? clamp(view.x, x0 + hw * 0.6, x1 - hw * 0.6) : (x0 + x1) / 2;
  view.y = y1 - y0 > hh * 2 ? clamp(view.y, y0 + hh * 0.6, y1 - hh * 0.6) : (y0 + y1) / 2;
}
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2); W = Math.round(cv.clientWidth * dpr); H = Math.round(cv.clientHeight * dpr); cv.width = W; cv.height = H;
  if (G) { minS = Math.min(W / (G.box[2] - G.box[0]), H / (G.box[3] - G.box[1])) * 0.95; limit(); draw(); }
}
function flyTo(x, y, s, ms = 900) {
  const a = { ...view }, t0 = performance.now(), id = ++fly; s = Math.max(minS, s);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
  const step = (now) => {
    if (id !== fly) return;
    const f = ms ? clamp((now - t0) / ms, 0, 1) : 1, e = 1 - (1 - f) ** 3;
    view.s = a.s * (s / a.s) ** e; view.x = a.x + (x - a.x) * e; view.y = a.y + (y - a.y) * e; limit(); draw();
    if (f < 1) requestAnimationFrame(step);
  };
  if (ms) requestAnimationFrame(step); else step(t0);
}
function drawTiles(L, left, top) {
  const z = clamp(M.levels - 1 + Math.ceil(Math.log2(view.s) - 1e-6), 0, M.levels - 1), lv = L.levels[z], f = lv.w / L.w, ts = M.tile, sc = view.s / f;
  const x0 = Math.max(0, Math.floor(left * f / ts)), y0 = Math.max(0, Math.floor(top * f / ts));
  const x1 = Math.min(lv.cols - 1, Math.floor((left + W / view.s) * f / ts)), y1 = Math.min(lv.rows - 1, Math.floor((top + H / view.s) * f / ts));
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (empty[L.id][z].has(tx + '_' + ty)) continue;
    const dx = (tx * ts / f - left) * view.s, dy = (ty * ts / f - top) * view.s, tw = Math.min(ts, lv.w - tx * ts), th = Math.min(ts, lv.h - ty * ts), t = tile(L, z, tx, ty, true);
    if (t.ok) { g.drawImage(t.img, Math.round(dx), Math.round(dy), Math.round(dx + tw * sc) - Math.round(dx), Math.round(dy + th * sc) - Math.round(dy)); continue; }
    for (let pz = z - 1; pz >= 0; pz--) {   // 아직 안 왔으면 이미 받은 작은 단계를 늘려 그린다
      const k = 1 << (z - pz), ax = Math.floor(tx / k), ay = Math.floor(ty / k);
      if (empty[L.id][pz].has(ax + '_' + ay)) break;
      const p = tile(L, pz, ax, ay, pz === 0); if (!p || !p.ok) continue;
      g.drawImage(p.img, (tx % k) * ts / k, (ty % k) * ts / k, tw / k, th / k, dx, dy, tw * sc, th * sc); break;
    }
  }
}
let lines = null, linesKey = '';
function lineState() {   // 켜진 선·꺼진 선을 노선마다 한 덩어리로 모아 둔다 (1분마다만 다시 만든다)
  const key = [S.city, S.day, Math.floor(S.t)].join(); if (key === linesKey) return lines; linesKey = key;
  lines = G.segs.map(({ l, by }) => { const on = new Path2D(), off = new Path2D(); for (const [i, p] of by) if (i >= 0) (rowOn(G.sts[i].rows.get(l.name)) ? on : off).addPath(p); return { c: ink(l.color), on, off }; });
  return lines;
}
const chipBoxes = () => { const b = cv.getBoundingClientRect(); return [...document.querySelectorAll('[data-over]')].map((e) => { const r = e.getBoundingClientRect(); return [r.left - b.left - 4, r.top - b.top - 4, r.right - b.left + 4, r.bottom - b.top + 4]; }); };
function render() {
  raf = 0; if (!M || !G) return;
  const left = view.x - W / 2 / view.s, top = view.y - H / 2 / view.s, zoom = view.s / dpr;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = C.ink; g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = view.s < 1;
  const layer = (id) => { const L = M.layers.find((x) => x.id === id); if (L) drawTiles(L, left, top); };
  layer('01');
  // 노선: 꺼진 선을 먼저, 켜진 선을 위에
  g.setTransform(view.s, 0, 0, view.s, -left * view.s, -top * view.s); g.lineCap = g.lineJoin = 'round';
  const w = clamp(zoom * 26, 2, 7) / zoom, ls = lineState();
  g.strokeStyle = C.off; g.lineWidth = w * 0.7; for (const l of ls) g.stroke(l.off);
  g.strokeStyle = C.ink; g.lineWidth = w + 2.5 / zoom; for (const l of ls) g.stroke(l.on);
  g.lineWidth = w; for (const l of ls) { g.strokeStyle = l.c; g.stroke(l.on); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const at = G.sts.map((s) => [(s.x - left) * view.s, (s.y - top) * view.s]), inside = ([x, y]) => x > -20 && y > -20 && x < W + 20 && y < H + 20;
  const r = clamp(zoom * 22, 2, 6) * dpr;
  for (const lit of [false, true]) G.sts.forEach((s, i) => {
    if (i === S.sel || !inside(at[i]) || isOn(s) !== lit) return;
    g.beginPath(); g.arc(at[i][0], at[i][1], r, 0, 7); g.fillStyle = lit ? C.fg : C.off; g.fill(); g.lineWidth = 1.2 * dpr; g.strokeStyle = C.ink; g.stroke();
  });
  layer('03'); if (zoom > 0.055) { layer('04'); layer('06'); }
  const s = G.sts[S.sel];
  if (s) {
    const [x, y] = at[S.sel], R = Math.max(r, 5 * dpr);
    g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = isOn(s) ? C.fg : C.off; g.fill(); g.lineWidth = 1.5 * dpr; g.strokeStyle = C.ink; g.stroke();
    g.beginPath(); g.arc(x, y, R + 5 * dpr, 0, 7); g.lineWidth = 2 * dpr; g.strokeStyle = C.fg; g.stroke();
  }
  names(at);
}
// 역 이름: 오른쪽 위 → 왼쪽 위 → 오른쪽 아래 → 왼쪽 아래로 빈 자리를 찾고, 없으면 뺀다. 고른 역은 늘 보인다
function names(at) {
  const zoom = view.s / dpr, keep = new Set(PICKS[S.city]), close = zoom >= 0.11, used = chipBoxes(), w = W / dpr, h = H / dpr;
  const hit = (a) => used.some((b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]);
  const rank = (i) => (i === S.sel ? 0 : keep.has(G.sts[i].name) ? 1 : 2);
  const list = G.sts.map((_, i) => i).filter((i) => { const x = at[i][0] / dpr, y = at[i][1] / dpr; return (rank(i) < 2 || close) && x > -80 && y > -10 && x < w + 80 && y < h + 20; }).sort((a, b) => rank(a) - rank(b) || G.sts[b].rows.size - G.sts[a].rows.size);
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineJoin = 'round'; g.textBaseline = 'alphabetic'; shown = 0;
  for (const i of list) {
    const s = G.sts[i], on = i === S.sel, text = nameKo(s.name) || s.name, size = on ? 14 : 12; g.font = (on ? 700 : 500) + ' ' + size + 'px Pretendard, sans-serif';
    const tw = g.measureText(text).width, x = at[i][0] / dpr, y = at[i][1] / dpr, gap = on ? 15 : 9;
    const spots = [[x + gap, y - 5], [x - gap - tw, y - 5], [x + gap, y + 15], [x - gap - tw, y + 15]];
    const p = spots.find(([l, b]) => !hit([l - 3, b - size, l + tw + 3, b + 4])) || (on ? spots[0] : null); if (!p) continue;
    used.push([p[0] - 3, p[1] - size, p[0] + tw + 3, p[1] + 4]); shown++;
    g.lineWidth = on ? 5 : 4; g.strokeStyle = 'rgba(5,7,13,.9)'; g.strokeText(text, p[0], p[1]); g.fillStyle = on || isOn(s) ? C.fg : C.fg3; g.fillText(text, p[0], p[1]);
  }
}
let shown = 0;

// ---------- 고르기 ----------
function pick(i, zoom, mark) {
  S.sel = i; S.st = G.sts[i].name; S.mark = mark || null;
  const s = G.sts[i], to = mark ? G.px(mark[2], mark[1]) : [s.x, s.y];
  // 아래 버튼·시간 막대에 가리지 않게, 남는 자리 가운데로 맞춘다
  const z = zoom ? zoom * dpr : view.s;
  flyTo(to[0], to[1] + document.querySelector('.dock').offsetHeight * dpr / 2 / z, z); card(); chips();
  try { const u = new URL(location.href); u.searchParams.set('city', S.city); u.searchParams.set('st', S.st); history.replaceState(history.state, '', u); } catch (e) { /* 주소를 못 바꿔도 화면은 그대로 */ }
}
const byName = (n) => G.sts.findIndex((s) => s.name === n);
function pickMark(m) {
  let b = -1, bd = Infinity; G.sts.forEach((s, i) => { const d = G.dist(s, { lat: m[1], lon: m[2] }); if (d < bd) { bd = d; b = i; } });
  pick(b, 0.6, [m[0], m[1], m[2], bd]);
}
// 도시·요일: 버튼은 한 번만 만들고, 흰 표시(.segs-ind)가 고른 버튼으로 미끄러진다 (앱의 거리·장소 탭과 같은 모양)
function segs(id, key, list, cur) {
  const g = $(id);
  if (!g.children.length) g.innerHTML = '<i class="segs-ind" aria-hidden="true"></i>' + list.map(([n, v]) => '<button type="button" data-' + key + '="' + v + '">' + n + '</button>').join('');
  for (const b of g.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset[key] === String(cur));
  const b = g.querySelector('[aria-pressed="true"]'), i = g.firstElementChild;
  i.style.width = b.offsetWidth + 'px'; i.style.transform = 'translateX(' + b.offsetLeft + 'px)';
}
function chips() {
  segs('cities', 'c', CITIES.map(([id, n]) => [n, id]), S.city); segs('days', 'd', DAYS, S.day);
  $('picks').innerHTML = PICKS[S.city].map((n) => '<button type="button" data-n="' + esc(n) + '" aria-pressed="' + (!S.mark && n === S.st) + '">' + esc(nameKo(n) || n) + '</button>').join('');
  $('marks').innerHTML = MARKS[S.city].map((m, i) => '<button type="button" data-m="' + i + '" aria-pressed="' + !!(S.mark && S.mark[0] === m[0]) + '">' + esc(m[0]) + '</button>').join('');
}

// ---------- 오른쪽 카드 ----------
const left = (m) => { const d = Math.max(0, Math.ceil(m - S.t)); return d >= 60 ? Math.floor(d / 60) + '시간 ' + (d % 60 ? d % 60 + '분' : '') : d + '분'; };
function card() {
  const s = G.sts[S.sel], day = S.day ? DAYS[S.day][0] + '요일' : '평일';
  let o = '<div class="kicker">(05) 해외도시</div><h1 class="mega">이 역 막차는 몇 시?</h1><p class="lead">' + (S.mark ? esc(S.mark[0]) + '에서 가장 가까운 역 · 직선 ' + (S.mark[3] < 1000 ? Math.round(S.mark[3] / 10) * 10 + 'm' : (S.mark[3] / 1000).toFixed(1) + 'km') : esc(cityName()) + ' · ' + day + ' 예정 시간표') + '</p>';
  if (!s) { $('card').innerHTML = o + '<p class="empty">지도에서 역을 누르거나 역 이름을 찾아 보세요.</p>' + foot(); return; }
  const rows = [...s.rows.values()].map((r) => ({ line: r.line, t: r.t[S.day], night: nightLine(r.line), c: ink((G.lineOf.get(r.line) || {}).color || C.fg2) })).sort((a, b) => a.night - b.night || (a.t == null) - (b.t == null) || a.t - b.t);
  const run = rows.filter((r) => !r.night && r.t != null), nights = rows.filter((r) => r.night).length, k = nameKo(s.name);
  o += '<h2>' + esc(k || s.name) + (k ? '<small>' + esc(s.name) + '</small>' : '') + '</h2>';
  if (nights === rows.length) o += '<p class="big">이 역 막차<b class="night">밤새 다녀요</b></p>';
  else if (nights) o += '<p class="big">이 역 막차<b class="night">밤새 다니는 노선 ' + nights + '개</b></p>';
  else if (run.length) { const last = Math.max(...run.map((r) => r.t)); o += '<p class="big">이 역 마지막 열차<b class="num">' + hhmm(last) + '</b></p><p class="left' + (last < S.t ? ' gone' : '') + '">' + (last < S.t ? '끊겼어요' : left(last) + ' 남음') + '</p>'; }
  else o += '<p class="big">이 요일에는 다니는 열차가 없어요</p>';
  o += '<ul class="rows">' + rows.map((r) => { const gone = !r.night && r.t != null && r.t < S.t; return '<li' + (gone ? ' class="gone"' : '') + '><span class="badge" style="background:' + r.c + '">' + esc(S.city === 'tokyo' ? lineName(r.line).slice(0, 1) : r.line) + '</span><span class="nm">' + esc(lineName(r.line)) + '</span>' +
    (r.night ? '<span class="tm">밤새 운행</span>' : r.t == null ? '<span class="tm none">운행 없음</span>' : '<span class="tm num">' + hhmm(r.t) + '</span>') + '</li>'; }).join('') + '</ul>';
  $('card').innerHTML = o + foot();
}
const ABOUT = () => (G.c.about || '').split(/(?<=\.)\s+/).filter((x) => !/json/.test(x)).join(' ');   // 파일 이름이 적힌 문장은 화면에 안 쓴다
const foot = () => '<p class="note">노선별로 이 역을 떠나는 <b>마지막 예정 열차</b> 시각이에요(방향 중 가장 늦은 것). 목적지까지 가는 막차는 아니에요. 지도의 선은 가장 가까운 역의 막차가 지나면 꺼져요.' +
  (ABOUT() ? '<br>' + esc(ABOUT()) : '') + '<br>출처: ' + esc(G.c.credit || '') + (S.city === 'tokyo' ? '<br>교통사업자가 제공한 자료를 바탕으로 했지만 정확·완전하다고 보장되지 않아요. 교통사업자에게 문의하지 마시고 <a href="https://github.com/Hyun2l/snu_visual/issues" target="_blank" rel="noopener">여기</a>로 알려 주세요.' : '') + '<br>지도: © OpenStreetMap contributors</p>';

// ---------- 시계 ----------
function clock() {
  const all = G.sts.filter(runs), on = all.filter(isOn).length;
  $('clock').textContent = hhmm(S.t);
  $('pct').textContent = (on && on < all.length ? clamp(Math.round(on / all.length * 100), 1, 99) : on ? 100 : 0) + '%'; $('cnt').textContent = on + ' / ' + all.length + '역';
  $('range').value = Math.floor(S.t); $('range').setAttribute('aria-valuetext', hhmm(S.t));
}
const playLabel = () => { $('play').firstElementChild.className = S.play ? 'pz' : 'pl'; $('play').setAttribute('aria-label', S.play ? '멈추기' : '재생'); };
let prev = 0;
function tick(now) {
  const dt = Math.min(100, now - prev); prev = now;
  if (S.play && G) {
    const was = Math.floor(S.t);
    if (S.t >= T1) { S.hold += dt; if (S.hold > HOLD) { S.t = T0; S.hold = 0; } } else S.t = Math.min(T1, S.t + dt / 1000 * SPEED);
    if (Math.floor(S.t) !== was) { clock(); card(); draw(); }
  }
  requestAnimationFrame(tick);
}

// ---------- 도시 열기 ----------
async function open() {
  const id = S.city, n = ++ready, dir = '../megamap-world/tiles/' + TILES[id] + '/v1/';
  const m = await (await fetch(dir + 'tiles.json')).json(); if (n !== ready) return;   // 그사이 다른 도시를 골랐다
  base = dir; M = m; empty = Object.fromEntries(m.layers.map((L) => [L.id, L.levels.map((lv) => new Set(lv.empty))]));
  G = built[id] || (built[id] = build(id, m)); linesKey = ''; S.sel = -1; S.mark = null;
  let i = byName(S.st); if (i < 0) i = byName(PICKS[id][0]);
  cv.setAttribute('aria-label', cityName() + ' 막차 지도. 역을 누르면 막차가 나와요. 끌어서 움직이고 더하기·빼기로 확대·축소, 화살표로 이동, 0은 도시 전체.');
  chips(); resize(); view.s = 0.1 * dpr; view.x = G.sts[i].x; view.y = G.sts[i].y; limit(); clock(); pick(i, 0.2);
}
const whole = () => flyTo(M.width / 2, M.height / 2, Math.min(W / M.width, H / M.height));
const fail = () => { $('card').innerHTML = '<p class="empty">지도 자료를 불러오지 못했어요. 새로고침해 주세요.</p>'; };

// ---------- 누르기 ----------
const on = (id, sel, fn) => $(id).addEventListener('click', (e) => { const b = e.target.closest(sel); if (b) fn(b.dataset); });
on('cities', 'button', (d) => { if (d.c === S.city) return; S.city = d.c; S.st = null; chips(); open().catch(fail); });
on('days', 'button', (d) => { S.day = +d.d; linesKey = ''; chips(); clock(); card(); draw(); });
on('picks', 'button', (d) => pick(byName(d.n), 0.2));
on('marks', 'button', (d) => pickMark(MARKS[S.city][+d.m]));
$('play').onclick = () => { S.play = !S.play; S.hold = 0; if (S.play && S.t >= T1) S.t = T0; playLabel(); clock(); card(); draw(); };
$('range').min = T0; $('range').max = T1; $('range').oninput = (e) => { S.t = +e.target.value; S.play = false; S.hold = 0; playLabel(); clock(); card(); draw(); };
$('q').addEventListener('input', () => {
  const bare = (t) => t.toLowerCase().replace(/\s+/g, ''), q = bare($('q').value), ul = $('hits'); if (!q || !G) { ul.hidden = true; return; }
  const hits = G.sts.map((s, i) => [s, i]).filter(([s]) => bare(s.name).includes(q) || bare(nameKo(s.name)).includes(q)).slice(0, 12);
  ul.innerHTML = hits.length ? hits.map(([s, i]) => { const k = nameKo(s.name); return '<li><button type="button" data-i="' + i + '">' + esc(k || s.name) + '<small>' + esc(k && hits.every(([o]) => o === s || o.name !== s.name) ? s.name : (k ? s.name + ' · ' : '') + [...s.rows.keys()].map(lineName).join(' · ')) + '</small></button></li>'; }).join('') : '<li><button type="button" disabled>맞는 역 없음</button></li>';
  ul.hidden = false;
});
on('hits', 'button[data-i]', (d) => { $('hits').hidden = true; $('q').value = ''; pick(+d.i, 0.2); });
$('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = $('hits').querySelector('button[data-i]'); if (b && !$('hits').hidden) b.click(); } if (e.key === 'Escape') $('hits').hidden = true; });

// ---------- 끌기 · 두 손가락 · 휠 ----------
function zoomAt(f, sx, sy) { fly++; const mx = view.x + (sx - W / 2) / view.s, my = view.y + (sy - H / 2) / view.s; view.s = clamp(view.s * f, minS, 3 * dpr); view.x = mx - (sx - W / 2) / view.s; view.y = my - (sy - H / 2) / view.s; limit(); draw(); }
// 지도에 그려진 랜드마크 그림을 눌렀는지 (그림은 자리 위로 서 있다)
const markAt = (x, y) => { if (view.s / dpr < 0.15) return null; const mx = view.x + (x - W / 2) / view.s, my = view.y + (y - H / 2) / view.s; let b = null, bd = Infinity;
  for (const m of MARKS[S.city]) { const [px, py] = G.px(m[2], m[1]), dx = Math.abs(mx - px), dy = py - my; if (dx < 60 && dy > -30 && dy < 130 && dx + Math.abs(dy) < bd) { bd = dx + Math.abs(dy); b = m; } } return b; };
const nearest = (x, y, r = 24) => { let b = -1, bd = r * dpr; G.sts.forEach((s, i) => { const d = Math.hypot((s.x - view.x) * view.s + W / 2 - x, (s.y - view.y) * view.s + H / 2 - y); if (d < bd) { bd = d; b = i; } }); return b; };
const pts = new Map(); let last = null, moved = 0;
cv.addEventListener('pointerdown', (e) => { if (!G) return; fly++; cv.setPointerCapture(e.pointerId); if (!pts.size) moved = 0; else moved = 99; pts.set(e.pointerId, [e.offsetX * dpr, e.offsetY * dpr]); last = null; });
cv.addEventListener('pointermove', (e) => {
  if (!G) return; const q = [e.offsetX * dpr, e.offsetY * dpr];
  if (!pts.has(e.pointerId)) { cv.style.cursor = nearest(q[0], q[1]) >= 0 || markAt(q[0], q[1]) ? 'pointer' : 'grab'; return; }
  const o = pts.get(e.pointerId); moved += Math.hypot(q[0] - o[0], q[1] - o[1]) / dpr; pts.set(e.pointerId, q); if (moved < 6) return;
  const p = [...pts.values()], cx = p.reduce((a, b) => a + b[0], 0) / p.length, cy = p.reduce((a, b) => a + b[1], 0) / p.length, d = p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0;
  if (last && last.n === p.length) { view.x -= (cx - last.cx) / view.s; view.y -= (cy - last.cy) / view.s; if (d && last.d) zoomAt(d / last.d, cx, cy); else { limit(); draw(); } }
  last = { cx, cy, d, n: p.length };
});
cv.addEventListener('pointerup', (e) => { const had = pts.delete(e.pointerId); last = null; if (!had || !G || pts.size || moved >= 6) return; const x = e.offsetX * dpr, y = e.offsetY * dpr, i = nearest(x, y, 12), m = i < 0 && markAt(x, y), j = i < 0 && !m ? nearest(x, y) : i; if (m) pickMark(m); else if (j >= 0) pick(j); });
cv.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); last = null; });
cv.addEventListener('wheel', (e) => { if (!G) return; e.preventDefault(); zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.offsetX * dpr, e.offsetY * dpr); }, { passive: false });
$('zin').onclick = () => G && zoomAt(1.6, W / 2, H / 2); $('zout').onclick = () => G && zoomAt(1 / 1.6, W / 2, H / 2); $('zall').onclick = () => G && whole();
cv.addEventListener('keydown', (e) => {
  if (!G) return; const k = e.key, st = 120 * dpr / view.s;
  if (k === '+' || k === '=') zoomAt(1.5, W / 2, H / 2); else if (k === '-') zoomAt(1 / 1.5, W / 2, H / 2); else if (k === '0') whole();
  else if (k.startsWith('Arrow')) { fly++; view.x += k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0; view.y += k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0; limit(); draw(); } else return;
  e.preventDefault();
});
new ResizeObserver(resize).observe(cv);
if (document.fonts) document.fonts.addEventListener('loadingdone', draw);

playLabel(); chips();
// no-cache: 자료만 바뀌어도 브라우저에 남은 옛 자료를 쓰지 않게 매번 바뀌었는지 물어본다 (그대로면 다시 받지 않는다)
fetch('../../data/international/metro.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => { DATA = d; return open(); }).then(() => requestAnimationFrame((t) => { prev = t; tick(t); })).catch(fail);
window.worldStation = { S, view, get G() { return G; }, get shown() { return shown; } };   // 시험용
})();
