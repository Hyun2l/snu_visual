// 아주 큰 RGBA 캔버스에 픽셀로 그리는 도구 (안티에일리어싱 없음 = 픽셀아트)
const hex = (h, a = 255) => {
  h = h.replace('#', '');
  if (h.length === 8) { a = parseInt(h.slice(6, 8), 16); h = h.slice(0, 6); }
  const n = parseInt(h, 16);
  return ((a << 24) | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | (n >> 16)) >>> 0; // little-endian ABGR
};
const rgbaOf = (c) => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24];
const mix = (c, k) => { // k<1 어둡게, k>1 밝게
  const [r, g, b, a] = rgbaOf(c);
  const f = (v) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1))));
  return ((a << 24) | (f(b) << 16) | (f(g) << 8) | f(r)) >>> 0;
};
// 정수 해시 → [0,1)
const hash = (x, y, s = 0) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

class Canvas {
  constructor(w, h, fill = 0) {
    this.w = w; this.h = h;
    this.buf = Buffer.alloc(w * h * 4);
    this.px = new Uint32Array(this.buf.buffer, this.buf.byteOffset, w * h);
    if (fill) this.px.fill(fill);
  }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c; }
  // 알파 섞기 (c 의 알파가 255 면 덮어쓰기)
  blend(x, y, c) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const a = c >>> 24; if (!a) return;
    const i = y * this.w + x;
    if (a === 255) { this.px[i] = c; return; }
    const d = this.px[i], da = d >>> 24, k = a / 255;
    const oa = a + da * (1 - k);
    if (oa <= 0) return;
    const ch = (sh) => Math.round((((c >>> sh) & 255) * a + ((d >>> sh) & 255) * da * (1 - k)) / oa);
    this.px[i] = ((Math.round(oa) << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0;
  }
}

// 다각형 홀짝 채우기. rings: [[x,y,x,y...], ...] 또는 Float32Array 조각. 고리는 닫혀 있다고 가정(첫=끝).
// span(y, x0, x1) 을 부른다 (x1 포함).
const EB = { y0: new Float64Array(1 << 16), y1: new Float64Array(1 << 16), x0: new Float64Array(1 << 16), sl: new Float64Array(1 << 16) };
const XS = new Float64Array(1 << 16);
function growEB(n) {
  if (n <= EB.y0.length) return;
  let m = EB.y0.length; while (m < n) m *= 2;
  for (const k of ['y0', 'y1', 'x0', 'sl']) { const b = new Float64Array(m); b.set(EB[k]); EB[k] = b; }
}
function fillRings(rings, W, H, dx, dy, span) {
  let n = 0, ymin = Infinity, ymax = -Infinity;
  for (const r of rings) {
    growEB(n + r.length / 2);
    for (let i = 0; i + 3 < r.length; i += 2) {
      let ax = r[i] + dx, ay = r[i + 1] + dy, bx = r[i + 2] + dx, by = r[i + 3] + dy;
      if (ay === by) continue;
      if (ay > by) { let t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; }
      EB.y0[n] = ay; EB.y1[n] = by; EB.x0[n] = ax; EB.sl[n] = (bx - ax) / (by - ay); n++;
      if (ay < ymin) ymin = ay; if (by > ymax) ymax = by;
    }
  }
  if (!n) return;
  const ya = Math.max(0, Math.ceil(ymin - 0.5)), yb = Math.min(H - 1, Math.floor(ymax - 0.5));
  if (ya > yb) return;
  if (n <= 48) {
    for (let y = ya; y <= yb; y++) {
      const yc = y + 0.5; let k = 0;
      for (let e = 0; e < n; e++) if (EB.y0[e] <= yc && yc < EB.y1[e]) XS[k++] = EB.x0[e] + (yc - EB.y0[e]) * EB.sl[e];
      emit(y, k, W, span);
    }
    return;
  }
  // 큰 다각형: 시작 y 로 정렬한 활성 변 목록
  const ord = new Uint32Array(n); for (let i = 0; i < n; i++) ord[i] = i;
  ord.sort((a, b) => EB.y0[a] - EB.y0[b]);
  let act = [], p = 0;
  for (let y = ya; y <= yb; y++) {
    const yc = y + 0.5;
    while (p < n && EB.y0[ord[p]] <= yc) { act.push(ord[p]); p++; }
    let k = 0; const keep = [];
    for (const e of act) if (EB.y1[e] > yc) { keep.push(e); if (EB.y0[e] <= yc) { if (k >= XS.length) break; XS[k++] = EB.x0[e] + (yc - EB.y0[e]) * EB.sl[e]; } }
    act = keep;
    emit(y, k, W, span);
  }
}
function emit(y, k, W, span) {
  if (k < 2) return;
  const a = XS.subarray(0, k); a.sort();
  for (let i = 0; i + 1 < k; i += 2) {
    const x0 = Math.max(0, Math.ceil(a[i] - 0.5)), x1 = Math.min(W - 1, Math.ceil(a[i + 1] - 0.5) - 1);
    if (x0 <= x1) span(y, x0, x1);
  }
}

// 붓 모양 (지름 w) 오프셋
const brushes = {};
function brush(w) {
  if (brushes[w]) return brushes[w];
  const o = [], r = w / 2;
  for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) for (let x = -Math.ceil(r); x <= Math.ceil(r); x++) {
    const cx = x + (w % 2 ? 0 : 0.5), cy = y + (w % 2 ? 0 : 0.5);
    if (w <= 2 ? (x >= 0 && y >= 0 && x < w && y < w) : cx * cx + cy * cy <= r * r + 0.3) o.push(x, y);
  }
  return (brushes[w] = o);
}
// 굵은 꺾은선. plot(x, y) 를 붓 픽셀마다 부른다. step(x,y,nx,ny,dist) 은 중심선 1px 마다.
function strokeLine(pts, w, plot, step) {
  const b = brush(w); let dist = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
    const nx = L ? -dy / L : 0, ny = L ? dx / L : 0;
    for (let s = 0; s <= n; s++) {
      const x = Math.floor(ax + dx * s / n), y = Math.floor(ay + dy * s / n);
      for (let j = 0; j < b.length; j += 2) plot(x + b[j], y + b[j + 1]);
      if (step && s < n) step(x, y, nx, ny, dist + L * s / n);
    }
    dist += L;
  }
}

module.exports = { hex, mix, rgbaOf, hash, Canvas, fillRings, strokeLine, brush };
