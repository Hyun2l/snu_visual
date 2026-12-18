// 막차 원형 지도: 도시 가운데에서 본 실제 방향(각도) × 막차 시각(반지름).
// 눈금(가운데·바깥 시각)은 도시·요일마다 막차가 몰린 시간대에 맞춰 자동으로 정한다 (그 바깥 테두리 = 24시간 운행).
// 선 길이 = 지금 시각부터 막차까지 (최대 45분). 재생하면 선이 줄어들다 꺼진다.
// 자료: 서울 data/out/stations.json + last_trains*.json (노선 색은 js/data.js 의 MAP),
//       해외 data/international/metro.json (공식 좌표 + 예정 막차).
(() => {
  // ---- 1. 고정값 ----------------------------------------------------------
  let T0 = 23 * 60, T1 = 26 * 60 + 30;            // 눈금 시작·끝 (분). 1440 이상은 자정 넘음. fit() 이 도시마다 바꾼다
  const TAIL = 45;                                 // 선 길이: 막차 전 최대 45분 (지금 시각부터 막차까지)
  const DAYS = [{ id: 0, ko: '평일' }, { id: 1, ko: '토요일' }, { id: 2, ko: '일요일·휴일' }];
  const CITIES = [
    { id: 'seoul', ko: '서울', en: 'SEOUL', center: [37.5663, 126.9779], centerKo: '서울시청',
      note: '서울교통공사 1~8호선. 토요일·휴일은 평일보다 일찍 끊깁니다.',
      credit: '서울 열린데이터광장 · 서울교통공사 막차 시간표 (예정)' },
    { id: 'tokyo', ko: '도쿄', en: 'TOKYO', center: [35.6812, 139.7671], centerKo: '도쿄역',
      note: '도에이 지하철 4개 노선만 있습니다. 도쿄메트로 9개 노선은 아직 없습니다.' },
    { id: 'nyc', ko: '뉴욕', en: 'NEW YORK', center: [40.758, -73.9855], centerKo: '타임스스퀘어',
      note: '대부분 24시간 운행이라 바깥 테두리에 남아 꺼지지 않습니다.' },
    { id: 'london', ko: '런던', en: 'LONDON', center: [51.508, -0.1247], centerKo: '채링크로스',
      note: '지하철 11개 노선 + DLR. 토요일 밤에는 Night Tube 5개 노선이 밤새 다닙니다.' },
    { id: 'paris', ko: '파리', en: 'PARIS', center: [48.8534, 2.3488], centerKo: '노트르담 (파리 기준점)',
      note: '메트로 16개 노선. 금·토 밤에는 한 시간쯤 더 다닙니다.' },
  ];
  const OFF = '#252C3C'; // 꺼진 노선 색 (디자인 규칙 1-4: 노선도 색)
  const css = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const C = { ink: css('--ink'), line: css('--line'), line2: css('--line-2'), fg: css('--fg'), fg2: css('--fg-2'), fg3: css('--fg-3'), fg4: css('--fg-4'), bad: css('--bad') };

  // ---- 2. 상태 ------------------------------------------------------------
  const q = new URLSearchParams(location.search);
  const st = {
    city: CITIES.some((c) => c.id === q.get('city')) ? q.get('city') : 'seoul',
    day: Math.min(2, Math.max(0, +(q.get('day') || 0))),
    t: q.has('t') ? +q.get('t') : null, // 처음 시각 (없으면 눈금 시작)
    playing: false,
  };
  const data = {}; // 도시 id → { units, stations }
  const view = { s: 1, x: 0, y: 0 };  // 확대 배율, 화면 가운데에서 원 중심까지 옮긴 거리(css px)
  const cv = document.getElementById('cv'), g = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, R = 300, raf = 0;
  const $ = (id) => document.getElementById(id);

  // ---- 3. 자료 읽기 -------------------------------------------------------
  // 도심 기준점에서 역까지의 방향 (북쪽 = 0, 시계 방향). 가까운 거리라 평면으로 계산해도 충분하다.
  function bearing([lat0, lon0], lat, lon) {
    const dx = (lon - lon0) * Math.cos(lat0 * Math.PI / 180), dy = lat - lat0;
    return Math.atan2(dx, dy);
  }

  // 역마다 노선별 막차 [평일, 토, 일]. 한 역에 노선이 여럿이면 각도를 조금씩 벌려 나란히 그린다.
  function build(city, rows) {
    // rows: [{ name, lat, lon, lines: [{ line, color, t:[3], h24:[3] }] }]
    const stations = rows.map((r) => {
      const a = bearing(city.center, r.lat, r.lon), n = r.lines.length;
      const units = r.lines.map((l, i) => ({ ...l, a: a + (i - (n - 1) / 2) * 0.012 }));
      return { name: r.name, a, units };
    });
    return { stations };
  }

  async function loadSeoul(city) {
    const [stations, ...days] = await Promise.all(
      ['stations', 'last_trains', 'last_trains_saturday', 'last_trains_holiday'].map((f) => fetch(`../../data/out/${f}.json`).then((r) => r.json())));
    const color = Object.fromEntries(MAP.lines.map((l) => [l.id, l.c])); // js/data.js 의 노선 색 그대로
    const last = {}; // "역|노선" → [평일, 토, 휴일] (그 역·노선에서 가장 늦은 출발)
    days.forEach((rows, d) => rows.forEach((r) => {
      const k = `${r.station}|${r.line}`, v = (last[k] ||= [null, null, null]);
      if (v[d] === null || r.t > v[d]) v[d] = r.t;
    }));
    const rows = stations.map((s) => ({
      name: s.name, lat: s.lat, lon: s.lon,
      lines: Object.keys(s.lines).filter((ln) => last[`${s.name}|${ln}`]).sort()
        .map((ln) => ({ line: `${ln}호선`, color: color[ln] || C.fg4, t: last[`${s.name}|${ln}`], h24: [false, false, false] })),
    })).filter((r) => r.lines.length);
    return build(city, rows);
  }

  let metro = null;
  async function loadWorld(city) {
    metro ||= await fetch('../../data/international/metro.json').then((r) => r.json());
    const c = metro.cities.find((x) => x.id === city.id);
    if (!c) return null; // 파리처럼 아직 좌표가 없는 도시
    city.credit = c.credit;
    const lines = Object.fromEntries(c.lines.map((l) => [l.name, l]));
    const rows = c.stations.map((s) => ({
      name: s.name, lat: s.lat, lon: s.lon,
      lines: s.last.map((r) => ({ line: r.line, color: lines[r.line]?.color || C.fg4, t: r.t, h24: lines[r.line]?.night || [false, false, false] })),
    }));
    return build(city, rows);
  }

  async function load(id) {
    if (id in data) return data[id];
    const city = CITIES.find((c) => c.id === id);
    data[id] = await (id === 'seoul' ? loadSeoul(city) : loadWorld(city)).catch((e) => { console.error(e); return null; });
    return data[id];
  }

  // ---- 4. 그리기 ----------------------------------------------------------
  // 이 도시·요일 막차의 5%~95% 가 원 전체에 펼쳐지도록 눈금을 30분 단위로 고른다 (최소 90분 폭)
  const fitted = {};
  function fit(d) {
    const key = `${st.city}|${st.day}`;
    if (!fitted[key]) {
      const ts = d ? d.stations.flatMap((s) => s.units.map(lastOf)).filter((t) => t !== null && t !== undefined && t !== Infinity && t >= 20 * 60).sort((a, b) => a - b) : [];
      let lo = 23 * 60, hi = 25 * 60 + 30;
      if (ts.length) {
        lo = Math.floor((ts[Math.floor(ts.length * 0.05)] - 10) / 30) * 30;
        hi = Math.ceil((ts[Math.min(ts.length - 1, Math.floor(ts.length * 0.95))] + 10) / 30) * 30;
        if (hi - lo < 90) hi = lo + 90;
      }
      if (d) fitted[key] = [lo, hi]; else { T0 = lo; T1 = hi; }
    }
    if (fitted[key]) [T0, T1] = fitted[key];
    const sl = $('slider'); sl.min = T0; sl.max = T1;
    if (st.t === null || st.t < T0) st.t = T0; else if (st.t > T1) st.t = T1;
  }
  const rad = (t) => R * 0.08 + (R * 0.92) * (Math.min(T1, Math.max(T0, t)) - T0) / (T1 - T0); // 시각 → 반지름
  const hhmm = (t) => { const m = Math.round(t) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  // 이 요일의 막차 (24시간이면 Infinity, 운행이 없으면 null)
  const lastOf = (u) => (u.h24[st.day] ? Infinity : u.t[st.day]);

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    R = Math.min(W, H) * 0.46;
    draw();
  }

  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };

  function render() {
    raf = 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.ink; g.fillRect(0, 0, W, H);
    const d = data[st.city];
    fit(d);
    g.save();
    g.translate(W / 2 + view.x, H / 2 + view.y); g.scale(view.s, view.s);
    const k = 1 / view.s; // 확대해도 선 굵기·글자 크기는 그대로
    rings(k);
    passed(k);
    if (d) rays(d, k); else empty(k);
    g.restore();
    stats(d);
  }

  // 시간 눈금 동그라미 (15분마다, 30분 단위는 조금 진하게)
  function rings(k) {
    g.lineWidth = k; g.setLineDash([3 * k, 5 * k]);
    for (let t = T0 + 15; t <= T1; t += 15) { g.strokeStyle = t % 30 ? C.line : C.line2; g.beginPath(); g.arc(0, 0, rad(t), 0, Math.PI * 2); g.stroke(); }
    g.setLineDash([]);
    g.fillStyle = C.fg4; g.font = `700 ${11 * k}px 'Zalando Sans Expanded', Pretendard, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const a = Math.PI * 0.75; // 오른쪽 아래 대각선에 시각 글자
    for (let t = T0 + 30; t <= T1; t += 30) {
      const r = rad(t);
      g.save(); g.translate(Math.cos(a - Math.PI / 2) * r, Math.sin(a - Math.PI / 2) * r); g.rotate(a - Math.PI);
      g.fillStyle = C.ink; g.fillRect(-20 * k, -7 * k, 40 * k, 14 * k);
      g.fillStyle = C.fg4; g.fillText(hhmm(t), 0, 0); g.restore();
    }
    // 북쪽 표시와 가운데 기준점
    g.fillStyle = C.fg4; g.font = `600 ${11 * k}px Pretendard, sans-serif`;
    g.fillText('북', 0, -rad(T1) - 24 * k);
    if (data[st.city]?.stations.some((s) => s.units.some((u) => u.h24[st.day]))) { // 24시간 노선이 있으면 테두리에 이름
      g.save(); g.rotate(Math.PI * 0.75 - Math.PI); g.fillStyle = C.ink; g.fillRect(-22 * k, rad(T1) + 3 * k, 44 * k, 14 * k);
      g.fillStyle = C.fg3; g.fillText('24시간', 0, rad(T1) + 10 * k); g.restore();
    }
    g.beginPath(); g.arc(0, 0, 3 * k, 0, Math.PI * 2); g.fill();
  }

  // 지나간 시간: 가운데에서 지금 시각까지 원. 테두리만 빨강 (화면의 유일한 강조)
  function passed(k) {
    if (st.t <= T0) return;
    const r = rad(st.t);
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,122,102,.06)'; g.fill();
    g.lineWidth = 1.5 * k; g.strokeStyle = C.bad; g.stroke();
  }

  // 켜진 노선: 지금 시각(또는 막차 45분 전)에서 막차 시각까지 선. 안쪽은 흐리고 바깥 끝이 진하다.
  // 꺼진 노선: 막차 시각 자리에 짧고 어두운 표시만.
  function rays(d, k) {
    const on = [], off = [];
    for (const s of d.stations) for (const u of s.units) {
      const t = lastOf(u);
      if (t === null || t === undefined) continue; // 이 요일엔 안 다님
      (t > st.t ? on : off).push([u, t]);
    }
    // 꺼진 것 먼저, 켜진 것을 위에
    g.lineCap = 'round';
    for (const [list, alive] of [[off, false], [on, true]]) for (const [u, t] of list) {
      const r = t === Infinity ? rad(T1) + 10 * k : rad(t), x = Math.sin(u.a), y = -Math.cos(u.a);
      const r0 = alive ? rad(Math.max(st.t, T0, (t === Infinity ? T1 : t) - TAIL)) : r - 8 * k;
      if (alive) {
        const gr = g.createLinearGradient(x * r0, y * r0, x * r, y * r);
        gr.addColorStop(0, u.color + '00'); gr.addColorStop(0.6, u.color + 'aa'); gr.addColorStop(1, u.color);
        g.strokeStyle = gr; g.lineWidth = 2.5 * k;
      } else { g.strokeStyle = OFF; g.lineWidth = 1.5 * k; }
      g.beginPath(); g.moveTo(x * r0, y * r0); g.lineTo(x * r, y * r); g.stroke();
      g.fillStyle = alive ? u.color : OFF;
      g.beginPath(); g.arc(x * r, y * r, (alive ? 3 : 1.5) * k, 0, Math.PI * 2); g.fill();
    }
    labels(d, k);
  }

  // 역 이름: 선 끝 바깥쪽에 방향을 따라 눕혀 쓴다. 겹치면 건너뛴다 (나중에 늦은 역부터 자리 차지).
  function labels(d, k) {
    const cell = 7, used = new Set();
    const hit = (pts) => pts.some(([x, y]) => used.has(`${Math.round(x / cell)},${Math.round(y / cell)}`));
    const take = (pts) => pts.forEach(([x, y]) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) used.add(`${Math.round(x / cell) + i},${Math.round(y / cell) + j}`); });
    const list = d.stations.map((s) => {
      const ts = s.units.map(lastOf).filter((t) => t !== null && t !== undefined);
      return ts.length ? { s, t: Math.max(...ts) } : null;
    }).filter(Boolean).sort((a, b) => b.t - a.t);
    g.font = `600 ${11 * k}px Pretendard, sans-serif`; g.textBaseline = 'middle';
    const cx = W / 2 + view.x, cy = H / 2 + view.y;
    for (const { s, t } of list) {
      const r = (t === Infinity ? rad(T1) + 10 * k : rad(t)) + 6 * k, x = Math.sin(s.a), y = -Math.cos(s.a);
      const w = g.measureText(s.name).width / k; // 화면 px
      // 화면 좌표로 글자 자리 점들을 만들어 겹침 검사
      const sx = cx + x * r * view.s, sy = cy + y * r * view.s, pts = [];
      for (let p = 0; p <= w; p += 5) pts.push([sx + x * p, sy + y * p]);
      if (sx < -50 || sy < -50 || sx > W + 50 || sy > H + 50 || hit(pts)) continue;
      take(pts);
      const alive = t > st.t;
      g.save(); g.translate(x * r, y * r);
      const ang = s.a - Math.PI / 2; // 바깥을 향하는 방향
      const flip = Math.cos(ang) < 0; // 왼쪽 절반은 글자가 뒤집히지 않게
      g.rotate(flip ? ang + Math.PI : ang); g.textAlign = flip ? 'right' : 'left';
      g.fillStyle = alive ? C.fg2 : C.fg4; g.globalAlpha = alive ? 1 : 0.45;
      g.fillText(s.name, 0, 0); g.restore(); g.globalAlpha = 1;
    }
  }

  function empty(k) {
    g.fillStyle = C.fg3; g.font = `600 ${14 * k}px Pretendard, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(data[st.city] === null ? '이 도시는 아직 역 좌표 자료가 없어요' : '불러오는 중…', 0, -28 * k);
  }

  // 아래 숫자: 지금 다니는 역 / 이 요일에 다니는 역, 유지율, 50% 시각
  function stats(d) {
    $('clock').textContent = hhmm(st.t);
    $('slider').value = st.t;
    if (!d) { $('stats').textContent = ''; return; }
    const lasts = d.stations.map((s) => Math.max(-1, ...s.units.map(lastOf).filter((t) => t !== null && t !== undefined))).filter((t) => t >= 0);
    const alive = lasts.filter((t) => t > st.t).length, n = lasts.length;
    const sorted = lasts.slice().sort((a, b) => a - b), half = sorted[Math.floor(n / 2)];
    const h24 = lasts.filter((t) => t === Infinity).length;
    $('stats').innerHTML = `운행 중인 역 <b class="num">${alive}</b> / <span class="num">${n}</span> · 유지율 <b class="num">${n ? Math.round(alive / n * 100) : 0}%</b>`
      + (h24 >= n / 2 ? ` · 24시간 역 <span class="num">${Math.round(h24 / n * 100)}%</span>` : ` · 절반이 끊기는 시각 <span class="num">${hhmm(half)}</span>`);
  }

  // ---- 5. 화면 조각 -------------------------------------------------------
  function chips() {
    $('cities').innerHTML = CITIES.map((c) => `<button role="tab" data-city="${c.id}" aria-selected="${c.id === st.city}">${c.ko}</button>`).join('');
    $('days').innerHTML = DAYS.map((x) => `<button role="tab" data-day="${x.id}" aria-selected="${x.id === st.day}">${x.ko}</button>`).join('');
    const city = CITIES.find((c) => c.id === st.city);
    $('title').textContent = `${city.ko} 막차 지도`;
    $('titleEn').textContent = `${city.en} · LAST TRAIN MAP`;
    $('note').textContent = `${city.note} 방향은 ${city.centerKo}에서 본 실제 방향, 바깥으로 갈수록 늦은 막차입니다.`;
    $('credit').textContent = `${city.credit || ''} · 예정 시간표 기준`;
    document.title = `막차 대합실 · ${city.ko} 막차 지도`;
  }

  function url() {
    const p = new URLSearchParams({ city: st.city, day: st.day, ...(st.t !== null && { t: Math.round(st.t) }) });
    history.replaceState(null, '', `?${p}`);
  }

  async function setCity(id, keepT) {
    st.city = id; if (!keepT) st.t = null; chips(); draw(); url();
    await load(id); chips(); draw();
  }

  $('cities').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setCity(b.dataset.city); });
  $('days').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { st.day = +b.dataset.day; st.t = null; chips(); draw(); url(); } });
  $('slider').addEventListener('input', (e) => { st.t = +e.target.value; draw(); url(); });

  // 재생: 1초에 5분 (눈금이 90~150분이라 20~30초)
  let lastTs = 0;
  function tick(ts) {
    if (!st.playing) return;
    if (lastTs) st.t = Math.min(T1, st.t + (ts - lastTs) / 1000 * 5);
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

  // ---- 6. 확대·이동·역 말풍선 ---------------------------------------------
  const zoomAt = (f, sx, sy) => {
    const s = Math.min(8, Math.max(0.6, view.s * f)); f = s / view.s;
    view.x = sx - W / 2 - (sx - W / 2 - view.x) * f; view.y = sy - H / 2 - (sy - H / 2 - view.y) * f;
    view.s = s; draw();
  };
  $('zin').onclick = () => zoomAt(1.6, W / 2, H / 2);
  $('zout').onclick = () => zoomAt(1 / 1.6, W / 2, H / 2);
  $('zfit').onclick = () => { Object.assign(view, { s: 1, x: 0, y: 0 }); draw(); };
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.offsetX, e.offsetY); }, { passive: false });
  const pts = new Map(); let last = null, moved = 0;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = null; moved = 0; });
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) { hover(e.clientX, e.clientY); return; }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    const p = [...pts.values()], cx = p.reduce((a, b) => a + b[0], 0) / p.length, cy = p.reduce((a, b) => a + b[1], 0) / p.length;
    const dd = p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0;
    if (last && last.n === p.length) {
      view.x += cx - last.cx; view.y += cy - last.cy; moved += Math.abs(cx - last.cx) + Math.abs(cy - last.cy);
      if (dd && last.d) zoomAt(dd / last.d, cx, cy); else draw();
    }
    last = { cx, cy, d: dd, n: p.length };
  });
  const up = (e) => { pts.delete(e.pointerId); last = null; if (moved < 6 && e.type === 'pointerup') hover(e.clientX, e.clientY, true); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', () => { if (!pts.size) $('tip').hidden = true; });

  // 마우스(또는 누른 곳)에서 가장 가까운 역의 노선별 막차
  function hover(mx, my, tap) {
    const d = data[st.city]; if (!d) return;
    const cx = W / 2 + view.x, cy = H / 2 + view.y;
    let best = null, bd = tap ? 22 : 12;
    for (const s of d.stations) for (const u of s.units) {
      const t = lastOf(u); if (t === null || t === undefined) continue;
      const r = (t === Infinity ? rad(T1) + 10 : rad(t)) * view.s;
      const dist = Math.hypot(cx + Math.sin(u.a) * r - mx, cy - Math.cos(u.a) * r - my);
      if (dist < bd) { bd = dist; best = s; }
    }
    const tip = $('tip');
    if (!best) { tip.hidden = true; return; }
    tip.innerHTML = `<strong>${best.name}</strong>` + best.units.map((u) => {
      const t = lastOf(u), gone = t !== Infinity && t !== null && t <= st.t;
      const when = t === null || t === undefined ? '운행 없음' : t === Infinity ? '24시간' : hhmm(t);
      return `<div class="row${gone ? ' gone' : ''}"><span class="sw" style="background:${u.color}"></span>${u.line}<span class="num">${when}</span></div>`;
    }).join('');
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = `${Math.min(W - tw - 8, mx + 14)}px`; tip.style.top = `${Math.min(H - th - 8, my + 14)}px`;
  }

  // ---- 7. 시작 ------------------------------------------------------------
  window.addEventListener('resize', resize);
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { e.preventDefault(); setPlay(!st.playing); }
  });
  chips(); resize();
  Promise.all([document.fonts.load("600 11px Pretendard"), document.fonts.load("700 11px 'Zalando Sans Expanded'")]).catch(() => {}).then(draw);
  setCity(st.city, true);
  // 다른 도시는 뒤에서 미리 읽어 둔다 (도시를 바꿀 때 바로 보이게)
  setTimeout(() => CITIES.forEach((c) => load(c.id)), 800);
  window.radial = { st, data, view, draw }; // 시험·발표 녹화용
})();
