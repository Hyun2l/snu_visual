// 아래 시트(내 역·방면별 시간·시간 조절)와 위 시계 버튼.
import { S, $, fmt } from "./util.js?v=20261208164511";
import { busFor, lastByDir, nearestOpen, ratePerMin, stationLast } from "./data.js?v=20261208164511";

const T0 = 1350, T1 = 1530;     // 22:30 ~ 01:30
const INTRO = { from: 1470, to: 1490, speed: 150 };   // 첫 방문: 00:30 → 00:50 을 8초 동안 한 번 보여 줌 (절반쯤 끝난 장면에서 멈춤)

export function toast(msg) {
  const el = $("toast"); el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2200);
}

export function initPanel() {
  const D = S.D, pick = $("pick");
  [...D.inScope].sort((a, b) => a.localeCompare(b, "ko")).forEach(n => {
    const o = document.createElement("option"); o.value = n; o.textContent = n; pick.appendChild(o);
  });
  S.selected = D.inScope.includes("강남") ? "강남" : D.inScope[0];
  pick.value = S.selected;
  pick.onchange = () => { S.selected = pick.value; panel(); };

  const stopIntro = () => { S.stopAt = null; };
  $("slider").oninput = e => { stopIntro(); S.t = +e.target.value; S.speed = 60; setLive(false); panel(); };
  $("play").onclick = () => { stopIntro(); S.speed = 60; if (!S.playing && S.t >= T1) S.t = T0; setPlay(!S.playing); };
  $("clockBtn").onclick = () => {
    stopIntro();
    const d = new Date(); let m = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; if (m < 360) m += 1440;
    if (m >= 1380 && m <= T1) { S.t = m; S.speed = 1; setLive(true); setPlay(true); toast("지금 시각으로 맞췄어요"); }
    else { setLive(false); toast("지금은 운행 시간이 아니에요 (23:00~01:30)"); }
    panel();
  };
  // 휴대폰: 손잡이를 누르면 시트를 접고 펼침 → 지도 크기도 다시 맞춤
  $("grab").onclick = () => { $("sheet").classList.toggle("collapsed"); window.dispatchEvent(new Event("resize")); };

  // 첫 방문이면 막차가 끝나는 30분을 한 번 보여 준다 (설명 문장 대신)
  let seen = false;
  try { seen = localStorage.getItem("introSeen") === "1"; localStorage.setItem("introSeen", "1"); } catch {}
  if (!seen) { S.t = INTRO.from; S.speed = INTRO.speed; S.stopAt = INTRO.to; setPlay(true); }
}

const setLive = live => { $("clockBtn").classList.toggle("live", live); };
export const setPlay = on => {
  S.playing = on;
  $("playIcon").innerHTML = on ? '<path d="M1 0h3v12H1zM6 0h3v12H6z"/>' : '<path d="M1 0l9 6-9 6z"/>';
  $("play").setAttribute("aria-label", on ? "멈춤" : "재생");
};

export function tickPlay(dt) {
  if (!S.playing) return false;
  S.t += dt * S.speed / 60;
  if (S.stopAt && S.t >= S.stopAt) { S.t = S.stopAt; S.stopAt = null; S.speed = 60; setPlay(false); }
  if (S.t > T1) { S.t = T1; setPlay(false); }
  return true;
}

export function panel() {
  const D = S.D, n = S.selected, t = S.t, sl = stationLast(D, n), left = sl - t, cd = $("countdown");
  $("side").innerHTML = `막차 <b>${fmt(sl)}</b>`;
  if (left > 0) {
    $("cap").textContent = `${n} 막차까지`;
    cd.className = "big" + (left < 10 ? " hot" : "");
    cd.innerHTML = left >= 1 ? `${Math.floor(left)}<small>분</small>` : "곧 출발";
    const per10 = Math.round(ratePerMin(D, n, t) * 10);
    $("ambient").innerHTML = per10 ? `평소 10분에 <b>${per10.toLocaleString()}명</b> 타요` : "";
  } else {
    $("cap").textContent = n;
    cd.className = "big gone"; cd.textContent = "막차가 떠났어요";
    const alt = nearestOpen(D, n, t), b = busFor(D, n);
    const nos = b ? b.routes.slice(0, 3).map(r => r.no).join(", ") : "";
    const bus = b ? `심야버스 <b>${nos}</b>${b.station === n ? ` · 정류장 ${b.route.walk_m}m` : ` · ${b.station} 근처`}` : "";
    const open = alt ? `열려 있는 가까운 역 <b>${alt}</b> · 막차 ${fmt(stationLast(D, alt))}` : "";
    $("ambient").innerHTML = [bus, open].filter(Boolean).join("<br>") || "남은 열차가 없어요";
  }
  // 방면별 마지막 열차 2개: 행선지마다 막차가 달라서 꼭 보여 줘야 함
  $("dirs").innerHTML = lastByDir(D, n).slice(0, 2).map(r => {
    const m = r.t - t, cls = m <= 0 ? "done" : m < 5 ? "hot" : "";
    const val = m <= 0 ? "운행 끝" : m < 1 ? "곧 출발" : `${Math.floor(m)}분`;
    return `<div class="dir ${cls}"><span>${r.dest}행 · ${fmt(r.t)}</span><b>${val}</b></div>`;
  }).join("");
  const hm = fmt(t);
  $("clockBtn").textContent = hm; $("clockT").textContent = hm;
  $("slider").value = Math.min(T1, Math.max(T0, t));
  busTag();
}

// 지도 위 심야버스 이름표 (내 역 막차가 끝난 뒤)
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
