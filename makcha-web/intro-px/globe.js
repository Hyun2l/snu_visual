// 도입부: 우주 → 지구 → 한국 → 서울. 영상이 아니라 화면 해상도에 맞춰 바로 그린다 (WebGL2)
// 불빛 = NASA Black Marble(실제 위성 야경), 땅·바다 = NASA Blue Marble, 해안선 = Natural Earth (tools/geo/globe.py)
// 그리는 순서: ① 구름 그림 한 번 굽기 ② 장면(밝기 제한 없이) ③ 밝은 곳 번짐 ④ 화면 밝기로 눌러 담기
// 부모(js/scroll.js)와 주고받는 말: px-load(받는 중) · px-ready(준비됨) · px-alt(고도) · px-done(끝) · px-fail(못 그림)
//   부모 → px-hello(준비됐는지 묻기), {type:'px-play', R}(시작, R = 서울 지도와 크기가 같아지는 지구 반지름 CSS px)
(() => {
  'use strict';
  const V = '?v=133', embed = parent !== window, post = (m) => { if (embed) parent.postMessage(m, '*'); };
  let ready = false, failed = false, t0 = null, done = false;
  const fail = () => { if (failed) return; failed = true; post({ type: 'px-fail' }); };
  const cv = document.getElementById('c');
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  // 동아시아·한국 그림의 범위, 서울 메가맵이 덮는 곳 (megamap/tiles/v1/tiles.json): 경도 범위, 위도 범위
  const ASIA = [95, 150, 15, 55], KOREA = [124, 132, 33, 39.5], MAPBOX = [126.755, 127.195, 37.42, 37.71], ROADS = [126.35, 127.60, 36.98, 37.98];
  // 2026-12-20 00:10(한국 시각)에 해가 머리 위에 있는 곳: 지구 반대편 → 가장자리로만 빛이 새어 나온다
  const SUN = [-48, -23.4];

  const VS = `#version 300 es
  out vec2 v; void main() { v = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.); gl_Position = vec4(v * 2. - 1., 0., 1.); }`;
  const HEAD = `#version 300 es
  precision highp float; precision highp sampler2D; in vec2 v; out vec4 o;
  const float D = 57.29577951;
  float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h1(i), h1(i + vec2(1,0)), f.x), mix(h1(i + vec2(0,1)), h1(i + 1.), f.x), f.y); }
  `;
  // ① 구름: 구 위의 3차원 무늬를 비틀어 저기압처럼 휘게 (평면에 그리면 극지방이 찌그러진다)
  const CLOUD = HEAD + `
  float h3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
    return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * n3(p); p = p * 2.03 + 17.; a *= .52; } return s; }
  void main() {
    float lon = (v.x - .5) * 6.2831853, lat = (v.y - .5) * 3.14159265;
    vec3 p = vec3(cos(lat) * cos(lon), sin(lat) * 1.5, cos(lat) * sin(lon)) * 2.6;
    vec3 w = vec3(fbm(p + 3.1), fbm(p + 11.7), fbm(p + 23.5)) - .5;
    float c = fbm(p * 1.5 + w * 3.4), band = .5 + .5 * cos(lat * 5.2 + w.x * 3.);
    float d = smoothstep(.50 - .07 * band, .80, c);
    o = vec4(d * (.45 + .55 * fbm(p * 9. + w * 6.)), 0., 0., 1.);
  }`;
  // ② 장면
  const SCENE = HEAD + `
  uniform vec2 uSize, uC; uniform float uF, uAlt, uPitch, uTime, uDot, uMap;
  uniform vec3 uSun;                                        // 가운데 지점 기준 (동, 북, 위)
  uniform sampler2D uL0, uL1, uL2, uG0, uG1, uG2, uT0, uT1, uT2, uM, uN, uK, uRd;
  uniform vec4 uB1, uB2, uBM, uBR;
  vec2 box(vec2 ll, vec4 b) { return vec2((ll.x - b.x) / (b.y - b.x), (b.w - ll.y) / (b.w - b.z)); }
  float inside(vec2 u, float e) { vec2 a = smoothstep(vec2(0.), vec2(e), u) * smoothstep(vec2(0.), vec2(e), 1. - u); return a.x * a.y; }
  // 크게 늘릴 때 네모 점이 보이지 않는 부드러운 확대 (B-spline)
  float cubic(sampler2D t, vec2 u) {
    vec2 z = vec2(textureSize(t, 0)), x = u * z - .5, f = fract(x); x -= f; vec2 f2 = f * f, f3 = f2 * f;
    vec2 w0 = (1. - 3. * f + 3. * f2 - f3) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3;
    vec2 a = w0 + w1, b = w2 + w3, p = (x - .5 + w1 / a) / z, q = (x + 1.5 + w3 / b) / z;
    return a.y * (a.x * textureLod(t, p, 0.).r + b.x * textureLod(t, vec2(q.x, p.y), 0.).r) + b.y * (a.x * textureLod(t, vec2(p.x, q.y), 0.).r + b.x * textureLod(t, q, 0.).r);
  }
  // 별: 보는 방향에 붙어 있어 카메라를 기울이면 같이 움직인다
  vec3 stars(vec3 d) {
    vec3 a = abs(d); vec2 p = a.z > a.x && a.z > a.y ? d.xy / a.z : a.y > a.x ? d.xz / a.y + 9. : d.yz / a.x + 23.;
    vec3 s = vec3(0.); float px = 1. / uF;
    for (int k = 0; k < 2; k++) {
      float g = k == 0 ? .021 : .008; vec2 q = p / g, i = floor(q), r = h2(i + float(k) * 51.);
      float m = h1(i + 5. + float(k)), e = length(q - i - .15 - .7 * r) * g / (px * uDot);
      s += step(.74, m) * exp(-e * e * 1.6) * pow(h1(i + 9.), 7.) * (k == 0 ? 2.6 : .8) * mix(vec3(1., .80, .62), vec3(.66, .80, 1.), r.x);
    }
    return s;
  }
  void main() {
    vec2 q = gl_FragCoord.xy - .5 * uSize;
    float sp = sin(uPitch), cp = cos(uPitch);
    // 가운데 지점을 원점으로 푸는 카메라 (지표 가까이에서도 소수점 오차가 없다)
    vec3 cam = uAlt * vec3(0., -sp, cp), d = normalize(vec3(q.x, sp * uF + cp * q.y, -cp * uF + sp * q.y));
    float b = dot(cam, d) + d.z, cc = dot(cam, cam) + 2. * cam.z, disc = b * b - cc;
    // 지구를 스쳐 가는 높이 (가장자리 대기)
    vec3 near = cam + d * max(-b, 0.); float h = (dot(near, near) + 2. * near.z) / (1. + sqrt(max(1. + dot(near, near) + 2. * near.z, 0.)));
    vec3 nd = normalize(near + vec3(0., 0., 1.)), col = stars(d);
    float px = max(-b, uAlt) / uF, cover = smoothstep(-.8, .8, -h / px);
    float ls = dot(nd, uSun), rimDay = smoothstep(-.22, .30, ls), look = pow(max(dot(d, uSun), 0.), 5.);
    float H = max(.0105, px * 1.1);
    if (b < 0.) {
      float a = exp(-max(h, 0.) / H), thin = exp(-max(h, 0.) / (H * .32));
      vec3 blue = vec3(.10, .34, 1.), dawn = vec3(1., .46, .17);
      vec3 air = mix(blue, vec3(.45, .72, 1.), thin) * (.10 + 2.1 * rimDay) * a + dawn * thin * rimDay * (.5 + 3. * look);
      air += vec3(.10, .30, .16) * exp(-pow((h - .0155) / max(.0016, px), 2.)) * .22;     // 밤하늘 대기광 (얇은 초록 줄)
      col = col * (1. - .85 * a) + air * (1. - cover) ;
    }
    float s0 = disc > 0. && b < 0. ? cc / (-b + sqrt(disc)) : max(-b, 0.);
    vec3 g = cam + d * s0; vec2 p = g.xy; float z = 1. + g.z;
    float lat0 = uC.y / D, sl = sin(lat0), cl = cos(lat0); vec2 rel;
    if (dot(p, p) < .0012) { float tn = sl / cl; rel = D * vec2(p.x / cl * (1. + p.y * tn), p.y - .5 * p.x * p.x * tn); }
    else rel = vec2(D * atan(p.x, z * cl - p.y * sl), D * asin(clamp(z * sl + p.y * cl, -1., 1.)) - uC.y);
    vec2 gx = dFdx(rel), gy = dFdy(rel);
    if (cover > 0.) {
      vec2 ll = uC + rel; if (ll.x > 180.) ll.x -= 360.; if (ll.x < -180.) ll.x += 360.;
      vec3 n = normalize(g + vec3(0., 0., 1.)); float facing = max(dot(n, -d), 0.);
      float deg = s0 / uF * D;                               // 화면 한 점 = 몇 도
      vec2 f0 = vec2(1. / 360., -1. / 180.), f1 = vec2(1. / (uB1.y - uB1.x), -1. / (uB1.w - uB1.z)), f2 = vec2(1. / (uB2.y - uB2.x), -1. / (uB2.w - uB2.z));
      vec2 u0 = box(ll, vec4(-180., 180., -90., 90.)), u1 = box(ll, uB1), u2 = box(ll, uB2);
      float w1 = inside(u1, .10) * smoothstep(.13, .06, deg), w2 = inside(u2, .10) * smoothstep(.030, .012, deg);
      #define T3(a0, a1, a2) mix(mix(textureGrad(a0, u0, gx * f0, gy * f0), textureGrad(a1, u1, gx * f1, gy * f1), w1), textureGrad(a2, u2, gx * f2, gy * f2), w2)
      vec2 no = vec2(0.);
      float d0 = (textureGrad(uL0, u0, no, no).r * 255. - 128.) / 16. * .087890625;
      float d1 = (textureGrad(uL1, u1, no, no).r * 255. - 128.) / 16. * .02;
      float d2 = (textureGrad(uL2, u2, no, no).r * 255. - 128.) / 16. * .004;
      float dist = mix(d0, d1, w1 * (1. - smoothstep(.08, .15, abs(d1)))); dist = mix(dist, d2, w2 * (1. - smoothstep(.016, .030, abs(d2))));
      float soft = deg / max(facing, .25), land = smoothstep(-soft * .7, soft * .7, dist);
      // 땅·바다: 달빛에 비친 색
      vec3 t = pow(T3(uT0, uT1, uT2).rgb, vec3(2.2)); float lum = dot(t, vec3(.3, .5, .2));
      float fine = .75 + .5 * noise(ll * 60.) ;
      vec3 ground = mix(vec3(lum), t, .55) * vec3(.62, .78, 1.15) * .34 * fine + vec3(.0012, .0018, .0034);
      vec3 sea = mix(t, vec3(lum), .2) * vec3(.17, .50, 1.) * .075 + vec3(.0006, .0016, .0052);
      vec3 moon = normalize(vec3(.46, .34, .82)), c = mix(sea, ground, land) * (.35 + .95 * max(dot(n, moon), 0.));
      float glint = pow(max(dot(reflect(d, n), moon), 0.), 38.);
      c += vec3(.05, .085, .15) * glint * (1. - land) * .26;
      c += vec3(.010, .026, .052) * exp(-abs(dist) / (soft * 1.3)) * (1. - land) * smoothstep(.0004, .004, deg);   // 파도 닿는 선
      float sunl = dot(n, uSun);
      c += (mix(sea * 5., ground * 5., land) * max(sunl + .04, 0.) * vec3(1., .86, .72) * 1.6);                         // 새벽이 닿는 가장자리
      // 도시 불빛
      float l = T3(uG0, uG1, uG2).r; if (deg < .004 && w2 > 0.) l = mix(l, cubic(uG2, u2), w2 * smoothstep(.004, .0018, deg)); float e = l * l * (1. + 4.5 * pow(l, 5.));
      // 위성 사진의 한 점은 500m라, 더 다가가면 실제 버스길·정류장을 따라 불을 켠다 (tools/geo/globe.py 의 '길')
      float dc = deg * uDot, closeup = smoothstep(.0130, .0040, dc);
      if (closeup > 0.) {
        vec2 ur = box(ll, uBR), fr = vec2(1. / (uBR.y - uBR.x), -1. / (uBR.w - uBR.z)); float ir = smoothstep(.12, .88, inside(ur, .24) + (noise(ll * 14.) - .5) * .5) * uMap;
        float rd = textureGrad(uRd, ur, gx * fr, gy * fr).r, halo = textureGrad(uRd, ur, gx * fr * 14. + vec2(.0016, 0.), gy * fr * 14. + vec2(0., .0016)).r;
        float near = rd * rd * (2.2 + 2.6 * l) + halo * halo * 3.2 * (.4 + l) + rd * .35 + l * l * .05;
        e = mix(e, mix(l * l * l * .62 * (.45 + 1.1 * noise(ll * 60.) * (.4 + noise(ll * 210.))), near, ir), closeup);
      }
      vec3 tint = mix(vec3(1., .40, .10), vec3(1., .66, .31), smoothstep(.12, .85, l));
      tint = mix(tint, vec3(.90, .88, .86), smoothstep(.62, .90, noise(ll * 31.)) * .45);                              // 흰 LED 동네
      float tw = .93 + .07 * sin(uTime * 2.2 + h1(floor(ll * 40.)) * 40.);
      vec3 city = tint * e * 1.35 * mix(.07, 1., smoothstep(.00026, .0020, dc)) * tw * (1. - smoothstep(-.02, .12, sunl)) * mix(1., .55, pow(1. - facing, 3.));
      c += city;
      // 구름: 지표보다 조금 위에 떠 있어 다가가면 어긋나 보인다
      float high = smoothstep(.09, .34, uAlt);
      if (high > 0.) {
        float ch = .0022, c2 = cc - 2. * ch; float bd = b * b - c2;
        vec3 k = cam + d * (c2 / (-b + sqrt(max(bd, 0.)))); vec2 off = (k.xy - p) * D; off.x /= max(cos(ll.y / D), .2);
        vec2 cu = u0 + off * f0 + vec2(uTime * .00025, 0.);
        float cl2 = textureGrad(uK, cu, gx * f0, gy * f0).r * high * (1. - .80 * exp(-dot((ll - vec2(128.5, 36.5)) / vec2(9., 6.), (ll - vec2(128.5, 36.5)) / vec2(9., 6.))));
        float up = textureGrad(uK, cu + vec2(.0016, -.0022), gx * f0, gy * f0).r * high;
        vec3 cc3 = vec3(.052, .070, .112) * (.35 + .9 * max(dot(n, moon), 0.)) * (1. + 1.3 * clamp(cl2 - up, -.5, .6));
        cc3 += vec3(1., .62, .38) * max(sunl + .07, 0.) * 1.5 + vec3(1., .55, .24) * e * .10;
        c = mix(c, cc3, cl2 * .82);
      }
      // 공기: 멀리 볼수록(지평선 쪽) 푸르게
      float path = pow(1. - facing, 3.4), lit = smoothstep(-.28, .30, sunl);
      c = c * (1. - .55 * path) + mix(vec3(.018, .060, .190), vec3(.20, .50, 1.15), lit) * path * (.55 + 1.9 * lit);
      c += vec3(1., .42, .15) * pow(1. - facing, 9.) * lit * 1.2;
      // 서울: 실제 지도가 불빛 속에서 나타난다
      vec2 um = box(ll, uBM); float im = inside(um, .24) * uMap * smoothstep(.0120, .0045, dc);
      if (im > 0.) {
        vec2 fm = vec2(1. / (uBM.y - uBM.x), -1. / (uBM.w - uBM.z));
        vec3 m = textureGrad(uM, um, gx * fm, gy * fm).rgb, nl = textureGrad(uN, um, gx * fm, gy * fm).rgb;
        float settle = smoothstep(.0019, .00032, dc), ml = dot(m, vec3(.34, .5, .16));
        vec3 ln = pow(m, vec3(2.2)); float lm = clamp(max(ln.r, max(ln.g, ln.b)), 1e-5, .98); vec3 flat3 = ln * (-log(1. - lm) / lm);  // 마지막에 원래 지도 색 그대로 나오게 거꾸로 계산
        float water = smoothstep(.04, .14, m.b - max(m.r, m.g)), green = smoothstep(.02, .07, m.g - max(m.r, m.b));
        vec3 glow = city * (1. - water) * (1. - .93 * green) * (1. + .8 * smoothstep(.10, .34, ml)) + vec3(1., .55, .22) * pow(smoothstep(.10, .40, ml), 1.6) * (1. - water) * (1. - .95 * green) * .42 + pow(nl, vec3(1.4)) * 1.6;
        c = mix(c, flat3 + glow * (1. - settle), im);
      }
      col = mix(col, c, cover);
    }
    o = vec4(min(max(col, 0.), 60.), 1.);
  }`;
  // ③ 번짐: 절반씩 줄였다가 다시 키운다 (작은 별빛부터 넓은 도시 빛무리까지 한 번에)
  const DOWN = HEAD + `uniform sampler2D uS; uniform vec2 uPx; uniform float uCut;
  vec3 g(vec2 a) { vec3 c = texture(uS, v + a * uPx).rgb; if (uCut > 0.) { c = min(c, 12.); float m = max(c.r, max(c.g, c.b)); c *= smoothstep(uCut, uCut * 4., m) / (1. + m * .12); } return c; }
  void main() { o = vec4((g(vec2(0.)) * 4. + g(vec2(1.)) + g(vec2(-1.)) + g(vec2(1., -1.)) + g(vec2(-1., 1.))) / 8., 1.); }`;
  const UP = HEAD + `uniform sampler2D uS; uniform vec2 uPx; uniform float uK1;
  void main() { vec3 c = vec3(0.); c += texture(uS, v + vec2(-2., 0.) * uPx).rgb + texture(uS, v + vec2(2., 0.) * uPx).rgb + texture(uS, v + vec2(0., 2.) * uPx).rgb + texture(uS, v + vec2(0., -2.) * uPx).rgb;
    c += 2. * (texture(uS, v + uPx).rgb + texture(uS, v - uPx).rgb + texture(uS, v + vec2(1., -1.) * uPx).rgb + texture(uS, v + vec2(-1., 1.) * uPx).rgb); o = vec4(c / 12. * uK1, 1.); }`;
  // ④ 담기: 아주 밝은 곳은 하얗게 타지 않고 부드럽게 눌린다
  const OUT = HEAD + `uniform sampler2D uS, uBl; uniform float uBloom, uVig;
  void main() { vec3 c = texture(uS, v).rgb + texture(uBl, v).rgb * uBloom; vec2 q = v - .5; c *= 1. - uVig * smoothstep(.12, .62, dot(q, q) * 1.6);
    float m = max(max(c.r, max(c.g, c.b)), 1e-5), k = 1. - exp(-m); c = mix(c / m, vec3(1.), .82 * smoothstep(1.1, 9., m)) * k; c = pow(c, vec3(1. / 2.2)); o = vec4(c + (h1(gl_FragCoord.xy) - .5) / 255., 1.); }`;

  // ---------- 카메라 ----------
  // 처음엔 천천히, 중간에 빠르게, 끝에는 서울 지도가 내려가는 속도와 같게. 한국 위에서는 비스듬히 기울였다가 똑바로 선다
  const T = 7.4, FROM = { lon: 104, lat: 24 }, SEOUL = { lon: 127.0148, lat: 37.5764 }, V0 = .09, V1 = .415, FOV = 1.5;   // FOV: 화면 높이의 몇 배 거리에서 보나
  const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (x * 6 - 15) + 10); };
  let Rend = 243000;
  function camAt(t) {
    const f = Math.max(innerHeight, innerWidth * .62) * FOV, short = Math.min(innerWidth, innerHeight);
    const far = short * (innerWidth < innerHeight ? .43 : .36), dist = Math.sqrt(1 + (f / far) ** 2) - 1;   // 지구가 이 반지름으로 보이는 거리
    const A = Math.log(f / dist), B = Math.log(Rend), u = Math.min(1, t / T), u2 = u * u, u3 = u2 * u, u4 = u3 * u, u5 = u4 * u;
    const y = A + (B - A) * (10 * u3 - 15 * u4 + 6 * u5) + V0 * T * (u - 6 * u3 + 8 * u4 - 3 * u5) + V1 * T * (-4 * u3 + 7 * u4 - 3 * u5);
    const w = Math.exp(-1.15 * (y - A)) * Math.pow(1 - u, .6), alt = f / Math.exp(y);
    const pitch = .98 * sm((u - .10) / .36) * (1 - sm((u - .50) / .36));
    return { f, alt, pitch, u, lon: SEOUL.lon + (FROM.lon - SEOUL.lon) * w, lat: SEOUL.lat + (FROM.lat - SEOUL.lat) * w };
  }
  function sunAt(c) {
    const r = Math.PI / 180, dl = (SUN[0] - c.lon) * r, a = SUN[1] * r, b = c.lat * r;
    return [Math.cos(a) * Math.sin(dl), Math.sin(a) * Math.cos(b) - Math.cos(a) * Math.sin(b) * Math.cos(dl), Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(dl)];
  }

  if (!gl) { fail(); addEventListener('message', (e) => { if (e.source === parent && e.data === 'px-hello') post({ type: 'px-fail' }); }); return; }
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  function prog(fs) {
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const loc = {}; return { p, u: (n) => n in loc ? loc[n] : (loc[n] = gl.getUniformLocation(p, n)) };
  }
  let scene, down, up, out, aniso, HDR;
  const UNITS = ['uL0', 'uL1', 'uL2', 'uG0', 'uG1', 'uG2', 'uT0', 'uT1', 'uT2', 'uM', 'uN', 'uK'], WORK = 12;   // 12, 13번은 번짐 계산용
  const blank = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); return t; };
  function wrap(min, wx) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wx || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
  }
  function setup() {
    HDR = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
    aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.bindVertexArray(gl.createVertexArray()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    scene = prog(SCENE); down = prog(DOWN); up = prog(UP); out = prog(OUT);
    gl.useProgram(scene.p); UNITS.forEach((n, i) => gl.uniform1i(scene.u(n), i));
    gl.uniform4f(scene.u('uB1'), ...ASIA); gl.uniform4f(scene.u('uB2'), ...KOREA); gl.uniform4f(scene.u('uBM'), ...MAPBOX); gl.uniform4f(scene.u('uBR'), ...ROADS); gl.uniform1i(scene.u('uRd'), 14);
    for (const p of [down, up, out]) { gl.useProgram(p.p); gl.uniform1i(p.u('uS'), WORK); }
    gl.uniform1i(out.u('uBl'), WORK + 1);
    // 구름 굽기
    const p = prog(CLOUD), fb = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0 + 11); const t = blank();
    gl.texStorage2D(gl.TEXTURE_2D, 12, gl.R8, 2048, 1024); wrap(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, 2048, 1024); gl.useProgram(p.p); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteProgram(p.p);
    for (const k of [9, 10, 14]) { gl.activeTexture(gl.TEXTURE0 + k); blank(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3)); wrap(gl.LINEAR); }
  }
  function tex(unit, img, gray, mip) {
    gl.activeTexture(gl.TEXTURE0 + unit); blank();
    gl.texImage2D(gl.TEXTURE_2D, 0, gray ? gl.R8 : gl.RGB8, gray ? gl.RED : gl.RGB, gl.UNSIGNED_BYTE, img);
    wrap(mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    if (img.close) img.close();
  }
  // 그림판: 0 = 장면, 1~ = 번짐 (절반씩)
  let pads = [], padKey = '';
  function makePads(w, h) {
    if (padKey === w + 'x' + h) return; padKey = w + 'x' + h;
    for (const p of pads) { gl.deleteTexture(p.t); gl.deleteFramebuffer(p.f); } pads = [];
    for (let i = 0; i < 8 && Math.min(w, h) > 8; i++) {
      gl.activeTexture(gl.TEXTURE0 + WORK); const t = blank();
      gl.texStorage2D(gl.TEXTURE_2D, 1, HDR ? gl.RGBA16F : gl.RGBA8, w, h); wrap(gl.LINEAR);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      pads.push({ t, f, w, h }); w = Math.ceil(w / 2); h = Math.ceil(h / 2);
    }
  }
  const load = async (url) => { const i = new Image(); i.src = url; await i.decode(); return createImageBitmap(i, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); };
  // 서울 지도 그림: 배경(01)과 노선(02) 타일 2단계. 도입부가 이어서 쓰는 타일과 같은 파일이라 두 번 받지 않는다
  let mapIn = null;
  async function loadMap() {
    load('data/road.webp' + V).then((i) => tex(14, i, true, true), () => {});
    const base = '../megamap/tiles/v1/', meta = await (await fetch(base + 'tiles.json')).json();
    const pad = () => new OffscreenCanvas(1942, 1610), a = pad(), b = pad(), g = a.getContext('2d'), n = b.getContext('2d');
    n.fillStyle = '#000'; n.fillRect(0, 0, 1942, 1610);
    for (const id of ['01', '02']) {
      const lv = meta.layers.find((l) => l.id === id).levels[2], jobs = [];
      for (let y = 0; y < lv.rows; y++) for (let x = 0; x < lv.cols; x++) if (!lv.empty.includes(x + '_' + y)) jobs.push(load(base + id + '/2/' + x + '_' + y + '.webp').then((i) => [i, x, y]));
      for (const [i, x, y] of await Promise.all(jobs)) { g.drawImage(i, x * 512, y * 512); if (id === '02') n.drawImage(i, x * 512, y * 512); }
    }
    g.fillStyle = 'rgba(5,7,13,.17)'; g.fillRect(0, 0, 1942, 1610);   // 서울 지도 화면과 같은 밤 어둡기
    tex(9, a.transferToImageBitmap(), false, true); tex(10, b.transferToImageBitmap(), false, true); mapIn = performance.now();
  }

  // ---------- 그리기: 그래픽이 느린 기기는 해상도를 조금씩 낮춰 끊김 없이 ----------
  let q = 1, slow = 0, last = 0;
  const tri = (f, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const use = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  function draw(t, now) {
    const dpr = Math.min(devicePixelRatio || 1, 2) * q, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    makePads(w, h);
    const c = camAt(t), U = scene.u;
    gl.useProgram(scene.p);
    gl.uniform2f(U('uSize'), w, h); gl.uniform2f(U('uC'), c.lon, c.lat); gl.uniform1f(U('uF'), c.f * dpr); gl.uniform1f(U('uAlt'), c.alt);
    gl.uniform1f(U('uPitch'), c.pitch); gl.uniform1f(U('uTime'), now / 1000 % 1000); gl.uniform1f(U('uDot'), dpr); gl.uniform3f(U('uSun'), ...sunAt(c));
    gl.uniform1f(U('uMap'), mapIn == null ? 0 : Math.min(1, (now - mapIn) / 500));
    use(WORK, null); use(WORK + 1, null); tri(pads[0].f, w, h);
    gl.useProgram(down.p);
    for (let i = 1; i < pads.length; i++) { use(WORK, pads[i - 1].t); gl.uniform2f(down.u('uPx'), 1 / pads[i - 1].w, 1 / pads[i - 1].h); gl.uniform1f(down.u('uCut'), i === 1 ? .10 : 0); tri(pads[i].f, pads[i].w, pads[i].h); }
    gl.useProgram(up.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = pads.length - 1; i > 1; i--) { use(WORK, pads[i].t); gl.uniform2f(up.u('uPx'), .5 / pads[i].w, .5 / pads[i].h); gl.uniform1f(up.u('uK1'), .78); tri(pads[i - 1].f, pads[i - 1].w, pads[i - 1].h); }
    gl.disable(gl.BLEND);
    const end = 1 - sm((c.u - .80) / .20);                             // 지도로 넘어갈 때는 번짐·비네트 없이 같은 밝기로
    gl.useProgram(out.p); use(WORK, pads[0].t); use(WORK + 1, pads[1].t); gl.uniform1f(out.u('uBloom'), .20 * end); gl.uniform1f(out.u('uVig'), .45 * end);
    tri(null, w, h);
    return c;
  }
  function frame(now) {
    const dt = now - last; last = now;
    if (t0 != null && dt > 26 && dt < 200) { if (++slow > 8 && q > .5) { q = Math.max(.5, q * .8); slow = 0; } } else slow = Math.max(0, slow - .25);
    const t = t0 == null ? 0 : (now - t0) / 1000, c = draw(t, now);
    if (t0 != null) post({ type: 'px-alt', t, km: 6371 * c.alt });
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
      const names = ['land0', 'land1', 'land2', 'lite0', 'lite1', 'lite2', 'terra0', 'terra1', 'terra2'];
      const imgs = await Promise.all(names.map((f) => load('data/' + f + '.webp' + V).then((i) => { post({ type: 'px-load', f: ++n / names.length }); return i; })));
      imgs.forEach((i, k) => tex(k, i, k < 6, k > 2));
      const still = new URLSearchParams(location.search).get('t');     // 확인용: ?t=3.2 는 그 순간에 멈춘 그림
      if (still != null) { await loadMap(); mapIn = -1e4; const s = () => { draw(+still, 1000); requestAnimationFrame(s); }; s(); return; }
      draw(0, 0); ready = true; post({ type: 'px-ready' });
      requestAnimationFrame(frame);
      if (!embed) start();
    } catch (err) { console.warn('지구를 그리지 못했어요', err); fail(); }
  })();
})();
