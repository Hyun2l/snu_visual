// Pixelcore 지구에서 메가맵으로, 기기 위치로 한 번 더 확대한다.
(() => {
  'use strict';
  const NOW = MAP.now || 210; // 지금 = 00:30 (21:00부터 지난 분), 앱과 같게 발표용 고정 (js/geo.js)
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
  const hash = (x, y) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  const vnoise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  const fbm = (x, y) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 5; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= 0.5; } return s; };

  // ---------- 밤의 지구: 위경도 무늬를 미리 만든다 (땅, 불빛) ----------
  // 지구는 돌지 않고, 한반도 자리(K)가 화면 오른쪽 위에 오도록 고정. 카메라가 K로 내려간다.
  const KX = 0.30, KY = -0.28;
  const TW = 768, TH = 384;
  const LAND = new Float32Array(TW * TH), LIT = new Float32Array(TW * TH);
  const tex = (lon, lat) => [(lon / (2 * Math.PI) + 0.5) * TW, (0.5 - lat / Math.PI) * TH];
  const KZ = Math.sqrt(1 - KX * KX - KY * KY);
  const [ktx, kty] = tex(Math.atan2(KX, KZ), -Math.asin(KY));
  // 다른 큰 도시 불빛 몇 곳 (K 둘레)
  const CITIES = [[ktx, kty, 3.2, 1.3], [ktx - 40, kty + 6, 4, 0.8], [ktx + 26, kty - 14, 3, 0.7], [ktx - 70, kty - 18, 5, 0.75], [ktx + 10, kty + 30, 3.5, 0.6], [ktx - 120, kty + 40, 6, 0.6], [ktx - 18, kty + 16, 2.5, 0.6], [ktx + 4, kty + 12, 2, 0.55]];
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const i = y * TW + x;
    const dk = Math.hypot(x - ktx, (y - kty) * 1.4);
    let land = fbm(x / 70, y / 70) + (dk < 14 ? 0.3 : 0) - (Math.abs(y - TH / 2) > TH * 0.42 ? 0.2 : 0);
    land = clamp((land - 0.5) * 9);
    LAND[i] = land;
    let lit = 0;
    if (land > 0.3) {
      lit = clamp((fbm(x / 9 + 50, y / 9) - 0.55) * 3) * 0.55;
      if (hash(x, y) > 0.992) lit = Math.max(lit, 0.6 + hash(y, x) * 0.4);
    }
    // 도시는 흐린 덩어리가 아니라 반짝이는 점들의 무리: 가운데일수록 점이 빽빽하고 밝다
    CITIES.forEach(([cx, cy, r, s]) => { const d = Math.hypot(x - cx, y - cy); const g = Math.exp(-(d * d) / (2 * r * r)); const sp = hash(x * 3 + 11, y * 7 + 5); if (sp < g * 1.1) lit += s * (0.45 + 0.55 * g) * (0.6 + 0.4 * hash(x, y * 13)); else lit += s * g * 0.12; });
    LIT[i] = clamp(lit, 0, 1.4);
  }
  const sample = (A, fx, fy) => { fx = ((fx % TW) + TW) % TW; fy = clamp(fy, 0, TH - 1.001); const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = (x0 + 1) % TW, y1 = Math.min(TH - 1, y0 + 1), u = fx - x0, v = fy - y0; return lerp(lerp(A[y0 * TW + x0], A[y0 * TW + x1], u), lerp(A[y1 * TW + x0], A[y1 * TW + x1], u), v); };

  // ---------- 화면 크기 ----------
  let W = 0, H = 0, img = null;
  function resize() {
    W = Math.ceil(innerWidth / P); H = Math.ceil(innerHeight / P);
    cv.width = W; cv.height = H; cv.style.width = W * P + 'px'; cv.style.height = H * P + 'px';
    img = ctx.createImageData(W, H);
  }
  addEventListener('resize', resize); resize();

  // ---------- 장면 1~2: 우주와 지구 (점마다 계산) ----------
  function drawEarth(e, time) {
    const d = img.data;
    const zoom = Math.pow(16, Math.pow(e, 1.7));
    const r = Math.min(W, H) * 0.38 * zoom;
    const f = smooth(e);
    const fx = KX * f, fy = KY * f;                  // 카메라가 바라보는 구 위 자리
    const ox = W * lerp(0.58, 0.5, f), oy = H * lerp(0.46, 0.5, f);
    const tw = Math.floor(time / 140);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const u = (x - ox) / r + fx, v = (y - oy) / r + fy;
        const d2 = u * u + v * v;
        let R = 4, G = 6, B = 12;
        if (d2 < 1) {
          const z = Math.sqrt(1 - d2);
          const [tx, ty] = tex(Math.atan2(u, z), -Math.asin(v));
          const land = sample(LAND, tx, ty), lit = sample(LIT, tx, ty);
          const shade = 0.35 + 0.65 * z;
          R = lerp(6, 16, land) * shade; G = lerp(12, 20, land) * shade; B = lerp(30, 28, land) * shade;
          // 가장자리 대기
          const rim = Math.pow(1 - z, 3) * 70; R += rim * 0.25; G += rim * 0.5; B += rim * 1.4;
          if (lit > 0.04) {
            const fl = 0.85 + 0.15 * hash(x + tw, y);
            const L = lit * fl;
            R += 255 * L; G += 150 * L; B += 40 * L;
            if (L > 0.85) { R += 60; G += 70; B += 40; }
          }
        } else if (d2 < 1.16) {
          const a = Math.pow((1.16 - d2) / 0.16, 2.2);
          R += 20 * a; G += 60 * a; B += 160 * a;
        } else {
          const h = hash(x, y);
          if (h > 0.9955) { const s = 120 + 135 * hash(x + tw * 7, y) * (h - 0.9955) / 0.0045; R += s; G += s; B += s * 1.05; }
        }
        const i = (y * W + x) * 4;
        d[i] = R > 255 ? 255 : R; d[i + 1] = G > 255 ? 255 : G; d[i + 2] = B > 255 ? 255 : B; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // ---------- 장면 3~5: 서울 지도와 노선 ----------
  const filmCenter = MAP.proj(37.5764, 127.0148); // intro-px/main.js SEOUL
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
  function drawCity(alpha, mz, focus, t, time, preload = false) {
    const HD = target.point;
    const base = Math.max(W / MW, H / MH);
    const s = base * mz;
    const fx = lerp(filmCenter[0], HD[0], focus);
    const fy = lerp(filmCenter[1], HD[1], focus);
    const ox = W / 2 - fx * s, oy = H / 2 - fy * s;
    if (preload) return Mega.draw(null, W, H, s, ox, oy);
    const X = (x) => ox + x * s, Y = (y) => oy + y * s;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    Mega.draw(ctx, W, H, s, ox, oy);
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
  const AUTO = 11000, HOLD = 2300;   // 내려가는 데 11초, 다 내려가서 2.3초 머문 뒤 앱으로
  const clockAt = () => NOW;
  function zoomAt(p) {
    if (p < 0.36) return lerp(0.5, 1, smooth(seg(p, 0.3, 0.36)));
    if (p < 0.58) return lerp(1, 1.15, seg(p, 0.36, 0.58));
    return lerp(1.15, 5.2, smooth(seg(p, 0.58, 0.96)));
  }
  const focusAt = (p) => target.ready ? smooth(seg(p, 0.57, 0.90)) : 0;
  const altAt = (p) => p < 0.4 ? Math.exp(lerp(Math.log(36000), Math.log(60), Math.pow(seg(p, 0, 0.4), 1.3))) : p < 0.58 ? lerp(60, 12, seg(p, 0.4, 0.58)) : lerp(12, 0.3, smooth(seg(p, 0.58, 0.96)));
  const fmtAlt = (km) => km >= 100 ? Math.round(km).toLocaleString('ko-KR') + ' km' : km >= 1 ? km.toFixed(1) + ' km' : Math.round(km * 1000) + ' m';

  const altEl = document.getElementById('alt'), liveEl = document.getElementById('live'), clockEl = document.getElementById('clock');
  let t0 = null, leaving = false;
  const go = () => { if (leaving) return; leaving = true; try { sessionStorage.setItem('makcha-intro', '1'); } catch (e) {} document.body.classList.add('leave'); setTimeout(() => { location.href = Mega.original ? 'app.html?map=B' : 'app.html'; }, 600); };
  // 건너뛰기는 오른쪽 위 '건너뛰기' 버튼이나 Esc 키로만 (창을 누르기만 해도 넘어가 버리던 문제)
  document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); go(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') go(); });
  // Pixelcore 지구 장면(intro-px)이 먼저 우주 → 지구 → 한국 → 서울을 보여 주고 'px-done'을 보내면
  // 여기서 서울 지도(p = 0.42)부터 위치 지점까지 이어서 내려간다. 4초 안에 소식이 없으면(WebGL2 없음 등) 예전 지구로.
  const pxEl = document.getElementById('px');
  let warmed = false, preparedKey, prepared = false, pxMode = pxEl ? 'wait' : 'off', pxSeen = false, pxT = null;
  if (Mega.original) document.querySelectorAll('a[href^="app.html"]').forEach(a => { a.search = '?map=B'; });
  const CITY_P = 0.42, REST = 6400;
  // 영상이 사라지는 동안에도 같은 카메라 시계를 유지한다.
  const cityZoom = p => {
    const u = seg(p, CITY_P, 1);
    const start = zoomAt(CITY_P);
    return start * Math.pow(5.2/start, 1 - Math.pow(1-u, 1.65));
  };
  const cityFocus = p => target.ready ? smooth(seg(p, CITY_P, 0.90)) : 0;
  let nextWarm = 0;
  function startCity() {
    pxMode = 'city';
    pxEl.classList.add('off');
    setTimeout(() => pxEl.remove(), 900);
  }
  addEventListener('message', (e) => {
    if (!pxEl || e.source !== pxEl.contentWindow || !e.data) return;
    if (e.data.type === 'px-alt' && pxMode === 'wait') {
      // 영상이 끝나기 전에 실제 타일을 준비하고, 마지막 불빛을 메가맵으로 녹인다.
      if (e.data.t > 2.5) prepared = true;
      if (e.data.t >= 6.1) startCity();
      pxSeen = true;
      altEl.textContent = fmtAlt(e.data.km);
    }
    if (e.data.type === 'px-done' && pxMode === 'wait') startCity();
  });
  setTimeout(() => { if (pxMode === 'wait' && !pxSeen) { pxMode = 'off'; t0 = null; pxEl.remove(); } }, 4000);
  function frame(time) {
    if (pxMode === 'wait') {
      const key = [W,H,Mega.revision].join('/');
      if (prepared && key !== preparedKey) {
        preparedKey = key;
        ctx.fillStyle = '#05070D';
        ctx.fillRect(0,0,W,H);
        drawCity(1,zoomAt(CITY_P),0,NOW,time);
      }
      clockEl.textContent = CLOCK(NOW); liveEl.textContent = liveCount(NOW) + '개'; requestAnimationFrame(frame); return; }
    if (t0 == null) t0 = time;
    let el = time - t0, p;
    if (pxMode === 'city') {
      if (pxT == null) pxT = time;
      const e2 = time - pxT;
      p = clamp(CITY_P + (1 - CITY_P) * e2 / REST);
      if (e2 >= REST) go();
    } else {
      p = clamp(el / AUTO);
      if (el > AUTO + HOLD) go();
    }
    if (!warmed && p >= .98) {
      warmed = true;
      Mega.warmRiver();
    }
    const t = clockAt(p);
    const cityA = smooth(seg(p, 0.3, 0.42));
    if (cityA < 1) drawEarth(seg(p, 0, 0.42), time); else { ctx.fillStyle = '#05070D'; ctx.fillRect(0, 0, W, H); }
    if (pxMode === 'city') {
      // 영상 끝의 정지 구간도 지도와 같은 비율로 확대한다.
      const zoom = cityZoom(p);
      if (pxEl.isConnected && !reduced) pxEl.style.transform = 'scale(' + zoom / zoomAt(CITY_P) + ')';
      drawCity(1, zoom, cityFocus(p), t, time);
      if (time >= nextWarm && p < 0.96) {
        nextWarm = time + 250;
        const ahead = clamp(p + (1-CITY_P)*850/REST);
        drawCity(1, cityZoom(ahead), cityFocus(ahead), t, time, true);
      }
    } else if (cityA > 0) drawCity(cityA, zoomAt(p), focusAt(p), t, time);
    status.classList.toggle('finished', target.ready && p >= 0.68);
    place.classList.toggle('visible', target.ready && p >= 0.83);
    altEl.textContent = fmtAlt(pxMode === 'city' ? lerp(15.5, 0.3, smooth(seg(p, CITY_P, 0.96))) : altAt(p));   // 지구 장면이 끝난 높이(약 15km)에서 이어서
    liveEl.textContent = liveCount(t) + '개';
    clockEl.textContent = CLOCK(t);
    
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
