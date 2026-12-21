// 막차 원형 지도 (도쿄 막차 지도처럼): 선 하나 = 도심에서 바깥으로 나가는 막차 한 편.
//   안쪽 끝 = 도심 쪽 역에서 그 막차가 떠나는 시각, 바깥 끝 = 가장 멀리 기록된 역에 닿는 시각 (반지름 = 시각).
//   각도 = 도심에서 본 그 막차의 방향 (겹치지 않게 조금씩 벌림). 바깥 끝에 노선 배지 + 행선지.
//   재생하면 도심 출발 시각이 지난 막차부터 꺼지고, 아직 달리는 열차는 점으로 바깥으로 나간다.
// 자료: data/international/radial_rays.json (pipeline/international/build_radial_rays.py 가 만든다)
//       서울 노선 색은 js/data.js 의 MAP, 해외 노선 색은 자료 파일 안의 공식 색.
(() => {
  // ---- 1. 고정값 ----------------------------------------------------------
  // 눈금: 모든 도시·요일이 같은 22:00~02:30 (원 크기·고리 간격도 같다 → 원끼리 바로 비교할 수 있다).
  // 지하철 막차는 22:16(서울 1호선 연천행)~02:17(파리 토요일)에 모두 들어간다. 1440 이상은 자정 넘음.
  // 버스 12개(서울 7·뉴욕 4·파리 1)는 02:30 넘어서까지 달려서 바깥 테두리에서 잘린다 (rad 가 02:30에서 멈춤).
  // 서울 공항N6002 는 도심을 02:40에 떠나 원 안에 선이 없지만, 퍼센트에는 그대로 들어간다.
  const T0 = 22 * 60, T1 = 26 * 60 + 30;
  const EARLY = T0;                                // 22시 전에 도심을 떠나는 '막차'는 눈금 밖이라 뺀다 (뉴욕 낮 전용 급행 1편)
  const CITIES = [
    { id: 'seoul', ko: '서울', en: 'SEOUL', centerKo: '서울시청',
      note: '1~9호선 + 코레일 수도권 노선(경의중앙선·수인분당선·서해선·경춘선·경강선, 1·3·4호선 코레일 구간) + 공항철도·신분당선. 우이신설선 등 경전철은 없습니다.',
      credit: '서울 열린데이터광장 · 서울교통공사 막차 시간표 · KRIC 9호선 운행정보(2026-02-28) · KRIC 한국철도공사·공항철도·신분당선 운행정보 · 예정 시간표' },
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
    // 지방 4개 도시 (자료: data/out/regional/radial_rays_regional.json, pipeline/build_radial_regional.py)
    { id: 'busan', ko: '부산', en: 'BUSAN', centerKo: '부산시청',
      note: '도시철도 1~4호선 + 부산김해경전철 + 동해선(부산~울산).',
      credit: 'KRIC 철도산업정보센터 도시철도 운행정보 · 예정 시간표' },
    { id: 'daegu', ko: '대구', en: 'DAEGU', centerKo: '대구시청',
      note: '도시철도 1~3호선 + 대경선(구미~경산).',
      credit: 'KRIC 철도산업정보센터 도시철도 운행정보 · 예정 시간표' },
    { id: 'gwangju', ko: '광주', en: 'GWANGJU', centerKo: '광주시청',
      note: '도시철도 1호선 한 개 노선.',
      credit: 'KRIC 철도산업정보센터 도시철도 운행정보 · 예정 시간표' },
    { id: 'daejeon', ko: '대전', en: 'DAEJEON', centerKo: '대전시청',
      note: '도시철도 1호선 한 개 노선.',
      credit: 'KRIC 철도산업정보센터 도시철도 운행정보 · 예정 시간표' },
  ];
  const TOEI = { '浅草線': 'A', '三田線': 'I', '新宿線': 'S', '大江戸線': 'E' }; // 도에이 공식 노선 기호
  const OFF = '#252C3C'; // 꺼진 노선 색 (디자인 규칙 1-4: 노선도 색)
  const css = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const C = { ink: css('--ink'), bg2: css('--bg-2'), line: css('--line'), line2: css('--line-2'), fg: css('--fg'), fg2: css('--fg-2'), fg3: css('--fg-3'), fg4: css('--fg-4'), bad: css('--bad') };
  const NUM = "'Zalando Sans Expanded', Pretendard, sans-serif";

  // ---- 2. 상태 ------------------------------------------------------------
  const q = new URLSearchParams(location.search);
  // 비교 화면(compare.html) 안에 넣을 때: ?embed=1 → 지도만 보이고, 시각은 바깥 화면이 알려 준다 (postMessage)
  const EMBED = q.has('embed');
  // 버스 막차: ?mode=bus → 같은 그림에 버스 자료(radial_bus.json)를 넣는다. 선 하나 = 버스 노선 하나 (서울·도쿄·뉴욕·런던·파리만)
  // 지하철+버스: ?mode=all → 두 자료를 한 원에. 지하철 = 굵은 노선 색 실선, 버스 = 얇은 흰 실선 (밤새 다니는 노선도 실선, 바깥 '24시간' 테두리까지 이어짐. 다른 보기도 모두 실선)
  const BUS = q.get('mode') === 'bus', ALL = q.get('mode') === 'all', MODE = ALL ? 'all' : BUS ? 'bus' : 'train', KIND = ALL ? '지하철·버스 막차' : BUS ? '버스 막차' : '막차';
  // 버스 선 색 = 도심에서 떠나는 막차 시간대. [이 시각 전까지, 색, 이름]. megamap-world/world.js 의 BANDS 와 같은 값
  const BANDS = [[22 * 60, '#C24FB8', '22시 전'], [23 * 60, '#7A5CF0', '22시대'], [24 * 60, '#2C9BF0', '23시대'], [25 * 60, '#10B08C', '0시대'], [Infinity, '#F0C832', '1시 이후']], BUS_NIGHT = '#FFF3C4';
  if (BUS || ALL) {
    CITIES.splice(5); // 지방 도시는 정류장별 버스 막차 자료가 없다
    const info = {
      seoul: ['시내·마을·공항버스 (시외버스는 없음). 공항버스는 공항 가는 방향만 셉니다. 2025년 3월 평일 시간표라 지금과 다를 수 있고, 실제보다 이르게 적힌 노선이 있습니다.', '국가교통DB 대중교통 GTFS (2025년 3월) · 예정 시간표'],
      tokyo: ['도에이 버스 등 자료를 구한 회사만. 도심에는 자료 없는 버스(미나토구 지이버스, 도쿄 BRT 등)가 더 있습니다.', '도쿄도 교통국 GTFS (CC BY 4.0) · 공공교통 오픈데이터센터(ODPT) · 예정 시간표'],
      nyc: ['MTA 버스와 NJ Transit 등 통근버스.', 'MTA · NJ TRANSIT · NICE · Bee-Line · Academy GTFS · 예정 시간표'],
      london: ['TfL 런던 버스와 시 밖에서 오는 일부 버스.', 'Powered by TfL Open Data · Intalink · Metrobus · Green Line · Carousel · 예정 시간표'],
      paris: ['일드프랑스 버스와 심야버스 녹틸리앙(N).', 'Île-de-France Mobilités GTFS · 예정 시간표'],
    };
    for (const c of CITIES) [c.note, c.credit] = ALL ? [`지하철: ${c.note} 버스: ${info[c.id][0]}`, `${c.credit.replace(' · 예정 시간표', '')} · ${info[c.id][1]}`] : info[c.id];
  }
  const AUTO = !EMBED && q.get('play') !== '0'; // 자동 재생 (비교 화면 안에서는 비교 화면이 시각을 보내 주므로 끔, play=0이면 멈춘 채로)
  if (EMBED) document.documentElement.classList.add('embed');
  const st = {
    city: CITIES.some((c) => c.id === q.get('city')) ? q.get('city') : 'seoul',
    day: 0, // 평일만 보여 준다 (주말·공휴일 버튼은 뺌)
    t: q.has('t') ? +q.get('t') : null, // 처음 시각 (없으면 눈금 시작)
    playing: false,
  };
  let raw = null, rawBus = null; // radial_rays.json(지하철) 전체, radial_bus.json(버스) 전체
  const data = {};     // "도시|요일" → { rays, h24 } (그릴 준비가 된 선들)
  const view = { s: 1, x: 0, y: 0 };  // 확대 배율, 화면 가운데에서 원 중심까지 옮긴 거리(css px)
  const cv = document.getElementById('cv'), g = cv.getContext('2d');
  let ui = [];
  let W = 0, H = 0, dpr = 1, R = 300, raf = 0, OY = 0, FS = 14, R0 = 300; // OY = 원 중심을 위아래로 옮기는 값
  const $ = (id) => document.getElementById(id);

  // ---- 3. 자료 읽기 -------------------------------------------------------
  async function loadAll() {
    const get = (f) => fetch(`../../data/international/${f}.json`).then((r) => r.json());
    const [train, bus] = await Promise.all([BUS ? null : get('radial_rays'), BUS || ALL ? get('radial_bus') : null]);
    rawBus = bus; raw = train || bus;
    if (BUS || ALL) return;
    // 지방 4개 도시는 따로 만든 파일을 읽어 같은 자리(raw.cities)에 붙인다
    const reg = await fetch('../../data/out/regional/radial_rays_regional.json').then((r) => r.json()).catch(() => null);
    if (reg) Object.assign(raw.cities, reg.cities);
  }

  // 노선 색과 배지 글자
  function lineInfo(city, line, h24, tin, bus) {
    if (bus) return { color: ALL ? C.fg : h24 ? BUS_NIGHT : BANDS.find(([end]) => tin < end)[1], badge: '', name: `${line}번`.replace(/번번$/, '번'), label: line }; // 바깥 글자는 노선 번호
    if (city === 'seoul') {
      const l = MAP.lines.find((x) => x.id === line); // js/data.js 의 노선 색 그대로
      const c = raw.cities.seoul;                     // 코레일 노선(경의중앙선 등)은 자료 파일의 색·이름·배지
      return { color: l?.c || c.lines?.[line] || C.fg4, badge: c.badges?.[line] || line, name: c.names?.[line] || `${line}호선` };
    }
    const own = raw.cities[city].lines[line] || C.fg4, color = own === '#000000' ? C.fg2 : own; // 검정 노선(런던 노던선)은 어두운 바탕에서 안 보여 밝은 회색으로 (밤 지도와 같음)
    const fromData = raw.cities[city].badges?.[line];  // 자료 파일에 공식 노선 기호가 있으면 (도쿄: A·I·S·E, G·M·H·T·C·Y·Z·N·F)
    const badge = fromData !== undefined ? fromData : city === 'tokyo' ? TOEI[line] || '' : city === 'london' ? '' : line.replace(/X$/, '');
    const named = raw.cities[city].names?.[line];      // 자료 파일에 노선 이름이 있으면 (지방: 1호선, 동해선 …)
    return { color, badge, name: named || (city === 'nyc' || city === 'paris' ? `${line} 노선` : line) };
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
    const parts = [[BUS ? null : raw, false], [rawBus, true]].filter(([j]) => j?.cities[city]).map(([j, bus]) => ({ ...j.cities[city], bus }));
    const rays = parts.flatMap((c) => c.days[day].filter((r) => r.tin >= EARLY).map((r) => ({ ...r, ...lineInfo(city, r.line, false, r.tin, c.bus), bus: c.bus, h24: false })));
    const h24 = parts.flatMap((c) => c.h24[day].map((r) => ({ ...r, ...lineInfo(city, r.line, true, null, c.bus), bus: c.bus, h24: true, tin: Infinity })));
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
  const RIM = () => rad(T1) + 14;
  const RING_A = Math.PI * 0.75; // 시간 눈금 글자를 쓰는 방향 (오른쪽 아래)
  // 시간 눈금 글자: 글자 사이가 18px보다 좁으면 30분 → 1시간 → 2시간마다로 줄인다 (글자끼리 겹치지 않게)
  const ringTimes = () => { let step = 30; while (step < 120 && (rad(T0 + step) - rad(T0)) * view.s < 18) step *= 2; const out = []; for (let t = T0 + step; t <= T1; t += step) out.push(t); return out; };   // 24시간 선이 닿는 바깥 테두리
  // 흔들리지 않는 숫자: 글자마다 폭이 같은 칸에 넣고, 가장 긴 값(max, 예: '100%')보다 짧으면 앞을 안 보이는 글자로 채운다
  const cell = (ch, off) => { const tag = /\d/.test(ch) ? 'i' : 'u'; return `<${tag}${off ? ' class="off"' : ''}>${ch}</${tag}>`; }; // .off = 자리만 차지하고 안 보임
  const cells = (text, max = text) => `<span class="cells">${[...max.slice(0, Math.max(0, max.length - text.length))].map((ch) => cell(ch, true)).join('')}${[...text].map((ch) => cell(ch)).join('')}</span>`;
  const hhmm = (t) => { const m = Math.round(t) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const alive = (r) => r.h24 || st.t < r.tin;     // 아직 도심에서 탈 수 있는 막차
  const ends = (r, k) => [r.h24 ? rad(T0) : rad(r.tin), r.h24 ? RIM() * 1 : rad(r.tout)];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    // 바깥에 행선지 글자가 들어갈 자리를 남긴다 (좁은 화면은 확대해서 보기)
    // 큰 화면: 아래 재생판(약 230px)을 피하려고 원을 조금 위로 올리고, 바깥 글자 자리(약 160px)를 남긴다
    // 화면 조각(제목·도시 버튼·확대 버튼·재생판·설명) 자리: 행선지 글자가 이 위로는 안 올라가게 기억해 둔다
    ui = EMBED ? [] : ['.title', '.pick', '.zoom', '.player', '#note', '#credit'].map((q) => document.querySelector(q)?.getBoundingClientRect()).filter((r) => r && r.width);
    // 원 크기: 위 제목(휴대폰은 도시 버튼) 아래 ~ 재생판 위 사이를 꽉 채운다
    const top = Math.max(0, ...ui.filter((r) => r.top < H / 3 && r.left < W / 2 + 60 && r.right > W / 2 - 60).map((r) => r.bottom));
    const bottom = Math.min(H, ...ui.filter((r) => r.top > H / 2 && r.left < W / 2 + 60 && r.right > W / 2 - 60).map((r) => r.top));
    OY = (top + bottom) / 2 - H / 2;
    R0 = W < 820 ? Math.min(W * 0.36, (bottom - top) / 2 - 40) : Math.max(150, Math.min((bottom - top) / 2 - 44, W / 2 - 230));
    FS = W < 820 ? 11 : 12; // 행선지 글자 크기 (겹치지 않게 작게: 큰 화면 12px, 휴대폰 11px)
    if (EMBED) { OY = 0; R0 = Math.max(70, (Math.min(W, H) / 2 - 78) / 0.97); FS = 11; } // 비교 화면 칸: 바깥 글자 자리(약 80px)만 남기고 꽉 차게 // 바깥 글자 자리만 남기고 꽉 차게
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
    const a = RING_A; // 오른쪽 아래 대각선
    for (const t of ringTimes()) {
      const r = rad(t);
      g.save(); g.translate(Math.sin(a) * r, -Math.cos(a) * r); g.rotate(a - Math.PI);
      g.fillStyle = C.ink; g.fillRect(-19 * k, -6 * k, 38 * k, 12 * k);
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
  const short = (t) => { const n = EMBED ? 12 : 16; return t.length > n ? `${t.slice(0, n - 1)}…` : t; }; // 비교 화면 안에서는 더 짧게

  // 밝은 노선 색(노랑 등) 위에는 어두운 글자, 나머지는 밝은 글자
  function textOn(hex) {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * gg + 0.114 * b) / 255 > 0.6 ? C.ink : C.fg;
  }

  function rays(d, k) {
    // 꺼진 것 먼저, 켜진 것을 위에
    const list = [...d.all].sort((p, q) => alive(p) - alive(q) || q.bus - p.bus); // 합쳐 보기: 버스 위에 지하철
    g.lineCap = 'round';
    for (const r of list) {
      const on = alive(r), [r0, r1] = ends(r, k), x = Math.sin(r.da), y = -Math.cos(r.da);
      if (!r.h24) { // 가는 선: 가운데(22:00)부터 막차가 떠날 때까지 = 이 방향 열차가 아직 다니는 시간
        g.strokeStyle = on ? r.color : OFF; g.lineWidth = 1 * k; g.globalAlpha = on ? 0.35 : 1;
        g.beginPath(); g.moveTo(x * rad(T0), y * rad(T0)); g.lineTo(x * r0, y * r0); g.stroke(); g.globalAlpha = 1;
      }
      g.strokeStyle = on ? r.color : OFF; g.lineWidth = (on ? (ALL ? (r.bus ? 1 : r.h24 ? 3 : 4) : r.h24 || r.bus ? 2 : 3) : ALL && r.bus ? 0.75 : 1.5) * k; // 선끼리 덜 겹치게 얇게
      // 밤새 다니는 노선도 실선 (모든 보기). 밤새인지는 바깥 '24시간' 테두리까지 가는지로 알 수 있다
      g.beginPath(); g.moveTo(x * r0, y * r0); g.lineTo(x * r1, y * r1); g.stroke();
      if (!r.h24) { // 안쪽 끝 = 도심 출발 점
        g.fillStyle = on ? r.color : OFF; g.beginPath(); g.arc(x * r0, y * r0, (on ? 3 : 1.8) * k, 0, Math.PI * 2); g.fill();
        g.fillStyle = C.ink; g.beginPath(); g.arc(x * r0, y * r0, (on ? 1.2 : 0.7) * k, 0, Math.PI * 2); g.fill();
      }
      // 이미 떠난 막차가 아직 달리는 중이면, 지금 위치에 점 (도심에선 못 타지만 열차는 바깥으로 가는 중)
      if (!on && st.t < r.tout) {
        const rr = rad(st.t);
        g.fillStyle = r.color; g.beginPath(); g.arc(x * rr, y * rr, 3 * k, 0, Math.PI * 2); g.fill();
      }
    }
    labels(d, k);
  }

  // 바깥 끝: 노선 배지 + 행선지 (12px, 휴대폰·비교 화면 11px) + 도심 출발 시각 (11px). 선 방향을 따라 눕혀 쓰고, 왼쪽 절반은 뒤집지 않게.
  function labels(d, k) {
    const cell = 8, used = new Set();
    const cx = W / 2 + view.x, cy = H / 2 + OY + view.y;
    const key = (x, y) => `${Math.round(x / cell)},${Math.round(y / cell)}`;
    for (const r of ui) for (let x = r.left - 4; x <= r.right + 4; x += cell) for (let y = r.top - 4; y <= r.bottom + 4; y += cell) used.add(key(x, y)); // 화면 조각 자리
    // 시간 눈금 글자 자리는 미리 비워 둔다 (행선지 글자가 덮지 않게)
    for (const t of ringTimes()) {
      const px = cx + Math.sin(RING_A) * rad(t) * view.s, py = cy - Math.cos(RING_A) * rad(t) * view.s;
      for (let p = -20; p <= 20; p += 4) used.add(key(px + 0.707 * p, py - 0.707 * p));
    }
    { const ny = cy - ((d.h24.length ? RIM() : rad(T1)) + 16) * view.s; for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) used.add(key(cx + i * cell, ny + j * cell)); } // '북' 글자 자리
    const list = [...d.all].sort((p, q) => alive(q) - alive(p) || p.bus - q.bus || (q.tin === Infinity ? -1 : 0) || q.tin - p.tin);
    for (const r of list) {
      const on = alive(r), x = Math.sin(r.da), y = -Math.cos(r.da);
      const r1 = ends(r, k)[1] + 6 * k;
      const ang = r.da - Math.PI / 2, flip = Math.cos(ang) < 0;
      g.font = `700 ${FS * k}px Pretendard, sans-serif`;
      const dest = short(r.label || r.dest), w1 = g.measureText(dest).width / k;
      g.font = `700 ${11 * k}px ${NUM}`;
      const tt = r.h24 ? '' : hhmm(r.tin), w2 = tt ? g.measureText(tt).width / k + 6 : 0;
      // 배지 폭: 글자 하나·둘은 동그라미(18px), 한글 두 글자(경의·수인…)는 알약 모양으로 넓게
      const bt = r.badge ? r.badge.slice(0, 2) : '', kor = /[가-힣]/.test(bt);
      g.font = `700 11px Pretendard, sans-serif`;
      const bw = r.bus ? -4 : kor ? g.measureText(bt).width + 8 : 15, // 버스는 배지 없이 번호만
        total = bw + 4 + w1 + w2;
      // 겹침 검사 (화면 좌표)
      const sx = cx + x * r1 * view.s, sy = cy + y * r1 * view.s, cells = [];
      for (let p = 0; p <= total; p += 4) for (const o of [-5, 0, 5]) cells.push(key(sx + x * p - y * o, sy + y * p + x * o)); // 글자 높이만큼 위아래도 검사
      if (sx < -200 || sy < -60 || sx > W + 200 || sy > H + 60 || cells.some((c) => used.has(c))) continue;
      // 비교 화면 안(작은 칸)에서는 글자 끝까지 칸 안에 들어가는 것만 쓴다 (가장자리에서 잘리지 않게)
      if (EMBED || W < 820) { // 작은 화면: 글자 끝까지 화면 안에 들어가는 것만 (가장자리에서 잘리지 않게)
        const ex = sx + x * total, ey = sy + y * total, pad = 6;
        if (Math.min(sx, ex) < pad || Math.max(sx, ex) > W - pad || Math.min(sy, ey) < pad + 8 || Math.max(sy, ey) > H - pad - 8) continue;
      }
      // 글자 둘레 한 칸까지 차지해 옆 글자와 붙지 않게
      for (let p = 0; p <= total; p += 4) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) used.add(key(sx + x * p + i * cell, sy + y * p + j * cell));
      g.save(); g.translate(x * r1, y * r1); g.rotate(flip ? ang + Math.PI : ang);
      g.globalAlpha = on ? 1 : 0.5;
      const dir = flip ? -1 : 1;                       // 글자가 쌓이는 방향
      // 노선 배지 (노선 색 동그라미, 런던은 글자 없는 점)
      const bx = dir * bw / 2 * k;
      g.fillStyle = on ? r.color : OFF; g.beginPath();
      if (r.bus); else if (kor) g.roundRect(bx - bw / 2 * k, -7.5 * k, bw * k, 15 * k, 7.5 * k);
      else g.arc(bx, 0, (r.badge ? 7.5 : 5) * k, 0, Math.PI * 2);
      g.fill();
      if (r.badge) {
        g.fillStyle = on ? textOn(r.color) : C.fg4;
        g.font = kor ? `700 ${11 * k}px Pretendard, sans-serif` : `700 ${11 * k}px ${NUM}`;
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(bt, bx, 0.5 * k);
      }
      // 행선지 + 출발 시각
      g.textAlign = flip ? 'right' : 'left'; g.textBaseline = 'middle';
      g.font = `700 ${FS * k}px Pretendard, sans-serif`; g.fillStyle = on ? C.fg : C.fg4;
      g.fillText(dest, dir * (bw + 4) * k, 0);
      if (tt) { g.font = `700 ${11 * k}px ${NUM}`; g.fillStyle = on ? C.fg3 : C.fg4; g.fillText(tt, dir * (bw + 4 + w1 + 6) * k, 0.5 * k); }
      g.restore(); g.globalAlpha = 1;
    }
  }

  function empty(k) {
    g.fillStyle = C.fg3; g.font = `600 ${14 * k}px Pretendard, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(raw ? '이 도시는 막차 자료가 없어요' : '불러오는 중…', 0, -28 * k);
  }

  // 아래 숫자: 도심에서 아직 탈 수 있는 막차 / 전체, 유지율, 절반이 끊기는 시각
  function stats(d) {
    $('clock').innerHTML = cells(hhmm(st.t));
    $('slider').value = st.t;
    if (!d) { $('stats').textContent = ''; return; }
    const n = d.all.length, on = d.all.filter(alive).length;
    const tins = d.all.map((r) => r.tin).sort((a, b) => a - b), half = tins[Math.floor(n / 2)];
    $('stats').innerHTML = `탈 수 있는 ${KIND} <b class="num">${cells(String(on), String(n))}</b> / <span class="num">${n}</span> · 유지율 <b class="num">${cells(`${n ? Math.round(on / n * 100) : 0}%`, '100%')}</b>`
      + (half === Infinity ? ` · 절반 넘게 <span class="num">24</span>시간 운행` : ` · <span class="keep">절반이 끊기는 시각 <span class="num">${hhmm(half)}</span></span>`);
  }

  // ---- 5. 화면 조각 -------------------------------------------------------
  function chips() {
    $('cities').innerHTML = CITIES.map((c) => `<button role="tab" data-city="${c.id}" aria-selected="${c.id === st.city}">${c.ko}</button>`).join('');
    const city = CITIES.find((c) => c.id === st.city);
    $('title').textContent = `${city.ko} ${KIND} 지도`;
    $('titleEn').textContent = `${city.en} · LAST ${ALL ? 'TRAIN + BUS' : BUS ? 'BUS' : 'TRAIN'} MAP`;
    $('note').textContent = ALL
      ? `굵은 색 선 = ${city.centerKo} 근처에서 나가는 지하철 막차 한 편, 얇은 흰 선 = 2km 안에서 나가는 버스 노선 하나의 막차. 안쪽 끝은 도심 출발 시각, 바깥 끝은 가장 멀리 닿는 시각입니다. 바깥 \'24시간\' 테두리까지 이어진 선은 밤새 다닙니다. 원은 02:30까지 그리고, 그보다 늦게 달리는 버스는 테두리에서 자릅니다. ${city.note}`
      : BUS
      ? `선 하나 = ${city.centerKo} 2km 안에서 출발해 바깥으로 가는 버스 노선 하나의 막차. 굵은 선의 안쪽 끝은 도심 출발 시각, 바깥 끝은 가장 멀리 닿는 시각입니다. ${city.note}`
      : `선 하나 = ${city.centerKo} 근처에서 출발해 바깥으로 가는 막차 한 편. 가는 선은 막차가 떠나기 전까지, 굵은 선의 안쪽 끝은 도심 출발 시각, 바깥 끝은 가장 멀리 닿는 시각입니다. ${city.note}`;
    $('credit').textContent = city.credit;
    const cover = rawBus?.cover?.[st.city]; // 버스만: 시간표를 구해 넣은 노선 비율과 빠진 이유
    $('cover').hidden = !cover; $('key').hidden = !BUS; $('keyAll').hidden = !ALL;
    if (cover) $('cover').innerHTML = `<b>버스 반영률 <span class="num">약 ${cover.pct}%</span></b> ${cover.why}`;
    document.title = `막지노선 · ${city.ko} ${KIND} 지도`;
    document.querySelector('.cmp').href = MODE === 'train' ? 'compare.html' : `compare.html?mode=${MODE}`;
    document.querySelectorAll('.mode a').forEach((a) => { if (a.dataset.mode === MODE) a.setAttribute('aria-current', 'page'); });
  }

  function url() {
    if (EMBED) return;
    const p = new URLSearchParams({ ...(MODE !== 'train' && { mode: MODE }), city: st.city, ...(st.t !== null && { t: Math.round(st.t) }) });
    history.replaceState(null, '', `?${p}`);
  }

  async function setCity(id, keepT) {
    st.city = id; if (!keepT) st.t = null; chips(); draw(); url();
    if (!keepT && AUTO) { st.t = T0; setPlay(true); } // 도시 탭을 바꾸면 22:00부터 자동 재생
  }

  $('cities').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setCity(b.dataset.city); });
  $('slider').addEventListener('input', (e) => { st.t = +e.target.value; draw(); url(); });


  // 재생 속도 버튼: 기본(×1) = 1초에 75.6분 (22:00~02:30 약 3.6초). ×0.5 느리게, ×2·×4 빠르게
  const BASE = 108 * 0.7, RATES = [0.5, 1, 2, 4];
  let rate = 1;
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

  // ---- 6. 확대·이동·역 말풍선 ---------------------------------------------
  const zoomAt = (f, sx, sy) => {
    const s = Math.min(8, Math.max(0.6, view.s * f)); f = s / view.s;
    view.x = sx - W / 2 - (sx - W / 2 - view.x) * f; view.y = sy - H / 2 - OY - (sy - H / 2 - OY - view.y) * f;
    view.s = s; draw();
  };
  $('zin').onclick = () => zoomAt(1.6, W / 2, H / 2);
  $('zout').onclick = () => zoomAt(1 / 1.6, W / 2, H / 2);
  $('zfit').onclick = () => { Object.assign(view, { s: 1, x: 0, y: 0 }); draw(); };
  cv.addEventListener('wheel', (e) => { if (EMBED) return; e.preventDefault(); zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.offsetX, e.offsetY); }, { passive: false });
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
    tip.innerHTML = `<strong>${r.bus ? r.name : r.dest}</strong>`
      + `<div class="row"><span class="sw" style="background:${r.color}"></span>${r.bus ? `${r.dest} 방면` : r.name}</div>`
      + (r.h24 ? `<div class="row">밤새 운행<span class="num">24h</span></div>`
        : `<div class="row${gone ? ' gone' : ''}">${r.from} 출발<span class="num">${hhmm(r.tin)}</span></div>`
        + `<div class="row">${r.to} 도착<span class="num">${hhmm(r.tout)}</span></div>`);
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = `${Math.min(W - tw - 8, mx + 14)}px`; tip.style.top = `${Math.min(H - th - 8, my + 14)}px`;
  }

  // ---- 7. 시작 ------------------------------------------------------------
  window.addEventListener('resize', resize);
  // 비교 화면이 보내는 공통 시각 받기
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.data?.type !== 'radial-t') return;
    st.t = e.data.t; draw();
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { e.preventDefault(); setPlay(!st.playing); }
  });
  chips(); resize();
  // 버스: 반영률 줄 때문에 재생판 높이가 바뀌면 제목(휴대폰)과 원 크기를 다시 맞춘다
  if (MODE !== 'train' && !EMBED) new ResizeObserver(([e]) => {
    document.documentElement.style.setProperty('--above', `${Math.round(e.target.offsetHeight) + 20}px`); resize();
  }).observe(document.querySelector('.player'));
  if (AUTO) setPlay(true); // 화면을 켜면 바로 재생 시작
  Promise.all([document.fonts.load("600 11px Pretendard"), document.fonts.load("700 11px 'Zalando Sans Expanded'")]).catch(() => {}).then(draw);
  loadAll().then(() => { chips(); draw(); }).catch((e) => { console.error(e); raw = { cities: {} }; draw(); });
  setCity(st.city, true);
  window.radial = { st, data, view, draw, get raw() { return raw; } }; // 시험·발표 녹화용
})();
