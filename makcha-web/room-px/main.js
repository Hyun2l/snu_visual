// @ts-check
// 막차 대합실 · 낙성대 2호선 승강장, 00:30 (Pixelcore loop, DECISIONS.md)
// 한 점 투시 공간(createRoom): 승강장을 길게 내려다본다. 왼쪽 스크린도어, 오른쪽 타일 벽, 천장 형광등 두 줄.
// 사람과 글자는 그리지 않는다: 앱(app.html)이 캐릭터와 전광판 글자를 위에 얹는다.
// 빛은 칠하지 않는다: 형광등마다 실제 광원이고, 바닥 웅덩이·벽의 밝기는 엔진이 계산한다.
import { createApp, setFrame, bakeScene, rampFrom, buildPalette, registerPalette, hexToLinear, materialId, STEP, litRamp, mixRamps, paletteBudget } from './engine/pixelcore.js';
import { createRoom, paintRoom, SURF } from './engine/paint/room.js';

const W = 448, H = 250, T = 8;
setFrame(W, H);

// ---------- 팔레트 ----------
const STONE = rampFrom([0x0b0c10, 0x5a5650, 0xc8c0b0], 10);   // 바닥 화강석
const GLASS = rampFrom([0x03080a, 0x1c3a40, 0x6a9aa0], 8);    // 스크린도어 유리
const TILE = rampFrom([0x0c1210, 0x6c8478, 0xd0dcd0], 10);    // 벽 타일 (연한 초록 회색)
const STEEL = rampFrom([0x0a0b0e, 0x50565e, 0xb8c0c8], 8);
const LAMP = rampFrom([0x6a4a20, 0xffe0a8, 0xfffaf0], 6);
const GREEN = rampFrom([0x0a2a10, 0x33a23d, 0x9ae6a0], 4);    // 2호선
const RED = rampFrom([0x300808, 0xe03028, 0xffb0a0], 3);
const VEND = rampFrom([0x101828, 0x4a8ac8, 0xe0f0ff], 6);
const YEL = rampFrom([0x302008, 0xd8a820, 0xffe890], 4);
const WOOD = rampFrom([0x1a0e06, 0x8a5a30, 0xe0b080], 6);
// 빛이 만드는 색도 팔레트에 (light.md §14): 형광등 웅덩이의 한가운데 세기까지, 재료마다 몸 톤 ± 2
const AMB = [0.11, 0.115, 0.13], LAMP_I = 0.13, LAMP_C = hexToLinear(0xffdcaa);
const lampCore = Array.from(LAMP_C, (c) => c * LAMP_I * 3), lampMid = lampCore.map((c) => c * 0.5);
const slice = (/** @type {number[]} */ r, /** @type {number} */ b, n = 2) => r.slice(Math.max(0, b - n), b + n + 1);
const LO = { steps: 7, from: 0, to: 1, litClamp: 0.75, fill: AMB };
const lampX = (/** @type {number} */ m) => lampCore.map((c) => c * m);
const LIT = [
  ...mixRamps([slice(STONE, 5), slice(TILE, 5)], [lampX(1), lampX(1.8), lampX(2.6)], { ...LO, steps: 8 }),
  ...mixRamps([slice(STONE, 5), slice(TILE, 5), slice(GLASS, 3), slice(STEEL, 2), slice(WOOD, 4)], [lampMid], LO),
  litRamp(slice(STONE, 5, 1), lampCore, { ...LO, steps: 9 }), litRamp(slice(TILE, 5, 1), lampCore, { ...LO, steps: 9 }), litRamp(slice(GLASS, 3, 1), lampCore, { ...LO, steps: 7 }), litRamp(slice(STEEL, 2, 1), lampCore, { ...LO, steps: 7 }),
];
const SPEC = { ramps: [STONE, GLASS, TILE, STEEL, LAMP, GREEN, RED, VEND, YEL, WOOD, ...LIT] };
console.log('palette', paletteBudget(SPEC).count);
registerPalette('platform', buildPalette(SPEC));

// ---------- 공간 ----------
const VX = 150, VY = 108;
const room = createRoom({ view: [W, H], back: [128, 92, 176, 124], vp: [VX, VY], focal: 0.62 * W, slant: 0.75 });
const P = { x: 0, y: 0, k: 1, z: 0 };
const proj = (/** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ b) => ({ ...room.project(X, Y, b, P) });
const M = {
  floor: materialId({ gloss: 0.5, reflect: 0.25, receive: 1 }),
  glass: materialId({ gloss: 0.8, reflect: 0.5, receive: 0.55 }),
  tile: materialId({ gloss: 0.35, receive: 1 }),
  matte: 0,
};
/** 고정 해시 (칸마다 같은 값) */
const hash = (/** @type {number} */ a, /** @type {number} */ b) => { let n = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663); n = Math.imul(n ^ (n >>> 13), 0x5bd1e995); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
/** 원근 속 1px 이음매: 칸 크기 L(공간 단위), 한 화면 px 이 d 단위 */
const seam = (/** @type {number} */ v, /** @type {number} */ L, /** @type {number} */ d) => { const f = ((v % L) + L) % L; return f < Math.max(0.6, d); };

// 등: 천장 두 줄, b(앞으로 나온 거리) 마다 하나. 화면 밖으로 나가는 것 빼고
/** @type {any[]} */ const LAMPS = [];
for (const X of [139, 165]) for (let b = 18; b < 260; b += 34) {
  const a = proj(X, 92, b), c = proj(X, 92, b + 16);
  if (a.y < -4) continue;
  LAMPS.push({ X, b, x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 + 3, k: a.k });
}
const FLICK = LAMPS.findIndex((l) => l.X === 165 && l.b === 120);   // 이 등은 가끔 깜빡인다

// 전광판: 오른쪽 위에 매달림 (앱이 이 자리에 글자를 얹는다: BOARD 를 앱이 쓴다)
const BOARD = (() => { const a = proj(143, 94, 150), c = proj(173, 102, 150); return { x0: Math.round(a.x), y0: Math.round(a.y), x1: Math.round(c.x), y1: Math.round(c.y) }; })();
// 자판기
const VM = (() => { const a = proj(176, 104, 100), c = proj(176, 124, 112); return a; })();

function paintStage(/** @type {any} */ ctx) {
  const L = ctx.layers.play;
  // 천장·벽·바닥: 면마다 다른 재료
  L.brush({ mat: M.matte });
  paintRoom(L, room, (q) => {
    if (q.surf === SURF.CEIL) {
      const panel = seam(q.b, 34, q.pb) || seam(q.X, 13, q.px);
      return panel ? STEEL[1] : STEEL[2];
    }
    if (q.surf === SURF.BACK) {   // 터널 입구: 아주 어두운 구멍
      return q.Y > 112 ? STONE[1] : STONE[0];
    }
    return undefined;
  }, { occ: 0 });
  L.brush({ mat: M.tile });
  paintRoom(L, room, (q) => {
    if (q.surf !== SURF.RIGHT) return undefined;
    if (q.Y >= 108 && q.Y < 111) return GREEN[1];                 // 2호선 초록 띠
    if (q.Y >= 111 && q.Y < 112) return GREEN[0];
    if (q.Y < 95) return STEEL[2];                                 // 천장 아래 띠
    const j = seam(q.b, 8, q.pb) || seam(q.Y, 4, q.px);
    const v = hash(Math.floor(q.b / 8), Math.floor(q.Y / 4));
    return j ? TILE[3] : TILE[v < 0.15 ? 4 : v > 0.9 ? 6 : 5];
  }, { occ: 0, dz: (q) => (seam(q.b, 8, q.pb) || seam(q.Y, 4, q.px) ? 1 : 0) });
  L.brush({ mat: M.glass });
  paintRoom(L, room, (q) => {
    if (q.surf !== SURF.LEFT) return undefined;
    if (q.Y < 99) return q.Y > 97.6 ? GREEN[1] : STEEL[2];          // 문 위 머리판 (초록 줄)
    const f = ((q.b % 46) + 46) % 46;
    if (f < Math.max(2.2, q.pb * 1.2) || q.Y > 122.4) return STEEL[3];   // 문틀
    if (Math.abs(f - 23) < Math.max(0.6, q.pb * 0.6)) return STEEL[1];    // 두 문짝 사이
    // 유리: 아래로 갈수록 터널 쪽이 비쳐 어둡게
    return q.Y > 116 ? GLASS[2] : GLASS[3];
  }, { occ: 0 });
  L.brush({ mat: M.floor });
  paintRoom(L, room, (q) => {
    if (q.surf !== SURF.FLOOR) return undefined;
    if (q.X < 130.2) return YEL[1];                                   // 스크린도어 앞 노란 점자 블록
    if (q.X < 130.8) return STONE[3];
    const j = seam(q.b, 22, q.pb) || seam(q.X - 130.8, 7.6, q.px);
    const v = hash(Math.floor(q.b / 22), Math.floor((q.X - 130.8) / 7.6));
    return j ? STONE[3] : STONE[v < 0.3 ? 4 : v > 0.85 ? 6 : 5];
  }, { occ: 0, dz: (q) => (q.X >= 130.8 && (seam(q.b, 22, q.pb) || seam(q.X - 130.8, 7.6, q.px)) ? 1 : 0) });

  // 등 몸체 (빛나는 관): 실제 광원은 render() 에서
  L.brush({ mat: M.matte });
  for (const l of LAMPS) {
    const a = proj(l.X - 3, 92, l.b), c = proj(l.X + 3, 92, l.b + 16);
    const x0 = Math.round(Math.min(a.x, c.x)), x1 = Math.round(Math.max(a.x, c.x)), y0 = Math.round(Math.min(a.y, c.y)), y1 = Math.round(Math.max(a.y, c.y));
    L.brush({ z: room.zAt(1 - l.b / room.focal) - 0.012, occ: 0, emis: 115, nx: 128, ny: 128, ztest: false });
    l.r = [x0, y0, Math.max(2, x1 - x0), Math.max(1, Math.round((y1 - y0) * 0.5))];
    L.rect(l.r[0], l.r[1], l.r[2], l.r[3], LAMP[3]);
    L.brush({ emis: 0 });
  }

  // 기둥 두 개 (둥근 면: 법선이 가로로 돈다)
  for (const b of [40, 120, 190]) {
    const top = proj(166, 92, b), bot = proj(166, 124, b), half = Math.max(2, Math.round(4 * top.k));
    const z = top.z - 0.004;
    for (let y = Math.round(top.y); y < Math.round(bot.y); y++) for (let dx = -half; dx <= half; dx++) {
      const n = dx / (half + 0.5), x = Math.round(top.x) + dx;
      L.brush({ z, occ: 0, emis: 0, nx: Math.round(128 + n * 120), ny: 128, ztest: true, mat: M.tile });
      const yy = (y - top.y) / (bot.y - top.y);
      L.put(x, y, yy > 0.92 ? STEEL[2] : yy > 0.5 && yy < 0.53 ? GREEN[1] : (Math.floor((y - top.y) / Math.max(3, 4 * top.k)) !== Math.floor((y + 1 - top.y) / Math.max(3, 4 * top.k)) ? TILE[3] : TILE[5]));
    }
  }

  // 벤치 두 개 (벽 쪽): 등받이·앉는 판·다리
  for (const b of [118, 186]) {
    const s0 = proj(174, 114, b), s1 = proj(174, 114, b + 26), f0 = proj(174, 124, b), f1 = proj(174, 124, b + 26);
    const seatY = Math.round(s0.y), x0 = Math.round(s0.x), x1 = Math.round(s1.x);
    const z = s1.z;
    L.brush({ z, occ: 0, nx: 128, ny: 100, mat: M.matte, ztest: true });
    const t = Math.max(1, Math.round(2 * s1.k));
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
      const f = (x - Math.min(x0, x1)) / Math.max(1, Math.abs(x1 - x0));
      const yS = Math.round(s0.y + (s1.y - s0.y) * f), yF = Math.round(f0.y + (f1.y - f0.y) * f);
      for (let y = yS; y < yS + t; y++) L.put(x, y, WOOD[4]);                                 // 앉는 판
      if (f < 0.06 || f > 0.94) for (let y = yS + t; y < yF; y++) L.put(x, y, STEEL[2]);    // 다리
    }
  }

  // 자판기: 앞면이 빛남 (빛은 render() 의 광원도 함께)
  {
    const a = proj(175, 98, 88), c = proj(175, 124, 104), x0 = Math.round(a.x), x1 = Math.round(c.x), y0 = Math.round(a.y), y1 = Math.round(c.y);
    L.brush({ z: c.z, occ: 0, nx: 100, ny: 128, ztest: true, mat: M.matte });
    for (let y = y0; y < y1; y++) for (let x = Math.min(x0, x1); x < Math.max(x0, x1); x++) {
      const u = (x - Math.min(x0, x1)) / Math.abs(x1 - x0), v = (y - y0) / (y1 - y0);
      const front = u > 0.12 && u < 0.88 && v > 0.08 && v < 0.62;
      L.brush({ emis: front ? 70 : 0 });
      L.put(x, y, front ? VEND[(Math.floor(v * 9) % 2) ? 3 : 4] : v > 0.7 && v < 0.8 && u > 0.3 && u < 0.7 ? STEEL[0] : STEEL[3]);
    }
    L.brush({ emis: 0 });
  }

  // 전광판: 천장에 매단 검은 판 (글자는 앱이 얹음)
  {
    const { x0, y0, x1, y1 } = BOARD, z = room.zAt(1 - 150 / room.focal) - 0.02;
    L.brush({ z, occ: 0, nx: 128, ny: 128, ztest: true, mat: M.matte, emis: 0 });
    for (const rx of [x0 + 4, x1 - 4]) L.rect(rx, Math.round(proj(150, 92, 150).y) - 2, 1, y0 - Math.round(proj(150, 92, 150).y) + 2, STEEL[3]);
    L.rect(x0, y0, x1 - x0, y1 - y0, STEEL[3]);
    L.rect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4, STEEL[0]);
  }

  // 터널 안 빨간 신호등 (몸체)
  L.brush({ z: 0.6, occ: 0, emis: 120, nx: 128, ny: 128, ztest: false, mat: M.matte });
  L.rect(133, 104, 2, 2, RED[2]);
  L.brush({ emis: 0, ztest: true });
}

// ---------- 시간 (8초 고리) ----------
/** 깜빡이는 등: 8초에 두 번 꺼짐 (각 4틱, 2틱 = 1/30초 단위로 붙잡음) */
const flickOn = (/** @type {number} */ tick) => { const f = tick % (T * 60); return !((f >= 96 && f < 104) || (f >= 110 && f < 114) || (f >= 330 && f < 338)); };
const signalOn = (/** @type {number} */ tick) => (tick % 60) < 30;
const vendLevel = (/** @type {number} */ tick) => [0.85, 0.95, 1, 0.95][Math.floor((tick % (T * 60)) / 120)];

const scene = (/** @type {any} */ app) => {
  let tick = 0, baked = /** @type {any} */ (null);
  const flickPx = { x0: 0, y0: 0, w: 0, h: 0 };
  return {
    camera: { x: 0, y: 0 },
    enter() {
      baked = bakeScene({ seed: 30, view: [W, H], size: [W, H], layers: [{ name: 'play', z: 0.42, parallax: 1, finish: false }], stages: [{ name: 'stage', paint: paintStage }] });
      app.renderer.setEnvironment({
        palette: 'platform',
        sky: { top: [0, 0, 0], bottom: [0, 0, 0] },
        ambient: { near: AMB, far: [0.03, 0.035, 0.05] },
        litClamp: 0.75,
        sun: { enabled: false, intensity: 0 },
        bloom: { halo: 0, strength: 0.4, threshold: 0.7 },
        lights: { dither: 0.01, wobble: 0.08 },
        grade: { dither: 0.02 },
        fog: { near: [0.01, 0.012, 0.018], far: [0.02, 0.022, 0.03], start: 0.5 },
        loop: T,
      });
      app.renderer.preloadPalette('platform');
      app.setLayers(baked.layers);
      const l = LAMPS[FLICK];
      if (l) { flickPx.x0 = Math.round(l.x - 10 * l.k); flickPx.y0 = Math.round(l.y - 4); flickPx.w = Math.round(20 * l.k); flickPx.h = 6; }
    },
    update() { tick = (tick + 1) % (T * 60); },
    /** @param {number} t */
    time(t) { tick = Math.round(t / STEP) % (T * 60); },
    render(/** @type {any} */ r) {
      LAMPS.forEach((l, i) => {
        if (i === FLICK && !flickOn(tick)) return;
        if (l.b % 68 !== 18 && i !== FLICK) return;   // 빛은 한 칸 건너 하나: 웅덩이 가장자리가 화면 밖으로 가게 크게
        r.addLight({ x: l.x, y: l.y + 2, color: LAMP_C, intensity: LAMP_I, radius: 150 + 90 * l.k, kind: 'point', soft: true, gi: 0 });
      });
      if (signalOn(tick)) r.addLight({ x: 134, y: 106, color: hexToLinear(0xff3020), intensity: 0.25, radius: 5, kind: 'point', soft: true });
      // 꺼진 등은 관도 어둡게: 그 자리에 어두운 칸을 덮는다
      if (FLICK >= 0 && !flickOn(tick) && LAMPS[FLICK].r) { const q = LAMPS[FLICK].r; r.batch.style({ z: 0.3, occ: 0 }).rect(q[0], q[1], q[2], q[3], STEEL[3]); }
    },
    inspect: () => ({ loop: T, lamps: LAMPS.length, board: BOARD }),
    boxes: () => [],
  };
};

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), width: W, height: H, seed: 30, scenes: { main: scene }, initial: 'main' });
const px = /** @type {any} */ (globalThis).__px;
if (px) px.board = () => BOARD;
app.start();
