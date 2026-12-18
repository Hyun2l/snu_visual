// node run.js <city> [레이어 01,02,...] [--png] [--tiles] [--crop lat,lon,w,h]
// 레이어를 그려서 out/<city>/layers/NN.png (pen.dev 용 원본) 와 out/<city>/tiles/v1/ (뷰어용) 를 만든다.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
sharp.cache(false);
const CITIES = require('./cities');
const { load } = require('./base');
const { cutLayer } = require('./tiles');

const args = process.argv.slice(2);
const city = CITIES[args[0]];
const want = (args[1] && !args[1].startsWith('--') ? args[1] : '01,02,03,04,05,06,07' + (city.id === 'tokyo' ? ',08,09' : '')).split(',');
const PNG = args.includes('--png'), TILES = args.includes('--tiles');
const ci = args.indexOf('--crop'), crops = ci >= 0 ? args[ci + 1].split(';').map((s) => s.split(',').map(Number)) : [];
const OUT = path.join(require('./work').OUT, city.id);
const LAYERS = {
  '01': { name: '야경 배경', show: true, opaque: true },
  '02': { name: '지하철 노선', show: true },
  '03': { name: '입체 랜드마크', show: true },
  '04': { name: '지명', show: true },
  '05': { name: '역명', show: true },
  '06': { name: '랜드마크 이름', show: true },
  '07': { name: '노란 네모 위치 표시', show: false },
  '08': { name: '심야 버스', show: true }, // 도쿄만
  '09': { name: '버스 노선 전체', show: false }, // 도쿄만
};

(async () => {
  const F = load(path.join(OUT, 'feat'));
  const ctx = { city, F, out: OUT };
  const TDIR = path.join(require('./work').TILES, city.id, 'v1'); // 뷰어가 읽는 타일 (저장소 안)
  const man = path.join(TDIR, 'tiles.json');
  const M = fs.existsSync(man) ? JSON.parse(fs.readFileSync(man, 'utf8')) : { tile: 512, levels: 6, width: city.width, height: city.height,
    geo: { lon0: city.lon0, lon_span: city.lon_span, lat0: city.lat0, lat_span: city.lat_span }, city: { id: city.id, name: city.name }, layers: [] };
  const combo = crops.map(() => []);
  for (const id of want) {
    console.log(`${city.id} layer ${id}`);
    const t0 = Date.now();
    const cv = await require('./layers')[id](ctx);
    console.log(`  drawn ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    const raw = () => sharp(cv.buf, { raw: { width: cv.w, height: cv.h, channels: 4 }, limitInputPixels: false });
    fs.mkdirSync(path.join(OUT, 'preview'), { recursive: true });
    for (const [ci2, [lat, lon, w, h, z]] of crops.entries()) {
      { const x = Math.round(city.px(lon) - w / 2), y = Math.round(city.py(lat) - h / 2); combo[ci2].push({ input: await raw().extract({ left: Math.max(0, x), top: Math.max(0, y), width: w, height: h }).png().toBuffer() }); }
      const x = Math.round(city.px(lon) - w / 2), y = Math.round(city.py(lat) - h / 2), s = z || 2;
      await raw().extract({ left: Math.max(0, x), top: Math.max(0, y), width: w, height: h }).resize(w * s, h * s, { kernel: 'nearest' })
        .flatten({ background: '#151a29' }).png().toFile(path.join(OUT, 'preview', `${id}_${lat}_${lon}.png`));
    }
    // 전체 축소 미리보기
    await raw().resize(1600).flatten({ background: '#151a29' }).png().toFile(path.join(OUT, 'preview', `${id}_all.png`));
    if (PNG) {
      fs.mkdirSync(path.join(OUT, 'layers'), { recursive: true });
      let p = raw(); if (LAYERS[id].opaque) p = p.removeAlpha();
      await p.png({ compressionLevel: 6 }).toFile(path.join(OUT, 'layers', `${id}.png`));
      console.log('  png saved');
    }
    if (TILES) {
      const levels = await cutLayer(cv.buf, cv.w, cv.h, TDIR, id, !!LAYERS[id].opaque);
      M.layers = M.layers.filter((l) => l.id !== id);
      M.layers.push({ id, name: LAYERS[id].name, off: [0, 0], show: LAYERS[id].show, w: cv.w, h: cv.h, levels });
      // 뷰어는 이 순서대로 겹쳐 그린다: 배경 → 버스 전체 → 지하철 → 심야 버스 → 랜드마크·글자
      const ORDER = ['01', '09', '02', '08', '03', '04', '05', '06', '07'];
      M.layers.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
      fs.mkdirSync(path.dirname(man), { recursive: true });
      fs.writeFileSync(man, JSON.stringify(M));
    }
    console.log(`  layer ${id} done ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  for (const [ci2, [lat, lon, w, h, z]] of crops.entries()) { const s = z || 2; const b = await sharp({ create: { width: w, height: h, channels: 4, background: '#151a29' } }).composite(combo[ci2]).png().toBuffer(); await sharp(b).resize(w * s, h * s, { kernel: 'nearest' }).png().toFile(path.join(OUT, 'preview', 'combo_' + lat + '_' + lon + '.png')); }
})().catch((e) => { console.error(e); process.exit(1); });
