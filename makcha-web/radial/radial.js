// 막차 원형 지도 (도쿄 막차 지도처럼): 선 하나 = 도심에서 바깥으로 나가는 막차 한 편.
//   안쪽 끝 = 도심 쪽 역에서 그 막차가 떠나는 시각, 바깥 끝 = 가장 멀리 기록된 역에 닿는 시각 (반지름 = 시각).
//   각도 = 도심에서 본 그 막차의 방향 (겹치지 않게 조금씩 벌림). 바깥 끝에 노선 배지 + 행선지.
//   막대 = 가운데(22:00)에서 막차 시각까지. 재생하면 빨간 원이 커지며 막차가 지난 막대부터 꺼진다.
// 자료: data/international/radial_rays.json (pipeline/international/build_radial_rays.py 가 만든다)
//       서울 노선 색은 js/data.js 의 MAP, 해외 노선 색은 자료 파일 안의 공식 색.
(() => {
  // ---- 1. 고정값 ----------------------------------------------------------
  // 눈금: 모든 도시·요일이 같은 22:00~02:30 (원 크기·고리 간격도 같다 → 원끼리 바로 비교할 수 있다).
  // 다섯 도시 막차가 22:16(서울 1호선 연천행)~02:17(파리 토요일)에 모두 들어간다. 1440 이상은 자정 넘음.
  const T0 = 22 * 60, T1 = 26 * 60 + 30;
  const EARLY = T0;                                // 22시 전에 도심을 떠나는 '막차'는 눈금 밖이라 뺀다 (뉴욕 낮 전용 급행 1편)
  const DAYS = [{ id: 0, ko: '평일' }, { id: 1, ko: '토요일' }, { id: 2, ko: '일요일·휴일' }];
  const CITIES = [
    { id: 'seoul', ko: '서울', en: 'SEOUL', centerKo: '서울시청',
      note: '1~9호선. 1·4호선은 서울교통공사 구간만 기록돼 있어 코레일 구간 막차는 서울 시내 끝에서 멈춰 그립니다. 9호선 토요일은 휴일 시간표.',
      credit: '서울 열린데이터광장 · 서울교통공사 막차 시간표 · KRIC 9호선 운행정보(2026-02-28) · 예정 시간표' },
    { id: 'tokyo', ko: '도쿄', en: 'TOKYO', centerKo: '도쿄역',
      note: '도에이 지하철 4개 노선 + 닛포리·도네리 라이너 + 도쿄메트로 9개 노선. JR·사철은 없습니다. 직통 운행 행선지는 도쿄메트로·도에이 구간 끝까지만 그립니다.',
      credit: '도쿄도 교통국 GTFS (CC BY 4.0) · 도쿄메트로 열차 시간표 (공공교통 오픈데이터센터 ODPT) · 예정 시간표' },
    { id: 'nyc', ko: '뉴욕', en: 'NEW YORK', centerKo: '타임스스퀘어',
      note: '대부분 밤새 다녀서 바깥 테두리의 "24시간" 선으로 남습니다.',
      credit: 'MTA GTFS · 예정 시간표' },
    { id: 'london', ko: '런던', en: 'LONDON', centerKo: '채링크로스',
      note: '지하철 11개 노선 + DLR. 토요일 밤에는 Night Tube 노선이 밤새 다닙니다.',
      credit: 'Powered by TfL Open Data · 예정 시간표' },
    { id: 'paris', ko: '파리', en: 'PARIS', centerKo: '노트르담',
      note: '메트로 16개 노선. 금·토 밤에는 한 시간쯤 더 다닙니다.',
      credit: 'Île-de-France Mobilités GTFS · 예정 시간표' },
  ];
  const TOEI = { '浅草線': 'A', '三田線': 'I', '新宿線': 'S', '大江戸線': 'E' }; // 도에이 공식 노선 기호
  const OFF = '#252C3C'; // 꺼진 노선 색 (디자인 규칙 1-4: 노선도 색)
  const css = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const C = { ink: css('--ink'), bg2: css('--bg-2'), line: css('--line'), line2: css('--line-2'), fg: css('--fg'), fg2: css('--fg-2'), fg3: css('--fg-3'), fg4: css('--fg-4'), bad: css('--bad') };
  const NUM = "'Zalando Sans Expanded', Pretendard, sans-serif";

  // ---- 2. 상태 ------------------------------------------------------------
  const q = new URLSearchParams(location.search);
  const st = {
    city: CITIES.some((c) => c.id === q.get('city')) ? q.get('city') : 'seoul',
    day: Math.min(2, Math.max(0, +(q.get('day') || 0))),
    t: q.has('t') ? +q.get('t') : null, // 처음 시각 (없으면 눈금 시작)
    playing: false,
  };
  let raw = null;      // radial_rays.json 전체
  const data = {};     // "도시|요일" → { rays, h24 } (그릴 준비가 된 선들)
  const view = { s: 1, x: 0, y: 0 };  // 확대 배율, 화면 가운데에서 원 중심까지 옮긴 거리(css px)
  const cv = document.getElementById('cv'), g = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, R = 300, raf = 0, OY = 0, FS = 14, R0 = 300; // OY = 원 중심을 위아래로 옮기는 값
  const $ = (id) => document.getElementById(id);

  // ---- 3. 자료 읽기 -------------------------------------------------------
  async function loadAll() {
    raw = await fetch('../../data/international/radial_rays.json').then((r) => r.json());
  }

  // 노선 색과 배지 글자
  function lineInfo(city, line) {
    if (city === 'seoul') {
      const l = MAP.lines.find((x) => x.id === line); // js/data.js 의 노선 색 그대로
      return { color: l?.c || C.fg4, badge: line, name: `${line}호선` };
    }
    const color = raw.cities[city].lines[line] || C.fg4;
    const fromData = raw.cities[city].badges?.[line];  // 자료 파일에 공식 노선 기호가 있으면 (도쿄: A·I·S·E, G·M·H·T·C·Y·Z·N·F)
    const badge = fromData !== undefined ? fromData : city === 'tokyo' ? TOEI[line] || '' : city === 'london' ? '' : line.replace(/X$/, '');
    return { color, badge, name: city === 'nyc' || city === 'paris' ? `${line} 노선` : line };
  }

  // 선끼리 너무 붙지 않게 각도를 벌린다 (실제 방향 순서는 그대로).
  function spread(list) {
    const n = list.length; if (n < 2) return;
    const gap = Math.min(0.11, (Math.PI * 2) / n * 0.92);  // 최소 간격 (라디안, 약 6도)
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

  function prep(city, day) {
    const key = `${city}|${day}`;
    if (data[key] || !raw?.cities[city]) return data[key] || null;
    const c = raw.cities[city];
    const rays = c.days[day].filter((r) => r.tin >= EARLY).map((r) => ({ ...r, ...lineInfo(city, r.line), h24: false }));
    const h24 = c.h24[day].map((r) => ({ ...r, ...lineInfo(city, r.line), h24: true, tin: Infinity }));
    const all = [...rays, ...h24];
    spread(all);
    return (data[key] = { rays, h24, all });
  }

  // ---- 4. 그리기 ----------------------------------------------------------
  // 슬라이더 범위는 고정 눈금 그대로, 지금 시각은 그 안으로
  function fit() {
    const sl = $('slider'); sl.min = T0; sl.max = T1;
    if (st.t === null || st.t < T0) st.t = T0; else if (st.t > T1) st.t = T1;
  }
  const rad = (t) => R * 0.1 + (R * 0.9) * (Math.min(T1, Math.max(T0, t)) - T0) / (T1 - T0); // 시각 → 반지름
  const RIM = () => rad(T1) + 14;   // 24시간 선이 닿는 바깥 테두리
  const hhmm = (t) => { const m = Math.round(t) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const alive = (r) => r.h24 || st.t < r.tin;     // 아직 도심에서 탈 수 있는 막차
  const ends = (r, k) => [rad(T0), r.h24 ? RIM() : rad(r.tin)]; // 막대: 가운데(22:00)에서 막차 시각까지

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    // 바깥에 행선지 글자가 들어갈 자리를 남긴다 (좁은 화면은 확대해서 보기)
    // 큰 화면: 아래 재생판(약 230px)을 피하려고 원을 조금 위로 올리고, 바깥 글자 자리(약 160px)를 남긴다
    OY = W < 820 ? -70 : -50;
    R0 = W < 820 ? W * 0.27 : Math.max(150, (Math.min(W / 2, H / 2) - 175) * 0.82);
    FS = W < 820 ? 12 : 14; // 행선지 글자 크기 (휴대폰은 12px)
    draw();
  }

  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };

  function render() {
    raf = 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.ink; g.fillRect(0, 0, W, H);
    const d = prep(st.city, st.day);
    R = R0; // 모든 도시 같은 크기
    fit();
    g.save();
    g.translate(W / 2 + view.x, H / 2 + OY + view.y); g.scale(view.s, view.s);
    const k = 1 / view.s; // 확대해도 선 굵기·글자 크기는 그대로
    rings(k, d);
    passed(k);
    if (d) rays(d, k); else empty(k);
    center(k);
    g.restore();
    stats(d);
  }

  // 시간 눈금 동그라미 (15분마다, 30분 단위는 조금 진하게) + 대각선 시각 글자
  function rings(k, d) {
    g.lineWidth = k; g.setLineDash([3 * k, 5 * k]);
    for (let t = T0 + 30; t <= T1; t += 30) { g.strokeStyle = t % 60 ? C.line : C.line2; g.beginPath(); g.arc(0, 0, rad(t), 0, Math.PI * 2); g.stroke(); } // 30분 고리, 정시는 조금 진하게
    g.setLineDash([]);
    g.font = `700 ${11 * k}px ${NUM}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const a = Math.PI * 0.75; // 오른쪽 아래 대각선
    for (let t = T0 + 30; t <= T1; t += 30) {
      const r = rad(t);
      g.save(); g.translate(Math.sin(a) * r, -Math.cos(a) * r); g.rotate(a - Math.PI);
      g.fillStyle = C.ink; g.fillRect(-20 * k, -7 * k, 40 * k, 14 * k);
      g.fillStyle = C.fg4; g.fillText(hhmm(t), 0, 0); g.restore();
    }
    if (d?.h24.length) { // 24시간 노선이 닿는 바깥 테두리
      g.lineWidth = k; g.strokeStyle = C.line2; g.beginPath(); g.arc(0, 0, RIM(), 0, Math.PI * 2); g.stroke();
      g.save(); g.rotate(a - Math.PI); g.fillStyle = C.ink; g.fillRect(-22 * k, RIM() - 7 * k, 44 * k, 14 * k);
      g.font = `600 ${11 * k}px Pretendard, sans-serif`; g.fillStyle = C.fg3; g.fillText('24시간', 0, RIM()); g.restore();
    }
    g.font = `600 ${11 * k}px Pretendard, sans-serif`; g.fillStyle = C.fg4;
    g.fillText('북', 0, -(d?.h24.length ? RIM() : rad(T1)) - 16 * k);
  }

  // 가운데: 도심 기준점과 이름
  function center(k) {
    const city = CITIES.find((c) => c.id === st.city);
    g.fillStyle = C.fg2; g.beginPath(); g.arc(0, 0, 3 * k, 0, Math.PI * 2); g.fill();
    g.font = `600 ${11 * k}px Pretendard, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'top';
    g.fillStyle = C.fg3; g.fillText(city.centerKo, 0, 7 * k);
  }

  // 지나간 시간: 가운데에서 지금 시각까지 원. 테두리만 빨강 (화면의 유일한 강조)
  function passed(k) {
    if (st.t <= T0) return;
    const r = rad(st.t);
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,122,102,.06)'; g.fill();
    g.lineWidth = 1.5 * k; g.strokeStyle = C.bad; g.stroke();
  }

  // 긴 행선지는 16글자에서 자른다 (전체 이름은 말풍선에)
  const short = (t) => (t.length > 16 ? `${t.slice(0, 15)}…` : t);

  // 밝은 노선 색(노랑 등) 위에는 어두운 글자, 나머지는 밝은 글자
  function textOn(hex) {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * gg + 0.114 * b) / 255 > 0.6 ? C.ink : C.fg;
  }

  function rays(d, k) {
    // 꺼진 것 먼저, 켜진 것을 위에
    const list = [...d.all].sort((p, q) => alive(p) - alive(q));
    g.lineCap = 'round';
    for (const r of list) {
      const on = alive(r), [r0, r1] = ends(r, k), x = Math.sin(r.da), y = -Math.cos(r.da);
      // 막대 길이 = 그 방향 막차가 몇 시까지 있는가. 끊긴 막차는 어둡게 꺼진다.
      g.strokeStyle = on ? r.color : OFF; g.lineWidth = (on ? (r.h24 ? 3 : 4) : 2.5) * k;
      g.globalAlpha = on ? 0.55 : 1;
      if (r.h24) g.setLineDash([2 * k, 5 * k]);
      g.beginPath(); g.moveTo(x * r0, y * r0); g.lineTo(x * r1, y * r1); g.stroke();
      g.setLineDash([]); g.globalAlpha = 1;
      if (!r.h24) { // 막대 끝 = 막차. 굵은 마개로 '여기서 끝'을 표시
        const px = -y, py = x, h = (on ? 6 : 4) * k;
        g.lineWidth = (on ? 4 : 2.5) * k; g.strokeStyle = on ? r.color : OFF;
        g.beginPath(); g.moveTo(x * r1 + px * h, y * r1 + py * h); g.lineTo(x * r1 - px * h, y * r1 - py * h); g.stroke();
      }
    }
    labels(d, k);
  }

  // 막대 끝: 노선 배지 + 막차 시각 (14px, 가장 눈에 띄게) + 행선지 (12px). 선 방향을 따라 눕혀 쓰고, 왼쪽 절반은 뒤집지 않게.
  function labels(d, k) {
    const cell = 8, used = new Set();
    const cx = W / 2 + view.x, cy = H / 2 + OY + view.y;
    const key = (x, y) => `${Math.round(x / cell)},${Math.round(y / cell)}`;
    const list = [...d.all].sort((p, q) => alive(q) - alive(p) || (q.tin === Infinity ? -1 : 0) || q.tin - p.tin);
    for (const r of list) {
      const on = alive(r), x = Math.sin(r.da), y = -Math.cos(r.da);
      const r1 = ends(r, k)[1] + 6 * k;
      const ang = r.da - Math.PI / 2, flip = Math.cos(ang) < 0;
      g.font = `700 ${FS * k}px ${NUM}`;
      const tt = r.h24 ? '24h' : hhmm(r.tin), w1 = g.measureText(tt).width / k;
      g.font = `600 ${12 * k}px Pretendard, sans-serif`;
      const dest = short(r.dest), w2 = g.measureText(dest).width / k + 6;
      const bw = 18, total = bw + 5 + w1 + w2;
      // 겹침 검사 (화면 좌표)
      const sx = cx + x * r1 * view.s, sy = cy + y * r1 * view.s, cells = [];
      for (let p = 0; p <= total; p += 4) cells.push(key(sx + x * p, sy + y * p));
      if (sx < -200 || sy < -60 || sx > W + 200 || sy > H + 60 || cells.some((c) => used.has(c))) continue;
      // 글자 둘레 한 칸까지 차지해 옆 글자와 붙지 않게
      for (let p = 0; p <= total; p += 4) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) used.add(key(sx + x * p + i * cell, sy + y * p + j * cell));
      g.save(); g.translate(x * r1, y * r1); g.rotate(flip ? ang + Math.PI : ang);
      g.globalAlpha = on ? 1 : 0.5;
      const dir = flip ? -1 : 1;                       // 글자가 쌓이는 방향
      // 노선 배지 (노선 색 동그라미, 런던은 글자 없는 점)
      const bx = dir * bw / 2 * k;
      g.fillStyle = on ? r.color : OFF; g.beginPath(); g.arc(bx, 0, (r.badge ? 9 : 6) * k, 0, Math.PI * 2); g.fill();
      if (r.badge) {
        g.fillStyle = on ? textOn(r.color) : C.fg4; g.font = `700 ${(r.badge.length > 1 ? 11 : 12) * k}px ${NUM}`;
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(r.badge.slice(0, 2), bx, 0.5 * k);
      }
      // 막차 시각 (크게) + 행선지 (작게)
      g.textAlign = flip ? 'right' : 'left'; g.textBaseline = 'middle';
      g.font = `700 ${FS * k}px ${NUM}`; g.fillStyle = on ? C.fg : C.fg4;
      g.fillText(tt, dir * (bw + 5) * k, 0.5 * k);
      g.font = `600 ${12 * k}px Pretendard, sans-serif`; g.fillStyle = on ? C.fg3 : C.fg4;
      g.fillText(dest, dir * (bw + 5 + w1 + 6) * k, 0);
      g.restore(); g.globalAlpha = 1;
    }
  }

  function empty(k) {
    g.fillStyle = C.fg3; g.font = `600 ${14 * k}px Pretendard, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(raw ? '이 도시는 막차 자료가 없어요' : '불러오는 중…', 0, -28 * k);
  }

  // 아래 숫자: 도심에서 아직 탈 수 있는 막차 / 전체, 유지율, 절반이 끊기는 시각
  function stats(d) {
    $('clock').textContent = hhmm(st.t);
    $('slider').value = st.t;
    if (!d) { $('stats').textContent = ''; return; }
    const n = d.all.length, on = d.all.filter(alive).length;
    const tins = d.all.map((r) => r.tin).sort((a, b) => a - b), half = tins[Math.floor(n / 2)];
    $('stats').innerHTML = `탈 수 있는 막차 <b class="num">${on}</b> / <span class="num">${n}</span> · 유지율 <b class="num">${n ? Math.round(on / n * 100) : 0}%</b>`
      + (half === Infinity ? ` · 절반 넘게 <span class="num">24</span>시간 운행` : ` · 절반이 끊기는 시각 <span class="num">${hhmm(half)}</span>`);
  }

  // ---- 5. 화면 조각 -------------------------------------------------------
  function chips() {
    $('cities').innerHTML = CITIES.map((c) => `<button role="tab" data-city="${c.id}" aria-selected="${c.id === st.city}">${c.ko}</button>`).join('');
    $('days').innerHTML = DAYS.map((x) => `<button role="tab" data-day="${x.id}" aria-selected="${x.id === st.day}">${x.ko}</button>`).join('');
    const city = CITIES.find((c) => c.id === st.city);
    $('title').textContent = `${city.ko} 막차 지도`;
    $('titleEn').textContent = `${city.en} · LAST TRAIN MAP`;
    $('note').textContent = `막대 하나 = ${city.centerKo}에서 그 방향으로 가는 마지막 열차. 막대가 길수록 막차가 늦고, 막대 끝이 그 막차 시각입니다. 빨간 원이 막대 끝을 지나면 그 방향은 끊깁니다. ${city.note}`;
    $('credit').textContent = city.credit;
    document.title = `막차 대합실 · ${city.ko} 막차 지도`;
  }

  function url() {
    const p = new URLSearchParams({ city: st.city, day: st.day, ...(st.t !== null && { t: Math.round(st.t) }) });
    history.replaceState(null, '', `?${p}`);
  }

  async function setCity(id, keepT) {
    st.city = id; if (!keepT) st.t = null; chips(); draw(); url();
  }

  $('cities').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setCity(b.dataset.city); });
  $('days').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { st.day = +b.dataset.day; st.t = null; chips(); draw(); url(); } });
  $('slider').addEventListener('input', (e) => { st.t = +e.target.value; draw(); url(); });

  // 재생: 1초에 12분 (22:00~02:30 = 약 23초)
  let lastTs = 0;
  function tick(ts) {
    if (!st.playing) return;
    if (lastTs) st.t = Math.min(T1, st.t + (ts - lastTs) / 1000 * 12);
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
    view.x = sx - W / 2 - (sx - W / 2 - view.x) * f; view.y = sy - H / 2 - OY - (sy - H / 2 - OY - view.y) * f;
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

  // 마우스(또는 누른 곳)에서 가장 가까운 막차 선
  function hover(mx, my, tap) {
    const d = prep(st.city, st.day); if (!d) return;
    const cx = W / 2 + view.x, cy = H / 2 + OY + view.y;
    let best = null, bd = tap ? 22 : 12;
    for (const r of d.all) {
      const [r0, r1] = ends(r, 1), x = Math.sin(r.da), y = -Math.cos(r.da);
      // 점에서 선분까지 거리
      const ax = cx + x * r0 * view.s, ay = cy + y * r0 * view.s, bx = cx + x * (r1 + 60) * view.s, by = cy + y * (r1 + 60) * view.s;
      const L = Math.hypot(bx - ax, by - ay) || 1, u = Math.max(0, Math.min(1, ((mx - ax) * (bx - ax) + (my - ay) * (by - ay)) / (L * L)));
      const dist = Math.hypot(ax + (bx - ax) * u - mx, ay + (by - ay) * u - my);
      if (dist < bd) { bd = dist; best = r; }
    }
    const tip = $('tip');
    if (!best) { tip.hidden = true; return; }
    const r = best, gone = !alive(r);
    tip.innerHTML = `<strong>${r.dest}</strong>`
      + `<div class="row"><span class="sw" style="background:${r.color}"></span>${r.name}</div>`
      + (r.h24 ? `<div class="row">밤새 운행<span class="num">24h</span></div>`
        : `<div class="row${gone ? ' gone' : ''}">막차${gone ? ' (끊김)' : ''}<span class="num">${hhmm(r.tin)}</span></div>`
        + `<div class="row">${r.from}에서 ${r.to}까지 가는 마지막 열차</div>`);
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
  loadAll().then(draw).catch((e) => { console.error(e); raw = { cities: {} }; draw(); });
  setCity(st.city, true);
  window.radial = { st, data, view, draw, get raw() { return raw; } }; // 시험·발표 녹화용
})();
