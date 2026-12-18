// 다섯 도시 막차 비교: 원형 막차 지도(index.html)를 작게 나란히 + 시간대별 유지율 곡선.
//   - 위 버튼으로 도시를 켜고 끄면 원과 곡선이 같이 나타나고 사라진다.
//   - 아래 시계 하나(공통 타임라인)로 모든 도시가 같은 시각에 같이 움직인다.
//   - 눈금은 원형 지도와 똑같이 22:00~04:00, 원 크기도 모두 같다 → 바로 비교.
// 자료: data/international/radial_rays.json (평일). 서울 노선 색은 js/data.js 의 MAP.
(() => {
  // ---- 1. 고정값 (radial.js 와 같은 값) -----------------------------------
  const T0 = 22 * 60, T1 = 28 * 60;
  const SPEED = 108; // 재생: 1초에 108분 (radial.js 와 같음)
  const CITIES = [
    { id: 'seoul', ko: '서울', center: '서울시청' },
    { id: 'tokyo', ko: '도쿄', center: '도쿄역' },
    { id: 'nyc', ko: '뉴욕', center: '타임스스퀘어' },
    { id: 'london', ko: '런던', center: '채링크로스' },
    { id: 'paris', ko: '파리', center: '노트르담' },
  ];
  const OFF = '#252C3C'; // 꺼진 노선 색
  const css = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const C = { ink: css('--ink'), bg1: css('--bg-1'), line: css('--line'), line2: css('--line-2'), fg: css('--fg'), fg2: css('--fg-2'), fg3: css('--fg-3'), fg4: css('--fg-4'), bad: css('--bad') };
  const NUM = "'Zalando Sans Expanded', Pretendard, sans-serif";
  const $ = (id) => document.getElementById(id);

  // ---- 2. 상태 (주소창에 저장: ?cities=seoul,tokyo&t=1440) ----------------
  const q = new URLSearchParams(location.search);
  const ids = CITIES.map((c) => c.id);
  const st = {
    on: new Set(q.has('cities') ? q.get('cities').split(',').filter((x) => ids.includes(x)) : ids),
    t: Math.min(T1, Math.max(T0, +(q.get('t') || T0))),
    playing: false,
    hot: null, // 마우스를 올린 도시 (곡선을 진하게)
  };
  let raw = null;
  const data = {};

  // ---- 3. 자료 준비 (radial.js 와 같은 규칙) -------------------------------
  function lineInfo(city, line) {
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
    if (data[city] || !raw?.cities[city]) return data[city] || null;
    const c = raw.cities[city];
    const rays = c.days[0].filter((r) => r.tin >= T0).map((r) => ({ ...r, ...lineInfo(city, r.line), h24: false }));
    const h24 = c.h24[0].map((r) => ({ ...r, ...lineInfo(city, r.line), h24: true, tin: Infinity }));
    const all = [...rays, ...h24];
    spread(all);
    const tins = all.map((r) => r.tin).sort((a, b) => a - b);
    return (data[city] = { all, tins, half: tins[Math.floor(tins.length / 2)] });
  }
  const alive = (r, t) => r.h24 || t < r.tin;
  const share = (d, t) => d.tins.filter((x) => x > t).length / d.tins.length; // 시각 t 에 남은 비율
  const hhmm = (t) => { const m = Math.round(t) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

  // ---- 4. 도시 고르기 버튼 + 카드 -----------------------------------------
  function chips() {
    $('cities').innerHTML = CITIES.map((c) => {
      const on = st.on.has(c.id);
      return `<button data-city="${c.id}" aria-pressed="${on}"><span class="box" aria-hidden="true">${on ? '✓' : ''}</span>${c.ko}</button>`;
    }).join('');
  }
  function cards() {
    const list = CITIES.filter((c) => st.on.has(c.id));
    const grid = $('grid');
    if (!list.length) { grid.innerHTML = '<p class="empty">위에서 도시를 하나 이상 골라 주세요</p>'; grid.style.gridTemplateColumns = ''; return; }
    grid.innerHTML = list.map((c) => `<article class="card" data-city="${c.id}">
      <div class="name"><b>${c.ko}</b><span>${c.center}</span></div>
      <canvas aria-hidden="true"></canvas>
      <div class="pct num"></div>
      <p class="sub"></p>
      <a class="open" href="index.html?city=${c.id}" aria-label="${c.ko} 막차 지도 크게 보기"></a>
    </article>`).join('');
    layout();
  }
  // 한 줄 칸 수: 큰 화면은 고른 도시 모두, 중간 화면 3개, 휴대폰 2개
  function layout() {
    const n = st.on.size, w = innerWidth;
    const cols = Math.max(1, Math.min(n, w < 640 ? 2 : w < 1100 ? 3 : 5));
    $('grid').style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  }

  // ---- 5. 원 하나 그리기 (원형 지도를 작게, 글자 없이) -----------------------
  function drawCircle(cv, d, t) {
    const dpr = Math.min(devicePixelRatio || 1, 3), S = cv.clientWidth;
    if (!S) return;
    if (cv.width !== Math.round(S * dpr)) { cv.width = cv.height = Math.round(S * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    const R = S / 2 - 10;
    const rad = (x) => R * 0.1 + R * 0.86 * (Math.min(T1, Math.max(T0, x)) - T0) / (T1 - T0);
    const RIM = rad(T1) + 6;
    // 한 시간마다 고리
    g.lineWidth = 1; g.setLineDash([2, 4]); g.strokeStyle = C.line;
    for (let x = T0 + 60; x <= T1; x += 60) { g.beginPath(); g.arc(0, 0, rad(x), 0, Math.PI * 2); g.stroke(); }
    g.setLineDash([]);
    // 지나간 시간 (테두리만 빨강)
    if (t > T0) {
      g.beginPath(); g.arc(0, 0, rad(t), 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,122,102,.06)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = C.bad; g.stroke();
    }
    if (!d) return;
    const list = [...d.all].sort((p, q) => alive(p, t) - alive(q, t)); // 꺼진 것 먼저, 켜진 것 위에
    g.lineCap = 'round';
    for (const r of list) {
      const on = alive(r, t), x = Math.sin(r.da), y = -Math.cos(r.da);
      if (r.h24) {
        g.strokeStyle = r.color; g.lineWidth = 1.5; g.setLineDash([1.5, 3.5]);
        g.beginPath(); g.moveTo(x * rad(T0), y * rad(T0)); g.lineTo(x * RIM, y * RIM); g.stroke(); g.setLineDash([]);
        continue;
      }
      const r0 = rad(r.tin), r1 = Math.max(r0 + 2, rad(r.tout));
      g.strokeStyle = on ? r.color : OFF;
      g.lineWidth = 1; g.globalAlpha = on ? 0.45 : 1; // 가는 선: 막차가 떠나기 전까지
      g.beginPath(); g.moveTo(x * rad(T0), y * rad(T0)); g.lineTo(x * r0, y * r0); g.stroke(); g.globalAlpha = 1;
      g.lineWidth = on ? 3 : 2;                        // 굵은 선: 막차가 달리는 구간
      g.beginPath(); g.moveTo(x * r0, y * r0); g.lineTo(x * r1, y * r1); g.stroke();
      if (!on && t < r.tout) { // 떠난 막차가 아직 달리는 중
        const rr = rad(t); g.fillStyle = r.color; g.beginPath(); g.arc(x * rr, y * rr, 2.2, 0, Math.PI * 2); g.fill();
      }
    }
    g.fillStyle = C.fg2; g.beginPath(); g.arc(0, 0, 2, 0, Math.PI * 2); g.fill();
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
    const list = CITIES.filter((c) => st.on.has(c.id) && prep(c.id));
    const labels = [];
    for (const c of list) {
      const d = prep(c.id), n = d.tins.length;
      let path = `M${X(T0)},${Y(1)}`, left = n;
      for (const x of d.tins) {
        if (x === Infinity || x > T1) break;
        path += `H${X(x)}`; left -= 1; path += `V${Y(left / n)}`;
      }
      path += `H${X(T1)}`;
      const hot = st.hot === c.id, dim = st.hot && !hot;
      svg.append(el('path', { d: path, fill: 'none', stroke: hot ? C.fg : dim ? C.line2 : C.fg3, 'stroke-width': hot ? 2.5 : 1.5, 'stroke-linejoin': 'round', 'data-city': c.id, class: 'cv' }));
      // 이름표: 절반 선을 지나는 곳 (24시간이 절반 넘는 뉴욕은 오른쪽 끝)
      if (d.half === Infinity) labels.push({ c, x: X(T1) - 4, y: Y(left / n) - 8, anchor: 'end', text: `${c.ko} · 밤새 운행`, hot, dim });
      else labels.push({ c, x: X(d.half), y: Y(0.5), anchor: 'start', text: `${c.ko} ${hhmm(d.half)}`, hot, dim, cut: true });
    }
    // 절반 선 위 이름표가 겹치지 않게 위·아래로 번갈아 놓기
    labels.filter((l) => l.cut).sort((a, b) => a.x - b.x).forEach((l, i) => {
      svg.append(el('circle', { cx: l.x, cy: l.y, r: 3, fill: l.hot ? C.fg : l.dim ? C.line2 : C.fg3 }));
      l.y += i % 2 ? 18 : -9; l.x += 5;
    });
    for (const l of labels) {
      svg.append(el('text', { x: l.x, y: l.y, fill: l.hot ? C.fg : l.dim ? C.fg4 : C.fg2, 'font-size': 12, 'font-weight': 700, 'text-anchor': l.anchor, 'data-city': l.c.id }, l.text));
    }
    // 지금 시각: 세로 빨간 선 + 도시마다 점
    const g = el('g', { id: 'now' }); svg.append(g);
    nowMark();
  }
  function nowMark() {
    const g = document.getElementById('now'); if (!g || !chartGeo) return;
    const svg = $('chart'), H = svg.clientHeight, { X, m } = chartGeo;
    const Y = (v) => m.t + (H - m.t - m.b) * (1 - v);
    g.innerHTML = '';
    g.append(el('line', { x1: X(st.t), x2: X(st.t), y1: m.t, y2: H - m.b, stroke: C.bad, 'stroke-width': 1.5 }));
    for (const c of CITIES) {
      if (!st.on.has(c.id)) continue;
      const d = prep(c.id); if (!d) continue;
      g.append(el('circle', { cx: X(st.t), cy: Y(share(d, st.t)), r: st.hot === c.id ? 4.5 : 3.5, fill: C.fg, stroke: C.ink, 'stroke-width': 1.5 }));
    }
  }

  // ---- 7. 한 번에 다시 그리기 ---------------------------------------------
  let raf = 0;
  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };
  function render() {
    raf = 0;
    $('clock').textContent = hhmm(st.t);
    $('slider').value = st.t;
    for (const card of document.querySelectorAll('.card')) {
      const id = card.dataset.city, d = prep(id);
      card.classList.toggle('hot', st.hot === id);
      drawCircle(card.querySelector('canvas'), d, st.t);
      card.querySelector('.open').href = `index.html?city=${id}&t=${Math.round(st.t)}`;
      if (!d) { card.querySelector('.pct').textContent = ''; continue; }
      const n = d.all.length, on = d.all.filter((r) => alive(r, st.t)).length;
      card.querySelector('.pct').textContent = `${Math.round(on / n * 100)}%`;
      card.querySelector('.sub').innerHTML = `탈 수 있는 막차 <b class="num">${on}</b> / <span class="num">${n}</span><br>`
        + (d.half === Infinity ? '절반 넘게 밤새 운행' : `절반이 끊기는 시각 <span class="num">${hhmm(d.half)}</span>`);
    }
    nowMark();
  }
  function url() {
    const p = new URLSearchParams({ cities: [...st.on].join(','), t: Math.round(st.t) });
    history.replaceState(null, '', `?${p}`);
  }
  function all() { chips(); cards(); chart(); draw(); url(); }

  // ---- 8. 조작 ------------------------------------------------------------
  $('cities').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const id = b.dataset.city;
    if (st.on.has(id)) st.on.delete(id); else st.on.add(id);
    // 버튼 순서(CITIES)대로 다시 정렬
    st.on = new Set(ids.filter((x) => st.on.has(x)));
    all();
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

  // 재생 (공통 타임라인: 모든 도시가 같은 시각)
  let lastTs = 0;
  function tick(ts) {
    if (!st.playing) return;
    if (lastTs) st.t = Math.min(T1, st.t + (ts - lastTs) / 1000 * SPEED);
    lastTs = ts; draw();
    if (st.t >= T1) { setPlay(false); url(); return; }
    requestAnimationFrame(tick);
  }
  function setPlay(on) {
    st.playing = on; lastTs = 0;
    $('playIcon').textContent = on ? '❚❚' : '▶';
    $('play').setAttribute('aria-label', on ? '멈춤' : '재생');
    if (on) { if (st.t >= T1) st.t = T0; requestAnimationFrame(tick); } else url();
  }
  $('play').addEventListener('click', () => setPlay(!st.playing));
  document.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target.tagName !== 'INPUT') { e.preventDefault(); setPlay(!st.playing); } });
  addEventListener('resize', () => { layout(); chart(); draw(); });

  // ---- 9. 시작 ------------------------------------------------------------
  all();
  Promise.all([document.fonts.load("700 11px 'Zalando Sans Expanded'"), document.fonts.load('700 12px Pretendard')]).catch(() => {}).then(() => { chart(); draw(); });
  fetch('../../data/international/radial_rays.json').then((r) => r.json()).then((j) => { raw = j; chart(); draw(); })
    .catch((e) => { console.error(e); });
  window.compare = { st, draw }; // 시험·발표 녹화용
})();
