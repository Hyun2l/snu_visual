// 해외 메가맵 보기: 서울 메가맵(../megamap/megamap.js)과 같은 뷰어. 주소의 ?city= 로 도시를 고른다.
// 타일: tiles/<도시>/<버전>/<레이어>/<단계>/<x>_<y>.webp (makcha-web/tools/megamap-world/ 가 만듦)
(() => {
  const VER = 'v1';
  const CITIES = { tokyo: '도쿄', newyork: '뉴욕', london: '런던', paris: '파리' };
  const CITY = CITIES[new URLSearchParams(location.search).get('city')] ? new URLSearchParams(location.search).get('city') : 'tokyo';
  const BASE = `tiles/${CITY}/${VER}/`;
  const cv = document.getElementById('map');
  const g = cv.getContext('2d');
  document.title = `막차 대합실 · ${CITIES[CITY]} 메가맵`;
  document.getElementById('zall').setAttribute('aria-label', `${CITIES[CITY]} 전체 보기`);
  cv.setAttribute('aria-label', `${CITIES[CITY]} 메가맵. 끌어서 움직이고, 휠이나 두 손가락으로 확대·축소합니다. 키보드: 더하기·빼기로 확대, 화살표로 이동, 0은 도시 전체.`);
  // 도쿄: 역명·심야 버스에 ODPT 자료를 썼으므로 ODPT 이용 안내(개발자 가이드라인)를 함께 적는다
  if (CITY === 'tokyo') {
    const at = document.querySelector('.attr');
    // 휴대폰에서 아래쪽 도시 버튼을 가리지 않게, 한 줄만 보이고 누르면 펼쳐진다
    at.innerHTML = '<details><summary>© OpenStreetMap contributors · ODPT 자료 안내</summary>'
      + '<span class="odpt">역명·심야 버스: <a href="https://www.odpt.org/" target="_blank" rel="noopener">공공교통 오픈데이터센터(ODPT)</a>. '
      + '교통사업자가 제공한 자료를 바탕으로 했지만 정확·완전하다고 보장되지 않습니다. 이 지도 내용은 교통사업자에게 직접 문의하지 마시고 '
      + '<a href="https://github.com/Hyun2l/snu_visual/issues" target="_blank" rel="noopener">여기</a>로 알려 주세요.</span></details>';
  }
  const nav = document.getElementById('cities');
  for (const [k, v] of [['seoul', '서울'], ...Object.entries(CITIES)]) {
    const a = document.createElement('a');
    a.textContent = v; a.href = k === 'seoul' ? '../megamap/' : `?city=${k}`;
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
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#05070d'; g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = view.s < 1; // 원본보다 크게 볼 땐 도트를 또렷하게
    const z = clamp(M.levels - 1 + Math.ceil(Math.log2(view.s) - 1e-6), 0, M.levels - 1);
    const left = view.x - W / 2 / view.s, top = view.y - H / 2 / view.s;
    for (const L of M.layers) {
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
    for (const L of M.layers) {
      L.on = L.show;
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
  window.addEventListener('resize', resize);
  window.megamap = { view, get M() { return M; }, cache };
})();
