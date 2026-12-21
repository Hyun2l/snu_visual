// 오른쪽 내 역 카드, 아래 시간 레일, "열린 역" 곡선.
import { S, $, fmt } from "./util.js?v=20261219203255";
import { meters } from "./geo.js?v=20261219203255";
import { taxiBetween, won } from "./taxi.js?v=20261219203255";
import { headline, drawHist } from "./simple.js?v=20261219203255";
import { busFor, firstTrain, fullLast, partialAfter, nearestOpen, openCount, ratePerMin, stationLast } from "./data.js?v=20261219203255";

const T0 = 1350, T1 = 1530;     // 22:30 ~ 01:30
let curve = [];                 // 1분마다 열린 역 수

// 지금 시각 (운행일 기준 분: 새벽 0~6시는 1440 을 더함)
export function realNow() { const d = new Date(); let m = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; if (m < 360) m += 1440; return m; }
// 🚇 지금 모드: 데모 시계를 접어 두고 실제 시각으로. 끄면 보던 데모 시각으로 돌아감.
let demoT = null, leaveNow = () => {};
export const onLeaveNow = f => { leaveNow = f; };
export function enterNow() { demoT = S.t; S.live = true; S.t = realNow(); S.speed = 1; setLive(true); setPlay(true); panel(); }
export function exitNow() { S.live = false; setLive(false); setPlay(false); S.speed = 60; if (demoT !== null) S.t = demoT; demoT = null; panel(); }

// ── 내 역 고르기: 검색 + 주소(?역=사당) + 마지막으로 고른 역 기억 ──
// 역 이름을 정리: "강남역" → "강남". 목록에 있으면 그 이름, 없으면 null
export function findStation(q) {
  const D = S.D; q = (q || "").trim().replace(/\s+/g, "");
  if (!q) return null;
  if (D.inScope.includes(q)) return q;
  const noYeok = q.replace(/역$/, "");
  return D.inScope.includes(noYeok) ? noYeok : null;
}
// 역을 고를 때마다: 화면·검색칸·주소창·기억을 함께 바꾼다
export function selectStation(n) {
  if (!n) return;
  S.selected = n; $("pick").value = n;
  try { localStorage.setItem("station", n); } catch {}
  const u = new URL(location.href); u.searchParams.set("역", n);
  history.replaceState(null, "", u);          // 새로고침·링크 공유 때 이 역이 바로 열림
  panel();
}

export function initPanel() {
  const D = S.D, pick = $("pick"), list = $("stationList");
  [...D.inScope].sort((a, b) => a.localeCompare(b, "ko")).forEach(n => {
    const o = document.createElement("option"); o.value = n; list.appendChild(o);   // "강"만 쳐도 강남·강변·강동이 뜸
  });
  // 처음 열 역: 주소의 ?역= → 지난번에 고른 역 → 강남
  let saved = null; try { saved = localStorage.getItem("station"); } catch {}
  const fromUrl = new URLSearchParams(location.search).get("역");
  S.selected = findStation(fromUrl) || findStation(saved) || (D.inScope.includes("강남") ? "강남" : D.inScope[0]);
  pick.value = S.selected;
  if (fromUrl) selectStation(S.selected);     // 주소에 "강남역"처럼 들어와도 정리해 둔다
  pick.oninput = () => { const n = findStation(pick.value); if (n && n !== S.selected) selectStation(n); };
  pick.onchange = () => { const n = findStation(pick.value); n ? selectStation(n) : (pick.value = S.selected); };
  pick.onfocus = () => pick.select();          // 누르면 전체 선택 → 바로 새 이름을 칠 수 있게
  // 🚕 택시 도착 역: 한 번 고르면 이 브라우저에 기억 (집 근처 역을 넣어 두면 됨)
  const to = $("taxiTo");
  try { S.taxiTo = findStation(localStorage.getItem("taxiTo")); } catch {}
  to.value = S.taxiTo || "";
  const setTo = () => {
    const n = findStation(to.value);
    if (to.value.trim() && !n) return;         // 치는 중: 아직 역 이름이 아님
    S.taxiTo = n; try { n ? localStorage.setItem("taxiTo", n) : localStorage.removeItem("taxiTo"); } catch {}
    panel();
  };
  to.oninput = setTo; to.onchange = () => { setTo(); to.value = S.taxiTo || ""; };
  to.onfocus = () => to.select();
  refreshData();
  // 슬라이더·재생을 만지면 지금 모드에서 나와 데모 시계로 (값을 먼저 읽어야 되돌려지지 않음)
  $("slider").oninput = e => { const v = +e.target.value; if (S.live) leaveNow(); S.t = v; S.speed = 60; panel(); };
  $("play").onclick = () => { if (S.live) leaveNow(); S.speed = 60; if (!S.playing && S.t >= T1) S.t = T0; setPlay(!S.playing); };
  // "지금" = 🚇 실시간 열차와 같은 버튼: 실제 시각 + 지금 달리는 열차
  $("nowBtn").onclick = () => { $("liveBtn").hidden ? (S.live ? exitNow() : enterNow()) : $("liveBtn").click(); };
  window.addEventListener("resize", drawCurve);
}

// 데이터를 읽은 뒤 한 번 계산: 열린 역 곡선
export function refreshData() {
  const D = S.D;
  curve = Array.from({ length: T1 - T0 + 1 }, (_, i) => openCount(D, T0 + i));
  if (!D.inScope.includes(S.selected)) S.selected = D.inScope.includes("강남") ? "강남" : D.inScope[0];
}

const setLive = live => { const p = $("modePill"); p.className = "pill" + (live ? " live" : ""); p.textContent = live ? "지금" : "데모 시계"; $("nowBtn").textContent = live ? "데모로" : "지금"; };
export const setPlay = on => { S.playing = on; $("play").textContent = on ? "❚❚ 멈춤" : "▶ 재생"; };

export function tickPlay(dt) {
  if (!S.playing) return false;
  if (S.live) { S.t = realNow(); return true; }   // 지금 모드: 실제 시계를 그대로 따라감
  S.t += dt * S.speed / 60;
  if (S.t > T1) { S.t = T1; setPlay(false); }
  return true;
}

export function panel() {
  const D = S.D, n = S.selected, t = S.t, sl = stationLast(D, n), cd = $("countdown");
  // 큰 숫자 = 끝까지 가는 마지막 열차. (강남 00:54 는 삼성까지만 간다 → 끝까지 가는 막차는 성수행 00:38)
  const f = fullLast(D, n), ft = f ? f.t : sl, left = ft - t;
  $("lastT").textContent = f ? `끝까지 ${fmt(ft)}` : "막차 " + fmt(sl);
  $("lastT").title = f ? `${f.dest}행: 종점(또는 지도 밖)까지 가는 마지막 열차` : "";
  // 노선·방향마다: 끝까지 가는 막차 → 그보다 늦은 중간 종착 열차
  $("dirs").textContent = byDir(D, n).slice(0, 4).map(g => g.full ? `${g.full.dest}행 ${fmt(g.full.t)}` : `${g.part.dest}행 ${fmt(g.part.t)}(중간까지)`).join(" · ");
  const later = partialAfter(D, n, Math.max(ft, t)).slice(0, 3).reverse();
  $("later").innerHTML = later.length ? `중간까지만 가는 더 늦은 열차: ${later.map(r => `<b>${r.dest}행${r.branch ? "(지선)" : ""} ${fmt(r.t)}</b>`).join(" · ")}` : "";
  if (left > 0) {
    const sec = Math.floor(left * 60);
    cd.textContent = left >= 60   // 1시간이 넘으면 "7시간 59분 남음", 그 안이면 "09:30 남음"
      ? `${Math.floor(left / 60)}시간 ${Math.floor(left % 60)}분 남음`
      : String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0") + " 남음";
    cd.classList.toggle("warn", left < 10);
    // 승차 데이터는 밤 11시·0시·1시만 있음 → 그 전 시각(지금 모드의 낮 등)엔 "밤 11시엔"으로 밝힘
    const night = t >= 1380, per10 = Math.round(ratePerMin(D, n, Math.max(t, 1380)) * 10);
    $("ambient").innerHTML = per10 ? `${night ? "평소" : "밤 11시엔 평소"} 10분에 <b>${per10.toLocaleString()}명</b> 타요` : "";
  } else if (sl > t) {
    // 끝까지 가는 막차는 떠났지만 중간까지 가는 열차가 남음
    cd.textContent = "끝까지 가는 막차는 떠났어요"; cd.classList.add("warn");
    const nx = partialAfter(D, n, t).at(-1);
    $("ambient").innerHTML = `아직 <b>${nx.dest}행 ${fmt(nx.t)}</b> (${Math.ceil(nx.t - t)}분 뒤)은 있어요. ${nx.dest}에서 끝나요.`;
  } else {
    cd.textContent = "막차가 떠났어요"; cd.classList.add("warn");
    const alt = nearestOpen(D, n, t), b = busFor(D, n);
    const nos = b ? b.routes.slice(0, 3).map(r => r.no).join(", ") : "";
    const bus = b ? `심야버스 <b>${nos}</b>${b.station === n ? ` · 가장 가까운 정류장 ${b.route.walk_m}m` : ` (${b.station} 근처)`}` : "";
    const tx = alt && taxiBetween(D, n, alt, t);   // 열린 역까지 택시로 가서 막차를 타는 값
    const open = alt ? `가장 가까운 열린 역: <b>${alt}</b> (막차 ${fmt(stationLast(D, alt))})${tx ? ` · 택시 약 <b>${won(tx.won)}</b>` : ""}` : "";
    // 첫차: 택시를 탈지, 첫차를 기다릴지 고를 수 있게
    const ft1 = firstTrain(D, n), first = ft1 ? `이 역 첫차 <b>${fmt(ft1.t)}</b> (${ft1.dest}행)` : "";
    $("ambient").innerHTML = [bus, open, first].filter(Boolean).join("<br>") || "남은 열차가 없어요.";
  }
  walkLine(D, n, t, left);
  taxiLine(D, n, t);
  $("burn").style.width = Math.max(0, Math.min(100, left / (ft - 1380) * 100)) + "%";
  $("clock").textContent = fmt(t);
  $("slider").value = Math.min(T1, Math.max(T0, t));
  busTag();
  if (S.simple) headline();
  drawCurve();
}

// ── 지금 출발하면 막차 탈 수 있나 ──
// 📍 근처 역에서 받은 위치 → 역까지 직선거리 × 1.3(골목 보정) ÷ 분당 75m(시속 4.5km). 길찾기 API는 안 씀
// (키를 공개 저장소에 못 넣고, 위치를 외부로 보내야 해서). 역 입구→승강장 시간은 빠져 있어 3분 이하 여유는 경고색.
const SURE_M = 150, walkMin = d => d * 1.3 / 75;
const leftAt = (D, x, t) => { const f = fullLast(D, x); return (f ? f.t : stationLast(D, x)) - t; };
function walkLine(D, n, t, left) {
  const w = $("walk"), me = S.me;
  w.classList.remove("warn");
  if (!me || !(left > 0)) { w.textContent = ""; return; }
  const dist = x => meters(me.lat, me.lon, D.ST[x].lat, D.ST[x].lon);
  const err = me.acc > SURE_M ? me.acc : 0;      // 오차가 크면(지하·노트북) "약 10~15분"처럼 넓게
  const d = dist(n), lo = Math.max(1, Math.round(walkMin(Math.max(0, d - err)))), hi = Math.max(1, Math.round(walkMin(d + err)));
  const km = d >= 1000 ? (d / 1000).toFixed(1) + "km" : Math.round(d / 10) * 10 + "m";
  const spare = Math.floor(left - hi);           // 느린 쪽으로 계산
  let tail = `→ <b>${spare}분 여유</b>`;
  if (spare < 0) {
    // 못 타면: 걸어가서 아직 끝까지 가는 막차를 탈 수 있는 가장 가까운 역
    const alt = D.inScope.filter(x => x !== n && leftAt(D, x, t) - walkMin(dist(x) + err) >= 0).sort((a, b) => dist(a) - dist(b))[0];
    tail = `→ <b>못 탐</b>` + (alt ? ` · 걸어서 탈 수 있는 역: <b>${alt}</b>` : "");
  }
  w.innerHTML = `📍 여기서 ${km} · 걸어서 약 ${lo === hi ? hi : `${lo}~${hi}`}분 · 막차까지 ${Math.floor(left)}분 ${tail}`;
  w.classList.toggle("warn", spare <= 3);
}

// ── 🚕 막차 놓치면 택시비 ── (요금표·계산은 taxi.js)
// 내 역 → 도착 역을 "지금 시각"에 타면 얼마인지. 밤 11시~새벽 2시는 40% 할증이라 낮 요금도 같이 보여 준다.
function taxiLine(D, n, t) {
  const o = $("taxiOut"), x = S.taxiTo && taxiBetween(D, n, S.taxiTo, t);
  if (!S.taxiTo) { o.textContent = ""; return; }
  if (!x) { o.textContent = "내 역과 도착 역이 같아요."; return; }
  const extra = x.won - x.dayWon;
  o.innerHTML = `🚕 ${n} → ${S.taxiTo} 약 ${x.km.toFixed(1)}km · 지금 타면 약 <b>${won(x.won)}</b>`
    + (extra > 0 ? ` (${x.label}, 낮보다 +${won(extra)})` : "")
    + `<br><small>직선거리 × 1.3 어림 · 신호 대기 요금·서울 밖 할증·호출료 빠짐 (서울시 요금표)</small>`;
}

// 지도에 마우스 올렸을 때 한 줄 미리보기
export function previewText(n) {
  const D = S.D, t = S.t, sl = stationLast(D, n);
  if (sl === null) return `${n} · 막차 정보 없음`;
  const f = fullLast(D, n), left = (f ? f.t : sl) - t;
  if (left > 0) return `${n} · 끝까지 ${fmt(f ? f.t : sl)} · ${left >= 60 ? `${Math.floor(left / 60)}시간 ${Math.floor(left % 60)}분` : `${Math.ceil(left)}분`} 남음`;
  if (sl > t) return `${n} · 끝까지 가는 막차 지남 · 중간까지 ${fmt(sl)}`;
  return `${n} · 막차 지남 · ${D.NB[n] ? "근처 심야버스 있음" : "심야버스도 없음"}`;
}

// 노선·방향마다 { full: 끝까지 가는 마지막 열차, part: 가장 늦은 중간 종착 열차 }
function byDir(D, n) {
  const g = {};
  for (const r of D.trains[n] || []) {           // 늦은 순으로 정렬돼 있음
    const k = r.line + "/" + r.dir, x = (g[k] ||= {});
    if (r.full && !r.branch) x.full ||= r; else x.part ||= r;
  }
  return Object.values(g).sort((a, b) => ((b.full || b.part).t) - ((a.full || a.part).t));
}

// 지도 위 심야버스 이름표
function busTag() {
  const D = S.D, el = $("nbusTag");
  const b = S.selected && stationLast(D, S.selected) <= S.t ? busFor(D, S.selected) : null;
  if (!b || !S.P[b.station]) { el.style.display = "none"; return; }
  const [bx, by] = S.P[b.station];
  el.innerHTML = (b.station === S.selected ? "" : `<small>${b.station}까지 걸어서 · </small>`) + `${b.route.no}` + (b.station === S.selected ? ` <small>· ${b.route.walk_m}m</small>` : "");
  el.style.display = "block";
  const w = el.offsetWidth || 120;
  el.style.left = Math.max(w / 2 + 8, Math.min(S.W - w / 2 - 8, bx + 18)) + "px";
  el.style.top = Math.min(S.H - 54, by + 38) + "px";
}
export { busTag };

// 22:30~01:30 동안 막차가 남은 역 수. 지금 시각에 세로선.
function drawCurve() {
  const cv = $("curve"); if (!cv || !curve.length) return;
  const dpr = window.devicePixelRatio || 1, r = cv.getBoundingClientRect();
  if (!r.width) return;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = r.width, H = r.height, N = Math.max(1, curve[0]);
  const x = i => i / (curve.length - 1) * W, y = v => H - 2 - v / N * (H - 6);
  c.clearRect(0, 0, W, H);
  c.beginPath(); c.moveTo(0, H);
  curve.forEach((v, i) => c.lineTo(x(i), y(v)));
  c.lineTo(W, H); c.closePath();
  if (S.simple) {             // 레이더 보기: 곡선 대신 막차 분포 막대
    drawHist(c, W, H, T0, T1, S.t);
    const xi = (S.t - T0) / (T1 - T0) * W;
    c.strokeStyle = "#e8ecf4"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(xi, 0); c.lineTo(xi, H); c.stroke();
    $("openNow").textContent = `막차 남은 역 ${curve[Math.max(0, Math.min(curve.length - 1, Math.round(S.t - T0)))]} / ${N}`;
    return;
  }
  c.fillStyle = S.simple ? "rgba(232,236,244,.12)" : "rgba(243,184,75,.18)"; c.fill();
  c.beginPath(); curve.forEach((v, i) => (i ? c.lineTo(x(i), y(v)) : c.moveTo(x(i), y(v))));
  c.strokeStyle = S.simple ? "#c9d0de" : "#f3b84b"; c.lineWidth = 1.5; c.stroke();
  const i = Math.max(0, Math.min(curve.length - 1, Math.round(S.t - T0)));
  c.strokeStyle = "#e8ecf4"; c.lineWidth = 1; c.beginPath(); c.moveTo(x(i), 0); c.lineTo(x(i), H); c.stroke();
  $("openNow").textContent = `막차 남은 역 ${curve[i]} / ${N}`;
}
