// 대합실 캐릭터 꾸미기: 동물 옷 8종 × 옷 색 10가지 × 소품 7가지
// 그림: img/chars.png (윗줄 = 승강장 캐릭터 8종, 아랫줄 = 색을 바꿔도 되는 픽셀 마스크)
// chars.png 는 img/sprite1-t.png 에서 tools/build_chars.py 로 만든다.
const LOOKS = (() => {
  const ANIMALS = ['토끼', '고양이', '여우', '곰', '강아지', '펭귄', '개구리', '후드'];
  // [이름, 색상(0~1, 없으면 회색), 채도 배율, 밝기 배율, 견본 색]
  // 옷 색 = 서울 지하철 1~9호선 색 (견본은 노선 공식 색, 색상·채도·밝기 배율은 그 색에 가깝게 맞춘 값)
  const COLORS = [['기본', -1, 1, 1, ''], ['1호선', 0.583, 1, 0.75, '#0052A4'], ['2호선', 0.41, 1, 0.8, '#00A84D'], ['3호선', 0.076, 1, 1.05, '#EF7C1C'],
    ['4호선', 0.543, 1, 1, '#00A5DE'], ['5호선', 0.784, 0.6, 0.85, '#996CAC'], ['6호선', 0.081, 0.9, 0.9, '#CD7C2F'], ['7호선', 0.181, 1, 0.65, '#747F00'],
    ['8호선', 0.932, 1, 1, '#E6186C'], ['9호선', 0.116, 0.4, 0.95, '#BDB092']];
  const ITEMS = ['없음', '안경', '선글라스', '목도리', '마스크', '리본', '볼터치'];
  // 프레임별 얼굴 상자와 두 눈: [x0, y0, x1, y1, 왼눈 x, y, 오른눈 x, y] (120px 칸 기준)
  const GEO = [[42, 47, 84, 74, 51, 59, 77, 58], [38, 47, 80, 74, 47, 58, 73, 59], [39, 49, 79, 74, 49, 59, 70, 58], [38, 47, 80, 74, 48, 59, 72, 59],
    [42, 44, 82, 66, 52, 51, 70, 52], [40, 42, 78, 66, 50, 52, 70, 54], [39, 39, 79, 66, 48, 52, 72, 52], [43, 39, 80, 64, 50, 50, 74, 50]];

  const img = new Image();
  let base = null, mask = null, ready = false;
  const waits = [];
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = 960; c.height = 240;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    base = g.getImageData(0, 0, 960, 120); mask = g.getImageData(0, 120, 960, 120);
    ready = true; waits.splice(0).forEach((f) => f());
  };
  img.src = 'img/chars.png';

  const norm = (L) => ({ a: ((L && L.a) | 0) % 8, c: ((L && L.c) | 0) % COLORS.length, i: ((L && L.i) | 0) % ITEMS.length });
  const DEF = ['노란 토끼', '검은 고양이', '주황 여우', '갈색 곰', '갈색 강아지', '펭귄', '초록 개구리', '크림 후드'];   // 기본 색일 때 이름
  const name = (L, withItem = true) => { L = norm(L); return (L.c ? COLORS[L.c][0] + ' ' + ANIMALS[L.a] : DEF[L.a]) + (withItem && L.i ? ' · ' + ITEMS[L.i] : ''); };

  // RGB ↔ HSV (0~1)
  function toHsv(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [((h / 6) + 1) % 1, mx ? d / mx : 0, mx];
  }
  function toRgb(h, s, v) {
    const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6];
  }

  // 소품 그리기 (3px 한 칸 = 그림의 픽셀 한 칸 크기)
  function drawItem(g, L) {
    const [x0, y0, x1, y1, lx, ly, rx, ry] = GEO[L.a];
    const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
    const ey = Math.round((ly + ry) / 2);
    if (L.i === 1 || L.i === 2) {          // 안경 · 선글라스
      const dark = L.i === 2;
      [lx, rx].forEach((x) => {
        if (dark) { box(x - 7, ey - 4, 14, 9, '#15151C'); box(x - 5, ey - 3, 3, 2, '#6E7280'); }
        else { box(x - 7, ey - 5, 14, 2, '#22242E'); box(x - 7, ey + 4, 14, 2, '#22242E'); box(x - 7, ey - 5, 2, 11, '#22242E'); box(x + 5, ey - 5, 2, 11, '#22242E'); box(x - 5, ey - 3, 10, 7, 'rgba(190,225,255,.28)'); }
      });
      box(lx + 7, ey - 2, rx - lx - 14, 2, dark ? '#15151C' : '#22242E');
    } else if (L.i === 3) {                 // 목도리
      box(x0 - 3, y1 + 1, x1 - x0 + 6, 9, '#22080C'); box(x0 - 2, y1 + 2, x1 - x0 + 4, 7, '#D9434F');
      box(x0 - 2, y1 + 5, x1 - x0 + 4, 2, '#F2EDE4');
      box(x1 - 12, y1 + 9, 9, 13, '#22080C'); box(x1 - 11, y1 + 9, 7, 12, '#D9434F'); box(x1 - 11, y1 + 14, 7, 2, '#F2EDE4');
    } else if (L.i === 4) {                 // 마스크
      const top = ey + 7;
      box(x0 + 2, top + 2, 4, 2, '#C9CCD6'); box(x1 - 6, top + 2, 4, 2, '#C9CCD6');
      box(x0 + 6, top - 1, x1 - x0 - 12, y1 - top - 1, '#8C90A0'); box(x0 + 7, top, x1 - x0 - 14, y1 - top - 3, '#F4F5F8');
      box(x0 + 9, top + 4, x1 - x0 - 18, 2, '#D6D9E2');
    } else if (L.i === 5) {                 // 리본 (머리 오른쪽 위)
      const bx = x1 - 4, by = y0 - 12;
      box(bx - 10, by - 1, 22, 13, '#3A0E1E');
      box(bx - 9, by, 8, 11, '#FF6FA0'); box(bx + 3, by, 8, 11, '#FF6FA0');
      box(bx - 1, by + 3, 4, 5, '#D63C78'); box(bx - 7, by + 2, 3, 3, '#FFB8D2');
    } else if (L.i === 6) {                 // 볼터치
      box(lx - 7, ly + 6, 7, 3, 'rgba(255,105,130,.75)'); box(rx + 1, ry + 6, 7, 3, 'rgba(255,105,130,.75)');
    }
  }

  const cache = {};
  // 꾸민 캐릭터 한 장(120×120 PNG 주소). 그림이 아직 안 불러와졌으면 '' 를 주고, 불러오면 onReady 로 다시 그린다.
  function url(L) {
    L = norm(L);
    const key = L.a + '.' + L.c + '.' + L.i;
    if (cache[key]) return cache[key];
    if (!ready) return '';
    const c = document.createElement('canvas'); c.width = 120; c.height = 120;
    const g = c.getContext('2d'); const out = g.createImageData(120, 120);
    const [, hue, sm, vm] = COLORS[L.c];
    for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) {
      const si = (y * 960 + L.a * 120 + x) * 4, di = (y * 120 + x) * 4;
      let r = base.data[si], gg = base.data[si + 1], b = base.data[si + 2];
      if (L.c && mask.data[si + 3]) {
        const [h, s, v] = toHsv(r / 255, gg / 255, b / 255);
        const [R, G, B] = toRgb(hue == null ? h : hue, hue == null ? 0 : Math.min(1, Math.max(s, 0.45) * sm), Math.min(1, v * vm));
        r = R * 255; gg = G * 255; b = B * 255;
      }
      out.data[di] = r; out.data[di + 1] = gg; out.data[di + 2] = b; out.data[di + 3] = base.data[si + 3];
    }
    g.putImageData(out, 0, 0);
    drawItem(g, L);
    return (cache[key] = c.toDataURL());
  }
  const onReady = (f) => { if (ready) f(); else waits.push(f); };
  const random = () => ({ a: Math.floor(Math.random() * 8), c: Math.floor(Math.random() * COLORS.length), i: Math.floor(Math.random() * ITEMS.length) });

  // 내 캐릭터는 이 브라우저에만 저장 (한 번 정하면 다음에도 그대로)
  const KEY = 'makcha-look';
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v === 'object' ? norm(v) : null; } catch (e) { return null; } };
  const save = (L) => { try { localStorage.setItem(KEY, JSON.stringify(norm(L))); } catch (e) { /* 저장이 막힌 브라우저면 이번 방문에만 */ } };

  return { ANIMALS, COLORS, ITEMS, norm, name, url, onReady, random, load, save };
})();
