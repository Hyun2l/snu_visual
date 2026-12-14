// @ts-check
// 막차 대합실 · '내 막차' 띠: 낙성대 2호선 막차가 떠나는 승강장 (Pixelcore loop, DECISIONS.md)
// 옆에서 본 승강장: 맞은편 벽 → 선로 → 이쪽 승강장 끝. 열차는 매 프레임 그리고, 창문 빛이 열차와 함께 움직인다.
import { createApp, setFrame, bakeScene, rampFrom, buildPalette, registerPalette, hexToLinear, materialId, STEP, mixRamps } from './engine/pixelcore.js';

const W = 166, H = 60, T = 8;
setFrame(W, H);

const TILE = rampFrom([0x0c1210, 0x5c7068, 0xc8d4cc], 8);
const STONE = rampFrom([0x0a0a0c, 0x4e4a46, 0xb8b0a4], 8);
const STEEL = rampFrom([0x08090c, 0x6a7078, 0xe4e8ee], 9);
const GREEN = rampFrom([0x062010, 0x2ea040, 0xa0f0b0], 4);
const YEL = rampFrom([0x302008, 0xd8a820, 0xffe890], 3);
const WIN = rampFrom([0x4a3010, 0xffd890, 0xfff8e8], 4);
const AMB = [0.09, 0.095, 0.115], LAMP_C = hexToLinear(0xffd8a4);
const lx = (/** @type {number} */ m) => Array.from(LAMP_C, (c) => c * 0.35 * m);
registerPalette('strip', buildPalette({ ramps: [TILE, STONE, STEEL, GREEN, YEL, WIN,
  ...mixRamps([TILE.slice(2, 7), STONE.slice(2, 7), STEEL.slice(2, 8)], [0.5, 1, 1.6].map(lx), { steps: 7, from: 0, to: 1, litClamp: 0.8, fill: AMB }),
] }));

const M = { floor: materialId({ gloss: 0.4, reflect: 0.15 }), steel: materialId({ gloss: 0.6 }), matte: 0 };
const WALL_Y1 = 34, PIT_Y1 = 46;
const hash = (/** @type {number} */ a, /** @type {number} */ b) => { let n = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663); n = Math.imul(n ^ (n >>> 13), 0x5bd1e995); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };

function paintStage(/** @type {any} */ ctx) {
  const L = ctx.layers.play;
  // 맞은편 벽: 타일, 초록 띠, 빈 역 이름판
  L.brush({ z: 0.56, occ: 0, nx: 128, ny: 128, mat: M.matte, emis: 0 });
  for (let y = 0; y < WALL_Y1; y++) for (let x = 0; x < W; x++) {
    const joint = y % 5 === 4 || (x + (Math.floor(y / 5) % 2) * 3) % 7 === 6;
    L.put(x, y, joint ? TILE[2] : TILE[hash(Math.floor((x + (Math.floor(y / 5) % 2) * 3) / 7), Math.floor(y / 5)) < 0.2 ? 3 : 4]);
  }
  L.rect(0, 22, W, 3, GREEN[1]); L.rect(0, 25, W, 1, GREEN[0]);
  L.rect(58, 7, 50, 10, STEEL[6]); L.rect(59, 8, 48, 8, STEEL[1]);
  L.rect(0, WALL_Y1 - 2, W, 2, STEEL[2]);
  // 선로 구덩이: 자갈, 침목, 레일 두 줄
  L.brush({ z: 0.5, nx: 128, ny: 60 });
  for (let y = WALL_Y1; y < PIT_Y1; y++) for (let x = 0; x < W; x++) L.put(x, y, (x % 6 < 2 && y > 38) ? STONE[2] : STONE[hash(x >> 1, y >> 1) < 0.3 ? 0 : 1]);
  L.brush({ z: 0.48, mat: M.steel, nx: 128, ny: 40 });
  L.rect(0, 39, W, 1, STEEL[6]); L.rect(0, 43, W, 1, STEEL[6]);
  L.brush({ nx: 128, ny: 128 }); L.rect(0, 40, W, 1, STEEL[2]); L.rect(0, 44, W, 1, STEEL[2]);
  // 이쪽 승강장 끝: 노란 선, 돌 바닥 (위를 보는 면)
  L.brush({ z: 0.33, mat: M.floor, nx: 128, ny: 30 });
  L.rect(0, PIT_Y1, W, 1, STONE[6]);
  for (let y = PIT_Y1 + 1; y < H; y++) for (let x = 0; x < W; x++) {
    if (y >= 48 && y < 51) { L.put(x, y, (x + y) % 3 === 0 ? YEL[0] : YEL[1]); continue; }
    L.put(x, y, (x % 22 === 0) ? STONE[3] : STONE[hash(Math.floor(x / 22), 0) < 0.5 ? 4 : 5]);
  }
}

// 열차 위치: 0–1.5초 정차, 1.5–4.5초 오른쪽으로 떠남, 4.5–6초 빈 선로, 6–8초 다음 열차가 왼쪽에서 들어와 멈춤
const TRAIN_LEN = 300, REST_X = 150 - TRAIN_LEN, AWAY = W + 4 - REST_X;
function trainX(/** @type {number} */ t) {
  t = ((t % T) + T) % T;
  if (t < 1.5) return REST_X;
  if (t < 4.5) { const u = (t - 1.5) / 3; return REST_X + Math.round(AWAY * u * u); }
  if (t < 6) return null;
  const u = (t - 6) / 2; return REST_X - Math.round(AWAY * (1 - u) * (1 - u));
}

const scene = (/** @type {any} */ app) => {
  let tick = 0;
  return {
    camera: { x: 0, y: 0 },
    enter() {
      const baked = bakeScene({ seed: 32, view: [W, H], size: [W, H], layers: [{ name: 'play', z: 0.42, parallax: 1, finish: false }], stages: [{ name: 'stage', paint: paintStage }] });
      app.renderer.setEnvironment({
        palette: 'strip', sky: { top: [0, 0, 0], bottom: [0, 0, 0] }, ambient: { near: AMB, far: AMB }, litClamp: 0.8,
        sun: { enabled: false, intensity: 0 }, bloom: { halo: 0, strength: 0.18, threshold: 0.8 },
        lights: { dither: 0.01, wobble: 0.08 }, grade: { dither: 0.02 }, loop: T,
      });
      app.renderer.preloadPalette('strip');
      app.setLayers(baked.layers);
    },
    update() { tick = (tick + 1) % (T * 60); },
    /** @param {number} t */
    time(t) { tick = Math.round(t / STEP) % (T * 60); },
    render(/** @type {any} */ r) {
      // 천장 등 두 개 (화면 위 밖)
      for (const x of [40, 126]) r.addLight({ x, y: -6, color: LAMP_C, intensity: 0.35, radius: 110, kind: 'point', soft: true, gi: 0 });
      const X = trainX(tick * STEP);
      if (X === null) return;
      const b = r.batch;
      const top = 11, bot = 43;
      // 몸체: 위는 위를 보는 둥근 면, 가운데는 정면, 아래는 그늘면
      b.style({ z: 0.4, occ: 0, emis: 0, emisGI: 0, shade: 'flat' });
      b.rect(X, top, TRAIN_LEN, 3, STEEL[7]);
      b.rect(X, top + 3, TRAIN_LEN, bot - top - 6, STEEL[5]);
      b.rect(X, bot - 3, TRAIN_LEN, 3, STEEL[2]);
      b.rect(X, 33, TRAIN_LEN, 3, GREEN[2]);                       // 2호선 초록 띠
      // 앞머리(오른쪽 끝): 둥근 운전실
      b.style({ shade: 'round' }); b.circle(X + TRAIN_LEN, 27, 15, STEEL[5]);
      b.style({ shade: 'flat', emis: 120 }); b.rect(X + TRAIN_LEN + 4, 18, 6, 7, WIN[2]);
      b.style({ emis: 140 }); b.rect(X + TRAIN_LEN + 8, 37, 3, 2, WIN[3]);       // 앞 등
      // 칸마다 문 4개, 문 사이 창문 (불 켜짐)
      for (let c = 0; c < 3; c++) {
        const c0 = X + c * 100;
        b.style({ emis: 0 }); b.rect(c0 + 99, top, 1, bot - top, STEEL[1]);      // 칸 사이
        for (let d = 0; d < 4; d++) {
          const dx = c0 + 8 + d * 24;
          b.style({ emis: 0 }); b.rect(dx, 15, 9, bot - 18, STEEL[3]); b.rect(dx + 4, 15, 1, bot - 18, STEEL[1]);
          b.style({ emis: 70 }); b.rect(dx + 1, 17, 3, 8, WIN[1]); b.rect(dx + 5, 17, 3, 8, WIN[1]);
          if (d < 3) { b.style({ emis: 80 }); b.rect(dx + 12, 17, 9, 9, WIN[2]); b.style({ emis: 0 }); b.rect(dx + 16, 17, 1, 9, STEEL[4]); }
        }
        const mid = c0 + 50;
        if (mid > -20 && mid < W + 20) r.addLight({ x: mid, y: 49, color: hexToLinear(0xffe0a8), intensity: 0.28, radius: 70, kind: 'point', soft: true, aspect: 0.4, gi: 0 });
      }
    },
    inspect: () => ({ loop: T }),
    boxes: () => [],
  };
};

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), width: W, height: H, seed: 32, scenes: { main: scene }, initial: 'main' });
app.start();
