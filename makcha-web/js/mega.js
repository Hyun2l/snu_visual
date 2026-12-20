// 앱과 도입부가 같은 타일과 좌표 변환을 사용한다.
const Mega = (() => {
  const base = 'megamap/tiles/v1/';
  const original = new URLSearchParams(location.search).get('map') === 'B';
  const cache = new Map();
  let layers = [], size, matrix, frame, revision = 0;
  function refresh() {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      document.querySelectorAll('mega-map').forEach(el => el.paint());
    });
  }
  // 타일은 받자마자 ImageBitmap(미리 풀어 둔 그림)으로 바꿔 둔다.
  // <img> 를 그대로 그리면 다시 그릴 때마다 webp 를 새로 풀어 한 장에 약 4ms, 화면 하나에 0.2초가 걸려 드래그 중 잔상이 남았다
  function tile(layer, z, x, y) {
    const key = x + '_' + y;
    if (layer.empty[z].has(key)) return null;
    const path = layer.id + '/' + z + '/' + key + '.webp';
    let e = cache.get(path);
    if (!e || (e.failed && Date.now()-e.failed > 5000)) {
      e = {bm: null};
      const img = new Image();
      img.onload = () => createImageBitmap(img).then(b => { e.bm = b; layer.rev = ++revision; refresh(); }, () => { e.bm = img; layer.rev = ++revision; refresh(); });
      img.decoding = 'async';
      img.fetchPriority = z === 0 || layer.id === '01' || layer.id === '02' ? 'high' : 'auto';
      img.onerror = () => { e.failed = Date.now(); };
      img.src = base + path;
    }
    cache.delete(path);
    cache.set(path, e);
    if (cache.size > 240) cache.delete(cache.keys().next().value);
    return e.bm;
  }
  // 새로 불러오지 않고, 이미 받아 둔 그림만 꺼낸다
  function peek(layer, z, x, y) {
    const e = cache.get(layer.id + '/' + z + '/' + x + '_' + y + '.webp');
    return e ? e.bm : null;
  }
  fetch(base + 'tiles.json').then(r => r.json()).then(m => {
    size = m.tile;
    const {lat0, lon0, lon_span, lat_span} = m.geo;
    const [x,y] = MAP.proj(lat0, lon0);
    const [u,v] = MAP.proj(lat0, lon0 + lon_span);
    const [p,q] = MAP.proj(lat0 - lat_span, lon0);
    matrix = new DOMMatrix([(u-x)/m.width, (v-y)/m.width, (p-x)/m.height, (q-y)/m.height, x, y]);
    layers = m.layers.filter(l => l.show && (original || l.id !== '05'));
    for (const l of layers) {
      l.empty = l.levels.map(level => new Set(level.empty));
      tile(l, 0, 0, 0);
    }
    refresh();
  });

  // soft: 한 단계 거친 타일로 그리기 (빠르게 움직이는 도입부). 돌려주는 값 = 아직 안 온 타일 수
  function draw(ctx, w, h, scale, ox, oy, only, soft = 0) {
    if (!matrix) return 1;
    let missing = 0;
    const transform = new DOMMatrix().translate(ox, oy).scale(scale).multiply(matrix);
    const inv = transform.inverse();
    const corners = [[0,0],[w,0],[0,h],[w,h]].map(([x,y]) => inv.transformPoint({x,y}));
    const last = layers[0].levels.length - 1;
    const z = Math.max(0, Math.min(last, last + Math.round(Math.log2(transform.a) - soft)));
    if (ctx) {
      ctx.save();
      // 미세한 기울기는 전체 지도에 한 번 적용한다.
      ctx.translate(transform.e, transform.f);
      ctx.transform(1, transform.b/transform.a, transform.c/transform.d, 1, 0, 0);
      ctx.imageSmoothingEnabled = transform.a < 1;
    }
    for (const l of layers) {
      if (only && !only.includes(l.id)) continue;
      const lv = l.levels[z], fx = lv.w/l.w, fy = lv.h/l.h;
      const [dx,dy] = l.off;
      const xs = corners.map(c => Math.floor((c.x-dx)*fx/size));
      const ys = corners.map(c => Math.floor((c.y-dy)*fy/size));
      const preview = tile(l, 0, 0, 0);
      for (let y=Math.max(0,Math.min(...ys)); y<=Math.min(lv.rows-1,Math.max(...ys)); y++) {
        for (let x=Math.max(0,Math.min(...xs)); x<=Math.min(lv.cols-1,Math.max(...xs)); x++) {
          if (l.empty[z].has(x+'_'+y)) continue;
          const img = tile(l,z,x,y);
          if (!img) missing++;
          if (!ctx) continue;
          if (!img && !preview) continue;
          const x0=x*size, y0=y*size, x1=Math.min(x0+size,lv.w), y1=Math.min(y0+size,lv.h);
          // 같은 경계를 한 번 반올림해 타일 사이에 실금이 생기지 않게 한다.
          const X = t => Math.round(transform.a*(dx+t/fx));
          const Y = t => Math.round(transform.d*(dy+t/fy));
          const dest = [X(x0),Y(y0),X(x1)-X(x0),Y(y1)-Y(y0)];
          if (img) { ctx.drawImage(img,0,0,x1-x0,y1-y0,...dest); continue; }
          // 아직 안 온 타일은 이미 받아 둔 한두 단계 거친 타일로 채운다 (가장 흐린 0단계로 깜빡이지 않게)
          let up = null;
          for (let zz = z - 1; zz >= 1 && !up; zz--) {
            const u = l.levels[zz], s = u.w / lv.w, t = u.h / lv.h;
            const X = Math.floor(x0 * s / size), Y = Math.floor(y0 * t / size), im = peek(l, zz, X, Y);
            if (im) up = [im, x0 * s - X * size, y0 * t - Y * size, (x1 - x0) * s, (y1 - y0) * t];
          }
          if (up) ctx.drawImage(up[0], up[1], up[2], up[3], up[4], ...dest);
          else {
            const a=preview.width/lv.w, b=preview.height/lv.h;
            ctx.drawImage(preview,x0*a,y0*b,(x1-x0)*a,(y1-y0)*b,...dest);
          }
        }
      }
    }
    ctx?.restore();
    return missing;
  }

  // SVG와 같은 화면 영역에 캔버스를 놓고 카메라가 움직일 때만 다시 그린다.
  customElements.define('mega-map', class extends HTMLElement {
    constructor() {
      super();
      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'display:block;width:100%;height:100%';
      this.attachShadow({mode:'open'}).append(this.canvas);
      this.resize = new ResizeObserver(refresh);
      this.camera = new MutationObserver(changes => {
        // 노선 밖의 열차·글자 변경으로 배경 타일을 다시 그리지 않는다.
        if (changes.some(c => c.target === this.nextElementSibling ||
          c.target.classList?.contains('litmask') ||
          [...c.addedNodes,...c.removedNodes].some(n => n.matches?.('.litmask') || n.querySelector?.('.litmask')))) this.paint();
      });
    }
    connectedCallback() {
      this.resize.observe(this);
      queueMicrotask(() => {
        // 카메라(viewBox)나 켜진 구간(마스크)이 바뀌면 다음 프레임을 기다리지 않고 같은 프레임에 바로 그린다.
        // rAF 로 미루면 SVG 는 이미 옮겨졌는데 타일은 한 프레임 늦게 따라와 드래그 중 노드·노선이 어긋나 보였다
        if (this.isConnected) this.camera.observe(this.nextElementSibling, {attributes:true, subtree:true, childList:true, attributeFilter:['viewBox','preserveAspectRatio','d','data-dim']});
      });
      this.mode = new MutationObserver(refresh);
      this.mode.observe(this.parentElement, {attributes:true, attributeFilter:['class']});
      refresh();
    }
    disconnectedCallback() { this.resize.disconnect(); this.camera.disconnect(); this.mode.disconnect(); }
    paint() {
      const svg = this.nextElementSibling;
      const m = svg.getScreenCTM();
      if (!m || !this.clientWidth) return;
      const rect = svg.getBoundingClientRect();
      // 자동 확대는 부모가 담당한다. 화면 변환을 타일에 두 번 적용하지 않는다.
      const replay = this.parentElement.classList.contains('replay-camera');
      const d = Math.min(devicePixelRatio, 2);
      const ratio = replay ? this.clientWidth / rect.width : 1;
      const cv = this.canvas;
      const w = Math.round(this.clientWidth*d), h = Math.round(this.clientHeight*d);
      if (cv.width !== w) cv.width = w;
      if (cv.height !== h) cv.height = h;
      const ctx = cv.getContext('2d');

      const k = ratio*d, sc = m.a*k, ox = (m.e-rect.left)*k, oy = (m.f-rect.top)*k;
      const only = this.getAttribute('layers'), ids = only && only.split(',');
      const mask = ids?.includes('02') ? svg.querySelector('.litmask') : null;
      // 같은 카메라에서 시계와 노선만 변할 때는 바뀌지 않은 지도 층을 다시 그리지 않는다.
      const version = layers.reduce((n,l) => !ids || ids.includes(l.id) ? Math.max(n,l.rev || 0) : n,0);
      const key = [version,w,h,sc.toFixed(5),ox.toFixed(2),oy.toFixed(2),only,mask?.getAttribute('data-dim'),mask?.getAttribute('d')].join('|');
      if (this.paintKey === key) return;
      this.paintKey = key;
      ctx.clearRect(0,0,w,h);
      if (!mask) { draw(ctx,w,h,sc,ox,oy,ids); return; }
      // 노선 층(02)은 통째로 흐리게 그리고, 마스크 선(켜진 구간)이 지나는 곳만 원래 밝기로 한 번 더 그린다
      draw(ctx,w,h,sc,ox,oy,ids.filter(i => i !== '02'));
      ctx.globalAlpha = +mask.getAttribute('data-dim') || .22;
      draw(ctx,w,h,sc,ox,oy,['02']);
      ctx.globalAlpha = 1;
      const dd = mask.getAttribute('d');
      if (!dd) return;
      const off = this.off || (this.off = document.createElement('canvas'));
      if (off.width !== w) off.width = w;
      if (off.height !== h) off.height = h;
      const o = off.getContext('2d');
      o.resetTransform();
      o.globalCompositeOperation = 'source-over';
      o.clearRect(0,0,w,h);
      // 타일을 먼저 다 그리고, 마스크 선으로 한 번에 잘라 낸다 (source-in 으로 타일을 나중에 그리면 타일 한 장마다 나머지가 지워진다)
      draw(o,w,h,sc,ox,oy,['02']);
      o.globalCompositeOperation = 'destination-in';
      o.setTransform(sc,0,0,sc,ox,oy);
      o.lineWidth = +mask.getAttribute('stroke-width') || 2; o.lineCap = o.lineJoin = 'round';
      o.stroke(new Path2D(dd));
      ctx.drawImage(off,0,0);
    }
  });
  // 한강 중앙 기준. 세로 화면에서도 남쪽 여백 없이 같은 범위를 미리 받는다.
  const river = MAP.proj(37.518, 126.974);
  function riverScale(w,h) {
    const south = MAP.proj(37.42,127.195)[1];
    return Math.max(w/876,h/753,h/(2*(south-river[1]-3)),w/(2*(river[0]-MAP.proj(37.71,126.755)[0]-3)));
  }
  function warmRiver() {
    const d = Math.min(devicePixelRatio,2), s = riverScale(innerWidth,innerHeight)*d;
    const w = innerWidth*d, h = innerHeight*d;
    draw(null,w,h,s,w/2-river[0]*s,h/2-river[1]*s);
  }
  const tag = ids => '<mega-map' + (ids ? ' layers="' + ids + '"' : '') + ' aria-hidden="true" style="position:absolute;inset:0;pointer-events:none"></mega-map>';
  // 아래(배경·노선)와 위(랜드마크·지명)로 나눠 그 사이에 노선 불빛 SVG 를 끼운다
  return {draw, river, riverScale, warmRiver, get revision() { return revision; }, original, html:tag(), lower:tag('01,02'), upper:tag('03,04,05,06')};
})();

// 배경과 같은 변환으로 선로를 투영한다. 시간표·경로 탐색의 역 좌표는 그대로 둔다.
const Rails = (() => {
  const project = ([x,y]) => MAP.proj(37.71-y*0.29/12875, 126.755+x*0.44/15530)
    .map(v => +v.toFixed(4));
  const points = MAP.st.map((st,i) => TRACKS.points[i] ? project(TRACKS.points[i]) : st.slice(1,3));
  const ids = new Map(MAP.st.map((st,i) => [st.slice(1,3).join(), i]));
  const lines = new Map(MAP.lines.map(l => [l.id, l.name]));
  const paths = new Map();
  for (const [key,coords] of Object.entries(TRACKS.edges)) {
    const [name,a,b] = key.split(':');
    const path = coords.map(project);
    paths.set(key,path);
    paths.set(name+':'+b+':'+a,path.slice().reverse());
  }
  const svg = pts => 'M'+pts.map(p => p.join(' ')).join('L');
  const segments = new Map(), reveal = new Map();
  for (const l of MAP.lines) for (const s of l.s) {
    const a = ids.get(s.slice(0,2).join()), b = ids.get(s.slice(2,4).join());
    const path = paths.get(l.name+':'+a+':'+b) || [points[a],points[b]];
    const d = svg(path);
    segments.set(s,{path,d});
    const old = [s.slice(0,2),s.slice(2,4)];
    reveal.set(svg(old),d);
    reveal.set(svg(old.reverse()),svg(path.slice().reverse()));
  }
  function route(legs) {
    const pts = [];
    for (const g of legs) {
      const name = lines.get(g[0]);
      g[7].forEach((b,i) => {
        if (!i) return;
        const a = g[7][i-1];
        const part = paths.get(name+':'+a+':'+b) || [points[a],points[b]];
        pts.push(...part);
      });
    }
    return pts.length ? svg(pts) : '';
  }
  return {points, segments, reveal, route};
})();
