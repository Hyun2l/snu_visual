// @ts-check
// 막차 대합실 · 낙성대역 지하 대기실, 00:30 (Pixelcore loop, DECISIONS.md)
// 넓고 낮은 홀을 정면에서 본다(한 점 투시). 뒷벽엔 매점과 출발 안내판, 왼쪽 벽엔 광고판, 오른쪽 벽엔 개찰구.
// 사람과 글자는 그리지 않는다: 앱이 캐릭터를 얹는다. 빛은 칠하지 않는다: 다운라이트마다 실제 광원.
import { createApp, setFrame, bakeScene, rampFrom, buildPalette, registerPalette, hexToLinear, materialId, STEP, litRamp, mixRamps, paletteBudget } from './engine/pixelcore.js';
import { createRoom, paintRoom, SURF } from './engine/paint/room.js';

const W = 448, H = 250, T = 8;
setFrame(W, H);

// ---------- 팔레트 ----------
const TERR = rampFrom([0x0e0c0a, 0x6e665a, 0xd8ceb8], 10);    // 테라조 바닥
const WALL = rampFrom([0x101014, 0x787c84, 0xdcdee4], 10);    // 칠한 벽
const WOOD = rampFrom([0x140a04, 0x7a4c28, 0xd8a470], 8);     // 아래 나무 벽판
const STEEL = rampFrom([0x08090c, 0x4c525a, 0xb4bcc4], 8);
const SEAT = rampFrom([0x2a0c04, 0xd0581c, 0xffc890], 6);     // 주황 플라스틱 의자
const LAMP = rampFrom([0x6a4a20, 0xffe0a8, 0xfffaf0], 6);
const SHOP = rampFrom([0x40280c, 0xffc870, 0xfff4d8], 5);     // 매점 불빛
const AD = [rampFrom([0x081830, 0x3a8ae0, 0xd0e8ff], 4), rampFrom([0x301008, 0xe05a3a, 0xffd0c0], 4), rampFrom([0x0c2a10, 0x3ec060, 0xd0ffd8], 4)];
const EXIT = rampFrom([0x022a10, 0x20d060, 0xc0ffd8], 3);

const AMB = [0.1, 0.105, 0.12], LAMP_I = 0.12, LAMP_C = hexToLinear(0xffd8a4);
const lampCore = Array.from(LAMP_C, (c) => c * LAMP_I * 3);
const lampX = (/** @type {number} */ m) => lampCore.map((c) => c * m);
const slice = (/** @type {number[]} */ r, /** @type {number} */ b, n = 2) => r.slice(Math.max(0, b - n), b + n + 1);
const LO = { steps: 7, from: 0, to: 1, litClamp: 0.75, fill: AMB };
const SPEC = { ramps: [TERR, WALL, WOOD, STEEL, SEAT, LAMP, SHOP, ...AD, EXIT,
  ...mixRamps([slice(TERR, 5), slice(WALL, 5)], [0.4, 0.8, 1.2, 1.7, 2.3, 3].map(lampX), { ...LO, steps: 8 }),
  ...mixRamps([slice(WOOD, 4)], [0.5, 1.2, 2].map(lampX), { ...LO, steps: 8 }),
  ...mixRamps([slice(STEEL, 3), slice(SEAT, 3)], [lampX(0.6), lampX(1.4)], LO),
  litRamp(slice(TERR, 5, 1), lampX(2.4).map((c, i) => c + [0.25, 0.15, 0.04][i]), { ...LO, steps: 7 }),
] };
console.log('palette', paletteBudget(SPEC).count);
registerPalette('lounge', buildPalette(SPEC));

// ---------- 공간 ----------
const VX = 224, VY = 104;
const room = createRoom({ view: [W, H], back: [120, 62, 330, 140], vp: [VX, VY], focal: 1.0 * W, slant: 0.75 });
const P = { x: 0, y: 0, k: 1, z: 0 };
const proj = (/** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ b) => ({ ...room.project(X, Y, b, P) });
const M = {
  floor: materialId({ gloss: 0.45, reflect: 0.2, receive: 1 }),
  wall: materialId({ gloss: 0.1, receive: 1 }),
  steel: materialId({ gloss: 0.6, receive: 0.9 }),
  matte: 0,
};
const hash = (/** @type {number} */ a, /** @type {number} */ b) => { let n = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663); n = Math.imul(n ^ (n >>> 13), 0x5bd1e995); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
const seam = (/** @type {number} */ v, /** @type {number} */ L, /** @type {number} */ d) => { const f = ((v % L) + L) % L; return f < Math.max(0.6, d); };

// 다운라이트: 천장 격자 (X 3줄 × b 4줄)
/** @type {any[]} */ const LAMPS = [];
for (const X of [160, 224, 288]) for (const b of [20, 90, 160, 230]) {
  const a = proj(X, 62, b);
  if (a.y < 3 || a.x < 0 || a.x > W) continue;
  LAMPS.push({ X, b, x: a.x, y: a.y, k: a.k });
}
const FLICK = LAMPS.findIndex((l) => l.X === 288 && l.b === 90);
const KIOSK = { X0: 250, X1: 318, Y0: 84, Y1: 140 };            // 뒷벽 위 매점 (뒷벽 좌표 = 화면 좌표)
const ADS = [40, 110, 180];                                     // 왼쪽 벽 광고판 b 위치
const AD_Y = [78, 108];

function paintStage(/** @type {any} */ ctx) {
  const L = ctx.layers.play;
  // 천장
  L.brush({ mat: M.wall });
  paintRoom(L, room, (q) => q.surf === SURF.CEIL ? ((seam(q.b, 35, q.pb) || seam(q.X - 128, 32, q.px)) ? WALL[2] : WALL[3]) : undefined, { occ: 0 });
  // 벽 (뒷벽·옆벽): 아래는 나무 벽판, 위는 칠한 벽, 사이에 스테인리스 띠
  paintRoom(L, room, (q) => {
    if (q.surf !== SURF.BACK && q.surf !== SURF.LEFT && q.surf !== SURF.RIGHT) return undefined;
    const along = q.surf === SURF.BACK ? q.X : q.b;
    const dA = q.surf === SURF.BACK ? q.px : q.pb;
    if (q.Y >= 116 && q.Y < 117.5) return STEEL[5];
    if (q.Y >= 117.5) return seam(along, 14, dA) ? WOOD[2] : WOOD[hash(Math.floor(along / 14), 1) < 0.3 ? 3 : 4];
    return seam(along, 28, dA) || seam(q.Y - 62, 18, q.px) ? WALL[4] : WALL[5];
  }, { occ: 0, dz: (q) => (q.Y >= 117.5 && seam(q.surf === SURF.BACK ? q.X : q.b, 14, q.surf === SURF.BACK ? q.px : q.pb) ? 1 : 0) });
  // 바닥: 큰 테라조 판 + 잔 점
  L.brush({ mat: M.floor });
  paintRoom(L, room, (q) => {
    if (q.surf !== SURF.FLOOR) return undefined;
    if (seam(q.b, 40, q.pb) || seam(q.X - 120, 30, q.px)) return TERR[3];
    const v = hash(Math.floor(q.b / 40), Math.floor((q.X - 120) / 30));
    return TERR[v < 0.25 ? 4 : v > 0.85 ? 6 : 5];
  }, { occ: 0, dz: (q) => (seam(q.b, 40, q.pb) || seam(q.X - 120, 30, q.px) ? 1 : 0) });

  // 뒷벽: 출발 안내판 (검은 판) — 글자 없음
  L.brush({ z: room.zAt(1) - 0.004, occ: 0, nx: 128, ny: 128, mat: M.steel, ztest: false, emis: 0 });
  L.rect(140, 72, 92, 16, STEEL[4]); L.rect(142, 74, 88, 12, STEEL[0]);
  L.brush({ emis: 60 });
  for (let i = 0; i < 4; i++) L.rect(146 + i * 21, 78, 14, 2, SHOP[1]);   // 안내판의 주황 줄 (글자 자리)
  L.brush({ emis: 0 });
  // 뒷벽: 매점 — 틀, 반쯤 내린 셔터, 불 켜진 창
  {
    const { X0, X1, Y0, Y1 } = KIOSK;
    L.rect(X0 - 2, Y0 - 6, X1 - X0 + 4, 6, STEEL[5]);                  // 간판 판 (글자 없음)
    L.brush({ emis: 40 }); L.rect(X0 + 4, Y0 - 4, X1 - X0 - 8, 2, SHOP[2]); L.brush({ emis: 0 });
    for (let y = Y0; y < Y0 + 22; y++) L.rect(X0, y, X1 - X0, 1, (y - Y0) % 3 === 2 ? STEEL[2] : STEEL[4]);   // 셔터
    L.brush({ emis: 75 });
    for (let y = Y0 + 22; y < Y1 - 18; y++) for (let x = X0 + 2; x < X1 - 2; x++) {
      const shelf = (y - Y0 - 22) % 6 === 5;
      L.put(x, y, shelf ? SHOP[1] : (hash(x >> 1, y >> 1) < 0.35 ? SHOP[3] : SHOP[2]));
    }
    L.brush({ emis: 0 });
    L.rect(X0 - 2, Y1 - 18, X1 - X0 + 4, 18, WOOD[3]);                  // 계산대
    L.rect(X0 - 2, Y1 - 18, X1 - X0 + 4, 2, STEEL[5]);
  }

  // 왼쪽 벽 광고판 (빛나는 판): 가운데 것만 그림이 바뀜(render)
  for (const b of ADS) {
    const a = proj(120, AD_Y[0], b), c = proj(120, AD_Y[1], b + 44);
    const x0 = Math.round(Math.min(a.x, c.x)), x1 = Math.round(Math.max(a.x, c.x));
    for (let x = x0; x <= x1; x++) {
      const f = (x - a.x) / (c.x - a.x);
      const yt = Math.round(a.y + (proj(120, AD_Y[0], b + 44).y - a.y) * f), yb = Math.round(proj(120, AD_Y[1], b).y + (c.y - proj(120, AD_Y[1], b).y) * f);
      const zz = room.zAt(1 - (b + 22) / room.focal) - 0.006;
      L.brush({ z: zz, occ: 0, nx: 200, ny: 128, mat: M.matte, ztest: false });
      for (let y = yt; y <= yb; y++) {
        const edge = x === x0 || x === x1 || y === yt || y === yb;
        L.brush({ emis: edge ? 0 : 80 });
        L.put(x, y, edge ? STEEL[3] : AD[ADS.indexOf(b)][(y - yt) / (yb - yt) < 0.6 ? 2 : 1]);
      }
    }
  }
  L.brush({ emis: 0, ztest: true });

  // 오른쪽 벽: 개찰구 너머 어두운 통로 + 초록 비상구 표시
  {
    L.brush({ mat: M.matte });
    paintRoom(L, room, (q) => (q.surf === SURF.RIGHT && q.b > 60 && q.b < 170 && q.Y > 84 ? (q.Y > 138 ? TERR[2] : STEEL[0]) : undefined), { occ: 0 });
    const s0 = proj(330, 78, 100), s1 = proj(330, 82, 125);
    L.brush({ z: s0.z - 0.01, emis: 110, nx: 60, ny: 128, ztest: false });
    L.rect(Math.round(s0.x), Math.round(s0.y), Math.max(3, Math.round(s1.x - s0.x)), Math.max(2, Math.round(s1.y - s0.y)), EXIT[1]);
    L.brush({ emis: 0, ztest: true });
    // 개찰구 몸체 3개 (바닥 위 상자)
    for (const b of [70, 105, 140]) {
      const t = proj(318, 124, b), f = proj(318, 140, b), t2 = proj(330, 124, b + 12);
      const x0 = Math.round(t.x), x1 = Math.round(t2.x), y0 = Math.round(t.y), y1 = Math.round(f.y);
      L.brush({ z: t.z - 0.002, occ: 0, nx: 70, ny: 128, mat: M.steel });
      L.rect(x0, y0, Math.max(2, x1 - x0), y1 - y0, STEEL[5]);
      L.brush({ nx: 128, ny: 60 }); L.rect(x0, y0, Math.max(2, x1 - x0), Math.max(1, Math.round(t.k)), STEEL[6]);
      L.brush({ emis: 90, nx: 128, ny: 128 }); L.rect(x0 + 1, y0 + Math.round(2 * t.k), Math.max(1, Math.round(t.k)), Math.max(1, Math.round(t.k)), EXIT[2]);
      L.brush({ emis: 0 });
    }
  }

  // 다운라이트 몸체 (둥근 등)
  for (const l of LAMPS) {
    const r = Math.max(1, Math.round(3 * l.k));
    L.brush({ z: room.zAt(1 - l.b / room.focal) - 0.01, occ: 0, emis: 115, nx: 128, ny: 128, ztest: false, mat: M.matte });
    l.r = [Math.round(l.x - r), Math.round(l.y - Math.max(1, r * 0.4)), r * 2, Math.max(1, Math.round(r * 0.6))];
    L.rect(l.r[0], l.r[1], l.r[2], l.r[3], LAMP[3]);
  }
  L.brush({ emis: 0, ztest: true });

  // 의자 줄: 세 줄, 가운데 통로를 두고 양쪽으로. 각 의자 = 앉는 면(위) + 등받이(앞면) + 다리
  for (const [b, from, to] of [[40, 150, 290], [100, 150, 290], [160, 160, 280]]) {
    for (let X = from; X < to; X += 15) {
      if (X > 206 && X < 236) continue;                            // 가운데 통로
      const s = proj(X, 130, b), e = proj(X + 10, 130, b), back = proj(X, 122, b + 6), foot = proj(X, 140, b);
      const x0 = Math.round(s.x), x1 = Math.round(e.x), ys = Math.round(s.y), yb = Math.round(back.y), yf = Math.round(foot.y);
      L.brush({ z: s.z - 0.002, occ: 0, nx: 128, ny: 70, mat: M.matte });
      L.rect(x0, ys - Math.max(1, Math.round(s.k)), x1 - x0, Math.max(1, Math.round(s.k)), SEAT[4]);       // 앉는 면
      L.brush({ nx: 128, ny: 128 });
      L.rect(x0, yb, x1 - x0, ys - yb - Math.max(1, Math.round(s.k)), SEAT[3]);                           // 등받이
      L.brush({ nx: 128, ny: 190 });
      L.rect(x0, ys, x1 - x0, Math.max(1, Math.round(s.k * 0.6)), SEAT[1]);                                // 앞 모서리 그늘면
      L.brush({ mat: M.steel, nx: 128, ny: 128 });
      L.rect(x0 + 1, ys + 1, Math.max(1, Math.round(s.k * 0.6)), yf - ys - 1, STEEL[3]);
      L.rect(x1 - 1 - Math.max(1, Math.round(s.k * 0.6)), ys + 1, Math.max(1, Math.round(s.k * 0.6)), yf - ys - 1, STEEL[3]);
    }
  }
}

// ---------- 시간 (8초 고리) ----------
const flickOn = (/** @type {number} */ tick) => { const f = tick % (T * 60); return !((f >= 200 && f < 208) || (f >= 214 && f < 220)); };
const adPhase = (/** @type {number} */ tick) => Math.floor((tick % (T * 60)) / 120);   // 2초마다 그림 바뀜

const scene = (/** @type {any} */ app) => {
  let tick = 0;
  const mid = ADS[1];
  const ma = proj(120, AD_Y[0], mid), mc = proj(120, AD_Y[1], mid + 44);
  return {
    camera: { x: 0, y: 0 },
    enter() {
      const baked = bakeScene({ seed: 31, view: [W, H], size: [W, H], layers: [{ name: 'play', z: 0.42, parallax: 1, finish: false }], stages: [{ name: 'stage', paint: paintStage }] });
      app.renderer.setEnvironment({
        palette: 'lounge',
        sky: { top: [0, 0, 0], bottom: [0, 0, 0] },
        ambient: { near: AMB, far: [0.05, 0.055, 0.07] },
        litClamp: 0.75,
        sun: { enabled: false, intensity: 0 },
        bloom: { halo: 0, strength: 0.4, threshold: 0.7 },
        lights: { dither: 0.01, wobble: 0.08 },
        grade: { dither: 0.02 },
        fog: { near: [0.01, 0.012, 0.018], far: [0.02, 0.022, 0.03], start: 0.6 },
        loop: T,
      });
      app.renderer.preloadPalette('lounge');
      app.setLayers(baked.layers);
    },
    update() { tick = (tick + 1) % (T * 60); },
    /** @param {number} t */
    time(t) { tick = Math.round(t / STEP) % (T * 60); },
    render(/** @type {any} */ r) {
      LAMPS.forEach((l, i) => {
        if (i === FLICK && !flickOn(tick)) return;
        if (l.b > 160 && i !== FLICK) return;                     // 가까운 줄은 몸체만 (웅덩이 가장자리가 화면에 안 걸리게)
        r.addLight({ x: l.x, y: l.y + 2, color: LAMP_C, intensity: LAMP_I, radius: 160 + 80 * l.k, kind: 'point', soft: true, gi: 0 });
      });
      // 매점 창 앞 바닥에 떨어지는 빛
      // 꺼진 등은 몸체도 어둡게
      if (FLICK >= 0 && !flickOn(tick) && LAMPS[FLICK].r) { const q = LAMPS[FLICK].r; r.batch.style({ z: 0.3, occ: 0 }).rect(q[0], q[1], q[2], q[3], STEEL[3]); }
      // 가운데 광고판: 2초마다 다른 색 그림 (안쪽만 덮음)
      const ph = adPhase(tick);
      if (ph % 2 === 1) {
        const x0 = Math.round(Math.min(ma.x, mc.x)) + 1, x1 = Math.round(Math.max(ma.x, mc.x)) - 1;
        const st = r.batch.style({ z: 0.3, occ: 0, emis: 80 });
        for (let x = x0; x <= x1; x++) {
          const f = (x - ma.x) / (mc.x - ma.x);
          const yt = Math.round(ma.y + (proj(120, AD_Y[0], mid + 44).y - ma.y) * f) + 1, yb = Math.round(proj(120, AD_Y[1], mid).y + (mc.y - proj(120, AD_Y[1], mid).y) * f) - 1;
          if (yb > yt) st.rect(x, yt, 1, yb - yt + 1, AD[ph === 1 ? 0 : 2][(x - x0) % 6 < 3 ? 2 : 1]);
        }
      }
    },
    inspect: () => ({ loop: T, lamps: LAMPS.length }),
    boxes: () => [],
  };
};

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), width: W, height: H, seed: 31, scenes: { main: scene }, initial: 'main' });
app.start();
