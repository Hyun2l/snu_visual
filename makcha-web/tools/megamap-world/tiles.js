// 큰 RGBA 버퍼 → 타일 피라미드 (512px, 6단계, WebP). tiles.py 와 같은 규칙:
// 단계 5 = 원본, 4 = 1/2 ... 0 = 1/32, 줄일 때 2x2 평균(BOX), 타일마다 무손실/품질90 중 작은 쪽, 완전 투명 타일은 '없음'.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const TILE = 512, LEVELS = 6;

function half(src, w, h) {
  const W = (w + 1) >> 1, H = (h + 1) >> 1;
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const sx = 2 * x + dx, sy = 2 * y + dy; if (sx >= w || sy >= h) continue;
      const i = (sy * w + sx) * 4, al = src[i + 3];
      r += src[i] * al; g += src[i + 1] * al; b += src[i + 2] * al; a += al; n++;
    }
    const o = (y * W + x) * 4;
    if (a) { out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); }
    out[o + 3] = Math.round(a / n);
  }
  return { buf: out, w: W, h: H };
}

async function best(raw, w, h, opaque) {
  const ch = opaque ? 3 : 4;
  let input = raw;
  if (opaque) { input = Buffer.alloc(w * h * 3); for (let i = 0, j = 0; i < raw.length; i += 4, j += 3) { input[j] = raw[i]; input[j + 1] = raw[i + 1]; input[j + 2] = raw[i + 2]; } }
  const s = () => sharp(input, { raw: { width: w, height: h, channels: ch } });
  const [a, b] = await Promise.all([s().webp({ lossless: true, effort: 4 }).toBuffer(), s().webp({ quality: 90, effort: 4, alphaQuality: 100 }).toBuffer()]);
  return a.length <= b.length ? a : b;
}

// buf: RGBA Buffer (w*h*4). outDir/<id>/<z>/<x>_<y>.webp. 반환: levels 정보
async function cutLayer(buf, w, h, outDir, id, opaque) {
  const levels = [];
  let cur = { buf, w, h }, total = 0, count = 0;
  for (let z = LEVELS - 1; z >= 0; z--) {
    const { buf: b, w: lw, h: lh } = cur;
    const cols = Math.ceil(lw / TILE), rows = Math.ceil(lh / TILE);
    const d = path.join(outDir, id, String(z)); fs.mkdirSync(d, { recursive: true });
    const miss = [], jobs = [];
    for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
      const x0 = tx * TILE, y0 = ty * TILE, tw = Math.min(TILE, lw - x0), th = Math.min(TILE, lh - y0);
      const t = Buffer.alloc(tw * th * 4); let any = false;
      for (let y = 0; y < th; y++) {
        const s = ((y0 + y) * lw + x0) * 4; b.copy(t, y * tw * 4, s, s + tw * 4);
        if (!opaque && !any) for (let i = 3; i < tw * 4; i += 4) if (t[y * tw * 4 + i]) { any = true; break; }
      }
      if (!opaque && !any) { miss.push(`${tx}_${ty}`); continue; }
      jobs.push(async () => { const data = await best(t, tw, th, opaque); total += data.length; count++; fs.writeFileSync(path.join(d, `${tx}_${ty}.webp`), data); });
    }
    for (let i = 0; i < jobs.length; i += 12) await Promise.all(jobs.slice(i, i + 12).map((f) => f()));
    levels.push({ z, w: lw, h: lh, cols, rows, empty: miss });
    if (z) cur = half(b, lw, lh);
  }
  levels.sort((a, b) => a.z - b.z);
  console.log(`  tiles ${id}: ${count} files, ${(total / 1e6).toFixed(1)} MB`);
  return levels;
}

module.exports = { cutLayer, TILE, LEVELS };
