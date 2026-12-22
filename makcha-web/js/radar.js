// 02 지금 갈 수 있는 역 · 지도 위 레이더 (PR #68, 이수 님 web/radar.js 를 막차웹에 옮긴 것)
// 오른쪽 '레이더' 단추를 누르면 따로 화면을 바꾸지 않고, 지금 보고 있는 지도 위에 레이더를 겹쳐 그린다.
// - 가운데가 나(내 위치, 못 찾으면 출발역). 바늘이 돌면서 주변 역을 훑고, 걸어가면 그 역 막차까지 몇 분 남는지 보여 준다
// - 지도와 같은 실제 거리(직선)로 그린다. 바깥 원 = 2km, 안쪽 고리 = 걸어서 5·10·20·30분
// - 색은 DESIGN.md 대로: 무채색 + 빨강(10분 미만·놓침). 역 점은 지도에 이미 있는 노선 색을 그대로 쓴다
// - 📍/🧭 는 브라우저 위치를 이 화면에서만 쓰고 저장하거나 보내지 않는다
// 역 막차 자료는 js/radar-last.js, 역·시각·출발역·지도 카메라는 app.js 가 sync() 로 넘겨준다.
(function () {
  const RINGS = [5, 10, 20, 30], RANGE = 2000;                       // RANGE: 레이더 반경 2km (바깥 원)
  const SWEEP_MS = 4000, FAST = 20, FRONT = 0.35, HOLD_MS = 1500;                   // FAST: 데모 걷기 빠르기, FRONT: 앞쪽 부채꼴 ±20°
  const PI2 = Math.PI * 2;
  // 놓침 표시: 옆에서 본 노란 택시 도트 그림 (이모지 택시는 앞모습이라 작으면 못 알아봄). 글자 하나 = 1px
  // Y 노란 차체, W 지붕등, G 유리창, K 체크무늬, T 타이어, H 바퀴 가운데
  const TAXI_PX = [
    '........WWWWW.........',
    '........WWWWW.........',
    '.....YYYYYYYYYYY......',
    '....YYGGGGYGGGGYY.....',
    '...YYGGGGGYGGGGGYY....',
    '..YYGGGGGGYGGGGGGYY...',
    'YYYYYYYYYYYYYYYYYYYYY.',
    'YYYYYYYYYYYYYYYYYYYYYY',
    'KKYYKKYYKKYYKKYYKKYYKK',
    'YYKKYYKKYYKKYYKKYYKKYY',
    'YYYTTTTYYYYYYYYTTTTYYY',
    'YYTTHHTTYYYYYYTTHHTTYY',
    '..TTHHTT......TTHHTT..',
    '...TTTT........TTTT...'];
  const TAXI_C = { Y: '#FFC61A', W: '#F3F1E7', G: '#28292D', K: '#111214', T: '#45464C', H: '#C2C1BB' };
  const TAXI_W = TAXI_PX[0].length, TAXI_H = TAXI_PX.length;
  const TAXI = '<svg class="taxi" viewBox="0 0 ' + TAXI_W + ' ' + TAXI_H + '" width="' + TAXI_W + '" height="' + TAXI_H + '" shape-rendering="crispEdges" aria-hidden="true">' +
    TAXI_PX.map((row, y) => [...row].map((c, i) => (TAXI_C[c] ? '<rect x="' + i + '" y="' + y + '" width="1" height="1" fill="' + TAXI_C[c] + '"/>' : '')).join('')).join('') + '</svg>';
  function taxi(x, left, top) {
    const px = (c, a, b, w, h) => { x.fillStyle = c; x.fillRect(Math.round(left) + a, Math.round(top) + b, w, h); };
    TAXI_PX.forEach((row, b) => [...row].forEach((c, a) => { if (TAXI_C[c]) px(INK, a - 1, b - 1, 3, 3); }));   // 지도 위에서 또렷하게 어두운 테두리
    TAXI_PX.forEach((row, b) => [...row].forEach((c, a) => { if (TAXI_C[c]) px(TAXI_C[c], a, b, 1, 1); }));
  }
  const css = getComputedStyle(document.documentElement), C = (n) => css.getPropertyValue('--' + n).trim() || null;
  const FG = C('fg') || '#F3F1E7', FG3 = C('fg-3') || '#9A9993', INK = C('ink') || '#111214', LINE2 = C('line-2') || '#323338', BAD = C('bad') || '#FF7A66';
  const PAPER = (a) => 'rgba(243,241,231,' + a + ')';
  const FONT = "MonaHome, 'Zalando Sans Expanded', 'Pretendard', sans-serif";
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(pointer: coarse)').matches;

  // D: app.js 가 넘겨준 것 { st, ll, last, t, from, walk(m/분), proj(lat,lon)→지도 좌표, cam()→지도 보이는 칸, focus(위치, 맞출 반경 m, 폭, 높이), flying()→지도가 날아가는 중인가, pick, redraw }
  let D = null, cv = null, raf = 0, spots = [], summary = '';
  const R = { me: null, from: null, self: null, nearest: null, nearAt: 0, prev: 0, heading: null, arrived: null, target: null, trail: [],
    follow: false, real: false, fix: null, course: null, acc: 0, watch: null, msg: '', msgAt: 0, hint: '', camAt: null, fitted: false,
    hold: 0, veil: true, show: 0, t0: 0,                              // hold: 위치를 기다리기 시작한 때, veil: 지도가 날아가는 동안 레이더 숨김, show: 레이더 진하기 0~1, t0: 바늘이 돌기 시작한 때
    compass: { on: false, src: null, target: 0, cur: 0, at: 0 } };

  const mLat = 110540, mLon = (lat) => 111320 * Math.cos(lat * Math.PI / 180);
  const meters = (a, b) => Math.hypot((a.lat - b.lat) * mLat, (a.lon - b.lon) * mLon((a.lat + b.lat) / 2));
  const at = (i) => ({ lat: D.ll[i][0], lon: D.ll[i][1] });
  const open = (i) => D.last[i] != null && D.last[i] > D.t;
  const reach = () => RANGE;                                          // 레이더 반경 2km. 그 안에 걷는 시간 고리(30분 = 직선 약 1.5km)
  // 걸어서 닿은 뒤 남는 시간(분). 0 보다 작으면 놓침. 걷는 시간은 '근처 역'과 같은 기준(직선 × 1.3 ÷ 분당 67m)
  const status = (o) => { const sp = D.last[o.i] - D.t - o.d * 1.3 / D.walk; return { sp, col: sp < 10 ? BAD : FG }; };
  const clock = (m) => { const t = Math.floor(21 * 60 + m) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };   // 21:00 기준 분 → 00:37
  const hm = (m) => (m >= 60 ? Math.floor(m / 60) + '시간 ' + (m % 60) + '분' : m + '분');
  function say(t) { R.msg = t; R.msgAt = performance.now(); if (D) D.redraw(); }
  function choose(i) { if (i === D.from) return; R.self = i; D.pick(i); }

  // ---------- app.js 와 주고받기 ----------
  function sync(data) {
    D = data;
    if (R.from !== D.from) {
      // 왼쪽 판에서 출발역을 바꿨으면 나도 그 역으로. 레이더가 스스로 바꾼 것(걷기·내 위치)이면 나는 그대로
      if (R.self !== D.from && !R.real) { R.target = null; R.trail = []; R.me = at(D.from); R.nearest = D.from; R.camAt = null; }
      R.self = null; R.from = D.from;
    }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  // 지도 위에 겹치는 canvas (누르기는 아래 지도로 그대로 간다) + 아래 설명 + 알림 한 줄
  function html() {
    return '<canvas id="radar" data-k="radar" style="opacity:' + R.show.toFixed(2) + '" role="img" aria-label="지도 위 막차 레이더. ' + summary + '"></canvas>' +
      '<div class="radar-key"><span title="걸어가도 여유" aria-label="흰 원, 걸어가도 여유"><i class="ok"></i><em>🚶</em></span><span title="10분 미만 남음" aria-label="붉은 원, 10분 미만 남음"><i class="bad"></i><em>🏃</em></span><span title="걸어가면 놓침" aria-label="엑스, 걸어가면 놓침"><b>✕</b>' + TAXI + '</span><span title="막차 끝" aria-label="점선 원, 막차 끝"><i class="off"></i><em>❌</em></span><span><b class="num">00:00</b> = 막차 시간</span></div>' +
      '<div id="radarHint" class="radar-hint" role="status">' + R.hint + '</div>';
  }
  // 오른쪽 단추들: 레이더 켜기/끄기, (켜져 있으면) 내 위치 따라가기, 데모 걷기
  function buttons(ev, on, toggle) {
    const b = (pressed, label, icon, click, cls) => '<button type="button" class="zb radar-b' + (cls || '') + '"' + ev({ click }) + ' aria-pressed="' + pressed + '" title="' + label + '" aria-label="' + label + '">' + icon + '</button>';
    let o = b(on, on ? '레이더 끄기' : '레이더 켜기 (내 위치 기준)', '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 L18.4 5.6"/></svg><span>레이더</span>', () => {   // 아이콘만 있으면 못 찾아서 글자를 붙임
      if (on) { stopFollow(true); toggle(false); return; }
      R.hold = performance.now(); toggle(true); startFollow();                                     // 단추를 누른 그 순간에 위치·방향 권한을 묻는다 (아이폰은 이때만 됨)
    }, ' radar-main');
    if (on) o += b(R.follow, R.follow ? '내 위치 따라가기 끄기' : touch ? '걸으며 보기 (위치와 나침반)' : '내 위치 다시 찾기', touch ? '🧭' : '📍', () => (R.follow ? stopFollow() : startFollow())) +
      b(!!R.target, R.target ? '데모 걷기 멈추기' : '데모 걷기 (가장 가까운 다른 역까지)', '🚶', demoWalk);
    return o;
  }

  // ---------- 움직이기 ----------
  function demoWalk() {
    if (R.target) { R.target = null; D.redraw(); return; }
    if (R.follow || R.real) stopFollow();
    const n = D.ll.map((_, i) => ({ i, d: meters(R.me, at(i)) })).filter((o) => o.d > 60 && D.st[o.i][0] !== D.st[D.from][0] && open(o.i) && status(o).sp >= 0).sort((a, b) => a.d - b.d)[0];
    if (!n || n.d > reach()) return say('걸어서 탈 수 있는 역 없음');
    R.target = Object.assign(at(n.i), { i: n.i }); D.redraw();
  }
  // 걸으면서 보기: 위치 + 방향. 나침반이 없거나 거절하면 걸어온 방향(GPS)으로 앞쪽을 정한다. https(또는 localhost)에서만 동작
  const turnEv = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  function onTurn(e) {
    let deg = typeof e.webkitCompassHeading === 'number' ? e.webkitCompassHeading : e.absolute && e.alpha !== null ? 360 - e.alpha : null;
    if (deg === null) return;
    deg += (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    Object.assign(R.compass, { target: deg * Math.PI / 180, src: 'sensor', at: performance.now() });
  }
  async function startFollow() {
    if (!navigator.geolocation || !isSecureContext) { R.hold = 0; return say('위치를 쓸 수 없어 출발역 기준으로 봐요'); }
    let sensor = touch && 'DeviceOrientationEvent' in window;
    if (sensor && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try { sensor = (await DeviceOrientationEvent.requestPermission()) === 'granted'; } catch { sensor = false; }
    }
    Object.assign(R, { follow: true, target: null, fix: null, course: null });
    Object.assign(R.compass, { on: true, src: null });
    if (sensor) addEventListener(turnEv, onTurn);
    say('내 위치 찾는 중…');
    R.watch = navigator.geolocation.watchPosition(onFix, (err) => { stopFollow(); say(err.code === 1 ? '위치 권한이 없어 출발역 기준으로 봐요' : '위치를 못 찾아 출발역 기준으로 봐요'); },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
  }
  function stopFollow(quiet) {
    if (R.watch !== null) navigator.geolocation.clearWatch(R.watch);
    removeEventListener(turnEv, onTurn);
    Object.assign(R, { watch: null, follow: false, real: false, msg: '', hold: 0 }); Object.assign(R.compass, { on: false, src: null });
    if (!quiet && D) D.redraw();
  }
  function onFix(p) {
    if (!D) { setTimeout(() => { if (R.follow) onFix(p); }, 50); return; }   // 첫 화면을 그리기 전에 위치가 먼저 오면 잠깐 뒤에 다시
    const c = p.coords, now = { lat: c.latitude, lon: c.longitude };
    if (Math.min(...D.ll.map((_, i) => meters(now, at(i)))) > 20000) { stopFollow(); R.me = at(D.from); R.camAt = null; return say('수도권 밖이라 출발역 기준으로 봐요'); }
    if (c.heading !== null && !Number.isNaN(c.heading) && (c.speed || 0) > 0.6) R.course = c.heading * Math.PI / 180;
    else if (R.fix && meters(R.fix, now) > Math.max(8, Math.min(25, c.accuracy / 2))) R.course = Math.atan2((now.lon - R.fix.lon) * mLon(now.lat), (now.lat - R.fix.lat) * mLat);
    if (!R.fix || meters(R.fix, now) > 8) { R.fix = now; R.trail.push(now); if (R.trail.length > 60) R.trail.shift(); }
    if (!R.real) { R.msg = ''; R.camAt = null; R.nearAt = 0; }
    Object.assign(R, { real: true, me: now, acc: c.accuracy, hold: 0 });
  }
  function tick(now, cw, ch) {
    const c = R.compass, dt = Math.min(0.1, (now - (R.prev || now)) / 1000); R.prev = now;
    if (c.on && (c.src !== 'sensor' || now - c.at > 3000)) { c.src = R.course !== null ? 'course' : null; if (c.src) c.target = R.course; }
    const goal = c.src ? c.target : c.cur, diff = (((goal - c.cur + Math.PI) % PI2) + PI2) % PI2 - Math.PI;
    c.cur += diff * Math.min(1, dt * 8);
    if (R.target) {
      const d = meters(R.me, R.target), go = D.walk / 60 * FAST * dt;
      R.heading = Math.atan2((R.target.lon - R.me.lon) * mLon(R.me.lat), (R.target.lat - R.me.lat) * mLat);
      if (d <= go + 0.5) { R.me = { lat: R.target.lat, lon: R.target.lon }; if (R.target.i != null) R.arrived = { i: R.target.i, at: now }; R.target = null; D.redraw(); }
      else { const u = go / d; R.me = { lat: R.me.lat + (R.target.lat - R.me.lat) * u, lon: R.me.lon + (R.target.lon - R.me.lon) * u }; }
      const l = R.trail[R.trail.length - 1]; if (!l || meters(l, R.me) > 15) R.trail.push(R.me);
      if (R.trail.length > 60) R.trail.shift();
    }
    // 지도 카메라: 처음엔 레이더가 꽉 차게 맞추고, 그 뒤엔 내가 100m 넘게 움직였을 때만 가운데로 (손으로 옮긴 지도를 계속 끌어오지 않게)
    // 막 켰을 때는 내 위치를 잠깐(1.5초까지) 기다렸다가 한 번에 날아간다 (출발역 → 내 위치로 두 번 움직이지 않게)
    if (R.hold && now - R.hold > HOLD_MS) R.hold = 0;
    if (!R.hold && (!R.camAt || meters(R.camAt, R.me) > 100)) {
      if (!R.fitted || !R.camAt || meters(R.camAt, R.me) > RANGE) R.veil = true;   // 멀리 갈 때만 레이더를 숨긴다. 걷는 동안은 그대로 돈다
      R.camAt = { ...R.me }; D.focus(R.me, R.fitted ? 0 : reach() * (cw < 600 ? 1.2 : 1), cw, ch); R.fitted = true;
    }
    // 지도가 도착하면 레이더가 서서히 나타나고 바늘은 북쪽에서 출발한다
    if (R.veil && !R.hold && !D.flying()) { R.veil = false; R.t0 = now; }
    R.show = calm.matches ? (R.veil ? 0 : 1) : Math.max(0, Math.min(1, R.show + (R.veil ? -dt / .15 : dt / .4)));
    // 걷거나 내 위치를 따라가는 동안, 가장 가까운 역이 바뀌면 왼쪽 판의 출발역도 바꾼다
    if ((R.target || R.real || (R.arrived && now - R.arrived.at < 600)) && now - R.nearAt > 500) {
      R.nearAt = now;
      let best = -1, bd = Infinity; D.ll.forEach((_, i) => { if (D.last[i] == null) return; const m = meters(R.me, at(i)); if (m < bd) { bd = m; best = i; } });
      if (best >= 0 && best !== R.nearest) { R.nearest = best; choose(best); }
    }
  }

  // ---------- 그리기 ----------
  function frame(now) {
    raf = 0; cv = document.getElementById('radar');
    if (!cv || !D) { if (R.follow) stopFollow(true); Object.assign(R, { target: null, arrived: null, trail: [], prev: 0, real: false, fitted: false, camAt: null, hold: 0, veil: true, show: 0 }); if (D) R.me = at(D.from); return; }   // 레이더를 끄거나 다른 화면으로 가면 멈춘다 (위치도 끈다)
    raf = requestAnimationFrame(frame);
    const dpr = Math.min(2, devicePixelRatio || 1), cw = cv.clientWidth, ch = cv.clientHeight;
    if (!cw || !ch) return;
    const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
    if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h;
    if (!R.me) R.me = at(D.from);
    tick(now, cw, ch); cv.style.opacity = R.show.toFixed(2);
    const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h);
    paint(x, now, cw, ch, dpr);
    const hint = R.msg && now - R.msgAt < 5000 ? R.msg : R.follow && !R.real ? '내 위치 찾는 중…' : '';
    if (hint !== R.hint) { R.hint = hint; const el = document.getElementById('radarHint'); if (el) el.textContent = hint; }
  }
  const arc = (x, a, b, r, s, e) => { x.beginPath(); x.arc(a, b, r, s || 0, e == null ? PI2 : e); };
  function paint(x, now, cw, ch, dpr) {
    // 지도 좌표 → 화면 픽셀. 지도 svg 는 viewBox + preserveAspectRatio slice(꽉 채우기) 라 같은 식으로 맞춘다
    const v = D.cam(), sc = Math.max(cw / v.w, ch / v.h), ox = (cw - v.w * sc) / 2, oy = (ch - v.h * sc) / 2;
    const scr = (p) => { const q = D.proj(p.lat, p.lon); return [ox + (q[0] - v.x) * sc, oy + (q[1] - v.y) * sc]; };
    const me = R.me, [mx, my] = scr(me);
    // 1m 를 동쪽·북쪽으로 옮기면 화면에서 얼마나 움직이나 → 레이더 고리를 미터로 그릴 수 있게 변환을 건다
    const e1 = scr({ lat: me.lat, lon: me.lon + 100 / mLon(me.lat) }), n1 = scr({ lat: me.lat + 100 / mLat, lon: me.lon });
    const J = [(e1[0] - mx) / 100, (e1[1] - my) / 100, (n1[0] - mx) / 100, (n1[1] - my) / 100], pxm = Math.hypot(J[0], J[1]);
    const local = () => x.setTransform(J[0] * dpr, J[1] * dpr, J[2] * dpr, J[3] * dpr, mx * dpr, my * dpr);   // (동쪽 m, 북쪽 m) 로 그리기
    const flat = () => x.setTransform(dpr, 0, 0, dpr, 0, 0);                                                    // 화면 픽셀로 그리기
    const RM = reach(), Rpx = RM * pxm, still = calm.matches, sw = -((now - R.t0) / SWEEP_MS % 1) * PI2 + Math.PI / 2;  // sw: 바늘 각도 (북쪽에서 시계 방향으로 돎)
    // 레이더 밖은 살짝 어둡게
    flat(); x.fillStyle = 'rgba(17,18,20,.42)'; x.beginPath(); x.rect(0, 0, cw, ch); x.moveTo(mx + Rpx, my); x.arc(mx, my, Rpx, 0, PI2, true); x.fill();
    // 판, 걷는 시간 고리
    local();
    x.fillStyle = 'rgba(17,18,20,.28)'; arc(x, 0, 0, RM); x.fill();
    x.lineWidth = 1 / pxm;
    for (let i = 0; i < 12; i++) { const a = i / 12 * PI2; x.strokeStyle = PAPER(.06); x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a) * RM, Math.sin(a) * RM); x.stroke(); }
    for (const m of RINGS) { x.strokeStyle = PAPER(m === 10 ? .45 : .22); x.lineWidth = 1 / pxm; arc(x, 0, 0, m * D.walk / 1.3); x.stroke(); }
    x.strokeStyle = PAPER(.5); x.lineWidth = 1.5 / pxm; arc(x, 0, 0, RM); x.stroke();                          // 바깥 원 2km
    // 도는 바늘 (움직임 줄이기 설정이면 없음). 지나간 자리에 옅은 꼬리
    if (!still) {
      if (x.createConicGradient) { const g = x.createConicGradient(sw, 0, 0); g.addColorStop(0, PAPER(.22)); g.addColorStop(.22, PAPER(0)); g.addColorStop(1, PAPER(0)); x.fillStyle = g; arc(x, 0, 0, RM); x.fill(); }
      x.strokeStyle = PAPER(.75); x.lineWidth = 1.5 / pxm; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(sw) * RM, Math.sin(sw) * RM); x.stroke();
    }
    // 보는(가는) 쪽 부채꼴: 나침반·GPS 방향, 데모 걷기면 걷는 방향
    const face = R.compass.on && R.compass.src ? R.compass.cur : R.target && R.heading !== null ? R.heading : null;
    if (face !== null) { const a = Math.PI / 2 - face; x.fillStyle = PAPER(.1); x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, RM, a - FRONT, a + FRONT); x.closePath(); x.fill(); }
    flat();
    // 위쪽 이름표 자리: 걷는 시간 고리 글자
    x.textBaseline = 'middle'; x.textAlign = 'center'; x.font = '500 10px ' + FONT; x.lineWidth = 3; x.strokeStyle = INK; x.fillStyle = FG3;   // 고리와 안 겹치게 고리 바로 안쪽에 작게
    for (const m of RINGS) { const r = m * D.walk / 1.3 * pxm; if (r < 30) continue; x.strokeText('도보 ' + m + '분', mx, my - r + 9); x.fillText('도보 ' + m + '분', mx, my - r + 9); }
    x.fillStyle = FG3; x.strokeText('2km', mx, my - Rpx + 9); x.fillText('2km', mx, my - Rpx + 9);
    x.fillStyle = PAPER(.4); for (const p of R.trail) { const [a, b] = scr(p); arc(x, a, b, 1.8); x.fill(); }
    // 역: 레이더 안에 있는 역만. 고리가 꽉 찰수록 여유, 빨강 = 10분 미만. 밝기는 처음보다 10% 더 (LIT)
    const LIT = 1.1;
    const list = [];
    D.ll.forEach((_, i) => {
      if (D.last[i] == null) return;
      const p = at(i), d = meters(me, p); if (d > RM) return;
      const [px, py] = scr(p), a = Math.atan2((p.lat - me.lat) * mLat, (p.lon - me.lon) * mLon(me.lat));   // a: 동쪽에서 반시계 (바늘과 같은 기준)
      const lag = ((a - sw) % PI2 + PI2) % PI2, glow = still ? .6 : Math.exp(-lag / 1.1), o = { i, x: px, y: py, d, open: open(i) };
      list.push(o);
      const r = 9 + (still ? 0 : glow * 3);
      if (o.open) {
        const s = status(o);
        x.globalAlpha = Math.min(1, (.55 + glow * .45) * LIT); x.strokeStyle = PAPER(.25 * LIT); x.lineWidth = 3; arc(x, px, py, r); x.stroke();
        x.strokeStyle = s.col; arc(x, px, py, r, -Math.PI / 2, s.sp < 0 ? Math.PI * 1.5 : -Math.PI / 2 + Math.max(.12, Math.min(1, s.sp / 60)) * PI2); x.stroke();
      } else { x.globalAlpha = Math.min(1, (.45 + glow * .4) * LIT); x.strokeStyle = FG3; x.lineWidth = 1.5; x.setLineDash([2, 3]); arc(x, px, py, r); x.stroke(); x.setLineDash([]); }
      x.globalAlpha = 1;
    });
    spots = list; list.sort((a, b) => a.d - b.d);
    // 걸어서 탈 수 있는 가장 가까운 역까지 점선
    const can = list.find((o) => o.open && status(o).sp >= 0);
    const line = (p, col) => { x.strokeStyle = col; x.lineWidth = 2; x.setLineDash([2, 5]); x.beginPath(); x.moveTo(mx, my); x.lineTo(p[0], p[1]); x.stroke(); x.setLineDash([]); };
    if (can) line([can.x, can.y], status(can).col);
    if (R.target) line(scr(R.target), PAPER(.45));
    // 역마다 표시 + 그 역 막차 시각: 🚶 걸어가도 여유, 🏃 10분 미만(빨강), 🚕 걸어가면 놓침, ❌ 막차 끝. 가장 가까운 탈 수 있는 역은 이름도
    for (const o of list) {
      const s = o.open ? status(o) : null, tag = !s ? '❌' : (s.sp < 0 ? '' : s.sp < 10 ? '🏃 ' : '🚶 ') + clock(D.last[o.i]);
      const txt = o === can ? D.st[o.i][0] + ' ' + tag : tag;
      x.font = '700 ' + (o === can ? 14 : 12) + 'px ' + FONT; x.textAlign = 'center'; x.lineWidth = 4; x.strokeStyle = INK; x.fillStyle = !s ? FG3 : s.col;
      x.strokeText(txt, o.x, o.y - 21); x.fillText(txt, o.x, o.y - 21);
      if (s && s.sp < 0) taxi(x, o.x - x.measureText(txt).width / 2 - TAXI_W - 5, o.y - 21 - TAXI_H / 2);
    }
    // 나: 퍼지는 고리 + 점 (+ 위치 오차)
    if (R.real && R.acc > 30) { x.strokeStyle = PAPER(.35); x.lineWidth = 1; x.setLineDash([3, 4]); arc(x, mx, my, Math.min(Rpx, R.acc * pxm)); x.stroke(); x.setLineDash([]); }
    if (!still) { const p = now % 1600 / 1600; x.strokeStyle = PAPER(.6 * (1 - p)); x.lineWidth = 2; arc(x, mx, my, 9 + p * 22); x.stroke(); }
    x.fillStyle = FG; x.strokeStyle = INK; x.lineWidth = 3; arc(x, mx, my, 7); x.stroke(); x.fill();
    x.font = '700 12px ' + FONT; x.textAlign = 'center'; x.lineWidth = 3; x.strokeText('나', mx, my + 19); x.fillStyle = FG; x.fillText('나', mx, my + 19);
    // 화면 읽기용 한 줄 (그림에는 안 그림): 걸어서 탈 수 있는 가장 가까운 막차
    const where = R.real ? '내 위치' : D.st[D.from][0] + ' 기준';
    const near = can ? D.st[can.i][0] + ' 막차까지 ' + hm(Math.floor(status(can).sp)) + ' 여유' : list.some((o) => o.open) ? '걸어서 탈 종점행 막차 없음' : '주변 역 종점행 막차 끝';
    const head = where + ' · ' + near;
    if (summary !== head) { summary = head; cv.setAttribute('aria-label', '지도 위 막차 레이더. ' + head); }
  }
  // 확인용: 지금 레이더가 무엇을 그리고 있나 (가운데, 레이더 안 역과 남는 분)
  window.__radarState = () => D && { me: R.me, real: R.real, follow: R.follow, show: R.show, from: D.st[D.from][0], stations: spots.map((o) => ({ name: D.st[o.i][0], m: Math.round(o.d), spare: o.open ? Math.floor(status(o).sp) : null, x: Math.round(o.x), y: Math.round(o.y) })) };
  window.__radarFix = (lat, lon, acc) => onFix({ coords: { latitude: lat, longitude: lon, accuracy: acc || 10, heading: null, speed: 0 } });
  window.MAKCHA_RADAR = { sync, html, buttons };
})();
