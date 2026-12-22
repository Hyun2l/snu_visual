// 해외 메가맵 보기: 서울 메가맵(../megamap/megamap.js)과 같은 뷰어. 주소의 ?city= 로 도시를 고른다.
// 타일: tiles/<도시>/<버전>/<레이어>/<단계>/<x>_<y>.webp (makcha-web/tools/megamap-world/ 가 만듦)
(() => {
  const VER = 'v1';
  const CITIES = { tokyo: '도쿄', newyork: '뉴욕', london: '런던', paris: '파리' };
  const CITY = CITIES[new URLSearchParams(location.search).get('city')] ? new URLSearchParams(location.search).get('city') : 'tokyo';
  const BASE = `tiles/${CITY}/${VER}/`;
  const cv = document.getElementById('map');
  const g = cv.getContext('2d');
  document.title = `막지노선 · ${CITIES[CITY]} 메가맵`;
  document.getElementById('zall').setAttribute('aria-label', `${CITIES[CITY]} 전체 보기`);
  cv.setAttribute('aria-label', `${CITIES[CITY]} 메가맵. 끌어서 움직이고, 휠이나 두 손가락으로 확대·축소합니다. 키보드: 더하기·빼기로 확대, 화살표로 이동, 0은 도시 전체.`);
  // 자료 안내: 한 줄만 보이고 누르면 펼쳐진다 (휴대폰에서 아래쪽 버튼을 가리지 않게)
  // 도쿄는 역명·심야 버스에 ODPT 자료를 썼으므로 ODPT 이용 안내(개발자 가이드라인)를 함께 적는다
  const ODPT = '역명·심야 버스: <a href="https://www.odpt.org/" target="_blank" rel="noopener">공공교통 오픈데이터센터(ODPT)</a>. '
    + '교통사업자가 제공한 자료를 바탕으로 했지만 정확·완전하다고 보장되지 않습니다. 이 지도 내용은 교통사업자에게 직접 문의하지 마시고 '
    + '<a href="https://github.com/Hyun2l/snu_visual/issues" target="_blank" rel="noopener">여기</a>로 알려 주세요.';
  document.querySelector('.attr').innerHTML = '<details><summary>© OpenStreetMap contributors · 자료 안내</summary>'
    + `${CITY === 'tokyo' ? `<span class="src">${ODPT}</span>` : ''}<span class="src" id="busSrc"></span></details>`;
  const nav = document.getElementById('cities');
  for (const [k, v] of [['seoul', '서울'], ...Object.entries(CITIES)]) {
    const a = document.createElement('a');
    a.textContent = v; a.href = k === 'seoul' ? '../megamap/' : `?city=${k}`;
    if (k === 'seoul' && window.top !== window) { a.href = '../app.html'; a.target = '_top'; } // 메인 사이트 안에 떠 있으면 메인의 서울 지도로
    if (k === CITY) a.setAttribute('aria-current', 'page');
    nav.append(a);
  }
  const LRU = 400;
  const cache = new Map(); // key -> {img, ok}
  let M, empty = {}, dpr = 1, W = 0, H = 0;
  const view = { s: 1, x: 0, y: 0 }; // s: 화면 px / 지도 px, (x,y): 화면 가운데의 지도 좌표
  let minS = 0.01, maxS = 4, raf = 0;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const draw = () => { if (!raf) raf = requestAnimationFrame(render); };

  function tile(L, z, x, y, load) {
    const k = `${L.id}/${z}/${x}_${y}`;
    let t = cache.get(k);
    if (t) { cache.delete(k); cache.set(k, t); return t; }
    if (!load) return null;
    t = { img: new Image(), ok: false };
    t.img.decoding = 'async';
    t.img.onload = () => { t.ok = true; draw(); };
    t.img.onerror = () => { t.bad = true; };
    t.img.src = BASE + k + '.webp';
    cache.set(k, t);
    while (cache.size > LRU) cache.delete(cache.keys().next().value);
    return t;
  }

  function fit(first) {
    const sw = W / M.width, sh = H / M.height;
    // 휴대폰(세로 화면): 세로를 꽉 채우고 가로는 잘려도 됨. 넓은 화면: 전체가 다 보이게.
    const s = W < H ? sh : Math.min(sw, sh);
    minS = Math.min(sw, sh) * 0.9;
    if (first) Object.assign(view, { s, x: M.width / 2, y: M.height / 2 });
    return s;
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = Math.round(cv.clientWidth * dpr); H = Math.round(cv.clientHeight * dpr);
    cv.width = W; cv.height = H;
    if (M) { fit(false); limit(); draw(); }
  }

  function limit() {
    view.s = clamp(view.s, minS, maxS);
    const hw = W / 2 / view.s, hh = H / 2 / view.s;
    view.x = M.width > hw * 2 ? clamp(view.x, hw * 0.5, M.width - hw * 0.5) : M.width / 2;
    view.y = M.height > hh * 2 ? clamp(view.y, hh * 0.5, M.height - hh * 0.5) : M.height / 2;
  }

  function render() {
    raf = 0;
    if (!M) return; // 버스 자료가 지도 정보(tiles.json)보다 먼저 오면 기다린다
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#05070d'; g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = view.s < 1; // 원본보다 크게 볼 땐 도트를 또렷하게
    const z = clamp(M.levels - 1 + Math.ceil(Math.log2(view.s) - 1e-6), 0, M.levels - 1);
    const left = view.x - W / 2 / view.s, top = view.y - H / 2 / view.s;
    for (const L of M.layers) {
      if (L.id === '02') drawBus(left, top); // 버스 점은 지하철 노선·글자 아래에 깐다
      if (L.id === '03') drawMetro(left, top); // 지하철역 점은 노선 위, 랜드마크·글자 아래
      if (!L.on) continue;
      const lv = L.levels[z], f = lv.w / L.w; // 지도 px → 이 단계 px
      const ts = M.tile, sc = view.s / f;      // 이 단계 px → 화면 px
      const ox = L.off[0], oy = L.off[1];
      const x0 = Math.max(0, Math.floor((left - ox) * f / ts)), y0 = Math.max(0, Math.floor((top - oy) * f / ts));
      const x1 = Math.min(lv.cols - 1, Math.floor((left - ox + W / view.s) * f / ts));
      const y1 = Math.min(lv.rows - 1, Math.floor((top - oy + H / view.s) * f / ts));
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        if (empty[L.id][z].has(`${tx}_${ty}`)) continue;
        const dx = ((tx * ts) / f + ox - left) * view.s, dy = ((ty * ts) / f + oy - top) * view.s;
        const tw = Math.min(ts, lv.w - tx * ts), th = Math.min(ts, lv.h - ty * ts);
        const t = tile(L, z, tx, ty, true);
        if (t.ok) { g.drawImage(t.img, Math.round(dx), Math.round(dy), Math.round(dx + tw * sc) - Math.round(dx), Math.round(dy + th * sc) - Math.round(dy)); continue; }
        // 아직 안 왔으면: 이미 받은 더 작은 단계 타일을 늘려 그린다
        for (let pz = z - 1; pz >= 0; pz--) {
          const k = 1 << (z - pz), px = Math.floor(tx / k), py = Math.floor(ty / k);
          if (empty[L.id][pz].has(`${px}_${py}`)) break;
          const p = tile(L, pz, px, py, pz === 0);
          if (!p || !p.ok) continue;
          const sx = (tx % k) * ts / k, sy = (ty % k) * ts / k;
          g.drawImage(p.img, sx, sy, tw / k, th / k, dx, dy, tw * sc, th * sc);
          break;
        }
      }
    }
  }

  // ── 버스 막차: 정류장마다 점 하나. 시계가 그 정류장의 막차 시각을 지나면 꺼진다 ──
  // 자료: bus/<도시>.json (pipeline/international/build_megamap_bus.py). t = 0시부터 센 분, -1 = 밤새 다님
  const Q = new URLSearchParams(location.search);
  const T0 = 21 * 60, T1 = 28 * 60, SPEED = 14, HOLD = 2500; // 21시 → 새벽 4시, 1초에 14분, 끝에서 잠깐 멈췄다 다시
  const C_NODATA = '#C2C1BB'; // 시각 자료 없음: 회색 테두리 (DESIGN.md --fg-2)
  // 점 색 = 그 정류장의 막차 시간대 (네 도시 같은 기준). [이 시각 전까지, 색, 이름]. radial/radial.js 의 BANDS 와 같은 값
  const BANDS = [[22 * 60, '#C24FB8', '22시 전'], [23 * 60, '#7A5CF0', '22시대'], [24 * 60, '#2C9BF0', '23시대'], [25 * 60, '#10B08C', '0시대'], [Infinity, '#F0C832', '1시 이후']];
  const C_NIGHT = '#FFF3C4', C_OFF = '#252C3C'; // 밤새 다님 / 끊김 (DESIGN.md 1-4 꺼진 노선 색)
  const bus = { d: null, gap: null, on: true, metro: null, metroOn: true, t: Q.has('t') ? clamp(+Q.get('t') || T0, T0, T1) : T0, play: Q.get('play') !== '0' && !matchMedia('(prefers-reduced-motion: reduce)').matches, hold: 0 };
  const alive = (t) => t < 0 || t >= bus.t;

  function drawBus(left, top) {
    if (!bus.d || !bus.on) return;
    const { x, y, t } = bus.d, n = x.length, now = Math.floor(bus.t);
    const css = view.s / dpr; // 지도 1px 이 화면에서 몇 CSS px 인지
    const base = clamp(css * 14, 1.8, 7) * dpr, edge = base >= 4 * dpr ? Math.round(dpr) : 0;
    // 시각 자료가 없는 정류장: 맨 아래에 회색 테두리로만. 시계와 상관없이 그대로 있고 % 에도 안 들어간다
    if (bus.gap) {
      const size = Math.max(Math.round(3 * dpr), Math.round(base)), line = Math.max(1, Math.round(dpr * 0.75)), h = size / 2; // 멀리서도 네모 테두리로 보이게 조금 크게
      g.fillStyle = C_NODATA; g.globalAlpha = base >= 4 * dpr ? 0.85 : 0.45; // 멀리서는 흐리게: 파란 점이 먼저 보이도록
      for (let i = 0; i < bus.gap.x.length; i++) {
        const sx = Math.round((bus.gap.x[i] - left) * view.s - h), sy = Math.round((bus.gap.y[i] - top) * view.s - h);
        if (sx < -size || sy < -size || sx > W || sy > H) continue;
        g.fillRect(sx, sy, size, line); g.fillRect(sx, sy + size - line, size, line);
        g.fillRect(sx, sy + line, line, size - line * 2); g.fillRect(sx + size - line, sy + line, line, size - line * 2);
      }
      g.globalAlpha = 1;
    }
    // 꺼진 점 → 아직 남은 점(막차가 이른 것부터) → 밤새 다니는 점 순서로 칠해서, 늦게까지 켜진 점이 위에 오게
    const on = BANDS.map(([end, color], i) => [color, (v) => v >= now && v < end && v >= (i ? BANDS[i - 1][0] : 0), base]);
    for (const [color, pick, r] of [[C_OFF, (v) => v >= 0 && v < now, base], ...on, [C_NIGHT, (v) => v < 0, base * 1.3]]) {
      const size = Math.max(1, Math.round(r)), h = size / 2, hit = [];
      for (let i = 0; i < n; i++) {
        if (!pick(t[i])) continue;
        const sx = (x[i] - left) * view.s - h, sy = (y[i] - top) * view.s - h;
        if (sx > -size && sy > -size && sx < W && sy < H) hit.push(Math.round(sx), Math.round(sy));
      }
      if (edge) { g.fillStyle = '#05070d'; for (let i = 0; i < hit.length; i += 2) g.fillRect(hit[i] - edge, hit[i + 1] - edge, size + edge * 2, size + edge * 2); }
      g.fillStyle = color;
      for (let i = 0; i < hit.length; i += 2) g.fillRect(hit[i], hit[i + 1], size, size);
    }
  }

  // ── 지하철 막차: 역마다 둥근 점 하나 (버스 정류장은 네모). 색은 버스와 같은 막차 시간대 ──
  // 자료: metro/<도시>.json (pipeline/international/build_megamap_metro.py)
  function drawMetro(left, top) {
    if (!bus.metro || !bus.metroOn) return;
    const { x, y, t } = bus.metro, now = Math.floor(bus.t);
    const r = clamp(view.s / dpr * 24, 4, 11) * dpr;
    const colorOf = (v) => v < 0 ? C_NIGHT : v < now ? C_OFF : BANDS.find(([end]) => v < end)[1];
    for (const lit of [false, true]) for (let i = 0; i < x.length; i++) { // 꺼진 역 먼저, 켜진 역을 위에
      if (alive(t[i]) !== lit) continue;
      const sx = (x[i] - left) * view.s, sy = (y[i] - top) * view.s;
      if (sx < -r * 2 || sy < -r * 2 || sx > W + r * 2 || sy > H + r * 2) continue;
      g.beginPath(); g.arc(sx, sy, r + 1.5 * dpr, 0, Math.PI * 2); g.fillStyle = lit ? '#F3F1E7' : '#45464C'; g.fill(); // 테두리 (--fg / --line-2)
      g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fillStyle = '#05070d'; g.fill();
      g.beginPath(); g.arc(sx, sy, r - dpr, 0, Math.PI * 2); g.fillStyle = colorOf(t[i]); g.fill();
    }
  }

  const $ = (id) => document.getElementById(id);
  const two = (v) => String(v).padStart(2, '0');
  // 흔들리지 않는 숫자: 글자마다 폭이 같은 칸에 넣고, 가장 긴 값(max, 예: '100%')보다 짧으면 앞을 안 보이는 글자로 채운다
  const cell = (ch, off) => { const tag = /\d/.test(ch) ? 'i' : 'u'; return `<${tag}${off ? ' class="off"' : ''}>${ch}</${tag}>`; }; // .off = 자리만 차지하고 안 보임
  const cells = (text, max = text) => `<span class="cells">${[...max.slice(0, Math.max(0, max.length - text.length))].map((ch) => cell(ch, true)).join('')}${[...text].map((ch) => cell(ch)).join('')}</span>`;
  function busPanel() {
    const m = Math.floor(bus.t), hhmm = two(Math.floor(m / 60) % 24) + two(m % 60);
    document.querySelectorAll('#busClock i').forEach((el, i) => { el.textContent = hhmm[i]; }); // 숫자마다 칸이 정해져 있어 안 흔들린다
    $('busRange').value = m;
    $('busRange').setAttribute('aria-valuetext', `${hhmm.slice(0, 2)}시 ${hhmm.slice(2)}분`);
    // 지하철·버스 따로, 그리고 합쳐서 (합계 = 남은 역과 정류장을 더한 수 / 전체를 더한 수)
    const count = (d) => [d.t.reduce((a, t) => a + alive(t), 0), d.t.length];
    const rail = bus.metro ? count(bus.metro) : [0, 0], road = count(bus.d);
    for (const [id, [left, all]] of [['sum', [rail[0] + road[0], rail[1] + road[1]]], ['rail', rail], ['road', road]]) {
      if (!all) continue;
      $(`${id}Pct`).innerHTML = cells(`${left && left < all ? clamp(Math.round(left / all * 100), 1, 99) : left ? 100 : 0}%`, '100%');
      $(`${id}Cnt`).innerHTML = `${cells(left.toLocaleString('en-US'), all.toLocaleString('en-US'))}<wbr>/${all.toLocaleString('en-US')}`;
    }
  }
  function busState() {
    $('busPlay').setAttribute('aria-label', bus.play ? '멈추기' : '재생'); $('busPlay').firstElementChild.className = bus.play ? 'pz' : 'pl';
    $('bus').hidden = !bus.d || !(bus.on || (bus.metroOn && bus.metro)); // 둘 다 끄면 시계도 숨긴다
    dock();
  }
  // 휴대폰: 아래 패널 높이만큼 도시·확대 버튼을 위로 올린다
  const dock = () => document.body.style.setProperty('--dock', `${$('bus').hidden ? 0 : $('bus').offsetHeight + 8}px`);
  let prev = 0;
  function tick(ts) {
    const dt = Math.min(ts - prev, 100); prev = ts;
    if (bus.play && !$('bus').hidden) {
      const was = Math.floor(bus.t);
      if (bus.t >= T1) { bus.hold += dt; if (bus.hold > HOLD) { bus.t = T0; bus.hold = 0; } } else bus.t = Math.min(T1, bus.t + dt / 1000 * SPEED * rate);
      if (Math.floor(bus.t) !== was) { busPanel(); draw(); }
    }
    requestAnimationFrame(tick);
  }
  new ResizeObserver(dock).observe($('bus')); // 글꼴이 늦게 오거나 줄이 바뀌어 패널 높이가 달라져도 다시 맞춘다
  // 재생 속도 버튼: ×1 = 1초에 14분. 도시를 바꿔도 고른 속도가 이어지게 탭이 열려 있는 동안 기억한다 (모양은 radial/ 과 같음)
  const RATES = [0.5, 1, 2, 4];
  let rate = RATES.find((x) => x === +sessionStorage.getItem('world-rate')) || 1;
  function speedChips() {
    $('speed').innerHTML = '<span>재생 속도</span>' + RATES.map((x) => `<button class="num" data-rate="${x}" aria-pressed="${x === rate}" aria-label="재생 속도 ${x}배">×${x}</button>`).join('');
  }
  $('speed').onclick = (e) => { const b = e.target.closest('button'); if (b) { rate = +b.dataset.rate; sessionStorage.setItem('world-rate', rate); speedChips(); } };
  speedChips();
  $('busPlay').onclick = () => { bus.play = !bus.play; if (bus.play && bus.t >= T1) bus.t = T0; bus.hold = 0; busState(); busPanel(); draw(); };
  $('busRange').min = T0; $('busRange').max = T1;
  $('busRange').oninput = (e) => { bus.t = +e.target.value; bus.play = false; bus.hold = 0; busState(); busPanel(); draw(); };

  const load = (f, dir = 'bus') => fetch(`${dir}/${f}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  // 도쿄만: 버스는 서지만 시각 자료를 못 구한 정류장 (makcha-web/tools/megamap-world/busgap.js)
  Promise.all([load(CITY), CITY === 'tokyo' ? load('tokyo_nodata') : null, load(CITY, 'metro').catch(() => null)]).then(([d, gap, metro]) => {
    bus.d = d; bus.gap = gap; bus.metro = metro;
    if (metro) $('railWhy').textContent = metro.about; else for (const id of ['sumBox', 'railBox', 'railCover']) $(id).hidden = true; // 지하철 자료를 못 읽으면 버스만
    if (gap) { $('busKnown').hidden = false; $('keyNo').hidden = false; $('keyNoCnt').textContent = gap.x.length.toLocaleString('en-US'); }
    // 반영률: 이 도시 버스 노선 가운데 시간표를 구해 넣은 비율과 빠진 이유
    $('covPct').textContent = `약 ${d.cover.pct}%`; $('covWhy').textContent = d.cover.why;
    // 한계점: 빠진 자료를 작은 글씨로. 한 줄 요약은 늘 보이고, 누르면 전부 펼쳐진다
    $('limShort').textContent = `한계점: ${d.limit}`;
    $('limFull').textContent = `${d.limits.join(' ')} 실제 운행이 아니라 예정 시간표이고, 예약해야 오는 버스와 내리기만 하는 곳은 뺐습니다.`;
    $('busSrc').textContent = `${metro ? `지하철 막차: ${metro.credit} ` : ''}버스 막차: ${d.credit} 들어 있는 버스: ${d.operators.join(', ')}. 기준 날짜 ${d.date}(수).`;
    busPanel(); busState(); draw(); requestAnimationFrame((ts) => { prev = ts; tick(ts); });
  }).catch(() => { bus.on = false; busState(); });

  function zoomAt(f, sx, sy) {
    const mx = view.x + (sx - W / 2) / view.s, my = view.y + (sy - H / 2) / view.s;
    view.s = clamp(view.s * f, minS, maxS);
    view.x = mx - (sx - W / 2) / view.s; view.y = my - (sy - H / 2) / view.s;
    limit(); draw();
  }

  // 끌기·핀치
  const pts = new Map();
  let last = null;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX * dpr, e.clientY * dpr]); last = null; });
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX * dpr, e.clientY * dpr]);
    const p = [...pts.values()];
    const cx = p.reduce((a, q) => a + q[0], 0) / p.length, cy = p.reduce((a, q) => a + q[1], 0) / p.length;
    const d = p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0;
    if (last && last.n === p.length) {
      view.x -= (cx - last.cx) / view.s; view.y -= (cy - last.cy) / view.s;
      if (d && last.d) zoomAt(d / last.d, cx, cy); else { limit(); draw(); }
    }
    last = { cx, cy, d, n: p.length };
  });
  const up = (e) => { pts.delete(e.pointerId); last = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.offsetX * dpr, e.offsetY * dpr); }, { passive: false });
  cv.addEventListener('dblclick', (e) => zoomAt(2, e.offsetX * dpr, e.offsetY * dpr));
  document.getElementById('zin').onclick = () => zoomAt(2, W / 2, H / 2);
  document.getElementById('zout').onclick = () => zoomAt(0.5, W / 2, H / 2);
  document.getElementById('zall').onclick = () => { fit(true); limit(); draw(); };
  cv.addEventListener('keydown', (e) => {
    const step = 120 * dpr / view.s, k = e.key;
    if (k === '+' || k === '=') zoomAt(1.5, W / 2, H / 2);
    else if (k === '-' || k === '_') zoomAt(1 / 1.5, W / 2, H / 2);
    else if (k === '0') { fit(true); limit(); draw(); }
    else if (k.startsWith('Arrow')) {
      view.x += k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0;
      view.y += k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0;
      limit(); draw();
    } else return;
    e.preventDefault();
  });

  fetch(BASE + 'tiles.json').then((r) => r.json()).then((m) => {
    M = m;
    const lab = document.createElement('label');
    lab.innerHTML = '<input type="checkbox" checked><span>버스 막차</span>';
    lab.firstChild.onchange = (e) => { bus.on = e.target.checked; busState(); draw(); };
    document.getElementById('layers').append(lab);
    const rail = document.createElement('label');
    rail.innerHTML = '<input type="checkbox" checked><span>지하철 막차</span>';
    rail.firstChild.onchange = (e) => { bus.metroOn = e.target.checked; busState(); draw(); };
    document.getElementById('layers').append(rail);
    for (const L of M.layers) {
      L.on = L.show && L.id !== '08'; // 도쿄 심야 버스 선은 시각과 상관없이 늘 켜져 있어, 시계와 헷갈리지 않게 처음엔 끈다
      empty[L.id] = L.levels.map((lv) => new Set(lv.empty));
      const lab = document.createElement('label');
      lab.innerHTML = `<input type="checkbox" ${L.on ? 'checked' : ''}><span>${L.name}</span>`;
      lab.firstChild.onchange = (e) => { L.on = e.target.checked; draw(); };
      document.getElementById('layers').append(lab);
    }
    resize(); fit(true); limit();
    for (const L of M.layers) if (L.on) for (let y = 0; y < L.levels[0].rows; y++) for (let x = 0; x < L.levels[0].cols; x++) if (!empty[L.id][0].has(`${x}_${y}`)) tile(L, 0, x, y, true);
    draw();
    // 주소 끝 #z=2&lat=37.47&lon=126.96 으로 바로 그 자리 보기
    goHash();
  });
  function goHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (!M || !q.has('lat')) return;
    view.x = (+q.get('lon') - M.geo.lon0) / M.geo.lon_span * M.width;
    view.y = (M.geo.lat0 - +q.get('lat')) / M.geo.lat_span * M.height;
    view.s = +(q.get('s') || 1); limit(); draw();
  }
  window.addEventListener('hashchange', goHash);
  window.addEventListener('resize', () => { resize(); dock(); });
  window.megamap = { view, bus, get M() { return M; }, cache };
})();
