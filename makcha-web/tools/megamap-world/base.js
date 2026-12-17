// 01 야경 배경: 땅 → 녹지 → 물 → 나무 → 철도 → 도로 → 건물(2.5D, 불 켜진 창)
const fs = require('fs');
const path = require('path');
const { hex, mix, hash, Canvas, fillRings, strokeLine } = require('./raster');

const P = {
  ground: hex('#151a29'), ground2: hex('#181d2d'), indus: hex('#191d2b'), park0: hex('#17301f'), forest0: hex('#10261a'),
  grass: hex('#1b3826'), grass2: hex('#17301f'), pitch: hex('#1d4a2c'), pitchLine: hex('#3e6b4a'), cem: hex('#172a20'), tomb: hex('#3a4a44'),
  apron: hex('#22263a'), beach: hex('#3f3a30'), parking: hex('#1c2131'), plaza: hex('#2a2b3a'), pier: hex('#3a3d4f'),
  water: hex('#0f2147'), wave1: hex('#23407e'), wave2: hex('#2c4f96'), edge: hex('#1e3a72'),
  treeOut: hex('#06110b'), trees: ['#1e4c35', '#1a422d', '#24502e', '#1b4630'].map((h) => hex(h)), treeHi: hex('#2f6b3e'), treeLo: hex('#0f2a1a'),
  rd: [0, hex('#3a3328'), hex('#363029'), hex('#363029'), hex('#2e2c33'), hex('#2e2c33'), hex('#24283a'), hex('#22263a'), hex('#1f2333')],
  rdW: [0, 7, 6, 5, 4, 3, 2, 1, 1],
  bridge: hex('#0a0c16'), lights: ['#ffb960', '#ffc46b', '#ffd88a'].map((h) => hex(h)),
  rail: hex('#23263a'), railTop: hex('#555a70'), runway: hex('#3a3d4f'), runMark: hex('#cfd3dc'), taxi: hex('#2e3246'), taxiMark: hex('#c9a33a'),
  shadow: hex('#0b0e19'), winOff: hex('#1c2236'),
  winOn: ['#ffb960', '#ffc46b', '#cfe6ff', '#ffd88a', '#ffe3a6'].map((h) => hex(h)),
};
// 도시마다 지붕 색을 조금 다르게
const ROOFS = {
  big: ['#4c5672', '#3f4a66', '#56607a', '#2c3c5e', '#314567', '#4e5f7a', '#525e7f', '#475170'],
  small: {
    tokyo: ['#5e5a66', '#4a4e66', '#6b5253', '#56607a', '#3e5b54', '#7a3b32', '#4a4250', '#625a52'],
    newyork: ['#6b5440', '#7c3f45', '#8a4a36', '#5e5a66', '#564245', '#4a4250', '#6b5253', '#3e5b54'],
    london: ['#7c3f45', '#8a4a36', '#7a3b32', '#6b5440', '#6b5253', '#564245', '#4a4250', '#5e5a66'],
    paris: ['#56607a', '#5e5a66', '#4a4e66', '#6b5440', '#525e7f', '#7a3b32', '#4a4250', '#6b6a78'],
  },
};

function load(dir) {
  const rd = (f, T) => { const b = fs.readFileSync(path.join(dir, f)); return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); };
  const F = { coords: rd('coords.f32', Float32Array), rings: rd('rings.u32', Uint32Array), fring: rd('fring.u32', Uint32Array),
    fkind: rd('fkind.u8', Uint8Array), fval: rd('fval.f32', Float32Array), fcount: rd('fcount.u32', Uint32Array) };
  F.meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  F.n = F.fkind.length;
  const nc = F.coords.length / 2;
  F.ring = (r) => F.coords.subarray(F.rings[r] * 2, (r + 1 < F.rings.length ? F.rings[r + 1] : nc) * 2);
  F.ringsOf = (f) => { const a = []; for (let i = 0; i < F.fcount[f]; i++) a.push(F.ring(F.fring[f] + i)); return a; };
  F.kind = (f) => F.fkind[f] & 127;
  return F;
}

function render(cityCfg, F) {
  const W = cityCfg.width, H = cityCfg.height, cid = cityCfg.id;
  const cv = new Canvas(W, H, P.ground), px = cv.px;
  const t0 = Date.now(); const lap = (s) => console.log(`  [${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}`);
  // 땅 질감: 드문드문 밝은 점
  for (let y = 0; y < H; y++) for (let x = (y * 7) % 5; x < W; x += 5) if (hash(x, y, 1) < 0.12) px[y * W + x] = P.ground2;

  const fillColor = (rings, c) => fillRings(rings, W, H, 0, 0, (y, a, b) => px.fill(c, y * W + a, y * W + b + 1));
  const area = (f) => { const b = F.ringsOf(f)[0]; let s = 0; for (let i = 0; i + 3 < b.length; i += 2) s += b[i] * b[i + 3] - b[i + 2] * b[i + 1]; return Math.abs(s / 2); };

  // 1) 땅 쓰임새
  const green = new Uint8Array(W * H); // 3 숲 4 공원 5 풀 6 경기장 7 묘지
  const order = [9, 11, 8, 10, 13, 7, 5, 4, 3, 6];
  const byKind = {}; for (let f = 0; f < F.n; f++) { const k = F.kind(f); (byKind[k] = byKind[k] || []).push(f); }
  for (const k of order) for (const f of byKind[k] || []) {
    const rings = F.ringsOf(f);
    const c = { 9: P.indus, 11: P.parking, 8: P.apron, 10: P.beach, 13: P.plaza, 7: P.cem, 5: P.grass2, 4: P.park0, 3: P.forest0, 6: P.pitch }[k];
    fillRings(rings, W, H, 0, 0, (y, a, b) => {
      const o = y * W;
      if (k === 5) { for (let x = a; x <= b; x++) px[o + x] = hash(x, y, 5) < 0.18 ? P.grass : P.grass2; }
      else if (k === 6) { for (let x = a; x <= b; x++) px[o + x] = ((x >> 2) + (y >> 3)) & 1 ? P.pitch : mix(P.pitch, 1.08); }
      else px.fill(c, o + a, o + b + 1);
      if (k >= 3 && k <= 7) green.fill(k, o + a, o + b + 1); else green.fill(0, o + a, o + b + 1);
    });
  }
  lap('landuse');

  // 2) 물: 면, 강 선, 바다(해안선 + 채우기)
  const water = new Uint8Array(W * H);
  const setW = (y, a, b) => water.fill(1, y * W + a, y * W + b + 1);
  for (const f of byKind[2] || []) fillRings(F.ringsOf(f), W, H, 0, 0, setW);
  for (const f of byKind[22] || []) {
    const w = { 1: 7, 2: 5, 3: 2 }[F.fval[f]] || 2;
    strokeLine(F.ring(F.fring[f]), w, (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) water[y * W + x] = 1; });
  }
  if ((byKind[23] || []).length) {
    // 해안선(오른쪽이 물)으로 나뉜 구역마다 '물 쪽 표'와 '땅 쪽 표'를 세어 물 구역을 고른다
    const bar = new Uint8Array(W * H);
    for (const f of byKind[23]) strokeLine(F.ring(F.fring[f]), 1, (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) bar[y * W + x] = 1; });
    const lab = new Uint16Array(W * H); let nlab = 0;
    const st = new Int32Array(1 << 24);
    const flood = (si, id) => {
      let sp = 0; st[sp++] = si;
      while (sp) {
        const i = st[--sp]; const y = (i / W) | 0, x = i - y * W;
        if (lab[i] || bar[i]) continue;
        let l = x; while (l > 0 && !lab[y * W + l - 1] && !bar[y * W + l - 1]) l--;
        let r = x; while (r < W - 1 && !lab[y * W + r + 1] && !bar[y * W + r + 1]) r++;
        lab.fill(id, y * W + l, y * W + r + 1);
        for (const ny of [y - 1, y + 1]) {
          if (ny < 0 || ny >= H) continue;
          let inRun = false;
          for (let xx = l; xx <= r; xx++) {
            const j = ny * W + xx, open = !lab[j] && !bar[j];
            if (open && !inRun) { if (sp < st.length) st[sp++] = j; inRun = true; } else if (!open) inRun = false;
          }
        }
      }
    };
    for (let i = 0; i < W * H; i++) if (!lab[i] && !bar[i]) { if (nlab >= 65534) break; flood(i, ++nlab); }
    const wv = new Float64Array(nlab + 1), lv = new Float64Array(nlab + 1);
    for (const f of byKind[23]) {
      const r = F.ring(F.fring[f]);
      for (let i = 0; i + 3 < r.length; i += 2) {
        const ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3], L = Math.hypot(bx - ax, by - ay);
        if (L < 1) continue;
        const nx = -(by - ay) / L, ny = (bx - ax) / L; // 화면 좌표(y 아래)에서 진행 방향의 오른쪽 = (-dy, dx)
        for (let s = 0.5; s < L; s += 4) {
          const mx = ax + (bx - ax) * s / L, my = ay + (by - ay) * s / L;
          for (const d of [2, 3]) {
            const wx = Math.floor(mx + nx * d), wy = Math.floor(my + ny * d), lx = Math.floor(mx - nx * d), ly = Math.floor(my - ny * d);
            if (wx >= 0 && wy >= 0 && wx < W && wy < H && lab[wy * W + wx]) wv[lab[wy * W + wx]]++;
            if (lx >= 0 && ly >= 0 && lx < W && ly < H && lab[ly * W + lx]) lv[lab[ly * W + lx]]++;
          }
        }
      }
    }
    let seaPx = 0;
    for (let i = 0; i < W * H; i++) {
      const k = lab[i];
      if (k ? wv[k] > lv[k] : bar[i]) { water[i] = 1; seaPx++; }
    }
    console.log(`  coast regions ${nlab}, water ${(seaPx / W / H * 100).toFixed(1)}%`);
  }
  // 물 색칠: 바탕, 물결, 가장자리
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) {
      const i = o + x; if (!water[i]) continue;
      const e = (x > 0 && !water[i - 1]) || (x < W - 1 && !water[i + 1]) || (y > 0 && !water[i - W]) || (y < H - 1 && !water[i + W]);
      if (e) { px[i] = P.edge; continue; }
      const cx = Math.floor(x / 11), cy = Math.floor(y / 6), hx = hash(cx, cy, 9);
      const wx = cx * 11 + Math.floor(hx * 7), wy = cy * 6 + Math.floor(hash(cx, cy, 10) * 5);
      px[i] = y === wy && x >= wx && x < wx + 3 ? (hx < 0.25 ? P.wave2 : P.wave1) : P.water;
    }
    for (let x = 0; x < W; x++) if (water[o + x]) green[o + x] = 0;
  }
  lap('water');

  // 3) 나무 (위에서 아래로 그려 겹침이 자연스럽게)
  const trees = [];
  const plant = (k, s, p) => {
    for (let gy = 0; gy < H; gy += s) for (let gx = 0; gx < W; gx += s) {
      const x = gx + Math.floor(hash(gx, gy, k) * s), y = gy + Math.floor(hash(gx, gy, k + 20) * s);
      if (x >= W || y >= H || green[y * W + x] !== k) continue;
      if (hash(gx, gy, k + 40) > p) continue;
      trees.push([x, y, hash(x, y, 3) < 0.3 ? 2 : hash(x, y, 4) < 0.5 ? 3 : 4]);
    }
  };
  plant(3, 5, 0.95); plant(4, 7, 0.75); plant(7, 9, 0.5); plant(5, 16, 0.25);
  trees.sort((a, b) => a[1] - b[1]);
  for (const [tx, ty, r] of trees) {
    const body = P.trees[Math.floor(hash(tx, ty, 6) * P.trees.length)];
    const R = r + 1, rr = r * r + r * 0.8, RR = R * R + R * 0.8;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = dx * dx + dy * dy; if (d > RR) continue;
      const x = tx + dx, y = ty + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
      let c;
      if (d > rr) c = P.treeOut;
      else if (dx + dy <= -r * 0.7 && d < rr * 0.6) c = P.treeHi;
      else if (dx + dy >= r * 0.9) c = P.treeLo;
      else c = body;
      px[y * W + x] = c;
    }
  }
  lap(`trees ${trees.length}`);

  // 4) 철도 (지하 제외)
  for (const f of byKind[21] || []) {
    const v = F.fval[f]; if (v & 32) continue;
    const thin = (v & 64) || (v & 7) === 4;
    const pts = F.ring(F.fring[f]);
    if (v & 16) strokeLine(pts, thin ? 3 : 5, (x, y) => cv.set(x, y, P.bridge));
    strokeLine(pts, thin ? 1 : 3, (x, y) => cv.set(x, y, P.rail));
    if (!thin) strokeLine(pts, 1, () => {}, (x, y, nx, ny, d) => { if ((d | 0) % 3 !== 2) cv.set(x, y, P.railTop); });
  }
  // 활주로
  for (const f of byKind[24] || []) {
    const v = F.fval[f], pts = F.ring(F.fring[f]);
    strokeLine(pts, v === 1 ? 18 : 6, (x, y) => cv.set(x, y, v === 1 ? P.runway : P.taxi));
    strokeLine(pts, 1, () => {}, (x, y, nx, ny, d) => { if (v === 1 ? (d | 0) % 12 < 6 : true) cv.set(x, y, v === 1 ? P.runMark : P.taxiMark); });
  }
  lap('rail');

  // 5) 도로: 작은 길부터. 다리는 검은 테두리. 큰길엔 가로등 점.
  const roads = (byKind[20] || []).filter((f) => !(F.fval[f] & 32)).sort((a, b) => (F.fval[b] & 15) - (F.fval[a] & 15));
  for (const f of roads) {
    const v = F.fval[f], c = v & 15, w = P.rdW[c], col = P.rd[c], pts = F.ring(F.fring[f]);
    if (v & 16) strokeLine(pts, w + 2, (x, y) => cv.set(x, y, P.bridge));
    strokeLine(pts, w, (x, y) => cv.set(x, y, col));
  }
  for (const f of roads) {
    const v = F.fval[f], c = v & 15; if (c > 6) continue;
    const w = P.rdW[c], gap = c <= 3 ? 7 : c <= 5 ? 11 : 23, side = c <= 4 ? (w - 1) / 2 : 0;
    strokeLine(F.ring(F.fring[f]), 1, () => {}, (x, y, nx, ny, d) => {
      const k = Math.floor(d / gap); if (Math.floor(d) !== Math.floor(k * gap)) return;
      if (c === 6 && hash(x, y, 8) < 0.5) return;
      const s = side ? (k & 1 ? side : -side) : 0;
      cv.set(Math.round(x + nx * s), Math.round(y + ny * s), P.lights[k % 3]);
    });
  }
  for (const f of byKind[25] || []) strokeLine(F.ring(F.fring[f]), 3, (x, y) => cv.set(x, y, P.pier));
  for (const f of byKind[12] || []) fillColor(F.ringsOf(f), P.pier);
  lap(`roads ${roads.length}`);

  // 6) 건물: 남쪽(아래) 끝이 위에 있는 것부터 → 앞 건물이 뒤 건물을 가린다
  const bl = byKind[1] || [];
  const bmax = new Float32Array(F.n);
  for (const f of bl) { let m = -Infinity; for (const r of F.ringsOf(f)) for (let i = 1; i < r.length; i += 2) if (r[i] > m) m = r[i]; bmax[f] = m; }
  bl.sort((a, b) => bmax[a] - bmax[b]);
  const small = ROOFS.small[cid] || ROOFS.small.london, big = ROOFS.big.map((h) => hex(h)), smallC = small.map((h) => hex(h));
  let drawn = 0;
  for (const f of bl) {
    const rings = F.ringsOf(f);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
    for (const r of rings) for (let i = 0; i < r.length; i += 2) { if (r[i] < x0) x0 = r[i]; if (r[i] > x1) x1 = r[i]; if (r[i + 1] < y0) y0 = r[i + 1]; }
    if (x1 < -80 || x0 > W + 80 || bmax[f] < -10 || y0 > H + 300) continue;
    const A = area(f);
    let h = F.fval[f];
    if (!(h > 0)) h = A < 20 ? 6 : A < 80 ? 10 : A < 300 ? 14 : A < 1500 ? 20 : 15;
    if (cid === 'paris' && !(F.fval[f] > 0) && A >= 20 && A < 3000) h = 20;
    const hp = Math.max(1, Math.min(90, Math.round(h * 0.34)));
    const seed = Math.floor(hash(Math.round(x0), Math.round(y0), 11) * 1e6);
    const isBig = h >= 13 || A >= 300;
    const roof = isBig ? big[seed % big.length] : smallC[seed % smallC.length];
    const facade = mix(roof, isBig ? 0.55 : 0.6), lit = isBig ? 0.5 : 0.28;
    // 바닥 그림자
    fillRings(rings, W, H, 1, 1, (y, a, b) => px.fill(P.shadow, y * W + a, y * W + b + 1));
    for (let k = 0; k < hp; k++) {
      fillRings(rings, W, H, 0, -k, (y, a, b) => {
        const o = y * W;
        if (k === 0) { px.fill(P.shadow, o + a, o + b + 1); return; }
        const winRow = hp >= 2 && y % 3 === 1;
        for (let x = a; x <= b; x++) {
          if (winRow && (x & 1) === 0 && x !== a && x !== b) px[o + x] = hash(x, y, seed) < lit ? P.winOn[Math.floor(hash(y, x, 2) * 5)] : P.winOff;
          else px[o + x] = facade;
        }
      });
    }
    // 지붕 + 북쪽 테두리 밝게
    const hi = mix(roof, 1.12);
    let firstRow = -1;
    fillRings(rings, W, H, 0, -hp, (y, a, b) => {
      const o = y * W;
      px.fill(roof, o + a, o + b + 1);
      if (firstRow < 0) firstRow = y;
      if (y === firstRow) px.fill(hi, o + a, o + b + 1); else { px[o + a] = hi; }
    });
    // 큰 지붕엔 옥상 설비 점
    if (A > 400) for (let i = 0; i < Math.min(12, A / 300); i++) {
      const rx = Math.round(x0 + hash(seed, i, 12) * (x1 - x0)), ry = Math.round(y0 - hp + hash(seed, i, 13) * (bmax[f] - y0));
      if (rx > 0 && ry > 0 && rx < W - 1 && ry < H && px[ry * W + rx] === roof) { cv.set(rx, ry, mix(roof, 0.7)); cv.set(rx + 1, ry, mix(roof, 0.7)); }
    }
    drawn++;
  }
  lap(`buildings ${drawn}`);
  return cv;
}

module.exports = { render, load, P };
