// 지구(intro-px)에서 메가맵으로, 기기 위치로 한 번 더 확대한다.
(() => {
  'use strict';
  const NOW = MAP.now || 190; // 지금 = 00:10 (21:00부터 지난 분), 앱과 같게 발표용 고정 (js/geo.js)
  const P = 1 / Math.min(devicePixelRatio, innerWidth <= 600 ? 2 : 1.5);
  const MW = 876, MH = 753;   // 지도 좌표 크기 (data.js 기준)
  const target = introLocation();
  const status = document.getElementById('locStatus');
  const place = document.getElementById('place');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = document.getElementById('dots');
  const ctx = cv.getContext('2d', { willReadFrequently: false });


  // ---------- 노선 자료: 앱(app.js)과 같은 방식으로 KRIC 막차를 지도 구간에 반영 ----------
  const ST = MAP.st;
  if (typeof RAIL === 'object') {
    const at = {}; ST.forEach((q) => { at[q[1].toFixed(1) + ',' + q[2].toFixed(1)] = q[0]; });
    MAP.lines.forEach((l) => {
      const r = RAIL[l.id]; if (!r || l.real) return;
      l.s.forEach((g) => { const a = at[g[0].toFixed(1) + ',' + g[1].toFixed(1)], b = at[g[2].toFixed(1) + ',' + g[3].toFixed(1)]; const v = a && b ? r.seg[[a, b].sort().join('|')] : null; if (v != null) g[4] = v; });
    });
  }
  const SEGS = [];
  MAP.lines.forEach(l => l.s.forEach(g => SEGS.push({
    path: Rails.segments.get(g).path, off:g[4], c:l.c, name:l.name
  })));
  (MAP.buses || []).forEach((b) => b.p.slice(1).forEach((q, i) => SEGS.push({ x1: b.p[i][0], y1: b.p[i][1], x2: q[0], y2: q[1], off: b.off, c: b.c, name: 'bus' })));
  const liveCount = (t) => { const s = {}; SEGS.forEach((g) => { if (g.off > t && g.name !== 'bus') s[g.name] = 1; }); return Object.keys(s).length; };



  // ---------- 작은 도구 ----------
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, f) => a + (b - a) * f;
  const smooth = (e) => e * e * (3 - 2 * e);
  const seg = (p, a, b) => clamp((p - a) / (b - a));
  const CLOCK = (t) => { const m = 21 * 60 + Math.round(t); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  // ---------- 화면 크기 ----------
  let W = 0, H = 0;
  function resize() {
    W = Math.ceil(innerWidth / P); H = Math.ceil(innerHeight / P);
    cv.width = W; cv.height = H; cv.style.width = W * P + 'px'; cv.style.height = H * P + 'px';
  }
  addEventListener('resize', resize); resize();

  // ---------- 서울 지도와 노선 ----------
  const filmCenter = MAP.proj(37.5764, 127.0148); // intro-px/globe.js SEOUL
  const closedLines = new Path2D(), runningLines = new Map();
  for (const g of SEGS) {
    let path = closedLines;
    if (g.off > NOW) {
      if (!runningLines.has(g.c)) runningLines.set(g.c, new Path2D());
      path = runningLines.get(g.c);
    }
    if (g.path) g.path.forEach(([x,y],i) => i ? path.lineTo(x,y) : path.moveTo(x,y));
    else { path.moveTo(g.x1,g.y1); path.lineTo(g.x2,g.y2); }
  }
  function drawCity(alpha, mz, focus, t, time, soft = 0, preload = false) {
    const HD = target.point;
    const base = Math.max(W / MW, H / MH);
    const s = base * mz;
    const fx = lerp(filmCenter[0], HD[0], focus);
    const fy = lerp(filmCenter[1], HD[1], focus);
    const ox = W / 2 - fx * s, oy = H / 2 - fy * s;
    if (preload) return Mega.draw(null, W, H, s, ox, oy, null, soft);
    const X = (x) => ox + x * s, Y = (y) => oy + y * s;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    Mega.draw(ctx, W, H, s, ox, oy, null, soft);
    // 밤이 깊을수록 도시가 어두워진다
    ctx.fillStyle = 'rgba(5,7,13,' + (0.03 + 0.14 * (t / NOW)).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
    ctx.lineCap = 'round';
    const lw = Math.max(0.7, 0.85 * base * Math.min(mz, 1.6)); // 확대해도 선은 너무 굵어지지 않게
    // 고정된 시각의 노선을 한 번만 만들고 카메라 변환만 적용한다.
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    ctx.strokeStyle = '#1F2638';
    ctx.lineWidth = Math.max(0.6, lw * 0.6) / s;
    ctx.stroke(closedLines);
    for (const [w,a] of (Mega.original ? [[lw*2.4,0.22]] : [[lw*2.4,0.18],[lw,0.62]])) {
      ctx.lineWidth = w / s;
      ctx.globalAlpha = alpha * a;
      for (const [color,path] of runningLines) {
        ctx.strokeStyle = color;
        ctx.stroke(path);
      }
    }
    ctx.restore();
    // 표시는 지도 변환과 같은 좌표를 쓴다. 역 위치로 옮기지 않는다.
    if (target.ready && focus > 0) {
      const x = Math.round(X(HD[0])), y = Math.round(Y(HD[1]));
      const pulse = reduced ? 0.5 : (time % 1600) / 1600;
      ctx.globalAlpha = alpha * Math.min(1, focus * 6);
      ctx.translate(x,y);
      ctx.scale(2/P,2/P);
      ctx.translate(-x,-y);
      ctx.strokeStyle = 'rgba(243,241,231,' + (1-pulse) + ')';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x,y,6+pulse*15,0,2*Math.PI); ctx.stroke();
      ctx.fillStyle = '#F3F1E7'; ctx.fillRect(x-4,y-4,9,9);
      ctx.fillStyle = '#111214'; ctx.fillRect(x-2,y-2,5,5);
    }
    ctx.restore();
  }

  // ---------- 시간 → 카메라 (스크롤 없이 자동으로) ----------
  const START_ZOOM = 1.15 - .15 * .16 / .22;   // 지구 마지막 장면과 같은 크기
  const fmtAlt = (km) => km >= 100 ? Math.round(km).toLocaleString('ko-KR') + ' km' : km >= 1 ? km.toFixed(1) + ' km' : Math.round(km * 1000) + ' m';

  const altEl = document.getElementById('alt'), liveEl = document.getElementById('live'), clockEl = document.getElementById('clock');
  let leaving = false;
  const go = () => { if (leaving) return; leaving = true; try { sessionStorage.setItem('makcha-intro', '1'); } catch (e) {} document.body.classList.add('leave'); setTimeout(() => { location.href = Mega.original ? 'app.html?map=B' : 'app.html'; }, 600); };
  // 건너뛰기는 오른쪽 위 '건너뛰기' 버튼이나 Esc 키로만 (창을 누르기만 해도 넘어가 버리던 문제)
  document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); go(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') go(); });
  // 순서: ① 지구 자료(약 0.3MB)를 다 받는다 ② 지구가 도는 6.6초 동안 내려갈 길의 지도 타일을 받는다 ③ 서울 지도로 이어서 내려간다.
  // 한꺼번에 받으면 서로 밀려서 지구가 멈추고 지도가 흐려진다.
  const pxEl = document.getElementById('px'), bar = document.getElementById('loadBar');
  let warmed = false, preparedKey, pxMode = 'wait', filmReady = false, pxT = null;
  if (Mega.original) document.querySelectorAll('a[href^="app.html"]').forEach(a => { a.search = '?map=B'; });
  const CITY_P = 0.42, REST = 6400;
  // 지구가 사라지는 동안에도 같은 카메라 시계를 유지한다.
  const cityZoom = p => {
    const u = seg(p, CITY_P, 1);
    const start = START_ZOOM;
    return start * Math.pow(5.2/start, 1 - Math.pow(1-u, 1.65));
  };
  const cityFocus = p => target.ready ? smooth(seg(p, CITY_P, 0.90)) : 0;
  // 움직이는 동안은 한 단계 거친 타일(용량 약 1/4), 멈춰 갈 때부터 선명한 타일
  const SHARP_P = 0.8, softAt = p => p < SHARP_P ? 1 : 0;
  // 화면에 보일 차례대로 한 곳씩 받는다: 시작 화면 → 도착 화면(거친 → 선명) → 사이 길
  const STEPS = [CITY_P, 1, .5, .58, .66, .74, .8, .88, .94];
  let nextWarm = 0, step = 0, warmedFor = null;
  function warmPath(time) {
    if (!filmReady || time < nextWarm) return;
    nextWarm = time + 120;
    // 위치를 찾거나 창 크기가 바뀌면 내려갈 길이 달라지니 처음부터. 받은 곳은 다시 보지 않는다
    const key = [W, H, target.ready, target.point].join('/');
    if (key !== warmedFor) { warmedFor = key; step = 0; }
    for (; step < STEPS.length; step++) {
      const p = STEPS[step];
      if (drawCity(1, cityZoom(p), cityFocus(p), NOW, time, 1, true)) return;
      if (p >= SHARP_P && drawCity(1, cityZoom(p), cityFocus(p), NOW, time, 0, true)) return;
    }
    if (!warmed) { warmed = true; Mega.warmRiver(); prefetchApp(); }
  }
  // 다음 화면(app.html) 파일은 도입부가 쓸 것을 다 받은 뒤에 미리 받는다
  let fetched = false;
  function prefetchApp() {
    if (fetched) return;
    fetched = true;
    for (const href of (document.body.dataset.next || '').split(' ')) if (href) document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', href }));
  }
  function startCity() {
    if (pxMode === 'city') return;
    pxMode = 'city';
    filmReady = true;
    bar.hidden = true;
    pxEl.classList.add('off');
    setTimeout(() => pxEl.remove(), 900);
  }
  // 서울 지도 첫 화면과 크기가 같아지는 지구 반지름(CSS px): 지도에서 위도 1도 = 몇 px 인지로 구한다
  function globeR() {
    const a = MAP.proj(37.5764, 127.0148), b = MAP.proj(38.5764, 127.0148);
    return Math.abs(b[1] - a[1]) * Math.max(W / MW, H / MH) * START_ZOOM * P * 180 / Math.PI;
  }
  addEventListener('message', (e) => {
    if (e.source !== pxEl.contentWindow || !e.data || pxMode !== 'wait') return;
    const { type } = e.data;
    if (type === 'px-load') bar.style.transform = 'scaleX(' + e.data.f + ')';
    if (type === 'px-ready' && !filmReady) { filmReady = true; bar.hidden = true; pxEl.contentWindow.postMessage({ type: 'px-play', R: globeR() }, '*'); }
    if (type === 'px-alt') { altEl.textContent = fmtAlt(e.data.km); }
    if (type === 'px-done' || type === 'px-fail') startCity();
  });
  pxEl.contentWindow.postMessage('px-hello', '*');   // 이 파일보다 지구가 먼저 준비됐으면 다시 알려 달라고 한다
  // 인터넷이 너무 느리면 지구는 건너뛰고 서울 지도부터 보여 준다
  setTimeout(() => { if (!filmReady) startCity(); }, 15000);
  function frame(time) {
    requestAnimationFrame(frame);
    warmPath(time);
    if (pxMode === 'wait') {
      // 지구 뒤에 첫 지도 화면을 미리 그려 둔다 (타일이 새로 오면 다시)
      const key = [W, H, Mega.revision].join('/');
      if (filmReady && key !== preparedKey) {
        preparedKey = key;
        ctx.fillStyle = '#05070D'; ctx.fillRect(0, 0, W, H);
        drawCity(1, START_ZOOM, 0, NOW, time, 1);
      }
      return;
    }
    if (pxT == null) pxT = time;
    const e2 = time - pxT, p = clamp(CITY_P + (1 - CITY_P) * e2 / REST);
    if (e2 >= REST) { prefetchApp(); go(); }
    ctx.fillStyle = '#05070D'; ctx.fillRect(0, 0, W, H);
    // 멈춘 지구 그림도 지도와 같은 비율로 확대한다.
    const zoom = cityZoom(p);
    if (pxEl.isConnected && !reduced) pxEl.style.transform = 'scale(' + zoom / START_ZOOM + ')';
    drawCity(1, zoom, cityFocus(p), NOW, time, softAt(p));
    status.classList.toggle('finished', target.ready && p >= 0.68);
    place.classList.toggle('visible', target.ready && p >= 0.83);
    altEl.textContent = fmtAlt(lerp(15.5, 0.3, smooth(seg(p, CITY_P, 0.96))));   // 지구 장면이 끝난 높이(약 15km)에서 이어서
  }
  clockEl.textContent = CLOCK(NOW); liveEl.textContent = liveCount(NOW) + '개';
  requestAnimationFrame(frame);
})();
