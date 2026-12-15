// 2안 · 자동 카메라 여행: 우주 → 밤의 지구 → 서울 → 지금 있는 곳(낙성대)까지 확대 → 앱의 '꺼지는 서울'로 자동으로 넘어간다
// 모든 그림은 작은 캔버스(화면의 1/4)에 그린 뒤 CSS로 키우고 점 무늬로 가려 LED 도트처럼 보인다.
(() => {
  'use strict';
  const NOW = MAP.now || 210; // 지금 = 00:30 (21:00부터 지난 분), 앱과 같게 발표용 고정 (js/geo.js)
  const P = 4;                // 점 하나 = 화면 4px
  const MW = 876, MH = 753;   // 지도 좌표 크기 (data.js 기준)
  const ON = MAP.st[MAP.orig][0];                        // 출발역(지금 있는 곳) = 낙성대
  const HD = Rails.points[MAP.orig];
  const cv = document.getElementById('dots');
  const ctx = cv.getContext('2d', { willReadFrequently: false });
  document.documentElement.style.setProperty('--p', P + 'px');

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
  function drawCity(alpha, mz, focus, t, time) {
    const base = Math.max(W / MW, H / MH);
    // Pixelcore 마지막 프레임은 16:9 영상 폭이 지도 876칸이다.
    // 휴대폰의 위아래 여백까지 계산해 같은 크기에서 확대를 시작한다.
    const filmScale = Math.min(W, H * 16 / 9) / MW;
    const blend = pxMode === 'city' ? smooth(seg(mz, zoomAt(CITY_P), 1.15)) : 1;
    const s = lerp(filmScale, base * mz, blend);
    const fx = lerp(lerp(filmCenter[0], MW / 2, blend), HD[0], focus);
    const fy = lerp(lerp(filmCenter[1], MH / 2, blend), HD[1], focus);
    const ox = W / 2 - fx * s, oy = H / 2 - fy * s;
    const X = (x) => ox + x * s, Y = (y) => oy + y * s;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    Mega.draw(ctx, W, H, s, ox, oy);
    // 밤이 깊을수록 도시가 어두워진다
    ctx.fillStyle = 'rgba(5,7,13,' + (0.05 + 0.4 * (t / NOW)).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
    ctx.lineCap = 'round';
    const lw = Math.max(0.7, 1.5 * base * Math.min(mz, 1.6)); // 확대해도 선은 너무 굵어지지 않게
    const trace = g => {
      if (!g.path) {
        ctx.moveTo(X(g.x1), Y(g.y1));
        ctx.lineTo(X(g.x2), Y(g.y2));
        return;
      }
      g.path.forEach(([x,y],i) => i ? ctx.lineTo(X(x),Y(y)) : ctx.moveTo(X(x),Y(y)));
    };
    // 끝난 노선
    ctx.strokeStyle = '#232327'; ctx.lineWidth = Math.max(0.6, lw * 0.6);
    ctx.beginPath(); SEGS.forEach((g) => { if (g.off <= t) { trace(g); } }); ctx.stroke();
    // 달리는 노선: 넓은 빛 + 심
    (Mega.original ? [[lw * 2.4, 0.22]] : [[lw * 2.4, 0.22], [lw, 1]]).forEach(([w, a]) => {
      ctx.lineWidth = w; ctx.globalAlpha = alpha * a;
      SEGS.forEach((g) => { if (g.off > t) { ctx.strokeStyle = g.c; ctx.beginPath(); trace(g); ctx.stroke(); } });
    });
    // 지금 있는 곳 표시: 숨 쉬는 고리
    ctx.globalAlpha = alpha;
    const pr = (time / 1400) % 1;
    ctx.strokeStyle = 'rgba(243,241,231,' + (1 - pr).toFixed(2) + ')'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(X(HD[0]), Y(HD[1]), 2 + pr * 10, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(Math.round(X(HD[0])) - 1, Math.round(Y(HD[1])) - 1, 3, 3);
    ctx.restore();
  }

  // 마지막: 점으로 찍은 큰 역 이름판
  function drawSign(a) {
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    const fs = Math.round(Math.min(H * 0.16, W * 0.09));
    ctx.font = '700 ' + fs + "px 'Pretendard', sans-serif";
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const y = H * 0.27;
    const w = ctx.measureText(ON).width + fs * 1.2;
    ctx.fillStyle = 'rgba(5,7,13,.75)'; ctx.fillRect(W / 2 - w / 2, y - fs * 0.85, w, fs * 1.7);
    ctx.fillStyle = '#3BA54A'; ctx.fillRect(W / 2 - w / 2, y + fs * 0.85 - 2, w, 2);
    ctx.fillStyle = '#F3F1E7'; ctx.fillText(ON, W / 2, y);
    ctx.restore();
  }

  // ---------- 장면 글 ----------
  const NL = new Set(MAP.lines.map((l) => l.name)).size;
  const SC = [
    { at: 0, rail: '우주', k: '(01) ' + CLOCK(NOW) + ' · 지구 위 36,000km', t: '오늘 밤,<br>막차는 이미 떠났을까요?', s: '우주에서 지금 있는 곳까지 내려가요.' },
    { at: 0.16, rail: '지구', k: '(02) 동아시아의 밤', t: '불빛이 가장<br>진한 곳으로', s: '밤에도 꺼지지 않는 도시, 서울로 내려가요.' },
    { at: 0.36, rail: '서울', k: '(03) 서울 · 지금 ' + CLOCK(NOW), t: '벌써 노선이<br>하나둘 꺼졌어요', s: '수도권 지하철 ' + NL + '개 노선 가운데 지금 ' + liveCount(NOW) + '개만 아직 달려요. 빛나는 선이 아직 다니는 길이에요.' },
    { at: 0.58, rail: ON, k: '(04) ' + ON + ' · 지금 ' + CLOCK(NOW), t: '지금 여기서<br>집에 갈 수 있을까요?', s: '곧 밤 9시부터 노선이 꺼지는 서울로 넘어가요.' },
  ];
  const cap = document.querySelector('.cap'), capK = document.getElementById('capK'), capT = document.getElementById('capT'), capS = document.getElementById('capS'), cta = document.getElementById('cta');
  const railDots = document.getElementById('railDots'), railFill = document.getElementById('railFill');
  railDots.innerHTML = SC.map((c, i) => '<li>' + String(i + 1).padStart(2, '0') + ' ' + c.rail + '</li>').join('');
  const lis = railDots.querySelectorAll('li');
  let scene = -1;
  function setScene(i) {
    if (i === scene) return; scene = i;
    const c = SC[i];
    capK.textContent = c.k; capT.innerHTML = c.t; capS.textContent = c.s; cta.hidden = !c.cta;
    cap.classList.remove('swap'); void cap.offsetWidth; cap.classList.add('swap');
    lis.forEach((li, j) => li.classList.toggle('on', j <= i));
  }

  // ---------- 시간 → 카메라 (스크롤 없이 자동으로) ----------
  const AUTO = 11000, HOLD = 1600;   // 내려가는 데 11초, 다 내려가서 1.6초 머문 뒤 앱으로
  const clockAt = () => NOW;
  function zoomAt(p) {
    if (p < 0.36) return lerp(0.5, 1, smooth(seg(p, 0.3, 0.36)));
    if (p < 0.58) return lerp(1, 1.15, seg(p, 0.36, 0.58));
    return lerp(1.15, 3.6, smooth(seg(p, 0.58, 0.96)));
  }
  const focusAt = (p) => smooth(seg(p, 0.5, 0.9));
  const altAt = (p) => p < 0.4 ? Math.exp(lerp(Math.log(36000), Math.log(60), Math.pow(seg(p, 0, 0.4), 1.3))) : p < 0.58 ? lerp(60, 12, seg(p, 0.4, 0.58)) : lerp(12, 0.3, smooth(seg(p, 0.58, 0.96)));
  const fmtAlt = (km) => km >= 100 ? Math.round(km).toLocaleString('ko-KR') + ' km' : km >= 1 ? km.toFixed(1) + ' km' : Math.round(km * 1000) + ' m';

  const altEl = document.getElementById('alt'), liveEl = document.getElementById('live'), clockEl = document.getElementById('clock'), hint = document.getElementById('hint');
  let t0 = null, leaving = false;
  const go = () => { if (leaving) return; leaving = true; try { sessionStorage.setItem('makcha-intro', '1'); } catch (e) {} document.body.classList.add('leave'); setTimeout(() => { location.href = Mega.original ? 'app.html?map=B' : 'app.html'; }, 600); };
  // 건너뛰기는 오른쪽 위 '건너뛰기' 버튼이나 Esc 키로만 (창을 누르기만 해도 넘어가 버리던 문제)
  document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); go(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') go(); });
  // Pixelcore 지구 장면(intro-px)이 먼저 우주 → 지구 → 한국 → 서울을 보여 주고 'px-done'을 보내면
  // 여기서 서울 지도(p = 0.42)부터 낙성대까지 이어서 내려간다. 4초 안에 소식이 없으면(WebGL2 없음 등) 예전 지구로.
  const pxEl = document.getElementById('px');
  let pxMode = pxEl ? 'wait' : 'off', pxSeen = false, pxT = null;
  if (Mega.original) document.querySelectorAll('a[href^="app.html"]').forEach(a => { a.search = '?map=B'; });
  const CITY_P = 0.42, REST = 5200;
  addEventListener('message', (e) => {
    if (!pxEl || e.source !== pxEl.contentWindow || !e.data) return;
    if (e.data.type === 'px-alt') { pxSeen = true; altEl.textContent = fmtAlt(e.data.km); }
    if (e.data.type === 'px-done' && pxMode === 'wait') { pxMode = 'city'; pxT = null; pxEl.classList.add('off'); setTimeout(() => pxEl.remove(), 900); }
  });
  setTimeout(() => { if (pxMode === 'wait' && !pxSeen) { pxMode = 'off'; t0 = null; pxEl.remove(); } }, 4000);
  function frame(time) {
    if (pxMode === 'wait') { clockEl.textContent = CLOCK(NOW); liveEl.textContent = liveCount(NOW) + '개'; requestAnimationFrame(frame); return; }
    if (t0 == null) t0 = time;
    let el = time - t0, p;
    if (pxMode === 'city') {
      if (pxT == null) pxT = time;
      const e2 = time - pxT;
      p = clamp(CITY_P + (1 - CITY_P) * e2 / REST);
      if (e2 > REST + HOLD) go();
    } else {
      p = clamp(el / AUTO);
      if (el > AUTO + HOLD) go();
    }
    const t = clockAt(p);
    const cityA = smooth(seg(p, 0.3, 0.42));
    if (cityA < 1) drawEarth(seg(p, 0, 0.42), time); else { ctx.fillStyle = '#111214'; ctx.fillRect(0, 0, W, H); }
    if (cityA > 0) drawCity(cityA, zoomAt(p), focusAt(p), t, time);
    drawSign(smooth(seg(p, 0.8, 0.9)));

    let i = 0; SC.forEach((c, j) => { if (p >= c.at - 0.001) i = j; }); setScene(i);
    railFill.style.height = (p * 100).toFixed(1) + '%';
    altEl.textContent = fmtAlt(pxMode === 'city' ? lerp(15.5, 0.3, smooth(seg(p, CITY_P, 0.96))) : altAt(p));   // 지구 장면이 끝난 높이(약 15km)에서 이어서
    liveEl.textContent = liveCount(t) + '개';
    clockEl.textContent = CLOCK(t);
    
    requestAnimationFrame(frame);
  }
  (document.fonts ? document.fonts.load("700 20px 'Pretendard'") : Promise.resolve()).finally(() => requestAnimationFrame(frame));
})();
