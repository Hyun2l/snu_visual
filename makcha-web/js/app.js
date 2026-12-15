// 막차 대합실 · 화면 로직
// 시안(makcha_web_sian.dc.html)의 상태·계산을 그대로 옮기고, 화면은 render.js 로 그린다.
(function () {
  const { ev, esc, patch } = window.UI;

  // ---------- 상수 ----------
  let NOW = MAP.now || 210; // 지금 = 00:30 (21:00 기준 분). 발표용으로 고정, js/geo.js. 🚇 지금 모드를 켜면 실제 시각으로 바뀜
  const DEMO_NOW = NOW;
  const DUR = 11000;    // 21:00 → 지금, 인트로 약 11초 (앞부분은 더 빨리)
  const ALARM = 10;     // 막차 몇 분 전에 알려 줄지
  const W = MAP.w, H = MAP.h;
  const ST = MAP.st, ORIG = MAP.orig;
  const ON = ST[ORIG][0]; // 출발역(현재 위치) 이름 = 낙성대
  const NLINE = new Set(MAP.lines.map((l) => l.name)).size; // 지도에 있는 지하철 노선 수
  const HERE = [ST[ORIG][1], ST[ORIG][2]];
  const IMG = { city: 'img/city-hd.png', ext: 'img/city-ext.png', // ext: 서울 밖(경기·인천)까지 넓힌 바닥 그림
    h1: 'img/head1.png', h2: 'img/head2.png', s1: 'img/sprite1.png', s2: 'img/sprite2.png', r2: 'img/room2.png', r1: 'img/room1.png', pf: 'img/platform.mp4', pfp: 'img/platform.png', lg: 'img/lounge.mp4', lgp: 'img/lounge.png', lt: 'img/lasttrain.mp4', ltp: 'img/lasttrain.png', dw: 'img/dawn.mp4', dwp: 'img/dawn.png', t1: 'img/sprite1-t.png', t2: 'img/sprite2-t.png' }; // t: 배경을 뺀 걷는 캐릭터용
  const EX = '<span class="ex">예시</span>';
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

  const SEG = (s) => 'M' + s[0] + ' ' + s[1] + 'L' + s[2] + ' ' + s[3];
  const PL = (pts) => (pts.length ? 'M' + pts.map((p) => p[0] + ' ' + p[1]).join('L') : '');
  const CLOCK = (t) => { const m = 21 * 60 + Math.round(t); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0'); };
  // '00:30' → 21:00부터 지난 분 (210). 정오 전 시각은 다음 날로 본다
  const TM = (hm) => { const [h, m] = hm.split(':').map(Number); return (h < 12 ? h + 24 : h) * 60 + m - 21 * 60; };
  const REAL = '<span class="ex" style="color: var(--ok); background: rgba(59,224,122,.14)">공개 자료</span>';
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
  const dur = (m) => { m = Math.max(0, Math.round(m)); return m >= 60 ? Math.floor(m / 60) + '시간 ' + (m % 60) + '분' : m + '분'; };
  const LINE = {};
  MAP.lines.forEach((l) => { const k = l.id.replace(/[ab]$/, ''); if (!LINE[k]) LINE[k] = l; });
  const LC = (id) => (LINE[String(id).replace(/[ab]$/, '')] || { c: '#8A93AB' }).c;
  const LN = (id) => (LINE[String(id).replace(/[ab]$/, '')] || { name: id }).name;
  const SHORT = { AR: '공항', KJ: '경의', SB: '수인', DX: '신분당', UI: '우이', SL: '신림', WS: '서해', GC: '경춘', GG: '경강', GL: '김포골드', UJ: '의정부', EV: '에버라인', I1: '인천1', I2: '인천2', GA: 'GTX-A' };
  const chip = (id) => { const k = String(id).replace(/[ab]$/, ''); const light = ['9', 'KJ', 'SB', 'UI', 'WS', 'UJ', 'EV'].indexOf(k) >= 0; return { n: SHORT[k] || (k + '호선'), style: 'display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 10px; font-size: 11px; font-weight: 700; color: ' + (light ? '#14161C' : '#F3F1E7') + '; background: ' + LC(k) }; };
  const NCHIP = { n: 'N버스', style: 'display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 10px; font-size: 11px; font-weight: 700; color: var(--fg-soft); background: var(--line-2)' };
  const chipHtml = (c) => '<span style="' + c.style + '">' + esc(c.n) + '</span>';
  const IDX = (name) => ST.findIndex((s) => s[0] === name);
  const NOWON = IDX('노원');
  const RECENT = ['강남', '합정', '신도림'].map(IDX);
  const STEPS = [[0, 50], [50, 110], [110, NOW]];
  const CAP = [
    ['밤 9시, 서울은 아직 환해요', '수도권 지하철 ' + NLINE + '개 노선 ' + ST.length + '개 역과 버스 노선이 언제 꺼지는지 지도로 보여 드릴게요.'],
    ['10시가 넘으면 버스부터 하나둘 꺼져요', ON + '를 지나는 시내버스 ' + MAP.buses.length + '개 노선이에요. 노선 모양은 공개 자료, 꺼지는 시각은 추정이에요.'],
    ['막차 시간이 가까워질수록 시계가 느려져요', '지금 시각까지 천천히 따라가 볼게요.'],
    ['지금 ' + CLOCK(NOW) + ', ' + ON + '에서 아직 다니는 길이에요', '내 자리에서부터 지금 운행 중인 노선이 끝까지 퍼져 나가요.'],
  ];
  const N2 = ['노란 배낭', '연두 목도리', '파란 목도리', '코랄 후드', '보라 배낭', '민트 목도리', '보라 후드', '크림 후드'];
  const C2 = ['#FFC23A', '#B5E39A', '#86B6FF', '#FF8F7A', '#C9A3FF', '#8FE3C8', '#C9A3FF', '#F2E6CF'];
  const N1 = ['노란 토끼', '검은 고양이', '주황 여우', '갈색 곰', '갈색 강아지', '펭귄', '초록 개구리', '크림 후드'];
  const C1 = ['#FFC23A', '#A9B2C6', '#FF9A3D', '#D69A6A', '#D2AA74', '#DDE3EE', '#62D48E', '#F2E6CF'];
  const STAT = { wait: ['기다림', '#AAB2C5', 'rgba(170,178,197,.16)'], ride: ['탔어요', '#5FE08E', 'rgba(95,224,142,.14)'], miss: ['놓쳤어요', '#FF8A7A', 'rgba(255,138,122,.14)'], run: ['달리는 중', '#F3F1E7', 'rgba(243,241,231,.15)'] };
  const pill = (k) => ({ label: STAT[k][0], style: 'display: inline-flex; align-items: center; height: 18px; padding: 0 7px; border-radius: 9px; font-size: 11px; color: ' + STAT[k][1] + '; background: ' + STAT[k][2] });
  const sprite = (url, i, size) => 'width: ' + size + 'px; height: ' + size + 'px; flex: none; border-radius: 8px; background-color: var(--bg-3); background-image: url(' + url + '); background-size: 800% 100%; background-position: ' + (i * 100 / 7).toFixed(3) + '% 0; image-rendering: pixelated';
  const LABELS = Object.keys(MAP.labels).filter((n) => n !== '' + ON + '');
  const nearest = (x, y) => { let b = 0, bd = 1e9; ST.forEach((s, i) => { const d = (s[1] - x) * (s[1] - x) + (s[2] - y) * (s[2] - y); if (d < bd) { bd = d; b = i; } }); return b; };
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const choOf = (str) => Array.from(str).map((c) => { const k = c.charCodeAt(0) - 0xAC00; return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : c; }).join('');
  const lerp = (a, b, f) => a + (b - a) * f;
  // 꺼지는 서울은 서울 한가운데(지도 중심, 종로·중구 부근)를 보여 주고, '어디까지 가세요?'를 누르면 낙성대로 날아간다
  const CTR = [438, 376];
  const CAM = [[0, { z: 1, cx: CTR[0], cy: CTR[1] }], [180, { z: 1.1, cx: CTR[0], cy: CTR[1] }], [NOW, { z: 1.25, cx: CTR[0], cy: CTR[1] }]];
  const camAt = (t) => { for (let i = 1; i < CAM.length; i++) { if (t <= CAM[i][0]) { const [t0, a] = CAM[i - 1], [t1, b] = CAM[i]; const f = (t - t0) / (t1 - t0); const e = f * f * (3 - 2 * f); return { z: lerp(a.z, b.z, e), cx: lerp(a.cx, b.cx, e), cy: lerp(a.cy, b.cy, e) }; } } return CAM[CAM.length - 1][1]; };
  const DEFZ = { z: 1, cx: CTR[0], cy: CTR[1] };   // 첫 화면 지도는 서울 한가운데
  const PICKZ = { z: 2.4, cx: HERE[0] + 105, cy: HERE[1] - 10 }; // 도착역을 고를 때는 지금 있는 곳(낙성대)으로: 가운데 창에 가리지 않게 낙성대를 화면 왼쪽에
  // 머리줄 아래 흐르는 띠: 1~8호선 평일 막차 (팀 자료)
  const TICK = (() => { const seen = {}; MAP.lines.filter((l) => l.real).forEach((l) => { const off = Math.max.apply(null, l.s.map((q) => q[4])); if (!seen[l.name] || seen[l.name].off < off) seen[l.name] = { c: l.c, off }; }); return Object.keys(seen).map((n) => '<span style="display: inline-flex; align-items: center; gap: 8px; margin-right: 40px"><i style="width: 8px; height: 8px; background: ' + seen[n].c + '"></i>' + n + ' 막차 <b class="lcd" style="font-size: 17px; letter-spacing: 1px; color: var(--y)">' + CLOCK(seen[n].off) + '</b></span>').join('') +
    // 출발역을 지나는 시내버스 막차(추정)도 같은 띠에
    MAP.buses.slice().sort((a, b) => a.off - b.off).map((b) => '<span style="display: inline-flex; align-items: center; gap: 8px; margin-right: 40px"><i style="width: 8px; height: 8px; border-radius: 50%; background: ' + b.c + '"></i>' + b.name + '번 버스 막차' + (b.est ? '(추정)' : '') + ' <b class="lcd" style="font-size: 17px; letter-spacing: 1px; color: var(--y)">' + CLOCK(b.off) + '</b></span>').join(''); })();
  const SCR = { home: ['01', '꺼지는 서울'], result: ['03', '내 막차'], detail: ['03-1', '지도 자세히'], why: ['03-2', '왜 이 시각인가'], gone: ['04', '막차가 떠난 뒤'], first: ['04-1', '첫차 기다리기'], room: ['05', '대합실'], flow: ['06', '화면 흐름도'] };
  let navN = 0;

  // ---------- 상태 ----------
  let S = { screen: 'home', phase: 'load', p: 0, t: 0, rs: 0, dest: NOWON, q: '', sel: 0, pickMap: false, nowM: NOW, zh: DEFZ, zr: null, zd: null, zm: null, menu: false, sound: false, alarmOn: false, toast: '', toastOn: false, art: '1', char2: 2, char1: 0, picker: false, pickTmp: -1, tab: 'st', draft: '', mine: [{ st: 'run', text: '지금 개찰구 뛰는 중', time: CLOCK(NOW - -1) }], myStatus: 'run', popup: -1, hover: -1, mx: -1, my: -1, whyStep: 1, bub: 0, loadT: 0, ht: null, hplay: false, paused: false, zhTouched: false, sec: 0, react: '', liked: {}, help: false, degraded: false, coach: 0 };
  const mountAt = Date.now();
  let t0 = Date.now();
  let drag = null, moved = false, coachSeen = false, holdAt = 0, reactAt = 0, myBubAt = 0, toastTimer = 0, ac = null, myBub = '';
  let queued = false;
  const root = document.getElementById('app');

  function setState(o) { if (o.screen && o.screen !== S.screen) navN++; Object.assign(S, o); if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } }

  function beep(f) {
    if (!S.sound) return;
    try { const C = ac || (ac = new (window.AudioContext || window.webkitAudioContext)()); const o = C.createOscillator(), g = C.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.value = 0.04; o.connect(g); g.connect(C.destination); o.start(); g.gain.exponentialRampToValueAtTime(0.0001, C.currentTime + 0.25); o.stop(C.currentTime + 0.26); } catch (e) { /* 소리 없음 */ }
  }
  function showToast(text) { clearTimeout(toastTimer); setState({ toast: text, toastOn: true }); toastTimer = setTimeout(() => setState({ toastOn: false }), 2800); }

  // 🚇 지금 모드: 발표용 고정 시각 대신 실제 시각 + 실시간 열차(js/live-trains.js). 다시 누르면 고정 시각으로.
  // 이 앱의 시간 축은 21:00~02:00 이라, 그 밖의 시각은 가까운 끝으로 맞추고 그렇다고 알려 준다.
  let nowOn = false, nowNote = '';
  function realNow() {
    const d = new Date(); const m = (d.getHours() * 60 + d.getMinutes() - 1260 + 1440) % 1440;   // 21:00 기준 분
    if (m >= 1 && m <= 299) return [m, ''];
    if (m > 299 && m < 510) return [299, '막차가 다 끝난 시간이라 01:59 기준으로 보여요'];   // 02:00~05:30
    return [1, '아직 막차 시간 전이라 21:01 기준으로 보여요'];                              // 05:30~21:00
  }
  function applyNow() {
    const [t, note] = nowOn ? realNow() : [DEMO_NOW, ''];
    NOW = t; nowNote = note;
    const o = { nowM: NOW, ht: null };
    if (S.phase === 'done' || S.phase === 'map' || S.phase === 'pick') o.t = NOW;
    setState(o);
  }
  function toggleNow() {
    nowOn = !nowOn;
    const T = window.MAKCHA_TRAINS; if (T) T.setOn(nowOn);
    applyNow();
    showToast(nowOn ? '지금 모드: 실제 시각' + (nowNote ? ' · ' + nowNote : '') + (T ? ' · 실시간 열차 켬' : '') : '발표용 시각(' + CLOCK(DEMO_NOW) + ')으로 돌아왔어요');
  }
  function nowLabel() {
    if (!nowOn) return '🚇 지금';
    const d = new Date(), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const T = window.MAKCHA_TRAINS;
    if (!T) return '🚇 ' + hm;
    if (T.failed && !T.updated) return '🚇 ' + hm + ' · 연결 안 됨';
    if (!T.updated) return '🚇 ' + hm + ' · …';
    const shown = shownTrains(), nl = shown.filter((t) => t.last).length;
    return '🚇 ' + hm + ' · ' + (shown.length - nl) + '대' + (nl ? ' · 막차 ' + nl : '');
  }
  setInterval(() => { if (nowOn) applyNow(); }, 30000);
  // 실시간 열차 점: 역 이름 → 지도 좌표 (처음 쓸 때 만든다. geo.js 가 넓힌 역까지 포함)
  let STXY = null;
  // 다 찍으면 300대가 넘어 지도가 어지럽다 → 내 경로 위(그 노선, 그 역들)에 있는 열차 + 어느 노선이든 막차만
  function shownTrains() {
    const LT = window.MAKCHA_TRAINS; if (!LT || !LT.on) return [];
    const on = new Set();
    (plan(S.dest).s || []).forEach((g) => { const l = String(g[0]).replace(/[ab]$/, ''); g[7].forEach((k) => on.add(l + ':' + ST[k][0])); });
    return LT.trains.filter((t) => t.last || on.has(t.line + ':' + t.st));
  }
  function liveTrainsSvg(vbW) {
    const list = shownTrains();
    if (!list.length) return '';
    if (!STXY) { STXY = {}; ST.forEach((q) => { STXY[q[0]] = [q[1], q[2]]; }); }
    const r = Math.max(1.6, vbW / 240);
    return '<g data-k="live" aria-hidden="true">' + list.map((t) => {
      const p = STXY[t.st]; if (!p) return '';
      const off = (t.dir === '0' ? -1 : 1) * r * 1.4, x = (p[0] + off).toFixed(1), y = (p[1] - off * 0.6).toFixed(1);
      return t.last
        ? '<circle class="pulse" cx="' + x + '" cy="' + y + '" r="' + (r * 1.6).toFixed(2) + '" fill="#F3F1E7" filter="url(#glowy)"></circle>'
        : '<circle cx="' + x + '" cy="' + y + '" r="' + r.toFixed(2) + '" fill="' + LC(t.line) + '" stroke="#F3F1E7" stroke-width="0.8" vector-effect="non-scaling-stroke"></circle>';
    }).join('') + '</g>';
  }
  // 승강장 접근 띠: 내가 탈 역 앞쪽 역들과, 그 사이를 내 쪽으로 오는 실시간 열차 (역 안 전광판처럼). 계산은 strip.js
  function approachHtml(g) {
    const id = String(g[0]).replace(/[ab]$/, ''), SP = window.MAKCHA_STRIP, LT = window.MAKCHA_TRAINS;
    if (!SP || !/^[1-8]$/.test(id) || !g[7] || g[7].length < 2) return '';   // 실시간 위치는 1~8호선만
    const sp = SP.strip(MAP, g, 4), n = sp.sts.length;
    const x = (p) => (6 + p * 88 / (n - 1)).toFixed(2) + '%';
    let note = '';
    if (!LT || !LT.on) note = '';
    else if (LT.failed && !LT.updated) note = '실시간 정보를 못 불러왔어요';
    else if (!LT.updated) note = '불러오는 중…';
    else note = String(LT.updated.getHours()).padStart(2, '0') + ':' + String(LT.updated.getMinutes()).padStart(2, '0') + ' 기준 · 1분마다';
    let o = '<div style="margin-top: 22px; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 13px; color: var(--fg-3)"><span>' + esc(ST[g[1]][0]) + ' 승강장 · ' + esc(g[3]) + '행 방향</span><span style="font-size: 11px">' + esc(note) + '</span></div>';
    o += '<div style="position: relative; height: 96px; margin-top: 10px; border-radius: 10px; background: var(--bg-1); border: 1px solid var(--line); overflow: hidden">';
    o += '<div style="position: absolute; left: ' + x(0) + '; right: ' + (100 - parseFloat(x(n - 1))).toFixed(2) + '%; top: 58px; height: 4px; background: ' + LC(id) + '"></div>';
    o += sp.sts.map((k, i) => {
      const me = i === sp.me;
      return '<span style="position: absolute; left: ' + x(i) + '; top: ' + (me ? 53 : 55) + 'px; width: ' + (me ? 14 : 10) + 'px; height: ' + (me ? 14 : 10) + 'px; transform: translateX(-50%); background: ' + (me ? 'var(--fg)' : 'var(--bg-1)') + '; box-shadow: inset 0 0 0 2px ' + (me ? 'var(--fg)' : LC(id)) + '"></span>' +
        '<span style="position: absolute; left: ' + x(i) + '; top: 72px; transform: translateX(-50%); white-space: nowrap; font-size: 11px; ' + (me ? 'font-weight: 700; color: var(--fg)' : 'color: var(--fg-3)') + '">' + esc(ST[k][0]) + '</span>';
    }).join('');
    if (!LT || !LT.on) {
      o += '<button type="button"' + ev({ click: toggleNow }) + ' style="position: absolute; left: 50%; top: 14px; transform: translateX(-50%); height: 30px; padding: 0 14px; border-radius: 15px; border: 1px solid var(--fg); background: var(--bg-1); color: var(--fg); font-size: 12px; font-weight: 700; white-space: nowrap; cursor: pointer">실시간 열차 보기</button>';
    } else {
      const idx = (nm) => IDX(nm);
      const list = LT.trains.filter((t) => t.line === id && SP.heading(MAP, sp, t, idx) === 1)
        .map((t) => ({ t, p: SP.pos(sp, t, idx) })).filter((q) => q.p != null && q.p >= -0.6 && q.p <= n - 1);
      o += list.map(({ t, p }) => '<span data-k="tr-' + esc(t.no || t.st) + '" style="position: absolute; left: ' + x(p) + '; top: 22px; transform: translateX(-50%); transition: left 1.6s cubic-bezier(.22,1,.36,1); display: flex; flex-direction: column; align-items: center">' +
        '<span style="height: 22px; padding: 0 6px; display: inline-flex; align-items: center; gap: 4px; border-radius: 4px; white-space: nowrap; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; ' + (t.last ? 'background: var(--fg); color: var(--ink)">막차 ' : 'background: ' + LC(id) + '; color: #fff">') + esc(t.no) + '</span>' +
        '<span aria-hidden="true" style="width: 0; height: 0; border-left: 4px solid transparent; border-right: 4px solid transparent; border-top: 5px solid ' + (t.last ? 'var(--fg)' : LC(id)) + '"></span></span>').join('');
      if (LT.updated && !list.length) o += '<div style="position: absolute; left: 0; right: 0; top: 20px; text-align: center; font-size: 12px; color: var(--fg-3)">지금 이 구간에 다가오는 열차가 없어요</div>';
    }
    return o + '</div>';
  }
  // 첫 화면(index.html)의 '내 막차 찾기'로 오면 인트로를 건너뛰고 바로 목적지 창을 연다
  if (location.hash === '#result') Object.assign(S, { screen: 'result', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 내 막차 (확인용)
  if (location.hash === '#first') Object.assign(S, { screen: 'first', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 첫차 기다리기 (확인용)
  if (location.hash === '#room') Object.assign(S, { screen: 'room', phase: 'done', p: 1, t: NOW, loadT: 1 });   // 바로 대합실 (확인용)
  if (location.hash === '#pick') Object.assign(S, { phase: 'pick', p: 1, t: NOW, loadT: 1, q: '', sel: 0, zh: PICKZ, zhTouched: true });
  // 도착역 고르기를 열면서, 지금 보던 자리에서 낙성대(현재 위치)까지 0.9초 동안 날아간다
  function goPick(extra) {
    const a = S.zh || DEFZ, t0p = performance.now();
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
  const plan = (D) => MAP.plans[String(D)] || { l: [], km: 0, tx: 0, tm: 0 };

  // ---------- 시간 흐름 ----------
  function tick() {
    const s = S;
    const now = Date.now();
    if (s.screen === 'home') {
      if (s.phase === 'load') { const lt = Math.min(1, (now - t0) / 1400); if (lt >= 1) setState({ phase: 'replay', loadT: 1 }); else setState({ loadT: lt }); return; }
      if (s.phase === 'replay') {
        if (s.paused) return;
        const p = Math.min(1, s.p + 50 / DUR);
        const t = p < 0.3 ? 180 * (1 - Math.pow(1 - p / 0.3, 1.6)) : 180 + (NOW - 180) * (1 - Math.pow(1 - (p - 0.3) / 0.7, 2)); // 21:00~24:00은 앞 30%에 빨리, 자정 넘어서는 천천히
        if (p >= 1) startReveal(); else setState({ p, t });
        return;
      }
      if (s.phase === 'reveal' && now - s.rs > 4800) { goPick(); return; }
      if (s.phase === 'reveal') setState({ rt: now });
      if (s.phase === 'map' && s.hplay) { const ht = Math.min(300, (s.ht == null ? NOW : s.ht) + 0.6); setState({ ht, hplay: ht < 300 }); }
    }
    const sec = Math.floor((now - mountAt) / 1000);
    if (sec !== s.sec && (s.screen === 'result' || s.screen === 'room' || s.screen === 'gone')) setState({ sec });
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
  function net(t, z, opt) {
    opt = opt || {};
    const k = Math.pow(z, 0.38);
    const lines = MAP.lines.map((l) => {
      const dark = [], lit = [];
      l.s.forEach((s) => { if (t >= s[4]) dark.push(SEG(s)); else lit.push(SEG(s)); });
      return { dark: dark.join(''), lit: opt.hideLit ? '' : lit.join(''), c: l.c, w: (1.9 / k).toFixed(2), dw: (1.6 / k).toFixed(2), op: opt.dimLines ? 0.45 : 1 };
    });
    const bus = MAP.buses.map((b) => { const on = t < b.off; return { d: PL(b.p), c: on && !opt.hideLit ? b.c : '#252C3C', w: (1.0 / k).toFixed(2), op: on ? (opt.dimLines ? 0.35 : 0.7) : 0.35 }; });
    const nb = MAP.nb.map((b) => { const on = t >= b.on; const hl = opt.hl && opt.hl.indexOf(b.no) >= 0; return { hl, d: PL(b.p), c: hl ? '#5AA0FF' : on && !opt.hideLit ? '#4B7FD6' : '#1E2638', w: ((hl ? 2.4 : 1.2) / k).toFixed(2), op: hl ? 1 : on ? (opt.dimLines ? 0.3 : 0.8) : 0.45, dash: (5 / k).toFixed(1) + ' ' + (4 / k).toFixed(1) }; });
    const sz = 3.0 / Math.pow(z, 0.25);
    const st = ST.map((s, i) => { const on = MAP.stOff[i] > t && !opt.hideLit; const big = MAP.stLines[i].length > 1; const r = big ? sz * 1.2 : sz; return { x: (s[1] - r / 2).toFixed(1), y: (s[2] - r / 2).toFixed(1), s: r.toFixed(2), c: on ? '#D9DCE3' : '#3C4354', bc: big ? (on ? '#F3F1E7' : '#59617A') : 'none', bw: (0.9 / k).toFixed(2) }; });
    const fs = (11 / Math.pow(z, 0.75)).toFixed(1);
    const labels = (z >= 2.2 ? ST.map((s) => s[0]).filter((n) => n !== '' + ON + '') : LABELS).map((n) => { const i = IDX(n); return { name: n, x: (ST[i][1] + 5 / Math.pow(z, 0.75)).toFixed(1), y: (ST[i][2] + 13 / Math.pow(z, 0.75)).toFixed(1), fs, sx: ST[i][1], sy: ST[i][2], sr: sz * 0.7 }; });
    return { lines, bus, nb, st, labels, hereR: (7 / k).toFixed(1), k };
  }
  const mk = (n) => ({ k: n.k, rw: (2.6 / n.k).toFixed(2), gw: (7 / n.k).toFixed(1), r0: (5 / n.k).toFixed(1), r1: (3.5 / n.k).toFixed(1), fs: (13 / Math.pow(n.k, 1.6)).toFixed(1), off: (12 / Math.pow(n.k, 1.6)) });

  function defZ(key) {
    // 화면마다 확대만 다르고, 가운데는 늘 출발역(낙성대)
    const Z = { zh: 1, zr: 1.35, zd: 2.2, zf: 4.2, zm: 2.1 };
    return { z: Z[key] || 1.35, cx: HERE[0], cy: HERE[1] };
  }

  function routeBox(P) {
    const pts = [HERE, [ST[S.dest][1], ST[S.dest][2]]];
    (P.s || []).forEach((g) => g[7].forEach((k) => pts.push([ST[k][1], ST[k][2]])));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    const z = Math.max(1, Math.min(4, Math.min(W / ((x1 - x0) * 1.5 + 60), H / ((y1 - y0) * 1.5 + 60))));
    return { z, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  }
  // 확대·드래그
  function mapHandlers(key, mode, zmin, zmax) {
    const get = () => S[key] || defZ(key);
    const set = (zs) => setState(key === 'zh' ? { zh: zs, zhTouched: true } : { [key]: zs });
    const clampZ = (zs) => ({ z: Math.max(zmin, Math.min(zmax, zs.z)), cx: Math.max(0, Math.min(W, zs.cx)), cy: Math.max(0, Math.min(H, zs.cy)) });
    const geo = (e, zs) => {
      const r = e.currentTarget.getBoundingClientRect();
      const v = view(zs);
      const sc = mode === 'slice' ? Math.max(r.width / v.w, r.height / v.h) : Math.min(r.width / v.w, r.height / v.h);
      const ox = (r.width - v.w * sc) / 2, oy = (r.height - v.h * sc) / 2;
      return { sc, ux: v.x + (e.clientX - r.left - ox) / sc, uy: v.y + (e.clientY - r.top - oy) / sc };
    };
    return {
      zin: () => { const z = get(); set(clampZ(Object.assign({}, z, { z: z.z * 1.5 }))); },
      zout: () => { const z = get(); set(clampZ(Object.assign({}, z, { z: z.z / 1.5 }))); },
      loc: () => set(clampZ({ z: Math.max(3, get().z), cx: HERE[0], cy: HERE[1] })),
      wheel: (e) => {
        e.preventDefault();
        const z = get(); const g = geo(e, z);
        const nz = Math.max(zmin, Math.min(zmax, z.z * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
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
      mouseleave: () => { drag = null; if (key === 'zh') setState({ mx: -1, hover: -1 }); },
    };
  }
  const zoomBtns = (h) => '<div style="display: flex; flex-direction: column; gap: 8px">' +
    '<button type="button" class="zb"' + ev({ click: h.zin }) + ' aria-label="지도 확대">+</button>' +
    '<button type="button" class="zb"' + ev({ click: h.zout }) + ' aria-label="지도 축소">−</button>' +
    '<button type="button" class="zb"' + ev({ click: h.loc }) + ' aria-label="내 위치로" style="margin-top: 8px">◎</button></div>';

  // 지도 한 장 (모든 화면이 같이 씀)

  // ── 지도 글자 자리 잡기: 노선·역 네모·다른 글자와 겹치지 않는 자리를 8곳 중에서 고른다 (지도 좌표 단위) ──
  function txtW(str, fs) { let w = 0; for (const ch of String(str)) w += /[가-힣ㄱ-ㅎ]/.test(ch) ? 1 : ch === ' ' ? 0.4 : ch === '·' ? 0.5 : 0.55; return w * fs; }
  function segHit(x1, y1, x2, y2, r) {   // 선분이 사각형 r=[x0,y0,x1,y1]과 만나는가 (Liang–Barsky)
    let t0 = 0, t1 = 1; const dx = x2 - x1, dy = y2 - y1;
    const pq = [[-dx, x1 - r[0]], [dx, r[2] - x1], [-dy, y1 - r[1]], [dy, r[3] - y1]];
    for (let i = 0; i < 4; i++) { const p = pq[i][0], q = pq[i][1]; if (p === 0) { if (q < 0) return false; continue; } const k = q / p; if (p < 0) { if (k > t1) return false; if (k > t0) t0 = k; } else { if (k < t0) return false; if (k < t1) t1 = k; } }
    return true;
  }
  // items: [{ text, x, y, fs, r, must }] 앞쪽이 우선. 반환: 같은 순서, 놓은 곳이 있으면 { x, y }(왼쪽 아래 기준), 못 놓으면 null.
  function placeText(items, segs, dots) {
    const placed = [], out = [], hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    for (const it of items) {
      const w = txtW(it.text, it.fs) + it.fs * 0.3, h = it.fs * 1.05, g = it.r + it.fs * 0.3, below = it.fs * 0.15;
      const cands = [[g, -g], [g, g + h * 0.7], [-g - w, -g], [-g - w, g + h * 0.7], [-w / 2, -g - below], [-w / 2, g + h], [g, h * 0.35], [-g - w, h * 0.35]];
      const reach = Math.max(w, h) + g * 2 + 4, near = [];
      for (const sg of segs) if (Math.min(sg[0], sg[2]) < it.x + reach && Math.max(sg[0], sg[2]) > it.x - reach && Math.min(sg[1], sg[3]) < it.y + reach && Math.max(sg[1], sg[3]) > it.y - reach) near.push(sg);
      const nd = dots.filter((d) => Math.abs(d[0] - it.x) < reach && Math.abs(d[1] - it.y) < reach);
      let best = null;
      cands.forEach((c, i) => {
        const bx = it.x + c[0], by = it.y + c[1], r = [bx, by - h * 0.85, bx + w, by + h * 0.2];
        const pad = it.fs * 0.12; let cost = i * 0.4;
        for (const sg of near) if (segHit(sg[0], sg[1], sg[2], sg[3], [r[0] - pad, r[1] - pad, r[2] + pad, r[3] + pad])) cost += 10;
        for (const d of nd) if (hit(r, [d[0] - d[2], d[1] - d[2], d[0] + d[2], d[1] + d[2]])) cost += 6;
        for (const q of placed) if (hit(r, q)) cost += 30;
        if (!best || cost < best.cost) best = { cost, r, x: bx, y: by };
      });
      if (!it.must && best.cost >= 30) { out.push(null); continue; }   // 다른 글자와 겹칠 수밖에 없으면 덜 중요한 글자는 뺀다
      placed.push(best.r); out.push({ x: best.x, y: best.y });
    }
    return out;
  }
  function mapSvg(o) {
    const n = o.n;
    {   // 글자 자리 잡기: 내 역·환승·도착 이름(꼭 보여 줌) → 나머지 역 이름 순서
      const segs = []; MAP.lines.forEach((l) => l.s.forEach((q) => segs.push([q[0], q[1], q[2], q[3]])));
      if (o.route) { const nums = String(o.route).match(/-?[\d.]+/g) || []; for (let i = 0; i + 3 < nums.length; i += 2) segs.push([+nums[i], +nums[i + 1], +nums[i + 2], +nums[i + 3]]); }
      const dots = ST.map((q) => [q[1], q[2], n.st.length ? 3 : 3]); dots.push([HERE[0], HERE[1], 5]);
      if (o.extra) { const re = /<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/g; let m; while ((m = re.exec(o.extra))) dots.push([+m[1] + m[3] / 2, +m[2] + m[4] / 2, +m[3] / 2 + 1]); }
      const marks = o.marks || [];
      const res = placeText(marks.map((m) => ({ text: m.label, x: m.x, y: m.y, fs: +m.fs, r: +m.r, must: true })).concat(n.labels.map((t) => ({ text: t.name, x: t.sx, y: t.sy, fs: +t.fs, r: t.sr, must: false }))), segs, dots);
      marks.forEach((m, i) => { const q = res[i]; if (q) { m.lx = q.x; m.ly = q.y; m.anchor = 'start'; } });
      n.labels = n.labels.map((t, i) => { const q = res[marks.length + i]; return q ? Object.assign({}, t, { x: q.x.toFixed(1), y: q.y.toFixed(1) }) : null; }).filter(Boolean);
    }
    let s = '<svg viewBox="' + o.vb + '" preserveAspectRatio="xMidYMid ' + (o.mode || 'slice') + '" style="position: absolute; inset: 0; width: 100%; height: 100%; display: block" role="img" aria-label="서울 지하철·버스 지도">';
    s += '<rect x="-3000" y="-3000" width="7000" height="7000" fill="#111214"></rect>';
    // 고해상도 도트 지도: 멀리서는 부드럽게 줄이고, 가까이 당기면 점 하나하나가 또렷하게
    const vbW = +String(o.vb).split(' ')[2] || 876;
    s += '<rect x="-700" y="-600" width="2300" height="2100" fill="url(#dotbg)"></rect>';
    s += '<image href="' + IMG.ext + '" x="-560" y="-440" width="1900" height="1780" preserveAspectRatio="none" style="image-rendering: ' + (vbW < 520 ? 'pixelated' : 'auto') + '"></image>';
    if (o.dim != null) s += '<rect x="-3000" y="-3000" width="7000" height="7000" fill="#03050B" opacity="' + o.dim + '"></rect>';
    if (o.warm != null) s += '<rect x="-3000" y="-600" width="7000" height="1800" fill="url(#warm)" opacity="' + o.warm + '"></rect>';
    s += '<g>' + n.bus.map((b) => '<path d="' + b.d + '" fill="none" stroke="' + b.c + '" stroke-width="' + b.w + '" stroke-linecap="round" stroke-linejoin="round" opacity="' + b.op + '"></path>').join('');
    // N버스는 타야 할 노선(hl)일 때만 실선으로
    s += n.nb.filter((b) => b.hl).map((b) => '<path d="' + b.d + '" fill="none" stroke="' + b.c + '" stroke-width="' + b.w + '" stroke-linecap="round" stroke-linejoin="round" opacity="' + b.op + '"></path>').join('') + '</g>';
    s += n.lines.map((l) => '<g opacity="' + l.op + '"><path d="' + l.dark + '" fill="none" stroke="' + l.c + '" stroke-width="' + l.dw + '" stroke-linecap="round" opacity=".45"></path><path d="' + l.lit + '" fill="none" stroke="' + l.c + '" stroke-width="' + l.w + '" stroke-linecap="square" stroke-linejoin="round" filter="url(#glow)"></path></g>').join('');
    if (o.rev) {
      s += '<g data-k="rev"><circle class="ring" cx="' + HERE[0] + '" cy="' + HERE[1] + '" r="20" fill="none" stroke="#F3F1E7" stroke-width="2" vector-effect="non-scaling-stroke"></circle><g filter="url(#glow)">';
      s += MAP.rev.map((r) => '<path class="spread" pathLength="1" d="' + r.d + '" fill="none" stroke="' + r.c + '" stroke-width="' + r.w + '" stroke-linecap="square" style="animation-delay: ' + r.del + 's; animation-duration: ' + r.dur + 's"></path>').join('') + '</g>';
      s += MAP.stPop.map((d, i) => (d >= 0 ? '<rect class="pop" x="' + (ST[i][1] - 2.6).toFixed(1) + '" y="' + (ST[i][2] - 2.6).toFixed(1) + '" width="5.2" height="5.2" fill="#E8EAF0" style="animation-delay: ' + d + 's"></rect>' : '')).join('') + '</g>';
    }
    if (o.route != null) {
      const k = o.k;
      s += '<path d="' + o.route + '" fill="none" stroke="#F3F1E7" stroke-width="' + k.gw + '" stroke-opacity="0.22" stroke-linecap="round" stroke-linejoin="round"></path>';
      s += '<path data-k="route-' + o.routeKey + '" class="draw" pathLength="1" d="' + o.route + '" fill="none" stroke="#F3F1E7" stroke-width="' + k.rw + '" stroke-linecap="round" stroke-linejoin="round" filter="url(#glowy)"></path>';
      s += '<circle data-k="train-' + o.routeKey + '" r="' + k.r1 + '" fill="#F3F1E7" filter="url(#glowy)"><animateMotion dur="6s" repeatCount="indefinite" path="' + o.route + '"></animateMotion></circle>';
      s += o.marks.map((m) => '<g><circle cx="' + m.x + '" cy="' + m.y + '" r="' + m.r + '" fill="' + m.c + '" stroke="#111214" stroke-width="0.15em"></circle><text x="' + m.lx.toFixed(1) + '" y="' + m.ly.toFixed(1) + '" font-size="' + m.fs + '" fill="' + m.tc + '" text-anchor="' + m.anchor + '" font-weight="700" stroke="#111214" stroke-width="0.3em" paint-order="stroke">' + esc(m.label) + '</text></g>').join('');
    }
    if (o.extra) s += o.extra;
    if (o.ring) s += '<circle class="pulse" cx="' + o.ring[0] + '" cy="' + o.ring[1] + '" r="6" fill="none" stroke="#FF7A6B" stroke-width="2"></circle>';
    s += '<circle class="pulse" cx="' + HERE[0] + '" cy="' + HERE[1] + '" r="' + n.hereR + '" fill="#F3F1E7" opacity="0.45"></circle>';
    s += '<rect x="' + (HERE[0] - 3.5) + '" y="' + (HERE[1] - 3.5) + '" width="7" height="7" fill="#F3F1E7" stroke="#F3F1E7" stroke-width="1.2"></rect>';
    s += n.st.map((p) => '<rect x="' + p.x + '" y="' + p.y + '" width="' + p.s + '" height="' + p.s + '" fill="' + p.c + '" stroke="' + p.bc + '" stroke-width="' + p.bw + '"></rect>').join('');
    if (!o.noLabels) s += n.labels.map((t) => '<text x="' + t.x + '" y="' + t.y + '" font-size="' + t.fs + '" fill="#C2C1BB" stroke="#111214" stroke-width="0.25em" paint-order="stroke" class="px">' + esc(t.name) + '</text>').join('');
    s += liveTrainsSvg(vbW);
    if (o.hHit) s += o.hHit.map((h) => '<path d="' + h.d + '" fill="none" stroke="transparent" stroke-width="' + h.w + '"' + ev({ mouseenter: h.enter, mouseleave: h.leave }) + ' style="cursor: pointer"></path>').join('');
    if (o.stHit) s += o.stHit.map((h) => '<circle cx="' + h.x + '" cy="' + h.y + '" r="' + h.r + '" fill="#F3F1E7" fill-opacity="0.001" class="sthit"' + ev({ click: h.pick }) + ' style="cursor: pointer"><title>' + esc(h.name) + '</title></circle>').join('');
    return s + '</svg>';
  }
  const mapWrap = (h, svg) => '<div style="position: absolute; inset: 0; overflow: hidden; cursor: grab"' + ev({ wheel: h.wheel, mousedown: h.mousedown, mousemove: h.mousemove, mouseup: h.mouseup, mouseleave: h.mouseleave }) + '>' + svg + '</div>';

  // ---------- 화면 그리기 ----------
  function build() {
    const s = S;
    const D = s.dest; const P = plan(D); const has = !!(P.s && P.s.length);
    const dName = ST[D][0];
    const lv = has ? P.lv : -1;
    const set = (o) => () => setState(o);
    const goHome = () => { t0 = Date.now(); setState({ screen: 'home', phase: 'load', p: 0, t: 0, zh: DEFZ, zhTouched: false, ht: null, hplay: false, menu: false, pickMap: false }); };
    const openPick = () => goPick({ screen: 'home', p: 1, t: NOW, menu: false, pickMap: false });
    const choose = (i) => { setState({ dest: i, screen: 'result', q: '', sel: 0, zr: null, zd: null, zm: null, nowM: NOW, alarmOn: false, pickMap: false, popup: -1, menu: false }); beep(880); };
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
      const nh = net(tH, zh.z, { hideLit: revealOn });
      const hH = mapHandlers('zh', 'slice', 1, 6);
      const hHit = s.phase === 'map' && !s.pickMap ? MAP.lines.map((l, i) => ({ d: l.s.map(SEG).join(''), w: (14 / nh.k).toFixed(1), enter: () => setState({ hover: i }), leave: () => setState({ hover: -1 }) })) : null;
      const stHit = s.pickMap ? ST.map((x, i) => ({ x: x[1], y: x[2], r: (9 / nh.k).toFixed(1), name: x[0], pick: () => { if (moved) return; if (i !== ORIG) choose(i); } })) : null;
      out += '<section data-k="home" style="position: absolute; inset: 0; overflow: hidden" aria-label="꺼지는 서울">';
      out += mapWrap(hH, mapSvg({ vb: vbStr(view(zh)), n: nh, noLabels: s.phase === 'pick', dim: Math.min(0.62, 0.02 + 0.4 * Math.pow(tH / NOW, 1.2)).toFixed(3), warm: Math.max(0, 1 - tH / 45).toFixed(3), rev: revealOn, hHit, stHit }));

      // 노선 위 말풍선
      if (s.phase === 'map' && s.hover >= 0 && s.mx >= 0) {
        const l = MAP.lines[s.hover]; const off = Math.max.apply(null, MAP.lines.filter((x) => x.name === l.name).map((x) => Math.max.apply(null, x.s.map((q) => q[4]))));
        const r = off - tH; const pct = Math.max(0, Math.min(100, (tH / Math.max(1, off)) * 100)).toFixed(1);
        out += '<div style="position: absolute; left: ' + (s.mx + 14) + 'px; top: ' + (s.my + 14) + 'px; z-index: 12; pointer-events: none; padding: 10px 12px; border-radius: 10px; background: rgba(16,16,18,.95); border: 1px solid var(--line-2); min-width: 170px">' +
          '<div style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700"><span style="width: 10px; height: 10px; background: ' + l.c + '"></span>' + esc(l.name) + '</div>' +
          '<div class="lcd" style="margin-top: 4px; font-size: 20px; color: var(--y)">마지막 열차 ' + CLOCK(off) + '</div>' +
          '<div style="margin-top: 6px; height: 4px; border-radius: 2px; background: var(--line); overflow: hidden"><div style="width: ' + pct + '%; height: 100%; background: ' + l.c + '"></div></div>' +
          '<div style="margin-top: 4px; font-size: 12px; color: var(--fg-soft)">' + (r > 0 ? CLOCK(tH) + ' 기준 ' + dur(r) + ' 더 다녀요' : CLOCK(tH) + ' 기준 운행이 끝났어요') + '</div>' +
          '<div style="margin-top: 2px; font-size: 11px; color: var(--fg-3)">' + (l.real ? (l.src === 'KRIC' ? 'KRIC 공개 파일 평일 막차 기준' : l.src === 'EST' ? '원본에 시각이 없어 막차 00:00 추정' : '팀 자료 평일 막차 기준') : '이 노선 시각은 ' + EX) + '</div></div>';
      }
      if (s.phase === 'load') {
        // 격자 칸마다 큰 글자 한 자씩
        out += '<div class="hero" style="position: absolute; inset: 0; z-index: 20; background: #05070D; display: flex; flex-direction: column; padding: 28px 32px">' +
          '<div style="display: flex; justify-content: space-between" class="kicker"><span>(00) 불러오는 중</span><span>서울 · 평일 · 지하철 ' + NLINE + '개 노선</span><span>2026.12.22</span></div>' +
          '<div class="grid5">' + ['막', '차', '대', '합', '실'].map((c, i) => '<div class="cell"><span class="px rise-up led" style="animation-delay: ' + (0.08 * i).toFixed(2) + 's">' + c + '</span><i>' + String(i + 1).padStart(2, '0') + '</i></div>').join('') + '</div>' +
          '<div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 24px"><div style="max-width: 420px; font-size: 15px; line-height: 1.6; color: var(--fg-2)">밤 9시부터 지금까지, 서울의 노선이 하나씩 꺼지는 것을 봅니다. 그리고 당신의 막차를 찾습니다.</div>' +
          '<div style="text-align: right"><div class="lcd led" style="font-size: clamp(52px, 7vw, 108px); line-height: .8; color: var(--y)">21:00</div><div style="margin-top: 14px; width: 260px; height: 2px; margin-left: auto; background: var(--bg-3)"><div style="width: ' + (s.loadT * 100).toFixed(0) + '%; height: 100%; background: var(--y)"></div></div></div></div></div>';
      }
      if (inIntro) {
        const stepIdx = s.phase === 'reveal' ? 3 : tH < 50 ? 0 : tH < 110 ? 1 : 2;
        const bars = [0, 1, 2, 3].map((i) => { let f = 0; if (i < 3) { const [a, b] = STEPS[i]; f = s.phase === 'reveal' ? 1 : Math.max(0, Math.min(1, (tH - a) / (b - a))); } else f = s.phase === 'reveal' ? Math.min(1, (Date.now() - s.rs) / 4800) : 0; return (f * 100).toFixed(1); });
        const held = () => { const h = holdAt && Date.now() - holdAt > 350; holdAt = 0; return h; };
        const jump = (i) => { if (i >= 3) { startReveal(); return; } const t = STEPS[i][0] + 0.01; const p = 1 - Math.pow(1 - t / NOW, 1 / 3); setState({ phase: 'replay', p, t }); };
        const holdOn = () => { holdAt = Date.now(); setState({ paused: true }); };
        const holdOff = () => { if (S.paused) setState({ paused: false }); };
        const skip = () => { if (S.phase === 'reveal') goPick(); else startReveal(); };
        out += '<div style="position: absolute; top: 14px; left: 20px; right: 20px; z-index: 15; display: flex; gap: 6px">' + bars.map((w) => '<div style="flex: 1; height: 3px; border-radius: 2px; background: rgba(255,255,255,.22); overflow: hidden"><div style="width: ' + w + '%; height: 100%; background: var(--fg)"></div></div>').join('') + '</div>';
        out += '<div style="position: absolute; top: 30px; left: 20px; right: 20px; z-index: 15; display: flex; align-items: center"><span class="px" style="font-size: 16px; color: var(--fg)">막차 대합실</span>' +
          '<button type="button"' + ev({ click: toggleSound }) + ' style="margin-left: auto; height: 32px; padding: 0 10px; border: 0; background: transparent; color: var(--fg-soft); font-size: 12px; cursor: pointer">' + (s.sound ? '♪ 소리 끄기' : '♪ 소리 켜기') + '</button>' +
          '<button type="button"' + ev({ click: skip }) + ' style="height: 32px; padding: 0 16px; border-radius: 16px; border: 0; background: rgba(22,22,25,.85); color: var(--fg); font-size: 12px; cursor: pointer">건너뛰기 ›</button></div>';
        out += '<button type="button" class="zone"' + ev({ click: () => { if (!held()) jump(Math.max(0, stepIdx - 1)); }, mousedown: holdOn, mouseup: holdOff, mouseleave: holdOff }) + ' style="left: 0; z-index: 14">이전 · 꾹 누르면 멈춤</button>';
        out += '<button type="button" class="zone r"' + ev({ click: () => { if (!held()) jump(stepIdx + 1); }, mousedown: holdOn, mouseup: holdOff, mouseleave: holdOff }) + ' style="right: 0; z-index: 14">다음 · 꾹 누르면 멈춤</button>';
        if (s.paused && s.phase === 'replay') out += '<div style="position: absolute; left: 50%; top: 64px; transform: translateX(-50%); z-index: 15; height: 30px; padding: 0 14px; display: flex; align-items: center; border-radius: 15px; background: rgba(22,22,25,.9); font-size: 12px; pointer-events: none">❚❚ 멈춤 · 손을 떼면 이어서 가요</div>';
        out += '<div style="position: absolute; left: 0; right: 0; bottom: 0; z-index: 13; padding: 0 40px 36px; background: linear-gradient(0deg, rgba(5,7,13,.6), transparent); display: flex; align-items: flex-end; gap: 24px; pointer-events: none">' +
          '<div style="flex: 1"></div>' + // 멘트 없이 지도와 시계만 (요청: 꺼지는 서울 멘트 없애기)
          '<div class="lcd led" style="font-size: clamp(80px, 10vw, 164px); line-height: .78; color: var(--y); text-shadow: 0 0 30px rgba(243,241,231,.35)">' + CLOCK(tH) + '</div></div>';
      }
      if (!inIntro) {
        // 확대 버튼과 위 안내
        const names = {}; MAP.lines.forEach((l) => { if (l.s.some((q) => q[4] > tH)) names[l.name] = 1; });
        const busOn = MAP.buses.filter((b) => tH < b.off).length, nbOn = MAP.nb.filter((b) => tH >= b.on).length;
        const mode = !tLive || Math.round(tH) === NOW ? '지금' : tH < NOW ? '지난 시각 다시 보기' : '앞으로 이렇게 꺼져요 (예상)';
        out += '<div style="position: absolute; right: 24px; top: 104px; z-index: 12">' + zoomBtns(hH) + '</div>';
        out += '<div style="position: absolute; left: 24px; top: 104px; z-index: 12; display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-radius: 10px; background: rgba(16,16,18,.88); border: 1px solid var(--line); font-size: 12px; color: var(--fg-2)"><span class="lcd" style="font-size: 20px; color: var(--y)">' + CLOCK(tH) + '</span>확대 ' + zh.z.toFixed(1) + '배</div>';
        if (s.phase === 'map') {
          if (s.pickMap) out += '<div class="rise" style="position: absolute; left: 50%; top: 104px; transform: translateX(-50%); z-index: 12; display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 18px; border-radius: 24px; background: var(--y); color: var(--on-y); font-size: 14px; font-weight: 700">지도에서 도착역을 눌러 주세요<button type="button"' + ev({ click: set({ pickMap: false }) }) + ' style="height: 30px; padding: 0 12px; border-radius: 15px; border: 0; background: var(--on-y); color: var(--fg); font-size: 12px; cursor: pointer">취소</button></div>';
          out += '<div class="hcta" style="position: absolute; left: 50%; bottom: 118px; transform: translateX(-50%); z-index: 12; display: flex; gap: 10px">' +
            '<button type="button"' + ev({ click: openPick }) + ' style="height: 52px; padding: 0 28px; border-radius: 26px; border: 2px solid var(--y); background: var(--bg-2); color: var(--fg); font-size: 16px; font-weight: 700; cursor: pointer; box-shadow: 0 10px 30px rgba(0,0,0,.5)">어디까지 가세요?</button>' +
            '<button type="button"' + ev({ click: () => choose(NOWON) }) + ' style="height: 52px; padding: 0 20px; border-radius: 26px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--fg); font-size: 15px; font-weight: 700; cursor: pointer; box-shadow: 0 10px 30px rgba(0,0,0,.5)">⌂ 집으로 · 노원</button></div>';
          if (s.coach > 0) out += coachHtml(s.coach);
          // 시간 막대
          const at = (m) => 'calc(9px + (100% - 18px) * ' + (m / 300).toFixed(4) + ')';   // 동그라미 지름 18px 만큼 양 끝을 비워야 선과 동그라미가 맞는다
          const ticks = [0, 60, 120, 180, 240, 300].map((m) => '<span style="position: absolute; left: ' + at(m) + '; transform: translateX(-50%)">' + CLOCK(m) + '</span>').join('');
          out += '<div class="hbar" style="position: absolute; left: 24px; right: 88px; bottom: 22px; z-index: 12; display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-radius: 14px; background: rgba(16,16,18,.92); border: 1px solid var(--line)">' +
            '<button type="button"' + ev({ click: () => setState({ hplay: !S.hplay, ht: S.ht == null || S.ht >= 300 ? NOW : S.ht }) }) + ' aria-label="' + (s.hplay ? '일시정지' : '재생') + '" style="width: 40px; height: 40px; flex: none; border-radius: 50%; border: 0; background: var(--y); color: var(--on-y); font-size: 14px; cursor: pointer">' + (s.hplay ? '❚❚' : '▶') + '</button>' +
            '<div class="hbar-track" style="flex: 1; min-width: 0"><div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--fg-2)"><span class="hbar-mode">' + mode + '</span><span class="hbar-cnt">' + Object.keys(names).length + '개 노선 · 버스 ' + busOn + '개 · 심야버스 ' + nbOn + '개 운행 중</span></div>' +
            '<div style="position: relative; height: 34px; margin-top: 2px"><div style="position: absolute; left: 0; right: 0; top: 13px; height: 6px; border-radius: 3px; background: var(--line)"></div>' +
            '<div style="position: absolute; left: 0; top: 13px; width: ' + at(tH) + '; height: 6px; border-radius: 3px; background: var(--fg)"></div>' +
            '<div style="position: absolute; left: ' + at(NOW) + '; top: 4px; width: 2px; height: 24px; margin-left: -1px; background: var(--fg-3); pointer-events: none"></div>' +
            '<input type="range" min="0" max="300" step="1" value="' + Math.round(tH) + '"' + ev({ input: (e) => setState({ ht: Number(e.target.value), hplay: false }) }) + ' aria-label="지도 시각 바꾸기, 밤 9시부터 새벽 2시까지" class="tr" style="position: absolute; left: 0; right: 0; top: 2px"></div>' +
            '<div style="position: relative; height: 14px; font-size: 10px; color: var(--fg-4)">' + ticks + '</div></div>' +
            '<div class="lcd hbar-clk" style="width: 92px; text-align: right; font-size: 34px; color: var(--y)">' + CLOCK(tH) + '</div>' +
            '<button type="button"' + ev({ click: set({ ht: null, hplay: false }) }) + ' style="height: 36px; padding: 0 14px; flex: none; border-radius: 18px; border: 1px solid var(--fg); background: transparent; color: var(--fg); font-size: 13px; font-weight: 700; cursor: pointer">지금으로</button></div>';
        }
        if (s.phase === 'pick') out += pickHtml(choose);
      }
      out += '</section>';
    }

    // ===== 3·4. 내 막차 / 막차가 떠난 뒤 =====
    const routePts = [], transfers = [];
    if (has) P.s.forEach((g, gi) => { g[7].forEach((k, j) => { if (gi > 0 && j === 0) return; routePts.push([ST[k][1], ST[k][2]]); }); if (gi > 0) transfers.push(g[1]); });
    const destPt = [ST[D][1], ST[D][2]];
    if (!has) { routePts.push(HERE); routePts.push(destPt); }
    const routeD = PL(routePts);
    const marks = (k) => [{ x: HERE[0], y: HERE[1], r: k.r0, c: '#F3F1E7', label: '' + ON + '', lx: HERE[0], ly: HERE[1] + 2.2 * k.off, anchor: 'middle', tc: '#F3F1E7', fs: k.fs }]
      .concat(transfers.map((i) => ({ x: ST[i][1], y: ST[i][2], r: k.r1, c: '#F3F1E7', label: '환승 · ' + ST[i][0], lx: ST[i][1] + 1.2 * k.off, ly: ST[i][2] + 0.4 * k.off, anchor: 'start', tc: '#E4E3DD', fs: k.fs })))
      .concat([{ x: destPt[0], y: destPt[1], r: k.r0, c: '#7EE8A0', label: dName, lx: destPt[0] + 1.3 * k.off, ly: destPt[1] + 0.4 * k.off, anchor: 'start', tc: '#7EE8A0', fs: k.fs }]);
    const isGone = s.screen === 'gone';
    const nowM = s.screen === 'gone' ? s.nowM : NOW;
    const left = has && nowM < lv;
    const destLast = MAP.stOff[D];
    const rem = has ? lv - NOW : 0;

    if (s.screen === 'result' || isGone) {
      const zr = s.zr || (has && !isGone ? (({ z, cx, cy }) => ({ z, cx, cy }))(routeBox(P)) : defZ('zr'));   // 내 막차: 출발~도착 경로가 다 보이게
      const nr = net(nowM, zr.z, { dimLines: true, hl: isGone && P.n ? P.n[0] : null });
      const rk = mk(nr);
      const hR = mapHandlers('zr', 'meet', 1, 6);
      out += '<section data-k="panel" class="rpanel" style="position: absolute; top: 84px; left: 0; right: 0; bottom: 0; display: flex" aria-label="' + (isGone ? '막차가 떠난 뒤' : '내 막차') + '">';
      out += '<aside class="scroll rside" style="width: 380px; flex: none; padding: 24px 24px 28px; overflow-y: auto; background: var(--bg-1); border-right: 1px solid var(--bg-2)">';
      if (!isGone) out += resultHtml({ P, has, dName, lv, rem, destLast, openPick, set });
      else out += goneHtml({ P, has, dName, lv, nowM, left, set });
      out += '</aside><div class="rmap" style="position: relative; flex: 1; min-width: 0; background: var(--ink)">';
      out += mapWrap(hR, mapSvg({ vb: vbStr(view(zr)), mode: 'meet', n: nr, route: routeD, routeKey: D, k: rk, marks: marks(rk) }));
      out += '<div style="position: absolute; top: 20px; right: 20px; z-index: 5; display: flex; flex-direction: column; align-items: flex-end; gap: 12px"><button type="button"' + ev({ click: set({ screen: 'detail', zd: null, popup: -1 }) }) + ' style="height: 40px; padding: 0 16px; border-radius: 20px; border: 1px solid var(--line-2); background: rgba(18,18,20,.92); color: var(--fg); font-size: 13px; font-weight: 700; cursor: pointer">⤢ 자세히 보기</button>' + zoomBtns(hR) + '</div>';
      if (isGone) out += '<div style="position: absolute; left: 20px; bottom: 20px; z-index: 5; display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-radius: 10px; background: rgba(16,16,18,.9); border: 1px solid var(--line); font-size: 12px; color: var(--fg-2)"><span style="width: 22px; height: 0; border-top: 3px dashed #5AA0FF"></span> 파란 점선이 타야 할 N버스 (노선은 팀 자료, 시각은 ' + EX + ')</div>';
      out += '</div></section>';
    }

    // ===== 첫차 기다리기 =====
    if (s.screen === 'first') out += firstHtml({ P, has, dName, set });

    // ===== 왜 이 시각인가 =====
    if (s.screen === 'why') out += whyHtml({ P, has, dName, lv, destLast, destPt, routeD, marks, set });

    // ===== 지도 자세히 =====
    if (s.screen === 'detail') {
      const zd = s.zd || defZ('zd');
      const vd = view(zd);
      const nd = net(NOW, zd.z, {});
      const dk = mk(nd);
      const hD = mapHandlers('zd', 'slice', 1, 8);
      const stHit = ST.map((x, i) => ({ x: x[1], y: x[2], r: (9 / nd.k).toFixed(1), name: x[0], pick: () => { if (!moved) setState({ popup: i }); } }));
      out += '<section data-k="detail" style="position: absolute; top: 84px; left: 0; right: 0; bottom: 0" aria-label="지도 자세히 보기">';
      out += mapWrap(hD, mapSvg({ vb: vbStr(vd), n: nd, route: routeD, routeKey: D, k: dk, marks: marks(dk), stHit }));
      out += '<button type="button"' + ev({ click: set({ screen: 'result' }) }) + ' style="position: absolute; top: 20px; left: 20px; z-index: 5; height: 40px; padding: 0 16px; border-radius: 20px; border: 1px solid var(--line-2); background: rgba(18,18,20,.92); color: var(--fg); font-size: 13px; cursor: pointer">↺ 되돌리기 <span style="color: var(--fg-3)">Esc</span></button>';
      out += '<div style="position: absolute; top: 20px; right: 20px; z-index: 5">' + zoomBtns(hD) + '</div>';
      if (s.popup >= 0) {
        const pi = s.popup;
        out += '<div class="rise" style="position: absolute; top: 90px; right: 80px; z-index: 6; width: 250px; padding: 12px; border-radius: 12px; background: var(--bg-2); border: 1.5px solid var(--y); box-shadow: 0 16px 40px rgba(0,0,0,.5)">' +
          '<div style="height: 96px; display: grid; place-items: center; border-radius: 8px; border: 1px dashed #4A5370; color: var(--fg-3); font-size: 12px; text-align: center; padding: 8px">동네 이미지 넣을 자리</div>' +
          '<div style="margin-top: 10px; display: flex; align-items: center; gap: 6px"><b style="font-size: 16px">' + esc(ST[pi][0]) + '</b>' + MAP.stLines[pi].map(chip).map(chipHtml).join('') + '</div>' +
          '<div style="margin-top: 4px; font-size: 13px; color: var(--fg-2)">이 역 마지막 열차 ' + CLOCK(MAP.stOff[pi]) + '</div>' +
          '<div style="margin-top: 10px; display: flex; gap: 8px"><button type="button"' + ev({ click: () => choose(pi) }) + ' style="flex: 1; height: 36px; border-radius: 18px; border: 0; background: var(--y); color: var(--on-y); font-size: 13px; font-weight: 700; cursor: pointer">여기로 목적지 정하기</button><button type="button"' + ev({ click: set({ popup: -1 }) }) + ' aria-label="닫기" style="width: 36px; height: 36px; border-radius: 18px; border: 1px solid var(--line-2); background: transparent; color: var(--fg); cursor: pointer">✕</button></div></div>';
      }
      out += '<div style="position: absolute; left: 20px; bottom: 20px; z-index: 5; width: 200px; height: 172px; border-radius: 10px; overflow: hidden; border: 1px solid var(--line-2); background: var(--ink)"><svg viewBox="0 0 876 753" style="width: 100%; height: 100%; display: block" aria-hidden="true"><image href="' + IMG.ext + '" x="-560" y="-440" width="1900" height="1780" preserveAspectRatio="none" style="image-rendering: pixelated"></image>' +
        nd.lines.map((l) => '<path d="' + l.lit + '" fill="none" stroke="' + l.c + '" stroke-width="4"></path>').join('') + '<path d="' + routeD + '" fill="none" stroke="#F3F1E7" stroke-width="8"></path>' +
        '<rect x="' + vd.x.toFixed(1) + '" y="' + vd.y.toFixed(1) + '" width="' + vd.w.toFixed(1) + '" height="' + vd.h.toFixed(1) + '" fill="rgba(243,241,231,.12)" stroke="#F3F1E7" stroke-width="5"></rect></svg></div>';
      out += '<div style="position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 5; height: 34px; padding: 0 16px; display: flex; align-items: center; border-radius: 17px; background: rgba(18,18,20,.92); border: 1px solid var(--line); font-size: 13px; color: var(--fg-soft)">확대 ' + Math.round(zd.z) + ' / 8 · ' + esc(ST[nearest(zd.cx, zd.cy)][0]) + '</div>';
      out += '<div style="position: absolute; right: 20px; bottom: 20px; z-index: 5; display: grid; grid-template-columns: auto auto; gap: 6px 14px; padding: 12px 14px; border-radius: 10px; background: rgba(18,18,20,.92); border: 1px solid var(--line); font-size: 12px; color: var(--fg-2)"><span><span style="display: inline-block; width: 16px; height: 3px; background: var(--y); vertical-align: middle"></span> 내 노선</span><span><span style="display: inline-block; width: 8px; height: 8px; background: var(--fg-soft)"></span> 켜진 역</span><span><span style="display: inline-block; width: 8px; height: 8px; background: var(--line-2)"></span> 꺼진 역</span><span><span style="display: inline-block; width: 8px; height: 8px; border: 1.5px solid var(--fg); background: var(--fg-soft)"></span> 환승역</span></div>';
      out += '<div style="position: absolute; left: 240px; bottom: 26px; z-index: 5; font-size: 11px; color: var(--fg-3)">역을 누르면 그 역 마지막 열차를 보여줘요 · 휠·드래그로 움직여요</div>';
      out += '</section>';
    }

    // ===== 5. 대합실 =====
    if (s.screen === 'room') out += roomHtml({ P, has, dName, rem, routeD, marks, set });

    // ===== 6. 화면 흐름도 =====
    if (s.screen === 'flow') out += flowHtml({ lv, openPick, goHome, set });

    // ===== 위 머리줄 =====
    if (!inIntro) {
      const navDefs = [['home', '꺼지는 서울', goHome], ['result', '내 막차', set({ screen: 'result', menu: false })], ['first', '첫차 기다리기', set({ screen: 'first', zf: null, menu: false })], ['room', '대합실', set({ screen: 'room', menu: false })]];
      const cur = s.screen === 'detail' ? 'result' : s.screen;
      out += '<header style="position: absolute; top: 0; left: 0; right: 0; z-index: 30; background: var(--ink)">' +
        '<div class="topbar" style="height: 56px; display: flex; align-items: center; gap: 16px; padding: 0 28px; border-bottom: 1px solid #1A2030">' +
        '<button type="button"' + ev({ click: goHome }) + ' style="display: flex; align-items: center; gap: 10px; background: transparent; border: 0; padding: 0; color: var(--fg); cursor: pointer"><span class="px" style="width: 26px; height: 26px; display: grid; place-items: center; background: var(--y); color: var(--ink); font-size: 15px">막</span><span class="px logo-t" style="font-size: 17px; white-space: nowrap">막차 대합실</span></button>' +
        '<nav class="topnav" style="position: absolute; left: 50%; transform: translateX(-50%); display: flex; gap: 4px" aria-label="주요 화면">' +
        navDefs.map(([k, label, fn]) => '<button type="button" class="navb' + (cur === k ? ' on' : '') + '"' + ev({ click: fn }) + (cur === k ? ' aria-current="page"' : '') + '><i>' + SCR[k][0] + '</i>' + label + '</button>').join('') + '</nav>' +
        '<div class="topr" style="margin-left: auto; min-width: 0; display: flex; align-items: center; gap: 10px">' +
        '<button type="button" class="pillb pill-route"' + ev({ click: openPick }) + '>' + ON + ' → ' + esc(dName) + ' <span aria-hidden="true">↗</span></button>' +
        '<button type="button" class="pillb"' + ev({ click: toggleNow }) + ' aria-pressed="' + nowOn + '" title="발표용 고정 시각 ↔ 실제 시각. 켜면 내 경로 위 실시간 열차와 막차가 지도에 보여요"' + (nowOn ? ' style="border-color: var(--y); color: var(--y)"' : '') + '>' + esc(nowLabel()) + '</button>' +
        '<button type="button" class="snd"' + ev({ click: toggleSound }) + ' aria-label="' + (s.sound ? '소리 끄기' : '소리 켜기') + '" style="width: 36px; height: 36px; border: 0; background: transparent; color: ' + (s.sound ? '#F3F1E7' : '#83827C') + '; font-size: 18px; cursor: pointer">♪</button>' +
        '<button type="button" class="menub ic"' + ev({ click: set({ menu: true }) }) + ' aria-label="메뉴 열기" aria-expanded="' + s.menu + '"><span aria-hidden="true" style="display: inline-flex; flex-direction: column; gap: 3px"><i></i><i></i><i></i></span></button></div></div>' +
        '<div class="ticker" aria-label="지하철 노선별 평일 막차와 ' + ON + ' 지나는 버스 막차(추정)"><div class="ticker-in">' + TICK + TICK + '</div></div></header>';
      if (s.menu) {
        const go = (fn) => () => { setState({ menu: false }); fn(); };
        const items = navDefs.map(([k, label, fn]) => [SCR[k][0], label, go(fn), cur === k]).concat([['06', '화면 흐름도', go(set({ screen: 'flow' })), cur === 'flow']]);
        const utils = [['첫 화면 (우주에서 내려오기)', () => { location.href = 'index.html'; }], ['지도만 둘러보기', go(() => enterMap({ screen: 'home', p: 1, t: NOW }))], ['단축키 (?)', set({ help: true, menu: false })], ['연결 끊김 화면', set({ degraded: true, menu: false })], ['처음부터 다시', go(goHome)]];
        out += '<div class="fsmenu" role="dialog" aria-label="메뉴"><div style="display: flex; align-items: center; justify-content: space-between; height: 56px; padding: 0 28px; border-bottom: 1.5px solid rgba(255,255,255,.55)"><span class="px" style="font-size: 17px">막차 대합실</span><button type="button" class="menub dark"' + ev({ click: set({ menu: false }) }) + ' aria-label="메뉴 닫기">닫기 ✕</button></div>' +
          '<div style="flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 0 28px">' + items.map(([n, l, fn, on], i) => '<button type="button" class="fsitem' + (on ? ' on' : '') + '"' + ev({ click: fn }) + ' style="animation-delay: ' + (0.04 * i + 0.1).toFixed(2) + 's"><i>(' + n + ')</i><span>' + l + '</span><b aria-hidden="true">→</b></button>').join('') + '</div>' +
          '<div style="display: flex; gap: 28px; flex-wrap: wrap; padding: 20px 28px 26px; border-top: 1.5px solid rgba(255,255,255,.55)">' + utils.map(([l, fn]) => '<button type="button" class="fsutil"' + ev({ click: fn }) + '>' + l + '</button>').join('') + '<span style="margin-left: auto; font-size: 12px">시각화 2조 · 발표 2026.12.22</span></div></div>';
      }
    }
    if (navN > 0) {
      const sc = SCR[s.screen] || ['', ''];
      out += '<div data-k="wipe' + navN + '" class="wipe" aria-hidden="true"><span class="kicker" style="color: var(--ink)">(' + sc[0] + ')</span><span class="wipe-t">' + sc[1] + '</span></div>';
    }
    if (s.degraded) out += '<div role="alert" style="position: absolute; top: 84px; left: 0; right: 0; z-index: 45; display: flex; align-items: center; gap: 12px; padding: 10px 24px; background: #3A2A10; border-bottom: 1px solid var(--y); font-size: 13px; color: #C9D1FF"><span style="font-size: 16px">⚠</span><span><b>실시간 정보를 못 받고 있어요.</b> 지금 화면은 23:41에 받아 둔 시간표 기준이에요. 막차 시각은 그대로 볼 수 있어요. ' + EX + '</span><button type="button"' + ev({ click: () => { setState({ degraded: false }); showToast('다시 연결했어요 (예시)'); } }) + ' style="margin-left: auto; height: 30px; padding: 0 14px; border-radius: 15px; border: 1px solid var(--y); background: transparent; color: var(--y); font-size: 12px; font-weight: 700; cursor: pointer">다시 연결</button></div>';
    if (s.help) {
      const keys = [['?', '이 단축키 창 열기·닫기'], ['Esc', '창 닫기, 자세히 보기에서 돌아가기'], ['← →', '지도 시간 5분씩 옮기기'], ['Space', '지도 시간 재생·멈춤'], ['↑ ↓ Enter', '역 검색 결과 고르기'], ['휠 · 드래그', '지도 확대·축소, 옮기기']];
      out += '<div' + ev({ click: set({ help: false }) }) + ' style="position: absolute; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(3,5,11,.6)"><div class="rise"' + ev({ click: (e) => e.stopPropagation() }) + ' role="dialog" aria-label="단축키" style="width: 440px; max-width: calc(100% - 32px); padding: 24px; border-radius: 16px; background: var(--bg-2); border: 1px solid var(--line)"><div style="display: flex; align-items: center"><h2 style="margin: 0; font-size: 20px; font-weight: 900">단축키</h2><button type="button"' + ev({ click: set({ help: false }) }) + ' aria-label="닫기" style="margin-left: auto; width: 32px; height: 32px; border: 0; border-radius: 16px; background: transparent; color: var(--fg); font-size: 16px; cursor: pointer">✕</button></div><div style="margin-top: 14px; display: grid; gap: 10px">' +
        keys.map(([k, d]) => '<div style="display: flex; align-items: center; gap: 14px; font-size: 14px; color: var(--fg-2)"><kbd style="min-width: 86px; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--line-2); border-bottom-width: 3px; background: var(--bg-1); color: var(--fg); font-family: inherit; font-size: 12px; text-align: center">' + k + '</kbd>' + d + '</div>').join('') + '</div></div></div>';
    }
    if (s.toastOn) out += '<div class="rise" role="status" style="position: absolute; left: 50%; bottom: 90px; transform: translateX(-50%); z-index: 50; padding: 12px 18px; border-radius: 10px; background: #F4F5F8; color: var(--on-y); font-size: 14px; font-weight: 500; box-shadow: 0 10px 30px rgba(0,0,0,.4)">' + esc(s.toast) + '</div>';
    return out;
  }

  function toggleSound() { const on = !S.sound; setState({ sound: on }); if (on) setTimeout(() => beep(520), 10); showToast(on ? '소리를 켰어요. 효과음은 예시예요' : '소리를 껐어요'); }

  function coachHtml(c) {
    const box = (pos, title, body, last) => '<div class="rise" role="dialog" aria-label="처음 쓰는 분 안내" style="position: absolute; ' + pos + '; z-index: 31; width: 340px; padding: 18px 20px; border-radius: 14px; background: var(--fg); color: var(--on-y)"><div style="font-size: 12px; color: #5D6580">' + c + ' / 3</div><div style="margin-top: 6px; font-size: 17px; font-weight: 900">' + title + '</div><div style="margin-top: 6px; font-size: 13px; line-height: 1.5; color: var(--line-2)">' + body + '</div><div style="margin-top: 14px; display: flex; gap: 8px; justify-content: flex-end">' +
      (last ? '' : '<button type="button"' + ev({ click: () => setState({ coach: 0 }) }) + ' style="height: 34px; padding: 0 12px; border: 0; background: transparent; color: var(--fg-4); font-size: 13px; cursor: pointer">건너뛰기</button>') +
      '<button type="button"' + ev({ click: () => setState({ coach: S.coach >= 3 ? 0 : S.coach + 1 }) }) + ' style="height: 34px; padding: 0 16px; border-radius: 17px; border: 0; background: var(--on-y); color: var(--fg); font-size: 13px; font-weight: 700; cursor: pointer">' + (last ? '다 봤어요' : '다음') + '</button></div></div>';
    let s = '<div style="position: absolute; inset: 84px 0 0 0; z-index: 30; background: rgba(3,5,11,.55)"></div>';
    if (c === 1) s += box('left: 50%; bottom: 182px; transform: translateX(-50%)', '도착역부터 골라요', '아래 ‘어디까지 가세요?’를 누르면 그 역까지 가는 내 막차를 바로 알려드려요.');
    if (c === 2) s += box('left: 50%; bottom: 112px; transform: translateX(-50%)', '시간을 앞뒤로 움직여 봐요', '아래 시간 막대를 끌면 노선이 언제 꺼지는지 미리 보여요. 키보드 ← → 도 돼요.');
    if (c === 3) s += box('right: 24px; top: 160px', '노선에 올려 보세요', '노선 위에 마우스를 올리면 막차 시각과 남은 시간이 떠요. 휠로 확대, ? 키로 단축키를 볼 수 있어요.', true);
    return s;
  }

  // ===== 2. 목적지 창 =====
  function pickHtml(choose) {
    const s = S;
    const q = (s.q || '').trim();
    const isCho = /^[ㄱ-ㅎ]+$/.test(q); // 초성만 입력하면 초성으로 찾는다
    const hitOf = (n) => (isCho ? choOf(n).indexOf(q) : n.indexOf(q));
    const split = (n) => { const at = hitOf(n); return at < 0 ? { pre: n, hit: '', post: '' } : { pre: n.slice(0, at), hit: n.slice(at, at + q.length), post: n.slice(at + q.length) }; };
    let results = [];
    if (q) {
      const m = ST.map((x, i) => [x[0], i]).filter(([n, i]) => i !== ORIG && hitOf(n) >= 0).sort((a, b) => (hitOf(a[0]) - hitOf(b[0])) || a[0].length - b[0].length).slice(0, 4);
      m.forEach(([n, i], k) => {
        results.push(Object.assign({ i, chips: MAP.stLines[i].map(chip) }, split(n)));
        const pp = plan(i);
        if (k === 0 && pp.n) results.push({ i, pre: n, hit: '', post: '역 근처 N버스 (' + pp.n[0].join(' → ') + ')', chips: [NCHIP] });
      });
      results = results.slice(0, 5);
    }
    const sel = Math.min(s.sel, Math.max(0, results.length - 1));
    const onKey = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setState({ sel: Math.min(results.length - 1, sel + 1) }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setState({ sel: Math.max(0, sel - 1) }); }
      else if (e.key === 'Enter' && results[sel]) choose(results[sel].i);
    };
    let o = '<div' + ev({ click: () => enterMap() }) + ' style="position: absolute; inset: 84px 0 0 0; z-index: 20; display: grid; place-items: center; background: rgba(5,7,13,.35)">';
    o += '<div class="rise"' + ev({ click: (e) => e.stopPropagation() }) + ' role="dialog" aria-label="도착역 고르기" style="position: relative; width: 420px; max-width: calc(100% - 32px); padding: 26px 24px 22px; border-radius: 16px; background: var(--bg-2); border: 1px solid var(--line); box-shadow: 0 24px 60px rgba(0,0,0,.55)">';
    o += '<button type="button"' + ev({ click: () => setState({ phase: 'map', pickMap: true }) }) + ' aria-label="창 닫고 지도에서 역 고르기" title="닫고 지도에서 고르기 (Esc)" style="position: absolute; top: 14px; right: 14px; width: 36px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 8px; background: transparent; color: var(--fg-3); font-size: 18px; cursor: pointer">✕</button>';
    o += '<h2 class="mega" style="margin: 0 0 18px; padding-right: 40px; font-size: 40px">어디까지 가세요?</h2>';
    o += '<input id="pickq" value="' + esc(s.q) + '"' + ev({ input: (e) => setState({ q: e.target.value, sel: 0 }), keydown: onKey }) + ' placeholder="역 이름이나 초성 입력 (예: 노원, ㄴㅇ)" aria-label="도착역 검색" autocomplete="off" style="width: 100%; height: 48px; padding: 0 16px; border-radius: 10px; border: 2px solid var(--y); background: var(--bg-1); color: var(--fg); font-size: 16px; font-weight: 700; font-family: inherit; outline: none">';
    o += '<div style="margin-top: 10px; min-height: 150px">';
    if (results.length) {
      o += results.map((r, k) => '<button type="button"' + ev({ click: () => choose(r.i) }) + ' style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 0 14px; border: 0; border-radius: 8px; text-align: left; font-family: inherit; font-size: 15px; cursor: pointer; color: var(--fg); ' + (k === sel ? 'background: var(--line); font-weight: 700' : 'background: transparent; font-weight: 400') + '"><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400">' + esc(r.pre) + '<b style="color: var(--y); font-weight: 900">' + esc(r.hit) + '</b>' + esc(r.post) + '</span><span style="display: flex; gap: 6px">' + r.chips.map(chipHtml).join('') + '</span></button>').join('');
      o += '<div style="margin-top: 6px; text-align: right; font-size: 11px; color: var(--fg-4)">↑↓ 고르고 엔터</div>';
    } else if (q) {
      const f = q[0];
      const c = ST.map((x, i) => [x[0], i]).filter(([n, i]) => i !== ORIG && (n[0] === f || choOf(n)[0] === choOf(f)[0])).sort((a, b) => (b[0][0] === f) - (a[0][0] === f)).slice(0, 3);
      const sug = (c.length ? c : RECENT.map((i) => [ST[i][0], i]));
      o += '<div style="padding: 16px 4px 8px; font-size: 13px; color: var(--fg-3)">수도권 지하철 ' + ST.length + '개 역 가운데 맞는 역이 없어요. 혹시 이 역인가요?</div><div style="display: flex; gap: 8px; flex-wrap: wrap; padding: 0 4px">' + sug.map(([n, i]) => '<button type="button" class="chip-btn"' + ev({ click: () => choose(i) }) + '>' + esc(n) + '</button>').join('') + '</div>';
    } else o += '<div style="padding: 16px 4px; font-size: 13px; color: var(--fg-3)">역 이름을 입력해 보세요. 지도에서 골라도 돼요.</div>';
    o += '</div><div style="height: 1px; margin: 10px 0 14px; background: var(--line)"></div>';
    o += '<div style="font-size: 11px; color: var(--fg-3)">출발</div><div style="margin-top: 3px; display: flex; align-items: center"><div style="font-size: 15px; font-weight: 700">' + ON + ' · 현재 위치</div><button type="button"' + ev({ click: () => showToast('지금은 출발역이 ' + ON + '(현재 위치)로 정해져 있어요') }) + ' style="margin-left: auto; padding: 0; border: 0; background: transparent; color: var(--info); font-size: 13px; line-height: inherit; cursor: pointer">바꾸기</button></div>';
    o += '<div style="margin-top: 14px; font-size: 11px; color: var(--fg-3)">최근</div><div style="margin-top: 8px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap">' +
      [['⌂ 노원', NOWON]].concat(RECENT.map((i) => [ST[i][0], i])).map(([l, i]) => '<button type="button" class="chip-btn"' + ev({ click: () => choose(i) }) + '>' + esc(l) + '</button>').join('') + '</div>';
    return o + '</div></div>';
  }

  // ===== 3. 내 막차 =====
  function resultHtml({ P, has, dName, lv, rem, destLast, openPick, set }) {
    const s = S;
    const gap = has ? Math.round(destLast - lv) : 0;
    const remS = Math.max(0, rem * 60 - s.sec);
    const mmss = Math.floor(remS / 60) + '분 ' + String(remS % 60).padStart(2, '0') + '초';
    let o = '<div style="display: flex; align-items: center; height: 40px; padding: 0 8px 0 16px; border-radius: 20px; background: var(--bg-1); border: 1px solid var(--line)"><span style="font-size: 14px; font-weight: 700">' + ON + ' → ' + esc(dName) + '</span><button type="button"' + ev({ click: openPick }) + ' style="margin-left: auto; height: 30px; padding: 0 10px; border: 0; background: transparent; color: var(--info); font-size: 12px; cursor: pointer">바꾸기</button></div>';
    o += '<video data-k="ltvid" src="' + IMG.lt + '" poster="' + IMG.ltp + '" autoplay muted loop playsinline aria-label="낙성대 승강장에서 2호선 막차가 떠나는 도트 그림" style="display: block; width: 100%; aspect-ratio: 166 / 60; margin-top: 16px; border-radius: 8px; border: 1px solid var(--line); image-rendering: pixelated; background: var(--ink)"></video>';
    o += '<div class="kicker" style="margin-top: 18px">(03) 오늘 내 막차 ' + (has && P.src === 'KRIC' ? '(KRIC 공개 시간표 평일 기준)' : has && P.s.every((g) => /^[1-8][ab]?$/.test(g[0])) ? '(팀 자료 1~8호선 막차 기준)' : has ? EX : '') + '</div>';
    o += '<div class="lcd led" style="margin-top: 4px; font-size: 72px; line-height: 1; color: var(--y); text-shadow: 0 0 18px rgba(243,241,231,.35)">' + (has ? P.ls : '--:--') + '</div>';
    o += '<p style="margin: 10px 0 14px; font-size: 16px; font-weight: 700; line-height: 1.45">' + esc(has ? '' + ON + '에서 ' + P.ls + '에 타야 ' + dName + '까지 갈 수 있어요.' : dName + '까지 바로 가는 지하철 경로를 아직 못 만들었어요. N버스와 택시를 확인해 보세요.') + '</p>';
    if (has) o += rem > 0 ? '<span style="display: inline-flex; align-items: center; height: 36px; padding: 0 16px; border-radius: 18px; font-size: 14px; font-weight: 700; color: var(--ok); background: rgba(59,224,122,.14)">탑승까지 ' + mmss + ' 남음</span>' : '<span style="display: inline-flex; align-items: center; height: 36px; padding: 0 16px; border-radius: 18px; font-size: 14px; font-weight: 700; color: var(--bad); background: rgba(255,90,95,.14)">지금 ' + CLOCK(NOW) + ' · 이미 떠났어요</span>';
    if (has) {
      // 노선도처럼: 점 사이 선을 그 구간 노선 색으로, 점은 네모 픽셀(환승역은 흰 테두리)
      const steps = P.s.map((g, i) => ({ time: g[4], seg: LC(g[0]), kind: i === 0 ? 'start' : 'xfer', text: (i === 0 ? '' + ON + ' 탑승' : ST[g[1]][0] + '에서 갈아타기') + ' · ' + g[3] + '행 · ' + g[6] + '정거장', chip: chipHtml(chip(g[0])) }));
      steps.push({ time: P.as, seg: '', kind: 'end', text: dName + ' 도착', chip: '' });
      const dot = (st) => st.kind === 'xfer' ? 'background: var(--bg-1); box-shadow: inset 0 0 0 3px var(--fg)' : st.kind === 'end' ? 'background: var(--ok); box-shadow: 0 0 10px rgba(126,232,160,.5)' : 'background: ' + st.seg + '; box-shadow: 0 0 10px ' + st.seg;
      o += '<div style="margin-top: 22px; font-size: 13px; color: var(--fg-3)">가는 길 · 열차와 환승역</div><div style="position: relative; margin-top: 10px; padding-left: 4px">' +
        steps.map((st) => '<div style="position: relative; display: flex; align-items: center; gap: 12px; min-height: 44px">' + (st.seg ? '<span aria-hidden="true" style="position: absolute; left: 4px; top: 50%; height: 100%; width: 6px; background: ' + st.seg + '"></span>' : '') + '<span aria-hidden="true" style="position: relative; width: 14px; height: 14px; flex: none; ' + dot(st) + '"></span><span class="lcd" style="font-size: 20px; width: 72px; flex: none' + (st.kind === 'start' ? '; color: var(--y)' : '') + '">' + st.time + '</span><span style="flex: 1; min-width: 0; font-size: 13px; line-height: 1.4; color: var(--fg-soft)">' + esc(st.text) + '</span><span style="flex: none">' + st.chip + '</span></div>').join('') + '</div>';
    }
    if (has) o += approachHtml(P.s[0]);
    if (has && gap > 0) o += '<div style="margin-top: 18px; font-size: 13px; color: var(--fg-2)">' + esc(dName) + '역 막차 ' + CLOCK(destLast) + '보다 <b style="color: #FF6B6B">' + gap + '분 먼저 끊겨요</b></div><div style="margin-top: 8px; height: 6px; border-radius: 3px; background: var(--line)"><div style="width: ' + Math.max(10, Math.min(95, (1 - gap / 90) * 100)).toFixed(0) + '%; height: 100%; border-radius: 3px; background: #FF7A6B"></div></div>';
    // 막차 끊기면? 갈 수 있는 방법을 바로 아래에
    o += '<div style="margin-top: 24px; display: flex; align-items: baseline; justify-content: space-between"><span style="font-size: 16px; font-weight: 900">막차 끊기면?</span><span style="font-size: 12px; color: var(--fg-3)">' + (has ? P.ls + ' 이후' : '지금') + ' 갈 수 있는 방법</span></div>';
    o += optsHtml(optsOf(P, has, has ? Math.max(NOW, lv + 1) : NOW));
    o += '<button type="button"' + ev({ click: set({ screen: 'room' }) }) + ' style="margin-top: 14px; width: 100%; height: 46px; border-radius: 23px; border: 0; background: var(--fg); color: var(--on-y); font-size: 15px; font-weight: 700; cursor: pointer">대합실 가기</button>';
    o += '<div style="height: 1px; margin: 18px 0 10px; background: var(--bg-3)"></div>';
    const alarm = () => { const on = !S.alarmOn; setState({ alarmOn: on }); showToast(on ? (lv - ALARM > NOW ? CLOCK(lv - ALARM) + '에 알려 드릴게요 (발표용이라 실제 알림은 안 가요)' : '막차까지 ' + ALARM + '분도 안 남았어요. 지금 출발하세요') : '막차 알림을 껐어요'); };
    const share = () => { const txt = '오늘 내 막차: ' + ON + ' ' + (has ? P.ls : '--:--') + ' → ' + dName + (has ? ' ' + P.as + ' 도착' : '') + ' (막차 대합실)'; const done = () => showToast('내 막차를 복사했어요. 친구에게 붙여 넣어 보내세요'); try { navigator.clipboard.writeText(txt).then(done, () => showToast(txt)); } catch (e) { showToast(txt); } };
    o += '<div style="display: flex; justify-content: space-between; gap: 8px"><button type="button"' + ev({ click: alarm }) + ' aria-pressed="' + s.alarmOn + '" style="border: 0; background: transparent; padding: 4px 0; color: ' + (s.alarmOn ? '#F3F1E7' : '#83827C') + '; font-size: 13px; cursor: pointer; text-align: left">' + (s.alarmOn ? '🔔 ' + CLOCK(lv - ALARM) + '에 알려 드릴게요 · 끄기' : '🔔 막차 ' + ALARM + '분 전에 알려주기') + '</button><button type="button"' + ev({ click: share }) + ' style="border: 0; background: transparent; padding: 4px 0; color: var(--info); font-size: 13px; cursor: pointer; white-space: nowrap">친구에게 보내기</button></div>';
    return o;
  }

  // 막차가 끊긴 뒤 갈 수 있는 방법: N버스 · 택시 · 첫차 기다리기
  function optsOf(P, has, nowM) {
    const nRoutes = P.n ? P.n[0] : [];
    const opts = [];
    if (P.n) {
      // 실제: 노선별 운행시간·배차간격 (공개 시간표). 추정: 출발역 정류소에 오는 시각, 도착 시각
      const r0 = NB[nRoutes[0]];
      const nx = nbNext(nRoutes[0], nowM + 5);
      const info = nRoutes.map((no) => { const r = NB[no]; return r ? no + ' ' + (r.air ? '공항버스' : r.f + '~' + r.l + ' · ' + r.hw + ' 간격') : no; }).join(' / ');
      opts.push({ icon: 'N', name: 'N버스 ' + nRoutes.join(' → '), real: !!r0, sub: info, sub2: (P.n[1] >= 0 ? ST[P.n[1]][0] + '에서 갈아타요 · ' : '') + (nx ? '다음 차 약 ' + CLOCK(nx.t) + ' · 도착 약 ' + CLOCK(nx.t + Math.round(P.tm * 1.9)) : '오늘 운행이 끝났어요'), cost: '2,500원' });
    }
    opts.push({ icon: 'T', name: '택시', sub: P.km + 'km · 약 ' + P.tm + '분 · 도착 약 ' + CLOCK(nowM + 6 + P.tm) + ' · 심야 할증 포함', cost: WON(P.tx) });
    const F = (MAP.first || [])[0];
    const ride = has ? TOM(P.as) - P.lv : Math.round(P.tm * 1.4);
    opts.push({ icon: '첫', name: '첫차 기다리기', sub: F ? ON + ' 첫차 ' + CLOCK(F.t) + ' (' + LN(F.l) + ' ' + F.to + '행) · 도착 약 ' + CLOCK(F.t + ride) : ON + ' 첫차 05:30 무렵', sub2: '근처 찜질방·PC방·24시 카페 보기 ›', cost: '1,550원', go: () => setState({ screen: 'first', zf: null }) });
    return opts;
  }
  const optsHtml = (opts) => '<div style="margin-top: 8px; display: flex; flex-direction: column; gap: 8px">' +
    opts.map((x) => '<' + (x.go ? 'button type="button"' + ev({ click: x.go }) : 'div') + ' style="display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border-radius: 12px; background: var(--bg-2); border: 1px solid ' + (x.go ? '#F3F1E7' : '#2E2E33') + '; color: var(--fg); font-family: inherit; text-align: left; cursor: ' + (x.go ? 'pointer' : 'default') + '"><span class="px" style="width: 36px; height: 36px; flex: none; display: grid; place-items: center; border-radius: 8px; background: #22293D; color: var(--y); font-size: 14px">' + x.icon + '</span><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700">' + esc(x.name) + '</span><span style="display: block; margin-top: 2px; font-size: 12px; color: var(--fg-3)">' + esc(x.sub) + (x.real ? ' ' + REAL : '') + '</span>' + (x.sub2 ? '<span style="display: block; margin-top: 2px; font-size: 12px; color: ' + (x.go ? '#F3F1E7' : '#9A9993') + '">' + esc(x.sub2) + '</span>' : '') + '</span><span style="text-align: right; font-size: 15px; font-weight: 700; white-space: nowrap">' + x.cost + '</span></' + (x.go ? 'button' : 'div') + '>').join('') + '</div>';

  // ===== 4. 막차가 떠난 뒤 =====
  function goneHtml({ P, has, dName, lv, nowM, left, set }) {
    const opts = optsOf(P, has, nowM);
    const scrub = Math.max(NOW, Math.min(300, nowM));
    let o = '<div class="kicker">(04) 1분 늦으면 · 막차가 떠난 뒤</div>';
    o += '<h2 style="margin: 8px 0 6px; font-size: 26px; font-weight: 900; color: ' + (left ? '#7EE8A0' : '#FF8A7A') + '; letter-spacing: -0.5px">' + esc(left ? '아직 ' + dName + '까지 갈 수 있어요' : dName + '까지 지하철로는 못 가요') + '</h2>';
    o += '<p style="margin: 0; font-size: 14px; color: var(--fg-2); line-height: 1.5">' + esc(left ? '내 막차 ' + P.ls + '까지 ' + dur(lv - nowM) + ' 남았어요.' : (has ? '내 막차 ' + P.ls + '이 떠난 뒤예요. 지금 갈 수 있는 방법이에요.' : '지금 갈 수 있는 방법이에요.')) + '</p>';
    o += '<div style="margin-top: 22px; padding: 14px; border-radius: 12px; background: var(--bg-1); border: 1px solid var(--line)"><div style="display: flex; align-items: baseline; justify-content: space-between"><span style="font-size: 12px; color: var(--fg-3)">시간 바꿔 보기</span><span class="lcd" style="font-size: 28px; color: var(--y)">' + CLOCK(scrub) + '</span></div>' +
      '<div style="position: relative; margin-top: 6px"><input type="range" min="' + NOW + '" max="300" step="1" value="' + scrub + '"' + ev({ input: (e) => setState({ nowM: Number(e.target.value) }) }) + ' aria-label="시각 바꿔 보기, ' + CLOCK(NOW) + '부터 새벽 2시까지">' +
      '<div style="position: absolute; left: ' + (has ? (((lv - NOW) / (300 - NOW)) * 100).toFixed(1) : 0) + '%; top: -2px; width: 2px; height: 32px; background: #FF7A6B; pointer-events: none"></div></div>' +
      '<div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--fg-4)"><span>' + CLOCK(NOW) + '</span><span style="color: var(--bad)">' + (has ? '내 막차 ' + P.ls : '') + '</span><span>02:00</span></div></div>';
    o += '<div style="margin-top: 18px; font-size: 13px; color: var(--fg-3)">지금 갈 수 있는 방법 · 시간과 비용</div>' + optsHtml(opts);
    o += '<p style="margin: 10px 0 0; font-size: 11px; line-height: 1.5; color: var(--fg-4)">N버스 노선 모양은 팀 자료, 노선별 운행시간·배차간격은 서울시 공개 시간표예요. 정류소별 시각은 공개되지 않아 ' + ON + '에 오는 시각과 도착 시각은 어림이에요. 요금·택시·첫차는 예시예요.</p>';
    o += '<div style="margin-top: 16px; display: flex; gap: 10px"><button type="button"' + ev({ click: set({ screen: 'result' }) }) + ' style="flex: 1; height: 44px; border-radius: 22px; border: 1px solid var(--line-2); background: var(--bg-1); color: var(--fg); font-size: 14px; font-weight: 700; cursor: pointer">내 막차 보기</button><button type="button"' + ev({ click: set({ screen: 'room' }) }) + ' style="flex: 1; height: 44px; border-radius: 22px; border: 0; background: var(--y); color: var(--on-y); font-size: 14px; font-weight: 700; cursor: pointer">대합실에서 기다리기</button></div>';
    return o;
  }

  // ===== 4-1. 첫차 기다리기: 출발역 근처 밤새 있을 곳 =====
  function firstHtml({ P, has, dName, set }) {
    const s = S;
    const F = (MAP.first || [])[0];
    const ride = has ? TOM(P.as) - P.lv : Math.round(P.tm * 1.4);
    const waitM = F ? F.t + 1440 - NOW : 0;
    const KC = { '사우나·찜질방': '#FF8F7A', 'PC방': '#6FA8FF', '24시 카페': '#7EE8A0' };
    const KINDS = ['사우나·찜질방', 'PC방', '24시 카페'];
    const ALL = MAP.places || [];
    const pk = s.pk || 'all';
    const PL_ = ALL.filter((p) => pk === 'all' || p.kind === pk);
    const zf = s.zf || defZ('zf');
    const n = net(NOW, zf.z, { dimLines: true });
    const k = mk(n);
    const hF = mapHandlers('zf', 'slice', 1, 8);
    const fs = (11 / Math.pow(zf.z, 0.75)).toFixed(1);
    // 지도 표시: 네모 픽셀 + 번호. 이름은 목록에서 고른 곳만 (전엔 이름이 다 겹쳐 읽기 어려웠다)
    const sel = s.pf == null ? -1 : s.pf;
    const sq = 5 / k.k, nfs = (5.5 / k.k).toFixed(2);
    const extra = PL_.map((p, i) => '<g><rect x="' + (p.x - sq).toFixed(2) + '" y="' + (p.y - sq).toFixed(2) + '" width="' + (2 * sq).toFixed(2) + '" height="' + (2 * sq).toFixed(2) + '" fill="' + KC[p.kind] + '" stroke="' + (i === sel ? '#F3F1E7' : '#111214') + '" stroke-width="' + ((i === sel ? 2.4 : 1.2) / k.k).toFixed(2) + '"></rect><text x="' + p.x.toFixed(1) + '" y="' + (p.y + 2 / k.k).toFixed(2) + '" text-anchor="middle" font-size="' + nfs + '" fill="#111214" font-weight="900">' + (i + 1) + '</text>' + (i === sel ? '<text x="' + (p.x + 10 / k.k).toFixed(1) + '" y="' + (p.y + 3 / k.k).toFixed(1) + '" font-size="' + fs + '" fill="#F3F1E7" font-weight="700" stroke="#111214" stroke-width="0.3em" paint-order="stroke">' + esc(p.name) + '</text>' : '') + '</g>').join('');
    let o = '<section data-k="first" style="position: absolute; top: 84px; left: 0; right: 0; bottom: 0; display: flex" aria-label="첫차 기다리기">';
    o += '<aside class="scroll" style="width: 380px; flex: none; padding: 24px; overflow-y: auto; background: var(--bg-1); border-right: 1px solid var(--bg-2)">';
    o += '<video data-k="dwvid" src="' + IMG.dw + '" poster="' + IMG.dwp + '" autoplay muted loop playsinline aria-label="눈 오는 새벽, 셔터를 내린 역 출구와 불 켜진 24시 가게 (도트 그림)" style="display: block; width: 100%; aspect-ratio: 166 / 60; margin-bottom: 18px; border-radius: 8px; border: 1px solid var(--line); image-rendering: pixelated; background: var(--ink)"></video>';
    o += '<div class="kicker">(04-1) 첫차 기다리기</div>';
    o += '<div class="lcd led" style="margin-top: 6px; font-size: 64px; line-height: 1; color: var(--y)">' + (F ? CLOCK(F.t) : '05:30') + '</div>';
    o += '<p style="margin: 8px 0 0; font-size: 16px; font-weight: 700; line-height: 1.45">' + esc(ON + ' 첫차' + (F ? ' · ' + LN(F.l) + ' ' + F.to + '행' : '')) + '</p>';
    o += '<p style="margin: 4px 0 0; font-size: 13px; color: var(--fg-3)">' + esc((F ? '지금부터 ' + dur(waitM) + ' 기다려요 · ' : '') + dName + ' 도착 약 ' + CLOCK((F ? F.t : 510) + ride)) + ' · KRIC 평일 시간표</p>';
    // 기다리는 시간: 10분에 한 칸. 지금 칸은 노랑, 정시마다 조금 밝게
    if (F) {
      const nB = Math.ceil(waitM / 10);
      o += '<div style="margin-top: 16px" role="img" aria-label="' + esc('지금 ' + CLOCK(NOW) + '부터 첫차 ' + CLOCK(F.t) + '까지 ' + dur(waitM) + ', 10분에 한 칸') + '"><div style="display: grid; grid-template-columns: repeat(18, 1fr); gap: 3px">' +
        Array.from({ length: nB }, (_, i) => { const m = (NOW + i * 10) % 1440; return '<span style="aspect-ratio: 1; background: ' + (i === 0 ? '#F3F1E7' : m % 60 < 10 ? '#4A5678' : '#2E2E33') + '"></span>'; }).join('') +
        '</div><div style="margin-top: 6px; display: flex; justify-content: space-between; font-size: 11px; color: var(--fg-3)"><span><b style="color: var(--y)">■</b> 지금 ' + CLOCK(NOW) + '</span><span>한 칸 = 10분 · 밝은 칸 = 정시</span><span>첫차 ' + CLOCK(F.t) + '</span></div></div>';
    }
    o += '<div style="margin-top: 22px; font-size: 16px; font-weight: 900">근처에서 기다릴 곳</div><div style="margin-top: 4px; font-size: 12px; color: var(--fg-3)">' + esc(ON) + '역에서 가까운 순 · 걸어서 분당 70m로 계산</div>';
    o += '<div style="margin-top: 12px; display: flex; gap: 6px; flex-wrap: wrap">' + [['all', '전체']].concat(KINDS.map((k) => [k, k])).map(([k, l]) => { const c = k === 'all' ? ALL.length : ALL.filter((p) => p.kind === k).length; return '<button type="button"' + ev({ click: set({ pk: k, pf: null }) }) + ' aria-pressed="' + (pk === k) + '" style="height: 30px; padding: 0 12px; border-radius: 15px; font-size: 12px; font-family: inherit; white-space: nowrap; cursor: pointer; ' + (pk === k ? 'background: var(--y); color: var(--on-y); border: 1px solid var(--y); font-weight: 700' : 'background: transparent; color: var(--fg-2); border: 1px solid var(--line-2)') + '">' + (k !== 'all' ? '<span style="display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: ' + KC[k] + '"></span>' : '') + l + ' ' + c + '</button>'; }).join('') + '</div>';
    o += '<div style="margin-top: 10px; display: flex; flex-direction: column; gap: 8px">' + PL_.map((p, i) => '<button type="button"' + ev({ click: set({ zf: { z: 6, cx: p.x, cy: p.y }, pf: i }) }) + ' aria-pressed="' + (i === sel) + '" style="display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border-radius: 12px; background: var(--bg-2); border: 1px solid ' + (i === sel ? '#F3F1E7' : '#2E2E33') + '; color: var(--fg); font-family: inherit; text-align: left; cursor: pointer"><span class="px" style="width: 30px; height: 30px; flex: none; display: grid; place-items: center; border-radius: 4px; background: ' + KC[p.kind] + '; color: var(--ink); font-size: 13px">' + (i + 1) + '</span><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 14px; font-weight: 700">' + esc(p.name) + '</span><span style="display: block; margin-top: 2px; font-size: 12px; color: var(--fg-3)">' + esc(p.kind + (p.h ? ' · ' + p.h : ' · 영업시간 정보 없음')) + '</span></span><span style="text-align: right; font-size: 13px; white-space: nowrap"><b>' + (p.m >= 1000 ? (p.m / 1000).toFixed(1) + 'km' : p.m + 'm') + '</b><span style="display: block; font-size: 11px; color: var(--fg-3)">걸어서 ' + Math.max(1, Math.round(p.m * 1.25 / 70)) + '분</span></span></button>').join('') + '</div>';
    const empty = KINDS.filter((k) => !ALL.some((p) => p.kind === k));
    if (!PL_.length) o += '<div style="padding: 18px 14px; border-radius: 12px; border: 1px dashed var(--line-2); font-size: 13px; line-height: 1.5; color: var(--fg-3)">' + esc(pk) + ' 가운데 밤새 연다고 확인된 곳이 1.5km 안에 없어요.</div>';
    else if (empty.length) o += '<p style="margin: 10px 0 0; font-size: 12px; line-height: 1.5; color: var(--fg-3)">' + esc(empty.join('·')) + ' 가운데 밤새 연다고 확인된 곳이 1.5km 안에 없어요.</p>';
    o += '<p style="margin: 10px 0 0; font-size: 11px; line-height: 1.5; color: var(--fg-4)">장소: OpenStreetMap 기여자 (ODbL)' + (ALL.some((p) => p.src === 'team') ? ' · 기획팀 조사 (서울시 인허가·카카오맵, 24시간 영업 확인된 곳만, 12/14)' : '') + ' · 거리는 역에서 직선거리, 걷는 시간은 1.25배로 어림. 밤새 문을 여는지는 가기 전에 확인하세요.</p>';
    o += '<div style="margin-top: 16px; display: flex; gap: 10px"><button type="button"' + ev({ click: set({ screen: 'result' }) }) + ' style="flex: 1; height: 44px; border-radius: 22px; border: 1px solid var(--line-2); background: var(--bg-1); color: var(--fg); font-size: 14px; font-weight: 700; cursor: pointer">내 막차 보기</button><button type="button"' + ev({ click: set({ screen: 'room' }) }) + ' style="flex: 1; height: 44px; border-radius: 22px; border: 0; background: var(--y); color: var(--on-y); font-size: 14px; font-weight: 700; cursor: pointer">대합실에서 기다리기</button></div></aside>';
    o += '<div style="position: relative; flex: 1; min-width: 0; background: var(--ink)">' + mapWrap(hF, mapSvg({ vb: vbStr(view(zf)), n, extra })) + '<div style="position: absolute; top: 20px; right: 20px; z-index: 5">' + zoomBtns(hF) + '</div>' +
      '<div style="position: absolute; left: 20px; bottom: 20px; z-index: 5; display: flex; gap: 14px; padding: 8px 14px; border-radius: 10px; background: rgba(16,16,18,.9); border: 1px solid var(--line); font-size: 12px; color: var(--fg-2)"><span><span style="display: inline-block; width: 9px; height: 9px; background: #FF8F7A"></span> 사우나·찜질방</span><span><span style="display: inline-block; width: 9px; height: 9px; background: var(--info)"></span> PC방</span><span><span style="display: inline-block; width: 9px; height: 9px; background: var(--ok)"></span> 24시 카페</span><span><span style="display: inline-block; width: 9px; height: 9px; background: var(--y)"></span> ' + esc(ON) + '</span></div></div>';
    return o + '</section>';
  }

  // ===== 왜 이 시각인가 =====
  function whyHtml({ P, has, dName, lv, destLast, destPt, routeD, marks, set }) {
    const s = S;
    const gap = has ? Math.round(destLast - lv) : 0;
    const steps = [];
    if (has) {
      steps.push({ k: '출발역', title: '' + ON + '에는 ' + CLOCK(MAP.stOff[ORIG]) + '까지 열차가 다녀요', body: '그래도 ' + dName + '까지 가려면 더 일찍 타야 해요. 그 이유는 다음 단계에 있어요.' });
      if (P.s.length > 1) { const g = P.s[P.s.length - 1]; steps.push({ k: '환승역', title: '환승역에서 먼저 끊겨요', body: ST[g[1]][0] + '에서 ' + LN(g[0]) + ' ' + g[3] + '행 막차가 ' + g[4] + '에 떠나요. 거기 제때 닿으려면 ' + ON + '에서 ' + P.ls + '에는 타야 해요.' }); }
      steps.push({ k: '도착역', title: dName + '에 ' + P.as + ' 도착', body: gap > 0 ? dName + '역 자체 막차는 ' + CLOCK(destLast) + '까지 있지만, ' + ON + '에서 오는 길은 ' + gap + '분 먼저 끊겨요.' : dName + '까지 가는 마지막 길이에요.' });
    }
    const ws = Math.min(s.whyStep, steps.length || 1);
    const W0 = 120, W1 = 250;
    const bar = (label, t, c) => ({ label, time: CLOCK(t), c, w: Math.max(3, Math.min(100, ((t - W0) / (W1 - W0)) * 100)).toFixed(1) });
    const bars = has ? [bar('' + ON + ' 마지막 열차', MAP.stOff[ORIG], '#5A6378')].concat(P.s.length > 1 ? [bar(LN(P.s[P.s.length - 1][0]) + ' 환승 막차', TOM(P.s[P.s.length - 1][4]), '#FF8A7A')] : []).concat([bar('내 막차 (' + ON + ' 출발)', lv, '#F3F1E7')]) : [];
    const cur = steps[ws - 1] || { k: '', title: '', body: '' };
    const focus = !has || ws === 1 ? HERE : ws === steps.length ? destPt : [ST[P.s[P.s.length - 1][1]][1], ST[P.s[P.s.length - 1][1]][2]];
    const n = net(NOW, 3, { dimLines: true });
    const k = mk(n);
    let o = '<section data-k="why" style="position: absolute; top: 84px; left: 0; right: 0; bottom: 0; display: flex" aria-label="왜 이 시각인가">';
    o += '<aside class="scroll" style="width: 420px; flex: none; padding: 28px; overflow-y: auto; background: var(--bg-1); border-right: 1px solid var(--bg-2)">';
    o += '<div class="kicker">(03) 왜 이 시각인가 · ' + ws + ' / ' + steps.length + '</div><h2 class="mega" style="margin: 10px 0 0; font-size: 44px">' + (has ? '왜 ' + P.ls + '인가요?' : '바로 가는 경로가 없어요') + '</h2>';
    o += '<div style="margin-top: 16px; display: flex; gap: 8px; flex-wrap: wrap">' + steps.map((w, i) => '<button type="button"' + ev({ click: set({ whyStep: i + 1 }) }) + ' style="height: 32px; padding: 0 12px; border-radius: 16px; font-size: 13px; font-family: inherit; cursor: pointer; ' + (i + 1 === ws ? 'background: var(--y); color: var(--on-y); border: 1px solid var(--y); font-weight: 700' : 'background: transparent; color: var(--fg-2); border: 1px solid var(--line-2)') + '">' + (i + 1) + ' ' + w.k + '</button>').join('') + '</div>';
    o += '<div data-k="ws' + ws + '" class="fade" style="margin-top: 22px; padding: 18px; border-radius: 14px; background: var(--bg-2); border: 1px solid var(--line)"><div style="font-size: 12px; color: var(--y)">' + cur.k + '</div><div style="margin-top: 6px; font-size: 20px; font-weight: 900">' + esc(cur.title) + '</div><p style="margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--fg-2)">' + esc(cur.body) + '</p></div>';
    o += '<div style="margin-top: 22px; display: flex; flex-direction: column; gap: 12px">' + bars.map((b) => '<div><div style="display: flex; justify-content: space-between; font-size: 12px; color: var(--fg-2)"><span>' + esc(b.label) + '</span><span class="lcd" style="font-size: 18px; color: var(--fg)">' + b.time + '</span></div><div style="margin-top: 4px; height: 10px; border-radius: 2px; background: var(--bg-3)"><div style="width: ' + b.w + '%; height: 100%; border-radius: 2px; background: ' + b.c + '"></div></div></div>').join('') + '<div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--fg-4)"><span>23:00</span><span>00:00</span><span>01:10</span></div></div>';
    o += '<div style="margin-top: 24px; display: flex; gap: 10px"><button type="button"' + ev({ click: set({ whyStep: Math.max(1, ws - 1) }) }) + ' style="flex: 1; height: 44px; border-radius: 22px; border: 1px solid var(--line-2); background: var(--bg-1); color: var(--fg); font-size: 14px; cursor: pointer">이전</button><button type="button"' + ev({ click: ws < steps.length ? set({ whyStep: ws + 1 }) : set({ screen: 'result' }) }) + ' style="flex: 2; height: 44px; border-radius: 22px; border: 0; background: var(--fg); color: var(--on-y); font-size: 14px; font-weight: 700; cursor: pointer">' + (ws < steps.length ? '다음 단계' : '내 막차로 돌아가기') + '</button></div></aside>';
    o += '<div style="position: relative; flex: 1; min-width: 0">' + mapSvg({ vb: vbStr(view({ z: 3, cx: focus[0], cy: focus[1] })), n, route: routeD, routeKey: S.dest, k, marks: marks(k), ring: focus }) + '</div></section>';
    return o;
  }

  // ===== 대합실에서 '나' 걷기: 방향키(WASD)·클릭·터치 =====
  // 바닥 모양(그림 대비 %): 승강장은 벽 아래~노란 선 안쪽, 룸은 마름모 바닥
  const FLOOR = { '1': [[30, 51], [38.5, 51], [83, 98], [1, 98], [1, 93]], '2': [[28, 58], [72, 58], [99, 73], [99, 98], [1, 98], [1, 73]] };
  const ME0 = { '1': [52, 80], '2': [50, 82] };
  // 승강장·룸(Pixelcore 그림, 448×250)은 한 점 투시: 바닥 줄(y)이 앞으로 올수록 사람이 커진다.
  // 승강장: 눈높이 y=108px, 뒷벽 바닥 y=124px · 룸: 눈높이 y=104px, 뒷벽 바닥 y=140px
  const swAt = (art, y) => { const [ey, fy] = art === '2' ? [104, 140] : [108, 124]; return Math.max(3.2, Math.min(21, (15 * Math.max(1, (y * 2.5 - ey) / (fy - ey))) / 448 * 100)); };
  const inFloor = (art, x, y) => { const P = FLOOR[art]; let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  let walkT = 0;
  function walkTo(x, y, dur) {
    const art = S.art; const cur = (S.me && S.me[art]) || ME0[art];
    if (!inFloor(art, x, y)) { if (inFloor(art, x, cur[1])) y = cur[1]; else if (inFloor(art, cur[0], y)) x = cur[0]; else return; }
    const face = x < cur[0] - 0.01 ? -1 : x > cur[0] + 0.01 ? 1 : (S.face || 1);
    clearTimeout(walkT); walkT = setTimeout(() => setState({ walking: false }), dur * 1000 + 30);
    setState({ me: Object.assign({}, S.me, { [art]: [+x.toFixed(2), +y.toFixed(2)] }), face, meDur: dur, walking: true });
  }
  function walkStep(dx, dy) { const cur = (S.me && S.me[S.art]) || ME0[S.art]; walkTo(cur[0] + dx * 2.2, cur[1] + dy * 3.4, 0.14); }

  // ===== 5. 대합실 (위: 빛나는 노선 지도 / 아래: 룸 + 채팅) =====
  function roomHtml({ P, has, dName, rem, routeD, marks, set }) {
    const s = S;
    const art = s.art; const myIdx = art === '2' ? s.char2 : s.char1;
    const NAMES = art === '2' ? N2 : N1, COLS = art === '2' ? C2 : C1, HEAD = art === '2' ? IMG.h2 : IMG.h1, SPR = art === '2' ? IMG.s2 : IMG.s1;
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
    const myLine = live ? LV.lineOf(ON) : null;
    const recent = live ? LV.msgs.filter((m) => Date.now() - m.at < 30 * 60 * 1000) : [];
    const cnt = (k) => live ? recent.filter((m) => m.kind === 'preset' && m.text === STAT[k][0]).length : base[k] + (s.myStatus === k ? 1 : 0);
    const liveSend = (t, kind) => { if (!canSend) { showToast('입장 코드와 이름을 먼저 넣어 주세요'); return; } myBubAt = Date.now(); myBub = t; const keep = S.draft; setState({ draft: '' }); beep(980); LV.send(t, ON, kind).then((r) => { if (!r.ok && kind === 'text' && !S.draft) setState({ draft: keep }); if (r.note) showToast(r.note); }); };
    const post = (t) => { if (live) return liveSend(t, 'text'); myBubAt = Date.now(); myBub = t; setState({ draft: '', mine: S.mine.concat([{ st: S.myStatus, text: t, time: CLOCK(NOW + 1) }]) }); beep(980); };
    const send = () => { const v = (S.draft || '').trim(); if (v) post(v); };
    const T2 = [[1, 31, 67], [5, 62, 70], [0, 46, 61], [4, 80, 86]];   // 룸: 발 위치
    const T1 = [[0, 38, 64], [1, 50, 71], [2, 34, 56], [3, 64, 86]];   // 승강장: 발 위치 (머리 위치는 아래에서 키로 계산)
    const TS = art === '2' ? { 1: 'ride', 5: 'wait', 0: 'run', 4: 'run' } : { 0: 'run', 1: 'ride', 2: 'wait', 3: 'miss' };
    const feet = (s.me && s.me[art]) || ME0[art];
    const SW = swAt(art, feet[1]);                    // 내 캐릭터 너비(그림 너비 대비 %): 승강장은 앞일수록 크게
    const meXY = [feet[0], feet[1] - SW * (1024 / 572) * 0.9]; // 이름표·말풍선은 머리 위
    const bm = all[s.bub % all.length].slice();
    if (live) { const o2 = LV.msgs.filter((m) => m.uid !== LV.uid && m.kind === 'text').slice(-1)[0]; bm[3] = o2 ? o2.text : '아직 조용해요'; }
    const headOf = (t) => [t[0], t[1], t[2] - swAt(art, t[2]) * (1024 / 572) * 0.9];
    const bxy = headOf((art === '2' ? T2 : T1).find((x) => x[0] === bm[0]) || [0, art === '2' ? 40 : 50, art === '2' ? 52 : 60]);

    // 위: 지도
    const zm = s.zm || defZ('zm');
    const n = net(NOW, zm.z, {});
    const k = mk(n);
    const hM = mapHandlers('zm', 'slice', 1, 6);
    let o = '<section data-k="room" style="position: absolute; top: 84px; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column" aria-label="대합실">';
    o += '<div style="position: relative; flex: 0 0 42%; min-height: 220px; background: var(--ink); border-bottom: 1px solid var(--bg-2)">' + mapWrap(hM, mapSvg({ vb: vbStr(view(zm)), mode: 'slice', n, route: routeD, routeKey: 'room' + S.dest, k, marks: marks(k) }));
    o += '<div style="position: absolute; left: 20px; top: 16px; z-index: 5; padding: 12px 16px; border-radius: 12px; background: rgba(16,16,18,.9); border: 1px solid var(--line)"><div style="display: flex; align-items: center; gap: 12px"><h2 class="px" style="margin: 0; font-size: 22px">' + ON + ' 대합실</h2><span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 12px; border-radius: 13px; background: rgba(59,224,122,.14); color: var(--ok); font-size: 12px"><span style="width: 8px; height: 8px; border-radius: 50%; background: #3BE07A"></span>지금 ' + (live ? Math.max(1, LV.people) : 23 + (s.mine.length > 1 ? 1 : 0)) + '명' + (live ? '' : ' ' + EX) + '</span></div><div style="margin-top: 6px; font-size: 12px; color: var(--fg-3)">빛나는 노선이 지금(' + CLOCK(NOW) + ') 아직 다니는 길이에요. 노란 길이 내 막차.</div></div>';
    o += '<div style="position: absolute; right: 20px; top: 16px; z-index: 5; padding: 10px 16px; border-radius: 8px; background: rgba(14,14,16,.92); border: 1.5px solid var(--y); min-width: 260px"><div style="display: flex; align-items: baseline; gap: 10px"><span class="lcd" style="font-size: 30px; color: var(--y)">' + (has ? P.ls : '--:--') + '</span><span class="px" style="font-size: 18px; color: var(--y)">' + esc(dName) + ' 방면 막차</span></div><div style="margin-top: 2px; font-size: 12px; color: var(--fg-2)">' + (has ? (rem > 0 ? dur(rem) + ' 남음' : '이미 떠났어요') + ' · 환승 ' + (P.s.length - 1) + '번' : '경로 준비 중') + '</div></div>';
    o += '</div>';

    // 아래: 룸 + 채팅
    o += '<div style="flex: 1; min-height: 0; display: flex">';
    o += '<div style="position: relative; flex: 1; min-width: 0; background: #12152A; overflow: hidden"><div class="artbox" style="position: absolute; inset: 0; display: grid; place-items: center"><div class="art"' + ev({ click: (e) => { const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * 100, y = ((e.clientY - r.top) / r.height) * 100; const cur = (S.me && S.me[S.art]) || ME0[S.art]; walkTo(x, y, Math.max(0.25, Math.min(2.5, Math.hypot(x - cur[0], (y - cur[1]) * 0.56) / 22))); } }) + ' style="cursor: pointer">';
    if (art === '2') o += '<video data-k="lgvid" src="' + IMG.lg + '" poster="' + IMG.lgp + '" autoplay muted loop playsinline aria-label="자정 넘은 낙성대역 지하 대기실 (도트 그림)" style="width: 100%; height: 100%; display: block; image-rendering: pixelated"></video>';
    else o += '<video data-k="pfvid" src="' + IMG.pf + '" poster="' + IMG.pfp + '" autoplay muted loop playsinline aria-label="자정 넘은 낙성대역 2호선 승강장 (도트 그림)" style="width: 100%; height: 100%; display: block; image-rendering: pixelated"></video>';
    o += (art === '2' ? T2 : T1).filter((x) => x[0] !== myIdx).map(([i, x, y]) => '<div data-k="oth' + art + i + '" class="me-spr" aria-hidden="true" style="left: ' + x + '%; top: ' + y + '%; width: ' + swAt(art, y).toFixed(2) + '%; transform: translate(-50%, -96%)' + (i % 2 ? ' scaleX(-1)' : '') + '; background-image: url(' + (art === '2' ? IMG.t2 : IMG.t1) + '); background-position: ' + (i * 100 / 7).toFixed(3) + '% 0"></div>').join('');
    if (art === '1') o += '<div class="board" aria-label="전광판 ' + (has ? P.ls : '--:--') + ' ' + esc(dName) + '행"><span class="lcd">' + (has ? P.ls : '--:--') + '</span><span class="px">' + esc(dName) + '</span></div>';
    o += (art === '2' ? T2 : T1).filter((x) => x[0] !== myIdx).map(headOf).map(([i, x, y]) => {
      const wave = () => { myBubAt = Date.now(); myBub = NAMES[i] + ' 님, 손 흔들어요!'; setState({}); beep(740); showToast(NAMES[i] + ' 님에게 손을 흔들었어요 (예시)'); };
      return '<button type="button" class="bob"' + ev({ click: wave }) + ' aria-label="' + NAMES[i] + ' · ' + STAT[TS[i]][0] + ', 손 흔들기" title="눌러서 손 흔들기" style="position: absolute; left: ' + x + '%; top: ' + y + '%; transform: translate(-50%, -100%); display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-family: inherit; white-space: nowrap; color: var(--fg); background: rgba(10,13,24,.86); border: 1px solid var(--line-2); cursor: pointer"><span style="width: 7px; height: 7px; border-radius: 50%; flex: none; background: ' + STAT[TS[i]][1] + '"></span>' + NAMES[i] + '</button>';
    }).join('');
    const tr = 'transition-duration: ' + (s.meDur || 0.14) + 's';
    o += '<div data-k="mespr" class="me-spr' + (s.walking ? ' walk' : '') + '" aria-hidden="true" style="left: ' + feet[0] + '%; top: ' + feet[1] + '%; width: ' + SW + '%; transform: translate(-50%, -96%) scaleX(' + (s.face || 1) + '); background-image: url(' + (art === '2' ? IMG.t2 : IMG.t1) + '); background-position: ' + (myIdx * 100 / 7).toFixed(3) + '% 0; ' + tr + '"></div>';
    o += '<div data-k="metag" class="me-tag" style="position: absolute; left: ' + meXY[0] + '%; top: ' + meXY[1] + '%; transform: translate(-50%, -100%); padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; white-space: nowrap; color: var(--on-y); background: var(--y); pointer-events: none; ' + tr + '">나 · ' + NAMES[myIdx] + '</div>';
    if (!myBub) o += '<div data-k="bub' + s.bub + '" class="bub" style="position: absolute; left: ' + bxy[1] + '%; top: calc(' + bxy[2] + '% - 26px); transform: translate(-50%, -100%); max-width: 240px; padding: 9px 13px; border-radius: 8px; font-size: 13px; color: var(--on-y); background: var(--fg); box-shadow: 0 4px 0 rgba(0,0,0,.35); white-space: nowrap">' + esc(bm[3]) + '</div>';
    else o += '<div data-k="mybub" class="bub" style="position: absolute; left: ' + meXY[0] + '%; top: calc(' + meXY[1] + '% - 26px); transform: translate(-50%, -100%); max-width: 240px; padding: 9px 13px; border-radius: 8px; font-size: 13px; font-weight: 700; color: var(--on-y); background: var(--y); box-shadow: 0 4px 0 rgba(0,0,0,.35); white-space: nowrap">' + esc(myBub) + '</div>';
    if (s.react) o += '<div data-k="react' + reactAt + '" class="rise" style="position: absolute; left: ' + meXY[0] + '%; top: calc(' + meXY[1] + '% - 30px); transform: translate(-50%, -100%); font-size: 30px; pointer-events: none">' + s.react + '</div>';
    o += '</div></div>';
    o += '<div style="position: absolute; top: 14px; left: 14px; height: 30px; padding: 0 12px; display: flex; align-items: center; gap: 6px; border-radius: 15px; background: rgba(14,14,16,.9); border: 1px solid var(--line); font-size: 12px; color: var(--fg-2); pointer-events: none"><span class="px" style="color: var(--y)">← ↑ ↓ →</span> 방향키나 바닥을 눌러 걸어요</div>';
    o += '<div style="position: absolute; top: 14px; right: 14px; display: flex; gap: 4px; padding: 4px; border-radius: 8px; background: rgba(14,14,16,.9); border: 1px solid var(--line)">' + [['1', '승강장'], ['2', '룸']].map(([kk, l]) => '<button type="button"' + ev({ click: set({ art: kk, picker: false }) }) + ' aria-pressed="' + (art === kk) + '" style="height: 30px; padding: 0 12px; border: 0; border-radius: 6px; font-size: 12px; font-family: inherit; cursor: pointer; ' + (art === kk ? 'background: var(--y); color: var(--on-y); font-weight: 700' : 'background: transparent; color: var(--fg-2)') + '">' + l + '</button>').join('') + '</div>';
    o += '<div style="position: absolute; left: 14px; bottom: 14px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; right: 200px">' +
      '<div style="height: 38px; padding: 0 16px; display: flex; align-items: center; border-radius: 19px; background: rgba(14,14,16,.92); font-size: 13px; color: var(--fg-soft)">달리는 중 ' + cnt('run') + ' · 탔어요 ' + cnt('ride') + ' · 놓쳤어요 ' + cnt('miss') + '</div>' +
      '<div style="display: flex; gap: 4px; padding: 4px; border-radius: 19px; background: rgba(14,14,16,.92)">' + ['👍', '🏃', '😭', '🙏', '🔥'].map((e) => '<button type="button"' + ev({ click: () => { reactAt = Date.now(); setState({ react: e }); beep(820); } }) + ' aria-label="반응 ' + e + ' 보내기" style="width: 30px; height: 30px; border: 0; border-radius: 50%; background: transparent; font-size: 16px; cursor: pointer">' + e + '</button>').join('') + '</div></div>';
    o += '<div style="position: absolute; right: 14px; bottom: 14px; display: flex; gap: 8px"><button type="button"' + ev({ click: set({ picker: true, pickTmp: -1 }) }) + ' style="height: 40px; padding: 0 18px; border-radius: 10px; border: 1px solid var(--line-2); background: rgba(14,14,16,.92); color: var(--fg); font-size: 14px; font-weight: 700; cursor: pointer">캐릭터 바꾸기</button></div>';
    if (s.picker) {
      const pickSel = s.pickTmp >= 0 ? s.pickTmp : myIdx;
      o += '<div class="fade" style="position: absolute; inset: 0; z-index: 10; display: grid; place-items: center; background: rgba(5,7,13,.6)"><div class="rise" role="dialog" aria-label="캐릭터 고르기" style="width: 520px; max-width: calc(100% - 32px); padding: 20px; border-radius: 16px; background: var(--bg-2); border: 1px solid var(--line)"><h3 style="margin: 0; font-size: 18px; font-weight: 900">오늘 밤 내 캐릭터 고르기</h3><p style="margin: 6px 0 12px; font-size: 13px; color: var(--fg-3)">대합실에서 나를 나타내요. 이름은 캐릭터 이름으로만 보여요.</p>' +
        '<div style="display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px">' + NAMES.map((nm, i) => '<button type="button"' + ev({ click: set({ pickTmp: i }) }) + ' aria-pressed="' + (i === pickSel) + '" style="display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 4px; border-radius: 10px; font-family: inherit; font-size: 10px; color: var(--fg-soft); cursor: pointer; background: var(--bg-2); ' + (i === pickSel ? 'border: 2px solid var(--y)' : 'border: 2px solid transparent') + '"><span style="width: 100%; aspect-ratio: 1; border-radius: 8px; background-color: var(--bg-3); background-image: url(' + SPR + '); background-size: 800% 100%; background-position: ' + (i * 100 / 7).toFixed(3) + '% 0; image-rendering: pixelated"></span>' + nm + '</button>').join('') + '</div>' +
        '<div style="margin-top: 14px; display: flex; gap: 10px"><button type="button"' + ev({ click: set({ pickTmp: Math.floor(Math.random() * 8) }) }) + ' style="height: 42px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: transparent; color: var(--fg); font-size: 14px; cursor: pointer">↻ 다시 뽑기</button><button type="button"' + ev({ click: set({ picker: false }) }) + ' style="height: 42px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: transparent; color: var(--fg-2); font-size: 14px; cursor: pointer">닫기</button><button type="button"' + ev({ click: () => { setState(art === '2' ? { char2: pickSel, picker: false } : { char1: pickSel, picker: false }); showToast('오늘 밤은 ' + NAMES[pickSel] + '(으)로 들어가요'); } }) + ' style="flex: 1; height: 42px; border-radius: 10px; border: 0; background: var(--y); color: var(--on-y); font-size: 15px; font-weight: 700; cursor: pointer">이 캐릭터로 들어가기</button></div></div></div>';
    }
    o += '</div>';

    // 채팅
    const hashIdx = (u) => { let h = 7; for (const c of String(u || 'x')) h = (h * 31 + c.charCodeAt(0)) % 9973; return h % 8; };
    const statOf = (m) => Object.keys(STAT).find((k) => m.kind === 'preset' && STAT[k][0] === m.text);
    const HM = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const NOPILL = { label: '', style: 'display: none' };
    const liveMsgs = !live ? [] : LV.msgs.filter((m) => s.tab === 'st' ? m.station === ON : s.tab === 'line' ? (!!myLine && m.line === myLine) : true).map((m) => {
      const mine = m.uid === LV.uid; const ci = mine ? myIdx : hashIdx(m.uid); const k = statOf(m);
      return { av: sprite(HEAD, ci, 36), name: (mine ? '나 · ' : '') + (m.name || '이름 없음') + (m.verified ? ' 📍' : '') + (s.tab === 'st' ? '' : ' · ' + m.station), nc: COLS[ci], pill: k ? pill(k) : NOPILL, time: HM(m.at), text: m.text, mine, like: '' };
    });
    const msgs = live ? liveMsgs : all.filter((m) => m[0] !== myIdx).map((m, mi) => {
      const key = s.tab + ':' + m[0]; const on = !!s.liked[key];
      return { av: sprite(HEAD, m[0], 36), name: NAMES[m[0]], nc: COLS[m[0]], pill: pill(m[1]), time: m[2], text: m[3], mine: false, like: '<button type="button"' + ev({ click: () => setState({ liked: Object.assign({}, S.liked, { [key]: !on }) }) }) + ' aria-pressed="' + on + '" style="margin-top: 6px; height: 24px; padding: 0 10px; border-radius: 12px; font-size: 11px; font-family: inherit; cursor: pointer; ' + (on ? 'background: rgba(243,241,231,.16); color: var(--y); border: 1px solid var(--y)' : 'background: transparent; color: var(--fg-3); border: 1px solid var(--line)') + '">나도 ' + (likeBase[mi % 5] + (on ? 1 : 0)) + '</button>' };
    }).concat(s.mine.map((m) => ({ av: sprite(HEAD, myIdx, 36), name: '나 · ' + NAMES[myIdx], nc: COLS[myIdx], pill: pill(m.st), time: m.time, text: m.text, mine: true, like: '' })));
    o += '<aside style="width: 420px; flex: none; display: flex; flex-direction: column; padding: 14px 20px 12px; background: var(--bg-1); border-left: 1px solid var(--bg-2)">';
    o += '<div style="display: flex; gap: 8px">' + [['st', '이 역'], ['line', '같은 노선'], ['time', live ? '전체' : '내 막차 시각']].map(([kk, l]) => '<button type="button"' + ev({ click: set({ tab: kk }) }) + ' aria-pressed="' + (s.tab === kk) + '" style="height: 30px; padding: 0 16px; border-radius: 15px; font-size: 13px; font-family: inherit; cursor: pointer; ' + (s.tab === kk ? 'background: var(--y); color: var(--on-y); border: 1px solid var(--y); font-weight: 700' : 'background: transparent; color: var(--fg-2); border: 1px solid var(--line-2)') + '">' + l + '</button>').join('') + '</div>';
    o += '<div id="chatlog" class="scroll" style="flex: 1; min-height: 0; margin-top: 10px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; padding-right: 4px">' + (live && !msgs.length ? '<p style="margin: 24px 0; text-align: center; font-size: 13px; color: var(--fg-4)">' + (LV.isMember ? '아직 한마디가 없어요. 첫 마디를 남겨 보세요.' : '입장 코드와 이름을 넣으면 대화가 보여요.') + '</p>' : '') + msgs.map((m, i) => '<div data-k="' + s.tab + (m.mine ? 'm' : 'o') + i + '" class="rise" style="display: flex; gap: 10px"><div style="' + m.av + '"></div><div style="flex: 1; min-width: 0"><div style="display: flex; align-items: center; gap: 6px"><span style="font-size: 13px; font-weight: 700; color: ' + m.nc + '">' + esc(m.name) + '</span><span style="' + m.pill.style + '">' + m.pill.label + '</span><span class="lcd" style="margin-left: auto; font-size: 15px; color: var(--fg-4)">' + m.time + '</span></div><div style="margin-top: 5px; max-width: 100%; padding: 9px 13px; border-radius: 10px; font-size: 14px; line-height: 1.45; ' + (m.mine ? 'color: var(--fg); background: #2A2A22; border: 1.5px solid var(--y)' : 'color: var(--fg-soft); background: var(--bg-3); border: 1px solid var(--bg-3)') + '">' + esc(m.text) + '</div>' + m.like + '</div></div>').join('') + '</div>';
    if (!live) o += '<div style="margin-top: 6px; height: 18px; display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--fg-3)"><span class="pulse" style="width: 6px; height: 6px; border-radius: 50%; background: var(--fg-3)"></span>' + NAMES[all[(s.bub + 1) % all.length][0]] + ' 님이 입력 중</div>';
    o += '<div style="margin-top: 6px; display: flex; gap: 8px">' + [['run', 0], ['ride', 1], ['miss', 3]].map(([kk, ci]) => '<button type="button"' + ev({ click: live ? () => { setState({ myStatus: kk }); liveSend(STAT[kk][0], 'preset'); } : set({ myStatus: kk }) }) + ' aria-pressed="' + (s.myStatus === kk) + '" style="display: flex; align-items: center; gap: 8px; flex: 1 1 0; min-width: 0; min-height: 46px; padding: 6px 10px; border-radius: 10px; font-family: inherit; cursor: pointer; text-align: left; background: var(--bg-2); ' + (s.myStatus === kk ? 'border: 1.5px solid var(--y)' : 'border: 1px solid var(--line)') + '"><span style="' + sprite(SPR, kk === s.myStatus ? myIdx : ci, 30) + '"></span><span><span style="display: block; font-size: 13px; font-weight: 700; color: ' + STAT[kk][1] + '">' + STAT[kk][0] + '</span><span style="display: block; font-size: 11px; color: var(--fg-3)">' + cnt(kk) + '명</span></span></button>').join('') + '</div>';
    // 진짜 채팅인데 아직 입장 전이면: 입장 코드 + 이름 (코드는 팀 안에서만 공유, 어디에도 적지 않기)
    const needJoin = live && !canSend;
    const fld = 'min-width: 0; height: 42px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg-1); color: var(--fg); font-size: 14px; font-family: inherit';
    const doJoin = async () => {
      const nm = (S.jname || '').trim(); if (!nm) { showToast('이름을 적어 주세요'); return; }
      const ok = LV.isMember ? await LV.setName(nm) : await LV.join(S.jcode || '', nm);
      if (ok) { S.jcode = ''; showToast(LV.myName + ' 님, 어서 오세요'); setState({}); } else showToast(LV.isMember ? '이름을 저장하지 못했어요' : '코드가 맞지 않아요');
    };
    if (needJoin) o += '<div style="margin-top: 8px; display: flex; gap: 8px">' + (LV.isMember ? '' : '<input type="password" autocomplete="off" value="' + esc(S.jcode || '') + '"' + ev({ input: (e) => { S.jcode = e.target.value; } }) + ' placeholder="입장 코드" aria-label="입장 코드" style="flex: 1; ' + fld + '">') + '<input value="' + esc(S.jname || '') + '"' + ev({ input: (e) => { S.jname = e.target.value.slice(0, 20); }, keydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { S.jname = e.target.value; doJoin(); } } }) + ' maxlength="20" placeholder="이름 (실명)" aria-label="이름" style="flex: 1; ' + fld + '"><button type="button"' + ev({ click: doJoin }) + ' style="height: 42px; padding: 0 16px; border-radius: 10px; border: 0; background: var(--y); color: var(--on-y); font-size: 15px; font-weight: 700; cursor: pointer">입장</button></div>';
    else {
    o += '<div style="margin-top: 8px; display: flex; gap: 6px; flex-wrap: wrap">' + ['저도 뛰는 중이에요', '몇 번째 칸이 빨라요?', '다들 화이팅', '첫차 같이 기다려요'].map((t) => '<button type="button"' + ev({ click: () => post(t) }) + ' style="height: 26px; padding: 0 10px; border-radius: 13px; border: 1px solid var(--line-2); background: transparent; color: var(--fg-2); font-size: 12px; font-family: inherit; cursor: pointer">' + t + '</button>').join('') + '</div>';
    o += '<div style="margin-top: 8px; display: flex; gap: 10px"><input value="' + esc(s.draft) + '"' + ev({ input: (e) => { S.draft = e.target.value.slice(0, 30); }, keydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { S.draft = e.target.value; send(); } } }) + ' maxlength="30" placeholder="' + (live ? '한마디 남기기 (실명, 30자)' : '한마디 남기기 (익명, 30자)') + '" aria-label="한마디 남기기" style="flex: 1; min-width: 0; height: 42px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line); background: var(--bg-1); color: var(--fg); font-size: 14px; font-family: inherit"><button type="button"' + ev({ click: send }) + ' style="height: 42px; padding: 0 18px; border-radius: 10px; border: 0; background: var(--y); color: var(--on-y); font-size: 15px; font-weight: 700; cursor: pointer">보내기</button></div>';
    }
    o += '<div style="margin-top: 6px; display: flex; align-items: center; gap: 10px; font-size: 11px; color: var(--fg-4)">' + (live ? '<span style="flex: 1">' + (LV.status === 'offline' ? '연결이 끊겼어요. 새로고침해 주세요.' : '진짜 채팅 · ABS 14기끼리 실명 · 욕설·전화번호는 가려져요') + '</span>' + (LV.geo ? '<label style="display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap" title="위치는 이 브라우저에서만 계산하고, 서버에는 인증 여부만 보내요"><input type="checkbox"' + (LV.verify ? ' checked' : '') + ev({ change: (e) => LV.setVerify(e.target.checked) }) + '> 📍 ' + esc(ON) + ' 근처면 현장 인증</label>' : '') : '채팅은 발표용 예시예요 · 욕설·개인정보는 자동으로 가려져요') + '</div></aside>';
    return o + '</div></section>';
  }

  // ===== 6. 화면 흐름도 (상자 + 화살표) =====
  function flowHtml({ lv, openPick, goHome, set }) {
    const F = (id, name, go) => ({ id, name, go });
    const rows = [
      [F('01', '꺼지는 서울 · 21:00에서 지금까지, 노선이 꺼지고 ' + ON + '에서 빛이 퍼짐', goHome), F('01-1', '지도 둘러보기 · 시간 막대, 확대·드래그', () => enterMap({ screen: 'home', p: 1, t: NOW })), F('02', '어디까지 가세요? · 249개 역 검색, 초성 검색', openPick)],
      [F('03', '내 막차 · 남은 시간, 열차·환승역, 빛나는 경로', set({ screen: 'result' })), F('03-1', '지도 자세히 보기 · 역을 눌러 목적지 바꾸기', set({ screen: 'detail', popup: -1 })), F('03-2', '왜 이 시각인가 · 3단계', set({ screen: 'why', whyStep: 1 }))],
      [F('04', '막차가 떠난 뒤 · N버스·택시·첫차 비교', set({ screen: 'gone', nowM: lv + 1 })), F('05', '대합실 · 위 노선 지도, 아래 룸과 채팅', set({ screen: 'room' })), F('☰', '메뉴 · 이 흐름도, 단축키, 연결 끊김 화면', set({ menu: true }))],
    ];
    let o = '<section data-k="flow" class="scroll" style="position: absolute; top: 84px; left: 0; right: 0; bottom: 0; overflow-y: auto; padding: 36px 48px; background: var(--bg-1)" aria-label="화면 흐름도"><div class="kicker">(06) 메뉴 › 화면 흐름도</div><h2 class="mega" style="margin: 10px 0 8px">화면 흐름도</h2><p style="margin: 0 0 32px; font-size: 15px; color: var(--fg-3)">화면이 이어지는 순서예요. 상자를 누르면 그 화면으로 가요.</p>';
    // 뱀 모양: 1줄 왼→오, 2줄 오→왼, 3줄 왼→오. 아래 화살표는 줄 끝 상자 밑에.
    rows.forEach((row, i) => {
      const rev = i % 2 === 1;
      const box = (b) => { const [t, d] = b.name.split(' · '); return '<button type="button" class="flowb"' + ev({ click: b.go }) + '><span class="kicker" style="color: inherit">(' + b.id + ')</span><span class="flowt">' + t + '</span><span style="display: block; margin-top: 6px; font-size: 13px; line-height: 1.45; opacity: .75">' + (d || '') + '</span></button>'; };
      const arrow = '<div aria-hidden="true" style="width: 44px; flex: none; display: grid; place-items: center; color: var(--y); font-size: 22px">' + (rev ? '←' : '→') + '</div>';
      const shown = rev ? row.slice().reverse() : row;
      o += '<div style="display: flex; align-items: stretch">' + shown.map((b, j) => box(b) + (j < shown.length - 1 ? arrow : '')).join('') + '</div>';
      if (i < rows.length - 1) o += '<div aria-hidden="true" style="display: grid; grid-template-columns: 1fr 44px 1fr 44px 1fr; height: 40px; color: var(--y); font-size: 22px"><span style="grid-column: ' + (rev ? 1 : 5) + '; display: grid; place-items: center">↓</span></div>';
    });
    o += '<h3 style="margin: 40px 0 8px; font-size: 18px; font-weight: 900">자료</h3><div style="border-radius: 12px; border: 1px solid var(--line); overflow: hidden; font-size: 13px; line-height: 1.5">' +
      [['1~8호선 역 249개 · 평일 막차 시각 (지도 구간)', '팀 저장소 (서울 열린데이터광장)', false], ['모든 역 막차 경로 (' + ON + ' 출발)', 'KRIC 평일 시간표로 계산', false], ['첫차 기다릴 곳 (찜질방·PC방·24시 카페)', 'OpenStreetMap · 기획팀 조사', false], ['N버스 노선', '팀 저장소 (서울 열린데이터광장 OA-1095)', false], ['N버스 운행시간·배차간격 18개 노선', '팀 저장소 data-only-review (서울시·인천공항 공개 시간표)', false], ['1~8호선 연장 구간과 나머지 수도권 노선 평일 막차, 249개 역 밖 목적지 경로', '팀 확인 KRIC 공개 파일 (철도 데이터 포털, 2026-06-30 기준 파일)', false], ['수도권 지하철 역 위치, ' + ON + ' 지나는 시내버스 ' + MAP.buses.length + '개 노선 모양', 'T-Data 서울교통빅데이터플랫폼 (지하철역·버스 노선·정류장 마스터)', false], ['시내버스 막차 시각', '추정 (기점 22:40 출발, 평균 20km/h)', false], ['용인에버라인·인천2호선 막차', '추정 (원본에 시각 없음, 00:00)', false], ['N버스 정류소별 시각', '예시', true], ['택시 요금·첫차 시각·요금', '예시', true], ['대합실 채팅·사람 수', '실제 (팀 Supabase 채팅, web/ 사이트와 같은 방). 연결 안 되면 예시', false]]
        .map(([a, b, ex], i) => '<div style="display: grid; grid-template-columns: 1.4fr 1fr; gap: 12px; padding: 12px 16px; ' + (i ? 'border-top: 1px solid var(--bg-3)' : 'background: var(--bg-2)') + '"><b>' + a + '</b><span style="color: var(--fg-2)">' + (ex ? EX : b) + '</span></div>').join('') + '</div>';
    return o + '</section>';
  }

  // ---------- 그리기 ----------
  let lastScreen = '', lastPhase = '', chatLen = 0;
  function draw() {
    patch(root, build);
    // 목적지 창이 열리면 검색칸에 바로 입력
    const key = S.screen + ':' + S.phase;
    if (key !== lastScreen + ':' + lastPhase && S.screen === 'home' && S.phase === 'pick') { const q = document.getElementById('pickq'); if (q) q.focus(); }
    lastScreen = S.screen; lastPhase = S.phase;
    const log = document.getElementById('chatlog');
    const nLog = S.mine.length + (window.MAKCHA_LIVE ? window.MAKCHA_LIVE.total : 0);
    if (log && nLog !== chatLen) { log.scrollTop = log.scrollHeight; chatLen = nLog; }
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
    else if (s.screen === 'detail') setState({ screen: 'result' });
    else if (s.screen === 'home' && s.phase === 'pick') setState({ phase: 'map', pickMap: true });
    else if (s.pickMap) setState({ pickMap: false });
  });
  document.addEventListener('mouseup', () => { drag = null; });

  window.addEventListener('makcha-live', () => setState({}));
  draw();
  setInterval(tick, 50);
})();
