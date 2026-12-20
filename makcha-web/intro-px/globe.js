// 도입부: 우주 → 지구 → 한국 → 서울. 영상이 아니라 화면 해상도에 맞춰 바로 그린다 (WebGL2) → 어떤 화면에서도 깨지지 않는다
// 자료: Natural Earth 육지·도시 (tools/geo/globe.py). 해안선은 '거리 그림'이라 크게 늘려도 선이 또렷하다
// 부모(js/scroll.js)와 주고받는 말: px-load(받는 중) · px-ready(준비됨) · px-alt(고도) · px-done(끝) · px-fail(못 그림)
//   부모 → px-hello(준비됐는지 묻기), {type:'px-play', R}(시작, R = 서울 지도와 크기가 같아지는 지구 반지름 CSS px)
(() => {
  'use strict';
  const embed = parent !== window, post = (m) => { if (embed) parent.postMessage(m, '*'); };
  let ready = false, failed = false, t0 = null, done = false;
  const fail = () => { if (failed) return; failed = true; post({ type: 'px-fail' }); };
  const cv = document.getElementById('c');
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  // 자료 세 장: 전 세계 → 동아시아 → 한국 (경도 범위, 위도 범위, 크기)
  const LV = [[-180, 180, -90, 90, 4096, 2048], [95, 150, 15, 55, 2750, 2000], [124, 132, 33, 39.5, 2000, 1625]];
  const MAPBOX = [126.755, 127.195, 37.42, 37.71];   // 서울 메가맵이 덮는 곳 (megamap/tiles/v1/tiles.json)

  const VS = `#version 300 es
  void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, 0., 1.); }`;
  const FS = `#version 300 es
  precision highp float; precision highp sampler2D;
  uniform vec2 uSize, uC; uniform float uR, uTime, uDot, uMap;
  uniform sampler2D uL0, uL1, uL2, uG0, uG1, uG2, uM;
  uniform vec4 uB1, uB2, uBM;
  out vec4 o;
  const float D = 57.29577951;
  float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h1(i), h1(i + vec2(1,0)), f.x), mix(h1(i + vec2(0,1)), h1(i + 1.), f.x), f.y); }
  vec2 box(vec2 ll, vec4 b) { return vec2((ll.x - b.x) / (b.y - b.x), (b.w - ll.y) / (b.w - b.z)); }
  float inside(vec2 u, float e) { vec2 a = smoothstep(vec2(0.), vec2(e), u) * smoothstep(vec2(0.), vec2(e), 1. - u); return a.x * a.y; }
  // 도시 불빛 점: 지구에 붙은 칸마다 하나씩, 밀도가 높을수록 많이 켜진다
  float dots(vec2 ll, float g, float lit, float px) {
    vec2 q = vec2(ll.x * .79, ll.y) / g, i = floor(q), f = q - i; float s = 0.;
    vec2 r = h2(i), c = .2 + .6 * r; float on = h1(i + 7.7);
    float rad = mix(.07, .2, h1(i + 3.1)), aa = px / g;
    s = (1. - smoothstep(rad - aa, rad + aa, length(f - c))) * step(on, lit - .004);
    float b = h1(i + 1.3); return s * (.22 + .78 * b * b) * (.88 + .12 * sin(uTime * 3. + on * 60.));
  }
  void main() {
    vec2 p = (gl_FragCoord.xy - .5 * uSize) / uR; float r2 = dot(p, p), px = 1. / uR;
    // 별
    vec3 col = vec3(.004, .006, .016);
    vec2 sg = gl_FragCoord.xy / (uDot * 34.), si = floor(sg); vec2 sr = h2(si + 11.);
    float sd = length(fract(sg) - (.15 + .7 * sr)) * 34., sb = h1(si + 5.);
    col += step(.45, sb) * (1. - smoothstep(.35, 1.05, sd)) * mix(.25, 1., pow(h1(si + 9.), 3.)) * vec3(.86, .92, 1.);
    float r = sqrt(r2), edge = r - 1.;
    vec3 sun = normalize(vec3(-.93, .24, -.16));          // 해는 서쪽 가장자리 너머 (한국은 밤)
    vec2 dir = p / max(r, 1e-5); float day = clamp(.5 - .62 * dir.x + .2 * dir.y, 0., 1.);
    if (edge > -px) {
      float a = exp(-max(edge, 0.) * 26.) ;
      col = mix(col, vec3(.16, .42, .95), a * a * (.18 + .62 * day)) ;
    }
    if (r2 < 1. + 2. * px) {
      float z = sqrt(max(1. - r2, 0.)); vec2 ll;
      float lat0 = uC.y / D, sp = sin(lat0), cp = cos(lat0);
      if (uR * .02 > .5 * max(uSize.x, uSize.y)) {         // 많이 다가가면 작은 각도 식 (정밀도 때문에)
        float tn = sp / cp;
        ll = uC + D * vec2(p.x / cp * (1. + p.y * tn), p.y - .5 * p.x * p.x * tn);
      } else ll = vec2(uC.x + D * atan(p.x, z * cp - p.y * sp), D * asin(clamp(z * sp + p.y * cp, -1., 1.)));
      if (ll.x > 180.) ll.x -= 360.; if (ll.x < -180.) ll.x += 360.;
      float deg = D / uR;                                   // 화면 한 점 = 몇 도
      vec2 u0 = box(ll, vec4(-180., 180., -90., 90.)), u1 = box(ll, uB1), u2 = box(ll, uB2);
      float w1 = inside(u1, .04) * smoothstep(.12, .05, deg), w2 = inside(u2, .06) * smoothstep(.016, .007, deg);
      // 해안선까지 거리(도). 자료 칸 크기가 달라도 같은 단위로 섞는다
      vec2 gx = vec2(0.);
      float d0 = (textureGrad(uL0, u0, gx, gx).r * 255. - 128.) / 16. * .087890625;
      float d1 = (textureGrad(uL1, u1, gx, gx).r * 255. - 128.) / 16. * .02;
      float d2 = (textureGrad(uL2, u2, gx, gx).r * 255. - 128.) / 16. * .004;
      // 고운 그림은 해안선 가까이에서만 쓴다 (먼 곳은 값이 꽉 차 있어 네모난 경계가 보이게 된다)
      float dist = mix(d0, d1, w1 * (1. - smoothstep(.08, .15, abs(d1))));
      dist = mix(dist, d2, w2 * (1. - smoothstep(.016, .030, abs(d2))));
      float lit = mix(mix(textureGrad(uG0, u0, gx, gx).r, textureGrad(uG1, u1, gx, gx).r, w1), textureGrad(uG2, u2, gx, gx).r, w2);
      float land = smoothstep(-deg * .75, deg * .75, dist);
      float far = smoothstep(.002, .05, deg);
      // 땅과 바다: 어두운 밤 색, 얕은 바다는 조금 밝게
      float tone = noise(ll * 1.3) * .5 + noise(ll * 4.1 + 9.) * .3 + noise(ll * 13. + 3.) * .2;
      float ice = smoothstep(64., 72., abs(ll.y) + tone * 4.);
      vec3 ground = mix(vec3(.050, .078, .092), vec3(.098, .132, .140), tone);
      ground *= mix(.62, 1., far);
      ground = mix(ground, vec3(.26, .30, .36), ice * .8);
      vec3 sea = mix(vec3(.010, .022, .062), vec3(.016, .046, .108), tone);
      float shelf = exp(min(dist, 0.) / max(deg * 14., .02));
      sea += vec3(.010, .040, .064) * shelf;
      vec3 s = mix(sea, ground, land);
      s += vec3(.07, .12, .16) * exp(-abs(dist) / (deg * 1.6)) * .55;        // 해안선
      // 빛: 서쪽 가장자리로 갈수록 새벽빛, 한국 쪽은 은은한 달빛
      vec3 n = vec3(p, z); float sunl = clamp(dot(n, sun) * 1.6 - .25, 0., 1.);
      s *= .72 + .5 * z * 1. + sunl * 2.6;
      // 도시 불빛
      float l = lit * land * (1. - .75 * sunl);
      float lev = log2(deg * uDot * 4.6), k = floor(lev), f = lev - k;
      float density = mix(pow(smoothstep(.03, 1.05, l), 1.3) * .95, smoothstep(.02, .5, l) * .9, far);
      float near = smoothstep(.00045, .0045, deg);          // 서울에 다가갈수록 불빛을 줄여 지도에 자리를 내준다
      float pts = mix(dots(ll, exp2(k + 0.) , density, deg), dots(ll, exp2(k + 1.), density, deg), f);
      vec3 warm = mix(vec3(1., .56, .20), vec3(1., .90, .66), smoothstep(.25, .95, l));
      s += vec3(1., .50, .17) * (pow(l, 1.6) * mix(.03 + .13 * near, .8, far) * mix(.45 + 1.1 * noise(ll * 22.) * noise(ll * 57.) * 2., 1., far)) + warm * pts * mix(.35 + 1.25 * near, 1.7, far);
      // 가장자리 대기
      float rim = pow(1. - z, 3.2);
      s += vec3(.12, .34, .86) * rim * (.22 + .9 * day);
      // 서울 지도: 다가가면 실제 메가맵 그림이 그 자리에서 나타난다
      if (uMap > 0.) {
        vec2 um = box(ll, uBM); vec3 m = texture(uM, um).rgb;
        s = mix(s, m, inside(um, .22) * uMap * smoothstep(.0017, .00055, deg));
      }
      col = mix(s, col, smoothstep(1. - px * .8, 1. + px * .8, r));
    }
    col += (h1(gl_FragCoord.xy) - .5) / 255.;               // 어두운 곳 띠 무늬 없애기
    o = vec4(col, 1.);
  }`;

  // ---------- 카메라: 처음엔 천천히, 중간에 빠르게, 끝에는 서울 지도가 내려가는 속도와 같게 (중간에 서지 않는다) ----------
  const T = 6.6, FROM = { lon: 99, lat: 27 }, SEOUL = { lon: 127.0148, lat: 37.5764 }, V0 = .10, V1 = .415;   // 속도 = 1초에 ln(배율)
  let Rend = 77800 * 4;
  function camAt(t) {
    const short = Math.min(innerWidth, innerHeight), A = Math.log(short * (innerWidth < innerHeight ? .36 : .3)), B = Math.log(Rend);
    const u = Math.min(1, t / T), u2 = u * u, u3 = u2 * u, u4 = u3 * u, u5 = u4 * u;
    // 5차 에르미트: 양 끝 위치·속도를 맞추고 가속은 0
    let y = A + (B - A) * (10 * u3 - 15 * u4 + 6 * u5) + V0 * T * (u - 6 * u3 + 8 * u4 - 3 * u5) + V1 * T * (-4 * u3 + 7 * u4 - 3 * u5);
    const w = Math.exp(-1.25 * (y - A)) * Math.pow(1 - u, .6);   // 다가간 만큼 가운데도 서울로
    return { R: Math.exp(y), lon: SEOUL.lon + (FROM.lon - SEOUL.lon) * w, lat: SEOUL.lat + (FROM.lat - SEOUL.lat) * w };
  }

  if (!gl) { fail(); addEventListener('message', (e) => { if (e.source === parent && e.data === 'px-hello') post({ type: 'px-fail' }); }); return; }
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  let U;
  function setup() {
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr); gl.bindVertexArray(gl.createVertexArray());
    U = (n) => gl.getUniformLocation(pr, n);
    ['uL0', 'uL1', 'uL2', 'uG0', 'uG1', 'uG2', 'uM'].forEach((n, i) => gl.uniform1i(U(n), i));
    gl.uniform4f(U('uB1'), ...LV[1].slice(0, 4)); gl.uniform4f(U('uB2'), ...LV[2].slice(0, 4)); gl.uniform4f(U('uBM'), ...MAPBOX);
  }
  function tex(unit, img, gray) {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gray ? gl.R8 : gl.RGB8, gray ? gl.RED : gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (gray) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    else { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
  }
  const load = async (url) => { const i = new Image(); i.src = url; await i.decode(); return createImageBitmap(i, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); };
  // 서울 지도 그림: 배경(01)과 노선(02) 타일 2단계. 도입부가 이어서 쓰는 타일과 같은 파일이라 두 번 받지 않는다
  let mapIn = null;
  async function loadMap() {
    const base = '../megamap/tiles/v1/', meta = await (await fetch(base + 'tiles.json')).json();
    const c = new OffscreenCanvas(1942, 1610), g = c.getContext('2d');
    for (const id of ['01', '02']) {
      const lv = meta.layers.find((l) => l.id === id).levels[2], jobs = [];
      for (let y = 0; y < lv.rows; y++) for (let x = 0; x < lv.cols; x++) if (!lv.empty.includes(x + '_' + y)) jobs.push(load(base + id + '/2/' + x + '_' + y + '.webp').then((i) => [i, x, y]));
      for (const [i, x, y] of await Promise.all(jobs)) g.drawImage(i, x * 512, y * 512);
    }
    g.fillStyle = 'rgba(5,7,13,.17)'; g.fillRect(0, 0, 1942, 1610);   // 서울 지도 화면과 같은 밤 어둡기
    tex(6, c.transferToImageBitmap(), false); mapIn = performance.now();
  }

  // ---------- 그리기: 그래픽이 느린 기기는 해상도를 조금씩 낮춰 끊김 없이 ----------
  let q = 1, slow = 0, last = 0;
  function draw(t, now) {
    const dpr = Math.min(devicePixelRatio || 1, 2) * q, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h);
    const c = camAt(t);
    gl.uniform2f(U('uSize'), w, h); gl.uniform2f(U('uC'), c.lon, c.lat); gl.uniform1f(U('uR'), c.R * dpr);
    gl.uniform1f(U('uTime'), now / 1000); gl.uniform1f(U('uDot'), dpr);
    gl.uniform1f(U('uMap'), mapIn == null ? 0 : Math.min(1, (now - mapIn) / 500));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return c;
  }
  function frame(now) {
    const dt = now - last; last = now;
    if (t0 != null && dt > 26 && dt < 200) { if (++slow > 8 && q > .5) { q = Math.max(.5, q * .8); slow = 0; } } else slow = Math.max(0, slow - .25);
    const t = t0 == null ? 0 : (now - t0) / 1000, c = draw(t, now);
    if (t0 != null) post({ type: 'px-alt', t, km: 6371 * (innerHeight / 2 / c.R) * 1.4 });
    if (t >= T && !done) { done = true; post({ type: 'px-done' }); }
    if (t < T) requestAnimationFrame(frame);   // 그 뒤로는 부모가 마지막 그림을 지도와 같은 비율로 키우며 걷어 낸다
  }
  const start = (R) => { if (t0 != null || failed) return; if (R) Rend = R; t0 = last = performance.now(); loadMap().catch(() => {}); };
  addEventListener('message', (e) => {
    if (e.source !== parent) return;
    if (e.data === 'px-hello') { if (failed) post({ type: 'px-fail' }); else if (ready) post({ type: 'px-ready' }); }
    if (e.data && e.data.type === 'px-play') start(e.data.R);
  });
  (async () => {
    try {
      setup();
      let n = 0;
      const names = ['land0', 'land1', 'land2', 'lite0', 'lite1', 'lite2'];
      const imgs = await Promise.all(names.map((f) => load('data/' + f + '.webp?v=131').then((i) => { post({ type: 'px-load', f: ++n / 6 }); return i; })));
      imgs.forEach((i, k) => tex(k, i, true));
      ready = true; post({ type: 'px-ready' });
      requestAnimationFrame(frame);
      const still = new URLSearchParams(location.search).get('t');     // 확인용: ?t=3.2 는 그 순간에 멈춘 그림
      if (still != null) { await loadMap(); mapIn = -1e4; const s = () => { draw(+still, 1000); requestAnimationFrame(s); }; s(); } else if (!embed) start();
    } catch (err) { console.warn('지구를 그리지 못했어요', err); fail(); }
  })();
})();
