
// 막지노선 · 화면 로직
// 시안(makcha_web_sian.dc.html)의 상태·계산을 그대로 옮기고, 화면은 render.js 로 그린다.
(function () {
  const { ev, esc, patch } = window.UI;

  // ---------- 상수 ----------
  let NOW = MAP.now || 205; // 지금 = 00:25 (21:00 기준 분). 발표용으로 고정, js/geo.js. 🚇 지금 모드를 켜면 실제 시각으로 바뀜
  const DUR = 15000;    // 21:00 → 지금, 인트로 약 15초 (노선이 많이 꺼지는 시각은 천천히, clockOf)
  const ALARMS = [30, 20, 10, 5];   // 막차 몇 분 전에 알려 줄지 고를 수 있는 시각 (기본은 네 번 모두)
  const W = MAP.w, H = MAP.h;
  const ST = MAP.st, ORIG = MAP.orig;
  const HOME = ST[ORIG][0]; // 낙성대 전용 쉼터·채팅 자료의 기준
  // 도입부와 같은 탭에서만 가까운 역을 받아 온다. 예시 위치와 실제 확인을 구분한다.
  function readNearest() {
    try {
      const saved = JSON.parse(sessionStorage.getItem('makcha-nearest'));
      const age = Date.now() - saved?.at;
      if (age >= 0 && age < 30 * 60 * 1000) {
        const index = ST.findIndex(st => st[0] === saved.name);
        if (index >= 0) return {index, label:saved.approx ? '대략적 위치' : '내 위치 근처'};
      }
      sessionStorage.removeItem('makcha-nearest');
    } catch {}
    return {index:ORIG, label:'예시 출발역'};
  }
  const detected = readNearest();
  const START = detected.index;
  const startName = ST[START][0];
  const shortLabel = detected.label === '예시 출발역' ? '예시' : '근처';
  const startChoice = [detected.label + ' · ' + startName, START];
  let ON = startName;            // 경로의 출발역 이름. 출발역을 바꾸면 build() 가 바꿔 준다
  let FROMPT = Rails.points[START];
  const NLINE = new Set(MAP.lines.map((l) => l.name)).size; // 지도에 있는 지하철 노선 수

  const MAX_ZOOM = 24;
  // 휠 확대 빠르기: 굴린 양에 비례해서 확대한다. 마우스 휠 한 칸(약 100)이면 약 1.15배.
  // 트랙패드는 한 번 쓸 때 이벤트가 수십 번 와서, 이벤트마다 같은 배율을 곱하면 너무 빨라진다
  const WHEEL_SPEED = 0.0014;   // 줄이면 더 천천히
  const PINCH_SPEED = 0.01;    // 트랙패드 두 손가락 벌리기(ctrl+휠로 들어옴)
  const WHEEL_STEP_MAX = 1.15; // 이벤트 한 번에 이보다 크게는 안 바뀐다
  const IMG = { city: 'img/city-hd.png', ext: 'img/city-ext.png', // ext: 서울 밖(경기·인천)까지 넓힌 바닥 그림
    h1: 'img/head1.png', h2: 'img/head2.png', s1: 'img/sprite1.png', s2: 'img/sprite2.png', r2: 'img/room2.png', r1: 'img/room1.png', pf: 'img/platform.mp4', pfp: 'img/platform.png', lg: 'img/lounge.mp4', lgp: 'img/lounge.png', lt: 'img/lasttrain.mp4', ltp: 'img/lasttrain.png', dw: 'img/dawn.mp4', dwp: 'img/dawn.png', t1: 'img/sprite1-t.png', t2: 'img/sprite2-t.png', ex: 'img/exit.png' }; // t: 배경을 뺀 걷는 캐릭터용
  const EX = '<span class="ex">예시</span>';
  // GTX-A·용인에버라인·인천2호선: 원래 막차 00:00 추정 → 실제 평일 막차로 (js/raillast.js, PR #20). 구간은 양 끝 역 중 늦은 막차까지 켜 둠
  if (typeof window.RAILLAST === 'object') {
    const at = {}; ST.forEach((q, i) => { at[q[1].toFixed(1) + ',' + q[2].toFixed(1)] = i; });
    MAP.lines.forEach((l) => {
      const r = window.RAILLAST[l.id]; if (!r || l.src !== 'EST') return;
      const v = (i) => (i != null && r[ST[i][0]] != null ? r[ST[i][0]] : null);
      let ok = 0;
      l.s.forEach((g) => { const a = v(at[g[0].toFixed(1) + ',' + g[1].toFixed(1)]), b = v(at[g[2].toFixed(1) + ',' + g[3].toFixed(1)]); if (a != null || b != null) { g[4] = Math.max(a == null ? -1e9 : a, b == null ? -1e9 : b); ok++; } });
      if (ok) l.src = ok === l.s.length ? 'REAL' : 'REAL+EST';
    });
    // 역 막차: 이 노선만 지나는 역은 실제 값으로, 다른 노선과 겹치는 역은 더 늦은 쪽으로
    ST.forEach((q, i) => { const ls = (MAP.stLines[i] || []).filter((id) => window.RAILLAST[id] && window.RAILLAST[id][q[0]] != null); if (!ls.length) return; const t = Math.max.apply(null, ls.map((id) => window.RAILLAST[id][q[0]])); const only = (MAP.stLines[i] || []).every((id) => /^(GA|EV|I2)$/.test(id)); MAP.stOff[i] = only ? t : Math.max(MAP.stOff[i], t); });
  }
  // 1~8호선 밖 노선 막차: KRIC 공개 파일(js/rail.js). 노선 전체 모양과 새 역은 js/geo.js가 이미 MAP에 합쳐 둠
  if (typeof RAIL === 'object') {
    const at = {}; ST.forEach((q) => { at[q[1].toFixed(1) + ',' + q[2].toFixed(1)] = q[0]; });
    MAP.lines.forEach((l) => {
      const r = RAIL[l.id]; if (!r || l.real) return;
      let ok = 0;
      l.s.forEach((g) => { const a = at[g[0].toFixed(1) + ',' + g[1].toFixed(1)], b = at[g[2].toFixed(1) + ',' + g[3].toFixed(1)]; const v = a && b ? r.seg[[a, b].sort().join('|')] : null; if (v != null) { g[4] = v; ok++; } });
      if (ok === l.s.length) { l.real = 1; l.src = 'KRIC'; }
    });
    Object.keys(RAIL).forEach((k) => RAIL[k].st.forEach((e) => { if (e.i == null) return; const t = Math.max(e.a ? e.a[0] : -1e9, e.b ? e.b[0] : -1e9); if (t > MAP.stOff[e.i]) MAP.stOff[e.i] = t; }));
  }

  // ---------- 요일별 지도 막차 (구간 g[4], 역 MAP.stOff) ----------
  // 위에서 정한 값(팀 자료·KRIC 평일)을 평일 값으로 두고, 주말은 '평일 값 + (주말 시간표 막차 − 평일 시간표 막차)'로 옮긴다.
  // 시간표로 평일 막차를 다시 뽑아 보면 지금 값과 거의 같아서(구간 중앙값 0분) 차이만 더하면 평일 화면은 그대로다.
  // 시간표에 밤 열차가 없는 구간·역(용인에버라인·인천2호선·GTX-A 등)은 평일 값을 그대로 둔다
  const OFFWK = { seg: MAP.lines.map((l) => l.s.map((g) => g[4])), st: Array.from(MAP.stOff) };
  const OFFS = { wk: OFFWK };
  let offDay = 'wk';
  function lastOf(trips) {
    const seg = new Map(), st = new Float64Array(ST.length).fill(-1e9);
    trips.forEach((tr) => {
      if (tr[2].every((t) => t === tr[2][0])) return;
      for (let k = 0; k < tr[1].length - 1; k++) {
        const a = tr[1][k], b = tr[1][k + 1], key = Math.min(a, b) + '|' + Math.max(a, b);
        seg.set(key, Math.max(seg.has(key) ? seg.get(key) : -1e9, tr[2][k]));
        st[a] = Math.max(st[a], tr[2][k]); st[b] = Math.max(st[b], tr[2][k + 1]);
      }
    });
    return { seg, st };
  }
  function offsOf(day) {
    if (OFFS[day]) return OFFS[day];
    const W = lastOf(TTof('wk').trips), E = lastOf(TTof(day).trips);
    const seg = MAP.lines.map((l, li) => l.s.map((g, si) => {
      const [a, b] = SEGEND[li][si], wk = OFFWK.seg[li][si];
      if (a == null || b == null) return wk;
      const key = Math.min(a, b) + '|' + Math.max(a, b);
      return W.seg.has(key) && E.seg.has(key) ? wk + E.seg.get(key) - W.seg.get(key) : wk;
    }));
    const st = OFFWK.st.map((wk, i) => (W.st[i] > -1e8 && E.st[i] > -1e8 ? wk + E.st[i] - W.st[i] : wk));
    return (OFFS[day] = { seg, st });
  }
  // 그리기 전에 고른 요일 값으로 바꿔 둔다 (요일이 바뀔 때만)
  function syncDay() {
    const day = DAY(); if (day === offDay) return;
    const o = offsOf(day);
    MAP.lines.forEach((l, li) => l.s.forEach((g, si) => { g[4] = o.seg[li][si]; }));
    o.st.forEach((v, i) => { MAP.stOff[i] = v; });
    busSync(day);
    offDay = day;
  }

  const SEG = s => Rails.segments.get(s).d;
  const PL = (pts) => (pts.length ? 'M' + pts.map((p) => p[0] + ' ' + p[1]).join('L') : '');
  const CLOCK = (t) => { const m = 21 * 60 + Math.round(t); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0'); };
  // 흘러가는 시계: 숫자마다 폭이 같은 칸에 넣어, 1 처럼 좁은 숫자로 바뀌어도 시계가 좌우로 흔들리지 않는다 (css .dg)
  const BOXED = (txt) => txt.replace(/[\d\u2007]/g, '<span class="dg">$&</span>');
  const CLOCKBOX = (t) => '<span class="clockbox" role="img" aria-label="' + CLOCK(t) + '">' + BOXED(CLOCK(t)) + '</span>';
  const pad3 = (n) => BOXED(String(n).padStart(3, '\u2007'));   // 세 자리보다 짧아지면 빈 칸으로 채워 폭을 지킨다
  // '00:30' → 21:00부터 지난 분 (210). 정오 전 시각은 다음 날로 본다
  const TM = (hm) => { const [h, m] = hm.split(':').map(Number); return (h < 12 ? h + 24 : h) * 60 + m - 21 * 60; };
  const homeLabel = '<span class="home-icon" aria-hidden="true">🏠</span> 노원';
  // N버스가 지도에서 켜지는 시각 = 공개 시간표의 첫차 (공항버스는 저녁 첫 출발)
  const NB = typeof NBUS === 'object' ? NBUS : {};
  MAP.nb.forEach((b) => { const r = NB[b.no]; if (!r) return; b.on = r.air ? Math.min.apply(null, r.toAir.concat(r.toCity).map((x) => TM(x.departure))) : TM(r.f); });
  // 지금 시각(t) 기준 이 노선의 다음 버스: 공항버스는 실제 출발표, 시내버스는 첫차와 배차간격의 짧은 쪽으로 어림
  function nbNext(no, t) {
    const r = NB[no]; if (!r) return null;
    if (r.air) { const d = r.toCity.map((x) => TM(x.departure)).filter((v) => v >= t)[0]; return d == null ? null : { t: d, exact: true }; }
    const f = TM(r.f), l = TM(r.l), hw = parseInt(r.hw, 10) || 30;
    if (t <= f) return { t: f, exact: false };
    if (t > l) return null;
    return { t: f + Math.ceil((t - f) / hw) * hw, exact: false };
  }
  const TOM = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); let v = h * 60 + m - 21 * 60; if (v < -120) v += 1440; return v; };
  const WON = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  // 남은 시간을 칸 고정으로: 숫자마다 같은 폭(.dg), 분은 늘 두 칸이라 시간이 줄어도 글자가 좌우로 밀리지 않는다
  const durBox = (m) => { m = Math.max(0, Math.round(m)); const mm = BOXED(String(m % 60).padStart(2, '\u2007')); return '<span class="clockbox">' + (m >= 60 ? BOXED(String(Math.floor(m / 60))) + '시간 ' + mm + '분' : mm + '분') + '</span>'; };
  const dur = (m) => { m = Math.max(0, Math.round(m)); return m >= 60 ? Math.floor(m / 60) + '시간 ' + (m % 60) + '분' : m + '분'; };
  const LINE = {};
  MAP.lines.forEach((l) => { const k = l.id.replace(/[ab]$/, ''); if (!LINE[k]) LINE[k] = l; });
  // 끊긴 노선을 덮는 어두운 선 굵기(지도 단위). 배경 타일의 노선 굵기(약 0.7~0.8)보다 조금 넓게 덮어야 가운데 검은 줄이 생기지 않는다
  // 역 노드: cover=true 면 배경 타일의 노드를 덮는 어두운 모양, 아니면 위에 새로 그리는 흰 노드
  const nodeSvg = (i, cover) => {
    const [x, y] = Rails.points[i];
    if (XSQ[i]) { const a = cover ? 2.1 : 1.45; return '<rect x="' + (x - a / 2).toFixed(2) + '" y="' + (y - a / 2).toFixed(2) + '" width="' + a + '" height="' + a + '"' + (cover ? '' : ' fill="#fff" stroke="#111214" stroke-width=".11"') + '></rect>'; }
    return '<circle cx="' + x + '" cy="' + y + '" r="' + (cover ? .42 : .27) + '"' + (cover ? '' : ' fill="#fff" stroke="#111214" stroke-width=".1"') + '></circle>';
  };
  let LEGS = null, LEGS_D = null, LEGS_ST = null;   // 지금 경로를 노선별로 나눈 조각 (색칠용)
  const LC = (id) => (LINE[String(id).replace(/[ab]$/, '')] || { c: '#9A9993' }).c;
  const LN = (id) => (LINE[String(id).replace(/[ab]$/, '')] || { name: id }).name;
  const SHORT = { AR: '공항', KJ: '경의', SB: '수인', DX: '신분당', UI: '우이', SL: '신림', WS: '서해', GC: '경춘', GG: '경강', GL: '김포골드', UJ: '의정부', EV: '에버라인', I1: '인천1', I2: '인천2', GA: 'GTX-A' };
  const chip = (id) => { const k = String(id).replace(/[ab]$/, ''); const light = ['9', 'KJ', 'SB', 'UI', 'WS', 'UJ', 'EV'].indexOf(k) >= 0; const num = !SHORT[k]; return { n: SHORT[k] || k, style: 'display: inline-flex; align-items: center; justify-content: center; height: 20px; ' + (num ? 'width: 20px; padding: 0; border-radius: 50%;' : 'padding: 0 8px; border-radius: 999px;') + ' font-size: 11px; font-weight: 700; color: ' + (light ? '#111214' : '#F3F1E7') + '; background: ' + LC(k) }; };
  const NCHIP = { n: 'N버스', style: 'display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 11px; font-weight: 700; color: var(--fg-soft); background: var(--line-2)' };
  const chipHtml = (c) => '<span style="' + c.style + '">' + esc(c.n) + '</span>';
  // 역 이름 검색 (출발·도착 창과 '꺼지는 내 지도' 출발역 칸이 같이 씀): 초성만 치면 초성으로, 앞쪽에서 맞는 짧은 이름부터
  const hitOf = (n, q) => (/^[ㄱ-ㅎ]+$/.test(q) ? choOf(n) : n).indexOf(q);
  const findSt = (q, skip, max) => (q ? ST.map((x, i) => [x[0], i]).filter(([n, i]) => i !== skip && hitOf(n, q) >= 0).sort((a, b) => (hitOf(a[0], q) - hitOf(b[0], q)) || a[0].length - b[0].length).slice(0, max) : []);
  const splitHit = (n, q) => { const at = hitOf(n, q); return at < 0 ? { pre: n, hit: '', post: '' } : { pre: n.slice(0, at), hit: n.slice(at, at + q.length), post: n.slice(at + q.length) }; };
  const IDX = (name) => ST.findIndex((s) => s[0] === name);
  // 막차도 N버스도 없는 역 (js/gaps.js, 300m 기준 75역): [지도 역 번호, 호선, 가장 가까운 N버스, 500m 안에도 없음]
  const GAP = (window.GAPS || []).map((g) => [IDX(g[0]), g[1], g[2], g[3]]).filter((g) => g[0] >= 0);
  const NOWON = IDX('노원');
  // 최근 고른 도착역 3개를 이 브라우저에 기억한다 (집인 노원은 따로 버튼이 있어 빼고)
  const RKEY = 'makcha.recent';
  let RECENT = (() => { try { return (JSON.parse(localStorage.getItem(RKEY) || '[]') || []).map(IDX).filter((i) => i >= 0); } catch (e) { return []; } })();
  const remember = (i) => { if (i === NOWON) return; RECENT = [i].concat(RECENT.filter((x) => x !== i)).slice(0, 3); try { localStorage.setItem(RKEY, JSON.stringify(RECENT.map((x) => ST[x][0]))); } catch (e) { /* 저장이 막힌 브라우저면 이번 방문에만 */ } };
  const STEPS = [[0, 50], [50, 110], [110, NOW]];
  const CAP = [
    ['밤 9시, 서울은 아직 환해요', '지하철 ' + NLINE + '개 노선 · ' + ST.length + '개 역 · 버스 노선이 꺼지는 시각'],
    ['22:00, 버스부터 꺼져요', HOME + ' 경유 시내버스 ' + MAP.buses.length + '개 노선 · 꺼지는 시각: ' + (window.BUSLAST ? '12/13(일) 실제 막차' + (window.BUSLAST_WK ? '' : ' (평일도 일요일 값)') : '추정')],
    ['막차가 가까울수록 시계가 느려져요', '지금 시각까지 재생'],
    ['지금 ' + CLOCK(NOW) + ', ' + startName + '에서 아직 갈 수 있는 길', '내 위치부터 운행 중인 노선이 퍼져요'],
  ];
  const N2 = ['노란 배낭', '연두 목도리', '파란 목도리', '코랄 후드', '보라 배낭', '민트 목도리', '보라 후드', '크림 후드'];
  const C2 = ['#C2C1BB', '#E2E1DB', '#C2C1BB', '#C2C1BB', '#C2C1BB', '#E2E1DB', '#C2C1BB', '#E2E1DB'];
  const N1 = ['노란 토끼', '검은 고양이', '주황 여우', '갈색 곰', '갈색 강아지', '펭귄', '초록 개구리', '크림 후드'];
  const C1 = ['#C2C1BB', '#C2C1BB', '#C2C1BB', '#9A9993', '#C2C1BB', '#E2E1DB', '#C2C1BB', '#E2E1DB'];
  // 대합실 사람들: 모두 승강장 캐릭터(동물 옷, js/looks.js)로 통일. 0~7번은 채팅 예시의 말하는 사람과 같다.
  const NPCL = [{ a: 0 }, { a: 1, i: 1 }, { a: 2 }, { a: 3, i: 3 }, { a: 4, c: 5 }, { a: 5, i: 6 }, { a: 6, c: 3 }, { a: 7, c: 2, i: 5 }];
  const NPCN = NPCL.map((L) => LOOKS.name(L, false));
  const colOf = (L) => { L = LOOKS.norm(L); return L.c ? LOOKS.COLORS[L.c][4] : C1[L.a]; };
  const face = (L, size) => 'width: ' + size + 'px; height: ' + size + 'px; flex: none; border-radius: 8px; background-color: #28292D; background-image: url(' + LOOKS.url(L) + '); background-size: 190%; background-position: 50% 30%; background-repeat: no-repeat; image-rendering: pixelated';
  const body = (L, size) => 'width: ' + size + 'px; height: ' + size + 'px; flex: none; border-radius: 8px; background-color: #28292D; background-image: url(' + LOOKS.url(L) + '); background-size: contain; background-position: center; background-repeat: no-repeat; image-rendering: pixelated';
  // 대합실 공간 세 곳. 내 캐릭터는 한 번에 한 곳에만 있고, 블랙홀로 옮겨 다닌다.
  const SPACES = { '1': '승강장', '2': '룸', '3': '출구 앞' };
  // 공간마다 블랙홀 자리(바닥 위 %): [가는 곳, x, y]
  const PORTALS = { '1': [['2', 22, 79], ['3', 52, 75]], '2': [['1', 14, 77], ['3', 86, 77]], '3': [['1', 18, 80], ['2', 58, 71]] };
  // 안전 알림 (대합실 모두에게, 급하면 112·119)
  const ALERTS = [['odd', '이상한 사람 있어요', ''], ['danger', '위험한 사람 있어요', '112'], ['down', '사람 쓰러졌어요', '119'], ['help', '도와주세요!', '112']];
  const STAT = { wait: ['기다림', '#C2C1BB', 'rgba(194,193,187,.16)'], ride: ['탔어요', '#C2C1BB', 'rgba(194,193,187,.14)'], miss: ['놓쳤어요', '#FF7A66', 'rgba(255,138,122,.14)'], run: ['달리는 중', '#F3F1E7', 'rgba(243,241,231,.15)'] };
  const pill = (k) => ({ label: STAT[k][0], style: 'display: inline-flex; align-items: center; height: 18px; padding: 0 7px; border-radius: 999px; font-size: 11px; color: ' + STAT[k][1] + '; background: ' + STAT[k][2] });
  const sprite = (url, i, size) => 'width: ' + size + 'px; height: ' + size + 'px; flex: none; border-radius: 8px; background-color: #28292D; background-image: url(' + url + '); background-size: 800% 100%; background-position: ' + (i * 100 / 7).toFixed(3) + '% 0; image-rendering: pixelated';
  const LABELS = Object.keys(MAP.labels).filter((n) => n !== '' + HOME + '');
  const nearest = (x, y) => { let b = 0, bd = 1e9; ST.forEach((s, i) => { const d = (s[1] - x) * (s[1] - x) + (s[2] - y) * (s[2] - y); if (d < bd) { bd = d; b = i; } }); return b; };
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const choOf = (str) => Array.from(str).map((c) => { const k = c.charCodeAt(0) - 0xAC00; return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : c; }).join('');
  const lerp = (a, b, f) => a + (b - a) * f;
  // 꺼지는 서울은 한강을 화면 가운데에 보여 주고, '어디까지 가세요?'를 누르면 출발역으로 날아간다
  const CTR = Mega.river;
  const CAM = [[0, { z: 1, cx: CTR[0], cy: CTR[1] }], [NOW - 30, { z: 1.1, cx: CTR[0], cy: CTR[1] }], [NOW, { z: 1.25, cx: CTR[0], cy: CTR[1] }]];
  const camAt = (t) => { for (let i = 1; i < CAM.length; i++) { if (t <= CAM[i][0]) { const [t0, a] = CAM[i - 1], [t1, b] = CAM[i]; const f = (t - t0) / (t1 - t0); const e = f * f * (3 - 2 * f); return { z: lerp(a.z, b.z, e), cx: lerp(a.cx, b.cx, e), cy: lerp(a.cy, b.cy, e) }; } } return CAM[CAM.length - 1][1]; };
  const DEFZ = { z: 1, cx: CTR[0], cy: CTR[1] };   // 첫 화면 지도는 한강 중심
  function pickCamera(from) {
    const [x,y] = Rails.points[from];
    const z = 2.4;
    const scale = Math.max(innerWidth/W,innerHeight/H)*z;
    // 선택 창 왼쪽에 출발역이 보이도록 한다. 좁은 화면에서는 역을 중앙에 둔다.
    return {z, cx:x+(innerWidth > 760 ? (innerWidth+440)/4/scale : 0), cy:y};
  }
  // 시내버스 막차: 추정(기점 22:40 출발·20km/h) 대신, 낙성대 정류소를 실제로 마지막에 지난 시각으로 (js/buslast.js, PR #18)
  // 요일별: BUSLAST 는 12/13(일) 실측이라 주말 자료. 평일 실측(window.BUSLAST_WK, 같은 모양)이 생기면 평일에 그걸 쓰고,
  // 없으면 평일에도 일요일 값을 보여 주며 '(일요일 기준)'이라고 적는다
  const BUSDAY = { we: window.BUSLAST || {}, wk: window.BUSLAST_WK || null };
  const BUS0 = MAP.buses.map((b) => ({ off: b.off, est: b.est }));
  function busSync(day) {
    MAP.buses.forEach((b, i) => {
      const src = day === 'wk' && BUSDAY.wk ? BUSDAY.wk : BUSDAY.we, r = src[b.name];
      if (r) { b.off = r[0]; b.est = 0; b.real = r[2] + ' · ' + r[1]; b.alt = day === 'wk' && !BUSDAY.wk; }
      else { b.off = BUS0[i].off; b.est = BUS0[i].est; b.alt = false; }
    });
  }
  busSync('wk');
  const BUS_REAL = MAP.buses.length > 0 && MAP.buses.every((b) => !b.est);
  // 머리줄 아래 흐르는 띠: 노선별 막차 (고른 요일, 평일은 팀 자료)
  const TICKS = {};
  const tickOf = (day) => TICKS[day] || (TICKS[day] = (() => { const seen = {}; MAP.lines.filter((l) => l.real).forEach((l) => { const off = Math.max.apply(null, l.s.map((q) => q[4])); if (!seen[l.name] || seen[l.name].off < off) seen[l.name] = { c: l.c, off }; }); return Object.keys(seen).map((n) => '<span style="display: inline-flex; align-items: center; gap: 8px; margin-right: 40px"><i style="width: 8px; height: 8px; background: ' + seen[n].c + '"></i>' + n + ' 막차 <b class="num" style="font-size: 18px; letter-spacing: 1px; color: #F3F1E7">' + CLOCK(seen[n].off) + '</b></span>').join('') +
    // 출발역을 지나는 시내버스 막차(추정)도 같은 띠에
    MAP.buses.slice().sort((a, b) => a.off - b.off).map((b) => '<span style="display: inline-flex; align-items: center; gap: 8px; margin-right: 40px"><i style="width: 8px; height: 8px; border-radius: 50%; background: ' + b.c + '"></i>' + b.name + '번 버스 막차' + (b.est ? '(추정)' : b.alt ? '(일요일 기준)' : '') + ' <b class="num" style="font-size: 18px; letter-spacing: 1px; color: #F3F1E7">' + CLOCK(b.off) + '</b></span>').join(''); })());
  const SCR = { home: ['01', '서울 막차 지도'], reach: ['02', '지금 갈 수 있는 역'], result: ['03', '내 막차'], detail: ['03-1', '지도 자세히'], near: ['04', '다른 역 막차'], first: ['05', '첫차 기다리기'], room: ['06', '대합실'], world: ['07', '다른 도시'], abroad: ['08', '해외도시 막차지도'], flow: ['09', '화면 흐름도'] };
  let navN = 0;

  // ---------- 상태 ----------
  let S = { alertOpen: false, picked: false, screen: 'home', phase: 'load', p: 0, t: 0, rs: 0, from: START, pickFor: 'dest', pickBack: 'result', qt: null, qplay: false, zq: null, dest: START === NOWON ? IDX('강남') : NOWON, q: '', sel: 0, pickMap: false, zh: DEFZ, zr: null, zd: null, zm: null, menu: false, sound: false, alarmOn: false, gaps: false, quiet: false, toast: '', toastOn: false, art: '1', where: '1', look: LOOKS.load(), lookTmp: null, tpN: 0, alertPick: '', char2: 2, char1: 0, picker: false, pickTmp: -1, tab: 'st', draft: '', mine: [{ st: 'run', text: '지금 개찰구 뛰는 중', time: CLOCK(NOW - -1) }], myStatus: 'run', popup: -1, hover: -1, mx: -1, my: -1, bub: 0, loadT: 0, ht: null, hplay: false, paused: false, zhTouched: false, sec: 0, react: '', liked: {}, help: false, degraded: false, coach: 0 };
  const mountAt = Date.now();
  let t0 = Date.now();
  let lookAsked = false, alertAt = 0;
  let drag = null, pinch = null, moved = false, coachSeen = false, holdAt = 0, reactAt = 0, myBubAt = 0, toastTimer = 0, ac = null, myBub = '';
  let queued = false;
  const root = document.getElementById('app');

  function setState(o) {
    if (o.from != null || o.dest != null) { S.liveTransfer = false; S.board = null; }
    if (o.from != null && o.from !== S.from) Object.assign(S, { zf:null, pf:null, pk:'all', placeAll:false });
    if (o.screen && o.screen !== S.screen) navN++;
    Object.assign(S, o); if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } }

  function beep(f) {
    if (!S.sound) return;
    try { const C = ac || (ac = new (window.AudioContext || window.webkitAudioContext)()); const o = C.createOscillator(), g = C.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.value = 0.04; o.connect(g); g.connect(C.destination); o.start(); g.gain.exponentialRampToValueAtTime(0.0001, C.currentTime + 0.25); o.stop(C.currentTime + 0.26); } catch (e) { /* 소리 없음 */ }
  }
  // 화면이 가리키는 지금 시각(21:00 기준 분, 초까지). 고정 시각이면 화면을 연 뒤 흐른 시간을 더하고,
  // 🚇 지금 모드면 실제 시계를 그대로 쓴다 (NOW 가 이미 30초마다 실제 시각으로 바뀌므로 흐른 시간을 또 더하면 안 됨)
  const curMin = () => {
    if (!nowOn) return NOW + (Date.now() - mountAt) / 60000;
    if (nowNote) return NOW;   // 막차 시간대 밖이면 가까운 끝 시각에 고정
    const d = new Date(); return (d.getHours() * 60 + d.getMinutes() - 1260 + 1440) % 1440 + d.getSeconds() / 60;
  };
  // 막차까지 남은 초: '탑승까지 ○분 ○초'(내 막차 화면)·탭 제목·알림이 모두 이 값을 쓴다
  const leftSec = (lv) => (lv - curMin()) * 60;
  // 막차 알림 소리: 직접 만든 세 음 차임 (도-미-솔 위로). 알림은 '소리 켜기'와 상관없이 울린다
  function chime() {
    try {
      const C = ac || (ac = new (window.AudioContext || window.webkitAudioContext)()); if (C.state === 'suspended') C.resume();
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { const o = C.createOscillator(), g = C.createGain(), t = C.currentTime + i * 0.22; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9); o.connect(g); g.connect(C.destination); o.start(t); o.stop(t + 0.95); });
    } catch (e) { /* 소리 없음 */ }
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]); } catch (e) { /* 진동 없음 */ }
  }
  // 1초마다: ① 브라우저 탭 제목에 막차까지 남은 시간 ② 알림이 켜져 있으면 고른 시각(30·20·10·5분 전)에 차임·진동·큰 알림
  const fired = {};
  setInterval(() => {
    let P = null; try { P = myPlan(S.dest); } catch (e) { P = null; }
    const has = !!(P && P.s && P.s.length), left = has ? leftSec(P.lv) : 0;
    const title = !has || S.phase === 'load' ? '막지노선' : left > 0 ? '⏳ ' + Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0') + ' · ' + ON + ' 막차 ' + P.ls : '🚫 막차 끊김 · ' + ON + ' ' + P.ls;
    if (document.title !== title) document.title = title;
    if (!S.alarmOn || !has) return;
    alarmPicked().forEach((m) => {
      const k = S.from + '>' + S.dest + ':' + P.lv + ':' + m;
      if (fired[k] || left > m * 60 || left <= (m - 1) * 60 - 30) return;   // 그 분이 된 순간에 한 번만 (페이지를 늦게 열면 이미 지난 알림은 건너뜀)
      fired[k] = 1; chime(); showToast('🔔 막차 ' + m + '분 전! ' + ON + ' ' + P.ls + ' 출발');
    });
  }, 1000);
  // 막차 알림 종: 12×12 도트 그림. DESIGN.md 1-4 '도트 그림은 그림의 색 그대로'에 따라 노랑(#F0C832, 1시 이후 버스 띠와 같은 값)
  const BELL = (() => {
    const g = ['.....##.....', '....####....', '...##++##...', '..##+#####..', '..##+#####..', '..########..', '..########..', '.##########.', '############', '............', '....####....', '.....##.....'];
    let r = '';
    g.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') r += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + (c === '+' ? '#FFF3C4' : '#F0C832') + '"/>'; }));
    return (px) => '<svg aria-hidden="true" viewBox="0 0 12 12" width="' + px + '" height="' + px + '" shape-rendering="crispEdges" style="flex: none; display: block">' + r + '</svg>';
  })();
  // 막차 알림에서 고른 시각 (칩을 눌러 켜고 끔). 아무것도 안 건드렸으면 네 번 모두
  function alarmPicked() { return ALARMS.filter((m) => !(S.alarmOff || {})[m]); }
  // 휴대폰 캘린더에 넣을 파일(.ics): 막차 출발 시각에 일정 하나 + 고른 시각마다 미리 알림.
  // 캘린더 앱이 알려 주므로 이 페이지를 닫아도 울린다. 날짜는 서울 기준 '오늘 밤' (새벽 4시 전이면 어젯밤)
  function makchaIcs(lv, title, place, note, mins) {
    const KST = 9 * 3600000, now = new Date(Date.now() + KST);
    const night = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (now.getUTCHours() < 4 ? 1 : 0), 21, 0) - KST;   // 오늘 밤 21:00 (서울)
    const start = new Date(night + Math.floor(lv) * 60000), end = new Date(start.getTime() + 5 * 60000);
    const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const t = (x) => String(x).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//makjinoseon//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
      'UID:makcha-' + start.getTime() + '@makjinoseon', 'DTSTAMP:' + z(new Date()), 'DTSTART:' + z(start), 'DTEND:' + z(end),
      'SUMMARY:' + t(title), 'LOCATION:' + t(place), 'DESCRIPTION:' + t(note)]
      .concat(...mins.map((m) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + t('막차 ' + m + '분 전 · ' + title), 'TRIGGER:-PT' + m + 'M', 'END:VALARM']))
      .concat(['END:VEVENT', 'END:VCALENDAR']).join('\r\n') + '\r\n';
  }
  function showToast(text) { clearTimeout(toastTimer); setState({ toast: text, toastOn: true }); toastTimer = setTimeout(() => setState({ toastOn: false }), 2800); }

  // 첫 화면 오른쪽 위 날짜: 페이지를 연 날의 서울 날짜 (예: 2026.12.22). 컴퓨터가 다른 나라 시간대여도 서울 기준
  const SEOUL_DATE = (() => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replace(/-/g, '.'); } catch (e) { const d = new Date(Date.now() + 9 * 3600000); return d.getUTCFullYear() + '.' + String(d.getUTCMonth() + 1).padStart(2, '0') + '.' + String(d.getUTCDate()).padStart(2, '0'); } })();
  // nowOn: '현재' 버튼으로 실제 시각을 따라가는 중 (지도 위 실시간 열차 점·띠의 실시간 열차는 이 모드에서만)
  let nowOn = false, nowNote = '';
  // 맨 위 시각 버튼: 누르면 21:00~02:00 시각 목록이 열리고, 스크롤해서 고르면 그 시각이 '지금'이 된다
  // '현재' 버튼: 실제 시각으로. 이 앱의 시간 축(21:00~02:00) 밖이면 가까운 끝으로 맞추고 알려 준다
  function realNow() {
    const d = new Date(), m = (d.getHours() * 60 + d.getMinutes() - 1260 + 1440) % 1440;
    if (m >= 1 && m <= 299) return [m, ''];
    if (m > 299 && m < 510) return [299, '운행 종료 · 01:59 기준'];
    return [1, '막차 전 · 21:01 기준'];
  }
  function goRealNow() {
    nowOn = true; const [t, note] = realNow(); NOW = t; nowNote = note;
    const o = { ht: null, hplay: false, qt: null, qplay: false, tOpen: false };
    if (S.phase === 'done' || S.phase === 'map' || S.phase === 'pick') o.t = NOW;
    setState(o); if (note) showToast(note);
  }
  setInterval(() => { if (nowOn && realNow()[0] !== NOW) goRealNow(); }, 30000);
  function setNow(t) {
    nowOn = false; NOW = t; nowNote = '';
    const o = { ht: null, hplay: false, qt: null, qplay: false, tOpen: false };
    if (S.phase === 'done' || S.phase === 'map' || S.phase === 'pick') o.t = NOW;
    setState(o);
  }
  // shown: 왼쪽 큰 시계가 지금 가리키는 시각. 맨 위 시계도 같은 값을 보여 줘서 두 시계가 함께 움직인다
  function timeMenu(shown) {
    if (shown == null) shown = NOW;
    let o = '<div style="position: relative">';
    o += '<div class="tgrp" role="group" aria-label="화면 시각"><button type="button" class="pillb"' + ev({ click: goRealNow }) + ' aria-pressed="' + nowOn + '" title="실제 시각으로">현재</button>' +
      '<button type="button" class="pillb"' + ev({ click: () => setState({ tOpen: !S.tOpen }) }) + ' aria-haspopup="listbox" aria-expanded="' + !!S.tOpen + '" title="시각 고르기">' + CLOCKBOX(shown) + '</button></div>';
    if (S.tOpen) {
      o += '<div id="tlist" role="listbox" aria-label="시각 고르기" class="scroll" style="position: absolute; top: 42px; left: 50%; transform: translateX(-50%); z-index: 60; width: 96px; max-height: 280px; overflow-y: auto; padding: 4px; border-radius: 8px; background: #111214; border: 1px solid #323338; box-shadow: 0 12px 30px rgba(0,0,0,.5)">';
      for (let t = 0; t <= 300; t += 5) {
        const on = t === Math.round(shown / 5) * 5;
        o += '<button type="button" role="option" aria-selected="' + on + '"' + (on ? ' data-on="1"' : '') + ev({ click: () => setNow(t) }) + ' class="num" style="display: block; width: 100%; height: 32px; border: 0; border-radius: 8px; font-size: 14px; cursor: pointer; color: ' + (on ? '#111214' : '#F3F1E7') + '; background: ' + (on ? '#F3F1E7' : 'transparent') + '">' + CLOCK(t) + '</button>';
      }
      o += '</div>';
    }
    return o + '</div>';
  }
  // 실시간 열차 점: 역 이름 → 지도 좌표 (처음 쓸 때 만든다. geo.js 가 넓힌 역까지 포함)
  let STXY = null;
  // 다 찍으면 300대가 넘어 지도가 어지럽다 → 내 경로 위(그 노선, 그 역들)에 있는 열차 + 어느 노선이든 막차만
  function shownTrains() {
    const LT = window.MAKCHA_TRAINS; if (!nowOn || !LT || !LT.on) return [];   // 띠는 늘 켜 두고, 지도 위 열차 점은 '지금' 모드에서만
    const on = new Set();
    (myPlan(S.dest).s || []).forEach((g) => { const l = String(g[0]).replace(/[ab]$/, ''); g[7].forEach((k) => on.add(l + ':' + ST[k][0])); });
    return LT.trains.filter((t) => t.last || on.has(t.line + ':' + t.st));
  }
  function liveTrainsSvg(vbW) {
    const list = shownTrains();
    if (!list.length) return '';
    if (!STXY) { STXY = {}; ST.forEach((q,i) => { STXY[q[0]] = Rails.points[i]; }); }
    const r = Math.max(1.6, vbW / 240);
    return '<g data-k="live" aria-hidden="true">' + list.map((t) => {
      const p = STXY[t.st]; if (!p) return '';
      const off = (t.dir === '0' ? -1 : 1) * r * 1.4, x = (p[0] + off).toFixed(1), y = (p[1] - off * 0.6).toFixed(1);
      return t.last
        ? '<circle class="pulse" cx="' + x + '" cy="' + y + '" r="' + (r * 1.6).toFixed(2) + '" fill="#F3F1E7" filter="url(#glowy)"></circle>'
        : '<circle cx="' + x + '" cy="' + y + '" r="' + r.toFixed(2) + '" fill="' + LC(t.line) + '" stroke="#F3F1E7" stroke-width="0.8" vector-effect="non-scaling-stroke"></circle>';
    }).join('') + '</g>';
  }
  // 승강장 접근 띠: 맨 위 띠 자리에 내가 탈 역과 그 앞 역들, 그 사이를 내 쪽으로 오는 실시간 열차 (역 안 전광판처럼). 계산은 strip.js
  // 18×9 픽셀 열차: 회색 차체, 검은 창, 아래 노선 색 띠, 오른쪽 앞코
  const TRAIN = (c) => '<svg width="18" height="9" viewBox="0 0 18 9" shape-rendering="crispEdges" aria-hidden="true"><rect x="0" y="1" width="16" height="7" fill="#D6D4CB"/><rect x="16" y="2" width="1" height="6" fill="#D6D4CB"/><rect x="17" y="4" width="1" height="4" fill="#D6D4CB"/><rect x="2" y="2" width="2" height="2" fill="#111214"/><rect x="6" y="2" width="2" height="2" fill="#111214"/><rect x="10" y="2" width="2" height="2" fill="#111214"/><rect x="14" y="2" width="2" height="2" fill="#111214"/><rect x="0" y="5" width="18" height="2" fill="' + c + '"/><rect x="2" y="8" width="2" height="1" fill="#111214"/><rect x="12" y="8" width="2" height="1" fill="#111214"/></svg>';
  // 내 역으로 오는 실시간 열차 (가까운 순). eta = 내 역까지 남은 분 (추정). 띠와 승강장 그림이 같이 쓴다
  // shortcut: 역 사이를 2분으로 어림한다. 정확히 하려면 시간표의 역간 소요 시간을 붙일 것
  const MIN_PER_ST = 2;
  function incoming(sp, id) {
    const LT = window.MAKCHA_TRAINS, SP = window.MAKCHA_STRIP;
    if (!LT || !LT.updated || !SP) return [];
    return LT.trains.filter((t) => t.line === id && SP.heading(MAP, sp, t, IDX) === 1)
      .map((t) => ({ t, p: SP.pos(sp, t, IDX) })).filter((q) => q.p != null && q.p >= -0.6 && q.p <= sp.me)
      .map((q) => ({ t: q.t, p: q.p, eta: Math.max(0, Math.round((sp.me - q.p) * MIN_PER_ST)) })).sort((a, b) => b.p - a.p);
  }
  const etaText = (q) => q.eta > 0 ? '약 ' + q.eta + '분' : q.t.status === '1' ? '도착' : '곧';
  const clockIn = (m) => { const d = new Date(Date.now() + m * 60000); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  // 이 노선의 첫차 (21:00부터 분, 음수 = 그날 아침). 노선 시간표에 없으면 역의 가장 이른 첫차
  const firstOn = (id) => { const r = (((window.FIRSTS || {})[firstDay()] || {})[S.from] || []).find((q) => q[0] === id), f = r ? null : firstOf(); return r ? r[1] : f ? f.t : null; };
  // 시간표 B: 경로 첫 구간과 같은 방향(다음 역이 같은)으로 내 역을 떠나는 열차 시각, 막차까지만 (21:00부터 분, 이른 순)
  // shortcut: 막차보다 이른 열차는 모두 목적지에 닿는다고 본다 (짧게 끊기는 열차도 포함), 틀리면 열차별로 myPlan 을 돌릴 것
  function departures(g) {
    const out = new Set();
    for (const [l, ss, ts] of TTof(DAY()).trips) {
      if (l !== g[0] || ts.every((t) => t === ts[0])) continue;
      const i = ss.indexOf(g[1]);
      if (i >= 0 && ss[i + 1] === g[7][1] && ts[i] <= g[8]) out.add(ts[i]);
    }
    return [...out].sort((a, b) => a - b);
  }
  // 시간표로 띠 위 열차 놓기: 화면 시각(now)에 이 구간을 달리는 열차를 앞뒤 역 출발 시각 비율로 놓는다.
  // 경로 방향(내 역 다음 역이 같은)으로 가는 열차만. inc = 아직 내 역에 안 온 열차, eta = 내 역 출발까지 남은 분 (시간표 그대로)
  function ttTrains(sp, g, now) {
    const out = [], me = sp.sts[sp.me];
    TTof(DAY()).trips.forEach(([l, ss, ts], ti) => {
      if (l !== g[0] || ts.every((t) => t === ts[0])) return;
      const m = ss.indexOf(me);
      if (m < 0 || ss[m + 1] !== g[7][1]) return;
      for (let k = 0; k < ss.length - 1; k++) {
        if (!(ts[k] <= now && now < ts[k + 1])) continue;
        const a = sp.sts.indexOf(ss[k]), b = sp.sts.indexOf(ss[k + 1]);
        if (a < 0 || b < 0) return;
        out.push({ t: { no: 'tt' + ti, st: ST[ss[k]][0], dest: ST[ss[ss.length - 1]][0], status: '0', last: ts[m] === g[8] },
          p: a + (b - a) * (now - ts[k]) / (ts[k + 1] - ts[k]), inc: k < m, eta: Math.max(0, Math.round(ts[m] - now)) });
        return;
      }
    });
    return out.sort((x, y) => y.p - x.p);
  }
  function approachHtml(legs) {
    const SP = window.MAKCHA_STRIP, LT = window.MAKCHA_TRAINS;
    // 실시간 서버에서 제공하는 구간만 표시한다. 환승 구간은 출발역과 구별한다.
    const g = SP && legs.find(q => /^[1-8][ab]?$/.test(q[0]) && q[7]?.length >= 2);
    const liveButton = '<button type="button" class="aband-b"' + ev({ click: () => { const T = window.MAKCHA_TRAINS; if (T) T.setOn(true); } }) + '>실시간 열차 보기</button>';
    // 경로 첫 노선이 미지원이어도 같은 출발역의 다른 노선은 양방향으로 확인한다.
    const nearby = [];
    if (SP && (!g || g !== legs[0])) {
      for (const line of ['1','2','3','4','5','6','7','8']) {
        const adj = SP.adjOf(MAP,line,false)[S.from];
        if (adj?.length) nearby.push({line, stations:[S.from,...adj]});
      }
    }
    const switchView = nearby.length && g
      ? '<button type="button" class="aband-b"' + ev({click:()=>setState({liveTransfer:!S.liveTransfer})}) + '>' +
        (S.liveTransfer ? '출발역' : '환승역') + ' ↔</button>' : '';
    if (nearby.length && (!S.liveTransfer || !g)) {
      const scope = nearby.map(q => q.line).join('·') + '호선';
      const trains = LT?.trains.filter(t => nearby.some(q => q.line === t.line && q.stations.includes(IDX(t.st)))) || [];
      const info = trains.sort((a,b) => Number(b.st === ON) - Number(a.st === ON)).map(t => {
        const dest = (t.dest || '').replace(/(종착|행)$/, '');
        return t.st + ' ' + (['진입','도착','출발','전역 출발'][t.status] || '') + (dest ? ' · ' + dest + '행' : '');
      });
      const status = !LT?.on ? liveButton : LT.failed ? '연결 실패' : !LT.updated ? '불러오는 중…'
        : '<span class="near-trains" title="' + esc(info.join(' · ')) + '">' + esc(info.slice(0,innerWidth <= 620 ? 1 : 2).join('  /  ') || '인근 열차 없음') + '</span>';
      return '<div class="aband live-summary"><b>' + esc(ON) + ' 주변 ' + scope + '</b>' +
        '<span class="aband-t">양방향 · 경로 외 노선</span>' + status + switchView + '</div>';
    }
    if (!g) {
      const status = !LT?.on ? liveButton : LT.failed ? '연결 실패' : !LT.updated ? '불러오는 중…'
        : '1~8호선 운행 중 ' + LT.trains.length + '대';
      return '<div class="aband live-summary"><span>' + esc(ON) + ' · ' +
        (legs.length ? '이 경로는 실시간 미지원' : '경로 정보 없음') + '</span>' +
        (!LT?.on ? '1~8호선 ' : '') + status + '</div>';
    }
    const id = String(g[0]).replace(/[ab]$/, '');
    const transfer = g !== legs[0];
    const sp = SP.strip(MAP, g, 4), n = sp.sts.length, c = LC(id);
    const x = (p) => (8 + p * 84 / (n - 1)).toFixed(2) + '%';
    let o = '<div class="aband">' + (transfer ? '<b>환승</b>' : '') + '<span class="aband-t">' + esc(g[3]) + '행</span><div class="aband-track">';
    o += '<i style="left: ' + x(0) + '; right: ' + (100 - parseFloat(x(n - 1))).toFixed(2) + '%; background: ' + c + '"></i>';
    o += sp.sts.map((k, i) => '<span class="aband-st' + (i === sp.me ? ' me' : '') + '" style="left: ' + x(i) + '; --c: ' + c + '">' + esc(ST[k][0]) + '</span>').join('');
    // 실시간은 '지금 이 순간'만 알려 줘서, 고른 시각(예: 23:45)에는 시간표로 그 시각의 열차 위치를 만든다
    const live = nowOn && LT && LT.updated && !LT.failed && LT.trains.some((t) => t.line === id);
    const list = live ? LT.trains.filter((t) => t.line === id && SP.heading(MAP, sp, t, IDX) === 1)
      .map((t) => ({ t, p: SP.pos(sp, t, IDX) })).filter((q) => q.p != null && q.p >= -0.6 && q.p <= n - 1) : ttTrains(sp, g, curMin());
    const inc = transfer ? [] : live ? incoming(sp, id) : list.filter((q) => q.inc), first = inc[0] && inc[0].t;
    o += list.map(({ t, p }) => {
      const q = inc.find((a) => a.t === t), dim = first && t !== first;   // 이번 열차만 밝게, 그다음·지나간 열차는 흐리게
      return '<span class="aband-tr' + (dim ? ' dim' : '') + (live ? '' : ' tt') + '" data-k="tr-' + esc(t.no || t.st) + '" title="' + esc(t.dest || '') + '행' + (t.last ? ' 막차' : '') + '" style="left: ' + x(p) + '">' + TRAIN(c) +
        (q ? '<em>' + etaText(q) + '</em>' : '') + (t.last ? '<b>막차</b>' : '') + '</span>';
    }).join('');
    const stamp = live ? String(LT.updated.getHours()).padStart(2, '0') + ':' + String(LT.updated.getMinutes()).padStart(2, '0') + ' 실시간' : '시간표';
    const note = '<span class="aband-n">' + (!list.length ? '열차 없음 · ' + stamp : first && first.last ? '<b class="aband-miss">이번이 막차</b> · ' + stamp
      : inc[1] ? '<b class="aband-miss">놓치면 +' + Math.max(1, inc[1].eta - inc[0].eta) + '분</b> · ' + stamp : stamp) + '</span>';
    return o + '</div>' + note + switchView + '</div>';
  }
  // 첫 화면(index.html)의 '내 막차 찾기'로 오면 인트로를 건너뛰고 바로 목적지 창을 연다
  if (location.hash === '#result') Object.assign(S, { picked: true, screen: 'result', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 내 막차 (확인용)
  if (location.hash === '#first') Object.assign(S, { screen: 'first', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 내 첫차 (확인용)
  if (location.hash === '#abroad') Object.assign(S, { screen: 'abroad', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 해외도시 막차지도
  if (location.hash === '#world') Object.assign(S, { screen: 'world', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 다른 도시 (확인용)
  if (location.hash === '#room') Object.assign(S, { screen: 'room', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 대합실 (확인용)
  if (location.hash === '#near') Object.assign(S, { screen: 'near', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 다른 역 막차 (확인용)
  if (location.hash === '#reach' || location.hash === '#radar') Object.assign(S, { screen: 'reach', rview: location.hash === '#radar' ? 'radar' : 'map', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 꺼지는 내 지도 · 레이더 (확인용)
  LOOKS.onReady(() => setState({}));   // 캐릭터 그림(img/chars.png)을 불러오면 다시 그림
  if (location.hash === '#pick') Object.assign(S, { phase: 'pick', p: 1, t: NOW, loadT: 1, q: '', sel: 0, zh: pickCamera(S.from), zhTouched: true });
  // ---------- 브라우저 뒤로·앞으로 ----------
  // 화면이 바뀔 때마다 기록을 하나씩 남긴다. 저절로 넘어가는 도입 재생은 따로 남기지 않고 다음 화면으로 바꿔치기한다
  let histKey = '', histJson = '';
  const INTRO = ['load', 'replay', 'reveal'];
  const viewKey = () => S.screen !== 'home' ? S.screen + (S.screen === 'world' ? ':' + (S.wview || 'cmp') : S.screen === 'reach' ? ':' + (S.rview || 'map') : '')
    : INTRO.includes(S.phase) ? 'intro' : S.phase === 'pick' ? 'pick' : 'map';
  function syncHistory() {
    const k = viewKey(), st = { mk: 1, k, screen: S.screen, wview: S.wview, rview: S.rview, from: S.from, dest: S.dest, picked: S.picked, pickMap: S.pickMap, pickFor: S.pickFor, pickBack: S.pickBack };
    const j = JSON.stringify(st); if (j === histJson) return;
    try { history[histKey && histKey !== 'intro' && histKey !== k ? 'pushState' : 'replaceState'](st, ''); } catch (e) { /* 기록을 못 남겨도 화면은 그대로 */ }
    histKey = k; histJson = j;
  }
  // 기록에 적힌 화면으로 돌아간다. 역 고르기 창은 지금 고른 출발·도착을 그대로 둔다
  function restoreView(st) {
    const shut = { menu: false, help: false, tOpen: false, redit: null, rq2: '', rOpen: false, rq: '', popup: -1, hplay: false, p: 1, t: NOW, loadT: 1 };
    histKey = st.k === 'intro' ? 'pick' : st.k;
    if (st.k === 'pick' || st.k === 'intro') { goPick(Object.assign(shut, { screen: 'home', pickMap: false, pickFor: st.pickFor || 'dest', pickBack: st.pickBack || 'result' })); return; }
    const o = Object.assign(shut, { screen: st.screen, from: st.from, dest: st.dest, picked: st.picked });
    o.wview = st.wview;   // 처음 보기(값 없음)로도 돌아가게 그대로 넣는다
    if (st.rview) o.rview = st.rview;
    if (st.k === 'map') enterMap(Object.assign(o, { pickMap: !!st.pickMap, pickFor: st.pickFor, pickBack: st.pickBack })); else setState(Object.assign(o, { phase: 'done' }));
  }
  window.addEventListener('popstate', (e) => { if (e.state && e.state.mk) restoreView(e.state); });
  // 담타처럼 다른 페이지에 갔다가 뒤로 왔을 때: 처음부터 재생하지 않고 보던 화면을 연다 (새로고침은 예전 그대로)
  const cameBack = (performance.getEntriesByType('navigation')[0] || {}).type === 'back_forward' && history.state && history.state.mk ? history.state : null;
  // 도착역 고르기를 열면서, 지금 보던 자리에서 선택한 출발역까지 0.9초 동안 날아간다
  function goPick(extra) {
    const a = S.screen === 'home' && S.phase === 'reveal' && !S.zhTouched
      ? insideMap(DEFZ) : S.zh || DEFZ;
    const t0p = performance.now(), PICKZ = pickCamera(S.from);
    setState(Object.assign({ phase: 'pick', q: '', sel: 0, zhTouched: true, zh: a }, extra || {}));
    const fly = (now) => {
      const f = Math.min(1, (now - t0p) / 900), e = 1 - Math.pow(1 - f, 3);
      setState({ zh: { z: a.z * Math.pow(PICKZ.z / a.z, e), cx: lerp(a.cx, PICKZ.cx, e), cy: lerp(a.cy, PICKZ.cy, e) } });
      if (f < 1 && S.phase === 'pick') requestAnimationFrame(fly);
    };
    requestAnimationFrame(fly);
  }
  function startReveal() { setState({ phase: 'reveal', p: 1, t: NOW, rs: Date.now(), zh: DEFZ }); beep(660); }
  function enterMap(extra) { const o = Object.assign({ phase: 'map' }, extra || {}); if (!coachSeen) { o.coach = 1; coachSeen = true; } setState(o); }
  // ---------- 요일별 시간표: 평일 js/conns.js, 주말(토·일·공휴일) js/conns_we.js ----------
  // 밤 운행은 시작한 날의 시간표를 따른다: 새벽 4시 전이면 전날 (금요일 밤 00:30 은 평일, 일요일 밤 00:30 은 주말)
  // 공휴일(대체공휴일 포함). 해마다 정부 발표로 늘려야 한다
  const HOLI = new Set([
    '2026-12-25',
    '2027-01-01', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-05', '2027-05-13', '2027-06-06',
    '2027-08-15', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-03', '2027-10-04', '2027-10-09', '2027-10-11', '2027-12-25', '2027-12-27',
  ]);
  const DAYNAME = { wk: '평일', we: '주말·공휴일' };
  function autoDay() {
    const d = new Date(); if (d.getHours() < 4) d.setDate(d.getDate() - 1);
    const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return d.getDay() === 0 || d.getDay() === 6 || HOLI.has(k) ? 'we' : 'wk';
  }
  const DAY = () => (S.day === 'wk' || S.day === 'we' ? S.day : autoDay());   // S.day: 사용자가 고른 요일 (없으면 오늘 날짜로)
  // 첫차는 '다음 날 아침' 시간표를 따른다 (금요일 밤 → 토요일 아침 = 주말, 일요일 밤 → 월요일 아침 = 평일).
  // 요일을 직접 고르면 그 요일 시간표로 본다
  function firstDay() {
    if (S.day === 'wk' || S.day === 'we') return S.day;
    const d = new Date(); if (d.getHours() >= 4) d.setDate(d.getDate() + 1);
    const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return d.getDay() === 0 || d.getDay() === 6 || HOLI.has(k) ? 'we' : 'wk';
  }
  // 역별 첫차는 방향별 경로가 아니라 각 노선에서 가장 일찍 출발하는 열차다.
  function firstOf() {
    const day = firstDay(), r = ((window.FIRSTS || {})[day] || {})[S.from];
    if (r && r.length) return { l: r[0][0], t: r[0][1], to: r[0][2], day };
    const extra = window.FIRST_EXTRA?.[ST[S.from][0]]?.[day];
    if (extra) return {l:extra[0], t:extra[1], to:extra[2], day};
    if (S.from !== ORIG || day !== 'wk') return null;
    const f = (MAP.first || [])[0];
    return f ? Object.assign({ day: 'wk' }, f) : null;
  }
  // 평일 / 주말·공휴일 고르기. 처음에는 오늘 날짜에 맞는 쪽이 자동으로 골라져 있다
  function dayToggle() {
    const cur = S.screen === 'first' ? firstDay() : DAY(), today = S.screen === 'first' ? null : autoDay();
    const b = (k) => '<button type="button"' + ev({ click: () => setState({ day: S.screen === 'first' ? k : k === today ? null : k }) }) + ' aria-pressed="' + (cur === k) + '" style="height: 28px; padding: 0 12px; border-radius: 999px; font-size: 12px; font-weight: 700; cursor: pointer; border: 1px solid ' + (cur === k ? '#F3F1E7' : '#28292D') + '; background: transparent; color: ' + (cur === k ? '#F3F1E7' : '#6E6D68') + '">' + DAYNAME[k] + '</button>';
    return '<div role="group" aria-label="시간표 요일" style="display: flex; gap: 6px; margin-top: 8px">' + b('wk') + b('we') + '</div>';
  }
  const TT = {};
  // 요일별 시간표 묶음: 열차 목록, 늦게 떠나는 순 연결, 꺼지는 지도용 배열, 계산 저장
  function TTof(day) {
    if (TT[day]) return TT[day];
    const trips = (day === 'we' ? (typeof CONNS_WE === 'object' ? CONNS_WE : null) : (typeof CONNS === 'object' ? CONNS : null)) || [];
    // 밤 열차 연결 [출발역, 도착역, 출발 시각, 도착 시각, 열차 번호] 을 늦게 떠나는 순으로
    const c = [];
    trips.forEach((tr, ti) => {
      // 모든 역 시각이 같은 열차(원본 빈 시각이 00:00 으로 들어간 1·4호선)는 순간이동처럼 계산돼 뺀다
      if (tr[2].every((t) => t === tr[2][0])) return;
      for (let k = 0; k < tr[1].length - 1; k++) c.push([tr[1][k], tr[1][k + 1], tr[2][k], tr[2][k + 1], ti]);
    });
    c.sort((a, b) => b[2] - a[2]);
    const n = c.length, f = { n, u: new Int32Array(n), v: new Int32Array(n), td: new Float64Array(n), ta: new Float64Array(n), tr: new Int32Array(n) };
    c.forEach((x, i) => { f.u[i] = x[0]; f.v[i] = x[1]; f.td[i] = x[2]; f.ta[i] = x[3]; f.tr[i] = x[4]; });
    return (TT[day] = { day, trips, CONN: c, CF: f, planMemo: {}, reachMemo: {} });
  }
  // 막차 경로: 어느 역에서 출발하든 그날 시간표로 그 자리에서 계산 (역마다 다른 환승 시간 XF 반영)
  // 평일에 conns.js 로 못 닿는 역(시각 없는 노선 등)만 낙성대 출발 미리 계산 자료(js/geo.js, 평일)로 대신한다
  const plan = (D, O) => {
    O = O == null ? S.from : O;
    const day = DAY(), p = planCSA(O, D, day), pre = O === ORIG ? MAP.plans[String(D)] : null;
    const result = !p.s?.length && day === 'wk' && pre ? pre : p;
    const direct = directNight(O,D);
    if (direct) return {...result, n:[[direct.no],-1], direct};
    return pre?.n ? {...result,n:pre.n} : result;
  };
  // 내 경로: 출발역 근처 역(S.board)을 골랐으면 출발역에서 그 역까지 걸어가서 타는 경로.
  // 출발역은 그대로 두고, 큰 시각(lv)은 '출발역에서 걸어 나서야 하는 시각' = 그 역 막차 − 걷는 시간.
  // 막차 끊긴 뒤 택시·N버스는 출발역 기준(base) 값을 그대로 쓴다. 그 역에서 못 가면 원래 경로로 돌아간다
  function myPlan(D) {
    const base = plan(D), B = S.board;
    if (B == null || B === S.from || B === D || !LATLON) return base;
    const p = plan(D, B);
    if (!p.s || !p.s.length) return base;
    const m = distM(S.from, B), min = walkMin(m * 1.3);
    const lv = Math.floor(p.lv) - min;   // 근처 역 목록과 같게, 1분 일찍 쪽으로 내림
    return Object.assign({}, p, { lv, ls: CLOCK(lv), km: base.km, tx: base.tx, tm: base.tm, n: base.n, direct: base.direct,
      walk: { at: B, m, min, bs: p.ls }, base });
  }
  // 역에서 직선 500m 안의 양방향 정류장을 모두 보존한다.
  const nightCache = new Map();
  function nightStops(i) {
    if (nightCache.has(i)) return nightCache.get(i);
    const stops = [];
    const [lat,lon] = LATLON[i];
    for (const [no,rows] of Object.entries(window.NIGHT_STOPS || {})) {
      rows.forEach(([seq,name,ars,y,x],j) => {
        const m = Math.round(Math.hypot((lat-y)*111200,(lon-x)*111200*Math.cos(lat*Math.PI/180)));
        if (m<=500) stops.push({no,seq,name,ars,m,j});
      });
    }
    nightCache.set(i,stops);
    return stops;
  }
  function directNight(o,d) {
    if (o===d || !LATLON) return null;
    let best;
    for (const a of nightStops(o)) for (const b of nightStops(d)) {
      if (a.no!==b.no || b.seq<=a.seq) continue;
      const rows = window.NIGHT_STOPS[a.no];
      // 반대 방향 승차 후 차고지를 거치는 우회 후보는 제외한다.
      if (b.j-a.j > rows.length/2) continue;
      const score = a.m+b.m+50*(b.j-a.j);
      if (!best || score<best.score) best={a,b,no:a.no,score};
    }
    return best;
  }
  // N버스 카드를 눌렀을 때 지도에 그릴 노선. 정류장 좌표(js/night-stops.js)를 차례로 이은 선이라 실제 도로와 조금 다를 수 있다
  const nbKey = () => S.from + '-' + S.dest;
  const nbOn = () => S.nbv === nbKey();
  function nbShape(P) {
    const pt = (r) => MAP.proj(r[3], r[4]), stops = window.NIGHT_STOPS || {};
    if (P.direct) {
      // 타는 정류장 → 내리는 정류장 구간만
      const { no, a, b } = P.direct, rows = stops[no].slice(a.j, b.j + 1), pts = rows.map(pt);
      return { nos: [no], count: rows.length - 1, pts, lines: [pts], a, b };
    }
    const lines = P.n ? P.n[0].map((no) => stops[no] ? stops[no].map(pt) : (MAP.nb.find((b) => b.no === no) || { p: [] }).p).filter((p) => p.length) : [];
    return lines.length ? { nos: P.n[0], pts: [].concat(...lines), lines } : null;
  }
  function nbToggle(P) {
    if (nbOn()) return setState({ nbv: null, zr: null });
    const g = nbShape(P);
    if (!g) return;
    setState({ nbv: nbKey(), zr: insideMap(boxOf([FROMPT, Rails.points[S.dest]].concat(g.pts))) });
    beep(660);
  }
  // 갈아타는 데 드는 분: 서울교통공사 환승 거리(js/xfer.js)를 보통 걸음 1.0m/s(분당 60m)로 걷고,
  // 계단·승강장 찾기·개찰 여유 3분을 더해 올림. 최소 5분. 자료 없는 역(코레일·민자 노선 환승)은 7분.
  // 한 역에 환승 통로가 여럿이면 가장 긴 것을 쓴다 (어느 노선끼리 갈아타든 넉넉하게)
  const XFER_MIN = 5, XFER_WALK = 60, XFER_PAD = 3, XFER_DEF = 7;
  const XF = (() => {
    const by = {};
    (window.XFERS || []).forEach(([n, , , m]) => { by[n] = Math.max(by[n] || 0, m); });
    return ST.map((q) => (by[q[0]] == null ? XFER_DEF : Math.max(XFER_MIN, Math.ceil(by[q[0]] / XFER_WALK + XFER_PAD))));
  })();
  // 꺼지는 내 지도: 출발역 O 에서 각 역까지 가장 늦게 출발해도 되는 시각 (21:00부터 분, 못 가면 -1e9)
  // 어느 출발역이든 그날 시간표로 역마다 역방향 CSA (약 0.1초), '내 막차' 화면과 같은 환승 시간 XF
  function reachOf(O) {
    const day = DAY(), T = TTof(day), CF = T.CF, reachMemo = T.reachMemo;
    if (reachMemo[O]) return reachMemo[O];
    const N = ST.length, out = new Float64Array(N).fill(-1e9);
    const Lt = new Float64Array(N), used = new Uint8Array(T.trips.length);
    for (let D = 0; D < N; D++) {
      if (D === O) continue;
      Lt.fill(-1e9); Lt[D] = 1e9; used.fill(0);
      for (let i = 0; i < CF.n; i++) {
        const v = CF.v[i], t = CF.tr[i];
        if (used[t] || Lt[v] >= CF.ta[i] + (v === D ? 0 : XF[v])) { used[t] = 1; const u = CF.u[i]; if (CF.td[i] > Lt[u]) Lt[u] = CF.td[i]; }
      }
      out[D] = Lt[O];
      // conns.js 로 못 닿는 역은 '내 막차' 화면과 같이 낙성대 미리 계산 자료로 대신
      if (out[D] < -1e8 && O === ORIG && day === 'wk') { const p = MAP.plans[String(D)]; if (p && p.s && p.s.length) out[D] = p.lv; }
    }
    out[O] = 1e9;   // 출발역은 늘 켜 둔다
    return (reachMemo[O] = out);
  }
  // 노선 구간의 양 끝 역 번호 (구간 좌표 = 역 좌표)
  const SEGEND = (() => {
    const at = {}; ST.forEach((q, i) => { at[q[1].toFixed(1) + ',' + q[2].toFixed(1)] = i; });
    return MAP.lines.map((l) => l.s.map((g) => [at[g[0].toFixed(1) + ',' + g[1].toFixed(1)], at[g[2].toFixed(1) + ',' + g[3].toFixed(1)]]));
  })();
  // 환승역(네모 노드): 같은 자리(1칸 안)에 모인 역들이 2개 노선 이상 지나면. 총신대입구·이수처럼 이름이 달라도 한 자리면 환승역
  const XSQ = (() => {
    const c = ST.map(() => new Set());
    MAP.lines.forEach((l, li) => SEGEND[li].forEach((e) => e.forEach((i) => i != null && c[i].add(l.name))));
    return ST.map((_, i) => { const [x, y] = Rails.points[i], u = new Set(); ST.forEach((_, j) => { const q = Rails.points[j]; if (Math.hypot(q[0] - x, q[1] - y) < 1) c[j].forEach((n) => u.add(n)); }); return u.size > 1; });
  })();
  // 역방향 CSA: 도착역 D 에 닿는 열차를 늦은 것부터 거꾸로 훑어서, 각 역에서 '가장 늦게 타도 되는 시각'을 구한다
  function planCSA(O, D, day) {
    const T = TTof(day || DAY()), CONN = T.CONN, CONNS = T.trips, planMemo = T.planMemo;
    const key = O + '>' + D;
    if (planMemo[key]) return planMemo[key];
    const km = LATLON ? Math.round(distM(O, D) / 1000 * 1.3 * 10) / 10 : 10;   // 길 거리는 직선의 1.3배로 어림 (build.py 와 같음)
    const out = { l: [], km, tx: Math.round((4900 + 1071 * km) / 100) * 100, tm: Math.round(2 * km + 5), src: 'KRIC', day: T.day };
    // 도착역이 같으면 훑은 결과가 같다: 마지막 도착역 것을 남겨 두고 출발역만 바꿔 쓴다 (출발역 근처 역 비교)
    if (!T.scan || T.scan.D !== D) {
      const Lt = new Float64Array(ST.length).fill(-1e9); Lt[D] = 1e9;
      const board = {}, exitAt = new Map();
      for (const c of CONN) {
        const [u, v, td, ta, tr] = c;
        if (exitAt.has(tr) || Lt[v] >= ta + (v === D ? 0 : XF[v])) {
          if (!exitAt.has(tr)) exitAt.set(tr, v);
          if (td > Lt[u]) { Lt[u] = td; board[u] = c; }
        }
      }
      T.scan = { D, Lt, board, exitAt };
    }
    const { Lt, board, exitAt } = T.scan;
    if (O === D || !board[O]) return (planMemo[key] = out);
    const legs = []; let cur = O, arr = 0;
    for (let guard = 0; cur !== D && board[cur] && guard < 8; guard++) {
      const tr = board[cur][4], [lid, ss, ts] = CONNS[tr];
      // 내릴 역: 이 열차가 도착역을 지나가면 거기서 바로 내린다 (지나쳤다 되돌아오지 않게). 아니면 갈아탈 역
      const a = ss.indexOf(cur), e = exitAt.get(tr), bD = ss.indexOf(D, a + 1), bE = ss.indexOf(e, a + 1);
      const b = bD >= 0 ? bD : bE >= 0 ? bE : ss.length - 1;
      const path = ss.slice(a, b + 1);
      legs.push([lid, cur, ss[b], ST[ss[ss.length - 1]][0], CLOCK(ts[a]), 0, path.length - 1, path, ts[a], ts[b]]);   // [8] 탄 시각 [9] 내린 시각 (21:00부터 분)
      arr = ts[b]; cur = ss[b];
    }
    if (cur !== D) return (planMemo[key] = out);
    legs[legs.length - 1][5] = 1;
    return (planMemo[key] = Object.assign(out, { l: Array.from(new Set(legs.map((g) => g[0]))), lv: Lt[O], ls: CLOCK(Lt[O]), as: CLOCK(arr), s: legs }));
  }
  // 근처 역: 지도 좌표를 위도·경도로 되돌려(js/geo.js 의 GEO.M 역변환) 실제 거리(m)를 잰다
  const WALK_PER_MIN = 67;     // 걷는 속도 약 4km/h
  const walkMin = (m) => Math.max(1, Math.round(m / WALK_PER_MIN));   // 근처 역·걸어서 가면이 같이 씀
  const LATLON = (() => {
    if (typeof GEO !== 'object' || !GEO.M) return null;
    const M = GEO.M, a = M[0][0], b = M[0][1], c = M[1][0], d = M[1][1], det = a * d - b * c;
    return ST.map((q) => { const x = q[1] - M[2][0], y = q[2] - M[2][1]; return [(-c * x + a * y) / det, (d * x - b * y) / det]; });
  })();
  const distM = (i, j) => {
    const p = LATLON[i], q = LATLON[j], r = Math.PI / 180;
    const h = Math.sin((q[0] - p[0]) * r / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin((q[1] - p[1]) * r / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  };
  // D(도착역이나 출발역) 근처 역 목록: 50m 안은 같은 역(이름만 다른 경우)으로 보고 뺀다. 출발역도 뺀다
  const nearOf = (D, maxM) => (LATLON ? ST.map((x, j) => ({ j, m: distM(D, j) })).filter((o) => o.j !== D && o.j !== S.from && o.m >= 50 && o.m <= maxM).sort((a, b) => a.m - b.m) : []);

  // ---------- 시간 흐름 ----------
  let lastReplayTick = 0;
  // 재생 시계: 1분마다 꺼지는 구간 수를 세어, 많이 꺼지는 시각일수록 천천히 흐르게 한다.
  // 재생 시간의 1/4은 21:00~지금에 고르게, 3/4은 꺼지는 구간 수만큼 나눈다 (요일마다 막차가 달라 따로 계산)
  const replayClock = {};
  function clockSum() {
    const day = DAY();
    if (replayClock[day]) return replayClock[day];
    syncDay();
    const cnt = new Float64Array(NOW), sum = [0];
    MAP.lines.forEach((l) => l.s.forEach((g) => { const m = Math.floor(g[4]); if (m >= 0 && m < NOW) cnt[m]++; }));
    // 앞뒤 12분을 부드럽게 섞어 시계가 갑자기 빨라지거나 느려지지 않게
    const soft = Array.from(cnt, (_, i) => { let a = 0, b = 0; for (let k = -12; k <= 12; k++) { const w = Math.exp(-k * k / 50); if (i + k >= 0 && i + k < NOW) { a += cnt[i + k] * w; b += w; } } return a / b; });
    const all = soft.reduce((a, b) => a + b, 0) || 1;
    soft.forEach((n, i) => sum.push(sum[i] + 0.25 / NOW + 0.75 * n / all));
    return (replayClock[day] = sum.map((v) => v / sum[NOW]));
  }
  function clockOf(p) {
    const c = clockSum();
    if (p >= 1) return NOW;
    let i = 0; while (c[i + 1] <= p) i++;
    return i + (p - c[i]) / (c[i + 1] - c[i]);
  }
  function progressOf(t) { const c = clockSum(), i = Math.min(NOW - 1, Math.floor(t)); return c[i] + (c[i + 1] - c[i]) * (t - i); }
  function tick() {
    const s = S;
    const now = Date.now();
    if (s.screen === 'home') {
      if (s.phase === 'load') { const lt = Math.min(1, (now - t0) / 2400); if (lt >= 1) { lastReplayTick = now; setState({ phase: 'replay', loadT: 1 }); } else setState({ loadT: lt }); return; }
      if (s.phase === 'replay') {
        // 프레임이 늦어져도 재생 길이는 유지하고, 숨긴 탭의 시간은 건너뛴다.
        const elapsed = Math.max(0, Math.min(500, now - lastReplayTick));
        lastReplayTick = now;
        if (s.paused || document.hidden) return;
        const p = Math.min(1, s.p + elapsed / DUR);
        const t = clockOf(p);
        if (p >= 1) startReveal(); else setState({ p, t });
        return;
      }
      if (s.phase === 'reveal' && now - s.rs > 4800) { goPick(); return; }
      if (s.phase === 'reveal') setState({ rt: now });
      if (s.phase === 'map' && s.hplay) { const ht = Math.min(300, (s.ht == null ? NOW : s.ht) + 0.6); setState({ ht, hplay: ht < 300 }); }
    }
    if ((s.screen === 'reach' || s.screen === 'near') && s.qplay) { const qt = Math.min(300, (s.qt == null ? NOW : s.qt) + 0.6); setState({ qt, qplay: qt < 300 }); }
    const sec = Math.floor((now - mountAt) / 1000);
    if (sec !== s.sec && (s.screen === 'result' || s.screen === 'room')) setState({ sec });
    if (s.react && now - reactAt > 1600) setState({ react: '' });
    if (s.screen === 'room') {
      const b = Math.floor((now - t0) / 4500); // 말풍선은 4.5초마다 바뀌고 꺼지지 않는다
      if (b !== s.bub) setState({ bub: b });
      if (myBub && now - myBubAt > 4000) { myBub = ''; setState({}); }
    }
  }

  // ---------- 지도 ----------
  const view = (zs) => { const w = W / zs.z, h = H / zs.z; return { x: zs.cx - w / 2, y: zs.cy - h / 2, w, h }; };
  const vbStr = (v) => v.x.toFixed(1) + ' ' + v.y.toFixed(1) + ' ' + v.w.toFixed(1) + ' ' + v.h.toFixed(1);
  // SVG 한 칸이 화면에서 차지하는 CSS 픽셀 수. 패널과 지도 배치를 반영한다.
  function mapSize() {
    const mobile = matchMedia('(max-width: 760px)').matches;
    const h = innerHeight - 84;
    if (S.screen === 'home') return [innerWidth, innerHeight];
    if (S.screen === 'detail') return [innerWidth, h];
    if (S.screen === 'room') return [innerWidth, Math.max(220, h * (mobile ? .36 : .42))];
    return mobile ? [innerWidth, h * .43] : [innerWidth - 380, h];
  }
  function mapScale(z) {
    const [w,h] = mapSize();
    const fit = ['result','reach','near'].includes(S.screen) ? Math.min : Math.max;
    return fit(w/W, h/H) * z;
  }

  // 메가맵 네 변 안에 실제 보이는 사각형을 유지한다. 경계에 2칸 여유를 둔다.
  function insideMap(camera) {
    const [w,h] = mapSize();
    const [left,top] = MAP.proj(37.71,126.755);
    const [right,bottom] = MAP.proj(37.42,127.195);
    const scale = Math.max(mapScale(camera.z), w/(right-left-4), h/(bottom-top-4));
    const x = w/(2*scale)+2, y = h/(2*scale)+2;
    return { z:scale/mapScale(1), cx:Math.max(left+x, Math.min(right-x,camera.cx)),
      cy:Math.max(top+y, Math.min(bottom-y,camera.cy)) };
  }

  function net(t, z, opt) {
    opt = opt || {};
    const k = Math.pow(z, 0.38);
    const litSt = new Set();
    const lines = MAP.lines.map((l) => {
      const dark = [], lit = [];
      const li = MAP.lines.indexOf(l);
      l.s.forEach((s, si) => {
        // 꺼지는 내 지도: 구간 양 끝 역에 둘 다 아직 갈 수 있을 때만 켠다
        const off = opt.reach ? (([a, b]) => (a == null || b == null ? -1e9 : Math.min(opt.reach[a], opt.reach[b])))(SEGEND[li][si]) : s[4];
        if (t >= off) dark.push(SEG(s)); else { lit.push(SEG(s)); SEGEND[li][si].forEach((i) => i != null && litSt.add(i)); }
      });
      return { on: lit.join(''), dark: dark.join(''), lit: opt.hideLit ? '' : lit.join(''), c: l.c, w: (1.9 / k).toFixed(2), dw: (1.6 / k).toFixed(2), op: opt.dimLines ? 0.45 : 1 };
    });
    const scale = mapScale(z);
    const bus = MAP.buses.map((b) => { const on = t < b.off && !opt.reach; return { d: PL(b.p), c: on && !opt.hideLit ? b.c : '#252C3C', w: 1 / scale, op: on ? (opt.dimLines ? 0.35 : 0.7) : 0.35 }; });
    const nb = MAP.nb.map((b) => { const on = t >= b.on; const hl = opt.hl && opt.hl.indexOf(b.no) >= 0; return { hl, d: PL(b.p), c: hl ? '#5AA0FF' : on && !opt.hideLit ? '#4B7FD6' : '#1E2638', w: (hl ? 2.4 : 1.2) / scale, op: hl ? 1 : on ? (opt.dimLines ? 0.3 : 0.8) : 0.45, dash: (5 / k).toFixed(1) + ' ' + (4 / k).toFixed(1) }; });
    const fs = 11 / scale;
    const labels = (z >= 2.2 ? ST.map((s) => s[0]).filter((n) => n !== '' + ON + '') : LABELS).map((n) => { const i = IDX(n); return { name: n, x: (Rails.points[i][0] + 6 / scale).toFixed(1), y: (Rails.points[i][1] + 14 / scale).toFixed(1), fs }; });
    const gap = opt.gaps ? GAP.filter((g) => MAP.stOff[g[0]] <= t).map((g) => { const r = 10 / scale; return { x: Rails.points[g[0]][0], y: Rails.points[g[0]][1], r: r.toFixed(2), w: (1.25 / scale).toFixed(2) }; }) : [];
    // 밤에 한산한 역 (js/nightside.js): 막차가 끊긴 뒤 승차도 적고 문 연 곳·CCTV도 적은 역
    const quiet = opt.quiet ? ST.map((_, i) => i).filter((i) => Rails.points[i] && MAP.stOff[i] <= t && quietOf(i)).map((i) => ({ x: Rails.points[i][0], y: Rails.points[i][1], r: (7 / scale).toFixed(2), w: (1.5 / scale).toFixed(2) })) : [];
    return { gap, quiet, reach: opt.reach, litSt, lines, bus, nb, scale, labels, hereR: 8 / scale, k };
  }
  const mk = ({k,scale}) => ({ k, rw: Math.max(3/scale, .8), gw: 8/scale, r0: 4/scale, r1: 3/scale, fs: 12/scale, off: 10/scale });

  function defZ(key) {

    const Z = { zh: 1, zr: 1.35, zd: 2.2, zf: innerWidth <= 760 ? 6 : 4.2, zm: 2.1, zq: 1.35 };
    if (key !== 'zf') return { z: Z.zq, cx: FROMPT[0], cy: FROMPT[1] };   // 꺼지는 내 지도는 내 출발역이 가운데
    return { z: Z[key] || 1.35, cx: FROMPT[0], cy: FROMPT[1] };
  }

  function routeBox(P) {
    const pts = [FROMPT, [ST[S.dest][1], ST[S.dest][2]]];
    (P.s || []).forEach((g) => g[7].forEach((k) => pts.push([ST[k][1], ST[k][2]])));
    return boxOf(pts);
  }
  function boxOf(pts) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    const z = Math.max(1, Math.min(4, Math.min(W / ((x1 - x0) * 1.5 + 60), H / ((y1 - y0) * 1.5 + 60))));
    return { z, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  }
  // 확대·드래그
  let originWave, waveTimer, waveId = 0;
  function replayOrigin() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    clearTimeout(waveTimer);
    originWave = { screen:S.screen, from:S.from, id:++waveId };
    setState({});
    waveTimer = setTimeout(() => { originWave = null; setState({}); }, 3500);
  }
  function mapHandlers(key, mode, zmin, zmax, camera) {
    const get = () => camera || S[key] || defZ(key);
    const set = (zs) => setState(key === 'zh' ? { zh: zs, zhTouched: true } : { [key]: zs });
    const clampZ = (zs) => camera ? insideMap({...zs, z:Math.min(zmax,zs.z)}) : ({ z: Math.max(zmin, Math.min(zmax, zs.z)), cx: Math.max(0, Math.min(W, zs.cx)), cy: Math.max(0, Math.min(H, zs.cy)) });
    const geo = (e, zs) => geoAt(e.currentTarget, e.clientX, e.clientY, zs);
    const geoAt = (el, X, Y, zs) => {
      const r = el.getBoundingClientRect();
      const v = view(zs);
      const sc = mode === 'slice' ? Math.max(r.width / v.w, r.height / v.h) : Math.min(r.width / v.w, r.height / v.h);
      const ox = (r.width - v.w * sc) / 2, oy = (r.height - v.h * sc) / 2;
      return { sc, ux: v.x + (X - r.left - ox) / sc, uy: v.y + (Y - r.top - oy) / sc };
    };
    return {
      zin: () => { const z = get(); set(clampZ(Object.assign({}, z, { z: z.z * 1.5 }))); },
      zout: () => { const z = get(); set(clampZ(Object.assign({}, z, { z: z.z / 1.5 }))); },
      loc: () => {
        set(clampZ({ ...defZ(key), z: Math.max(3, get().z) }));
        if (key === 'zq' || key === 'zn' || (key === 'zr' && S.screen === 'result')) replayOrigin();
      },
      wheel: (e) => {
        e.preventDefault();
        const z = get(); const g = geo(e, z);
        const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);   // 줄·쪽 단위로 오는 브라우저도 픽셀로 맞춤
        const step = Math.max(1 / WHEEL_STEP_MAX, Math.min(WHEEL_STEP_MAX, Math.exp(-dy * (e.ctrlKey ? PINCH_SPEED : WHEEL_SPEED))));
        const nz = Math.max(zmin, Math.min(zmax, z.z * step));
        const f = z.z / nz;
        set(clampZ({ z: nz, cx: g.ux + (z.cx - g.ux) * f, cy: g.uy + (z.cy - g.uy) * f }));
      },
      mousedown: (e) => { const z = get(); const g = geo(e, z); drag = { key, x: e.clientX, y: e.clientY, cx: z.cx, cy: z.cy, upp: 1 / g.sc }; moved = false; },
      mousemove: (e) => {
        if (drag && drag.key === key) {
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
          if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
          if (moved) set(clampZ({ z: get().z, cx: drag.cx - dx * drag.upp, cy: drag.cy - dy * drag.upp }));
        }
        if (key === 'zh') { const r = e.currentTarget.getBoundingClientRect(); setState({ mx: e.clientX - r.left, my: e.clientY - r.top }); }
      },
      mouseup: () => { drag = null; },
      touchstart: (e) => {
        const t = e.touches, z = get(), el = e.currentTarget;
        if (t.length === 1) { const g = geoAt(el, t[0].clientX, t[0].clientY, z); drag = { key, x: t[0].clientX, y: t[0].clientY, cx: z.cx, cy: z.cy, upp: 1 / g.sc }; pinch = null; moved = false; }
        else if (t.length === 2) { drag = null; moved = true; pinch = { key, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1, z: z.z, cx: z.cx, cy: z.cy, g: geoAt(el, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2, z) }; }
      },
      touchmove: (e) => {
        const t = e.touches; e.preventDefault();
        if (pinch && pinch.key === key && t.length === 2) {
          const nz = Math.max(zmin, Math.min(zmax, pinch.z * Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) / pinch.d)), f = pinch.z / nz;
          set(clampZ({ z: nz, cx: pinch.g.ux + (pinch.cx - pinch.g.ux) * f, cy: pinch.g.uy + (pinch.cy - pinch.g.uy) * f }));
        } else if (drag && drag.key === key && t.length === 1) {
          const dx = t[0].clientX - drag.x, dy = t[0].clientY - drag.y;
          if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
          if (moved) set(clampZ({ z: get().z, cx: drag.cx - dx * drag.upp, cy: drag.cy - dy * drag.upp }));
        }
      },
      touchend: (e) => { if (!e.touches.length) { drag = null; pinch = null; } },
      mouseleave: () => { drag = null; if (key === 'zh') setState({ mx: -1, hover: -1 }); },
    };
  }
  const zoomBtns = (h) => '<div style="display: flex; flex-direction: column; gap: 8px">' +
    '<button type="button" class="zb"' + ev({ click: h.loc }) + ' aria-label="내 위치로">◎</button></div>';

  // 지도 한 장 (모든 화면이 같이 씀)
  // 출발·환승·도착 안내를 먼저 두고, 그 위에 겹치는 일반 역명은 생략한다.
  function stationLabels(labels, marks = []) {
    const reserved = marks.map(m => {
      const width = m.label.length * m.fs;
      const left = m.lx - (m.anchor === 'middle' ? width / 2 : 0);
      return { left, right: left + width, top: m.ly - m.fs, bottom: m.ly + m.fs * .3 };
    });
    return labels.filter(t => !reserved.some(r =>
      +t.x < r.right && +t.x + t.name.length * t.fs > r.left &&
      +t.y - t.fs < r.bottom && +t.y + .3 * t.fs > r.top));
  }

  // 선택한 역에서 운행 중인 선로를 따라 빛을 보낸다.
  let spreadCache;
  function spreadFrom(origin) {
    if (spreadCache?.origin === origin && spreadCache.time === NOW && spreadCache.day === DAY()) return spreadCache.rows;
    const edges = [], graph = new Map();
    const key = (x,y) => x.toFixed(1) + ',' + y.toFixed(1);
    for (const line of MAP.lines) for (const seg of line.s) {
      const [x,y,u,v,off] = seg;
      if (off <= NOW) continue;
      const a = key(x,y), b = key(u,v);
      if (!graph.has(a)) graph.set(a,[]);
      if (!graph.has(b)) graph.set(b,[]);
      graph.get(a).push(b);
      graph.get(b).push(a);
      edges.push({a,seg,c:line.c});
    }
    const source = key(ST[origin][1],ST[origin][2]);
    // 연결된 구간만 표시하고 점등 시점은 원의 경계로 결정한다.
    const connected = new Set([source]);
    for (const a of connected) for (const b of graph.get(a) || []) connected.add(b);
    const rows = edges.filter(e => connected.has(e.a))
      .map(({seg,c}) => ({c, d:PL(Rails.segments.get(seg).path)}));
    spreadCache = {origin,time:NOW,day:DAY(),rows};
    return rows;
  }

  function mapSvg(o) {
    const n = o.n;
    // 층 순서: 배경·노선 타일 → 노선 불빛·역 노드 SVG → 랜드마크·지명 타일 → 표시·글자·누르는 곳 SVG
    const svgOpen = (more) => '<svg viewBox="' + o.vb + '" preserveAspectRatio="xMidYMid ' + (o.mode || 'slice') + '" style="position: absolute; inset: 0; width: 100%; height: 100%; display: block"' + more + '>';
    let s = Mega.lower + svgOpen(' aria-hidden="true" pointer-events="none"');
    let litSt = null, marksSvg = '';
    const vbW = +String(o.vb).split(' ')[2] || 876;
    if (o.dim != null) s += '<rect x="-3000" y="-3000" width="7000" height="7000" fill="#03050B" opacity="' + o.dim + '"></rect>';
    if (o.warm != null) s += '<rect x="-3000" y="-600" width="7000" height="1800" fill="url(#warm)" opacity="' + o.warm + '"></rect>';
    // 시내버스 선은 도입부 이야기(버스부터 꺼져요)에서만 그린다
    s += '<g>' + (o.showBus ? n.bus : []).map((b) => '<path d="' + b.d + '" fill="none" stroke="' + b.c + '" stroke-width="' + b.w + '" stroke-linecap="round" stroke-linejoin="round" opacity="' + b.op + '"></path>').join('');
    // N버스는 타야 할 노선(hl)일 때만 실선으로
    s += n.nb.filter((b) => b.hl).map((b) => '<path d="' + b.d + '" fill="none" stroke="' + b.c + '" stroke-width="' + b.w + '" stroke-linecap="round" stroke-linejoin="round" opacity="' + b.op + '"></path>').join('') + '</g>';
    const interactive = n.reach || (S.screen === 'result' && o.route != null && !o.stHit);
    const pulse = interactive && originWave?.screen === S.screen && originWave.from === S.from;
    const circle = pulse ? '<circle class="origin-wave" cx="' + FROMPT[0] + '" cy="' + FROMPT[1] + '" r="0"' : '';
    if (pulse) s += '<clipPath data-k="clip-' + originWave.id + '" id="origin-area">' + circle + '></circle></clipPath>';
    if (interactive) s += '<g data-k="travel-lines"' + (pulse ? ' clip-path="url(#origin-area)"' : '') + '>';
    if (n.reach || o.off || o.route != null) {
      // 꺼진 노선은 선을 덧칠하지 않고, 노선 타일(역 노드 포함) 자체를 흐리게 그린다. 켜진 구간만 이 마스크로 원래 밝기 (js/mega.js)
      const wave = o.rev && S.phase === 'reveal';
      const on = wave || n.reach || o.route != null ? '' : n.lines.map((l) => l.on).join('');
      s += '<path data-k="litmask" class="litmask" data-dim="' + (wave ? '.075' : '.22') + '" d="' + on + '" stroke-width="2" fill="none" stroke="none"></path>';
      if (n.reach) {
        const width = mk(n).rw;
        s += n.lines.filter(l => l.lit).map(l => '<path d="' + l.lit + '" fill="none" stroke="' + l.c + '" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round"></path>').join('');
      } else if (o.route == null) s += n.lines.map(l => '<path d="' + l.lit + '" fill="none" stroke="' + l.c + '" stroke-width="' + (1.5/n.scale) + '" opacity="' + ((n.reach ? 1 : .38) * l.op) + '"' + (o.replay ? '' : ' filter="url(#halo)"') + '></path>').join('');
      litSt = wave ? null : o.route != null ? (o.route === LEGS_D && LEGS_ST) || new Set() : n.litSt;
    }
    if (o.rev) {
      // 같은 중심과 반지름으로 노선을 자르고 경계선을 그린다.
      const expanding = S.phase === 'reveal';
      const circle = '<circle class="reveal-radius" cx="' + FROMPT[0] + '" cy="' + FROMPT[1] + '" r="0"';
      s += '<g data-k="rev">';
      if (expanding) s += '<clipPath id="reveal-area">' + circle + '></circle></clipPath><g clip-path="url(#reveal-area)">';
      // 서울 전체의 운행 구간을 원으로 드러낸다. 이후 화면은 출발역 연결 기준 유지.
      if (expanding) {
        const paths = n.lines.filter(l => l.on).map(l => '<path d="' + l.on + '" stroke="' + l.c + '"></path>').join('');
        s += '<g fill="none" stroke-linecap="round" stroke-linejoin="round">' +
          '<g stroke-width="' + 6/n.scale + '" opacity=".14">' + paths + '</g>' +
          '<g stroke-width="' + 2.2/n.scale + '" opacity=".9">' + paths + '</g></g>';
      } else {
        s += '<g fill="none" stroke-width="' + (1.4 / n.scale) + '" stroke-linecap="square" filter="url(#halo)">';
        s += spreadFrom(S.from).map(r => '<path d="' + (Rails.reveal.get(r.d) || r.d) + '" stroke="' + r.c + '"></path>').join('') + '</g>';
      }
      if (expanding) s += '</g><g class="ring" fill="none" stroke="#F3F1E7">' + circle + ' stroke-width="2" vector-effect="non-scaling-stroke"></circle></g>';
      s += '</g>';
    }
    if (o.route != null) {
      const k = o.k;
      // 경로는 탈 노선 색 그대로 (노선 정보가 없는 직선 경로만 흰색)
      const legs = o.route === LEGS_D && LEGS ? LEGS : [{ d: o.route, c: '#F3F1E7' }];
      if (o.walk) s += '<path d="' + o.walk + '" fill="none" stroke="#F3F1E7" stroke-width="' + (k.rw * 0.8).toFixed(2) + '" stroke-dasharray="' + (k.rw * 1.6).toFixed(2) + ' ' + (k.rw * 1.4).toFixed(2) + '" stroke-linecap="round" opacity="0.9"></path>';
      const lens = legs.map((g) => { const v = (g.d.match(/-?[\d.]+/g) || []).map(Number); let L = 0; for (let k = 2; k + 1 < v.length; k += 2) L += Math.hypot(v[k] - v[k - 2], v[k + 1] - v[k - 1]); return L || 1; });
      // 탈 순서대로 이어서 그린다: 조각 길이에 비례한 시간, 앞 조각이 끝나면 다음 조각
      const total = lens.reduce((a, b) => a + b, 0), DUR = 1.6; let at = 0;
      s += legs.map((g, i) => { const d = DUR * lens[i] / total, st = 'animation-delay: ' + at.toFixed(2) + 's; animation-duration: ' + d.toFixed(2) + 's' + (legs.length > 1 ? '; animation-timing-function: linear' : ''); at += d; return '<path data-k="route-' + o.routeKey + '-' + i + '" class="draw" pathLength="1" style="' + st + '" d="' + g.d + '" fill="none" stroke="' + g.c + '" stroke-width="' + k.rw + '" stroke-linecap="round" stroke-linejoin="round"></path>'; }).join('');
      marksSvg = o.marks.map((m) => '<g><circle cx="' + m.x + '" cy="' + m.y + '" r="' + m.r + '" fill="' + m.c + '" stroke="#111214" stroke-width="1" vector-effect="non-scaling-stroke"></circle><text x="' + m.lx.toFixed(1) + '" y="' + m.ly.toFixed(1) + '" font-size="' + m.fs + '" fill="' + m.tc + '" text-anchor="' + m.anchor + '" font-weight="700">' + esc(m.label) + '</text></g>').join('');
    }
    if (litSt) s += '<g>' + [...litSt].map((i) => TRACKS.points[i] ? nodeSvg(i, false) : '').join('') + '</g>';
    if (interactive) s += '</g>';
    if (pulse) s += '<g data-k="wave-' + originWave.id + '" class="origin-ring" fill="none" stroke="#C2C1BB">' + circle + ' stroke-width="2" vector-effect="non-scaling-stroke"></circle></g>';
    s += '</svg>' + Mega.upper + svgOpen(' role="img" aria-label="서울 지하철·버스 지도"') + marksSvg;

    if (o.ring) s += '<circle class="pulse" cx="' + o.ring[0] + '" cy="' + o.ring[1] + '" r="6" fill="none" stroke="#FF7A66" stroke-width="2"></circle>';
    const center = FROMPT;
    s += '<circle cx="' + center[0] + '" cy="' + center[1] + '" r="' + 4/n.scale + '" fill="#F3F1E7" stroke="#F3F1E7" stroke-width="1" vector-effect="non-scaling-stroke"></circle>';

    if (!Mega.original && !o.noLabels && o.route == null) {
      const used = [];
      for (const t of stationLabels(n.labels, o.marks)) {
        const x = +t.x, y = +t.y, f = t.fs, width = (t.name.length + .6) * f;
        if (o.pins?.some(p => Math.abs(p.y-y+.4*f)<1.6*f && p.x>x-f && p.x<x+width+f)) continue;
        if (used.some(b => Math.abs(y-b.y)<1.55*f && x<b.end && x+width>b.x)) continue;
        used.push({x,y,end:x+width});
        // 글자 테두리로 바탕을 깐다. 사각형 바탕을 따로 두면 크롬이 드래그 중 흰 상자로 잘못 그리는 일이 있었다
        s += `<g class="station-name" pointer-events="none" transform="translate(${x} ${y})">
          <text font-size="${f}" font-weight="600" fill="#fff" stroke="#111214" stroke-width=".35em" stroke-linejoin="round" paint-order="stroke">${esc(t.name)}</text></g>`;
      }
    }
    if (o.extra) s += o.extra;
    if (n.quiet && n.quiet.length) s += '<g data-k="quiet">' + n.quiet.map((q) => '<circle cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="' + q.r + '" fill="rgba(243,241,231,.10)" stroke="#C2C1BB" stroke-width="' + q.w + '" stroke-dasharray="' + (q.w * 2).toFixed(2) + ' ' + (q.w * 1.2).toFixed(2) + '"></circle>').join('') + '</g>';
    if (n.gap && n.gap.length) s += '<g data-k="gaps">' + n.gap.map((g) => '<rect x="' + (g.x - g.r / 2).toFixed(1) + '" y="' + (g.y - g.r / 2).toFixed(1) + '" width="' + g.r + '" height="' + g.r + '" fill="none" stroke="#FF7A66" stroke-width="' + g.w + '"></rect><path d="M' + (g.x - g.r / 3).toFixed(1) + ' ' + (g.y - g.r / 3).toFixed(1) + 'L' + (g.x + g.r / 3).toFixed(1) + ' ' + (g.y + g.r / 3).toFixed(1) + 'M' + (g.x + g.r / 3).toFixed(1) + ' ' + (g.y - g.r / 3).toFixed(1) + 'L' + (g.x - g.r / 3).toFixed(1) + ' ' + (g.y + g.r / 3).toFixed(1) + '" stroke="#FF5A5F" stroke-width="' + g.w + '"></path>').join('') + '</g>';
    s += liveTrainsSvg(vbW);
    if (o.hHit) s += o.hHit.map((h) => '<path d="' + h.d + '" fill="none" stroke="transparent" stroke-width="' + h.w + '"' + ev({ mouseenter: h.enter, mouseleave: h.leave }) + ' style="cursor: pointer"></path>').join('');
    if (o.stHit) s += o.stHit.map((h) => '<circle cx="' + h.x + '" cy="' + h.y + '" r="' + h.r + '" fill="#F3F1E7" fill-opacity="0.001" class="sthit"' + ev({ click: h.pick }) + ' style="cursor: pointer"><title>' + esc(h.name) + '</title></circle>').join('');
    if (interactive) s += '<circle class="origin-hit" role="button" tabindex="0" aria-label="출발역에서 원 퍼뜨리기" cx="' + FROMPT[0] + '" cy="' + FROMPT[1] + '" r="' + 23/n.scale + '" fill="transparent" style="cursor:pointer"' + ev({
      click: () => { if (!moved) replayOrigin(); },
      keydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); replayOrigin(); } }
    }) + '></circle>';
    return s + '</svg>';
  }

  const mapWrap = (h, svg, zoom) => '<div' + (zoom ? ' class="replay-camera"' : '') + ' style="' + (zoom ? 'transform:scale(' + zoom + ');' : '') + 'position: absolute; inset: 0; overflow: hidden; cursor: grab; touch-action: none"' + ev({ wheel: h.wheel, mousedown: h.mousedown, mousemove: h.mousemove, mouseup: h.mouseup, mouseleave: h.mouseleave, touchstart: h.touchstart, touchmove: h.touchmove, touchend: h.touchend }) + '>' + svg + '</div>';

  // ---------- 화면 그리기 ----------
  function build() {
    const s = S;
    ON = ST[s.from][0]; FROMPT = Rails.points[s.from];   // 경로 출발역 (기본 낙성대)
    const D = s.dest; const P = myPlan(D); const has = !!(P.s && P.s.length);
    const dName = ST[D][0];
    const lv = has ? P.lv : -1;
    const set = (o) => () => setState(o);
    const goHome = () => { t0 = Date.now(); setState({ screen: 'home', phase: 'load', p: 0, t: 0, zh: DEFZ, zhTouched: false, ht: null, hplay: false, menu: false, pickMap: false }); };
    const openPick = (field, back) => goPick({ screen: 'home', p: 1, t: NOW, menu: false, pickMap: false, pickFor: field === 'from' ? 'from' : 'dest', pickBack: back === 'reach' ? 'reach' : 'result' });
    const after = { board:null, screen: 'result', redit: null, q: '', sel: 0, zr: null, zd: null, zm: null, zq: null, zn: null, alarmOn: false, pickMap: false, popup: -1, menu: false };
    // 고른 역을 지금 고르는 칸(출발/도착)에 넣는다. 반대쪽과 같은 역이면 두 칸을 서로 바꾼다
    const choose = (i) => {
      const f = S.pickFor === 'from';
      const o = f ? (i === S.dest ? { from: i, dest: S.from } : { from: i }) : (i === S.from ? { dest: i, from: S.dest } : { dest: i });
      if (!f) remember(i);
      setState(Object.assign(o, after, { picked: true }, { pickFor: 'dest', screen: S.pickBack || 'result', pickBack: 'result' })); beep(880);
    };
    const swap = () => { setState(Object.assign({ from: S.dest, dest: S.from }, after)); beep(740); };
    const isHome = s.screen === 'home';
    const inIntro = isHome && (s.phase === 'load' || s.phase === 'replay' || s.phase === 'reveal');
    let out = '';

    // ===== 1. 꺼지는 서울 =====
    const tLive = isHome && s.phase === 'map' && s.ht != null;
    const tH = isHome ? (s.phase === 'load' ? 0 : tLive ? s.ht : s.t) : NOW;
    if (isHome) {
      let zh = s.zh;
      if (!s.zhTouched && (s.phase === 'load' || s.phase === 'replay')) zh = camAt(tH);
      else if (!s.zhTouched && s.phase === 'reveal') { const f = Math.min(1, (Date.now() - s.rs) / 900); const e = 1 - Math.pow(1 - f, 3); const a = camAt(NOW); zh = { z: lerp(a.z, DEFZ.z, e), cx: lerp(a.cx, DEFZ.cx, e), cy: lerp(a.cy, DEFZ.cy, e) }; }
      const revealOn = !tLive && (s.phase === 'reveal' || s.phase === 'pick' || s.phase === 'map');
      // 자동 재생은 중심이 고정돼 있다. 배경과 노선을 한 장처럼 확대해 타일 재요청을 막는다.
      const autoZoom = inIntro && !s.zhTouched;
      // 세로 화면에서도 한강을 가운데 두면서 남쪽 빈 공간을 피한다.
      const base = autoZoom ? insideMap({...DEFZ, z:Mega.riverScale(innerWidth,innerHeight)/mapScale(1)}) : zh;
      const nh = net(tH, base.z, { hideLit: revealOn, gaps: s.gaps && s.phase === 'map', quiet: s.quiet && s.phase === 'map' });
      const hH = mapHandlers('zh', 'slice', 1, MAX_ZOOM);
      const hHit = s.phase === 'map' && !s.pickMap ? MAP.lines.map((l, i) => ({ d: l.s.map(SEG).join(''), w: (14 / nh.k).toFixed(1), enter: () => setState({ hover: i }), leave: () => setState({ hover: -1 }) })) : null;
      const stHit = s.pickMap ? ST.map((x, i) => ({ x: Rails.points[i][0], y: Rails.points[i][1], r: (9 / nh.k).toFixed(1), name: x[0], pick: () => { if (moved) return; choose(i); } })) : null;
      out += '<section data-k="home" style="position: absolute; inset: 0; overflow: hidden" aria-label="서울 막차 지도">';
      out += mapWrap(hH, mapSvg({ vb: vbStr(view(base)), replay: autoZoom, n: nh, noLabels: s.phase === 'pick', off: true, rev: revealOn, hHit, stHit }), autoZoom ? zh.z : null);

      // 노선 위 말풍선
      if (s.phase === 'map' && s.hover >= 0 && s.mx >= 0) {
        const l = MAP.lines[s.hover]; const off = Math.max.apply(null, MAP.lines.filter((x) => x.name === l.name).map((x) => Math.max.apply(null, x.s.map((q) => q[4]))));
        const r = off - tH; const pct = Math.max(0, Math.min(100, (tH / Math.max(1, off)) * 100)).toFixed(1);
        out += '<div style="position: absolute; left: ' + (s.mx + 14) + 'px; top: ' + (s.my + 14) + 'px; z-index: 12; pointer-events: none; padding: 10px 12px; border-radius: 8px; background: rgba(16,16,18,.95); border: 1px solid var(--line-2); min-width: 170px">' +
          '<div style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700"><span style="width: 10px; height: 10px; background: ' + l.c + '"></span>' + esc(l.name) + '</div>' +
          '<div class="num" style="margin-top: 4px; font-size: 22px; color: #F3F1E7">마지막 열차 ' + CLOCK(off) + '</div>' +
          '<div style="margin-top: 6px; height: 4px; border-radius: 999px; background: #323338; overflow: hidden"><div style="width: ' + pct + '%; height: 100%; background: ' + l.c + '"></div></div>' +
          '<div style="margin-top: 4px; font-size: 12px; color: #E2E1DB">' + (r > 0 ? CLOCK(tH) + ' 기준 ' + dur(r) + ' 더 운행' : CLOCK(tH) + ' 기준 운행 종료') + '</div>' +
          '<div style="margin-top: 2px; font-size: 11px; color: #9A9993">' + (l.real ? (l.src === 'KRIC' ? 'KRIC 평일 막차' : l.src === 'EST' ? '막차 00:00 추정 (원본에 없음)' : l.src === 'REAL' ? '운영사·카카오맵 평일 막차' : l.src === 'REAL+EST' ? '평일 막차 · 일부 구간 00:00 추정' : '팀 자료 평일 막차') : '시각 ' + EX) + '</div></div>';
      }
      if (s.phase === 'load') {
        // 격자 칸마다 큰 글자 한 자씩
        out += '<div class="hero" style="position: absolute; inset: 0; z-index: 20; background: #05070D; display: flex; flex-direction: column; padding: 28px 32px">' +
          '<div style="display: flex; justify-content: space-between" class="kicker"><span>(00) 불러오는 중</span><span>서울 · ' + DAYNAME[DAY()] + ' · 지하철 ' + NLINE + '개 노선</span><span>' + SEOUL_DATE + '</span></div>' +
          '<div class="titlegrid">' + [...'막지노선'].map((c, i) => '<div class="cell"><span class="px rise-up led" style="animation-delay: ' + (0.08 * i).toFixed(2) + 's">' + c + '</span><i>' + String(i + 1).padStart(2, '0') + '</i></div>').join('') + '</div>' +
          '<div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 24px"><div style="max-width: 420px; font-size: 16px; line-height: 1.6; color: var(--fg-2)">21:00부터 지금까지 꺼지는 서울의 노선, 그리고 내 막차</div>' +
          '<div style="text-align: right"><div class="lcd led" style="font-size: clamp(52px, 7vw, 108px); line-height: .8; color: var(--y)">' + CLOCKBOX(0) + '</div><div style="margin-top: 14px; width: 260px; height: 2px; margin-left: auto; background: var(--bg-3)"><div style="width: ' + (s.loadT * 100).toFixed(0) + '%; height: 100%; background: var(--y)"></div></div></div></div></div>';
      }
      if (inIntro) {
        const stepIdx = s.phase === 'reveal' ? 3 : tH < 50 ? 0 : tH < 110 ? 1 : 2;
        const bars = [0, 1, 2, 3].map((i) => { let f = 0; if (i < 3) { const [a, b] = STEPS[i]; f = s.phase === 'reveal' ? 1 : Math.max(0, Math.min(1, (tH - a) / (b - a))); } else f = s.phase === 'reveal' ? Math.min(1, (Date.now() - s.rs) / 4800) : 0; return (f * 100).toFixed(1); });
        const held = () => { const h = holdAt && Date.now() - holdAt > 350; holdAt = 0; return h; };
        const jump = (i) => { if (i >= 3) { startReveal(); return; } const t = STEPS[i][0] + 0.01; setState({ phase: 'replay', p: progressOf(t), t }); };
        const holdOn = () => { holdAt = Date.now(); setState({ paused: true }); };
        const holdOff = () => { if (S.paused) setState({ paused: false }); };
        const skip = () => { if (S.phase === 'reveal') goPick(); else startReveal(); };
        out += '<div style="position: absolute; top: 14px; left: 20px; right: 20px; z-index: 15; display: flex; gap: 6px">' + bars.map((w) => '<div style="flex: 1; height: 3px; border-radius: 2px; background: rgba(255,255,255,.22); overflow: hidden"><div style="width: ' + w + '%; height: 100%; background: var(--fg)"></div></div>').join('') + '</div>';
        out += '<div style="position: absolute; top: 30px; left: 20px; right: 20px; z-index: 15; display: flex; align-items: center"><span class="px" style="font-size: 16px; color: var(--fg)">막지노선</span>' +
          '<button type="button"' + ev({ click: toggleSound }) + ' style="margin-left: auto; height: 32px; padding: 0 10px; border: 0; background: transparent; color: var(--fg-soft); font-size: 12px; cursor: pointer">' + (s.sound ? '♪ 소리 끄기' : '♪ 소리 켜기') + '</button>' +
          '<button type="button"' + ev({ click: skip }) + ' style="height: 32px; padding: 0 16px; border-radius: 999px; border: 0; background: rgba(22,22,25,.85); color: var(--fg); font-size: 12px; cursor: pointer">건너뛰기 ›</button></div>';
        out += '<button type="button" class="zone"' + ev({ click: () => { if (!held()) jump(Math.max(0, stepIdx - 1)); }, mousedown: holdOn, mouseup: holdOff, mouseleave: holdOff }) + ' style="left: 0; z-index: 14">이전 · 꾹 누르면 멈춤</button>';
        out += '<button type="button" class="zone r"' + ev({ click: () => { if (!held()) jump(stepIdx + 1); }, mousedown: holdOn, mouseup: holdOff, mouseleave: holdOff }) + ' style="right: 0; z-index: 14">다음 · 꾹 누르면 멈춤</button>';
        if (s.paused && s.phase === 'replay') out += '<div style="position: absolute; left: 50%; top: 64px; transform: translateX(-50%); z-index: 15; height: 30px; padding: 0 14px; display: flex; align-items: center; border-radius: 999px; background: rgba(22,22,25,.9); font-size: 12px; pointer-events: none">❚❚ 멈춤 · 떼면 재생</div>';
        out += '<div style="position: absolute; left: 0; right: 0; bottom: 0; z-index: 13; padding: 0 40px 36px; background: linear-gradient(0deg, rgba(5,7,13,.6), transparent); display: flex; align-items: flex-end; gap: 24px; pointer-events: none">' +
          '<div style="flex: 1"></div>' + // 멘트 없이 지도와 시계만 (요청: 꺼지는 서울 멘트 없애기)
          '<div class="lcd led" style="font-size: min(clamp(80px, 10vw, 164px), 18vw); line-height: .78; color: var(--y)">' + CLOCKBOX(tH) + '</div></div>';
      }
      if (!inIntro) {
        // 확대 버튼과 위 안내
        out += '<div style="position: absolute; right: 24px; top: 116px; z-index: 12">' + zoomBtns(hH) + '</div>';
        out += '<div style="position: absolute; left: 24px; top: 116px; z-index: 12; display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-radius: 8px; background: rgba(16,16,18,.88); border: 1px solid #323338; font-size: 12px; color: #C2C1BB">확대 ' + zh.z.toFixed(1) + '배</div>';
        if (s.phase === 'map' && GAP.length) {
          // 밤 인프라 부족한 곳: 막차도 N버스도 없는 역(✕) + 밤에 한산한 역(○), 지도 시각에 막차가 끊긴 역만
          const gone = GAP.filter((g) => MAP.stOff[g[0]] <= tH);
          const qGone = ST.map((_, i) => i).filter((i) => MAP.stOff[i] <= tH && quietOf(i));
          const both = qGone.filter((i) => GAPBY.has(i)).length;
          // 한 항목: [체크 · 표시 · 이름 ········ 숫자] 아래 설명 한 줄
          const row = (on, onChange, mark, label, n, color, desc) => '<label style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700; color: var(--fg); cursor: pointer"><input type="checkbox" style="accent-color: var(--fg)"' + (on ? ' checked' : '') + ev({ change: onChange }) + '> ' + mark + ' <span style="flex: 1">' + label + '</span>' + (on ? '<b class="num" style="font-size: 16px; color: var(--fg)">' + n + '곳</b>' : '') + '</label>' +
            (on ? '<div style="margin: 2px 0 0 25px; font-size: 12px; line-height: 1.5; color: var(--fg-3)">' + desc + '</div>' : '');
          out += '<div class="gapbox" style="position: absolute; left: 24px; top: 164px; z-index: 12; width: 320px; max-width: calc(100vw - 96px); padding: 12px 14px; border-radius: 8px; background: rgba(17,18,20,.9); border: 1px solid var(--line); display: flex; flex-direction: column; gap: 10px">' +
            '<div style="font-size: 12px; font-weight: 700; color: var(--fg-3)">밤 인프라 부족한 곳</div>' +
            '<div>' + row(s.gaps, (e) => setState({ gaps: e.target.checked }), '<span style="color: var(--bad)">✕</span>', '막차도 N버스도 없는 역', gone.length, '', '막차 끊김, 300m 안 N버스 정류장 없음') + '</div>' +
            '<div>' + row(s.quiet, (e) => setState({ quiet: e.target.checked }), '<span style="display: inline-block; width: 11px; height: 11px; border-radius: 50%; border: 2px dashed var(--fg-2); background: rgba(243,241,231,.10)"></span>', '밤에 한산한 역', qGone.length, '', '막차 끊김, 승차 적음 · 문 연 곳·CCTV 적음') + '</div>' +
            (s.gaps && s.quiet ? '<div style="padding-top: 8px; border-top: 1px solid var(--line); font-size: 12px; color: var(--fg)">둘 다 해당 <b class="num">' + both + '곳</b> · 밤에 가장 고립되는 역</div>' : '') +
            (s.gaps || s.quiet ? '<div style="font-size: 11px; color: var(--fg-4)">평일 막차·직선거리 기준</div>' : '') +
            '</div>';
        }
        if (s.phase === 'map') {
          if (s.pickMap) out += '<div class="rise pickhint" style="position: absolute; left: 50%; top: 116px; transform: translateX(-50%); z-index: 12; display: flex; align-items: center; gap: 12px; padding: 12px 18px; white-space: nowrap; pointer-events: none; border-radius: 24px; background: #F3F1E7; color: #111214; font-size: 14px; font-weight: 700">지도에서 ' + (s.pickFor === 'from' ? '출발역' : '도착역') + ' 선택</div>';
          out += '<div class="hcta" style="position: absolute; left: 50%; bottom: 118px; transform: translateX(-50%); z-index: 12; display: flex; gap: 10px">' +
            '<button type="button"' + ev({ click: openPick }) + ' style="height: 52px; padding: 0 28px; border-radius: 999px; border: 2px solid #F3F1E7; background: #1F2023; color: #F3F1E7; font-size: 16px; font-weight: 700; cursor: pointer; box-shadow: 0 10px 30px rgba(0,0,0,.5)">목적지</button>' +
            '<button type="button"' + ev({ click: () => choose(NOWON) }) + ' style="height: 52px; padding: 0 20px; border-radius: 999px; border: 1px solid #45464C; background: #1F2023; color: #F3F1E7; font-size: 16px; font-weight: 700; cursor: pointer; box-shadow: 0 10px 30px rgba(0,0,0,.5)">' + homeLabel + '</button>' +
            '<button type="button" class="worldb"' + ev({ click: set({ screen: 'world' }) }) + '>다른 도시 →</button></div>';
          if (s.coach > 0) out += coachHtml(s.coach);
          // 시간 막대
          const at = (m) => 'calc(9px + (100% - 18px) * ' + (m / 300).toFixed(4) + ')';   // 동그라미 지름 18px 만큼 양 끝을 비워야 선과 동그라미가 맞는다
          const ticks = [0, 60, 120, 180, 240, 300].map((m) => '<span style="position: absolute; left: ' + at(m) + '; transform: translateX(-50%)">' + CLOCK(m) + '</span>').join('');
          out += '<div class="hbar" style="position: absolute; left: 24px; right: 88px; bottom: 22px; z-index: 12; display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-radius: 12px; background: rgba(16,16,18,.92); border: 1px solid var(--line)">' +
            '<button type="button"' + ev({ click: () => setState({ hplay: !S.hplay, ht: S.ht == null || S.ht >= 300 ? NOW : S.ht }) }) + ' aria-label="' + (s.hplay ? '일시정지' : '재생') + '" style="width: 32px; height: 40px; flex: none; border: 0; background: transparent; color: #F3F1E7; font-size: 22px; cursor: pointer">' + (s.hplay ? '❚❚' : '▶') + '</button>' +
            '<div class="hbar-track" style="flex: 1; min-width: 0">' +
            '<div style="position: relative; height: 34px; margin-top: 2px"><div style="position: absolute; left: 0; right: 0; top: 13px; height: 6px; border-radius: 999px; background: var(--line)"></div>' +
            '<div style="position: absolute; left: 0; top: 13px; width: ' + at(tH) + '; height: 6px; border-radius: 999px; background: var(--fg)"></div>' +
            '<div style="position: absolute; left: ' + at(NOW) + '; top: 4px; width: 2px; height: 24px; margin-left: -1px; background: var(--fg-3); pointer-events: none"></div>' +
            '<input type="range" min="0" max="300" step="1" value="' + Math.round(tH) + '"' + ev({ input: (e) => setState({ ht: Number(e.target.value), hplay: false }) }) + ' aria-label="지도 시각 바꾸기, 밤 9시부터 새벽 2시까지" class="tr" style="position: absolute; left: 0; right: 0; top: 2px"></div>' +
            '<div style="position: relative; height: 14px; font-size: 11px; color: var(--fg-4)">' + ticks + '</div></div>' +
            '<div class="lcd hbar-clk" style="flex: none; text-align: right; font-size: 28px; color: var(--y)">' + CLOCKBOX(tH) + '</div>' +
            '<button type="button"' + ev({ click: set({ ht: null, hplay: false }) }) + ' style="height: 36px; padding: 0 14px; flex: none; border-radius: 999px; border: 1px solid var(--fg); background: transparent; color: var(--fg); font-size: 14px; font-weight: 700; cursor: pointer">현재시각</button></div>';
        }
        if (s.phase === 'pick') out += pickHtml(choose, swap);
      }
      out += '</section>';
    }

    // ===== 2. 꺼지는 내 지도: 내 출발역에서 지금 떠나면 닿는 역만 불빛으로 =====
    if (s.screen === 'reach') {
      const R = reachOf(s.from);
      const qt = s.qt == null ? NOW : s.qt;
      const radar = s.rview === 'radar' && window.MAKCHA_RADAR && LATLON;
      out += '<section data-k="reach"' + (radar ? ' class="radar-on"' : '') + ' style="position: absolute; top: var(--hd, 96px); left: 0; right: 0; bottom: 0; display: flex" aria-label="지금 갈 수 있는 역">';
      out += '<aside class="scroll" style="width: 380px; flex: none; padding: 24px 24px 28px; overflow-y: auto; background: #18191C; border-right: 1px solid #1F2023">' + reachHtml({ R, qt, openPick, choose }) + '</aside>';
      out += '<div style="position: relative; flex: 1; min-width: 0; background: #111214">';
      out += '<div class="rview" role="group" aria-label="보기 바꾸기">' + [['map', '지도'], ['radar', '레이더']].map(([k, l]) => '<button type="button"' + ev({ click: set({ rview: k }) }) + ' aria-pressed="' + ((radar ? 'radar' : 'map') === k) + '">' + l + '</button>').join('') + '</div>';
      if (radar) {
        radarSync(qt);
        out += window.MAKCHA_RADAR.html(ev);
      } else {
      const zq = s.zq || defZ('zq');
      const nq = net(qt, zq.z, { dimLines: false, reach: R });
      const hQ = mapHandlers('zq', 'meet', 1, MAX_ZOOM);
      const fromMark = fromMarkSvg(nq.scale);
      out += mapWrap(hQ, mapSvg({ vb: vbStr(view(zq)), mode: 'meet', n: nq, extra: fromMark }));
      out += '<div style="position: absolute; top: 20px; right: 20px; z-index: 5">' + zoomBtns(hQ) + '</div>';
      out += '<div style="position: absolute; left: 20px; bottom: 20px; z-index: 5; display: flex; align-items: center; gap: 14px; padding: 8px 14px; border-radius: 8px; background: rgba(16,16,18,.9); border: 1px solid #323338; font-size: 12px; color: #C2C1BB"><span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 9px; height: 9px; background: #E2E1DB"></span>갈 수 있는 역</span><span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 9px; height: 9px; background: #45464C"></span>막차 끊긴 역</span></div>';
      }
      out += '</div></section>';
    }

    // ===== 4. 다른 역 막차 =====
    if (s.screen === 'near') {
      const qt = s.qt == null ? NOW : s.qt, near = nearBoard(qt);
      const zn = s.zn || (near.shown.length ? insideMap(boxOf([FROMPT].concat(near.shown.map((r) => [ST[r.j][1], ST[r.j][2]])))) : defZ('zn'));
      const nn = net(qt, zn.z, { dimLines: false, reach: reachOf(s.from) });
      const hN = mapHandlers('zn', 'meet', 1, MAX_ZOOM, zn);
      out += '<section data-k="near" style="position: absolute; top: var(--hd, 96px); left: 0; right: 0; bottom: 0; display: flex" aria-label="다른 역 막차">' +
        '<aside class="scroll" style="width: 380px; flex: none; padding: 24px 24px 28px; overflow-y: auto; background: #18191C; border-right: 1px solid #1F2023">' + nearHtml({ qt, near, swap }) + '</aside>' +
        '<div style="position: relative; flex: 1; min-width: 0; background: #111214">' + mapWrap(hN, mapSvg({ vb: vbStr(view(zn)), mode: 'meet', n: nn, extra: nearMarks(near, nn.scale) + fromMarkSvg(nn.scale) })) +
        '<div style="position: absolute; top: 20px; right: 20px; z-index: 5">' + zoomBtns(hN) + '</div></div></section>';
    }

    // ===== 3. 내 막차 =====
    const transfers = has ? P.s.slice(1).map(g => g[1]) : [];
    const destPt = Rails.points[D];
    const routeD = has ? Rails.route(P.s) : PL([FROMPT,destPt]);
    const walkD = P.walk ? PL([FROMPT, Rails.points[P.walk.at]]) : '';   // 근처 역까지 걸어가는 길 (직선, 점선으로)
    LEGS = has ? P.s.map((g) => ({ d: Rails.route([g]), c: LC(g[0]) })) : null; LEGS_D = routeD;
    LEGS_ST = has ? new Set([].concat(...P.s.map((g) => g[7]))) : null;
    const marks = (k) => [{ x: FROMPT[0], y: FROMPT[1], r: k.r0, c: '#F3F1E7', label: '' + ON + '', lx: FROMPT[0], ly: FROMPT[1] + 2.2 * k.off, anchor: 'middle', tc: '#F3F1E7', fs: k.fs }]
      .concat(P.walk ? [{ x: Rails.points[P.walk.at][0], y: Rails.points[P.walk.at][1], r: k.r0, c: '#F3F1E7', label: '도보 ' + P.walk.min + '분 · ' + ST[P.walk.at][0] + ' 탑승', lx: Rails.points[P.walk.at][0] + 1.2 * k.off, ly: Rails.points[P.walk.at][1] - 0.6 * k.off, anchor: 'start', tc: '#F3F1E7', fs: k.fs }] : [])
      .concat(transfers.map((i) => ({ x: Rails.points[i][0], y: Rails.points[i][1], r: k.r1, c: '#F3F1E7', label: ST[i][0], lx: Rails.points[i][0] + 1.2 * k.off, ly: Rails.points[i][1] + 0.4 * k.off, anchor: 'start', tc: '#E2E1DB', fs: k.fs })))
      .concat([{ x: destPt[0], y: destPt[1], r: k.r0, c: '#F3F1E7', label: dName, lx: destPt[0] + 1.3 * k.off, ly: destPt[1] + 0.4 * k.off, anchor: 'start', tc: '#F3F1E7', fs: k.fs }]);

    const destLast = MAP.stOff[D];
    const rem = has ? lv - NOW : 0;

    if (s.screen === 'result') {
      const zr = insideMap(s.zr || (has ? routeBox(P) : defZ('zr')));
      const bus = nbOn() ? nbShape(P) : null;   // N버스 카드를 눌러 노선을 보는 중
      const nr = net(NOW, zr.z, { dimLines: true });
      const rk = mk(nr);
      let rD = routeD, rW = walkD, rKey = D + '-' + (P.walk?.at ?? ''), rM = marks(rk);
      if (bus) {
        const own = (k, p, label, dy) => ({ x: p[0], y: p[1], r: k.r0, c: '#F3F1E7', label, lx: p[0] + 1.3 * k.off, ly: p[1] + dy * k.off, anchor: 'start', tc: '#F3F1E7', fs: k.fs });
        LEGS = bus.lines.map((p) => ({ d: PL(p), c: '#5AA0FF' }));
        LEGS_D = rD = LEGS.map((g) => g.d).join(''); LEGS_ST = new Set();
        rKey = 'nb-' + bus.nos.join('-') + '-' + nbKey(); rW = '';
        rM = [own(rk, FROMPT, ON, 2), own(rk, destPt, dName, 2)];
        if (bus.a) {
          const p0 = bus.pts[0], p1 = bus.pts[bus.pts.length - 1];
          rW = PL([FROMPT, p0]) + PL([p1, destPt]);   // 역 ↔ 정류장은 걷기 (직선, 점선)
          rM = rM.concat([Object.assign(own(rk, p0, bus.nos[0] + ' 승차', -.7), { r: rk.r1, c: '#5AA0FF' }), Object.assign(own(rk, p1, '하차', -.7), { r: rk.r1, c: '#5AA0FF' })]);
        }
      }
      const hR = mapHandlers('zr', 'meet', 1, MAX_ZOOM, zr);
      out += '<section data-k="panel" style="position: absolute; top: var(--hd, 96px); left: 0; right: 0; bottom: 0; display: flex" aria-label="내 막차">';
      out += '<aside class="scroll" style="width: 380px; flex: none; padding: 24px 24px 28px; overflow-y: auto; background: #18191C; border-right: 1px solid #1F2023">';
      out += resultHtml({ P, has, dName, lv, rem, destLast, openPick, set, choose, D, swap });
      out += '</aside><div class="rmap" style="position: relative; flex: 1; min-width: 0; background: var(--ink)">';
      const rHit = s.redit ? ST.map((x, i) => ({ x: Rails.points[i][0], y: Rails.points[i][1], r: (9 / nr.k).toFixed(1), name: x[0], pick: () => { if (!moved) reditPick(i); } })) : null;
      out += mapWrap(hR, mapSvg({ vb: vbStr(view(zr)), mode: 'meet', n: nr, route: rD, walk: rW, routeKey: rKey, k: rk, marks: rM, stHit: rHit }));
      out += '<div style="position: absolute; top: 20px; right: 20px; z-index: 5; display: flex; flex-direction: column; align-items: flex-end; gap: 12px">' + zoomBtns(hR) + '</div>';
      if (bus) out += '<div style="position: absolute; left: 20px; bottom: 20px; z-index: 5; display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-radius: 8px; background: rgba(16,16,18,.9); border: 1px solid #323338; font-size: 12px; color: #C2C1BB"><span style="width: 22px; height: 0; border-top: 3px solid #5AA0FF"></span> ' + esc(bus.nos.join(' → ')) + (bus.count ? ' · 정류장 ' + bus.count + '개 이동' : ' 전체 노선') + ' · 정류장을 이은 선</div>';
      out += '</div></section>';
    }

    // ===== 첫차 기다리기 =====
    if (s.screen === 'first') out += firstHtml({ set });

    // ===== 지도 자세히 =====
    if (s.screen === 'detail') {
      const zd = insideMap(s.zd || defZ('zd'));
      const vd = view(zd);
      const nd = net(NOW, zd.z, {});
      const dk = mk(nd);
      const hD = mapHandlers('zd', 'slice', 1, MAX_ZOOM, zd);
      const stHit = ST.map((x, i) => ({ x: Rails.points[i][0], y: Rails.points[i][1], r: (9 / nd.k).toFixed(1), name: x[0], pick: () => { if (!moved) setState({ popup: i }); } }));
      out += '<section data-k="detail" style="position: absolute; top: var(--hd, 96px); left: 0; right: 0; bottom: 0" aria-label="지도 자세히 보기">';
      out += mapWrap(hD, mapSvg({ vb: vbStr(vd), n: nd, route: routeD, walk: walkD, routeKey: D + "-" + (P.walk?.at ?? ""), k: dk, marks: marks(dk), stHit }));
      out += '<button type="button"' + ev({ click: set({ screen: 'result' }) }) + ' style="position: absolute; top: 20px; left: 20px; z-index: 5; height: 40px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--line-2); background: rgba(18,18,20,.92); color: var(--fg); font-size: 14px; cursor: pointer">↺ 되돌리기 <span style="color: var(--fg-3)">Esc</span></button>';
      out += '<div style="position: absolute; top: 20px; right: 20px; z-index: 5">' + zoomBtns(hD) + '</div>';
      if (s.popup >= 0) {
        const pi = s.popup;
        out += '<div class="rise" style="position: absolute; top: 90px; right: 80px; z-index: 6; width: 250px; padding: 12px; border-radius: 12px; background: var(--bg-2); border: 1.5px solid var(--y); box-shadow: 0 16px 40px rgba(0,0,0,.5)">' +
          '<div style="height: 96px; display: grid; place-items: center; border-radius: 8px; border: 1px dashed #45464C; color: var(--fg-3); font-size: 12px; text-align: center; padding: 8px">동네 이미지 넣을 자리</div>' +
          '<div style="margin-top: 10px; display: flex; align-items: center; gap: 6px"><b style="font-size: 16px">' + esc(ST[pi][0]) + '</b>' + MAP.stLines[pi].map(chip).map(chipHtml).join('') + '</div>' +
          '<div style="margin-top: 4px; font-size: 14px; color: var(--fg-2)">이 역 마지막 열차 ' + CLOCK(MAP.stOff[pi]) + '</div>' +
          '<div style="margin-top: 10px; display: flex; gap: 8px"><button type="button"' + ev({ click: () => choose(pi) }) + ' style="flex: 1; height: 36px; border-radius: 999px; border: 0; background: var(--y); color: var(--on-y); font-size: 14px; font-weight: 700; cursor: pointer">여기로 목적지 정하기</button><button type="button"' + ev({ click: set({ popup: -1 }) }) + ' aria-label="닫기" style="width: 36px; height: 36px; border-radius: 999px; border: 1px solid var(--line-2); background: transparent; color: var(--fg); cursor: pointer">✕</button></div></div>';
      }
      out += '<div class="mini" style="position: absolute; left: 20px; bottom: 20px; z-index: 5; width: 200px; height: 172px; border-radius: 8px; overflow: hidden; border: 1px solid #45464C; background: #111214">' + Mega.html + '<svg style="position:absolute;inset:0;width:100%;height:100%" viewBox="-70 48 859 713" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
        '<path d="' + routeD + '" fill="none" stroke="#F3F1E7" stroke-width="8"></path>' +
        '<rect x="' + vd.x.toFixed(1) + '" y="' + vd.y.toFixed(1) + '" width="' + vd.w.toFixed(1) + '" height="' + vd.h.toFixed(1) + '" fill="rgba(243,241,231,.12)" stroke="#F3F1E7" stroke-width="5"></rect></svg></div>';
      out += '<div class="zoom-readout" style="position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 5; height: 34px; padding: 0 16px; display: flex; align-items: center; border-radius: 999px; background: rgba(18,18,20,.92); border: 1px solid #323338; font-size: 14px; color: #E2E1DB">확대 ' + Math.round(zd.z) + ' / ' + MAX_ZOOM + ' · ' + esc(ST[nearest(zd.cx, zd.cy)][0]) + '</div>';
      out += '<div class="legend" style="position: absolute; right: 20px; bottom: 20px; z-index: 5; display: grid; grid-template-columns: auto auto; gap: 6px 14px; padding: 12px 14px; border-radius: 8px; background: rgba(18,18,20,.92); border: 1px solid #323338; font-size: 12px; color: #C2C1BB"><span><span style="display: inline-block; width: 16px; height: 3px; background: #F3F1E7; vertical-align: middle"></span> 내 노선</span><span><span style="display: inline-block; width: 8px; height: 8px; background: white; border-radius: 50%"></span> 일반역</span><span><span style="display: inline-block; width: 8px; height: 8px; background: #F3F1E7; border-radius: 50%"></span> 출발역</span><span><span style="display: inline-block; width: 8px; height: 8px; border: 1.5px solid #F3F1E7; background: #E2E1DB"></span> 환승역</span></div>';
      out += '<div class="map-help" style="position: absolute; left: 240px; bottom: 26px; z-index: 5; font-size: 11px; color: #9A9993">역 누르기: 그 역 마지막 열차 · 휠·드래그: 지도 이동</div>';

      out += '</section>';
    }

    // ===== 5. 대합실 =====
    if (s.screen === 'room') out += roomHtml({ P, has, dName, rem, routeD, marks, set });

    // ===== 07 다른 도시 · 08 해외도시 막차지도 · 09 화면 흐름도 =====
    if (s.screen === 'world') out += worldHtml({ set });
    if (s.screen === 'abroad') out += ABROAD;
    if (s.screen === 'flow') out += flowHtml({ openPick, goHome, set });

    // ===== 위 머리줄 =====
    if (!inIntro) {
      const navDefs = [['home', SCR.home[1], goHome], ['reach', SCR.reach[1], set({ screen: 'reach', menu: false, rOpen: false, rq: '', redit: null })], ['result', SCR.result[1], set({ screen: 'result', menu: false, redit: null })], ['near', SCR.near[1], set({ screen: 'near', menu: false, redit: null, zn: null })], ['first', SCR.first[1], set({ screen: 'first', zf: null, menu: false })], ['room', '대합실', set({ screen: 'room', menu: false })], ['world', '다른 도시', set({ screen: 'world', menu: false })], ['abroad', SCR.abroad[1], set({ screen: 'abroad', menu: false })]];
      const cur = s.screen === 'detail' ? 'result' : s.screen;
      out += '<header style="position: absolute; top: 0; left: 0; right: 0; z-index: 30; background: var(--ink)">' +
        '<div class="topbar" style="height: 56px; display: flex; align-items: center; gap: 16px; padding: 0 28px; border-bottom: 1px solid #1F2023">' +
        (['reach', 'result', 'near', 'first', 'room'].includes(s.screen) ? '<button type="button" class="sideb"' + ev({ click: () => setState({ sideOff: !S.sideOff }) }) + ' aria-label="' + (s.sideOff ? '사이드바 펼치기' : '사이드바 접기') + '" aria-expanded="' + !s.sideOff + '"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="3.5" width="15" height="13" rx="2"/><path d="M8 3.5v13"/></svg></button>' : '') +
        '<button type="button" class="route-b"' + ev({ click: () => openPick('dest') }) + ' title="출발·도착 다시 고르기" style="display: flex; align-items: center; gap: 10px; background: transparent; border: 0; padding: 0; color: var(--fg); cursor: pointer"><span class="route-t">' + esc(ON) + (s.picked ? ' → ' + esc(dName) : '') + '</span></button>' +
        '<nav class="topnav" style="position: absolute; left: 50%; transform: translateX(-50%); display: flex; gap: 4px" aria-label="주요 화면">' +
        navDefs.map(([k, label, fn]) => '<button type="button" class="navb' + (cur === k ? ' on' : '') + '"' + ev({ click: fn }) + (cur === k ? ' aria-current="page"' : '') + '><i>' + SCR[k][0] + '</i>' + label + '</button>').join('') + '</nav>' +
        '<div class="topr" style="margin-left: auto; min-width: 0; display: flex; align-items: center; gap: 10px">' +
        (OWN_CLOCK(s.screen) ? '' : timeMenu(s.screen === 'reach' || s.screen === 'near' ? (s.qt == null ? NOW : s.qt) : tH) +   // 다른 도시·해외도시 막차지도는 자기 요일과 시계를 써서 서울 시각·요일 버튼을 숨긴다
        // 시간표 요일: 누를 때마다 평일 ↔ 주말·공휴일. 모든 화면(꺼지는 서울·내 지도·내 막차·띠)이 이 요일을 따른다
        (() => { const d = S.screen === 'first' ? firstDay() : DAY(), o = d === 'wk' ? 'we' : 'wk', t = S.screen === 'first' ? null : autoDay(); return '<button type="button" class="pillb"' + ev({ click: () => setState({ day: S.screen === 'first' ? o : o === t ? null : o }) }) + ' aria-label="시간표 요일 ' + DAYNAME[d] + (d === t ? ' (오늘 날짜로 자동)' : '') + ', 눌러서 ' + DAYNAME[o] + '로 바꾸기"' + (d !== t ? ' style="border-color: #F3F1E7; color: #F3F1E7"' : '') + '>' + DAYNAME[d] + '</button>'; })()) +
        '<button type="button" class="snd"' + ev({ click: toggleSound }) + ' aria-label="' + (s.sound ? '소리 끄기' : '소리 켜기') + '" style="width: 36px; height: 36px; border: 0; background: transparent; color: ' + (s.sound ? '#F3F1E7' : '#83827C') + '; font-size: 18px; cursor: pointer">♪</button>' +
        (TALK ? '<a class="menub talkend" id="talkEnd" href="talk.html?end">결론<span>→</span></a>' : '') +
        '<button type="button" class="menub ic"' + ev({ click: set({ menu: true }) }) + ' aria-label="메뉴 열기" aria-expanded="' + s.menu + '"><span aria-hidden="true" style="display: inline-flex; flex-direction: column; gap: 3px"><i></i><i></i><i></i></span></button></div></div>' +
        (s.picked && !OWN_CLOCK(s.screen) ? approachHtml(P.s || []) : '') + '</header>';
      if (s.menu) {
        const go = (fn) => () => { setState({ menu: false }); fn(); };
        const items = navDefs.map(([k, label, fn]) => [SCR[k][0], label, go(fn), cur === k]).concat([[SCR.flow[0], '화면 흐름도', go(set({ screen: 'flow' })), cur === 'flow']]);
        const utils = (TALK ? [['발표 결론 화면', () => { location.href = 'talk.html?end'; }]] : []).concat(window.INSTALL && INSTALL.can() ? [['홈 화면에 추가', go(() => INSTALL.ask(showToast))]] : [], [['이야기 보기 (막차를 놓친 밤)', () => { location.href = 'story.html'; }], ['첫 화면 (우주에서 내려오기)', () => { location.href = 'index.html?space'; }], ['지도만 둘러보기', go(() => enterMap({ screen: 'home', p: 1, t: NOW }))], ['단축키 (?)', set({ help: true, menu: false })], ['연결 끊김 화면', set({ degraded: true, menu: false })], ['처음부터 다시', go(goHome)]]);
        out += '<div class="fsmenu" role="dialog" aria-label="메뉴"><div style="display: flex; align-items: center; justify-content: space-between; height: 56px; padding: 0 28px; border-bottom: 1.5px solid rgba(255,255,255,.55)"><span class="px" style="font-size: 18px">막지노선</span><button type="button" class="menub dark"' + ev({ click: set({ menu: false }) }) + ' aria-label="메뉴 닫기">닫기 ✕</button></div>' +
          '<div style="flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 0 28px">' + items.map(([n, l, fn, on], i) => '<button type="button" class="fsitem' + (on ? ' on' : '') + '"' + ev({ click: fn }) + ' style="animation-delay: ' + (0.04 * i + 0.1).toFixed(2) + 's"><i>(' + n + ')</i><span>' + l.replace(/내 /g, '내&nbsp;') + '</span><b aria-hidden="true">→</b></button>').join('') + '</div>' +
          '<div style="display: flex; gap: 28px; flex-wrap: wrap; padding: 20px 28px 26px; border-top: 1.5px solid rgba(255,255,255,.55)">' + utils.map(([l, fn]) => '<button type="button" class="fsutil"' + ev({ click: fn }) + '>' + l + '</button>').join('') + '<span style="margin-left: auto; font-size: 12px">시각화 2조 · 발표 2026.12.22</span></div></div>';
      }
    }
    if (navN > 0) {
      const sc = SCR[s.screen] || ['', ''];
      out += '<div data-k="wipe' + navN + '" class="wipe" aria-hidden="true"><span class="kicker" style="color: var(--ink)">(' + sc[0] + ')</span><span class="wipe-t">' + sc[1] + '</span></div>';
    }
    if (s.degraded) out += '<div role="alert" style="position: absolute; top: var(--hd, 96px); left: 0; right: 0; z-index: 45; display: flex; align-items: center; gap: 12px; padding: 10px 24px; background: #1F2023; border-bottom: 1px solid var(--y); font-size: 14px; color: #C2C1BB"><span style="font-size: 16px">⚠</span><span><b>실시간 연결 끊김</b> · 23:41 시간표 기준 · 막차 시각은 그대로 ' + EX + '</span><button type="button"' + ev({ click: () => { setState({ degraded: false }); showToast('다시 연결됨 (예시)'); } }) + ' style="margin-left: auto; height: 30px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--y); background: transparent; color: var(--y); font-size: 12px; font-weight: 700; cursor: pointer">다시 연결</button></div>';
    if (s.help) {
      const keys = [['?', '이 단축키 창 열기·닫기'], ['Esc', '창 닫기, 자세히 보기에서 돌아가기'], ['← →', '지도 시간 5분씩 옮기기'], ['Space', '지도 시간 재생·멈춤'], ['↑ ↓ Enter', '역 검색 결과 고르기'], ['휠 · 드래그', '지도 확대·축소, 옮기기']];
      out += '<div' + ev({ click: set({ help: false }) }) + ' style="position: absolute; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(3,5,11,.6)"><div class="rise"' + ev({ click: (e) => e.stopPropagation() }) + ' role="dialog" aria-label="단축키" style="width: 440px; max-width: calc(100% - 32px); padding: 24px; border-radius: 16px; background: var(--bg-2); border: 1px solid var(--line)"><div style="display: flex; align-items: center"><h2 style="margin: 0; font-size: 22px; font-weight: 700">단축키</h2><button type="button"' + ev({ click: set({ help: false }) }) + ' aria-label="닫기" style="margin-left: auto; width: 32px; height: 32px; border: 0; border-radius: 999px; background: transparent; color: var(--fg); font-size: 16px; cursor: pointer">✕</button></div><div style="margin-top: 14px; display: grid; gap: 10px">' +
        keys.map(([k, d]) => '<div style="display: flex; align-items: center; gap: 14px; font-size: 14px; color: var(--fg-2)"><kbd style="min-width: 86px; padding: 4px 8px; border-radius: 8px; border: 1px solid var(--line-2); border-bottom-width: 3px; background: var(--bg-1); color: var(--fg); font-family: inherit; font-size: 12px; text-align: center">' + k + '</kbd>' + d + '</div>').join('') + '</div></div></div>';
    }
    if (s.toastOn) out += '<div class="rise" role="status" style="position: absolute; left: 50%; bottom: 90px; transform: translateX(-50%); z-index: 50; padding: 12px 18px; border-radius: 8px; background: #F4F5F8; color: var(--on-y); font-size: 14px; font-weight: 500; box-shadow: 0 10px 30px rgba(0,0,0,.4)">' + esc(s.toast) + '</div>';
    return out;
  }

  function toggleSound() { const on = !S.sound; setState({ sound: on }); if (on) setTimeout(() => beep(520), 10); showToast(on ? '소리 켬 (효과음 예시)' : '소리 끔'); }

  function coachHtml(c) {
    const box = (pos, title, body, last) => '<div class="rise" role="dialog" aria-label="처음 쓰는 분 안내" style="position: absolute; ' + pos + '; z-index: 31; width: 340px; padding: 18px 20px; border-radius: 12px; background: var(--fg); color: var(--on-y)"><div style="font-size: 12px; color: #83827C">' + c + ' / 3</div><div style="margin-top: 6px; font-size: 18px; font-weight: 700">' + title + '</div><div style="margin-top: 6px; font-size: 14px; line-height: 1.5; color: var(--line-2)">' + body + '</div><div style="margin-top: 14px; display: flex; gap: 8px; justify-content: flex-end">' +
      (last ? '' : '<button type="button"' + ev({ click: () => setState({ coach: 0 }) }) + ' style="height: 34px; padding: 0 12px; border: 0; background: transparent; color: var(--fg-4); font-size: 14px; cursor: pointer">건너뛰기</button>') +
      '<button type="button"' + ev({ click: () => setState({ coach: S.coach >= 3 ? 0 : S.coach + 1 }) }) + ' style="height: 34px; padding: 0 16px; border-radius: 999px; border: 0; background: var(--on-y); color: var(--fg); font-size: 14px; font-weight: 700; cursor: pointer">' + (last ? '다 봤어요' : '다음') + '</button></div></div>';
    let s = '<div style="position: absolute; inset: var(--hd, 96px) 0 0 0; z-index: 30; background: rgba(3,5,11,.55)"></div>';
    if (c === 1) s += box('left: 50%; bottom: 182px; transform: translateX(-50%)', '도착역부터 골라요', '‘목적지’ → 도착역 선택 → 내 막차');
    if (c === 2) s += box('left: 50%; bottom: 112px; transform: translateX(-50%)', '시간을 앞뒤로 움직여 봐요', '시간 막대 끌기 · 키보드 ← →');
    if (c === 3) s += box('right: 24px; top: 160px', '노선을 눌러 봐요', '그 노선 막차 시각·남은 시간 · 휠·핀치: 확대 · ?: 단축키', true);
    return s;
  }

  // ===== 경로 카드: 출발 · 도착 두 줄과 ⇅ 바꾸기 (지도 앱처럼) =====
  // active: 지금 입력 중인 칸('from' | 'dest' | null), field(k): 그 칸에 넣을 내용(입력칸), onRow(k): 칸을 눌렀을 때, onSwap: ⇅
  function routeCard({ active, field, onRow, onSwap }) {
    const row = (k) => {
      const isFrom = k === 'from', i = isFrom ? S.from : S.dest;
      const tag = '';
      const dot = '';
      const label = '<span style="flex: none; width: 30px; font-size: 12px; color: #9A9993">' + (isFrom ? '출발' : '도착') + '</span>';
      if (active === k) return '<div style="display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 6px 0 12px; border-radius: 8px; border: 2px solid #F3F1E7; background: #18191C">' + dot + label + field(k) + '</div>';
      return '<button type="button"' + ev({ click: () => onRow(k) }) + ' aria-label="' + (isFrom ? '출발역' : '도착역') + ' 지우고 다시 고르기, 지금 ' + esc(ST[i][0]) + '" style="display: flex; align-items: center; gap: 10px; width: 100%; height: 52px; padding: 0 12px; border-radius: 8px; border: 2px solid transparent; background: transparent; color: #F3F1E7; font-family: inherit; text-align: left; cursor: pointer">' + dot + label +
        '<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; font-weight: 700">' + esc(ST[i][0]) + tag + '</span><span aria-hidden="true" style="flex: none; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 50%; background: transparent; font-size: 11px; color: #9A9993">✕</span></button>';
    };
    return '<div style="position: relative; display: flex; align-items: center; gap: 8px; padding: 6px; border-radius: 12px; background: #18191C; border: 1px solid #323338">' +
      '<div style="flex: 1; min-width: 0">' + row('from') + '<div style="height: 1px; margin: 0 12px; background: #28292D"></div>' + row('dest') + '</div>' +
      '<button type="button"' + ev({ click: onSwap }) + ' aria-label="출발역과 도착역 바꾸기" title="출발 ⇄ 도착" style="flex: none; width: 40px; height: 40px; border-radius: 50%; border: 1px solid #45464C; background: #1F2023; color: #F3F1E7; font-size: 18px; cursor: pointer">⇅</button></div>';
  }

  // ===== 2. 목적지 창 =====
  function pickHtml(choose, swap) {
    const s = S;
    const isFrom = s.pickFor === 'from';
    const other = isFrom ? s.dest : s.from;   // 반대쪽 칸에 이미 고른 역은 목록에서 뺀다
    const q = (s.q || '').trim();
    let results = [];
    if (q) {
      findSt(q, other, 4).forEach(([n, i], k) => {
        results.push(Object.assign({ i, chips: MAP.stLines[i].map(chip) }, splitHit(n, q)));
        const pp = plan(i);
        if (k === 0 && pp.n) results.push({ i, pre: n, hit: '', post: '역 근처 N버스 (' + pp.n[0].join(' → ') + ')', chips: [NCHIP] });
      });
      results = results.slice(0, 5);
    }
    const sel = Math.min(s.sel, Math.max(0, results.length - 1));
    const forNow = s.pickFor, scrNow = s.screen;
    const onKey = (e) => {
      // 한글 입력 중 Enter 는 두 번 들어온다. 이미 고른 뒤(화면이 바뀌기 전)의 두 번째 Enter 는 무시해야 출발·도착이 뒤바뀌지 않는다
      if (e.key === 'Enter' && (S.pickFor !== forNow || S.screen !== scrNow)) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); setState({ sel: Math.min(results.length - 1, sel + 1) }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setState({ sel: Math.max(0, sel - 1) }); }
      else if (e.key === 'Enter' && results[sel]) choose(results[sel].i);
    };
    let o = '<div' + ev({ click: () => enterMap() }) + ' style="position: absolute; inset: var(--hd, 96px) 0 0 0; z-index: 20; display: grid; place-items: center; background: rgba(5,7,13,.35)" class="pickwrap">';
    o += '<div class="rise"' + ev({ click: (e) => e.stopPropagation() }) + ' role="dialog" aria-label="' + (isFrom ? '출발역' : '도착역') + ' 고르기" style="position: relative; width: 440px; max-width: calc(100% - 32px); padding: 48px 14px 14px; border-radius: 16px; background: #1F2023; border: 1px solid #323338; box-shadow: 0 24px 60px rgba(0,0,0,.55)">';
    o += '<button type="button"' + ev({ click: () => setState({ phase: 'map', pickMap: true }) }) + ' aria-label="창 닫고 지도에서 역 고르기" title="닫고 지도에서 고르기 (Esc)" style="position: absolute; top: 14px; right: 14px; width: 36px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 8px; background: transparent; color: var(--fg-3); font-size: 18px; cursor: pointer">✕</button>';
    // 지금 고르는 칸은 입력칸, 다른 칸은 누르면 그 칸으로 옮겨 간다
    const field = (k) => '<input id="pickq" value="' + esc(s.q) + '"' + ev({ input: (e) => setState({ q: e.target.value, sel: 0 }), keydown: onKey }) + ' placeholder="역 이름이나 초성 (예: 노원, ㄴㅇ)" aria-label="' + (k === 'from' ? '출발역' : '도착역') + ' 검색" autocomplete="off" style="flex: 1; min-width: 0; height: 44px; padding: 0 6px; border: 0; background: transparent; color: #F3F1E7; font-size: 16px; font-weight: 700; font-family: inherit; outline: none">' +
      (s.q ? '<button type="button"' + ev({ click: () => setState({ q: '', sel: 0 }) }) + ' aria-label="입력 지우기" style="flex: none; width: 32px; height: 32px; border: 0; border-radius: 50%; background: #323338; color: #C2C1BB; font-size: 14px; cursor: pointer">✕</button>' : '');
    o += routeCard({ active: s.pickFor, field, onRow: (k) => setState({ pickFor: k, q: '', sel: 0 }), onSwap: swap });
    // 아래 칸은 높이가 늘 같다: 입력 전에는 빠른 선택, 입력하면 검색 결과가 같은 자리에 나온다 (글자를 칠 때마다 창이 커졌다 작아졌다 하지 않게)
    const rowHtml = (r, on) => '<button type="button"' + ev({ click: () => choose(r.i) }) + ' style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 0 14px; border: 0; border-radius: 8px; text-align: left; font-family: inherit; font-size: 16px; cursor: pointer; color: #F3F1E7; ' + (on ? 'background: #323338; font-weight: 700' : 'background: transparent; font-weight: 400') + '"><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400">' + (r.home ? homeLabel : esc(r.pre)) + '<b style="color: #F3F1E7; font-weight: 700">' + esc(r.hit) + '</b>' + esc(r.post) + '</span><span style="display: flex; gap: 6px; flex-shrink: 0">' + r.chips.map(chipHtml).join('') + '</span></button>';
    o += '<div class="scroll picklist">';
    if (results.length) {
      o += results.map((r, k) => rowHtml(r, k === sel)).join('');
    } else if (q) {
      const f = q[0];
      const c = ST.map((x, i) => [x[0], i]).filter(([n, i]) => i !== other && (n[0] === f || choOf(n)[0] === choOf(f)[0])).sort((a, b) => (b[0][0] === f) - (a[0][0] === f)).slice(0, 3);
      const sug = (c.length ? c : RECENT.map((i) => [ST[i][0], i]));
      o += '<div style="padding: 16px 4px 8px; font-size: 14px; color: #9A9993">맞는 역 없음 · 이 역인가요?</div><div style="display: flex; gap: 8px; flex-wrap: wrap; padding: 0 4px">' + sug.map(([n, i]) => '<button type="button" class="chip-btn"' + ev({ click: () => choose(i) }) + '>' + esc(n) + '</button>').join('') + '</div>';
    } else {
      // 빠른 선택: 출발 칸이면 현재 위치, 도착 칸이면 집, 그 밑에 최근 역
      const quick = (isFrom ? [startChoice] : [['노원', NOWON]]).concat(RECENT.map((i) => [ST[i][0], i])).filter(([l, i]) => i !== other);
      o += '<div style="padding: 4px 14px 6px; font-size: 11px; color: #9A9993">' + (isFrom ? '빠른 선택' : '최근') + '</div>' +
        quick.map(([l, i]) => rowHtml({ i, pre: l, hit: '', post: '', home: i === NOWON && !isFrom, chips: MAP.stLines[i].map(chip) }, false)).join('');
    }
    o += '</div><div aria-hidden="' + !results.length + '" style="margin-top: 6px; text-align: right; font-size: 11px; color: #83827C; visibility: ' + (results.length ? 'visible' : 'hidden') + '">↑↓ 고르고 엔터</div>';
    return o + '</div></div>';
  }

  // ===== 2. 꺼지는 내 지도: 출발역 칸 (화면을 떠나지 않고 그 자리에서 검색) =====
  function reachFromHtml(tag) {
    const s = S;
    const pick = (i) => { setState({ from: i, rOpen: false, rq: '', rsel: 0, zq: null }); beep(880); };
    if (!s.rOpen) {
      return '<button type="button"' + ev({ click: () => setState({ rOpen: true, rq: '', rsel: 0 }) }) + ' aria-label="출발역 바꾸기, 지금 ' + esc(ON) + '" style="display: flex; align-items: center; gap: 10px; width: 100%; height: 52px; padding: 0 14px; border-radius: 12px; border: 1px solid #323338; background: #18191C; color: #F3F1E7; font-family: inherit; text-align: left; cursor: pointer"><span aria-hidden="true" style="width: 10px; height: 10px; background: #F3F1E7"></span><span style="font-size: 12px; color: #9A9993">출발</span><span style="flex: 1; font-size: 16px; font-weight: 700">' + esc(ON) + tag + '</span><span style="font-size: 12px; color: #C9C7BE">변경</span></button>';
    }
    const q = (s.rq || '').trim();
    const res = findSt(q, s.from, 5);
    const sel = Math.min(s.rsel || 0, Math.max(0, res.length - 1));
    const onKey = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setState({ rsel: Math.min(res.length - 1, sel + 1) }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setState({ rsel: Math.max(0, sel - 1) }); }
      else if (e.key === 'Enter' && q && res[sel]) pick(res[sel][1]);
      else if (e.key === 'Escape') setState({ rOpen: false, rq: '' });
    };
    let o = '<div style="display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 6px 0 14px; border-radius: 12px; border: 2px solid #F3F1E7; background: #18191C"><span aria-hidden="true" style="width: 10px; height: 10px; background: #F3F1E7"></span><span style="font-size: 12px; color: #9A9993">출발</span>' +
      '<input id="reachq" value="' + esc(s.rq || '') + '"' + ev({ input: (e) => setState({ rq: e.target.value, rsel: 0 }), keydown: onKey }) + ' placeholder="역 이름이나 초성 (예: 강남, ㄱㄴ)" aria-label="출발역 검색" autocomplete="off" style="flex: 1; min-width: 0; height: 44px; border: 0; background: transparent; color: #F3F1E7; font-size: 16px; font-weight: 700; font-family: inherit; outline: none">' +
      '<button type="button"' + ev({ click: () => setState({ rOpen: false, rq: '' }) }) + ' style="flex: none; height: 32px; padding: 0 10px; border: 0; border-radius: 999px; background: #323338; color: #C2C1BB; font-size: 12px; cursor: pointer">취소</button></div>';
    o += '<div style="margin-top: 6px; padding: 6px; border-radius: 12px; background: #18191C; border: 1px solid #323338">';
    // 목록 칸은 높이가 늘 같다: 입력 전에는 빠른 선택(현재 위치와 최근 역), 입력하면 검색 결과
    const list = q ? res : [startChoice].concat(RECENT.map((i) => [ST[i][0], i])).filter(([l, i]) => i !== s.from);
    o += '<div class="scroll reachlist">';
    if (list.length) o += list.map(([n, i], k) => { const h = q ? splitHit(n, q) : { pre: n, hit: '', post: '' }; return '<button type="button"' + ev({ click: () => pick(i) }) + ' style="display: flex; align-items: center; gap: 8px; width: 100%; min-height: 42px; padding: 0 10px; border: 0; border-radius: 8px; text-align: left; font-family: inherit; font-size: 16px; cursor: pointer; color: #F3F1E7; background: ' + (q && k === sel ? '#323338' : 'transparent') + '"><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">' + esc(h.pre) + '<b style="color: #F3F1E7">' + esc(h.hit) + '</b>' + esc(h.post) + '</span><span style="display: flex; gap: 4px; flex-shrink: 0">' + MAP.stLines[i].map((id) => chipHtml(chip(id))).join('') + '</span></button>'; }).join('');
    else o += '<div style="padding: 8px 6px; font-size: 14px; color: #9A9993">' + (q ? '맞는 역 없음' : '역 이름 입력') + '</div>';
    o += '</div>';
    return o + '</div>';
  }

  // 레이더(js/radar.js)에 역·시각·출발역을 넘긴다. 역 막차 = 끝까지 가는 마지막 열차 (js/radar-last.js, 요일별)
  const radarLast = {};
  let radarColors = null;
  function radarSync(t) {
    const day = DAY(), src = (window.RADAR_LAST || {})[day] || {};
    const last = radarLast[day] || (radarLast[day] = ST.map((q) => (src[q[0]] == null ? null : src[q[0]])));
    radarColors = radarColors || ST.map((_, i) => { const c = [...new Set(MAP.stLines[i].map(LC))]; return c.length ? c : ['#9A9993']; });
    window.MAKCHA_RADAR.sync({ st: ST, ll: LATLON, colors: radarColors, last, t, from: S.from, walk: WALK_PER_MIN, redraw: () => setState({}),
      pick: (i) => setState({ from: i, rOpen: false, rq: '', rsel: 0, zq: null }) });
  }

  // 시간 막대 + 재생 (02·04가 같이 씀)
  function timeBar(qt) {
    const s = S;
    const play = () => setState({ qplay: !S.qplay, qt: S.qt == null || S.qt >= 300 ? 0 : S.qt });
    let o = '<div style="margin-top: 16px; display: flex; align-items: center; gap: 10px">' +
      '<button type="button"' + ev({ click: play }) + ' aria-label="' + (s.qplay ? '일시정지' : '21:00부터 재생') + '" style="width: 40px; height: 40px; flex: none; border-radius: 50%; border: 0; background: #F3F1E7; color: #111214; font-size: 14px; cursor: pointer">' + (s.qplay ? '❚❚' : '▶') + '</button>' +
      '<input type="range" min="0" max="300" step="1" value="' + Math.round(qt) + '"' + ev({ input: (e) => setState({ qt: Number(e.target.value), qplay: false }) }) + ' aria-label="시각 바꾸기, 밤 9시부터 새벽 2시까지" class="tr" style="flex: 1">' +
      '<button type="button"' + ev({ click: () => setState({ qt: null, qplay: false }) }) + ' style="height: 32px; padding: 0 12px; flex: none; border-radius: 999px; border: 1px solid #FF7A66; background: transparent; color: #FF7A66; font-size: 12px; font-weight: 700; cursor: pointer">지금</button></div>';
    o += '<div style="display: flex; justify-content: space-between; margin-top: 2px; font-size: 11px; color: #83827C"><span>21:00</span><span>23:00</span><span>01:00</span><span>02:00</span></div>';
    return o;
  }

  // 지도 위 출발역 이름 (02·04)
  const fromMarkSvg = (scale) => '<g transform="translate(' + FROMPT.join(' ') + ') scale(' + 1 / scale + ')"><text y="-12" text-anchor="middle" font-size="12" font-weight="700" fill="#F3F1E7" stroke="#111214" stroke-width="3" paint-order="stroke">' + esc(ON) + ' 출발</text></g>';

  // ===== 4. 다른 역 막차 (예전 03의 "여기서 막차 탈 수 있어요") =====
  // 출발역에서 걸어갈 만한 역마다, 거기서 타면 도착역까지 가는 막차가 몇 시인지.
  // 걸어가는 시간을 빼서 '출발역에서 몇 시에 나서야 하는지'까지 보여 준다. 걷는 시간 = 직선 거리 × 1.3 ÷ 분당 67m
  // 출발역을 다시 지나가는 길(되돌아가서 같은 열차를 타는 셈)은 뺀다
  const ORG_DEF = 2000, ORG_TOP = 5;
  function nearBoard(now) {
    const D = S.dest, base = plan(D), has = !!(base.s && base.s.length), rad = S.orgR || ORG_DEF;
    const all = nearOf(S.from, rad).filter((r) => r.j !== D).map((r) => Object.assign(r, { p: plan(D, r.j) })).filter((r) => r.p.s && r.p.s.length);
    const cand = all.filter((r) => !r.p.s.some((g) => g[7].indexOf(S.from) >= 0)).map((r) => {
      const walk = walkMin(r.m * 1.3), go = Math.floor(r.p.lv) - walk;
      return Object.assign(r, { walk, go, st: go >= now ? 0 : r.p.lv >= now ? 1 : 2 });   // 0 걸어서 탈 수 있음, 1 걸어서는 늦음, 2 떠남
    });
    // 이미 떠난 역은 빼고 보여 준다 (직접 고른 역은 남긴다). 모두 떠났으면 흐리게라도 보여 줘서 몇 시까지였는지 알게 한다
    const live = cand.some((r) => r.st < 2);
    const rows = cand.filter((r) => !live || r.st < 2 || r.j === S.board).sort((a, b) => a.st - b.st || b.p.lv - a.p.lv || a.m - b.m);
    return { base, has, rad, rows, shown: S.orgAll ? rows : rows.slice(0, ORG_TOP), live, back: all.length - cand.length };
  }
  // 지도 위: 목록에 나온 역마다 고리 (이름은 지도에 이미 있고 시각은 목록에 있어 글자는 겹치지 않게 뺀다)
  function nearMarks(near, scale) {
    return near.shown.map((r) => '<circle cx="' + ST[r.j][1] + '" cy="' + ST[r.j][2] + '" r="' + 7 / scale + '" fill="none" stroke="#F3F1E7" stroke-width="' + 3 / scale + '" opacity="' + (r.st ? .6 : 1) + '"></circle>').join('');
  }
  function nearHtml({ qt, near, swap }) {
    const { base, has, rad, rows, shown, back } = near, DN = ST[S.dest][0];
    let o = '<div class="kicker">(04) 다른 역 막차</div><h2 class="mega" style="margin: 6px 0 0; font-size: 28px">다른 역에서 타면?</h2>' +
      '<p style="margin: 6px 0 14px; font-size: 14px; line-height: 1.5; color: #9A9993">걸어갈 만한 역의 막차 · 누르면 내 막차에 그 역으로 표시</p>';
    o += routeCard({ active: S.redit, field: reditField, onRow: (k) => setState({ redit: k, rq2: '', rsel2: 0 }), onSwap: () => { swap(); setState({ screen: 'near' }); } });
    if (S.redit) o += reditList('역 이름 입력');
    o += '<div class="lcd led" style="margin-top: 18px; font-size: 64px; line-height: 1; color: #F3F1E7">' + CLOCKBOX(qt) + '</div>';
    o += '<p style="margin: 10px 0 0; font-size: 16px; font-weight: 700; line-height: 1.45; word-break: keep-all">' + esc(!has ? ON + ' → ' + DN + ' 지하철 경로 없음' : ON + '에서 바로 타면 막차 ' + base.ls + (base.lv < qt ? ' · 이미 출발' : '')) + '</p>';
    o += timeBar(qt);
    const box = (m) => '<button type="button" role="radio" aria-checked="' + (rad === m) + '"' + ev({ click: () => setState({ orgR: m, orgAll: false, zn: null }) }) +
      ' style="height: 32px; padding: 0 12px; border-radius: 999px; cursor: pointer; font-family: inherit; font-size: 12px; font-weight: 700; ' +
      (rad === m ? 'border: 1px solid #F3F1E7; background: #111214; color: #F3F1E7' : 'border: 1px solid #45464C; background: transparent; color: #9A9993') + '">' + radTxt(m) + '</button>';
    o += '<div style="margin-top: 20px; font-size: 16px; font-weight: 700">' + (near.live ? '여기서 막차 탈 수 있어요' : '다른 역 막차') + '</div>' +
      '<div role="radiogroup" aria-label="출발역 근처 역 찾는 범위" style="margin-top: 8px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap">' + box(1000) + box(1500) + box(2000) + '</div>';
    if (!near.live) o += '<div style="margin-top: 8px; font-size: 14px; line-height: 1.5; color: #9A9993">' + esc(radTxt(rad) + (rows.length ? ' 안 역은 막차가 모두 떠남' : ' 안에 탈 만한 역 없음')) + '</div>';
    o += '<div style="margin-top: 4px">' + shown.map((r) => {
      const d = has ? Math.round(r.p.lv - base.lv) : 0;
      const tag = !has ? '' : d > 0 ? '막차 +' + d + '분' : d < 0 ? '막차 −' + -d + '분' : '막차와 같음';
      const msg = r.st === 0 ? ON + ' ' + CLOCK(r.go) + ' 출발' : r.st === 1 ? '도보로 늦음 · 버스·택시' : '이미 출발';
      const on = r.j === S.board;   // 지금 내 막차에서 쓰는 탈 역
      return '<button type="button" aria-pressed="' + on + '"' + ev({ click: () => { if (S.qt != null) setNow(Math.round(S.qt)); setState({ board: r.j, screen: 'result', picked: true, redit: null, zr: null, alarmOn: false }); beep(880); } }) + ' style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: 64px; padding: 8px 12px; margin-top: 6px; border: ' + (on ? '2px solid #F3F1E7' : '1px solid #323338') + '; border-radius: 8px; background: ' + (on ? '#23242A' : '#111214') + '; color: #F3F1E7; font-family: inherit; text-align: left; cursor: pointer' + (r.st === 2 ? '; opacity: .6' : '') + '">' +
        '<span style="flex: 1; min-width: 0"><span style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap"><b style="font-size: 16px">' + esc(ST[r.j][0]) + '</b>' + MAP.stLines[r.j].map((id) => chipHtml(chip(id))).join('') + (on ? '<span style="font-size: 11px; font-weight: 700; color: #F3F1E7">✓ 선택</span>' : '') + '</span>' +
        '<span style="display: block; margin-top: 3px; font-size: 12px; color: #9A9993">도보 ' + r.walk + '분 · ' + (r.m / 1000).toFixed(1) + 'km</span>' +
        '<span style="display: block; margin-top: 2px; font-size: 12px; color: ' + ['#E2E1DB', '#C2C1BB', '#9A9993'][r.st] + '">' + esc(msg) + '</span></span>' +
        '<span style="flex: none; text-align: right"><span class="num" style="display: block; font-size: 22px; color: ' + (r.st === 2 ? '#9A9993' : '#F3F1E7') + '">' + r.p.ls + '</span><span style="display: block; font-size: 11px; color: #9A9993">' + r.p.as + ' 도착</span>' + (tag ? '<span style="display: block; font-size: 11px; color: #9A9993">' + esc(tag) + '</span>' : '') + '</span></button>';
    }).join('') + '</div>';
    if (rows.length > ORG_TOP) o += '<button type="button"' + ev({ click: () => setState({ orgAll: !S.orgAll }) }) + ' aria-expanded="' + !!S.orgAll + '" style="margin-top: 6px; width: 100%; height: 36px; border: 0; background: transparent; color: #9A9993; font-family: inherit; font-size: 14px; cursor: pointer">' + (S.orgAll ? '접기' : (rows.length - ORG_TOP) + '곳 더 보기') + '</button>';
    o += '<div style="margin-top: 10px; font-size: 11px; line-height: 1.5; color: #83827C">걷는 시간 = 직선거리 × 1.3, 분당 67m · KRIC ' + DAYNAME[DAY()] + ' 시간표' + (back ? ' · ' + esc(ON) + ' 경유 ' + back + '곳 제외' : '') + '</div>';
    return o;
  }

  // ===== 2. 꺼지는 내 지도 (왼쪽 판) =====
  function reachHtml({ R, qt, openPick, choose }) {
    const s = S;
    const all = [], live = [];
    for (let i = 0; i < ST.length; i++) { if (i === s.from || R[i] < -1e8) continue; all.push(i); if (R[i] > qt) live.push(i); }
    const pct = all.length ? Math.round(live.length / all.length * 100) : 0;
    const tag = '';
    let o = '<div class="kicker">(02) 지금 갈 수 있는 역</div><h2 class="mega" style="margin: 6px 0 0; font-size: 28px">지금 떠나면 어디까지?</h2>';
    o += '<p style="margin: 6px 0 14px; font-size: 14px; line-height: 1.5; color: #9A9993">' + (s.rview === 'radar' ? '주변 역까지 걸어가면 막차까지 몇 분 남나 · 종점까지 가는 막차 기준 · 역을 누르면 출발역 변경' : '불 켜진 역 = 갈 수 있는 역 · 막차 끊긴 역부터 꺼짐') + '</p>';
    o += reachFromHtml(tag);
    o += '<div class="lcd led" style="margin-top: 18px; font-size: 64px; line-height: 1; color: #F3F1E7">' + CLOCKBOX(qt) + '</div>';
    o += '<p style="margin: 10px 0 8px; font-size: 16px; font-weight: 700; line-height: 1.45">' + (live.length ? CLOCKBOX(qt) + ' ' + esc(ON) + ' 출발 → <span style="color: #F3F1E7">' + pad3(live.length) + '개 역</span> 가능' : CLOCKBOX(qt) + ' ' + esc(ON) + ' 출발 → 갈 수 있는 역 없음') + '</p>';
    o += '<div style="height: 8px; border-radius: 999px; background: #323338; overflow: hidden"><div style="width: ' + pct + '%; height: 100%; background: linear-gradient(90deg, #F3F1E7, #FF7A66)"></div></div>';
    o += '<div style="margin-top: 4px; font-size: 11px; color: #9A9993">21:00 대비 ' + pad3(pct) + '% (' + all.length + '개 역 중)</div>';
    o += timeBar(qt);
    // 곧 못 가게 되는 곳: 맨 위에 내 도착역, 그 아래 밤늦게 사람이 많은 주요 역(js/hubs.js) 중 마감이 빠른 순.
    // 마감 시각이 같은 역은 한 줄로 묶는다 ("사당 외 2곳"). 시각 = 출발역에서 타야 하는 마지막 시각
    const D0 = s.dest;
    const hubs = (window.HUBS || []).map((h) => IDX(h[0])).filter((i) => i >= 0 && i !== s.from && i !== D0 && R[i] > qt).sort((a, b) => R[a] - R[b]);
    const groups = [];
    hubs.forEach((i) => { const g = groups[groups.length - 1]; if (g && CLOCK(R[g[0]]) === CLOCK(R[i])) g.push(i); else groups.push([i]); });
    const row = (g, mine) => {
      const i = g[0], left = Math.round(R[i] - qt), gone = R[i] <= qt;
      const name = esc(ST[i][0]) + (g.length > 1 ? ' <span style="font-size: 12px; font-weight: 400; color: #9A9993">외 ' + (g.length - 1) + '곳</span>' : '');
      const title = g.length > 1 ? ' title="' + esc(g.map((k) => ST[k][0]).join(', ')) + '"' : '';
      return '<button type="button"' + title + ev({ click: () => setState({ pickFor: 'dest', pickBack: 'result' }) || choose(i) }) + ' style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: 50px; padding: 8px 12px; margin-top: 6px; border: 1px solid ' + (mine ? '#F3F1E7' : '#323338') + '; border-radius: 8px; background: #111214; color: #F3F1E7; font-family: inherit; text-align: left; cursor: pointer">' +
        '<span style="flex: 1; min-width: 0"><span style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap">' + (mine ? '<span style="font-size: 11px; font-weight: 700; color: #F3F1E7">내 도착역</span>' : '') + '<b style="font-size: 16px">' + name + '</b>' + (g.length > 1 ? '' : MAP.stLines[i].map((id) => chipHtml(chip(id))).join('')) + '</span></span>' +
        '<span style="flex: none; text-align: right">' + (gone
          ? '<span style="display: block; font-size: 14px; font-weight: 700; color: #FF7A66">끊김</span><span style="display: block; font-size: 11px; color: #9A9993">' + CLOCKBOX(R[i]) + ' 마감</span>'
          : '<span style="display: block"><span class="num" style="font-size: 22px; color: #F3F1E7">' + CLOCKBOX(R[i]) + '</span><span style="font-size: 12px; color: #C2C1BB">까지 탑승</span></span><span style="display: block; font-size: 12px; color: ' + (left <= 10 ? '#FF7A66' : '#9A9993') + '">' + durBox(left) + ' 남음</span>') + '</span></button>';
    };
    o += '<div style="margin-top: 20px"><div style="font-size: 16px; font-weight: 700">곧 끊기는 역</div><div style="margin-top: 2px; font-size: 12px; color: #9A9993">' + esc(ON) + ' 탑승 마감 시각 · 누르면 내 막차</div></div>';
    if (D0 !== s.from && R[D0] > -1e8) o += row([D0], true);
    if (!groups.length) o += '<div style="margin-top: 8px; font-size: 14px; color: #9A9993">' + (live.length ? '주요 역 모두 끊김' : '갈 수 있는 역 없음') + '</div>';
    o += '<div>' + groups.slice(0, 6).map((g) => row(g, false)).join('') + '</div>';
    o += '<div style="margin-top: 8px; font-size: 11px; line-height: 1.5; color: #83827C">주요 역: 23~01시 승차 많은 40곳 (2026.11 서울 열린데이터광장)</div>';
    o += '<div style="margin-top: 10px; font-size: 11px; line-height: 1.5; color: #83827C">시각 = ' + esc(ON) + ' 탑승 마감 · KRIC ' + DAYNAME[DAY()] + ' 시간표 · 환승 역별 5분 이상</div>';
    if (s.rview === 'radar') o += '<div style="margin-top: 10px; font-size: 11px; line-height: 1.5; color: #83827C">레이더 시각 = 그 역에서 끝까지 가는 마지막 열차 · 1~8호선 서울 열린데이터광장, 그 밖 KRIC · 걷는 시간 = 직선거리 × 1.3, 분당 67m</div>';
    return o;
  }

  // ===== 3. 내 막차 =====
  // 내 막차 화면에서 출발·도착 칸을 그 자리에서 고친다 (S.redit = 'from' | 'dest')
  function reditPick(i) {
    if (!S.redit) return;   // 한글 입력의 두 번째 Enter 등으로 이미 고친 뒤 또 불리면 무시 (안 그러면 출발·도착이 뒤바뀜)
    const f = S.redit === 'from', o = f ? (i === S.dest ? { from: i, dest: S.from } : { from: i }) : (i === S.from ? { dest: i, from: S.dest } : { dest: i });
    if (!f) remember(i);
    setState(Object.assign(o, { redit: null, rq2: '', zr: null, zn: null, picked: true })); beep(880);
  }
  function reditField(k) {
    const q = (S.rq2 || '').trim(), res = findSt(q, k === 'from' ? S.dest : S.from, 5), sel = Math.min(S.rsel2 || 0, Math.max(0, res.length - 1));
    const onKey = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setState({ rsel2: Math.min(res.length - 1, sel + 1) }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setState({ rsel2: Math.max(0, sel - 1) }); }
      else if (e.key === 'Enter' && res[sel]) reditPick(res[sel][1]);
      else if (e.key === 'Escape') { e.stopPropagation(); setState({ redit: null, rq2: '' }); }
    };
    return '<input id="redq" value="' + esc(S.rq2 || '') + '"' + ev({ input: (e) => setState({ rq2: e.target.value, rsel2: 0 }), keydown: onKey }) + ' placeholder="" aria-label="' + (k === 'from' ? '출발역' : '도착역') + ' 검색" autocomplete="off" style="flex: 1; min-width: 0; height: 44px; padding: 0 6px; border: 0; background: transparent; color: #F3F1E7; font-size: 16px; font-weight: 700; font-family: inherit; outline: none">' +
      '<button type="button"' + ev({ click: () => setState({ redit: null, rq2: '' }) }) + ' aria-label="고치기 그만두기" style="flex: none; width: 28px; height: 28px; border: 0; border-radius: 50%; background: #323338; color: #C2C1BB; font-size: 12px; cursor: pointer">✕</button>';
  }
  // 고치는 칸 아래 검색 결과 (empty: 입력 전 안내)
  function reditList(empty) {
    const s = S;
    const q = (s.rq2 || '').trim(), res = findSt(q, s.redit === 'from' ? s.dest : s.from, 5), sel = Math.min(s.rsel2 || 0, Math.max(0, res.length - 1));
    return '<div style="margin-top: 6px; padding: 6px; border-radius: 12px; background: #18191C; border: 1px solid #323338">' +
      (res.length ? res.map(([n, i], k) => { const h = splitHit(n, q); return '<button type="button"' + ev({ click: () => reditPick(i) }) + ' style="display: flex; align-items: center; gap: 8px; width: 100%; min-height: 42px; padding: 0 10px; border: 0; border-radius: 8px; text-align: left; font-family: inherit; font-size: 16px; cursor: pointer; color: #F3F1E7; background: ' + (k === sel ? '#323338' : 'transparent') + '"><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">' + esc(h.pre) + '<b>' + esc(h.hit) + '</b>' + esc(h.post) + '</span><span style="display: flex; gap: 4px; flex-shrink: 0">' + MAP.stLines[i].map((id) => chipHtml(chip(id))).join('') + '</span></button>'; }).join('')
        : '<div style="padding: 8px 6px; font-size: 14px; color: #9A9993">' + (q ? '맞는 역 없음' : empty) + '</div>') + '</div>';
  }
  // 예전 막차 영상 자리: 내 승강장 그림 (js/stage.js). 시간표 기준: 다음 열차가 출발 45초 전에 들어와 서 있다가 출발 시각에 떠난다
  // 바닥에 이번 열차 출발 시각, 그 위에 '다음 ○○:○○' (막차면 '이번이 막차', 막차가 떠나면 '다음 첫차 시각')
  function stageHtml(P, has) {
    const STG = window.MAKCHA_STAGE, g = (P.s || [])[0];
    if (!STG) return '';
    if (!has || !g || !g[7] || g[7].length < 2) { STG.train(null); return STG.html({ c: '#45464C', last: false, big: '--:--', small: '', label: ON + ' 승강장. 경로 없음' }); }
    const id = String(g[0]).replace(/[ab]$/, ''), c = LC(id), last = g[8], now = curMin();
    const deps = departures(g).filter((t) => t >= now - 0.15), t0 = deps[0], t1 = deps[1];   // 0.15분 = 떠나는 장면(7초)
    const dt = t0 == null ? null : t0 - now;
    STG.train(dt == null || dt > 0.75 ? null : { no: String(t0), status: dt > 0 ? '0' : '2', last: t0 === last, c });
    if (t0 == null) {
      const ft = firstOn(id), small = '막차 출발';
      return STG.html({ c, last: false, big: P.ls, small, label: ON + ' 승강장. 막차 ' + P.ls + ' 출발함' + (ft != null ? ', 첫차 ' + CLOCK(ft) : '') });
    }
    const small = t0 === last ? '이번이 막차' : '다음 ' + CLOCK(t1) + (t1 === last ? ' 막차' : '');
    return STG.html({ c, last: t0 === last, big: CLOCK(t0), small, label: ON + ' 승강장. 이번 열차 ' + CLOCK(t0) + ', ' + small });
  }
  // '막차 시각 확인' 버튼: 누르면 목적지까지 가는 마지막 열차와 그 앞 열차들을 보여 준다.
  // 이 역의 마지막 열차가 아니라 '목적지까지 닿는' 마지막 열차라, 같은 방향 열차가 더 있으면 그 사실도 적는다
  function lastTrainHtml(P, dName, remS) {
    const g = P.s[0], open = S.lastOpen, gone = remS <= 0;
    let o = '<button type="button" class="lastq" id="lastq" aria-expanded="' + !!open + '"' + ev({ click: () => setState({ lastOpen: !S.lastOpen }) }) + '>' + (open ? '막차 시각 닫기' : '막차 시각 확인') + '</button>';
    if (!open) return o;
    const deps = departures(g).slice(-4), later = TTof(DAY()).trips.some(([l, ss, ts]) => { const i = ss.indexOf(g[1]); return l === g[0] && i >= 0 && ss[i + 1] === g[7][1] && ts[i] > g[8] && ts.some((t) => t !== ts[0]); });
    o += '<section class="lastp" aria-label="막차 시각"><p>' + esc(ON + '에서 ' + dName + '까지 가는 막차') + '</p>' +
      '<div class="t"><span class="num">' + P.ls + '</span><span>' + esc(g[3] + '행') + (gone ? '<br><em>이미 출발</em>' : '') + '</span></div>' +
      '<p class="s">' + esc(gone ? '오늘은 이 열차가 마지막이었어요. 아래에서 다른 방법을 볼 수 있어요.' : '이 열차까지 타면 ' + P.as + '에 ' + dName + '에 도착해요.') + '</p>' +
      (deps.length > 1 ? '<ul aria-label="막차와 그 앞 열차">' + deps.map((t) => '<li' + (t === g[8] ? ' class="on"' : '') + '><span class="num">' + CLOCK(t) + '</span>' + (t === g[8] ? '막차' : '') + '</li>').join('') + '</ul>' : '') +
      (later ? '<p class="s">' + esc('이 뒤에도 같은 방향 열차가 있지만 ' + dName + '까지는 못 가요.') + '</p>' : '') + '</section>';
    return o;
  }
  function resultHtml({ P, has, dName, lv, rem, destLast, openPick, set, choose, D, swap }) {
    const s = S;
    const gap = has ? Math.round(destLast - (P.walk ? lv + P.walk.min : lv)) : 0;   // 근처 역에서 타면 그 역 탑승 시각과 비교
    const remS = Math.max(0, Math.floor(leftSec(lv)));
    const mmss = Math.floor(remS / 60) + '분 ' + String(remS % 60).padStart(2, '0') + '초';
    // 출발·도착 카드: 칸을 누르면 그 칸을 고르는 창이 열리고, ⇅ 는 두 역을 바꾼다
    let o = routeCard({ active: s.redit, field: reditField, onRow: (k) => setState({ redit: k, rq2: '', rsel2: 0 }), onSwap: swap });
    if (s.redit) o += reditList('역 이름 입력 또는 지도에서 선택');
    o += stageHtml(P, has);
    const BN = P.walk ? ST[P.walk.at][0] : '';
    o += '<p style="margin: 10px 0 14px; font-size: 16px; font-weight: 700; line-height: 1.45; word-break: keep-all">' + esc(has && P.walk ? ON + ' ' + P.ls + ' 출발 → ' + BN + ' ' + P.walk.bs + ' 탑승' : has && remS > 0 ? '막차 ' + P.ls + '까지 ' + mmss : has ? '막차 ' + P.ls + ' 이미 출발' : dName + '까지 지하철 경로 없음 · N버스·택시 확인') + '</p>';
    if (has && !P.walk && P.s && P.s[0]) o += lastTrainHtml(P, dName, remS);
    if (P.walk) o += '<div style="margin: 0 0 14px; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 8px; border: 1px dashed #6B6A65; background: #1F2023"><span style="flex: 1; min-width: 0; font-size: 12px; line-height: 1.5; color: #C2C1BB">' + esc(ON + ' → ' + BN + ' 도보 ' + P.walk.min + '분') + '</span><button type="button"' + ev({ click: () => setState({ board: null, zr: null, alarmOn: false }) }) + ' style="flex: none; height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid #6B6A65; background: transparent; color: #F3F1E7; font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer">' + esc(ON + '에서 바로 타기') + '</button></div>';
    if (has) {
      // 환승 안내: 갈아탈 여유가 걷는 시간 + 1분 이하로 빠듯하면 "환승 여유 ○분 · 이동 ○분 · 빠듯" 으로 경고한다
      const xferNote = (i) => {
        const a = P.s[i - 1], g = P.s[i]; if (a[9] == null || g[8] == null) return null;
        const gap = Math.round(g[8] - a[9]), need = XF[g[1]], tight = gap <= need + 1;
        return tight ? ['환승 여유 ' + gap + '분 · 이동 ' + need + '분 · 빠듯', tight] : null;
      };
      // 줄 하나: 왼쪽 세로선(위 절반·아래 절반 색) 또는 흰 점선, 노드, 시각, 문구, 노선 표시
      const bar = (c, top, bottom) => '<span aria-hidden="true" style="position: absolute; left: 4px; top: ' + top + '; bottom: ' + bottom + '; width: 6px; background: ' + c + '"></span>';
      const dotted = '<span aria-hidden="true" style="position: absolute; left: 6px; top: 0; bottom: 0; border-left: 2px dotted #F3F1E7"></span>';
      const node = (c) => '<span aria-hidden="true" style="position: relative; width: 14px; height: 14px; flex: none; background: ' + c + '"></span>';
      const words = (a) => a.map((w) => '<span style="display: inline-block">' + esc(w) + '</span>').join(' · ');   // 조각은 통째로만 줄바꿈
      const row = (o) => '<div style="position: relative; display: flex; align-items: center; gap: 12px; min-height: ' + (o.h || 44) + 'px">' +
        (o.dot ? dotted : (o.up ? bar(o.up, '0', '50%') : '') + (o.down ? bar(o.down, '50%', '0') : '') + (o.thru ? bar(o.thru, '0', '0') : '')) +
        (o.node ? node(o.node) : '<span style="width: 14px; flex: none"></span>') +
        '<span class="num" style="font-size: ' + (o.small ? 14 : 16) + 'px; width: 74px; flex: none' + (o.first ? '; color: #F3F1E7' : '') + '">' + (o.time || '') + '</span>' +
        '<span style="flex: 1; min-width: 0; font-size: ' + (o.fs || 13) + 'px; line-height: 1.4; color: ' + (o.color || '#E2E1DB') + '">' + o.html + '</span>' +
        (o.chip ? '<span style="flex: none">' + o.chip + '</span>' : '') + '</div>';
      const DOTS = '<span aria-hidden="true" style="display: flex; flex-direction: column; gap: 3px; padding: 2px 0">' + '<i style="width: 3px; height: 3px; background: #9A9993"></i>'.repeat(3) + '</span>';
      let rows = P.walk ? row({dot:true,time:P.ls,html:words([ON+' 출발', '도보 '+P.walk.min+'분'])}) : '';
      P.s.forEach((g, i) => {
        const c = LC(g[0]), last = i === P.s.length - 1;
        // 타는 줄
        rows += row({ up: null, down: c, node: c, time: g[4], first: i === 0, chip: chipHtml(chip(g[0])),
          html: words([ST[g[1]][0] + ' ' + g[3] + '행 승차']) + (i === 0 ? ' <b class="lastb">막차</b>' : '') });
        // 지나는 역: 3개가 넘으면 첫 역 · 점 · 끝 역
        const mid = g[7].slice(1, -1).map((k) => ST[k][0]);
        (mid.length > 3 ? [mid[0], null, mid[mid.length - 1]] : mid).forEach((nm) => {
          rows += row({ thru: c, h: 24, html: nm == null ? DOTS : '<span style="font-size: 12px; color: #9A9993">' + esc(nm) + '</span>' });
        });
        // 내리는 줄: 마지막이면 목적지 도착, 아니면 환승역 도착 + 흰 점선 + 환승 안내
        const at = ST[g[7][g[7].length - 1]][0];
        rows += row({ up: c, node: c, time: last ? P.as : (g[9] != null ? CLOCK(g[9]) : ''), html: words([(last ? dName : at) + ' 하차']) });
        if (!last) {
          const nt = xferNote(i + 1);
          rows += row({ dot: true, h: 40, html: nt ? '<span style="font-size: 12px; color: ' + (nt[1] ? '#FF7A66' : '#E2E1DB') + '">' + esc(nt[0]) + '</span>' : '' });
        }
      });
      o += '<div style="position: relative; margin-top: 22px; padding-left: 4px">' + rows + '</div>';
    }
    // 막차 알림 카드: 몇 분 전에 알릴지 칩으로 고르고(고른 칩 = 반전), 큰 버튼은 휴대폰 캘린더에 넣기, 작은 버튼은 이 화면에서 소리로 울리기
    const picked = alarmPicked();
    const alarmAt = ALARMS.map((m) => ({ m, t: lv - m, past: leftSec(lv) <= m * 60, on: picked.includes(m) }));
    const live = alarmAt.filter((a) => a.on && !a.past);
    const alarm = () => { const on = !S.alarmOn; setState({ alarmOn: on }); if (on) chime(); showToast(on ? (live.length ? '소리 알림 켰어요 · ' + live.map((a) => CLOCK(a.t)).join(' · ') : (lv > NOW ? '막차까지 ' + Math.round(lv - NOW) + '분 · 지금 출발' : '막차 이미 출발 · 아래 \'막차가 끊기면\' 확인')) : '소리 알림 껐어요'); };
    const toCal = () => {
      const title = '막차 ' + P.ls + ' ' + ON + ' → ' + dName;
      const note = ON + ' ' + P.ls + ' 출발 · ' + (P.walk ? ST[P.walk.at][0] + '까지 도보 ' + P.walk.min + '분, ' + P.walk.bs + ' 탑승 · ' : '') + dName + ' ' + P.as + ' 도착 (막지노선)';
      const blob = new Blob([makchaIcs(lv, title, ON + '역', note, live.map((a) => a.m))], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = 'makcha-' + P.ls.replace(':', '') + '.ics'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      showToast('📅 캘린더 파일을 열어 \'추가\'를 누르면 ' + live.map((a) => a.m + '분').join('·') + ' 전에 휴대폰이 알려 줘요');
    };
    if (has) {
      const toggle = (m) => () => setState({ alarmOff: Object.assign({}, S.alarmOff, { [m]: !(S.alarmOff || {})[m] }) });
      const chipB = (a) => '<button type="button"' + (a.past ? ' disabled' : ev({ click: toggle(a.m) })) + ' aria-pressed="' + (a.on && !a.past) + '" aria-label="막차 ' + a.m + '분 전 ' + CLOCK(a.t) + (a.past ? ' 지남' : '') + '" class="almchip" style="flex: 1; min-width: 0; height: 40px; padding: 0 2px; border-radius: 8px; font-family: inherit; cursor: ' + (a.past ? 'default' : 'pointer') + '; ' +
        (a.past ? 'border: 1px solid #28292D; background: transparent; color: #6B6A65; text-decoration: line-through' : a.on ? 'border: 1px solid #F3F1E7; background: #F3F1E7; color: #111214' : 'border: 1px solid #45464C; background: transparent; color: #C2C1BB') + '">' +
        '<span style="display: block; font-size: 12px; font-weight: 700; line-height: 1.2">' + a.m + '분 전</span><span class="num" style="display: block; font-size: 11px; line-height: 1.3">' + CLOCK(a.t) + '</span></button>';
      const nextA = live[0];
      o += '<section aria-label="막차 알림" class="almcard" style="margin-top: 16px; padding: 12px; border-radius: 12px; border: 1px solid ' + (s.alarmOn ? '#F3F1E7' : '#45464C') + '; background: #18191C">' +
        '<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px"><span style="display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 700">' + BELL(16) + '막차 알림</span>' +
        '<span style="font-size: 12px; color: #9A9993; white-space: nowrap"><span class="num" style="color: #F3F1E7; font-size: 14px">' + P.ls + '</span> ' + esc(ON) + ' 출발</span></div>' +
        '<div role="group" aria-label="알림 받을 시각 고르기" style="margin-top: 10px; display: flex; gap: 6px">' + alarmAt.map(chipB).join('') + '</div>' +
        '<button type="button"' + (live.length ? ev({ click: toCal }) : ' disabled') + ' style="margin-top: 8px; width: 100%; height: 40px; border-radius: 999px; border: 0; background: ' + (live.length ? '#F3F1E7' : '#2A2B30') + '; color: ' + (live.length ? '#111214' : '#6B6A65') + '; font-family: inherit; font-size: 14px; font-weight: 700; cursor: ' + (live.length ? 'pointer' : 'default') + '">휴대폰 캘린더에 알림 넣기</button>' +
        // 소리 알림: 휴대폰 설정 화면처럼 '이름 + 설명 + 스위치' 한 줄. 켜짐 = 반전(흰 바탕 + 검은 손잡이)
        '<button type="button" role="switch" aria-checked="' + s.alarmOn + '"' + ev({ click: alarm }) + ' style="display: flex; align-items: center; gap: 12px; width: 100%; margin-top: 10px; padding: 10px 0 0; border: 0; border-top: 1px solid #28292D; background: transparent; color: #F3F1E7; font-family: inherit; text-align: left; cursor: pointer">' +
          '<span style="flex: 1; min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700">소리 알림</span>' +
          '<span style="display: block; margin-top: 2px; font-size: 12px; color: #9A9993">' + (s.alarmOn && nextA ? '다음 알림 <span class="num" style="color: #F3F1E7">' + CLOCK(nextA.t) + '</span> · ' + nextA.m + '분 전' : '화면을 켜 두면 고른 시각에 울려요') + '</span></span>' +
          '<span aria-hidden="true" style="position: relative; flex: none; width: 40px; height: 24px; border-radius: 999px; transition: background .2s; ' + (s.alarmOn ? 'background: #F3F1E7' : 'background: #28292D; box-shadow: inset 0 0 0 1px #45464C') + '">' +
          '<span style="position: absolute; top: 3px; left: ' + (s.alarmOn ? 19 : 3) + 'px; width: 18px; height: 18px; border-radius: 999px; transition: left .2s; background: ' + (s.alarmOn ? '#111214' : '#9A9993') + '"></span></span></button>' +
        (live.length ? '' : '<div style="margin-top: 6px; text-align: center; font-size: 12px; color: #9A9993">' + (picked.length ? '고른 알림 시각이 모두 지났어요' : '알림 받을 시각을 하나 이상 골라 주세요') + '</div>') +
        '</section>';
    }
    // 막차 끊기면? 갈 수 있는 방법을 바로 아래에
    o += '<div style="margin-top: 24px; display: flex; align-items: baseline; justify-content: space-between"><span style="font-size: 16px; font-weight: 700">막차가 끊기면</span></div>';
    o += nightGuideHtml(P, has ? Math.max(NOW, lv + 1) : NOW);   // 소외지역·한산한 역이면 이동/택시 추천
    o += optsHtml(optsOf(P, has, has ? Math.max(NOW, lv + 1) : NOW));
    o += '<p style="margin: 10px 0 0; font-size: 11px; line-height: 1.5; color: #83827C">N버스 운행시간·배차간격은 서울시 공개 시간표예요. 정류장에 오는 시각은 공개되지 않아요. 택시비는 서울시 요금표에 직선거리 × 1.3을 넣은 어림이라 신호 대기·서울 밖 할증·호출료가 빠져 있어요.</p>';
    o += '<button type="button"' + ev({ click: set({ screen: 'first', zf: null }) }) + ' style="margin-top: 14px; width: 100%; height: 46px; border-radius: 999px; border: 1px solid #45464C; background: transparent; color: #F3F1E7; font-size: 16px; font-weight: 700; cursor: pointer">주변 대기 장소 ›</button>';
    o += '<button type="button"' + ev({ click: set({ screen: 'room' }) }) + ' style="margin-top: 8px; width: 100%; height: 46px; border-radius: 999px; border: 0; background: #F3F1E7; color: #111214; font-size: 16px; font-weight: 700; cursor: pointer">대합실 가기</button>';
    o += '<div style="height: 1px; margin: 18px 0 10px; background: #28292D"></div>';
    const share = () => { const txt = '오늘 내 막차: ' + ON + ' ' + (has ? P.ls : '--:--') + ' → ' + dName + (has ? ' ' + P.as + ' 도착' : '') + ' (막지노선)'; const done = () => showToast('내 막차 복사됨'); try { navigator.clipboard.writeText(txt).then(done, () => showToast(txt)); } catch (e) { showToast(txt); } };
    o += '<div style="display: flex; justify-content: flex-end; margin-top: 8px"><button type="button"' + ev({ click: share }) + ' style="border: 0; background: transparent; padding: 4px 0; color: #C9C7BE; font-size: 14px; cursor: pointer; white-space: nowrap">친구에게 보내기</button></div>';
    return o;
  }

  // 근처 역까지 가서 걷기 (플랜 B): 도착역에서 걸어갈 만한 역 중, 내 막차보다 5분 넘게 늦게 타도 되는 역.
  // 가장 늦게 탈 수 있는 역을 고르고(같으면 도착이 빠른 쪽), 열차 도착 + 걷는 시간으로 도착역 도착 시각까지 어림한다.
  // 걷는 시간 = 직선 거리 × 1.3(실제 길) ÷ 분당 67m. 찾는 범위는 처음 1km
  const NEAR_DEF = 1000, NEAR_GAIN = 5;
  const radTxt = (m) => (m >= 1000 ? m / 1000 + 'km' : m + 'm');
  function nearBest(D, P, has, nowM) {
    const rad = S.nearR || NEAR_DEF;
    if (!LATLON || D === S.from) return { rad, list: [] };
    const base = has ? P.lv + NEAR_GAIN : -1e9;
    const list = nearOf(D, rad).map((o) => Object.assign(o, { p: plan(o.j) }))
      .filter((o) => o.p.s && o.p.s.length && o.p.lv > base && o.p.lv >= nowM)
      .map((o) => { const walk = walkMin(o.m * 1.3); return Object.assign(o, { walk, arr: TOM(o.p.as) + walk }); })
      .sort((x, y) => (y.p.lv - x.p.lv) || (x.arr - y.arr));
    return { rad, list };
  }


  // 막차가 끊긴 뒤 갈 수 있는 방법: N버스 · 택시 · 첫차 기다리기
  // ---------- 밤 이동 안내: 막차 소외지역 · 밤에 한산한 역이면 → 사람 많은 역으로 옮기거나 택시 (12/17 역할 분담: 기능 추가) ----------
  // 소외지역 = 막차 뒤 걸어서 300m 안에 N버스 정류장이 없는 역 (js/gaps.js, PR #15 분석)
  // 한산한 역 = 자정~1시 타는 사람이 하루 10명 아래이고, 500m 안에 밤새 여는 곳(찜질방·사우나·PC방)이 1곳 이하이거나 방범 CCTV가 20곳 아래 (js/nightside.js)
  // CCTV 수는 구청마다 올린 자료 양이 달라서 그것만으로는 판단하지 않고, 사람이 적을 때만 같이 본다
  // '위험한 동네'라고 단정하지 않는다. 밤에 사람이 적고 머물 곳이 없다는 사실만 보여 준다
  const NS = window.NIGHTSIDE || {};
  const GAPBY = new Map(GAP.map((g) => [g[0], g]));
  const QUIET_RIDE = 10, QUIET_PLACES = 1, FEW_CCTV = 20, BUSY_RIDE = 50, MOVE_MAX_M = 2000;
  const quietOf = (i) => { const v = NS[ST[i][0]]; return v && v[0] < QUIET_RIDE && (v[1] <= QUIET_PLACES || (v[2] != null && v[2] < FEW_CCTV)) ? v : null; };
  function nightGuideHtml(P, nowM) {
    const i = S.from, g = GAPBY.get(i), q = quietOf(i);
    if (!g && !q) return '';
    // 옮겨 갈 역: 걸어서 2km 안(직선), 소외·한산하지 않고 자정 넘어 하루 50명 넘게 타는 역 중 가장 가까운 곳
    let best = null;
    if (LATLON) ST.forEach((st, j) => {
      if (j === i || GAPBY.has(j) || quietOf(j)) return;
      const v = NS[st[0]]; if (!v || v[0] < BUSY_RIDE || (v[2] != null && v[2] < FEW_CCTV)) return;
      const m = distM(i, j); if (m <= MOVE_MAX_M && (!best || m < best.m)) best = { j, m, v };
    });
    // 이유는 한 줄: N버스 거리 + 자정 이후 승차 (가장 중요한 숫자 두 개만)
    const why = [g ? '300m 안 N버스 없음' : '', q ? '자정 이후 승차 하루 ' + q[0] + '명' : ''].filter(Boolean).join(' · ');
    const fare = window.MAKCHA_FARE ? window.MAKCHA_FARE(P.km, nowM) : { won: P.tx };   // 아래 택시 칸과 같은 요금
    let o = '<div role="note" style="margin-top: 10px; padding: 14px; border-radius: 12px; border: 2px solid var(--bad); background: rgba(255,122,102,.12)">';
    o += '<div style="font-size: 16px; font-weight: 700; color: var(--bad)">' + esc(ON + ' · ' + (g && q ? '막차 소외지역 · 밤에 한산한 역' : g ? '막차 소외지역' : '밤에 한산한 역')) + '</div>';
    o += '<div style="margin-top: 4px; font-size: 12px; color: var(--fg-2)">' + esc(why) + '</div>';
    if (best) o += '<button type="button"' + ev({ click: () => { setState({ from: best.j }); showToast('출발역: ' + ST[best.j][0]); } }) + ' style="margin-top: 10px; display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg-1); color: inherit; font: inherit; text-align: left; cursor: pointer"><span class="mona" aria-hidden="true">🚶</span><b style="flex: 1; font-size: 14px">' + esc(ST[best.j][0]) + ' 이동</b><span style="font-size: 14px; color: var(--fg-2)">도보 ' + walkMin(best.m * 1.3) + '분</span></button>';
    else o += '<div style="margin-top: 8px; font-size: 14px; color: var(--fg-2)">도보 2km 안 이동할 역 없음 → 🚖 택시 ' + WON(fare.won) + '</div>';
    o += '</div>';
    return o;
  }
  function optsOf(P, has, nowM) {
    const nRoutes = P.n ? P.n[0] : [];
    const opts = [];
    // 근처 역까지 가서 걷기: 맨 앞에. 없으면 없다고 한 줄
    const D = S.dest, dN = ST[D][0], nb = nearBest(D, P, has, nowM), b0 = nb.list[0];
    if (D !== S.from) {
      if (b0) {
        const nm = ST[b0.j][0];
        opts.push({ icon: '<span class="mona" aria-hidden="true">🚶</span>', name: '근처 역까지 걷기', badge: has ? '+' + Math.round(b0.p.lv - P.lv) + '분' : '',
          sub: ON + ' ' + b0.p.ls + ' 탑승 → ' + nm + ' 하차' + (nb.list.length > 1 ? ' · 근처 역 ' + (nb.list.length - 1) + '곳 더' : ''),
          sub2: '도보 ' + b0.walk + '분 → ' + dN + ' 약 ' + CLOCK(b0.arr) + ' 도착',
          cost: '1,550원', go: () => setState({ dest: b0.j, board: null, screen: 'result', popup: -1 }) });
      } else {
        opts.push({ icon: '<span class="mona" aria-hidden="true">🚶</span>', name: '근처 역까지 걷기', sub: dN + ' 근처 역 없음', cost: '' });
      }
    }
    if (P.direct) {
      const {no,a,b} = P.direct, r = NB[no];
      const times = r ? '노선 '+r.f+'~'+r.l+' · '+r.hw+' 간격' : '노선 시간 확인 필요';
      opts.unshift({icon:'<span class="mona" aria-hidden="true">🚌</span>',name:no,cost:'',on:nbOn(),go:()=>nbToggle(P),hint:'지도에서 노선 보기',
        sub:a.name+' ('+a.ars+') 승차 → '+b.name+' ('+b.ars+') 하차',
        sub2:times+' · 정류장 시각 미확인'});
    } else if (P.n) {
      // 실제: 노선별 운행시간·배차간격 (공개 시간표). 추정: 출발역 정류소에 오는 시각, 도착 시각
      const r0 = NB[nRoutes[0]];
      const nx = nbNext(nRoutes[0], nowM + 5);
      const info = nRoutes.map((no) => { const r = NB[no]; return r ? no + ' ' + (r.air ? '공항버스' : r.f + '~' + r.l + ' · ' + r.hw + ' 간격') : no; }).join(' / ');
      opts.push({ icon: '<span class="mona" aria-hidden="true">🚌</span>', fold: 'nb', name: 'N버스 ' + nRoutes.join(' → '), sub: info, sub2: nx ? '' : '오늘 운행 종료', cost: '2,500원' });
      if (nbShape(P)) Object.assign(opts[opts.length - 1], { fold: null, on: nbOn(), go: () => nbToggle(P), hint: '지도에서 노선 보기' });
    }
    // 택시비: web/ 와 같은 서울시 요금표 (js/taxi-fare.js). 타는 시각에 따라 할증이 달라진다
    const fare = window.MAKCHA_FARE ? window.MAKCHA_FARE(P.km, nowM) : { won: P.tx, label: '심야 할증 포함' };
    opts.push({ icon: '<span class="mona" aria-hidden="true">🚖</span>', name: '택시', sub: P.km + 'km · 약 ' + P.tm + '분', cost: WON(fare.won) });
    const F = firstOf();
    opts.push({ icon: '<span class="mona" aria-hidden="true">🚇</span>', name: '첫차 기다리기',
      sub: ON + (F ? ' 첫차 ' + CLOCK(F.t) + ' · ' + LN(F.l) + ' ' + F.to + '행' : ' 첫차 정보 없음'),
      cost: '', go: () => setState({ screen: 'first', zf: null }) });
    return opts;
  }
  const optsHtml = (opts) => '<div style="margin-top: 8px; display: flex; flex-direction: column; gap: 8px">' +
    opts.map((x) => { const shut = x.hint ? !x.on : x.fold && !(S.open || {})[x.fold]; if (x.fold) x.go = () => setState({ open: Object.assign({}, S.open, { [x.fold]: !shut ? false : true }) }); return '<' + (x.go ? 'button type="button"' + (x.fold || x.hint ? ' aria-expanded="' + !shut + '"' : '') + ev({ click: x.go }) : 'div') + ' style="display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border-radius: 12px; background: #18191C; border: 1px solid ' + (x.on ? '#F3F1E7' : '#323338') + '; color: #F3F1E7; font-family: inherit; text-align: left; cursor: ' + (x.go ? 'pointer' : 'default') + '"><span class="px" style="width: 36px; height: 36px; flex: none; display: grid; place-items: center; border-radius: 8px; background: #28292D; color: #F3F1E7; font-size: 14px">' + x.icon + '</span><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700">' + esc(x.name) + (x.badge ? ' <span style="display: inline-block; margin-left: 4px; padding: 1px 8px; border-radius: 8px; font-size: 12px; color: #14161C; background: #E2E1DB">' + esc(x.badge) + '</span>' : '') + (x.fold || x.hint ? ' <span aria-hidden="true" style="color: #9A9993">' + (shut ? '▸' : '▾') + '</span>' : '') + '</span>' + (shut ? (x.hint ? '<span style="display: block; margin-top: 2px; font-size: 12px; color: #9A9993">' + esc(x.hint) + '</span>' : '') : '<span style="display: block; margin-top: 2px; font-size: 12px; color: #9A9993">' + esc(x.sub) + (x.real ? ' ' + REAL : '') + '</span>') + (!shut && x.sub2 ? '<span style="display: block; margin-top: 2px; font-size: 12px; color: ' + (x.go && !x.fold ? '#F3F1E7' : '#9A9993') + '">' + esc(x.sub2) + '</span>' : '') + '</span><span style="text-align: right; font-size: 16px; font-weight: 700; white-space: nowrap">' + x.cost + '</span></' + (x.go ? 'button' : 'div') + '>'; }).join('') + '</div>';

  // ===== 4. 내 첫차: 출발역 근처 밤새 있을 곳 =====
  // 역별 인허가 자료에는 영업시간이 없다. 낙성대의 별도 조사 목록과 섞지 않는다.
  let waitIndex, waitPending = false, waitFailed = false;
  async function loadWaitPlaces() {
    waitPending = true;
    try {
      const res = await fetch('../data/extra/wait_places.json');
      if (!res.ok) throw Error('wait places');
      const {stations} = await res.json();
      waitIndex = new Map(stations.map(row => [row.station, row.places]));
      waitFailed = false;
    } catch { waitFailed = true; }
    finally { waitPending = false; setState({}); }
  }

  // 지도 위 설명 상자의 너비를 글자 길이에 맞춘다
  const tipG = document.createElement('canvas').getContext('2d');
  const tipW = (text, px) => { tipG.font = '700 ' + px + 'px ' + getComputedStyle(root).fontFamily; return tipG.measureText(text).width; };
  const PLACE_TOP = 3;   // 목록은 가까운 3곳만 먼저, 나머지는 눌러서 펼친다
  function firstHtml({ set }) {
    const s = S;
    const F = firstOf();
    // 실시간 대기는 막차 지도 재생 범위(21~02시)에 제한하지 않는다.
    const now = new Date();
    const minutes = now.getHours()*60 + now.getMinutes();
    const base = nowOn ? minutes - 1260 + (minutes < 240 ? 1440 : 0) : NOW;
    const waitM = F ? F.t + 1440 - base : 0;
    const local = s.from === ORIG;
    if (!local && !waitIndex && !waitPending && !waitFailed) loadWaitPlaces();
    const KC = { '사우나·찜질방': '#C2C1BB', 'PC방': '#C9C7BE', '24시 카페': '#C2C1BB',
      '찜질방':'#C2C1BB', '사우나·목욕탕':'#C2C1BB' };
    Object.assign(KC, {'카페':'#C2C1BB','음식점':'#E2E1DB','목욕탕':'#C2C1BB'});
    const nearby = local ? MAP.places || [] : (waitIndex?.get(ON) || []).map(p => {
      const [x,y] = MAP.proj(p.lat,p.lon);
      return {...p,x,y,m:p.walk_m};
    }).sort((a,b) => a.m - b.m);
    const [lat,lon] = LATLON[s.from];
    const ALL = nearby.map(p => ({...p, allDay:p.h === '매일 00:00~24:00'}));
    for (const p of window.OPEN24 || []) {
      const m = Math.round(Math.hypot((p.lat-lat)*111200,(p.lon-lon)*111200*Math.cos(lat*Math.PI/180)));
      if (m > 1500 || ALL.some(q => q.name === p.name && Math.abs(q.m-m)<60)) continue;
      const [x,y] = MAP.proj(p.lat,p.lon);
      ALL.push({...p,x,y,m,allDay:true,h:'지도에 24시간으로 등록'});
    }
    ALL.sort((a,b)=>a.m-b.m);   // 번호 = 가까운 순서. 24시간인 곳만 보려면 위의 '24시간' 버튼
    const KINDS = [...new Set(ALL.map(p => p.kind))];
    const pk = s.pk || 'all';
    const PL_ = ALL.filter(p => pk === 'all' || (pk === '24' ? p.allDay : p.kind === pk));
    const zf = s.zf || defZ('zf');
    const n = net(NOW, zf.z, { dimLines: true });
    const hF = mapHandlers('zf', 'slice', 1, MAX_ZOOM);
    const sel = s.pf == null ? -1 : s.pf;
    // 장소가 같은 건물에 있어도 번호는 분리한다. 옮긴 번호는 실제 위치에 선으로 연결한다.
    const pins = [], leaders = [];
    const free = (x,y) => Math.max(Math.abs(x-FROMPT[0]),Math.abs(y-FROMPT[1]))*n.scale > 14 &&
      pins.every(b => Math.max(Math.abs(b.x-x),Math.abs(b.y-y))*n.scale >= 18);
    for (const p of PL_) {
      let x = p.x, y = p.y;
      if (!free(x,y)) {
        search: for (let r = 6; r <= 120; r += 6) {
          for (let a = 0; a < 16; a++) {
            x = p.x + r*Math.cos(a*Math.PI/8)/n.scale;
            y = p.y + r*Math.sin(a*Math.PI/8)/n.scale;
            if (free(x,y)) break search;
          }
        }
        leaders.push(`<path d="M${p.x} ${p.y}L${x} ${y}" stroke="${KC[p.kind]}" stroke-width="${1/n.scale}"/>`);
      }
      pins.push({x,y});
    }
    // 번호를 누르면 그 자리에서 이름·종류·거리를 보여 주고, 왼쪽 목록에서도 같은 곳을 고른다
    const pickPin = (i) => setState({ pf: i === S.pf ? null : i, zf, placeAll: S.placeAll || i >= PLACE_TOP });
    const pinAt = (i) => `<g class="place-pin" role="button" tabindex="0" aria-label="${i+1}번 ${esc(PL_[i].name)}" transform="translate(${pins[i].x} ${pins[i].y}) scale(${1/n.scale})"${ev({
        click: () => { if (!moved) pickPin(i); }, keydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pickPin(i); } } })}>
        <rect x="-15" y="-15" width="30" height="30" fill="transparent"/>
        <rect x="-8" y="-8" width="16" height="16" fill="${i===sel?'#F3F1E7':KC[PL_[i].kind]}" stroke="${i===sel?'white':'#111214'}" stroke-width="${i===sel?2:1}"/>
        <text y="3.2" text-anchor="middle" font-size="9" fill="#111214" font-weight="900">${i+1}</text>
      </g>`;
    const tip = () => {
      const p = PL_[sel], q = pins[sel]; if (!q) return '';
      const l1 = p.name, l2 = p.kind + ' · ' + (p.h || '영업시간 정보 없음'), l3 = (p.m < 1000 ? p.m + 'm' : (p.m / 1000).toFixed(1) + 'km') + ' · 도보 ' + walkMin(p.m * 1.3) + '분';
      const w = Math.max(tipW(l1, 13), tipW(l2, 11), tipW(l3, 11)) + 24;
      return `<g class="place-tip" transform="translate(${q.x} ${q.y}) scale(${1/n.scale})" pointer-events="none">
        <path d="M-6 -17L0 -10L6 -17Z" fill="#F3F1E7"/><rect x="${-w/2}" y="-81" width="${w}" height="65" rx="8" fill="#F3F1E7"/>
        <g fill="#111214" text-anchor="middle"><text y="-61" font-size="13" font-weight="700">${esc(l1)}</text><text y="-43" font-size="11">${esc(l2)}</text><text y="-27" font-size="11" font-weight="700">${esc(l3)}</text></g></g>`;
    };
    const extra = leaders.join('') + pins.map((_, i) => pinAt(i)).join('') + (pins[sel] ? tip() : '');

    let o = '<section data-k="first" style="position: absolute; top: var(--hd, 96px); left: 0; right: 0; bottom: 0; display: flex" aria-label="첫차 기다리기">';
    o += '<aside class="scroll" style="width: 380px; flex: none; padding: 24px; overflow-y: auto; background: #18191C; border-right: 1px solid #1F2023">';
    o += '<video data-k="dwvid" src="' + IMG.dw + '" poster="' + IMG.dwp + '" autoplay muted loop playsinline aria-label="눈 오는 새벽, 셔터를 내린 역 출구와 불 켜진 24시 가게 (도트 그림)" style="display: block; width: 100%; aspect-ratio: 166 / 60; margin-bottom: 18px; border-radius: 8px; border: 1px solid #323338; image-rendering: pixelated; background: #111214"></video>';
    o += '<div class="kicker">(05) 첫차 기다리기</div>';
    o += '<div class="lcd led" style="margin-top:6px;font-size:64px;line-height:1;color:#F3F1E7">' + (F ? CLOCK(F.t) : '—') + '</div>';
    o += '<p style="margin:8px 0 0;font-size:16px;font-weight:700">' + esc(ON + (F ? ' 첫차 · ' + LN(F.l) + ' ' + F.to + '행' : ' 첫차 정보 없음')) + '</p>';
    o += '<p style="margin:5px 0;font-size:14px;color:#C9C7BE">' +
      (F ? '대기 ' + dur(waitM) + ' · ' + DAYNAME[F.day] + ' 시간표 · 타는 방향 확인' : '이 요일 시간표 없음') + '</p>';
    o += dayToggle();
    o += '<h3 style="margin:22px 0 5px;font-size:16px">' + esc(ON) + ' 주변 대기 장소</h3>';
    const query = (ON.endsWith('역') ? ON : ON+'역') + ' 24시간';
    o += '<p style="font-size:12px;color:#C9C7BE">반경 1.5km · 가까운 순서 · 영업 여부 확인</p>';
    o += '<div style="display:flex;gap:8px;flex-wrap:wrap">' + ['카페','PC방','찜질방'].map(kind =>
      '<a class="wait-search" target="_blank" rel="noopener noreferrer" href="https://map.naver.com/p/search/' + encodeURIComponent(query+' '+kind) + '">24시 '+kind+' ↗</a>').join('') + '</div>';
    if (waitPending || waitFailed) o += '<p>'+(waitPending?'주변 장소 불러오는 중…':'<button class="chip-btn"'+ev({click:loadWaitPlaces})+'>장소 다시 불러오기</button>')+'</p>';
    if (!ALL.length && !waitPending) o += '<p>등록 장소 없음 · 위 버튼으로 검색</p>';
    if (ALL.length) {
      o += '<div style="margin-top: 12px; display: flex; gap: 6px; flex-wrap: wrap">' + [['all', '전체'],['24','24시간']].concat(KINDS.map((k) => [k, k])).map(([k, l]) => { const c = k === 'all' ? ALL.length : ALL.filter(p => k === '24' ? p.allDay : p.kind === k).length; return '<button type="button"' + ev({ click: set({ pk: k, pf: null, zf:null }) }) + ' aria-pressed="' + (pk === k) + '" style="height: 30px; padding: 0 12px; border-radius: 999px; font-size: 12px; font-family: inherit; white-space: nowrap; cursor: pointer; ' + (pk === k ? 'background: #F3F1E7; color: #111214; border: 1px solid #F3F1E7; font-weight: 700' : 'background: transparent; color: #C2C1BB; border: 1px solid #45464C') + '">' + (k !== 'all' && k !== '24' ? '<span style="display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: ' + KC[k] + '"></span>' : '') + l + ' ' + c + '</button>'; }).join('') + '</div>';
      if (!PL_.length) o += '<p>24시간 장소 없음</p>';
      o += '<div style="margin-top: 10px; display: flex; flex-direction: column; gap: 8px">' + (s.placeAll ? PL_ : PL_.slice(0, PLACE_TOP)).map((p, i) => '<button type="button" data-place="' + i + '"' + ev({ click: set({ zf: { z: 6, cx: p.x, cy: p.y }, pf: i }) }) + ' aria-pressed="' + (i === sel) + '" style="display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border-radius: 12px; background: #1F2023; border: 1px solid ' + (i === sel ? '#F3F1E7' : '#323338') + '; color: #F3F1E7; font-family: inherit; text-align: left; cursor: pointer"><span class="px" style="width: 30px; height: 30px; flex: none; display: grid; place-items: center; border-radius: 4px; background: ' + KC[p.kind] + '; color: #111214; font-size: 14px">' + (i + 1) + '</span><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700">' + esc(p.name) + '</span><span style="display: block; margin-top: 2px; font-size: 12px; color: #9A9993">' + esc(p.kind + (p.h ? ' · ' + p.h : ' · 영업시간 정보 없음')) + '</span></span><span style="text-align: right; font-size: 14px; white-space: nowrap"><b>' + (p.m >= 1000 ? (p.m / 1000).toFixed(1) + 'km' : p.m + 'm') + '</b><span style="display: block; font-size: 11px; color: #9A9993">도보 ' + walkMin(p.m * 1.3) + '분</span></span></button>').join('') + '</div>';
      if (PL_.length > PLACE_TOP) o += '<button type="button" class="placetgl"' + ev({ click: () => setState({ placeAll: !S.placeAll }) }) + ' aria-expanded="' + !!s.placeAll + '">' + (s.placeAll ? '접기 ▴' : (PL_.length - PLACE_TOP) + '곳 더 보기 ▾') + '</button>';
      o += '<p style="margin-top:10px;font-size:11px;color:#9A9993">' + '<a style="color:inherit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap 기여자 (ODbL)</a> · 서울시 인허가 · 기획팀 조사' + ' · 도보 시간 = 직선거리 × 1.3 ÷ 분당 67m (어림)</p>';
    }
    o += '<div style="margin-top: 16px; display: flex; gap: 10px"><button type="button"' + ev({ click: set({ screen: 'result' }) }) + ' style="flex: 1; height: 44px; border-radius: 999px; border: 1px solid #45464C; background: #18191C; color: #F3F1E7; font-size: 14px; font-weight: 700; cursor: pointer">내 막차 보기</button><button type="button"' + ev({ click: set({ screen: 'room' }) }) + ' style="flex: 1; height: 44px; border-radius: 999px; border: 0; background: #F3F1E7; color: #111214; font-size: 14px; font-weight: 700; cursor: pointer">대합실에서 기다리기</button></div></aside>';
    o += '<div style="position: relative; flex: 1; min-width: 0; background: #111214">' + mapWrap(hF, mapSvg({ vb: vbStr(view(zf)), n, extra, pins })) + '<div style="position: absolute; top: 20px; right: 20px; z-index: 5">' + zoomBtns(hF) + '</div>' +
      '<div class="first-legend">' + [...new Set(PL_.map(p=>p.kind))].map(k => '<span style="color:' + KC[k] + '">■ ' + esc(k) + '</span>').join('') + '<span>● ' + esc(ON) + '</span></div></div>';
    return o + '</section>';
  }

  // ===== 대합실에서 '나' 걷기: 방향키(WASD)·클릭·터치 =====
  // 바닥 모양(그림 대비 %): 승강장은 벽 아래~노란 선 안쪽, 룸은 마름모 바닥
  const FLOOR = { '1': [[30, 51], [38.5, 51], [83, 98], [1, 98], [1, 93]], '2': [[28, 58], [72, 58], [99, 73], [99, 98], [1, 98], [1, 73]],
    '3': [[29, 63], [72, 63], [72, 73], [99, 73], [99, 98], [1, 98], [1, 73], [29, 73]] };   // 출구 앞: 보도 (왼쪽 출입구·오른쪽 정류장은 뺌)
  const ME0 = { '1': [42, 90], '2': [50, 82], '3': [44, 86] };
  // 승강장·룸(Pixelcore 그림, 448×250)은 한 점 투시: 바닥 줄(y)이 앞으로 올수록 사람이 커진다.
  // 승강장: 눈높이 y=108px, 뒷벽 바닥 y=124px · 룸: 눈높이 y=104px, 뒷벽 바닥 y=140px
  const swAt = (art, y) => { const [ey, fy] = art === '2' ? [104, 140] : art === '3' ? [112, 154] : [108, 124]; return Math.max(3.2, Math.min(21, (15 * Math.max(1, (y * 2.5 - ey) / (fy - ey))) / 448 * 100)); };
  const inFloor = (art, x, y) => { const P = FLOOR[art]; let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  let walkT = 0;
  function walkTo(x, y, dur) {
    const art = S.art; const cur = (S.me && S.me[art]) || ME0[art];
    if (S.where !== art) { showToast('내 캐릭터: ' + SPACES[S.where] + ' · 블랙홀로 이동'); return; }
    if (!inFloor(art, x, y)) { if (inFloor(art, x, cur[1])) y = cur[1]; else if (inFloor(art, cur[0], y)) x = cur[0]; else return; }
    const face = x < cur[0] - 0.01 ? -1 : x > cur[0] + 0.01 ? 1 : (S.face || 1);
    clearTimeout(walkT); walkT = setTimeout(() => { setState({ walking: false }); checkWarp(); }, dur * 1000 + 30);
    setState({ me: Object.assign({}, S.me, { [art]: [+x.toFixed(2), +y.toFixed(2)] }), face, meDur: dur, walking: true });
  }
  // 블랙홀: 발이 블랙홀 안에 들어가면 다른 공간으로 건너간다 (그 공간의 '돌아가는' 블랙홀 앞에 나타남)
  const nearWarp = (art, f, w) => Math.hypot(f[0] - w[1], (f[1] - w[2]) * 1.6) < Math.max(2.2, Math.min(10, swAt(art, w[2]) * 1.5) * 0.3);
  function checkWarp() {
    const art = S.art; if (S.where !== art) return;
    const f = (S.me && S.me[art]) || ME0[art];
    const w = PORTALS[art].find((p) => nearWarp(art, f, p)); if (!w) return;
    const to = w[0], back = PORTALS[to].find((p) => p[0] === art);
    let arr = [back[1] + (back[1] < 50 ? 10 : -10), back[2] + 2]; if (!inFloor(to, arr[0], arr[1]) || nearWarp(to, arr, back)) arr = [back[1], back[2] + 7];   // 블랙홀 옆(가운데 쪽)에 나타남
    beep(300); setTimeout(() => beep(620), 90);
    setState({ where: to, art: to, picker: false, me: Object.assign({}, S.me, { [to]: arr }), tpN: S.tpN + 1, walking: false });
    showToast(SPACES[to] + '(으)로 건너왔어요');
  }
  function walkStep(dx, dy) { const cur = (S.me && S.me[S.art]) || ME0[S.art]; walkTo(cur[0] + dx * 2.2, cur[1] + dy * 3.4, 0.14); }

  // ===== 5. 대합실 (위: 내 막차 경로 지도 / 아래: 룸 + 채팅) =====
  function roomHtml({ P, has, dName, rem, routeD, marks, set }) {
    const s = S;
    const art = s.art, here = s.where === art;
    const myLook = s.look || { a: 0 };
    const NAMES = NPCN;
    // 처음 대합실에 오면 캐릭터부터 정한다 (한 번 정하면 이 브라우저에 저장)
    if (!s.look && !lookAsked) { lookAsked = true; setTimeout(() => setState({ picker: true, lookTmp: LOOKS.random() }), 0); }
    const firstLine = has ? LN(P.s[0][0]) : '2호선';
    const TABMSG = {
      st: [[0, 'wait', CLOCK(NOW - 2), '2호선 지금 뛰면 되나요'], [1, 'ride', CLOCK(NOW - 1), '방금 탔어요 다들 화이팅'], [5, 'wait', CLOCK(NOW - 1), '환승역에서 놓치면 답 없음..'], [3, 'miss', CLOCK(NOW - 0), '저 놓쳤어요 ㅠ 첫차 기다림']],
      line: [[4, 'run', CLOCK(NOW - 3), firstLine + ' ' + (has ? P.s[0][3] : '') + '행 지금 몇 분 남았어요?'], [6, 'wait', CLOCK(NOW - 2), '시청 지나는 중인데 사람 많아요'], [1, 'ride', CLOCK(NOW - 0), '방금 탔어요, 뒤칸 자리 있어요']],
      time: [[7, 'wait', CLOCK(NOW - 4), (has ? P.ls : '00:14') + ' ' + dName + ' 방면 같이 타요'], [0, 'run', CLOCK(NOW - 2), '개찰구 쪽 계단이 빨라요'], [3, 'miss', CLOCK(NOW - 1), '저는 한 정거장 늦었어요 ㅠ']],
    };
    const all = TABMSG[s.tab] || TABMSG.st;
    const likeBase = [3, 1, 5, 2, 4];
    const base = { run: 12, ride: 8, miss: 3, wait: 0 };
    // 진짜 채팅(js/chat-live.js)이 연결되면 예시 대신 실제 메시지·인원·상태 수를 쓴다
    const LV = window.MAKCHA_LIVE;
    const live = !!LV && (LV.status === 'live' || LV.status === 'need_code' || (LV.status === 'offline' && !!LV.uid));
    const canSend = live && LV.isMember && !!LV.myName;
    const myLine = live ? LV.lineOf(HOME) : null;
    const recent = live ? LV.msgs.filter((m) => Date.now() - m.at < 30 * 60 * 1000) : [];
    const cnt = (k) => live ? recent.filter((m) => m.kind === 'preset' && m.text === STAT[k][0]).length : base[k] + (s.myStatus === k ? 1 : 0);
    const liveSend = (t, kind) => { if (!canSend) { showToast('입장 코드·이름 먼저 입력'); return; } myBubAt = Date.now(); myBub = t; const keep = S.draft; setState({ draft: '' }); beep(980); LV.send(t, HOME, kind).then((r) => { if (!r.ok && kind === 'text' && !S.draft) setState({ draft: keep }); if (r.note) showToast(r.note); }); };
    const post = (t) => { if (live) return liveSend(t, 'text'); myBubAt = Date.now(); myBub = t; setState({ draft: '', mine: S.mine.concat([{ st: S.myStatus, text: t, time: CLOCK(NOW + 1) }]) }); beep(980); };
    const send = () => { const v = (S.draft || '').trim(); if (v) post(v); };
    // 공간마다 다른 사람들 (한 사람은 한 공간에만): [사람 번호, 발 x, 발 y]
    const NPCAT = { '1': [[0, 38, 64], [1, 62, 86], [2, 34, 56]], '2': [[3, 31, 67], [4, 62, 70], [5, 46, 61]], '3': [[6, 42, 70], [7, 86, 84]] };
    const ppl = NPCAT[art];
    const TS = { 0: 'run', 1: 'ride', 2: 'wait', 3: 'miss', 4: 'run', 5: 'wait', 6: 'miss', 7: 'wait' };
    const feet = (s.me && s.me[art]) || ME0[art];
    const SW = swAt(art, feet[1]);                    // 내 캐릭터 너비(그림 너비 대비 %): 승강장은 앞일수록 크게
    const meXY = [feet[0], feet[1] - SW * (1024 / 572) * 0.9]; // 이름표·말풍선은 머리 위
    const bm = all[s.bub % all.length].slice();
    if (live) { const o2 = LV.msgs.filter((m) => m.uid !== LV.uid && m.kind === 'text').slice(-1)[0]; bm[3] = o2 ? o2.text : '아직 조용해요'; }
    const headOf = (t) => [t[0], t[1], t[2] - swAt(art, t[2]) * (1024 / 572) * 0.9];
    const spk = ppl.find((x) => x[0] === bm[0]); const bxy = spk ? headOf(spk) : null;   // 말하는 사람이 이 공간에 있을 때만 말풍선

    // 위: 지도
    const zm = s.zm || defZ('zm');
    const n = net(NOW, zm.z, {});
    const k = mk(n);
    const hM = mapHandlers('zm', 'slice', 1, MAX_ZOOM);
    let o = '<section data-k="room" style="position: absolute; top: var(--hd, 96px); left: 0; right: 0; bottom: 0; display: flex; flex-direction: column" aria-label="대합실">';
    o += '<div style="position: relative; flex: 0 0 42%; min-height: 220px; background: #111214; border-bottom: 1px solid #1F2023">' + mapWrap(hM, mapSvg({ vb: vbStr(view(zm)), mode: 'slice', n, route: routeD, routeKey: 'room' + S.dest, k, marks: marks(k) }));
    o += '<div style="position: absolute; left: 20px; top: 16px; z-index: 5; padding: 12px 16px; border-radius: 12px; background: rgba(16,16,18,.9); border: 1px solid #323338"><div style="display: flex; align-items: center; gap: 12px"><h2 class="px" style="margin: 0; font-size: 22px">' + HOME + ' 대합실</h2><span aria-label="지금 ' + (live ? Math.max(1, LV.people) : 23 + (s.mine.length > 1 ? 1 : 0)) + '명 접속' + (live ? '' : ' (예시)') + '" style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 12px; border-radius: 999px; background: rgba(194,193,187,.14); color: #C2C1BB; font-size: 14px; font-weight: 700"><span aria-hidden="true" style="width: 8px; height: 8px; border-radius: 50%; background: #C2C1BB"></span>' + (live ? Math.max(1, LV.people) : 23 + (s.mine.length > 1 ? 1 : 0)) + (live ? '' : ' ' + EX) + '</span></div><div style="margin-top: 6px; font-size: 12px; color: #9A9993">굵은 선 = 내 막차 경로 · 지도 시각 ' + CLOCK(NOW) + '</div></div>';
    o += '<button type="button" class="room-return" aria-label="내 막차로 돌아가기"' +
      ev({ click: set({ screen: 'result', picker: false, menu: false, redit: null }) }) +
      '><svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 3 2 8l5 5M3 8h8a5 5 0 0 1 5 5v2"/></svg>내 막차</button>';
    o += '<a class="room-damta" href="room-damta/?st=' + encodeURIComponent(HOME) + '">🚬 담타로 기다리기</a>';
    o += '<div style="position: absolute; right: 20px; top: 16px; z-index: 5; padding: 10px 16px; border-radius: 8px; background: rgba(14,14,16,.92); border: 1.5px solid #F3F1E7; min-width: 260px"><div style="display: flex; align-items: baseline; gap: 10px"><span class="lcd" style="font-size: 28px; color: #F3F1E7">' + (has ? P.ls : '--:--') + '</span><span class="px" style="font-size: 18px; color: #F3F1E7">' + esc(dName) + ' 방면 막차</span></div><div style="margin-top: 2px; font-size: 12px; color: #C2C1BB">' + (has ? (rem > 0 ? dur(rem) + ' 남음 · 환승 ' + (P.s.length - 1) + '번' : '이미 출발') : '경로 준비 중') + '</div></div>';
    o += '</div>';

    // 아래: 룸 + 채팅
    o += '<div style="flex: 1; min-height: 0; display: flex">';
    o += '<div style="position: relative; flex: 1; min-width: 0; background: #18191C; overflow: hidden"><div class="artbox" style="position: absolute; inset: 0; display: grid; place-items: center"><div class="art"' + ev({ click: (e) => { const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * 100, y = ((e.clientY - r.top) / r.height) * 100; const cur = (S.me && S.me[S.art]) || ME0[S.art]; walkTo(x, y, Math.max(0.25, Math.min(2.5, Math.hypot(x - cur[0], (y - cur[1]) * 0.56) / 22))); } }) + ' style="cursor: pointer">';
    if (art === '2') o += '<video data-k="lgvid" src="' + IMG.lg + '" poster="' + IMG.lgp + '" autoplay muted loop playsinline aria-label="자정 넘은 낙성대역 지하 대기실 (도트 그림)" style="width: 100%; height: 100%; display: block; image-rendering: pixelated"></video>';
    else if (art === '3') o += '<img data-k="exitimg" src="' + IMG.ex + '" alt="자정 넘은 ' + HOME + '역 3번 출구 앞, 길 건너 편의점과 빈 택시, 심야버스 정류장 (도트 그림)" style="width: 100%; height: 100%; display: block; image-rendering: pixelated">' +
      '<div class="sign3 px" style="left: 4.9%; top: 21.6%; width: 9.4%; height: 7.2%; color: #1E6A2C; font-size: 1.3cqw">' + esc(HOME) + ' 3</div>' +
      '<div class="sign3 px" style="left: 57.1%; top: 29.2%; width: 18%; height: 1.8%; color: #2E6A8A; font-size: .8cqw">24시 편의점</div>' +
      '<div class="sign3 px" style="left: 78.6%; top: 32.4%; width: 12%; height: 2.4%; color: #FFE9C8; font-size: .9cqw">치킨</div>' +
      '<div class="sign3 px" style="left: 68.4%; top: 18.6%; width: 3.6%; height: 6.2%; color: #F3F1E7; font-size: 1.2cqw">N</div>' +
      '<div class="sign3 blink" aria-hidden="true" style="left: 39.3%; top: 46.4%; width: 2.7%; height: 1.6%; background: #FF5A4A; border-radius: 1px"></div>';
    else o += '<video data-k="pfvid" src="' + IMG.pf + '" poster="' + IMG.pfp + '" autoplay muted loop playsinline aria-label="자정 넘은 낙성대역 2호선 승강장 (도트 그림)" style="width: 100%; height: 100%; display: block; image-rendering: pixelated"></video>';
    // 블랙홀 (바닥에 뚫린 검은 구멍, 누르면 걸어가서 건너감)
    o += PORTALS[art].map((w) => { const pw = Math.max(5, Math.min(10, swAt(art, w[2]) * 1.5)); return '<button type="button" class="warp"' + ev({ click: (e) => { e.stopPropagation(); if (S.where !== art) { showToast('내 캐릭터: ' + SPACES[S.where] + ' · 블랙홀로 이동'); return; } const cur = (S.me && S.me[art]) || ME0[art]; walkTo(w[1], w[2], Math.max(0.25, Math.min(2.5, Math.hypot(w[1] - cur[0], (w[2] - cur[1]) * 0.56) / 22))); } }) + ' aria-label="블랙홀: ' + SPACES[w[0]] + '(으)로 건너가기" style="left: ' + w[1] + '%; top: ' + w[2] + '%; width: ' + pw.toFixed(2) + '%"><span class="warp-tag px">→ ' + SPACES[w[0]] + '</span></button>'; }).join('');
    o += ppl.map(([i, x, y]) => '<div data-k="oth' + art + i + '" class="me-spr" aria-hidden="true" style="left: ' + x + '%; top: ' + y + '%; width: ' + swAt(art, y).toFixed(2) + '%; transform: translate(-50%, -96%)' + (i % 2 ? ' scaleX(-1)' : '') + '; background-image: url(' + LOOKS.url(NPCL[i]) + '); background-size: 100% 100%"></div>').join('');
    if (art === '1') o += '<div class="board" aria-label="전광판 ' + (has ? P.ls : '--:--') + ' ' + esc(dName) + '행"><span class="lcd">' + (has ? P.ls : '--:--') + '</span><span class="px">' + esc(dName) + '</span></div>';
    o += ppl.map(headOf).map(([i, x, y]) => {
      const wave = () => { myBubAt = Date.now(); myBub = NAMES[i] + ' 님, 손 흔들어요!'; setState({}); beep(740); showToast(NAMES[i] + ' 님에게 손을 흔들었어요 (예시)'); };
      return '<button type="button" class="bob"' + ev({ click: wave }) + ' aria-label="' + NAMES[i] + ' · ' + STAT[TS[i]][0] + ', 손 흔들기" title="눌러서 손 흔들기" style="position: absolute; left: ' + x + '%; top: ' + y + '%; transform: translate(-50%, -100%); display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-family: inherit; white-space: nowrap; color: var(--fg); background: rgba(10,13,24,.86); border: 1px solid var(--line-2); cursor: pointer"><span style="width: 7px; height: 7px; border-radius: 50%; flex: none; background: ' + STAT[TS[i]][1] + '"></span>' + NAMES[i] + '</button>';
    }).join('');
    const tr = 'transition-duration: ' + (s.meDur || 0.14) + 's';
    if (here) o += '<div data-k="mespr' + s.tpN + '" class="me-spr' + (s.walking ? ' walk' : '') + (s.tpN ? ' warpin' : '') + '" aria-hidden="true" style="left: ' + feet[0] + '%; top: ' + feet[1] + '%; width: ' + SW + '%; transform: translate(-50%, -96%) scaleX(' + (s.face || 1) + '); background-image: url(' + LOOKS.url(myLook) + '); background-size: 100% 100%; ' + tr + '"></div>';
    if (here) o += '<div data-k="metag" class="me-tag" style="position: absolute; left: ' + meXY[0] + '%; top: ' + meXY[1] + '%; transform: translate(-50%, -100%); padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; white-space: nowrap; color: #111214; background: #F3F1E7; pointer-events: none; ' + tr + '">나 · ' + esc(LOOKS.name(myLook, false)) + '</div>';
    if (!(myBub && here) && bxy) o += '<div data-k="bub' + s.bub + '" class="bub" style="position: absolute; left: ' + bxy[1] + '%; top: calc(' + bxy[2] + '% - 26px); transform: translate(-50%, -100%); max-width: 240px; padding: 9px 13px; border-radius: 8px; font-size: 14px; color: #111214; background: #F3F1E7; box-shadow: 0 4px 0 rgba(0,0,0,.35); white-space: nowrap">' + esc(bm[3]) + '</div>';
    else if (myBub && here) o += '<div data-k="mybub" class="bub" style="position: absolute; left: ' + meXY[0] + '%; top: calc(' + meXY[1] + '% - 26px); transform: translate(-50%, -100%); max-width: 240px; padding: 9px 13px; border-radius: 8px; font-size: 14px; font-weight: 700; color: ' + (myBub.startsWith('🚨') ? '#F3F1E7; background: #E5484D' : '#111214; background: #F3F1E7') + '; box-shadow: 0 4px 0 rgba(0,0,0,.35); white-space: nowrap">' + esc(myBub) + '</div>';
    if (s.react && here) o += '<div data-k="react' + reactAt + '" class="rise" style="position: absolute; left: ' + feet[0] + '%; top: calc(' + feet[1] + '% + 4px); transform: translateX(-50%); font-size: 28px; line-height: 1; pointer-events: none">' + s.react + '</div>';
    o += '</div></div>';
    const lastAlert = (live ? LV.msgs.filter((m) => m.kind === 'text' && m.text.startsWith('🚨') && Date.now() - m.at < 10 * 60 * 1000).map((m) => m.text) : s.mine.filter((m) => m.text.startsWith('🚨') && Date.now() - alertAt < 10 * 60 * 1000).map((m) => m.text)).slice(-1)[0];
    if (lastAlert) o += '<div role="status" class="alert-band" style="position: absolute; left: 50%; bottom: 62px; transform: translateX(-50%); z-index: 6; display: flex; align-items: center; gap: 8px; max-width: calc(100% - 28px); height: 34px; padding: 0 14px; border-radius: 999px; background: rgba(229,72,77,.92); color: #F3F1E7; font-size: 14px; font-weight: 700; white-space: nowrap; pointer-events: none">' + esc(lastAlert) + ' · 주변을 살펴 주세요</div>';
    o += '<div style="position: absolute; top: 14px; left: 14px; height: 30px; padding: 0 12px; display: flex; align-items: center; gap: 6px; border-radius: 999px; background: rgba(14,14,16,.9); border: 1px solid #323338; font-size: 12px; color: #C2C1BB; pointer-events: none"><span class="px" style="color: #F3F1E7">← ↑ ↓ →</span> 이동 · 블랙홀로 다른 공간</div>';
    o += '<div style="position: absolute; top: 14px; right: 14px; display: flex; gap: 4px; padding: 4px; border-radius: 8px; background: rgba(14,14,16,.9); border: 1px solid #323338">' + Object.keys(SPACES).map((kk) => '<button type="button"' + ev({ click: set({ art: kk, picker: false }) }) + ' aria-pressed="' + (art === kk) + '" title="' + (s.where === kk ? '내 캐릭터가 있는 곳' : '구경하기') + '" style="display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 12px; border: 0; border-radius: 8px; font-size: 12px; font-family: inherit; cursor: pointer; ' + (art === kk ? 'background: #F3F1E7; color: #111214; font-weight: 700' : 'background: transparent; color: #C2C1BB') + '">' + SPACES[kk] + (s.where === kk ? '<span style="padding: 0 5px; border-radius: 4px; font-size: 11px; font-weight: 700; background: ' + (art === kk ? '#111214; color: #F3F1E7' : '#F3F1E7; color: #111214') + '">나</span>' : '') + '</button>').join('') + '</div>';
    if (!here) o += '<div style="position: absolute; top: 52px; right: 14px; display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 6px 0 12px; border-radius: 999px; background: rgba(14,14,16,.92); border: 1px solid #45464C; font-size: 12px; color: #E2E1DB">구경 중 · 내 캐릭터: ' + SPACES[s.where] + '<button type="button"' + ev({ click: set({ art: s.where }) }) + ' style="height: 24px; padding: 0 10px; border-radius: 999px; border: 0; background: #F3F1E7; color: #111214; font-size: 12px; font-weight: 700; font-family: inherit; cursor: pointer">내 자리로</button></div>';
    o += '<div style="position: absolute; left: 14px; bottom: 14px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; right: 200px">' +
      '<div style="height: 38px; padding: 0 16px; display: flex; align-items: center; border-radius: 999px; background: rgba(14,14,16,.92); font-size: 14px; color: #E2E1DB">달리는 중 ' + cnt('run') + ' · 탔어요 ' + cnt('ride') + ' · 놓쳤어요 ' + cnt('miss') + '</div>' +
      '<div style="display: flex; gap: 4px; padding: 4px; border-radius: 16px; background: rgba(14,14,16,.92)">' + ['👍', '🏃', '😭', '🙏', '🔥'].map((e) => '<button type="button"' + ev({ click: () => { reactAt = Date.now(); setState({ react: e }); beep(820); } }) + ' aria-label="반응 ' + e + ' 보내기" style="width: 30px; height: 30px; border: 0; border-radius: 50%; background: transparent; font-size: 16px; cursor: pointer">' + e + '</button>').join('') + '</div></div>';
    o += '<div style="position: absolute; right: 14px; bottom: 14px; display: flex; gap: 8px"><button type="button"' + ev({ click: set({ picker: true, lookTmp: Object.assign({}, S.look || { a: 0 }) }) }) + ' style="height: 40px; padding: 0 18px; border-radius: 8px; border: 1px solid #45464C; background: rgba(14,14,16,.92); color: #F3F1E7; font-size: 14px; font-weight: 700; cursor: pointer">캐릭터 바꾸기</button></div>';
    if (s.picker) {
      // 캐릭터 꾸미기: 동물 옷 → 옷 색 → 소품. 한 번 정하면 이 브라우저에 저장돼요.
      const T = LOOKS.norm(s.lookTmp || myLook);
      const pick = (k, v) => () => setState({ lookTmp: Object.assign({}, T, { [k]: v }) });
      const sel = (on) => on ? 'border: 2px solid #F3F1E7' : 'border: 2px solid transparent';
      const lab = (t) => '<div style="margin: 14px 0 6px; font-size: 12px; font-weight: 700; color: #9A9993">' + t + '</div>';
      o += '<div class="fade" style="position: absolute; inset: 0; z-index: 10; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; background: rgba(5,7,13,.6)"><div class="rise" role="dialog" aria-label="내 캐릭터 꾸미기" style="width: 640px; max-width: calc(100% - 32px); max-height: calc(100% - 24px); overflow-y: auto; padding: 20px; border-radius: 16px; background: #1F2023; border: 1px solid #323338">' +
        '<h3 style="margin: 0; font-size: 18px; font-weight: 700">' + (s.look ? '내 캐릭터 바꾸기' : '내 캐릭터 정하기') + '</h3><p style="margin: 6px 0 0; font-size: 14px; color: #9A9993">동물 옷 8 × 옷 색 10 × 소품 7 = 560가지 · 이 브라우저에 저장</p>' +
        '<div style="display: flex; flex-wrap: wrap; justify-content: center; gap: 18px; margin-top: 8px"><div style="flex: none; width: 168px; text-align: center"><div style="' + body(T, 168) + '; border-radius: 12px; background-color: #28292D"></div><div style="margin-top: 8px; font-size: 14px; font-weight: 700; color: ' + colOf(T) + '">' + esc(LOOKS.name(T)) + '</div></div><div style="flex: 1 1 300px; min-width: 0">' +
        lab('동물 옷') + '<div style="display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px">' + LOOKS.ANIMALS.map((nm, a) => '<button type="button"' + ev({ click: pick('a', a) }) + ' aria-pressed="' + (T.a === a) + '" aria-label="' + nm + '" title="' + nm + '" style="padding: 2px; border-radius: 8px; background: #1F2023; cursor: pointer; ' + sel(T.a === a) + '"><span style="display: block; ' + body({ a, c: T.c, i: T.i }, 44) + '; width: 100%"></span></button>').join('') + '</div>' +
        lab('옷 색') + '<div style="display: flex; flex-wrap: wrap; gap: 6px">' + LOOKS.COLORS.map((c, k) => '<button type="button"' + ev({ click: pick('c', k) }) + ' aria-pressed="' + (T.c === k) + '" aria-label="옷 색 ' + c[0] + '" title="' + c[0] + '" style="width: 30px; height: 30px; border-radius: 50%; cursor: pointer; padding: 0; background: ' + (k ? c[4] : 'conic-gradient(' + C1[T.a] + ' 0 50%, #F3F1E7 0)') + '; ' + (T.c === k ? 'outline: 3px solid #F3F1E7; outline-offset: 2px; border: 0' : 'border: 1px solid #45464C') + '"></button>').join('') + '</div>' +
        lab('소품') + '<div style="display: flex; flex-wrap: wrap; gap: 6px">' + LOOKS.ITEMS.map((nm, k) => '<button type="button"' + ev({ click: pick('i', k) }) + ' aria-pressed="' + (T.i === k) + '" style="height: 30px; padding: 0 12px; border-radius: 999px; font-size: 12px; font-family: inherit; cursor: pointer; ' + (T.i === k ? 'background: #F3F1E7; color: #111214; font-weight: 700; border: 0' : 'background: transparent; color: #C2C1BB; border: 1px solid #45464C') + '">' + nm + '</button>').join('') + '</div></div></div>' +
        '<div style="margin-top: 18px; display: flex; gap: 10px"><button type="button"' + ev({ click: () => setState({ lookTmp: LOOKS.random() }) }) + ' style="height: 42px; padding: 0 14px; border-radius: 8px; border: 1px solid #45464C; background: transparent; color: #F3F1E7; font-size: 14px; font-family: inherit; cursor: pointer">↻ 아무거나</button>' + (s.look ? '<button type="button"' + ev({ click: set({ picker: false }) }) + ' style="height: 42px; padding: 0 14px; border-radius: 8px; border: 1px solid #45464C; background: transparent; color: #C2C1BB; font-size: 14px; font-family: inherit; cursor: pointer">닫기</button>' : '') + '<button type="button"' + ev({ click: () => { LOOKS.save(T); setState({ look: T, picker: false }); showToast('오늘 밤은 ' + LOOKS.name(T, false) + '(으)로 들어가요'); } }) + ' style="flex: 1; height: 42px; border-radius: 8px; border: 0; background: #F3F1E7; color: #111214; font-size: 16px; font-weight: 700; font-family: inherit; cursor: pointer">이 캐릭터로 정하기</button></div></div></div>';
    }
    o += '</div>';

    // 채팅
    const hashIdx = (u) => { let h = 7; for (const c of String(u || 'x')) h = (h * 31 + c.charCodeAt(0)) % 9973; return h % 8; };
    const statOf = (m) => Object.keys(STAT).find((k) => m.kind === 'preset' && STAT[k][0] === m.text);
    const HM = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const NOPILL = { label: '', style: 'display: none' };
    const liveMsgs = !live ? [] : LV.msgs.filter((m) => s.tab === 'st' ? m.station === HOME : s.tab === 'line' ? (!!myLine && m.line === myLine) : true).map((m) => {
      const mine = m.uid === LV.uid; const who = mine ? myLook : NPCL[hashIdx(m.uid)]; const k = statOf(m);
      return { av: face(who, 36), name: (mine ? '나 · ' : '') + (m.name || '이름 없음') + (m.verified ? ' 📍' : '') + (s.tab === 'st' ? '' : ' · ' + m.station), nc: colOf(who), pill: k ? pill(k) : NOPILL, time: HM(m.at), text: m.text, mine, like: '' };
    });
    const msgs = live ? liveMsgs : all.map((m, mi) => {
      const key = s.tab + ':' + m[0]; const on = !!s.liked[key];
      return { av: face(NPCL[m[0]], 36), name: NAMES[m[0]], nc: colOf(NPCL[m[0]]), pill: pill(m[1]), time: m[2], text: m[3], mine: false, like: '<button type="button"' + ev({ click: () => setState({ liked: Object.assign({}, S.liked, { [key]: !on }) }) }) + ' aria-pressed="' + on + '" style="margin-top: 6px; height: 24px; padding: 0 10px; border-radius: 999px; font-size: 11px; font-family: inherit; cursor: pointer; ' + (on ? 'background: rgba(243,241,231,.16); color: #F3F1E7; border: 1px solid #F3F1E7' : 'background: transparent; color: #9A9993; border: 1px solid #323338') + '">나도 ' + (likeBase[mi % 5] + (on ? 1 : 0)) + '</button>' };
    }).concat(s.mine.map((m) => ({ av: face(myLook, 36), name: '나 · ' + LOOKS.name(myLook, false), nc: colOf(myLook), pill: pill(m.st), time: m.time, text: m.text, mine: true, like: '' })));
    o += '<aside style="width: 420px; flex: none; display: flex; flex-direction: column; padding: 14px 20px 12px; background: #18191C; border-left: 1px solid #1F2023">';
    o += '<div style="display: flex; gap: 8px">' + [['st', '이 역'], ['line', '같은 노선'], ['time', live ? '전체' : '내 막차 시각']].map(([kk, l]) => '<button type="button"' + ev({ click: set({ tab: kk }) }) + ' aria-pressed="' + (s.tab === kk) + '" style="height: 30px; padding: 0 16px; border-radius: 999px; font-size: 14px; font-family: inherit; cursor: pointer; ' + (s.tab === kk ? 'background: #F3F1E7; color: #111214; border: 1px solid #F3F1E7; font-weight: 700' : 'background: transparent; color: #C2C1BB; border: 1px solid #45464C') + '">' + l + '</button>').join('') + '</div>';
    o += '<div id="chatlog" class="scroll" style="flex: 1; min-height: 0; margin-top: 10px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; padding-right: 4px">' + (live && !msgs.length ? '<p style="margin: 24px 0; text-align: center; font-size: 14px; color: #83827C">' + (LV.isMember ? '아직 대화 없음' : '입장 코드·이름 입력 후 대화 보기') + '</p>' : '') + msgs.map((m, i) => '<div data-k="' + s.tab + (m.mine ? 'm' : 'o') + i + '" class="rise" style="display: flex; gap: 10px"><div style="' + m.av + '"></div><div style="flex: 1; min-width: 0"><div style="display: flex; align-items: center; gap: 6px"><span style="font-size: 14px; font-weight: 700; color: ' + m.nc + '">' + esc(m.name) + '</span><span style="' + m.pill.style + '">' + m.pill.label + '</span><span class="num" style="margin-left: auto; font-size: 16px; color: #83827C">' + m.time + '</span></div><div style="margin-top: 5px; max-width: 100%; padding: 9px 13px; border-radius: 8px; font-size: 14px; line-height: 1.45; ' + (m.text.startsWith('🚨') ? 'color: #F3F1E7; font-weight: 700; background: rgba(229,72,77,.22); border: 1.5px solid #E5484D' : m.mine ? 'color: #F3F1E7; background: #2A2A22; border: 1.5px solid #F3F1E7' : 'color: #E2E1DB; background: #28292D; border: 1px solid #28292D') + '">' + esc(m.text) + '</div>' + m.like + '</div></div>').join('') + '</div>';
    if (!live) o += '<div style="margin-top: 6px; height: 18px; display: flex; align-items: center; gap: 6px; font-size: 12px; color: #9A9993"><span class="pulse" style="width: 6px; height: 6px; border-radius: 50%; background: #9A9993"></span>' + NAMES[all[(s.bub + 1) % all.length][0]] + ' 님이 입력 중</div>';
    o += '<div style="margin-top: 6px; display: flex; gap: 8px">' + [['run', 0], ['ride', 1], ['miss', 3]].map(([kk, ci]) => '<button type="button"' + ev({ click: live ? () => { setState({ myStatus: kk }); liveSend(STAT[kk][0], 'preset'); } : set({ myStatus: kk }) }) + ' aria-pressed="' + (s.myStatus === kk) + '" style="display: flex; align-items: center; gap: 8px; flex: 1 1 0; min-width: 0; min-height: 46px; padding: 6px 10px; border-radius: 8px; font-family: inherit; cursor: pointer; text-align: left; background: #1F2023; ' + (s.myStatus === kk ? 'border: 1.5px solid #F3F1E7' : 'border: 1px solid #323338') + '"><span style="' + body(kk === s.myStatus ? myLook : NPCL[ci], 30) + '"></span><span><span style="display: block; font-size: 14px; font-weight: 700; color: ' + STAT[kk][1] + '">' + STAT[kk][0] + '</span><span style="display: block; font-size: 11px; color: #9A9993">' + cnt(kk) + '명</span></span></button>').join('') + '</div>';
    // 안전 알림: 대합실 모두에게 알림 (한 번 더 확인하고 보냄). 위급하면 112·119 전화가 먼저.
    const AP = ALERTS.find((A) => A[0] === s.alertPick);
    const sendAlert = (A) => {
      const t = '🚨 ' + A[1] + ' · ' + HOME + ' ' + SPACES[S.where];
      if (live && !canSend) { showToast('입장 코드·이름 먼저 입력'); return; }
      alertAt = Date.now(); myBubAt = Date.now(); myBub = t; beep(440); setTimeout(() => beep(440), 160);
      if (live) { setState({ alertPick: '', alertOpen: false }); LV.send(t, HOME, 'text').then((r) => { showToast(r.ok ? '대합실에 알림 전송' : r.note || '전송 실패'); }).catch(() => showToast('전송 실패')); return; }
      else setState({ alertPick: '', alertOpen: false, mine: S.mine.concat([{ st: S.myStatus, text: t, time: CLOCK(NOW + 1) }]) });
      showToast('예시 모드 · 내 화면에만 표시');
    };
    const alertOn = !!AP || !!s.alertOpen;
    o += '<div role="group" aria-label="안전 알림" style="margin-top: 8px; padding: ' + (alertOn ? '8px 10px' : '4px 10px') + '; border-radius: 8px; ' + (alertOn ? 'background: rgba(229,72,77,.08); border: 1px solid rgba(229,72,77,.4)' : 'background: transparent; border: 1px solid var(--line-2)') + '">';
    if (!AP && !alertOn) o += '<button type="button"' + ev({ click: set({ alertOpen: true }) }) + ' aria-expanded="false" style="display: flex; align-items: center; gap: 6px; width: 100%; height: 26px; padding: 0; border: 0; background: transparent; color: #9A9993; font-size: 12px; font-family: inherit; cursor: pointer; text-align: left"><span><span aria-hidden="true">🚨</span> 안전 알림</span><span aria-hidden="true" style="margin-left: auto">▾</span></button>';
    else if (!AP) o += '<div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap"><button type="button"' + ev({ click: set({ alertOpen: false }) }) + ' aria-expanded="true" style="padding: 0; border: 0; background: transparent; font-size: 12px; font-weight: 700; font-family: inherit; color: #FF7A66; cursor: pointer"><span aria-hidden="true">🚨</span> 안전 알림 <span aria-hidden="true">▴</span></button>' + ALERTS.map((A) => '<button type="button"' + ev({ click: set({ alertPick: A[0] }) }) + ' style="height: 28px; padding: 0 10px; border-radius: 999px; border: 1px solid #E5484D; background: transparent; color: #E2E1DB; font-size: 12px; font-weight: 700; font-family: inherit; cursor: pointer">' + A[1] + '</button>').join('') + '</div>';
    else o += '<div style="font-size: 14px; line-height: 1.5; color: #F3F1E7">대합실 모두에게 <b>“' + AP[1] + '”</b> 를 알릴까요? <span style="color: #C2C1BB">(' + esc(HOME) + ' ' + SPACES[s.where] + ')</span></div>' +
      (AP[2] ? '<div style="margin-top: 2px; font-size: 12px; color: #C2C1BB">위급하면 알림보다 먼저 <a href="tel:' + AP[2] + '" style="color: #F3F1E7; font-weight: 700">' + AP[2] + '</a>' + (AP[2] === '119' ? ' (구조·구급)' : ' (경찰)') + '에 전화하세요.</div>' : '<div style="margin-top: 2px; font-size: 12px; color: #C2C1BB">가까이 가지 말고, 역무실이나 밝은 곳으로 피하세요.</div>') +
      '<div style="margin-top: 8px; display: flex; gap: 8px"><button type="button"' + ev({ click: () => sendAlert(AP) }) + ' style="flex: 1; height: 34px; border-radius: 8px; border: 0; background: #E5484D; color: #F3F1E7; font-size: 14px; font-weight: 700; font-family: inherit; cursor: pointer">알리기</button><button type="button"' + ev({ click: set({ alertPick: '', alertOpen: false }) }) + ' style="height: 34px; padding: 0 14px; border-radius: 8px; border: 1px solid #45464C; background: transparent; color: #C2C1BB; font-size: 14px; font-family: inherit; cursor: pointer">취소</button></div>';
    o += '</div>';
    // 진짜 채팅인데 아직 입장 전이면: 입장 코드 + 이름 (코드는 팀 안에서만 공유, 어디에도 적지 않기)
    const needJoin = live && !canSend;
    const fld = 'min-width: 0; height: 42px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg-1); color: var(--fg); font-size: 14px; font-family: inherit';
    const doJoin = async () => {
      const nm = (S.jname || '').trim(); if (!nm) { showToast('이름을 적어 주세요'); return; }
      const ok = LV.isMember ? await LV.setName(nm) : await LV.join(S.jcode || '', nm);
      if (ok) { S.jcode = ''; showToast(LV.myName + ' 님, 어서 오세요'); setState({}); } else showToast(LV.isMember ? '이름을 저장하지 못했어요' : '코드가 맞지 않아요');
    };
    if (needJoin) o += '<div style="margin-top: 8px; display: flex; gap: 8px">' + (LV.isMember ? '' : '<input type="password" autocomplete="off" value="' + esc(S.jcode || '') + '"' + ev({ input: (e) => { S.jcode = e.target.value; } }) + ' placeholder="입장 코드" aria-label="입장 코드" style="flex: 1; ' + fld + '">') + '<input value="' + esc(S.jname || '') + '"' + ev({ input: (e) => { S.jname = e.target.value.slice(0, 20); }, keydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { S.jname = e.target.value; doJoin(); } } }) + ' maxlength="20" placeholder="이름 (실명)" aria-label="이름" style="flex: 1; ' + fld + '"><button type="button"' + ev({ click: doJoin }) + ' style="height: 42px; padding: 0 16px; border-radius: 8px; border: 0; background: var(--y); color: var(--on-y); font-size: 16px; font-weight: 700; cursor: pointer">입장</button></div>';
    else {
    o += '<div style="margin-top: 8px; display: flex; gap: 6px; flex-wrap: wrap">' + ['저도 뛰는 중이에요', '몇 번째 칸이 빨라요?', '다들 화이팅', '첫차 같이 기다려요'].map((t) => '<button type="button"' + ev({ click: () => post(t) }) + ' style="height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--line-2); background: transparent; color: var(--fg-2); font-size: 12px; font-family: inherit; cursor: pointer">' + t + '</button>').join('') + '</div>';
    o += '<div style="margin-top: 8px; display: flex; gap: 10px"><input value="' + esc(s.draft) + '"' + ev({ input: (e) => { S.draft = e.target.value.slice(0, 30); }, keydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { S.draft = e.target.value; send(); } } }) + ' maxlength="30" placeholder="' + (live ? '한마디 남기기 (실명, 30자)' : '한마디 남기기 (익명, 30자)') + '" aria-label="한마디 남기기" style="flex: 1; min-width: 0; height: 42px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg-1); color: var(--fg); font-size: 14px; font-family: inherit"><button type="button"' + ev({ click: send }) + ' style="height: 42px; padding: 0 18px; border-radius: 8px; border: 0; background: var(--y); color: var(--on-y); font-size: 16px; font-weight: 700; cursor: pointer">보내기</button></div>';
    }
    o += '<div style="margin-top: 6px; display: flex; align-items: center; gap: 10px; font-size: 11px; color: #83827C">' + (live ? '<span style="flex: 1">' + (LV.status === 'offline' ? '연결 끊김 · 새로고침' : '실시간 채팅 · ABS 14기 실명 · 욕설·전화번호 가림') + '</span>' + (LV.geo ? '<label style="display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap" title="위치는 이 브라우저에서만 계산하고, 서버에는 인증 여부만 보내요"><input type="checkbox"' + (LV.verify ? ' checked' : '') + ev({ change: (e) => LV.setVerify(e.target.checked) }) + '> 📍 ' + esc(HOME) + ' 근처면 현장 인증</label>' : '') : '발표용 예시 채팅 · 욕설·개인정보 자동 가림') + '</div></aside>';
    return o + '</div></section>';
  }

  // ===== 07 다른 도시: 해외 메가맵(megamap-world)과 도시 비교(radial/compare)를 머리줄 아래에 그대로 띄운다 =====
  // 발표용 주소(talk.html)로 들어온 창이면 위쪽 막대에 '결론' 버튼을 늘 보여 준다
  const TALK = (() => { try { return !!sessionStorage.getItem('makcha-talk'); } catch (e) { return false; } })();
  const WORLD = [['cmp', '막차 비교', 'radial/compare.html?mode=all&cities=seoul,nyc,london'], ['map', '밤 지도', 'megamap-world/index.html?city=london']];
  // ===== 08 해외도시 막차지도: 도쿄·뉴욕·런던·파리 메가맵 위에서 역별 막차 보기 (world-station/) =====
  const ABROAD = '<section data-k="abroad" class="world" aria-label="해외도시 막차지도"><iframe data-k="abroad-map" src="world-station/index.html?v=3&amp;city=tokyo" title="해외도시 막차지도"></iframe></section>';
  const OWN_CLOCK = (screen) => screen === 'world' || screen === 'abroad';   // 서울 시각·요일·접근 띠를 쓰지 않는 화면
  function worldHtml({ set }) {
    const cur = WORLD.find(([k]) => k === S.wview) || WORLD[0];
    return '<section data-k="world" class="world" aria-label="다른 도시">' +
      '<div class="world-bar"><p><b>다른 도시의 밤은 몇 시까지일까?</b><span>평일 예정 시간표</span></p>' +
      '<div class="world-seg" role="group" aria-label="보기 고르기">' + WORLD.map((w) => '<button type="button"' + ev({ click: set({ wview: w[0] }) }) + ' aria-pressed="' + (w === cur) + '">' + w[1] + '</button>').join('') + '</div></div>' +
      '<iframe data-k="world-' + cur[0] + '" src="' + cur[2].replace(/&/g, '&amp;') + '" title="' + cur[1] + '"></iframe></section>';
  }

  // ===== 09 화면 흐름도 (상자 + 화살표) =====
  function flowHtml({ openPick, goHome, set }) {
    const F = (id, name, go) => ({ id, name, go });
    const rows = [
      [F('01', SCR.home[1] + ' · 21:00에서 지금까지, 노선이 꺼지고 ' + startName + '에서 빛이 퍼짐', goHome), F('01-1', '지도 둘러보기 · 시간 막대, 확대·드래그', () => enterMap({ screen: 'home', p: 1, t: NOW })), F('01-2', '어디까지 가세요? · 출발·도착역 검색, 초성 검색, ⇅ 바꾸기', openPick)],
      [F('02', SCR.reach[1] + ' · 내 출발역에서 지금 떠나면 닿는 노선만 남고, 시간 따라 꺼짐 · 레이더', set({ screen: 'reach' })), F('03', '내 막차 · 남은 시간, 열차·환승역, 끊기면 N버스·택시·첫차', set({ screen: 'result' })), F('03-1', '지도 자세히 보기 · 역을 눌러 목적지 바꾸기', set({ screen: 'detail', popup: -1 }))],
      [F('04', SCR.near[1] + ' · 걸어갈 만한 역에서 타면 막차가 몇 시인지 비교', set({ screen: 'near', redit: null, zn: null })), F('05', SCR.first[1] + ' · 첫차까지 근처에서 기다릴 곳', set({ screen: 'first', zf: null })), F('06', '대합실 · 위 노선 지도, 아래 룸과 채팅', set({ screen: 'room' }))],
      [F('07', '다른 도시 · 서울과 다른 대도시의 막차 비교, 밤 지도', set({ screen: 'world' })), F('08', SCR.abroad[1] + ' · 네 도시의 역과 랜드마크를 눌러 그 역 막차 보기', set({ screen: 'abroad' })), F('☰', '메뉴 · 이 흐름도, 단축키, 연결 끊김 화면', set({ menu: true }))],
    ];
    let o = '<section data-k="flow" class="scroll" style="position: absolute; top: var(--hd, 96px); left: 0; right: 0; bottom: 0; overflow-y: auto; padding: 36px 48px; background: var(--bg-1)" aria-label="화면 흐름도"><div class="kicker">(09) 메뉴 › 화면 흐름도</div><h2 class="mega" style="margin: 10px 0 8px">화면 흐름도</h2><p style="margin: 0 0 32px; font-size: 16px; color: var(--fg-3)">화면이 이어지는 순서예요. 상자를 누르면 그 화면으로 가요.</p>';
    // 뱀 모양: 1줄 왼→오, 2줄 오→왼, 3줄 왼→오. 아래 화살표는 줄 끝 상자 밑에.
    rows.forEach((row, i) => {
      const rev = i % 2 === 1;
      const box = (b) => { const [t, d] = b.name.split(' · '); return '<button type="button" class="flowb"' + ev({ click: b.go }) + '><span class="kicker" style="color: inherit">(' + b.id + ')</span><span class="flowt">' + t + '</span><span style="display: block; margin-top: 6px; font-size: 14px; line-height: 1.45; opacity: .75">' + (d || '') + '</span></button>'; };
      const arrow = '<div aria-hidden="true" style="width: 44px; flex: none; display: grid; place-items: center; color: var(--y); font-size: 22px">' + (rev ? '←' : '→') + '</div>';
      const shown = rev ? row.slice().reverse() : row;
      o += '<div style="display: flex; align-items: stretch">' + shown.map((b, j) => box(b) + (j < shown.length - 1 ? arrow : '')).join('') + '</div>';
      if (i < rows.length - 1) o += '<div aria-hidden="true" style="display: grid; grid-template-columns: 1fr 44px 1fr 44px 1fr; height: 40px; color: var(--y); font-size: 22px"><span style="grid-column: ' + (rev ? 1 : 5) + '; display: grid; place-items: center">↓</span></div>';
    });
    o += '<h3 style="margin: 40px 0 8px; font-size: 18px; font-weight: 700">자료</h3><div style="border-radius: 12px; border: 1px solid #323338; overflow: hidden; font-size: 14px; line-height: 1.5">' +
      [['1~8호선 역 249개 · 평일 막차 시각 (지도 구간)', '팀 저장소 (서울 열린데이터광장)', false], ['모든 역 막차 경로', 'KRIC 평일·주말(토·일·공휴일) 시간표로 계산', false], ['환승 시간', '서울교통공사 환승역 거리 (공공데이터포털, 2026-08-31)', false], ['첫차 기다릴 곳 (찜질방·PC방·24시 카페)', 'OpenStreetMap · 기획팀 조사', false], ['N버스 노선', '팀 저장소 (서울 열린데이터광장 OA-1095)', false], ['N버스 운행시간·배차간격 18개 노선', '팀 저장소 data-only-review (서울시·인천공항 공개 시간표)', false], ['1~8호선 연장 구간과 나머지 수도권 노선 평일 막차, 249개 역 밖 목적지 경로', '팀 확인 KRIC 공개 파일 (철도 데이터 포털, 2026-06-30 기준 파일)', false], ['수도권 지하철 역 위치, ' + HOME + ' 지나는 시내버스 ' + MAP.buses.length + '개 노선 모양', 'T-Data 서울교통빅데이터플랫폼 (지하철역·버스 노선·정류장 마스터)', false], ['시내버스 막차 시각', BUS_REAL ? '팀 저장소 nakseongdae_bus_last.csv (서울시 버스정보, 12/13(일) 정류소 실제 막차)' : '추정 (기점 22:40 출발, 평균 20km/h)', false], ['GTX-A·용인에버라인·인천2호선 막차 (지도)', window.RAILLAST ? '팀 저장소 light_rail_last_weekday.csv (운영사·카카오맵 평일 시간표)' : '추정 (원본에 시각 없음, 00:00)', false], ['N버스 정류소별 시각', '예시', true], ['택시 요금', '서울시 중형택시 요금표 × 직선거리 1.3배 어림 (web/taxi.js)', false], ['첫차 시각·요금', '예시', true], ['대합실 채팅·사람 수', '실제 (팀 Supabase 채팅, web/ 사이트와 같은 방). 연결 안 되면 예시', false]]
        .map(([a, b, ex], i) => '<div style="display: grid; grid-template-columns: 1.4fr 1fr; gap: 12px; padding: 12px 16px; ' + (i ? 'border-top: 1px solid #1F2023' : 'background: #18191C') + '"><b>' + a + '</b><span style="color: #C2C1BB">' + (ex ? EX : b) + '</span></div>').join('') + '</div>';
    return o + '</section>';
  }

  // ---------- 그리기 ----------
  let lastScreen = '', lastPhase = '', lastFor = '', lastROpen = false, lastRedit = null, lastTOpen = false, lastPf = null, chatLen = 0;
  window.addEventListener('resize', () => requestAnimationFrame(draw));
  // 사이드바를 왼쪽으로 밀면(손가락·트랙패드) 접힌다. 다시 펴기는 머리줄 왼쪽 버튼
  let sw = null, swX = 0, swT = 0;
  const inSide = (e) => e.target.closest && e.target.closest('section > aside.scroll');
  root.addEventListener('touchstart', (e) => { sw = inSide(e) && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (!sw) return; const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y; sw = null;
    if (dx < -60 && Math.abs(dx) > Math.abs(dy) * 1.5) setState({ sideOff: true });
  }, { passive: true });
  root.addEventListener('wheel', (e) => {
    if (!inSide(e) || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const now = Date.now(); if (now - swT > 300) swX = 0; swT = now; swX += e.deltaX;
    if (swX > 80) { swX = 0; setState({ sideOff: true }); }
  }, { passive: true });
  function draw() {
    syncDay();
    root.style.setProperty('--hd', S.picked && !OWN_CLOCK(S.screen) ? '96px' : '56px');
    root.classList.toggle('side-off', !!S.sideOff);
    patch(root, build);
    // 목적지 창이 열리면 검색칸에 바로 입력
    const key = S.screen + ':' + S.phase + ':' + S.pickFor;
    if (key !== lastScreen + ':' + lastPhase + ':' + lastFor && S.screen === 'home' && S.phase === 'pick') { const q = document.getElementById('pickq'); if (q) q.focus(); }
    lastScreen = S.screen; lastPhase = S.phase; lastFor = S.pickFor;
    if (S.redit && S.redit !== lastRedit) { const r = document.getElementById('redq'); if (r) r.focus(); }
    lastRedit = S.redit;
    if (S.screen === 'reach' && S.rOpen && !lastROpen) { const r = document.getElementById('reachq'); if (r) r.focus(); }
    lastROpen = S.screen === 'reach' && S.rOpen;
    if (S.tOpen && !lastTOpen) { const l = document.getElementById('tlist'), c = l && l.querySelector('[data-on]'); if (c) l.scrollTop = c.offsetTop - 120; }
    lastTOpen = !!S.tOpen;
    if (S.screen === 'first' && S.pf !== lastPf && S.pf != null) { const r = root.querySelector('[data-place="' + S.pf + '"]'); if (r) r.scrollIntoView({ block: 'nearest' }); }
    lastPf = S.pf;
    const log = document.getElementById('chatlog');
    const nLog = S.mine.length + (window.MAKCHA_LIVE ? window.MAKCHA_LIVE.total : 0);
    if (log && nLog !== chatLen) { log.scrollTop = log.scrollHeight; chatLen = nLog; }
    syncHistory();
  }

  // 키보드
  document.addEventListener('keydown', (e) => {
    const s = S;
    const tag = (e.target && e.target.tagName) || '';
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && s.screen === 'home' && s.phase === 'map' && tag !== 'INPUT') {
      e.preventDefault();
      setState({ ht: Math.max(0, Math.min(300, (s.ht == null ? NOW : s.ht) + (e.key === 'ArrowRight' ? 5 : -5))), hplay: false });
      return;
    }
    if (e.key === ' ' && s.screen === 'home' && s.phase === 'map' && tag !== 'INPUT' && tag !== 'BUTTON') { e.preventDefault(); setState({ hplay: !s.hplay, ht: s.ht == null || s.ht >= 300 ? NOW : s.ht }); return; }
    if (s.screen === 'room' && !s.picker && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      const D = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] }[e.key];
      if (D) { e.preventDefault(); walkStep(D[0], D[1]); return; }
    }
    if (e.key === '?' && tag !== 'INPUT') { setState({ help: !s.help }); return; }
    if (e.key !== 'Escape') return;
    if (s.help) setState({ help: false });
    else if (s.menu) setState({ menu: false });
    else if (s.coach) setState({ coach: 0 });
    else if (s.picker) setState({ picker: false });
    else if (s.tOpen) setState({ tOpen: false });
    else if (s.redit) setState({ redit: null, rq2: '' });
    else if (s.screen === 'detail') setState({ screen: 'result' });
    else if (s.screen === 'home' && s.phase === 'pick') setState({ phase: 'map', pickMap: true });
  });
  document.addEventListener('mouseup', () => { drag = null; });

  window.addEventListener('makcha-live', () => setState({}));
  if (cameBack) restoreView(cameBack);
  draw();
  setInterval(tick, 50);
})();
