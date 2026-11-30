// 오른쪽 내 역 카드, 아래 시간 레일, "열린 역" 곡선.
import { S, $, fmt } from "./util.js?v=202611301727";
import { busFor, lastByDir, nearestOpen, openCount, ratePerMin, stationLast } from "./data.js?v=202611301727";

const T0 = 1350, T1 = 1530;     // 22:30 ~ 01:30
let curve = [];                 // 1분마다 열린 역 수

export function initPanel() {
  const D = S.D, pick = $("pick");
  [...D.inScope].sort((a, b) => a.localeCompare(b, "ko")).forEach(n => {
    const o = document.createElement("option"); o.value = n; o.textContent = n; pick.appendChild(o);
  });
  S.selected = D.inScope.includes("강남") ? "강남" : D.inScope[0];
  pick.value = S.selected;
  pick.onchange = () => { S.selected = pick.value; panel(); };

  curve = Array.from({ length: T1 - T0 + 1 }, (_, i) => openCount(D, T0 + i));
  $("slider").oninput = e => { S.t = +e.target.value; S.speed = 60; setLive(false); panel(); };
  $("play").onclick = () => { if (!S.playing && S.t >= T1) S.t = T0; setPlay(!S.playing); };
  $("nowBtn").onclick = () => {
    const d = new Date(); let m = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; if (m < 360) m += 1440;
    if (m >= 1380 && m <= T1) { S.t = m; S.speed = 1; setLive(true); setPlay(true); }
    else { setLive(false); $("modePill").textContent = "지금은 문 닫음"; }
    panel();
  };
  window.addEventListener("resize", drawCurve);
}

const setLive = live => { const p = $("modePill"); p.className = "pill" + (live ? " live" : ""); p.textContent = live ? "운영 중" : "데모 시계"; };
export const setPlay = on => { S.playing = on; $("play").textContent = on ? "❚❚ 멈춤" : "▶ 재생"; };

export function tickPlay(dt) {
  if (!S.playing) return false;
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
    cd.textContent = String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0") + " 남음";
    cd.classList.toggle("warn", left < 10);
    const per10 = Math.round(ratePerMin(D, n, t) * 10);
    $("ambient").innerHTML = per10 ? `평소 이 시각 이 역에서 10분에 약 <b>${per10.toLocaleString()}명</b>이 타요. <span class="est">(월평균 추정)</span>` : "";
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
