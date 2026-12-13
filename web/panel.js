// 오른쪽 내 역 카드, 아래 시간 레일, "열린 역" 곡선.
import { S, $, fmt } from "./util.js?v=20261208165955";
import { busFor, lastByDir, nearestOpen, openCount, ratePerMin, stationLast } from "./data.js?v=20261208165955";

const T0 = 1350, T1 = 1530;     // 22:30 ~ 01:30
let curve = [];                 // 1분마다 열린 역 수

// 지금 시각 (운행일 기준 분: 새벽 0~6시는 1440 을 더함)
export function realNow() { const d = new Date(); let m = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; if (m < 360) m += 1440; return m; }
// 🚇 지금 모드: 데모 시계를 접어 두고 실제 시각으로. 끄면 보던 데모 시각으로 돌아감.
let demoT = null, leaveNow = () => {};
export const onLeaveNow = f => { leaveNow = f; };
export function enterNow() { demoT = S.t; S.live = true; S.t = realNow(); S.speed = 1; setLive(true); setPlay(true); panel(); }
export function exitNow() { S.live = false; setLive(false); setPlay(false); S.speed = 60; if (demoT !== null) S.t = demoT; demoT = null; panel(); }

export function initPanel() {
  const D = S.D, pick = $("pick");
  [...D.inScope].sort((a, b) => a.localeCompare(b, "ko")).forEach(n => {
    const o = document.createElement("option"); o.value = n; o.textContent = n; pick.appendChild(o);
  });
  S.selected = D.inScope.includes("강남") ? "강남" : D.inScope[0];
  pick.value = S.selected;
  pick.onchange = () => { S.selected = pick.value; panel(); };

  curve = Array.from({ length: T1 - T0 + 1 }, (_, i) => openCount(D, T0 + i));
  // 슬라이더·재생을 만지면 지금 모드에서 나와 데모 시계로 (값을 먼저 읽어야 되돌려지지 않음)
  $("slider").oninput = e => { const v = +e.target.value; if (S.live) leaveNow(); S.t = v; S.speed = 60; panel(); };
  $("play").onclick = () => { if (S.live) leaveNow(); S.speed = 60; if (!S.playing && S.t >= T1) S.t = T0; setPlay(!S.playing); };
  // "지금" = 🚇 실시간 열차와 같은 버튼: 실제 시각 + 지금 달리는 열차
  $("nowBtn").onclick = () => { $("liveBtn").hidden ? (S.live ? exitNow() : enterNow()) : $("liveBtn").click(); };
  window.addEventListener("resize", drawCurve);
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
  const D = S.D, n = S.selected, t = S.t, sl = stationLast(D, n), left = sl - t, cd = $("countdown");
  $("lastT").textContent = "막차 " + fmt(sl);
  // 방향별 마지막 열차 (행선지까지 보여 줘야 "어디까지 가는 막차인지" 안다)
  $("dirs").textContent = lastByDir(D, n).slice(0, 4).map(r => `${r.dest}행 ${fmt(r.t)}`).join(" · ");
  if (left > 0) {
    const sec = Math.floor(left * 60);
    cd.textContent = left >= 60   // 1시간이 넘으면 "7시간 59분 남음", 그 안이면 "09:30 남음"
      ? `${Math.floor(left / 60)}시간 ${Math.floor(left % 60)}분 남음`
      : String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0") + " 남음";
    cd.classList.toggle("warn", left < 10);
    // 승차 데이터는 밤 11시·0시·1시만 있음 → 그 전 시각(지금 모드의 낮 등)엔 "밤 11시엔"으로 밝힘
    const night = t >= 1380, per10 = Math.round(ratePerMin(D, n, Math.max(t, 1380)) * 10);
    $("ambient").innerHTML = per10 ? `${night ? "평소" : "밤 11시엔 평소"} 10분에 <b>${per10.toLocaleString()}명</b> 타요` : "";
  } else {
    cd.textContent = "막차가 떠났어요"; cd.classList.add("warn");
    const alt = nearestOpen(D, n, t), b = busFor(D, n);
    const nos = b ? b.routes.slice(0, 3).map(r => r.no).join(", ") : "";
    const bus = b ? `심야버스 <b>${nos}</b>${b.station === n ? ` · 가장 가까운 정류장 ${b.route.walk_m}m` : ` (${b.station} 근처)`}` : "";
    const open = alt ? `가장 가까운 열린 역: <b>${alt}</b> (막차 ${fmt(stationLast(D, alt))})` : "";
    $("ambient").innerHTML = [bus, open].filter(Boolean).join("<br>") || "남은 열차가 없어요.";
  }
  $("burn").style.width = Math.max(0, Math.min(100, left / (sl - 1380) * 100)) + "%";
  $("clock").textContent = fmt(t);
  $("slider").value = Math.min(T1, Math.max(T0, t));
  busTag();
  drawCurve();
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
  c.fillStyle = "rgba(243,184,75,.18)"; c.fill();
  c.beginPath(); curve.forEach((v, i) => (i ? c.lineTo(x(i), y(v)) : c.moveTo(x(i), y(v))));
  c.strokeStyle = "#f3b84b"; c.lineWidth = 1.5; c.stroke();
  const i = Math.max(0, Math.min(curve.length - 1, Math.round(S.t - T0)));
  c.strokeStyle = "#e8ecf4"; c.lineWidth = 1; c.beginPath(); c.moveTo(x(i), 0); c.lineTo(x(i), H); c.stroke();
  $("openNow").textContent = `막차 남은 역 ${curve[i]} / ${N}`;
}
