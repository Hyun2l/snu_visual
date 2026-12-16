// 앱과 도입부가 같은 타일과 좌표 변환을 사용한다.
const Mega = (() => {
  const base = 'megamap/tiles/v1/';
  const original = new URLSearchParams(location.search).get('map') === 'B';
  const cache = new Map();
  let layers = [], size, matrix, frame;
  function refresh() {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      document.querySelectorAll('mega-map').forEach(el => el.paint());
    });
  }
  function tile(layer, z, x, y) {
    const key = x + '_' + y;
    if (layer.empty[z].has(key)) return null;
    const path = layer.id + '/' + z + '/' + key + '.webp';
    let img = cache.get(path);
    if (!img) {
      img = new Image();
      img.onload = refresh;
      img.src = base + path;
    }
    cache.delete(path);
    cache.set(path, img);
    if (cache.size > 240) cache.delete(cache.keys().next().value);
    return img.naturalWidth ? img : null;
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

  function draw(ctx, w, h, scale, ox, oy) {
    if (!matrix) return;
    const transform = new DOMMatrix().translate(ox, oy).scale(scale).multiply(matrix);
    const inv = transform.inverse();
    const corners = [[0,0],[w,0],[0,h],[w,h]].map(([x,y]) => inv.transformPoint({x,y}));
    const last = layers[0].levels.length - 1;
    const z = Math.max(0, Math.min(last, last + Math.ceil(Math.log2(transform.a))));
    ctx.save();
    // 미세한 기울기는 전체 지도에 한 번 적용한다.
    ctx.translate(transform.e, transform.f);
    ctx.transform(1, transform.b/transform.a, transform.c/transform.d, 1, 0, 0);
    ctx.imageSmoothingEnabled = transform.a < 1;
    for (const l of layers) {
      const lv = l.levels[z], fx = lv.w/l.w, fy = lv.h/l.h;
      const [dx,dy] = l.off;
      const xs = corners.map(c => Math.floor((c.x-dx)*fx/size));
      const ys = corners.map(c => Math.floor((c.y-dy)*fy/size));
      const preview = tile(l, 0, 0, 0);
      for (let y=Math.max(0,Math.min(...ys)); y<=Math.min(lv.rows-1,Math.max(...ys)); y++) {
        for (let x=Math.max(0,Math.min(...xs)); x<=Math.min(lv.cols-1,Math.max(...xs)); x++) {
          if (l.empty[z].has(x+'_'+y)) continue;
          const img = tile(l,z,x,y);
          if (!img && !preview) continue;
          const x0=x*size, y0=y*size, x1=Math.min(x0+size,lv.w), y1=Math.min(y0+size,lv.h);
          // 같은 경계를 한 번 반올림해 타일 사이에 실금이 생기지 않게 한다.
          const X = t => Math.round(transform.a*(dx+t/fx));
          const Y = t => Math.round(transform.d*(dy+t/fy));
          const dest = [X(x0),Y(y0),X(x1)-X(x0),Y(y1)-Y(y0)];
          if (img) ctx.drawImage(img,0,0,x1-x0,y1-y0,...dest);
          else {
            const a=preview.width/lv.w, b=preview.height/lv.h;
            ctx.drawImage(preview,x0*a,y0*b,(x1-x0)*a,(y1-y0)*b,...dest);
          }
        }
      }
    }
    ctx.restore();
  }

  // SVG와 같은 화면 영역에 캔버스를 놓고 카메라가 움직일 때만 다시 그린다.
  customElements.define('mega-map', class extends HTMLElement {
    constructor() {
      super();
      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'display:block;width:100%;height:100%';
      this.attachShadow({mode:'open'}).append(this.canvas);
      this.resize = new ResizeObserver(refresh);
      this.camera = new MutationObserver(refresh);
    }
    connectedCallback() {
      this.resize.observe(this);
      queueMicrotask(() => {
        if (this.isConnected) this.camera.observe(this.nextElementSibling, {attributes:true, attributeFilter:['viewBox','preserveAspectRatio']});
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
      const d = Math.min(devicePixelRatio, replay ? 1.25 : innerWidth<=600 ? 1.5 : 2);
      const ratio = replay ? this.clientWidth / rect.width : 1;
      const cv = this.canvas;
      const w = Math.round(this.clientWidth*d), h = Math.round(this.clientHeight*d);
      if (cv.width !== w) cv.width = w;
      if (cv.height !== h) cv.height = h;
      const ctx = cv.getContext('2d');
      ctx.clearRect(0,0,w,h);
      const k = ratio*d;
      draw(ctx,w,h,m.a*k,(m.e-rect.left)*k,(m.f-rect.top)*k);
    }
  });
  return {draw, original, html:'<mega-map aria-hidden="true" style="position:absolute;inset:0;pointer-events:none"></mega-map>'};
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
