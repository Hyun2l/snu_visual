// 도시 막차 비교: 원형 막차 지도(index.html?embed=1)를 최대 세 개 나란히 + 시간대별 유지율 곡선.
//   - 위 버튼으로 도시를 켜고 끄면 지도와 곡선이 같이 나타나고 사라진다 (한 번에 최대 3개).
//   - 아래 시계 하나(공통 타임라인)로 모든 도시가 같은 시각에 같이 움직인다.
//   - 눈금은 원형 지도와 똑같이 22:00~02:30, 원 크기도 모두 같다 → 바로 비교.
// 자료: data/international/radial_rays.json (평일). 서울 노선 색은 js/data.js 의 MAP.
(() => {
  // ---- 1. 고정값 (radial.js 와 같은 값) -----------------------------------
  const T0 = 22 * 60, T1 = 26 * 60 + 30;   // 원형 지도와 같은 22:00~02:30
  const MAX = 3;     // 한 번에 나란히 놓는 도시 수 (지도가 잘 보이게)
  const START = ['seoul', 'nyc', 'london'];
  // color = 유지율 곡선에서 도시를 구별하는 대표색 (곡선·이름표·카드 이름 앞 점에만 씀)
  const CITIES = [
    { id: 'seoul', ko: '서울', center: '서울시청', color: '#4DA3FF' }, // 서울 = 파랑
    { id: 'tokyo', ko: '도쿄', center: '도쿄역', color: '#F06C9B' }, // 도쿄 = 벚꽃 분홍
    { id: 'nyc', ko: '뉴욕', center: '타임스스퀘어', color: '#F5C04A' }, // 뉴욕 = 택시 노랑
    { id: 'london', ko: '런던', center: '채링크로스', color: '#9D8CFF' }, // 런던 = 보라
    { id: 'paris', ko: '파리', center: '노트르담', color: '#4FD1B0' }, // 파리 = 청록
    // 지방 4개 도시 = 서울과 같은 파랑 계열 (국내는 파랑, 해외는 다른 색으로 한눈에 갈리게)
    { id: 'busan', ko: '부산', center: '부산시청', color: '#8CC8FF' },
    { id: 'daegu', ko: '대구', center: '대구시청', color: '#5C7CFA' },
    { id: 'gwangju', ko: '광주', center: '광주시청', color: '#B4C6FF' },
    { id: 'daejeon', ko: '대전', center: '대전시청', color: '#3A63C9' },
  ];
  const OFF = '#252C3C'; // 꺼진 노선 색
  const css = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const C = { ink: css('--ink'), bg1: css('--bg-1'), line: css('--line'), line2: css('--line-2'), fg: css('--fg'), fg2: css('--fg-2'), fg3: css('--fg-3'), fg4: css('--fg-4'), bad: css('--bad') };
  const NUM = "'Zalando Sans Expanded', Pretendard, sans-serif";
  const $ = (id) => document.getElementById(id);

  // ---- 2. 상태 (주소창에 저장: ?cities=seoul,tokyo&t=1440) ----------------
  const q = new URLSearchParams(location.search);
  // 버스 막차 비교: ?mode=bus (자료 data/international/radial_bus.json, 서울과 해외 4개 도시)
  // 지하철+버스: ?mode=all (두 자료를 한 원에 그리고, 비율은 지하철 막차와 버스 노선을 모두 더해 계산)
  const BUS = q.get('mode') === 'bus', ALL = q.get('mode') === 'all', MODE = ALL ? 'all' : BUS ? 'bus' : 'train';
  if (BUS || ALL) CITIES.splice(5); // 지방 도시는 정류장별 버스 막차 자료가 없다
  const ids = CITIES.map((c) => c.id);
  const asked = (q.get('cities') || '').split(',').filter((x) => ids.includes(x));
  const st = {
    on: new Set((asked.length || q.get('cities') === '' ? asked : START).slice(0, MAX)), // 지방 도시만 고른 채 버스로 넘어오면 처음 도시로
    t: Math.min(T1, Math.max(T0, +(q.get('t') || T0))),
    playing: false,
    basis: BUS && q.get('basis') === 'all' ? 'all' : 'core', // 버스 곡선 기준: 도심 노선 / 지도 전체 정류장
    hot: null, // 마우스를 올린 도시 (곡선을 진하게)
  };
  let raw = null, rawBus = null; // 지하철 자료 / 버스 자료
  const data = {};

  // ---- 3. 자료 준비 (radial.js 와 같은 규칙) -------------------------------
  function lineInfo(city, line) {
    if (BUS || ALL) return {}; // 버스 선 색은 원형 지도(radial.js)가 막차 시간대로 정한다
    if (city === 'seoul') { const l = MAP.lines.find((x) => x.id === line); return { color: l?.c || raw.cities.seoul.lines?.[line] || C.fg4 }; }
    return { color: raw.cities[city].lines[line] || C.fg4 };
  }
  function spread(list) {
    const n = list.length; if (n < 2) return;
    const gap = Math.min(0.11, (Math.PI * 2) / n * 0.92);
    list.sort((p, q) => p.a - q.a); list.forEach((r) => { r.da = r.a; });
    for (let it = 0; it < 200; it++) {
      let moved = false;
      for (let i = 0; i < n; i++) {
        const p = list[i], q = list[(i + 1) % n];
        let d = q.da - p.da; if (i === n - 1) d += Math.PI * 2;
        if (d < gap) { const m = (gap - d) / 2; p.da -= m; q.da += m; moved = true; }
      }
      if (!moved) break;
    }
  }
  function prep(city) {
    if (data[city]) return data[city];
    const parts = [[BUS ? null : raw, false], [BUS || ALL ? rawBus : null, true]].filter(([j]) => j?.cities[city]).map(([j, bus]) => ({ ...j.cities[city], bus }));
    if (parts.length < (ALL ? 2 : 1)) return null;
    const rays = parts.flatMap((c) => c.days[0].filter((r) => r.tin >= T0).map((r) => ({ ...r, ...lineInfo(city, r.line), bus: c.bus, h24: false })));
    const h24 = parts.flatMap((c) => c.h24[0].map((r) => ({ ...r, ...lineInfo(city, r.line), bus: c.bus, h24: true, tin: Infinity })));
    const all = [...rays, ...h24];
    spread(all);
    const tins = all.map((r) => r.tin).sort((a, b) => a - b);
    return (data[city] = { all, tins, half: tins[Math.floor(tins.length / 2)], early: parts.at(-1).early || 0, stops: parts.at(-1).stops });
  }
  const MODEQ = MODE === 'train' ? '' : `mode=${MODE}&`;
  const alive = (r, t) => r.h24 || t < r.tin;
  const share = (d, t) => d.tins.filter((x) => x > t).length / d.tins.length; // 시각 t 에 남은 비율
  // 곡선에 쓸 값: 점 목록 [시각, 비율]. 도심 노선은 하나 끊길 때마다 계단, 정류장은 5분마다
  function curveOf(d) {
    const out = [];
    if (st.basis === 'all') d.stops.share.forEach((v, i) => out.push([d.stops.from + i * d.stops.step, v]));
    else { out.push([T0, 1]); d.tins.forEach((x, i) => { if (x <= T1) out.push([x, (d.tins.length - i - 1) / d.tins.length]); }); }
    return out;
  }
  const valueAt = (d, t) => st.basis === 'all' ? d.stops.share[Math.min(d.stops.share.length - 1, Math.floor((t - d.stops.from) / d.stops.step))] : share(d, t);
  const halfOf = (d) => st.basis === 'all' ? (curveOf(d).find(([, v]) => v < 0.5) || [Infinity])[0] : d.half;
  // 흔들리지 않는 숫자: 글자마다 폭이 같은 칸에 넣고, 가장 긴 값(max, 예: '100%')보다 짧으면 앞을 안 보이는 글자로 채운다
  const cell = (ch, off) => { const tag = /\d/.test(ch) ? 'i' : 'u'; return `<${tag}${off ? ' class="off"' : ''}>${ch}</${tag}>`; }; // .off = 자리만 차지하고 안 보임
  const cells = (text, max = text) => `<span class="cells">${[...max.slice(0, Math.max(0, max.length - text.length))].map((ch) => cell(ch, true)).join('')}${[...text].map((ch) => cell(ch)).join('')}</span>`;
  const hhmm = (t) => { const m = Math.round(t) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

  // ---- 4. 도시 고르기 버튼 + 카드 -----------------------------------------
  function chips() {
    $('cities').innerHTML = CITIES.map((c) => {
      const on = st.on.has(c.id), full = !on && st.on.size >= MAX; // 세 개를 골랐으면 나머지는 잠깐 잠금
      return `<button data-city="${c.id}" aria-pressed="${on}"${full ? ' disabled title="최대 3개까지 골라요. 하나를 먼저 빼 주세요"' : ''}><span class="box" aria-hidden="true">${on ? '✓' : ''}</span>${c.ko}</button>`;
    }).join('');
  }
  function cards() {
    const list = CITIES.filter((c) => st.on.has(c.id));
    const grid = $('grid');
    if (!list.length) { grid.innerHTML = '<p class="empty">위에서 도시를 하나 이상 골라 주세요</p>'; grid.style.gridTemplateColumns = ''; return; }
    grid.innerHTML = list.map((c) => `<article class="card" data-city="${c.id}">
      <div class="name"><b><i class="dot" style="background:${c.color}"></i>${c.ko}</b><span>${c.center}</span><a class="open" href="index.html?${MODEQ}city=${c.id}">크게 보기</a></div>
      <iframe src="index.html?embed=1&${MODEQ}city=${c.id}&t=${Math.round(st.t)}" title="${c.ko} 막차 원형 지도" loading="eager"></iframe>
      <div class="pct num"></div>
      <p class="sub"></p>
    </article>`).join('');
    layout();
    for (const fr of grid.querySelectorAll('iframe')) fr.addEventListener('load', () => fr.contentWindow.postMessage({ type: 'radial-t', t: st.t }, location.origin));
  }
  // 한 줄 칸 수: 큰 화면은 고른 도시 모두, 중간 화면 3개, 휴대폰 2개
  function layout() {
    const n = st.on.size, w = innerWidth;
    const cols = Math.max(1, Math.min(n, w < 760 ? 1 : MAX)); // 휴대폰은 한 줄에 하나씩 크게
    $('grid').style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    refit = true;
  }
  // 버스: 원형 지도 높이를 줄여 '버스 반영률' 까지 스크롤 없이 한 화면(아래 시계 위)에 들어오게 한다. 휴대폰은 세로로 쌓이니 그대로 둔다
  let refit = true;
  function fit() {
    const maps = [...document.querySelectorAll('.card iframe')], cover = $('cover');
    if (!refit || !maps.length || cover.hidden) return;
    refit = false;
    const wide = innerWidth >= 760;
    $('grid').classList.toggle('fit', wide);
    if (!wide) return;
    const rest = cover.getBoundingClientRect().bottom + scrollY - maps[0].offsetHeight; // 지도를 뺀 나머지 높이
    const room = document.querySelector('.player').getBoundingClientRect().top - 12 - rest;
    $('grid').style.setProperty('--map', `${Math.round(Math.max(280, Math.min(640, room)))}px`);
  }

  // ---- 6. 유지율 곡선 (SVG) -----------------------------------------------
  const SVGNS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, text) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  let chartGeo = null;
  function chart() {
    const svg = $('chart'); svg.innerHTML = '';
    const W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
    const m = { l: 40, r: 16, t: 10, b: 24 };
    const X = (t) => m.l + (W - m.l - m.r) * (t - T0) / (T1 - T0);
    const Y = (v) => m.t + (H - m.t - m.b) * (1 - v);
    chartGeo = { X, m, W };
    // 눈금: 세로는 한 시간마다, 가로는 0·50·100%
    for (let t = T0; t <= T1; t += 60) {
      svg.append(el('line', { x1: X(t), x2: X(t), y1: m.t, y2: H - m.b, stroke: C.line, 'stroke-width': 1 }));
      svg.append(el('text', { x: X(t), y: H - 6, fill: C.fg4, 'font-size': 11, 'font-family': NUM, 'text-anchor': 'middle' }, hhmm(t)));
    }
    for (const v of [0, 0.5, 1]) {
      svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0.5 ? C.line2 : C.line, 'stroke-width': 1, ...(v === 0.5 && { 'stroke-dasharray': '4 4' }) }));
      svg.append(el('text', { x: m.l - 8, y: Y(v) + 4, fill: C.fg4, 'font-size': 11, 'font-family': NUM, 'text-anchor': 'end' }, `${v * 100}%`));
    }
    // 곡선 (계단 모양: 막차가 하나 끊길 때마다 한 칸 내려감)
    const list = CITIES.filter((c) => prep(c.id)); // 곡선은 고른 도시와 상관없이 모든 도시 (지방 4개 포함)
    const labels = [];
    for (const c of list) {
      const pts = curveOf(prep(c.id)), half = halfOf(prep(c.id)), end = pts[pts.length - 1][1];
      let path = `M${X(T0)},${Y(pts[0][1])}`;
      for (const [x, v] of pts) path += `H${X(x)}V${Y(v)}`;
      path += `H${X(T1)}`;
      const hot = st.hot === c.id, dim = st.hot && !hot;
      svg.append(el('path', { d: path, fill: 'none', stroke: c.color, 'stroke-opacity': dim ? 0.25 : 1, 'stroke-width': hot ? 2.5 : 1.5, 'stroke-linejoin': 'round', 'data-city': c.id, class: 'cv' }));
      // 이름표: 절반 선을 지나는 곳 (24시간이 절반 넘는 뉴욕은 오른쪽 끝)
      if (half === Infinity) labels.push({ c, x: X(T1) - 4, y: Y(end) - 8, anchor: 'end', text: `${c.ko} · 밤새 운행`, hot, dim });
      else labels.push({ c, x: X(half), y: Y(0.5), anchor: 'start', text: `${c.ko} ${hhmm(half)}`, hot, dim, cut: true });
    }
    // 절반 선 이름표: 곡선이 지나가지 않는 왼쪽 아래 빈 곳에 놓고, 가까운 이름표끼리는 한 줄씩 아래로 쌓기
    let prevX = -Infinity, level = 0;
    labels.filter((l) => l.cut).sort((a, b) => a.x - b.x).forEach((l) => {
      svg.append(el('circle', { cx: l.x, cy: l.y, r: 3.5, fill: l.c.color, 'fill-opacity': l.dim ? 0.25 : 1 }));
      level = l.x - prevX < 100 ? level + 1 : 0; prevX = l.x;
      l.anchor = 'end'; l.x -= 8; l.y += 18 + level * 16;
    });
    for (const l of labels) { // 글자 둘레에 배경색 테두리를 둘러 선 위에서도 읽히게
      svg.append(el('text', { x: l.x, y: l.y, fill: l.c.color, 'fill-opacity': l.dim ? 0.35 : 1, stroke: C.bg1, 'stroke-width': 4, 'stroke-linejoin': 'round', 'paint-order': 'stroke', 'font-size': 12, 'font-weight': 700, 'text-anchor': l.anchor, 'data-city': l.c.id }, l.text));
    }
    // 범례: 도시 이름 + 대표색 (누르면 그 도시 진하게)
    $('legend').innerHTML = list.map((c) => {
      const d = prep(c.id);
      return `<button data-city="${c.id}" aria-pressed="${st.hot === c.id}"><i class="dot" style="background:${c.color}"></i>${c.ko} <span class="num">${cells(`${Math.round(valueAt(d, st.t) * 100)}%`, '100%')}</span></button>`;
    }).join('');
    // 지금 시각: 세로 빨간 선 + 도시마다 점
    const g = el('g', { id: 'now' }); svg.append(g);
    nowMark();
  }
  function nowMark() {
    const g = document.getElementById('now'); if (!g || !chartGeo) return;
    const svg = $('chart'), H = svg.clientHeight, { X, m } = chartGeo;
    const Y = (v) => m.t + (H - m.t - m.b) * (1 - v);
    g.innerHTML = '';
    for (const b of document.querySelectorAll('#legend button')) { // 범례 옆 숫자 = 지금 시각 유지율
      const d = prep(b.dataset.city); if (d) b.querySelector('.num').innerHTML = cells(`${Math.round(valueAt(d, st.t) * 100)}%`, '100%');
    }
    g.append(el('line', { x1: X(st.t), x2: X(st.t), y1: m.t, y2: H - m.b, stroke: C.bad, 'stroke-width': 1.5 }));
    for (const c of CITIES) {
      const d = prep(c.id); if (!d) continue;
      g.append(el('circle', { cx: X(st.t), cy: Y(valueAt(d, st.t)), r: st.hot === c.id ? 5 : 4, fill: c.color, stroke: C.ink, 'stroke-width': 1.5 }));
    }
  }

  // ---- 7. 한 번에 다시 그리기 ---------------------------------------------
  // 위 시계가 화면 맨 위에 붙으면(=아래로 내림) 큰 시계 대신 재생판의 작은 시계를 보여 준다
  const nowBox = document.querySelector('.now');
  const onScroll = () => document.body.classList.toggle('stuck', nowBox.getBoundingClientRect().top < 1);
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll); onScroll();
  let raf = 0;
  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };
  function render() {
    raf = 0;
    $('clock').innerHTML = cells(hhmm(st.t));
    $('pclock').textContent = hhmm(st.t);
    $('slider').value = st.t;
    for (const card of document.querySelectorAll('.card')) {
      const id = card.dataset.city, d = prep(id);
      card.classList.toggle('hot', st.hot === id);
      const fr = card.querySelector('iframe');           // 안의 원형 지도에 같은 시각 알려 주기 (공통 타임라인)
      fr.contentWindow?.postMessage({ type: 'radial-t', t: st.t }, location.origin);
      card.querySelector('.open').href = `index.html?${MODEQ}city=${id}&t=${Math.round(st.t)}`;
      if (!d) { card.querySelector('.pct').textContent = ''; continue; }
      const n = d.all.length, on = d.all.filter((r) => alive(r, st.t)).length;
      card.querySelector('.pct').innerHTML = cells(`${Math.round(on / n * 100)}%`, '100%');
      card.querySelector('.sub').innerHTML = `${ALL ? '도심에서 탈 수 있는 지하철·버스' : BUS ? '도심에서 탈 수 있는 버스' : '탈 수 있는 막차'} <b class="num">${cells(String(on), String(n))}</b> / <span class="num">${n}</span><br>`
        + (ALL ? [['지하철', false], ['버스', true]].map(([ko, bus]) => { // 합친 비율 아래에 따로 센 비율도 함께
          const part = d.all.filter((r) => r.bus === bus), left = part.filter((r) => alive(r, st.t)).length;
          return `<span class="part">${ko} <b class="num">${cells(`${Math.round(left / part.length * 100)}%`, '100%')}</b> <span class="num">${cells(`(${left}`, `(${part.length}`)}/${part.length})</span></span>`;
        }).join(' · ') + '<br>' : '')
        + (d.half === Infinity ? '절반 넘게 밤새 운행' : `절반이 끊기는 시각 <span class="num">${hhmm(d.half)}</span>`)
        + (BUS && d.early ? ` · <span class="num">22</span>시 전에 이미 끊긴 노선 <span class="num">${d.early}</span>` : '');
    }
    nowMark();
    fit();
  }
  function url() {
    const p = new URLSearchParams({ ...(MODE !== 'train' && { mode: MODE }), ...(st.basis === 'all' && { basis: 'all' }), cities: [...st.on].join(','), t: Math.round(st.t) });
    history.replaceState(null, '', `?${p}`);
    for (const a of document.querySelectorAll('.mode a')) { // 지하철 ↔ 버스 ↔ 합쳐 보기로 바꿔도 고른 도시는 그대로
      const m = a.dataset.mode; a.href = `compare.html?${m === 'train' ? '' : `mode=${m}&`}cities=${[...st.on].join(',')}`;
    }
  }
  function all() { chips(); cards(); chart(); draw(); url(); }

  // 버스 반영률: 도시마다 비율과 빠진 이유 (자료 파일의 cover)
  function covers() {
    $('cover').hidden = false;
    $('coverList').innerHTML = CITIES.map((c) => `<div><dt><i style="background:${c.color}"></i>${c.ko} <b class="num">약 ${rawBus.cover[c.id].pct}%</b></dt><dd>${rawBus.cover[c.id].why}</dd></div>`).join('');
  }
  // 지하철·버스에 따라 바뀌는 글
  function texts() {
    document.querySelectorAll('.mode a').forEach((a) => { if (a.dataset.mode === MODE) a.setAttribute('aria-current', 'page'); });
    if (ALL) {
      document.title = '막지노선 · 도시 지하철·버스 막차 비교';
      $('title').textContent = '도시 지하철·버스 막차 비교'; $('titleEn').textContent = 'LAST TRAIN + BUS · CITY COMPARE';
      $('grid').setAttribute('aria-label', '도시별 지하철·버스 막차 원형 지도'); $('back').href = 'index.html?mode=all';
      $('keyAll').hidden = false;
      $('curveNote').textContent = '22:00에 도심에서 탈 수 있던 지하철 막차와 버스 노선을 모두 더해, 아직 남은 비율 (평일) · 점선은 절반(50%) 선 · 이름표는 절반이 끊기는 시각.';
      $('foot').textContent = '굵은 색 선 = 도심에서 나가는 지하철 막차 한 편, 얇은 흰 선 = 도심 2km 안에서 나가는 버스 노선 하나의 막차, 가장 바깥 02:30 고리까지 닿은 선 = 02:30 넘어서도(또는 밤새) 다님. 퍼센트는 지하철 막차 수와 버스 노선 수를 더해 셉니다. 승객 수나 배차 간격은 넣지 않았습니다. '
        + '한계점: 서울 버스는 2025년 3월 자료이고, 도쿄 버스는 자료를 구한 회사만 있어 노선 수가 적습니다. 도쿄 JR·사철, 런던 오버그라운드·엘리자베스선, 파리 RER·트램은 없습니다. 실제 운행이 아니라 예정 시간표입니다. '
        + '출처: 서울 열린데이터광장 · 서울교통공사 · KRIC · 국가교통DB 대중교통 GTFS · 도쿄도 교통국 GTFS (CC BY 4.0) · 공공교통 오픈데이터센터(ODPT) · MTA · NJ TRANSIT · NICE · Bee-Line · Academy · Powered by TfL Open Data · Intalink · Metrobus · Green Line · Carousel · Île-de-France Mobilités';
    }
    if (!BUS) return;
    document.title = '막지노선 · 도시 버스 막차 비교';
    $('title').textContent = '도시 버스 막차 비교'; $('titleEn').textContent = 'LAST BUS · CITY COMPARE';
    $('grid').setAttribute('aria-label', '도시별 버스 막차 원형 지도'); $('back').href = 'index.html?mode=bus';
    $('basis').hidden = false; $('key').hidden = false;
    $('basis').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.basis === st.basis));
    $('curveNote').textContent = st.basis === 'all'
      ? '메가맵 범위 안 모든 버스 정류장 중 아직 버스가 남은 비율 (평일). 지도 범위는 도시마다 조금 다릅니다 · 점선은 절반(50%) 선 · 이름표는 절반 아래로 내려가는 시각.'
      : '22:00에 도심 2km 안에서 탈 수 있던 버스 노선 중 아직 남은 비율 (평일) · 점선은 절반(50%) 선 · 이름표는 절반이 끊기는 시각.';
    $('foot').textContent = '선 하나 = 도심 기준점(서울시청, 도쿄역, 타임스스퀘어, 채링크로스, 노트르담) 2km 안에서 바깥으로 나가는 버스 노선 하나의 막차. 버스는 모두 얇은 흰 선. 가장 바깥 02:30 고리까지 닿은 선 = 02:30 넘어서도(또는 밤새) 다니는 노선. '
      + '한계점: 서울은 2025년 3월 자료(해외는 2026년 12월~2027년 1월)이고 실제보다 이르게 적힌 노선이 있습니다. 도쿄는 자료를 구한 회사만 있어 도심 노선 수가 적습니다. 서울 공항버스는 공항 가는 방향만 세고, 시외버스는 뺐습니다. 실제 운행이 아니라 예정 시간표입니다. '
      + '출처: 국가교통DB 대중교통 GTFS · 도쿄도 교통국 GTFS (CC BY 4.0) · 공공교통 오픈데이터센터(ODPT) · MTA · NJ TRANSIT · NICE · Bee-Line · Academy · Powered by TfL Open Data · Intalink · Metrobus · Green Line · Carousel · Île-de-France Mobilités';
  }
  $('basis').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { st.basis = b.dataset.basis; texts(); chart(); draw(); url(); } });

  // ---- 8. 조작 ------------------------------------------------------------
  $('cities').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const id = b.dataset.city;
    if (st.on.has(id)) st.on.delete(id); else if (st.on.size < MAX) st.on.add(id); else return;
    // 버튼 순서(CITIES)대로 다시 정렬
    st.on = new Set(ids.filter((x) => st.on.has(x)));
    all(); setPlay(true); // 도시를 바꾸면 (멈춰 있었어도) 다시 자동 재생
  });
  $('slider').addEventListener('input', (e) => { st.t = +e.target.value; draw(); url(); });
  // 곡선을 누르거나 끌면 그 시각으로
  const chartEl = $('chart');
  const scrub = (e) => {
    if (!chartGeo) return;
    const b = chartEl.getBoundingClientRect(), { m, W } = chartGeo;
    st.t = Math.round(T0 + (T1 - T0) * Math.min(1, Math.max(0, (e.clientX - b.left - m.l) / (W - m.l - m.r))));
    draw(); url();
  };
  chartEl.addEventListener('pointerdown', (e) => { chartEl.setPointerCapture(e.pointerId); setPlay(false); scrub(e); });
  chartEl.addEventListener('pointermove', (e) => { if (chartEl.hasPointerCapture(e.pointerId)) scrub(e); });
  // 카드나 곡선 위에 마우스를 올리면 그 도시를 진하게
  const setHot = (id) => { if (st.hot === id) return; st.hot = id; chart(); draw(); };
  $('grid').addEventListener('pointerover', (e) => { const c = e.target.closest('.card'); setHot(c ? c.dataset.city : null); });
  $('grid').addEventListener('pointerleave', () => setHot(null));
  chartEl.addEventListener('pointerover', (e) => { const id = e.target.getAttribute?.('data-city'); if (id) setHot(id); });
  chartEl.addEventListener('pointerleave', () => setHot(null));
  $('legend').addEventListener('pointerover', (e) => { const b = e.target.closest('button'); if (b) setHot(b.dataset.city); });
  $('legend').addEventListener('pointerleave', () => setHot(null));

  // 재생 (공통 타임라인: 모든 도시가 같은 시각)

  // 재생 속도 버튼: 기본(×1) = 1초에 75.6분 (22:00~02:30 약 3.6초). ×0.5 느리게, ×2·×4 빠르게
  const BASE = 108 * 0.7, RATES = [0.5, 1, 2, 4];
  let rate = 0.5;   // 화면을 켜면 ×0.5 (천천히)
  function speedChips() {
    $('speed').innerHTML = RATES.map((x) => `<button class="num" data-rate="${x}" aria-pressed="${x === rate}" aria-label="재생 속도 ${x}배">×${x}</button>`).join('');
  }
  $('speed').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { rate = +b.dataset.rate; speedChips(); } });
  speedChips();
  // 자동 재생: 02:30에 닿으면 잠깐(1.2초) 멈춰 보여 준 뒤 22:00부터 다시. 멈춤을 누를 때까지 계속 돈다
  let lastTs = 0, endAt = 0;
  function tick(ts) {
    if (!st.playing) return;
    if (lastTs) st.t = Math.min(T1, st.t + Math.min(ts - lastTs, 100) / 1000 * BASE * rate); // 다른 탭에 갔다 와도 한 번에 건너뛰지 않게
    lastTs = ts; draw();
    if (st.t >= T1) {
      if (!endAt) endAt = ts;
      if (ts - endAt > 1200) { st.t = T0; endAt = 0; lastTs = 0; }
    }
    requestAnimationFrame(tick);
  }
  function setPlay(on) {
    if (on && st.playing) return; // 이미 재생 중이면 그대로
    st.playing = on; lastTs = 0; endAt = 0;
    $('playIcon').textContent = on ? '❚❚' : '▶';
    $('play').setAttribute('aria-label', on ? '멈춤' : '재생');
    if (on) { if (st.t >= T1) st.t = T0; requestAnimationFrame(tick); } else url();
  }
  $('play').addEventListener('click', () => setPlay(!st.playing));
  document.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target.tagName !== 'INPUT') { e.preventDefault(); setPlay(!st.playing); } });
  addEventListener('resize', () => { layout(); chart(); draw(); });

  // ---- 9. 시작 ------------------------------------------------------------
  const AUTO = new URLSearchParams(location.search).get('play') !== '0'; // play=0이면 멈춘 채로 (주소가 바뀌기 전에 먼저 읽기)
  texts(); all();
  Promise.all([document.fonts.load("700 11px 'Zalando Sans Expanded'"), document.fonts.load('700 12px Pretendard')]).catch(() => {}).then(() => { chart(); draw(); });
  Promise.all([
    BUS ? null : fetch('../../data/international/radial_rays.json').then((r) => r.json()),
    BUS || ALL ? fetch('../../data/international/radial_bus.json').then((r) => r.json()) : null,
    BUS || ALL ? null : fetch('../../data/out/regional/radial_rays_regional.json').then((r) => r.json()).catch(() => null), // 지방 4개 도시
  ]).then(([j, b, reg]) => { raw = j; rawBus = b; if (b?.cover) { covers(); refit = true; } if (reg) Object.assign(raw.cities, reg.cities); chart(); draw(); })
    .catch((e) => { console.error(e); });
  if (AUTO) setPlay(true); // 화면을 켜면 바로 재생
  window.compare = { st, draw }; // 시험·발표 녹화용
})();
