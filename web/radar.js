// 📡 레이더 보기 (첫 화면): 가운데가 "나". 바늘이 돌면서 주변 역을 비춘다.
// 역은 실제 방향(북쪽이 위)과 거리에 놓이고, 점 색은 그 역 호선의 대표 색 (환승역은 색을 나눠 칠함).
// 내가 걸으면 가운데가 움직이고, 모든 역이 부드럽게 미끄러지며 거리가 바뀐다.
// 거리 눈금은 로그: 가까운 역은 넓게, 4km 밖은 안 보임.
// 내 위치: 📍 진짜 위치(브라우저 위치, 저장·전송 안 함) 또는 데모 위치(내 역에서 남쪽으로 조금 떨어진 곳)에서 시작.
// 🧭 걸으면서 보기(휴대폰): 위치 + 방향을 한 번에 켠다. 방향은 나침반 센서, 없으면 걸어온 방향(GPS)으로.
//   화면 위쪽 = 내가 보는(가는) 쪽. 그 앞 ±20° 안의 역을 "앞쪽"으로 밝혀 알려 준다.
import { S, $, fmt } from "./util.js?v=20261219200541";
import { stationLast, fullLast, openCount } from "./data.js?v=20261219200541";
import { meters } from "./geo.js?v=20261219200541";

const DMAX = 4000, K = 150, MIN_RINGS = [5, 10, 20, 40];       // 고리 = 걸어서 몇 분 거리
const OK = "#5fe0a0", TIGHT = "#ffc864", MISS = "#ff6b5e";              // 여유 있음 · 빠듯(10분 미만) · 놓침
const SPAN = 60;                                                        // 여유 고리가 꽉 차는 시간(분)
const SWEEP_MS = 4000, WALK = 1.3, FAST = 20, FRONT = 0.35;      // FRONT: 앞쪽으로 치는 각도 ±20°                     // 걷기 1.3m/s, 데모는 20배 빠르게
let G = null;
// 🎬 타임랩스 (?타임랩스=서초,사당): 출발역에서 도착역까지 직선으로 걷는 모습을, 걸은 거리만큼 시계를 돌리며 보여 준다.
//   출발 시각은 도착역 막차 3분 전에 닿도록 자동 (또는 &출발=00:17). 녹화는 window.__tl.step() 으로 한 장씩.
const TL = (() => { const q = new URLSearchParams(location.search), v = q.get("타임랩스"); if (!v) return null; const [from, to] = v.split(","); return { from, to, start: q.get("출발") }; })();
const R = { me: null, view: null, target: null, real: false, trail: [], watch: null, lastPanel: 0, prev: 0, heading: null, arrived: null,
  compass: { on: false, target: 0, cur: 0, src: null, at: 0 }, follow: false, fix: null, course: null, front: [], hintTxt: "" };   // 🧭 나침반: 폰이 향한 방위(라디안). 꺼져 있으면 0 = 북쪽이 위

const mPerLat = 110540, mPerLon = lat => 111320 * Math.cos(lat * Math.PI / 180);
const rOf = d => G.R * Math.log1p(d / K) / Math.log1p(DMAX / K);
const dOf = r => K * Math.expm1((r / G.R) * Math.log1p(DMAX / K));
const lineColor = id => (S.D.LINES.find(L => L.id === id) || {}).color || "#8792aa";
// 막차 = 끝까지 가는 마지막 열차 (오른쪽 카드와 같은 기준). 중간에서 끝나는 늦은 열차는 카드의 "자세히"에만.
const lastOf = n => { const f = fullLast(S.D, n); return f ? f.t : stationLast(S.D, n); };
const spareTxt = m => { m = Math.floor(m); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
const statusOf = o => { const walk = o.d / WALK / 60, sp = o.sl - S.t - walk; return { walk, sp, col: sp < 0 ? MISS : sp < 10 ? TIGHT : OK }; };
const spare = (walk, left) => (walk > left ? "놓침" : "+" + spareTxt(left - walk));   // 여유(막차까지 남은 시간 - 걷는 시간), 못 타면 놓침
const mmss = m => { const s = Math.max(0, Math.floor(m * 60)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };

// 나 기준 화면 위치: [x, y, 거리m, 방위(북=0, 시계방향)]
function place(lat, lon) {
  const v = R.view, e = (lon - v.lon) * mPerLon(v.lat), n = (lat - v.lat) * mPerLat;
  const d = Math.hypot(e, n), a = Math.atan2(e, n) - R.compass.cur, r = rOf(d);   // 화면 위 = 폰이 향한 방향
  return [G.cx + Math.sin(a) * r, G.cy - Math.cos(a) * r, d, a];
}
function toLatLon(x, y) {
  const dx = x - G.cx, dy = G.cy - y, r = Math.hypot(dx, dy), d = dOf(Math.min(r, G.R)), a = Math.atan2(dx, dy) + R.compass.cur;
  return { lat: R.view.lat + (Math.cos(a) * d) / mPerLat, lon: R.view.lon + (Math.sin(a) * d) / mPerLon(R.view.lat) };
}
function setMe(p, real) {
  R.me = { lat: p.lat, lon: p.lon }; if (!R.view) R.view = { ...R.me };
  S.me = { lat: p.lat, lon: p.lon, acc: real ? p.acc || 0 : 0 };       // 패널의 "걸어서 몇 분"도 같이 바뀜
  R.smeRef = S.me;
}

export function layoutRadar() {
  const narrow = S.W < 600;
  const Rr = Math.min(S.H / 2 - 54, narrow ? S.W / 2 - 6 : S.W * 0.357);   // 처음보다 약 15% 크게 (10% → 5% 더)
  G = { cx: narrow || !TL ? S.W / 2 : S.W - Rr - 40, cy: S.H / 2 + 14, R: Rr };
  if (TL && !R.tl && S.D.ST[TL.from] && S.D.ST[TL.to]) {
    const A = S.D.ST[TL.from], B = S.D.ST[TL.to], total = meters(A.lat, A.lon, B.lat, B.lon);
    const hm = TL.start && TL.start.match(/^(\d+):(\d+)$/);
    const t0 = hm ? (+hm[1] < 12 ? 1440 : 0) + +hm[1] * 60 + +hm[2] : lastOf(TL.to) - total / WALK / 60 - 3;
    R.tl = { from: TL.from, to: TL.to, total, t0, walked: 0 };
    S.selected = TL.to; S.t = t0; S.playing = false;
    setMe(A, false); R.view = { ...R.me }; R.target = { lat: B.lat, lon: B.lon, name: TL.to };
    window.__tl = { step: sec => stepTL(sec), info: () => ({ ...R.tl, t: S.t, done: !R.target }) };
  }
  if (!R.me) {
    const st = S.D.ST[S.selected] || S.D.ST["서울역"];
    setMe({ lat: st.lat - 0.0035, lon: st.lon - 0.002 }, false);         // 데모: 내 역에서 남서쪽 약 400m
  }
}

export function setupRadar() {
  document.body.classList.add("radar"); if (TL) document.body.classList.add("timelapse");
  $("simpleNote").innerHTML = `<span class="k"><i class="sw" style="background:${OK}"></i>여유</span><span class="k"><i class="sw" style="background:${TIGHT}"></i>빠듯</span><span class="k"><i class="sw" style="background:${MISS}"></i>놓침</span><span class="k">○ 끝</span><span class="k">+52 = 여유(분)</span><span class="k">◯ 🚶분</span>`;
  const touch = matchMedia("(pointer: coarse)").matches;
  $("mapbox").insertAdjacentHTML("beforeend", `<div class="radarctl"><button type="button" id="rFollow" class="ico primary" title="${touch ? "걸으며 보기 (위치 + 나침반)" : "내 위치"}" aria-label="${touch ? "걸으며 보기" : "내 위치"}">${touch ? "🧭" : "📍"}</button><button type="button" id="rWalk" class="ico" title="데모 걷기" aria-label="데모 걷기">🚶</button><span id="rHint"></span></div>`);
  $("rWalk").onclick = () => {
    if (R.follow) stopFollow();
    const open = S.D.inScope.filter(n => lastOf(n) > S.t).sort((a, b) => dist(a) - dist(b));
    const n = open.find(x => x === S.selected) && dist(S.selected) < 3000 ? S.selected : open[0];
    if (n) R.target = { lat: S.D.ST[n].lat, lon: S.D.ST[n].lon, name: n };
  };
  $("rFollow").onclick = () => (R.follow ? stopFollow() : startFollow(touch));
  const step = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  addEventListener("keydown", e => {
    const s = step[e.key]; if (!s || R.follow || e.target.closest("input,textarea")) return;
    e.preventDefault(); R.target = null;
    setMe({ lat: R.me.lat + (s[1] * 30) / mPerLat, lon: R.me.lon + (s[0] * 30) / mPerLon(R.me.lat) }, R.real);
    R.trail.push({ ...R.me });
  });
  $("map").addEventListener("click", e => {
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (S.D.inScope.some(n => Math.hypot(S.P[n][0] - x, S.P[n][1] - y) < 16)) return;   // 역을 누르면 역 고르기
    if (R.follow || Math.hypot(x - G.cx, y - G.cy) > G.R) return;          // 진짜 위치를 따라갈 땐 데모 걷기 안 함
    R.target = { ...toLatLon(x, y) };
  });
}
// 🧭 걸으면서 보기: 위치(watchPosition) + 방향(나침반 센서)을 단추 한 번으로 켠다.
//   아이폰: 방향 권한은 단추를 누른 그 순간에만 물을 수 있어서 맨 먼저 묻는다. webkitCompassHeading(북=0, 시계방향).
//   안드로이드: deviceorientationabsolute 의 alpha(반시계방향) → 360 - alpha.
//   화면을 가로로 돌리면 그 각도만큼 보정. 센서·위치는 https(또는 localhost)에서만 동작.
//   센서 값이 안 오면(나침반 없는 기기, 권한 거절) 걸어온 방향(GPS)으로 화면을 돌린다.
const evName = "ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation";
function onTurn(e) {
  let deg = typeof e.webkitCompassHeading === "number" ? e.webkitCompassHeading : e.absolute && e.alpha !== null ? 360 - e.alpha : null;
  if (deg === null) return;
  deg += (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  R.compass.target = (deg * Math.PI) / 180; R.compass.src = "sensor"; R.compass.at = performance.now();
}
async function startFollow(touch) {
  if (!("geolocation" in navigator)) return say("위치 사용 불가");
  if (!isSecureContext) return say("https에서만 가능");
  let sensor = touch && "DeviceOrientationEvent" in window;
  if (sensor && typeof DeviceOrientationEvent.requestPermission === "function") {     // 아이폰
    try { sensor = (await DeviceOrientationEvent.requestPermission()) === "granted"; } catch { sensor = false; }
  }
  R.follow = true; R.target = null; R.trail = []; R.fix = null; R.course = null;
  R.compass.on = true; R.compass.src = null;
  if (sensor) addEventListener(evName, onTurn);
  $("rFollow").classList.add("on");
  say("위치 찾는 중…");
  R.watch = navigator.geolocation.watchPosition(onFix, err => {
    say(err.code === 1 ? "위치 권한 필요" : "위치 못 찾음");
  }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
}
function stopFollow() {
  if (R.watch !== null) navigator.geolocation.clearWatch(R.watch);
  removeEventListener(evName, onTurn);
  R.watch = null; R.follow = false; R.real = false; R.compass.on = false; R.compass.src = null;
  $("rFollow").classList.remove("on");
  say("");
}
function onFix(p) {
  const c = p.coords, now = { lat: c.latitude, lon: c.longitude, acc: c.accuracy };
  // 걸어온 방향: 기기가 주는 heading(움직일 때만) → 없으면 직전 위치에서 8m 넘게 움직였을 때 방위
  if (c.heading !== null && !Number.isNaN(c.heading) && (c.speed || 0) > 0.6) R.course = (c.heading * Math.PI) / 180;
  else if (R.fix && meters(R.fix.lat, R.fix.lon, now.lat, now.lon) > Math.max(8, Math.min(25, c.accuracy / 2)))
    R.course = Math.atan2((now.lon - R.fix.lon) * mPerLon(now.lat), (now.lat - R.fix.lat) * mPerLat);
  if (!R.fix || meters(R.fix.lat, R.fix.lon, now.lat, now.lon) > 8) {
    R.fix = now; R.trail.push({ lat: now.lat, lon: now.lon }); if (R.trail.length > 60) R.trail.shift();
  }
  R.real = true; setMe(now, true);
  if (!R.view || meters(R.view.lat, R.view.lon, now.lat, now.lon) > 3000) R.view = { ...R.me };   // 처음엔 바로 내 자리로
  R.acc = c.accuracy;
}
function say(s) { R.msg = s; R.msgAt = performance.now(); }
const WORD = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"];
const dirWord = rad => WORD[Math.round((((rad * 180) / Math.PI) % 360 + 360) % 360 / 45) % 8];
window.__radarCompass = deg => { R.compass.on = deg !== null; R.compass.src = deg === null ? null : "sensor"; R.compass.at = performance.now(); R.compass.target = ((deg || 0) * Math.PI) / 180; };   // 확인용
window.__radarFix = (lat, lon, acc = 5, heading = null, speed = 0) => { R.follow = true; R.compass.on = true; onFix({ coords: { latitude: lat, longitude: lon, accuracy: acc, heading, speed } }); };   // 확인용
const dist = n => meters(R.me.lat, R.me.lon, S.D.ST[n].lat, S.D.ST[n].lon);

// 타임랩스 한 걸음: 실제로 sec 초 걸은 만큼 움직이고, 시계도 그만큼 간다
function stepTL(sec) {
  const tl = R.tl; if (!R.target) return;
  const d = meters(R.me.lat, R.me.lon, R.target.lat, R.target.lon), go = WALK * sec;
  R.heading = Math.atan2((R.target.lon - R.me.lon) * mPerLon(R.me.lat), (R.target.lat - R.me.lat) * mPerLat);
  if (d <= go) { tl.walked += d; setMe(R.target, false); R.arrived = { name: R.target.name, at: tl.now || 0 }; R.target = null; }
  else { const u = go / d; tl.walked += go; setMe({ lat: R.me.lat + (R.target.lat - R.me.lat) * u, lon: R.me.lon + (R.target.lon - R.me.lon) * u }, false); }
  S.t = tl.t0 + tl.walked / WALK / 60;
  R.view = { ...R.me };
  const last = R.trail.at(-1);
  if (!last || meters(last.lat, last.lon, R.me.lat, R.me.lon) > 25) R.trail.push({ ...R.me });
}
// 매 프레임: 걷기 → 화면 중심 따라가기(부드럽게) → 그리기
function tick(now) {
  const c = R.compass;
  if (c.on && (c.src !== "sensor" || now - c.at > 3000)) {                  // 센서 값이 끊기면 걸어온 방향으로
    c.src = R.course !== null ? "course" : null; if (R.course !== null) c.target = R.course;
  }
  const goal = c.on && c.src ? c.target : 0;                              // 나침반 값은 흔들리니 부드럽게 따라감
  let diff = ((goal - c.cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  c.cur += diff * Math.min(1, ((now - (c.last || now)) / 1000) * 8); c.last = now;
  if (R.tl) { R.tl.now = now; return; }                                   // 타임랩스는 stepTL 로만 움직임
  if (S.me && S.me !== R.smeRef && !R.follow) {                            // 카드의 📍근처 역으로 받은 진짜 위치 → 레이더도 그 자리로
    R.smeRef = S.me; R.me = { lat: S.me.lat, lon: S.me.lon }; R.target = null; R.real = true; R.acc = S.me.acc;
  }
  if (now - (R.nearAt || 0) > 500) {                                       // 가장 가까운 역을 카드에 표시 (가까운 역이 바뀔 때만)
    R.nearAt = now;
    let best = null, bd = Infinity;
    for (const n of S.D.inScope) { const st = S.D.ST[n], d = meters(R.me.lat, R.me.lon, st.lat, st.lon); if (d < bd) { bd = d; best = n; } }
    if (best && best !== R.nearest) {
      R.nearest = best;
      if (best !== S.selected) import("./panel.js?v=20261219200541").then(m => m.selectStation(best));
    }
  }
  const dt = Math.min(0.1, (now - (R.prev || now)) / 1000); R.prev = now;
  if (R.target) {
    const d = meters(R.me.lat, R.me.lon, R.target.lat, R.target.lon), go = WALK * FAST * dt;
    R.heading = Math.atan2((R.target.lon - R.me.lon) * mPerLon(R.me.lat), (R.target.lat - R.me.lat) * mPerLat);
    if (d <= go + 0.5) { setMe(R.target, R.real); if (R.target.name) R.arrived = { name: R.target.name, at: now }; R.target = null; }
    else { const u = go / d; setMe({ lat: R.me.lat + (R.target.lat - R.me.lat) * u, lon: R.me.lon + (R.target.lon - R.me.lon) * u }, R.real); }
    const last = R.trail.at(-1);
    if (!last || meters(last.lat, last.lon, R.me.lat, R.me.lon) > 15) R.trail.push({ ...R.me });
    if (R.trail.length > 60) R.trail.shift();
  }
  const k = Math.min(1, dt * 5);                                          // 화면은 살짝 늦게 따라와서 미끄러지듯
  R.view.lat += (R.me.lat - R.view.lat) * k; R.view.lon += (R.me.lon - R.view.lon) * k;
  const moving = Math.abs(R.me.lat - R.view.lat) + Math.abs(R.me.lon - R.view.lon) > 1e-7;
  if ((moving || R.target) && now - R.lastPanel > 400) { R.lastPanel = now; import("./panel.js?v=20261219200541").then(m => m.panel()); }
}

function dot(ctx, x, y, rad, lines) {                                     // 환승역은 호선 색을 조각으로
  const n = lines.length;
  if (n === 1) { ctx.fillStyle = lineColor(lines[0]); ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); return; }
  lines.forEach((id, i) => { ctx.fillStyle = lineColor(id); ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, rad, -Math.PI / 2 + (i / n) * Math.PI * 2, -Math.PI / 2 + ((i + 1) / n) * Math.PI * 2); ctx.closePath(); ctx.fill(); });
}

export function drawRadar(ctx, font, now) {
  const D = S.D, t = S.t;
  if (!G) layoutRadar();
  tick(now || performance.now());
  const { cx, cy } = G, Rr = G.R, mono = getComputedStyle(document.body).getPropertyValue("--mono");
  ctx.clearRect(0, 0, S.W, S.H);

  // 바탕: 레이더 판 + 거리 고리
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Rr);
  bg.addColorStop(0, "rgba(40,70,60,.35)"); bg.addColorStop(1, "rgba(12,20,22,.6)");
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, Rr, 0, 7); ctx.fill();
  ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = "10.5px " + mono;
  for (const m of MIN_RINGS) {
    const r = rOf(m * 60 * WALK); ctx.strokeStyle = m === 10 ? "rgba(120,220,180,.38)" : "rgba(120,220,180,.15)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
    ctx.fillStyle = "rgba(150,230,200,.6)"; ctx.textAlign = "center"; ctx.fillText(m + "분", cx, cy + r - 7);
  }
  ctx.strokeStyle = "rgba(120,220,180,.12)";
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(a) * Rr, cy - Math.cos(a) * Rr); ctx.stroke(); }
  ctx.textAlign = "center"; ctx.font = "700 12px " + font; ctx.fillStyle = "rgba(150,230,200,.8)";
  { const na = -R.compass.cur;                                             // 북쪽 표시 (나침반을 켜면 돌아감)
    ctx.fillText("N", cx + Math.sin(na) * (Rr + 13), cy - Math.cos(na) * (Rr + 13));
    if (R.compass.on) { ctx.save(); ctx.translate(cx + Math.sin(na) * (Rr - 2), cy - Math.cos(na) * (Rr - 2)); ctx.rotate(na); ctx.fillStyle = "#ff6b5e";
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, 3); ctx.lineTo(-5, 3); ctx.closePath(); ctx.fill(); ctx.restore(); } }

  // 회전 바늘 + 지나간 자리 잔광
  const sw = ((now || 0) / SWEEP_MS) % 1 * Math.PI * 2;
  if (ctx.createConicGradient) {
    const g = ctx.createConicGradient(sw - Math.PI / 2, cx, cy);
    g.addColorStop(0, "rgba(120,255,190,0)"); g.addColorStop(0.72, "rgba(120,255,190,0)"); g.addColorStop(1, "rgba(120,255,190,.28)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, Rr, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = "rgba(170,255,210,.9)"; ctx.lineWidth = 2; ctx.shadowColor = "rgba(120,255,190,.9)"; ctx.shadowBlur = 10;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(sw) * Rr, cy - Math.cos(sw) * Rr); ctx.stroke(); ctx.shadowBlur = 0;

  // 지나온 발자국
  ctx.fillStyle = "rgba(140,200,255,.5)";
  for (const p of R.trail) { const [x, y, d] = place(p.lat, p.lon); if (d < DMAX) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 7); ctx.fill(); } }

  // 역: 바늘이 막 지나간 역이 밝게 깜빡였다가 서서히 어두워짐
  const face = R.compass.on && R.compass.src ? 0 : R.target && R.heading !== null ? R.heading - R.compass.cur : null;   // 화면에서 보는(가는) 쪽 각도
  const off = (a, b) => Math.abs((((a - b) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
  const list = [];
  for (const n of D.inScope) {
    const st = D.ST[n], [x, y, d, a] = place(st.lat, st.lon);
    if (d > DMAX) { S.P[n] = [-9999, -9999]; continue; }
    S.P[n] = [x, y];
    const lag = (((sw - a) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2), glow = Math.exp(-lag / 1.1);
    const sl = lastOf(n), open = sl !== null && sl > t, lines = Object.keys(st.lines || {}).filter(id => D.LINES.some(L => L.id === id)).sort();
    list.push({ n, x, y, d, open, sl, glow, a });
    if (lag < 0.5 && open) {                                              // 바늘이 막 찾은 역: 파문
      const k = lag / 0.5, col = lineColor(lines[0] || "2");
      ctx.strokeStyle = col; ctx.globalAlpha = (1 - k) * 0.8; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 6 + k * 16, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    }
    const rad = (d < 1000 ? 6 : 4.5) + glow * 2;
    ctx.globalAlpha = (open ? 0.45 : 0.3) + glow * 0.55;
    if (open) {
      if (glow > 0.3) { ctx.shadowColor = lineColor(lines[0] || "2"); ctx.shadowBlur = 14 * glow; }
      dot(ctx, x, y, rad, lines.length ? lines : ["?"]); ctx.shadowBlur = 0;
      const s = statusOf({ d, sl }), k = Math.max(0, Math.min(1, s.sp / SPAN));   // 여유 고리: 꽉 찰수록 여유
      ctx.globalAlpha = 0.55 + glow * 0.45; ctx.lineWidth = 2.2; ctx.strokeStyle = s.col;
      ctx.beginPath(); ctx.arc(x, y, rad + 3.5, -Math.PI / 2, s.sp < 0 ? Math.PI * 1.5 : -Math.PI / 2 + Math.max(0.12, k) * Math.PI * 2); ctx.stroke();
    } else {
      ctx.strokeStyle = lines.length ? lineColor(lines[0]) : "#8792aa"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, rad - 1, 0, 7); ctx.stroke();
      if (!D.NB[n]) { ctx.strokeStyle = "#ff5a4e"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }

  // 가까운 역 + 앞쪽 역 + 내 역: 이름과 여유(분) 숫자 하나만
  R.front = face === null ? [] : list.filter(o => o.open && o.d > 30 && off(o.a, face) < FRONT).sort((a, b) => a.d - b.d).slice(0, 2);
  for (const o of R.front) {                                               // 앞쪽 역: 파란 고리
    ctx.strokeStyle = "rgba(150,200,255,.95)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(o.x, o.y, 13, 0, 7); ctx.stroke();
  }
  const small = S.W < 600, near = list.filter(o => o.open).sort((a, b) => a.d - b.d).slice(0, small ? 4 : 6);
  for (const o of R.front) if (!near.includes(o)) near.push(o);
  const sel = list.find(o => o.n === S.selected); if (sel && !near.includes(sel)) near.push(sel);
  ctx.textBaseline = "middle";
  const boxes = [[cx - 30, cy + 20, 60]];                                      // "나" 자리
  for (const o of near) {
    const isMe = o.n === S.selected, gap = isMe ? 17 : 13, s = o.open ? statusOf(o) : null;
    const chip = !o.open ? "" : s.sp < 0 ? "✕" : "+" + Math.floor(s.sp);
    const nameFont = `700 ${isMe ? 13 : 12}px ` + font, chipFont = "700 11px " + mono;
    ctx.font = nameFont; const wN = ctx.measureText(o.n).width;
    ctx.font = chipFont; const wC = chip ? ctx.measureText(chip).width + 10 : 0;
    const W = Math.ceil(wN + (chip ? 5 + wC : 0)), M = 4;
    const fits = bx => bx >= M && bx + W <= S.W - M;
    const clampX = bx => Math.max(M, Math.min(S.W - M - W, bx));
    const free = (bx, y) => fits(bx) && !boxes.some(([x0, y0, w0]) => bx < x0 + w0 && x0 < bx + W && Math.abs(y0 - y) < 19);
    const pref = o.x < cx + Rr * 0.3;
    const cands = [[pref ? o.x + gap : o.x - gap - W, o.y], [pref ? o.x - gap - W : o.x + gap, o.y], [clampX(o.x - W / 2), o.y + 19], [clampX(o.x - W / 2), o.y - 19]];
    let [bx, ly] = cands.find(([x, y]) => free(x, y)) || cands[2];
    while (!free(bx, ly) && ly < o.y + 80) ly += 19;
    boxes.push([bx, ly, W]);
    ctx.textAlign = "left"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(8,12,18,.9)";
    ctx.font = nameFont; ctx.fillStyle = !o.open ? "#7d879b" : isMe ? "#fff" : "#e6ebf3";
    ctx.strokeText(o.n, bx, ly); ctx.fillText(o.n, bx, ly);
    if (chip) {                                                               // 여유 칩: 색 = 상태
      const px = bx + wN + 5;
      ctx.fillStyle = s.col; ctx.globalAlpha = 0.18; ctx.beginPath(); ctx.roundRect(px, ly - 8, wC, 16, 8); ctx.fill(); ctx.globalAlpha = 1;
      ctx.font = chipFont; ctx.fillStyle = s.col; ctx.fillText(chip, px + 5, ly + 0.5);
    }
  }
  if (sel) {                                                               // 내 역: 숨 쉬는 고리
    const p = 1 + 0.25 * Math.sin((now || 0) / 300);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sel.x, sel.y, 11 * p, 0, 7); ctx.stroke();
  }
  // 걸어갈 곳
  if (R.target) {
    const [x, y] = place(R.target.lat, R.target.lon);
    ctx.strokeStyle = "rgba(140,200,255,.7)"; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
  }
  // 내 역이 4km 밖이면 테두리에 방향 화살표
  if (!sel && S.selected && D.ST[S.selected]) {
    const st = D.ST[S.selected], [, , d, a] = place(st.lat, st.lon);
    const ex = cx + Math.sin(a) * (Rr + 4), ey = cy - Math.cos(a) * (Rr + 4);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(a); ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 2); ctx.lineTo(-6, 2); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.font = "600 11px " + font; ctx.textAlign = "center"; ctx.fillStyle = "#fff";
    ctx.fillText(`${S.selected} ${(d / 1000).toFixed(1)}km`, cx + Math.sin(a) * (Rr + 22), cy - Math.cos(a) * (Rr + 22));
  }
  // 나 (가운데)
  if (R.target && R.heading !== null) {                                   // 걷는 방향
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(R.heading - R.compass.cur); ctx.fillStyle = "rgba(120,180,255,.9)";
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(6, -11); ctx.lineTo(-6, -11); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  if (face !== null) {                                                    // 보는(가는) 방향 부채꼴: 레이더 끝까지 옅게, 가운데는 진하게
    const g2 = ctx.createRadialGradient(cx, cy, 4, cx, cy, Rr);
    g2.addColorStop(0, "rgba(120,180,255,.42)"); g2.addColorStop(0.35, "rgba(120,180,255,.12)"); g2.addColorStop(1, "rgba(120,180,255,.03)");
    ctx.fillStyle = g2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, Rr, face - Math.PI / 2 - FRONT, face - Math.PI / 2 + FRONT); ctx.closePath(); ctx.fill();
  }
  const pulse = ((now || 0) % 1600) / 1600;
  ctx.strokeStyle = `rgba(120,180,255,${0.6 * (1 - pulse)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, 8 + pulse * 22, 0, 7); ctx.stroke();
  ctx.fillStyle = "#4da3ff"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, 7); ctx.fill(); ctx.stroke();
  ctx.font = "600 11px " + font; ctx.textAlign = "center"; ctx.fillStyle = "#bcd9ff";
  ctx.fillText("나", cx, cy + 20);
  if (R.real && R.acc > 30) { ctx.strokeStyle = "rgba(120,180,255,.35)"; ctx.setLineDash([3, 4]); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, Math.min(Rr, rOf(R.acc)), 0, 7); ctx.stroke(); ctx.setLineDash([]); }   // 위치 오차
  if (R.arrived && (now || 0) - R.arrived.at < 4000) {                    // 도착 알림
    const o = list.find(o => o.n === R.arrived.name), ok = o && o.open;
    ctx.font = "700 14px " + font; ctx.fillStyle = ok ? "#9cf2c8" : "#ff8a80";
    ctx.fillText(ok ? `✓ ${R.arrived.name} +${Math.floor(o.sl - t)}` : `${R.arrived.name} ✕`, cx, cy - 34);
  }
  // 요약: 걸어서 탈 수 있는 가장 가까운 막차 → 위쪽 칩 하나 + 그 역까지 선
  {
    const goal = R.tl && list.find(o => o.n === R.tl.to);
    const can = goal ? (goal.open && statusOf(goal).sp >= 0 ? goal : null) : list.filter(o => o.open && statusOf(o).sp >= 0).sort((a, b) => a.d - b.d)[0];
    const s = can && statusOf(can), col = can ? s.col : MISS;
    if (can) {
      ctx.strokeStyle = col; ctx.globalAlpha = 0.7; ctx.lineWidth = 2.5; ctx.setLineDash([2, 5]); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(can.x, can.y); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = "butt"; ctx.globalAlpha = 1;
    }
    const msg = can ? `${can.n}  +${Math.floor(s.sp)}` : list.some(o => o.open) ? "🚶 ✕" : "막차 끝";
    ctx.font = "700 14px " + font; const w = ctx.measureText(msg).width + 34, bx = cx - w / 2, by = cy - Rr - 48;
    ctx.fillStyle = "rgba(10,16,24,.92)"; ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(bx, by, w, 28, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(bx + 14, by + 14, 5, 0, 7); ctx.fill();
    ctx.fillStyle = "#eef3fa"; ctx.textAlign = "left"; ctx.fillText(msg, bx + 25, by + 15);
  }
  const hint = document.getElementById("rHint");                            // 글은 잠깐 뜨는 알림(권한·오류)만
  if (hint) {
    const txt = R.msg && performance.now() - R.msgAt < 5000 ? R.msg : R.follow && !R.real ? "📍…" : "";
    if (txt !== R.hintTxt) hint.textContent = R.hintTxt = txt;
  }
  if (R.tl) {                                                              // 영상용 제목 · 시계 · 진행
    const tl = R.tl, hmS = m => { const s2 = Math.floor(m * 60), h = Math.floor(s2 / 3600) % 24; return `${String(h).padStart(2, "0")}:${String(Math.floor(s2 / 60) % 60).padStart(2, "0")}:${String(s2 % 60).padStart(2, "0")}`; };
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.font = "700 15px " + font; ctx.fillStyle = "#e6ebf3"; ctx.fillText(`🚶 ${tl.from} → ${tl.to}`, 20, 34);
    ctx.font = "700 40px " + mono; ctx.fillStyle = "#ffd88a"; ctx.fillText(hmS(S.t), 20, 82);
    const left = lastOf(tl.to) - S.t;
    ctx.font = "13px " + font; ctx.fillStyle = left > 0 ? "#bff5da" : "#ff8a80";
    ctx.fillText(left > 0 ? `${tl.to} 막차까지 ${mmss(left)}` : `${tl.to} 막차 끝`, 20, 106);
    const pw = 220, prog = Math.min(1, tl.walked / tl.total);
    ctx.fillStyle = "#2a3348"; ctx.fillRect(20, 120, pw, 6); ctx.fillStyle = "#4da3ff"; ctx.fillRect(20, 120, pw * prog, 6);
    ctx.font = "12px " + font; ctx.fillStyle = "#8792aa";
    ctx.fillText(`${(tl.walked / 1000).toFixed(1)} / ${(tl.total / 1000).toFixed(1)}km · ${Math.round(tl.walked / WALK / 60)}분`, 20, 144);
  }
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
}
