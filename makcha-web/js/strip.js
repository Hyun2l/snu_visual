// 승강장 접근 띠 계산 (그리기는 app.js 의 approachHtml).
// 지도 선분을 이어 노선의 역 순서를 다시 만들고, 실시간 열차가 내가 탈 방향으로 오는지 판단한다.
// 판단 방법: 2호선 순환선은 서울시 API 의 updnLine(0 내선 = 시계 방향)과 지도에서 시계 방향이 어느 쪽인지로,
// 나머지 노선은 열차 행선지가 띠의 어느 쪽에 더 가까운지로. 둘 다 안 되면 0(모름)을 돌려준다.
(function () {
  const key = (x, y) => (+x).toFixed(1) + ',' + (+y).toFixed(1);
  const memo = {};

  // 노선 하나의 역 이웃. exact 면 id 가 정확히 같은 선만(2호선 본선), 아니면 지선(2a, 2b)까지 합친다.
  // 선분 끝점 중 역이 아닌 꺾인 점은 지나쳐서 다음 역까지 잇는다.
  function adjOf(MAP, id, exact) {
    const mk = id + (exact ? '=' : '*');
    if (memo[mk]) return memo[mk];
    const stAt = {}; MAP.st.forEach((q, i) => { stAt[key(q[1], q[2])] = i; });
    const g = {};
    const link = (a, b) => { (g[a] = g[a] || new Set()).add(b); (g[b] = g[b] || new Set()).add(a); };
    MAP.lines.filter((l) => (exact ? String(l.id) === id : String(l.id).replace(/[ab]$/, '') === id))
      .forEach((l) => l.s.forEach((q) => link(key(q[0], q[1]), key(q[2], q[3]))));
    const adj = {};
    Object.keys(g).forEach((k) => {
      if (stAt[k] == null) return;
      const out = new Set(), seen = new Set([k]), todo = [...g[k]];
      while (todo.length) { const p = todo.pop(); if (seen.has(p)) continue; seen.add(p); if (stAt[p] != null) out.add(stAt[p]); else todo.push(...g[p]); }
      adj[stAt[k]] = [...out];
    });
    return (memo[mk] = adj);
  }

  // 띠에 놓을 역: 내 역 앞(열차가 오는 쪽) n개 + 내 역 + 다음 역. g 는 경로 한 구간 [노선, 탑승역, …, 역 목록]
  function strip(MAP, g, n) {
    const id = String(g[0]).replace(/[ab]$/, ''), M = g[1], next = g[7][1];
    const adj = adjOf(MAP, id, false), up = [];
    let cur = M, prev = next;
    for (let k = 0; k < n; k++) {
      const c = (adj[cur] || []).filter((x) => x !== prev && !up.includes(x) && x !== M);
      if (!c.length) break;
      prev = cur; cur = c[0]; up.unshift(cur);
    }
    return { id, sts: up.concat([M, next]), me: up.length, cw: ringCW(MAP, id, M, next) };
  }

  // 순환선이면 '내 역 → 다음 역' 쪽으로 한 바퀴 돌아 그 방향이 화면에서 시계 방향인지(true/false), 순환선이 아니면 null
  function ringCW(MAP, id, M, next) {
    const adj = adjOf(MAP, id, true);
    if (!adj[M] || !adj[next]) return null;
    const path = [M]; let prev = M, cur = next;
    for (let k = 0; k < 500 && cur !== M; k++) {
      path.push(cur);
      const c = (adj[cur] || []).filter((x) => x !== prev);
      if (!c.length) return null;   // 끝이 있는 노선
      prev = cur; cur = c[0];
    }
    if (cur !== M) return null;
    let a = 0;
    path.forEach((i, k) => { const p = MAP.st[i], q = MAP.st[path[(k + 1) % path.length]]; a += p[1] * q[2] - q[1] * p[2]; });
    return a > 0;   // 화면 좌표(y 가 아래로 커짐)에서 양수면 시계 방향
  }

  // 역 사이 거리(정거장 수)
  function dist(adj, from, to) {
    if (from === to) return 0;
    const seen = new Set([from]); let ring = [from];
    for (let d = 1; ring.length && d < 200; d++) {
      const nx = [];
      for (const a of ring) for (const b of adj[a] || []) { if (b === to) return d; if (!seen.has(b)) { seen.add(b); nx.push(b); } }
      ring = nx;
    }
    return Infinity;
  }

  // 열차 t({ st, dest, dir })가 띠의 오른쪽(내가 탈 방향)으로 가면 1, 반대면 -1, 모르면 0. idx 는 역 이름 → 역 번호
  function heading(MAP, sp, t, idx) {
    const i = sp.sts.indexOf(idx(t.st));
    if (i < 0) return 0;
    if (sp.cw != null && (t.dir === '0' || t.dir === '1')) return ((t.dir === '0') === sp.cw) ? 1 : -1;
    const d = idx(t.dest);
    if (d < 0) return 0;
    const adj = adjOf(MAP, sp.id, false);
    const L = i > 0 ? sp.sts[i - 1] : null, R = i < sp.sts.length - 1 ? sp.sts[i + 1] : null;
    const dl = L == null ? Infinity : dist(adj, L, d), dr = R == null ? Infinity : dist(adj, R, d);
    return dr < dl ? 1 : dl < dr ? -1 : 0;
  }

  // 띠 위 자리(역 칸 번호, 소수). 서울시 API trainSttus: 0 진입, 1 도착, 2 출발, 3 전역 출발
  const OFF = { 0: -0.2, 1: 0, 2: 0.3, 3: -0.55 };
  function pos(sp, t, idx) {
    const i = sp.sts.indexOf(idx(t.st));
    return i < 0 ? null : i + (OFF[t.status] != null ? OFF[t.status] : 0);
  }

  const api = { adjOf, strip, heading, pos };
  if (typeof window !== 'undefined') window.MAKCHA_STRIP = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
