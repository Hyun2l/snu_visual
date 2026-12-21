// 02 꺼지는 내 지도 · 레이더 보기 (PR #68, 이수 님 web/radar.js 를 막차웹에 옮긴 것)
// 가운데가 나(또는 출발역). 주변 역을 실제 방향과 거리대로 놓고, 걸어가면 그 역 막차까지 몇 분 남는지 보여 준다.
// - 거리 눈금은 로그: 가까운 역은 넓게, 4km 밖은 안 보임. 고리 = 걸어서 5·10·20·40분
// - 색은 DESIGN.md 대로: 역 점만 노선 색, 나머지는 무채색 + 빨강(10분 미만·놓침)
// - 📍/🧭 는 브라우저 위치를 이 화면에서만 쓰고 저장하거나 보내지 않는다
// 역 막차 자료는 js/radar-last.js, 역·시각·출발역은 app.js 가 sync() 로 넘겨준다.
(function () {
  const DMAX = 4000, K = 150, RINGS = [5, 10, 20, 40], SPAN = 60;   // SPAN: 여유 고리가 꽉 차는 시간(분)
  const SWEEP_MS = 4000, FAST = 20, FRONT = 0.35;                   // FAST: 데모 걷기 빠르기, FRONT: 앞쪽으로 치는 각도 ±20°
  const PI2 = Math.PI * 2;
  const css = getComputedStyle(document.documentElement), C = (n) => css.getPropertyValue('--' + n).trim();
  const FG = C('fg'), FG2 = C('fg-2'), FG3 = C('fg-3'), LINE2 = C('line-2'), INK = C('ink'), BG1 = C('bg-1'), BAD = C('bad');
  const PAPER = (a) => 'rgba(243,241,231,' + a + ')';
  const FONT = "MonaHome, 'Zalando Sans Expanded', 'Pretendard', sans-serif";
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(pointer: coarse)').matches;

  let D = null;                      // app.js 가 넘겨준 것: { st, ll, colors, last, t, from, walk(m/분), pick }
  let cv = null, w = 0, h = 0, raf = 0, G = null, spots = [], summary = '';
  const R = { me: null, view: null, target: null, trail: [], from: null, self: null, nearest: null, nearAt: 0, prev: 0, heading: null, arrived: null,
    follow: false, real: false, fix: null, course: null, acc: 0, watch: null, msg: '', msgAt: 0, hint: '',
    compass: { on: false, src: null, target: 0, cur: 0, at: 0, last: 0 } };

  const mLat = 110540, mLon = (lat) => 111320 * Math.cos(lat * Math.PI / 180);
  const meters = (a, b) => Math.hypot((a.lat - b.lat) * mLat, (a.lon - b.lon) * mLon((a.lat + b.lat) / 2));
  const rOf = (d) => G.R * Math.log1p(d / K) / Math.log1p(DMAX / K);
  const dOf = (r) => K * Math.expm1((r / G.R) * Math.log1p(DMAX / K));
  const at = (i) => ({ lat: D.ll[i][0], lon: D.ll[i][1] });
  const open = (i) => D.last[i] != null && D.last[i] > D.t;
  // 걸어서 닿은 뒤 남는 시간(분). 0 보다 작으면 놓침. 걷는 시간은 '근처 역'과 같은 기준(직선 × 1.3 ÷ 분당 67m)
  const status = (o) => { const sp = D.last[o.i] - D.t - o.d * 1.3 / D.walk; return { sp, col: sp < 10 ? BAD : FG }; };
  const hm = (m) => (m >= 60 ? Math.floor(m / 60) + '시간 ' + (m % 60) + '분' : m + '분');

  function place(p) {
    const v = R.view, e = (p.lon - v.lon) * mLon(v.lat), n = (p.lat - v.lat) * mLat;
    const d = Math.hypot(e, n), a = Math.atan2(e, n) - R.compass.cur, r = rOf(d);   // 화면 위 = 보는 쪽 (나침반이 꺼져 있으면 북쪽)
    return [G.cx + Math.sin(a) * r, G.cy - Math.cos(a) * r, d, a];
  }
  function toPos(x, y) {
    const dx = x - G.cx, dy = G.cy - y, d = dOf(Math.min(Math.hypot(dx, dy), G.R)), a = Math.atan2(dx, dy) + R.compass.cur;
    return { lat: R.view.lat + Math.cos(a) * d / mLat, lon: R.view.lon + Math.sin(a) * d / mLon(R.view.lat) };
  }
  function choose(i) { if (i === D.from) return; R.self = i; D.pick(i); }
  function say(t) { R.msg = t; R.msgAt = performance.now(); }

  // ---------- app.js 와 주고받기 ----------
  function sync(data) {
    D = data;
    if (R.from !== D.from) {
      // 왼쪽 판에서 출발역을 바꿨으면 가운데도 그 역으로. 레이더가 스스로 바꾼 것(걷기·내 위치)이면 나는 그대로
      if (R.self !== D.from && !R.follow) { R.target = null; R.trail = []; R.me = at(D.from); R.nearest = D.from; }
      R.self = null; R.from = D.from;
      if (!R.view) R.view = { ...R.me };
    }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  // canvas 크기를 문자열에도 적어 둔다: 안 적으면 화면을 다시 그릴 때 속성이 지워져 깜빡인다
  function html(ev) {
    const b = (on, label, icon, click) => '<button type="button" class="zb radar-b"' + ev({ click }) + ' aria-pressed="' + on + '" title="' + label + '" aria-label="' + label + '">' + icon + '</button>';
    return '<canvas id="radar" data-k="radar" role="img" aria-label="주변 역 막차 레이더. ' + summary + '" width="' + w + '" height="' + h + '"' + ev({ click: onClick }) + '></canvas>' +
      '<div class="radar-ctl">' + b(R.follow, touch ? '걸으며 보기 (위치와 나침반)' : '내 위치', touch ? '🧭' : '📍', () => (R.follow ? stopFollow() : startFollow())) + b(!!R.target, '데모 걷기', '🚶', demoWalk) + '</div>' +
      '<div class="radar-key"><span><i class="ok"></i>여유</span><span><i class="bad"></i>10분 미만</span><span><b>✕</b>걸어가면 놓침</span><span><i class="off"></i>막차 끝</span><span>+12 = 남는 분</span></div>' +
      '<div id="radarHint" class="radar-hint" role="status">' + R.hint + '</div>';
  }

  // ---------- 움직이기 ----------
  function onClick(e) {
    if (!G) return;
    const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    const hit = spots.map((s) => ({ i: s.i, q: Math.hypot(s.x - x, s.y - y) })).sort((p, q) => p.q - q.q)[0];
    if (hit && hit.q < 18) return choose(hit.i);                       // 역을 누르면 출발역으로
    if (R.follow || Math.hypot(x - G.cx, y - G.cy) > G.R) return;
    R.target = toPos(x, y); D.redraw();                                // 빈 곳을 누르면 그쪽으로 걸어가 본다 (데모)
  }
  function demoWalk() {
    if (R.target) { R.target = null; D.redraw(); return; }
    if (R.follow) stopFollow();
    const n = D.ll.map((_, i) => ({ i, d: meters(R.me, at(i)) })).filter((o) => o.d > 60 && open(o.i) && status(o).sp >= 0).sort((a, b) => a.d - b.d)[0];
    if (!n || n.d > DMAX) return say('걸어서 탈 수 있는 역 없음');
    R.target = Object.assign(at(n.i), { i: n.i }); D.redraw();
  }
  // 걸으면서 보기: 위치 + 방향을 단추 한 번으로. 아이폰은 방향 권한을 누른 그 순간에만 물을 수 있어 맨 먼저 묻는다.
  // 나침반이 없거나 거절하면 걸어온 방향(GPS)으로 화면을 돌린다. https(또는 localhost)에서만 동작
  const turnEv = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  function onTurn(e) {
    let deg = typeof e.webkitCompassHeading === 'number' ? e.webkitCompassHeading : e.absolute && e.alpha !== null ? 360 - e.alpha : null;
    if (deg === null) return;
    deg += (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    Object.assign(R.compass, { target: deg * Math.PI / 180, src: 'sensor', at: performance.now() });
  }
  async function startFollow() {
    if (!navigator.geolocation || !isSecureContext) return say('위치를 사용할 수 없음');
    let sensor = touch && 'DeviceOrientationEvent' in window;
    if (sensor && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try { sensor = (await DeviceOrientationEvent.requestPermission()) === 'granted'; } catch { sensor = false; }
    }
    Object.assign(R, { follow: true, target: null, trail: [], fix: null, course: null });
    Object.assign(R.compass, { on: true, src: null });
    if (sensor) addEventListener(turnEv, onTurn);
    say('위치 찾는 중…');
    R.watch = navigator.geolocation.watchPosition(onFix, (err) => { stopFollow(); say(err.code === 1 ? '위치 권한이 필요해요' : '위치를 찾지 못했어요'); },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
    D.redraw();
  }
  function stopFollow() {
    if (R.watch !== null) navigator.geolocation.clearWatch(R.watch);
    removeEventListener(turnEv, onTurn);
    Object.assign(R, { watch: null, follow: false, real: false, msg: '' }); Object.assign(R.compass, { on: false, src: null });
    D.redraw();
  }
  function onFix(p) {
    const c = p.coords, now = { lat: c.latitude, lon: c.longitude };
    if (Math.min(...D.ll.map((_, i) => meters(now, at(i)))) > 20000) { stopFollow(); return say('수도권 밖이에요'); }
    if (c.heading !== null && !Number.isNaN(c.heading) && (c.speed || 0) > 0.6) R.course = c.heading * Math.PI / 180;
    else if (R.fix && meters(R.fix, now) > Math.max(8, Math.min(25, c.accuracy / 2))) R.course = Math.atan2((now.lon - R.fix.lon) * mLon(now.lat), (now.lat - R.fix.lat) * mLat);
    if (!R.fix || meters(R.fix, now) > 8) { R.fix = now; R.trail.push(now); if (R.trail.length > 60) R.trail.shift(); }
    if (!R.real) R.msg = '';
    Object.assign(R, { real: true, me: now, acc: c.accuracy });
    if (meters(R.view, now) > 3000) R.view = { ...now };              // 멀면 미끄러지지 않고 바로
  }
  function tick(now) {
    const c = R.compass, dt = Math.min(0.1, (now - (R.prev || now)) / 1000); R.prev = now;
    if (c.on && (c.src !== 'sensor' || now - c.at > 3000)) { c.src = R.course !== null ? 'course' : null; if (c.src) c.target = R.course; }
    const goal = c.on && c.src ? c.target : 0, diff = (((goal - c.cur + Math.PI) % PI2) + PI2) % PI2 - Math.PI;
    c.cur += diff * Math.min(1, dt * 8);
    if (R.target) {
      const d = meters(R.me, R.target), go = D.walk / 60 * FAST * dt;
      R.heading = Math.atan2((R.target.lon - R.me.lon) * mLon(R.me.lat), (R.target.lat - R.me.lat) * mLat);
      if (d <= go + 0.5) { R.me = { lat: R.target.lat, lon: R.target.lon }; if (R.target.i != null) R.arrived = { i: R.target.i, at: now }; R.target = null; D.redraw(); }
      else { const u = go / d; R.me = { lat: R.me.lat + (R.target.lat - R.me.lat) * u, lon: R.me.lon + (R.target.lon - R.me.lon) * u }; }
      const l = R.trail[R.trail.length - 1]; if (!l || meters(l, R.me) > 15) R.trail.push(R.me);
      if (R.trail.length > 60) R.trail.shift();
    }
    // 걷거나 내 위치를 따라가는 동안, 가장 가까운 역이 바뀌면 왼쪽 판의 출발역도 바꾼다
    if ((R.target || R.real || (R.arrived && now - R.arrived.at < 600)) && now - R.nearAt > 500) {
      R.nearAt = now;
      let best = -1, bd = Infinity; D.ll.forEach((_, i) => { if (D.last[i] == null) return; const m = meters(R.me, at(i)); if (m < bd) { bd = m; best = i; } });
      if (best >= 0 && best !== R.nearest) { R.nearest = best; choose(best); }
    }
    const k = calm.matches ? 1 : Math.min(1, dt * 5);
    R.view.lat += (R.me.lat - R.view.lat) * k; R.view.lon += (R.me.lon - R.view.lon) * k;
  }

  // ---------- 그리기 ----------
  function frame(now) {
    raf = 0; cv = document.getElementById('radar');
    if (!cv || !D) { if (R.follow) stopFollow(); R.target = null; R.prev = 0; return; }   // 다른 화면으로 가면 멈춘다 (위치도 끈다)
    raf = requestAnimationFrame(frame);
    const dpr = Math.min(2, devicePixelRatio || 1), cw = cv.clientWidth, ch = cv.clientHeight;
    if (!cw || !ch) return;
    w = Math.round(cw * dpr); h = Math.round(ch * dpr);
    if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h;
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, cw, ch);
    const small = cw < 600;
    G = { W: cw, small, R: Math.min(cw / 2 - 16, small ? (ch - 104) / 2 : ch / 2 - 76), cx: cw / 2, cy: small ? 62 + (ch - 104) / 2 : ch / 2 };
    tick(now); paint(x, now);
    const hint = R.msg && now - R.msgAt < 5000 ? R.msg : R.follow && !R.real ? '위치 찾는 중…' : '';
    if (hint !== R.hint) { R.hint = hint; document.getElementById('radarHint').textContent = hint; }
  }
  const arc = (x, a, b, r, s, e) => { x.beginPath(); x.arc(a, b, r, s || 0, e == null ? PI2 : e); };
  function dot(x, px, py, r, cols) {                                   // 환승역은 노선 색을 조각으로 나눠 칠한다
    cols.forEach((c, i) => { x.fillStyle = c; x.beginPath(); if (cols.length > 1) x.moveTo(px, py); x.arc(px, py, r, -Math.PI / 2 + i / cols.length * PI2, -Math.PI / 2 + (i + 1) / cols.length * PI2); x.fill(); });
  }
  function paint(x, now) {
    const { cx, cy, small } = G, Rr = G.R;
    x.textBaseline = 'middle'; x.textAlign = 'center';
    // 판, 걷는 시간 고리, 북쪽
    x.fillStyle = BG1; arc(x, cx, cy, Rr); x.fill();
    x.strokeStyle = PAPER(.07); x.lineWidth = 1;
    for (let i = 0; i < 12; i++) { const a = i / 12 * PI2; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.sin(a) * Rr, cy - Math.cos(a) * Rr); x.stroke(); }
    x.font = '500 11px ' + FONT;
    for (const m of RINGS) { const r = rOf(m * D.walk / 1.3); x.strokeStyle = PAPER(m === 10 ? .3 : .13); arc(x, cx, cy, r); x.stroke(); x.fillStyle = FG3; x.fillText(m + '분', cx, cy + r - 8); }
    x.strokeStyle = LINE2; arc(x, cx, cy, Rr); x.stroke();
    // 도는 바늘 (움직임 줄이기 설정이면 없음)
    const still = calm.matches, sw = now / SWEEP_MS % 1 * PI2;
    if (!still) {
      if (x.createConicGradient) { const g = x.createConicGradient(sw - Math.PI / 2, cx, cy); g.addColorStop(0, PAPER(0)); g.addColorStop(.72, PAPER(0)); g.addColorStop(1, PAPER(.16)); x.fillStyle = g; arc(x, cx, cy, Rr); x.fill(); }
      x.strokeStyle = PAPER(.7); x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.sin(sw) * Rr, cy - Math.cos(sw) * Rr); x.stroke();
    }
    x.fillStyle = PAPER(.35); for (const p of R.trail) { const [a, b, d] = place(p); if (d < DMAX) { arc(x, a, b, 1.6); x.fill(); } }
    // 보는(가는) 쪽 부채꼴
    const face = R.compass.on && R.compass.src ? 0 : R.target && R.heading !== null ? R.heading - R.compass.cur : null;
    if (face !== null) { x.fillStyle = PAPER(.08); x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, Rr, face - Math.PI / 2 - FRONT, face - Math.PI / 2 + FRONT); x.closePath(); x.fill(); }
    // 역
    const list = [];
    D.ll.forEach((_, i) => {
      if (D.last[i] == null) return;
      const [px, py, d, a] = place(at(i)); if (d > DMAX) return;
      const lag = ((sw - a) % PI2 + PI2) % PI2, glow = still ? .6 : Math.exp(-lag / 1.1), o = { i, x: px, y: py, d, a, open: open(i) }, r = (d < 1000 ? 6 : 4.5) + (still ? 0 : glow * 1.5);
      list.push(o);
      if (o.open) {
        const s = status(o);
        x.globalAlpha = .6 + glow * .4; dot(x, px, py, r, D.colors[i]);
        x.lineWidth = 2; x.strokeStyle = s.col; arc(x, px, py, r + 3.5, -Math.PI / 2, s.sp < 0 ? Math.PI * 1.5 : -Math.PI / 2 + Math.max(.12, Math.min(1, s.sp / SPAN)) * PI2); x.stroke();   // 고리가 꽉 찰수록 여유
      } else { x.globalAlpha = .5 + glow * .5; x.strokeStyle = FG3; x.lineWidth = 1.5; arc(x, px, py, r - 1); x.stroke(); }
      x.globalAlpha = 1;
    });
    spots = list; list.sort((a, b) => a.d - b.d);
    // 걸어서 탈 수 있는 가장 가까운 역까지 점선
    const can = list.find((o) => o.open && status(o).sp >= 0), sel = list.find((o) => o.i === D.from);
    const line = (p, col) => { x.strokeStyle = col; x.lineWidth = 2; x.setLineDash([2, 5]); x.beginPath(); x.moveTo(cx, cy); x.lineTo(p[0], p[1]); x.stroke(); x.setLineDash([]); };
    if (can) line([can.x, can.y], status(can).col);
    if (R.target) line(place(R.target), PAPER(.4));
    // 나
    if (!still) { const p = now % 1600 / 1600; x.strokeStyle = PAPER(.5 * (1 - p)); x.lineWidth = 1.5; arc(x, cx, cy, 8 + p * 20); x.stroke(); }
    if (R.real && R.acc > 30) { x.strokeStyle = PAPER(.3); x.lineWidth = 1; x.setLineDash([3, 4]); arc(x, cx, cy, Math.min(Rr, rOf(R.acc))); x.stroke(); x.setLineDash([]); }   // 위치 오차
    const onSt = sel && sel.d < 40;                                     // 출발역 위에 서 있으면 '나' 대신 역 이름만
    if (!onSt) { x.fillStyle = FG; x.strokeStyle = INK; x.lineWidth = 2; arc(x, cx, cy, 6); x.fill(); x.stroke(); x.font = '700 11px ' + FONT; x.fillText('나', cx, cy + 18); }
    // 이름표: 출발역, 가까운 역, 앞쪽 역. 겹치면 자리를 옮기고 그래도 겹치면 생략
    const front = face === null ? [] : list.filter((o) => o.open && o.d > 30 && Math.abs(((o.a - face + Math.PI) % PI2 + PI2) % PI2 - Math.PI) < FRONT).slice(0, 2);
    const show = [...new Set([sel, ...front, ...list.filter((o) => o.open).slice(0, small ? 5 : 10), ...list.slice(0, small ? 4 : 8)])].filter(Boolean);
    const boxes = onSt ? [] : [[cx - 14, cy + 18, 28]];
    for (const o of show) {
      const me = o === sel, s = o.open ? status(o) : null, name = D.st[o.i][0], tag = !s ? '' : s.sp < 0 ? '✕' : '+' + Math.floor(s.sp);
      x.font = (me ? '700 14px ' : '600 12px ') + FONT; const wn = x.measureText(name).width;
      x.font = '700 12px ' + FONT; const W = wn + (tag ? 6 + x.measureText(tag).width : 0), g = me ? 17 : 13;
      const free = ([a, b]) => a >= 4 && a + W <= G.W - 4 && !boxes.some(([p, q, r]) => a < p + r + 4 && p < a + W + 4 && Math.abs(q - b) < 17) && !list.some((q) => q !== o && q.x > a - 8 && q.x < a + W + 8 && Math.abs(q.y - b) < 12);
      const c = [[o.x + g, o.y], [o.x - g - W, o.y], [o.x - W / 2, o.y + 20], [o.x - W / 2, o.y - 20]];
      const spot = c.find(free) || (me ? c[0] : null); if (!spot) continue;
      const [a, b] = spot; boxes.push([a, b, W]);
      x.textAlign = 'left'; x.lineWidth = 3; x.strokeStyle = INK;
      x.font = (me ? '700 14px ' : '600 12px ') + FONT; x.fillStyle = !o.open ? FG3 : FG; x.strokeText(name, a, b); x.fillText(name, a, b);
      if (tag) { x.font = '700 12px ' + FONT; x.fillStyle = s.col; x.strokeText(tag, a + wn + 6, b); x.fillText(tag, a + wn + 6, b); }
    }
    if (sel) { x.strokeStyle = FG; x.lineWidth = 2; arc(x, sel.x, sel.y, 12); x.stroke(); }
    const na = -R.compass.cur, nr = small ? Rr - 10 : Rr + 12; x.textAlign = 'center'; x.font = '700 12px ' + FONT; x.lineWidth = 3; x.strokeStyle = INK; x.fillStyle = FG2;   // 북쪽
    x.strokeText('N', cx + Math.sin(na) * nr, cy - Math.cos(na) * nr); x.fillText('N', cx + Math.sin(na) * nr, cy - Math.cos(na) * nr);
    // 위쪽 한 줄: 걸어서 탈 수 있는 가장 가까운 막차
    const arrived = R.arrived && now - R.arrived.at < 2500 ? D.st[R.arrived.i][0] + ' 도착 · ' : '';
    const near = can ? arrived + D.st[can.i][0] + ' 막차까지 ' + hm(Math.floor(status(can).sp)) + ' 여유' : list.some((o) => o.open) ? '걸어서 탈 종점행 막차 없음' : '주변 역 종점행 막차 끝';
    const bad = !can || status(can).sp < 10;
    x.font = '700 ' + (small ? 12 : 14) + 'px ' + FONT; const bw = x.measureText(near).width + 28, bx = small ? G.W - 12 - bw : cx - bw / 2, by = 20;
    x.fillStyle = INK; x.strokeStyle = bad ? BAD : LINE2; x.lineWidth = 1; x.beginPath(); x.roundRect(bx, by, bw, 34, 17); x.fill(); x.stroke();
    x.fillStyle = bad ? BAD : FG; x.textAlign = 'center'; x.fillText(near, bx + bw / 2, by + 17.5);
    if (summary !== near) { summary = near; cv.setAttribute('aria-label', '주변 역 막차 레이더. ' + near); }
  }
  window.MAKCHA_RADAR = { sync, html };
})();
