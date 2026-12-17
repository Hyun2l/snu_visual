// 랜드마크 픽셀 스프라이트를 코드로 그리는 작은 도구
const { hex, mix, hash, fillRings } = require('./raster');

const C = (h) => hex(h);
class S {
  constructor(w, h) { this.w = w; this.h = h; this.px = new Uint32Array(w * h); }
  p(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = typeof c === 'string' ? C(c) : c; return this; }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x] : 0; }
  clear(x, y) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = 0; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.p(x + i, y + j, c); return this; }
  // 색 함수: (x, y) => 색
  rectF(x, y, w, h, f) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = f(x + i, y + j, i, j); if (c) this.p(x + i, y + j, c); } return this; }
  poly(pts, c) {
    const r = pts.slice(); r.push(pts[0], pts[1]);
    const col = typeof c === 'function' ? c : null, cc = typeof c === 'string' ? C(c) : c;
    fillRings([r], this.w, this.h, 0, 0, (y, a, b) => { for (let x = a; x <= b; x++) { const v = col ? col(x, y) : cc; if (v) this.p(x, y, v); } });
    return this;
  }
  line(x0, y0, x1, y1, c, w = 1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let s = 0; s <= n; s++) { const x = x0 + (x1 - x0) * s / n, y = y0 + (y1 - y0) * s / n; for (let i = 0; i < w; i++) for (let j = 0; j < w; j++) this.p(Math.floor(x) + i - (w >> 1), Math.floor(y) + j - (w >> 1), c); }
    return this;
  }
  circle(cx, cy, r, c) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) this.p(cx + x, cy + y, typeof c === 'function' ? c(x, y) : c); return this; }
  ring(cx, cy, r, c, t = 1) { for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) { const d = Math.sqrt(x * x + y * y); if (d <= r + 0.5 && d > r + 0.5 - t) this.p(cx + x, cy + y, c); } return this; }
  // 위로 갈수록 좁아지는 몸통: hw(y) 를 주면 왼쪽 밝게, 오른쪽 어둡게
  body(cx, y0, y1, hwf, light, dark, f) {
    for (let y = y0; y <= y1; y++) {
      const hw = hwf(y); if (hw <= 0) continue;
      for (let x = Math.round(cx - hw); x <= Math.round(cx + hw); x++) {
        const u = (x - cx) / (hw || 1);
        const c = f ? f(x, y, u) : (u < 0.1 ? light : dark);
        if (c) this.p(x, y, c);
      }
    }
    return this;
  }
  // 창문 격자
  win(x, y, w, h, o = {}) {
    const sx = o.sx || 2, sy = o.sy || 3, lit = o.lit == null ? 0.55 : o.lit, seed = o.seed || 7;
    const on = (o.on || ['#ffd88a', '#ffc46b', '#cfe6ff', '#ffe3a6']).map(C), off = C(o.off || '#2a3048');
    for (let j = (o.oy || 1); j < h; j += sy) for (let i = (o.ox || 1); i < w; i += sx) {
      const lt = hash(x + i, y + j, seed) < lit;
      this.p(x + i, y + j, lt ? on[Math.floor(hash(i, j, seed + 1) * on.length)] : off);
      if (o.ww) for (let k = 1; k < o.ww; k++) this.p(x + i + k, y + j, lt ? on[0] : off);
      if (o.wh) for (let k = 1; k < o.wh; k++) this.p(x + i, y + j + k, lt ? on[0] : off);
    }
    return this;
  }
  dome(cx, by, rx, ry, light, dark, ribs) {
    for (let y = 0; y <= ry; y++) {
      const hw = rx * Math.sqrt(1 - (y / ry) ** 2);
      for (let x = Math.round(-hw); x <= Math.round(hw); x++) {
        let c = x < -hw * 0.25 ? light : x > hw * 0.45 ? mix(C(dark), 0.85) : dark;
        if (ribs && x % ribs === 0 && y < ry - 1) c = mix(typeof c === 'string' ? C(c) : c, 0.8);
        this.p(cx + x, by - y, c);
      }
    }
    return this;
  }
  // 1px 테두리 (투명 칸 중 이웃이 칠해진 곳)
  outline(c = '#0a0c16') {
    const cc = C(c), w = this.w, h = this.h, src = this.px.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (src[y * w + x]) continue;
      if ((x > 0 && src[y * w + x - 1]) || (x < w - 1 && src[y * w + x + 1]) || (y > 0 && src[(y - 1) * w + x]) || (y < h - 1 && src[(y + 1) * w + x])) this.px[y * w + x] = cc;
    }
    return this;
  }
  // 가장자리를 1px 넓혀서 테두리 칠 자리를 만든 새 스프라이트
  pad(n = 2) { const s = new S(this.w + 2 * n, this.h + 2 * n); for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) s.px[(y + n) * s.w + x + n] = this.px[y * this.w + x]; return s; }
}

module.exports = { S, C, mix, hash };
