// @ts-check
// 막차 대합실 · '첫차 기다리기' 띠: 눈 오는 새벽 1시, 셔터 내린 낙성대역 출구 (Pixelcore loop, DECISIONS.md)
// 옆에서 본 거리: 먼 건물 → 역 출구(셔터 내림)·가로등·24시 가게 → 인도. 눈은 매 프레임 정수 px 로 떨어지고 8초에 딱 맞게 돈다.
import { createApp, setFrame, bakeScene, rampFrom, buildPalette, registerPalette, hexToLinear, materialId, STEP, mixRamps } from './engine/pixelcore.js';

const W = 166, H = 60, T = 8;
setFrame(W, H);

const SKY = rampFrom([0x04060e, 0x101a34, 0x24345a], 4);
const BLD = rampFrom([0x080a12, 0x283048, 0x4a5678], 5);
const CONC = rampFrom([0x0c0d10, 0x5c5e66, 0xc4c6cc], 8);
const STEEL = rampFrom([0x08090c, 0x5a626c, 0xc8d0d8], 8);
const PAVE = rampFrom([0x0a0a0c, 0x4a4844, 0xb0aaa0], 8);
const SNOW = rampFrom([0x6a7486, 0xc8d2e2, 0xffffff], 4);
const WARM = rampFrom([0x4a3010, 0xffc870, 0xfff4d8], 4);
const BLUE = rampFrom([0x081c40, 0x2a6ad0, 0xb8d4ff], 3);
const AMB = [0.07, 0.085, 0.13], LAMP_C = hexToLinear(0xffcf90);
const lx = (/** @type {number} */ m) => Array.from(LAMP_C, (c) => c * 0.5 * m);
registerPalette('dawn', buildPalette({ ramps: [SKY, BLD, CONC, STEEL, PAVE, SNOW, WARM, BLUE,
  ...mixRamps([CONC.slice(2, 7), STEEL.slice(2, 7), PAVE.slice(2, 7), SNOW], [0.5, 1, 1.8, 2.6].map(lx), { steps: 7, from: 0, to: 1, litClamp: 0.85, fill: AMB }),
] }));

const M = { steel: materialId({ gloss: 0.4 }), wet: materialId({ gloss: 0.5, reflect: 0.2 }), matte: 0 };
const GROUND = 50;
const hash = (/** @type {number} */ a, /** @type {number} */ b) => { let n = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663); n = Math.imul(n ^ (n >>> 13), 0x5bd1e995); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };

function paintSky(/** @type {any} */ ctx) {
  const L = ctx.layers.sky;
  L.brush({ z: 0.99, occ: 0 });
  for (let y = 0; y < H; y++) L.rect(0, y, W, 1, SKY[y < 14 ? 0 : y < 30 ? 1 : 2]);
}
function paintFar(/** @type {any} */ ctx) {
  const L = ctx.layers.far;
  // 먼 건물: 높이가 다른 덩어리, 불 켜진 창 몇 개
  let x = 0, i = 0;
  while (x < W) {
    const w = 14 + Math.floor(hash(i, 3) * 20), h = 18 + Math.floor(hash(i, 5) * 22);
    L.brush({ z: 0.8, occ: 0, nx: 128, ny: 128, emis: 0 });
    L.rect(x, GROUND - h, w, h, BLD[1 + (i % 2)]);
    for (let wy = GROUND - h + 3; wy < GROUND - 6; wy += 4) for (let wx = x + 2; wx < x + w - 3; wx += 4) {
      if (hash(wx, wy) < 0.14) { L.brush({ emis: 60 }); L.rect(wx, wy, 2, 2, WARM[1]); L.brush({ emis: 0 }); }
    }
    x += w + 1; i++;
  }
}
function paintPlay(/** @type {any} */ ctx) {
  const L = ctx.layers.play;
  // 인도: 보도블록 + 연석, 눈 쌓인 연석
  L.brush({ z: 0.36, occ: 0, nx: 128, ny: 40, mat: M.wet, emis: 0 });
  for (let y = GROUND; y < H; y++) for (let x = 0; x < W; x++) {
    const j = (y - GROUND) % 4 === 3 || (x + ((y - GROUND) >> 2) * 4) % 9 === 8;
    L.put(x, y, j ? PAVE[2] : PAVE[hash((x + ((y - GROUND) >> 2) * 4) / 9 | 0, (y - GROUND) >> 2) < 0.3 ? 3 : 4]);
  }
  L.brush({ mat: M.matte, ny: 30 }); L.rect(0, H - 2, W, 2, SNOW[1]);
  // 역 출구: 지붕 판, 기둥 둘, 내린 셔터 (가로 살)
  L.brush({ z: 0.42, occ: 0, nx: 128, ny: 128, mat: M.matte });
  L.rect(18, 16, 64, 4, CONC[4]); L.brush({ ny: 200 }); L.rect(18, 20, 64, 1, CONC[2]);
  L.brush({ ny: 30 }); L.rect(18, 15, 64, 1, SNOW[2]); L.rect(20, 14, 58, 1, SNOW[1]);       // 지붕 위 눈
  L.brush({ ny: 128, nx: 90 }); L.rect(20, 21, 3, GROUND - 21, CONC[4]); L.brush({ nx: 166 }); L.rect(77, 21, 3, GROUND - 21, CONC[4]);
  L.brush({ z: 0.44, nx: 128, mat: M.steel });
  for (let y = 21; y < GROUND; y++) { L.brush({ ny: (y - 21) % 3 === 0 ? 70 : (y - 21) % 3 === 2 ? 186 : 128 }); L.rect(23, y, 54, 1, (y - 21) % 3 === 0 ? STEEL[5] : (y - 21) % 3 === 2 ? STEEL[2] : STEEL[4]); }
  L.brush({ ny: 128 }); L.rect(23, GROUND - 2, 54, 2, STEEL[1]);
  // 지하철 표지판 (파란 판, 글자 없음)
  L.brush({ z: 0.42, nx: 128, ny: 128, emis: 45 }); L.rect(40, 7, 20, 7, BLUE[1]); L.brush({ emis: 55 }); L.rect(46, 9, 8, 3, BLUE[2]); L.brush({ emis: 0 });
  L.rect(49, 14, 2, 2, STEEL[3]);
  // 가로등: 기둥(둥근 면) + 등
  for (let y = 9; y < GROUND; y++) { L.brush({ z: 0.4, nx: 80 }); L.put(99, y, STEEL[3]); L.brush({ nx: 128 }); L.put(100, y, STEEL[4]); L.brush({ nx: 176 }); L.put(101, y, STEEL[2]); }
  L.brush({ nx: 128, ny: 128 }); L.rect(94, 7, 12, 2, STEEL[3]);
  L.brush({ emis: 95 }); L.rect(95, 9, 10, 1, WARM[3]); L.brush({ emis: 0 });
  // 24시 가게: 벽, 간판 띠(render 에서 깜빡임), 불 켜진 창
  L.brush({ z: 0.43, nx: 128, ny: 128, mat: M.matte });
  L.rect(116, 14, 50, GROUND - 14, CONC[3]);
  L.brush({ ny: 30 }); L.rect(116, 13, 50, 1, SNOW[2]);
  L.brush({ ny: 128, emis: 95 });
  for (let y = 26; y < GROUND - 2; y++) for (let x = 120; x < 164; x++) {
    if (x === 141 || x === 142) { L.brush({ emis: 0 }); L.put(x, y, STEEL[2]); L.brush({ emis: 95 }); continue; }
    L.put(x, y, (y - 26) % 7 === 6 ? WARM[0] : hash(x >> 1, y >> 1) < 0.3 ? WARM[2] : WARM[1]);
  }
  L.brush({ emis: 0 }); L.rect(118, GROUND - 2, 48, 2, CONC[2]);
}

// 눈: 깊이 세 줄. 줄마다 8초에 1·2·3번 화면을 지나서 고리가 정확히 닫힌다
const FLAKES = [];
for (let b = 0; b < 3; b++) for (let i = 0; i < [26, 16, 9][b]; i++) FLAKES.push({ b, x: Math.floor(hash(i, 40 + b) * W), y: Math.floor(hash(i, 80 + b) * 72), ph: hash(i, 120 + b) * 6.283 });

const scene = (/** @type {any} */ app) => {
  let tick = 0;
  return {
    camera: { x: 0, y: 0 },
    enter() {
      const baked = bakeScene({ seed: 33, view: [W, H], size: [W, H], layers: [
        { name: 'sky', z: 0.99, parallax: 1, finish: false }, { name: 'far', z: 0.8, parallax: 1, finish: false }, { name: 'play', z: 0.42, parallax: 1, finish: false },
      ], stages: [{ name: 's', paint: paintSky }, { name: 'f', paint: paintFar }, { name: 'p', paint: paintPlay }] });
      app.renderer.setEnvironment({
        palette: 'dawn', sky: { top: [0.01, 0.015, 0.04], bottom: [0.03, 0.05, 0.1] }, ambient: { near: AMB, far: [0.05, 0.06, 0.1] }, litClamp: 0.85,
        sun: { enabled: false, intensity: 0 }, bloom: { halo: 0, strength: 0.12, threshold: 0.85 },
        lights: { dither: 0.01, wobble: 0.08 }, grade: { dither: 0.02 }, loop: T,
      });
      app.renderer.preloadPalette('dawn');
      app.setLayers(baked.layers);
    },
    update() { tick = (tick + 1) % (T * 60); },
    /** @param {number} t */
    time(t) { tick = Math.round(t / STEP) % (T * 60); },
    render(/** @type {any} */ r) {
      const t = tick * STEP, u = t / T;
      r.addLight({ x: 100, y: 12, color: LAMP_C, intensity: 0.5, radius: 150, kind: 'point', soft: true, gi: 0 });
      r.addLight({ x: 142, y: GROUND + 3, color: hexToLinear(0xffc070), intensity: 0.3, radius: 60, kind: 'point', soft: true, aspect: 0.4, gi: 0 });
      // 가게 간판 띠: 8초에 한 번 잠깐 꺼짐
      const f = tick % (T * 60), signOn = !(f >= 300 && f < 318);
      r.batch.style({ z: 0.425, occ: 0, emis: signOn ? 100 : 0, emisGI: 0 }).rect(118, 17, 46, 5, signOn ? WARM[2] : CONC[2]);
      // 눈송이
      for (const s of FLAKES) {
        const sp = s.b + 1;
        const y = Math.floor((s.y + 72 * sp * u) % 72) - 6;
        const x = Math.floor(s.x + Math.sin(6.283 * u * (s.b + 1) + s.ph) * (1 + s.b)) % W;
        if (y < 0 || y >= H) continue;
        const sz = s.b === 2 ? 2 : 1;
        r.batch.style({ z: [0.7, 0.5, 0.3][s.b], occ: 0, emis: 45, emisGI: 0 }).rect(x < 0 ? x + W : x, y, sz, sz, SNOW[s.b === 0 ? 1 : 2]);
      }
    },
    inspect: () => ({ loop: T }),
    boxes: () => [],
  };
};

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), width: W, height: H, seed: 33, scenes: { main: scene }, initial: 'main' });
app.start();
