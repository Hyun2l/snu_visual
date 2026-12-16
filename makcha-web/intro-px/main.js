// @ts-check
// 막차 대합실 도입부: 우주 → 지구 → 한국 → 서울 (Pixelcore film, DECISIONS.md)
// 지구는 정사영(orthographic) 구. 붙여 넣은 그림이 아니라, 매 장면 화면 픽셀마다 경위도를 거꾸로 계산해
// Natural Earth 육지 격자(data/land*.png)와 도시 불빛 밀도(data/lite*.png)를 읽고, 구의 법선을 G-버퍼에 써서
// 빛(태양·달빛)은 엔진이 계산한다. 00:30 KST라 보이는 반구는 밤: 태양은 서쪽 가장자리 너머에 있다.
import { createApp, setFrame, bakeScene, Z, rampFrom, buildPalette, registerPalette, keyLight, hexToLinear, STEP } from './engine/pixelcore.js';

const W = 480, H = 270;
setFrame(W, H);
const EMBED = new URLSearchParams(location.search).has('embed');

// ---------- 자료: 육지 마스크와 불빛 밀도 (경위도 격자) ----------
const LV = await (await fetch('data/levels.json')).json();
/** @param {string} url */
async function gray(url) {
  const img = new Image(); img.src = url; await img.decode();
  const c = new OffscreenCanvas(img.width, img.height), g = /** @type {any} */ (c.getContext('2d', { willReadFrequently: true }));
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data, out = new Uint8Array(img.width * img.height);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
  return out;
}
for (const l of LV) { [l.land, l.lite] = await Promise.all([gray(`data/land${l.name}.png`), gray(`data/lite${l.name}.png`)]); }

// ---------- 팔레트 (어둠 → 밝음) ----------
const OCEAN = rampFrom([0x020618, 0x06152e, 0x134178], 10);
const LAND = rampFrom([0x061120, 0x344c55, 0x789698], 10);
const ICE = rampFrom([0x0c1016, 0x8a96a6, 0xe8eef4], 6);
const CITY = rampFrom([0x613119, 0xffaa38, 0xffedaf], 8);
const AIR = rampFrom([0x08142c, 0x3a70c0, 0xa8d0ff], 6);
const SPACE = rampFrom([0x010205, 0x05070d], 3);
const STAR = rampFrom([0x6a7088, 0xdce4ff], 3);
registerPalette('earth', buildPalette({ ramps: [OCEAN, LAND, ICE, CITY, AIR, SPACE, STAR] }));
const C = { ocean: OCEAN[5], shelf: OCEAN[6], land: [LAND[3], LAND[4]], gap: LAND[3], ice: ICE[1], city: CITY, air: AIR[3] };
const GRAIN = [0.32, 0.16, 0.08, 0.04, 0.02, 0.01, 0.005, 0.0025, 0.00125, 0.000625];   // 도트 칸 크기(도): 칸 하나가 화면 3~6px

// ---------- 카메라 시간표 (초) ----------
// 끝 장면 = 서울 지도(js/geo.js, 876×753) 가운데, 지도 폭이 화면 폭과 같게: 여기서 도입부의 서울 지도가 이어받는다
const SEOUL = [127.0148, 37.5764];
const KEYS = [                                    // t, 중심 경도, 중심 위도, 반지름 R(px)
  [0.0, 96, 30, 34], [1.2, 104, 32, 38], [3.0, 127.5, 36.2, 150], [5.4, 127.6, 36.0, 2600], [7.2, SEOUL[0], SEOUL[1], 77800],
];
const END = 7.2, HOLD = 2;                        // 2틱(1/30초)마다 다시 그림
const sm = (/** @type {number} */ x) => x * x * (3 - 2 * x);
/** @param {number} t */
function camAt(t) {
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], u = sm(Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))));
  const R = Math.exp(Math.log(a[3]) + (Math.log(b[3]) - Math.log(a[3])) * u);
  // 확대가 클수록 중심이 늦게 맞으면 화면이 휘청이므로, 중심은 로그 반지름 진행에 맞춰 옮긴다
  const v = (Math.log(R) - Math.log(a[3])) / ((Math.log(b[3]) - Math.log(a[3])) || 1);
  const w = b[3] === a[3] ? u : v;
  return { lon: a[1] + (b[1] - a[1]) * w, lat: a[2] + (b[2] - a[2]) * w, R };
}
/** 고도(km): 화면 높이에 보이는 지구 폭으로 어림 */
const altOf = (/** @type {number} */ R) => 6371 * (H / 2 / R) * 1.4;

// ---------- 별 (하늘, 고정) ----------
/** @param {number} n */
const hash = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };

// ---------- 구 다시 그리기 ----------
/** @type {any} */ let globe = null;
const RAD = Math.PI / 180;
/** 한 화면 px → (육지?, 불빛 0..1, 바다 쪽 대륙붕?, 격자 칸 번호, 칸 크기 px) */
function sample(/** @type {number} */ lon, /** @type {number} */ lat, /** @type {number} */ degPx) {
  // 화면 1px 안에 격자 한 칸 이상 들어가는 가장 거친 층 (점이 깜빡이지 않게), 없으면 이곳을 덮는 가장 고운 층
  let best = 0;
  for (let k = 0; k < LV.length; k++) {
    const l = LV[k];
    if (lon < l.lon[0] || lon >= l.lon[1] || lat <= l.lat[0] || lat > l.lat[1]) continue;
    best = k;
    if (l.d <= degPx) break;
  }
  return read(LV[best], lon, lat, degPx, best);
}
const OUT = { land: 0, lite: 0, shelf: 0, cell: 0, cellPx: 0, lev: 0 };
function read(/** @type {any} */ l, /** @type {number} */ lon, /** @type {number} */ lat, /** @type {number} */ degPx, /** @type {number} */ k) {
  if (lon < l.lon[0] || lon >= l.lon[1] || lat <= l.lat[0] || lat > l.lat[1]) l = LV[0], k = 0;
  const x = Math.min(l.w - 1, Math.max(0, Math.floor((lon - l.lon[0]) / l.d))), y = Math.min(l.h - 1, Math.max(0, Math.floor((l.lat[1] - lat) / l.d)));
  const i = y * l.w + x;
  OUT.land = l.land[i] > 127 ? 1 : 0;
  OUT.lite = l.lite[i] / 255;
  // 대륙붕: 바다 칸 둘레 2칸 안에 육지가 있으면 한 단계 밝게
  OUT.shelf = 0;
  if (!OUT.land) {
    const r = Math.max(1, Math.round(0.12 / l.d));
    for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < l.w && yy < l.h && l.land[yy * l.w + xx] > 127) { OUT.shelf = 1; break; }
    }
  }
  OUT.cell = i * 4 + k; OUT.cellPx = l.d / degPx; OUT.lev = k;
  return OUT;
}

/** @param {{lon:number, lat:number, R:number}} cam */
function paintGlobe(cam) {
  const { albedo, aux } = globe;
  const cx = W / 2, cy = H / 2, R = cam.R, l0 = cam.lon * RAD, p0 = cam.lat * RAD, sp = Math.sin(p0), cp = Math.cos(p0);
  const degPx = 57.2958 / R, zb = Math.round(Z.SURFACE * 255);
  albedo.fill(0); aux.fill(0);
  for (let sy = 0; sy < H; sy++) for (let sx = 0; sx < W; sx++) {
    const x = (sx + 0.5 - cx) / R, y = -(sy + 0.5 - cy) / R, r2 = x * x + y * y, o = (sy * W + sx) * 4;
    if (r2 > 1) {
      // 대기층: 가장자리 바깥 2px
      const dpx = (Math.sqrt(r2) - 1) * R;
      if (dpx < 2.2 && R < 1000) {
        const c = dpx < 1.1 ? AIR[3] : AIR[2];
        albedo[o] = c >> 16; albedo[o + 1] = (c >> 8) & 255; albedo[o + 2] = c & 255; albedo[o + 3] = 0;
        const n = Math.sqrt(r2); aux[o] = zb; aux[o + 1] = 0; aux[o + 2] = 128 + Math.round((x / n) * 127); aux[o + 3] = 128 + Math.round((-y / n) * 127);
      }
      continue;
    }
    const z = Math.sqrt(1 - r2);
    const lat = Math.asin(z * sp + y * cp) / RAD;
    let lon = (l0 + Math.atan2(x, z * cp - y * sp)) / RAD;
    if (lon > 180) lon -= 360; if (lon < -180) lon += 360;
    const s = sample(lon, lat, degPx);
    let col, emis = 0;
    if (s.land) {
      const ice = lat > 66 || lat < -60;
      // 점 격자: 지구에 고정된 칸(경위도), 칸 하나가 화면 3px 이상인 가장 큰 칸. 칸 안 70%만 칠해 도트 사이 틈을 둔다
      // (서울 지도 그림과 같은 도트). 너무 멀어 칸이 3px도 안 되면 px마다 밀도로.
      let gi = -1;
      for (let k = 0; k < GRAIN.length; k++) if (GRAIN[k] / degPx >= 3) gi = k;
      const v = s.lite;
      if (gi >= 0) {
        const g = GRAIN[gi], fx = lon / g, fy = lat / g, ix = Math.floor(fx), iy = Math.floor(fy);
        const id = (ix * 73856093) ^ (iy * 19349663) ^ (gi * 83492791), h1 = hash(id), h2 = hash(id + 1);
        const inDot = fx - ix < 0.7 && fy - iy < 0.7;
        const p = v > 0.04 ? 0.035 + 0.29 * v * v : 0;   // 서울 한가운데도 세 칸 중 한 칸쯤만 켜짐 (서울 지도 그림과 같은 밀도)
        if (inDot && h1 < p) { const k = Math.min(7, 1 + Math.floor(h2 * 4 + v * 2.5)); col = CITY[k]; emis = Math.round(15 + 58 * h2 * (0.5 + v)); }
        else col = ice ? C.ice : C.land[h2 < 0.7 ? 0 : 1];   // 꺼진 땅은 틈 없이 두 톤만 (바둑판처럼 보이지 않게)
      } else {
        const h2 = hash((Math.floor(lon * 12) * 7919) ^ (Math.floor(lat * 12) * 104729));
        col = ice ? C.ice : C.land[h2 < 0.5 ? 0 : 1];
        if (v > 0.22) { const k = Math.min(7, 2 + Math.floor(v * 5)); col = CITY[k]; emis = Math.round(18 + 60 * v); }
      }
    } else col = s.shelf ? C.shelf : C.ocean;
    albedo[o] = col >> 16; albedo[o + 1] = (col >> 8) & 255; albedo[o + 2] = col & 255; albedo[o + 3] = 0;
    aux[o] = zb; aux[o + 1] = emis;
    // 구의 법선 (화면 x 오른쪽, y 아래): 반지름이 화면보다 아주 크면 거의 정면
    aux[o + 2] = 128 + Math.round(x * 127); aux[o + 3] = 128 + Math.round(-y * 127);
  }
}

// ---------- 장면 ----------
const KEY = keyLight({ azimuth: 180, elevation: 4, color: hexToLinear(0xfff0d8), intensity: 1.3 });
const ENV = {
  palette: 'earth',
  sky: { top: [0.0, 0.0, 0.002], bottom: [0.001, 0.0015, 0.004] },
  ambient: { near: [0.07, 0.085, 0.13], far: [0.07, 0.085, 0.13] },
  ...KEY,
  bloom: { halo: 0, strength: 0.28, threshold: 0.72 },
  lights: { dither: 0.02 },
};

/** @param {any} app */
const scene = (app) => {
  let tick = 0, drawn = -1, done = false;
  /** @type {number|null} */ let wall = null;
  const post = (/** @type {any} */ m) => { if (EMBED && parent !== window) parent.postMessage(m, '*'); };
  const step = () => {
    const t = Math.min(END, tick * STEP), held = Math.floor(tick / HOLD);
    if (held !== drawn) {
      drawn = held;
      const cam = camAt(Math.min(END, held * HOLD * STEP));
      paintGlobe(cam);
      app.renderer.updateLayerRect('globe', 0, 0, W, H);
      post({ type: 'px-alt', km: altOf(cam.R), t });
    }
    if (t >= END && !done) { done = true; post({ type: 'px-done' }); }
  };
  return {
    camera: { x: 0, y: 0 },
    enter() {
      const baked = bakeScene({ seed: 22, view: [W, H], size: [W, H],
        layers: [{ name: 'sky', z: 1, parallax: 0 }, { name: 'globe', z: Z.SURFACE, parallax: 1 }],
        stages: [
          { name: 'stars', paint(ctx) {
            const P = ctx.layers.sky;
            P.brush({ z: 1, occ: 0 }).rect(0, 0, W, H, SPACE[1]);
            for (let i = 0; i < 380; i++) {
              const x = Math.floor(ctx.rng() * W), y = Math.floor(ctx.rng() * H), b = ctx.rng();
              P.rect(x, y, 1, 1, b > 0.85 ? STAR[2] : b > 0.5 ? STAR[1] : STAR[0]);
            }
          } },
          { name: 'globe', paint(ctx) { ctx.layers.globe.brush({ z: Z.SURFACE, occ: 0 }).rect(0, 0, 1, 1, OCEAN[5]); } },
        ] });
      globe = baked.layers.find((l) => l.name === 'globe');
      app.renderer.setEnvironment(ENV);
      app.renderer.preloadPalette('earth');
      app.setLayers(baked.layers);
      tick = 0; drawn = -1; done = false; step();
    },
    // 도입부에 끼워 쓸 때는 벽시계를 따른다: 화면이 느려도 7.2초에 끝나 서울 지도로 넘어간다 (틱은 건너뛰어도 한 칸씩 그림)
    update() {
      if (EMBED) { if (wall == null) wall = performance.now(); tick = Math.max(tick, Math.round((performance.now() - wall) / 1000 / STEP)); if (tick * STEP > END) tick = Math.round(END / STEP); }
      else if (tick * STEP < END + 1.5) tick++; else { tick = 0; done = false; }
      step();
    },
    /** @param {number} t */
    time(t) { tick = Math.round(t / STEP); drawn = -1; step(); },
    render() {},
    inspect: () => ({ loop: END, film: true, beats: KEYS.map((k) => k[0]) }),
    boxes: () => [],
  };
};

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), width: W, height: H,
  seed: 22, scenes: { main: scene }, initial: 'main' });
app.start();
