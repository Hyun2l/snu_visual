// 레이더 보기(?보기=레이더)와 함께 쓰는 단순한 화면 조각: 왼쪽 위 머리글, 막차 분포 막대, 접힌 카드.
import { S, $, fmt } from "./util.js?v=20261218183544";
import { stationLast, openCount } from "./data.js?v=20261218183544";

const LAMP = "#ffc864";

// 막차 시각 분포: 가운데 80%가 몰린 구간 (10%째 ~ 90%째 역)
export function burst(D) {
  if (D._burst) return D._burst;
  const ts = D.inScope.map(n => stationLast(D, n)).filter(v => v !== null).sort((a, b) => a - b);
  const q = p => ts[Math.min(ts.length - 1, Math.floor(p * ts.length))];
  const a = q(0.1), b = q(0.9);
  const inBand = ts.filter(v => v >= a && v <= b).length;
  return (D._burst = { a, b, ts, min: Math.round(b - a), share: Math.round(inBand / ts.length * 100), total: ts.length, last: ts.at(-1) });
}
const isGap = (D, n) => !D.NB[n] && stationLast(D, n) !== null;
const noBus = (D, t) => D.inScope.filter(n => isGap(D, n) && stationLast(D, n) <= t).length;

// ── 왼쪽 위 큰 글씨: 지금 시각에 맞는 메시지 하나 + 방금 꺼진 역 ──
export function headline() {
  const D = S.D, t = S.t, B = burst(D), open = openCount(D, t), x = noBus(D, t), pct = Math.round((1 - open / B.total) * 100);
  let big, cap, tone = "";
  if (t < B.a) { big = `${open}<small>역</small>`; cap = `모든 역에 아직 막차가 있어요. ▶ 재생을 누르면 <b>${fmt(B.a)}</b>부터 한꺼번에 꺼져요.`; }
  else if (t <= B.b) { big = `${open}<small>역 남음</small>`; cap = `<b>${fmt(B.a)}~${fmt(B.b)}, 단 ${B.min}분</b> 사이에 막차의 ${B.share}%가 끝나요.`; tone = "hot"; }
  else if (open > 0) { big = `${open}<small>역 남음</small>`; cap = `막차의 ${B.share}%가 <b>${B.min}분 사이</b>에 끝났어요. 마지막 열차는 <b>${fmt(B.last)}</b>.`; }
  else { big = `<span class="x">✕</span>${x}<small>역</small>`; cap = `<b>막차가 끝나면 300m 안에 심야버스도 없는 역.</b> ${B.total}역 중 ${Math.round(x / B.total * 100)}%, 여기서 놓치면 걸어서 나와야 해요.`; tone = "red"; }
  // 방금(3분 안) 꺼진 역: 자정 승차가 많은 순으로 3곳
  const just = D.inScope.filter(n => { const sl = stationLast(D, n); return sl !== null && sl <= t && t - sl < 3; })
    .sort((a, b) => ((D.ride[b] || {}).h0 || 0) - ((D.ride[a] || {}).h0 || 0)).slice(0, 3);
  const h = $("headline"); h.className = "headline " + tone;
  h.innerHTML = `<div class="big">${big}</div>`
    + `<div class="meter"><i style="width:${pct}%"></i></div>`
    + `<div class="cap">${cap}</div>`
    + (just.length && open > 0 ? `<div class="just">방금 꺼짐 · ${just.map(n => `<b>${n}</b> ${fmt(stationLast(D, n))}`).join(" · ")}</div>` : "")
    + (open > 0 && x ? `<div class="sub"><span class="x">✕</span> 심야버스도 없는 역 <b>${x}</b>곳</div>` : "");
}

// ── 시간 레일: 막차 시각을 2분 칸 막대로 (몰린 구간이 한눈에 솟아 보이게) ──
export function drawHist(c, W, H, T0, T1, t) {
  const B = burst(S.D), BIN = 2, nb = Math.ceil((T1 - T0) / BIN), cnt = new Array(nb).fill(0);
  for (const v of B.ts) { const i = Math.floor((v - T0) / BIN); if (i >= 0 && i < nb) cnt[i]++; }
  const max = Math.max(...cnt), bw = W / nb, x = v => (v - T0) / (T1 - T0) * W;
  c.fillStyle = "rgba(255,200,100,.07)"; c.fillRect(x(B.a), 0, x(B.b + 0.5) - x(B.a), H);   // 몰린 구간 바탕
  for (let i = 0; i < nb; i++) {
    if (!cnt[i]) continue;
    const s = T0 + i * BIN, h = Math.max(2, cnt[i] / max * (H - 14)), inB = s + BIN > B.a && s <= B.b;
    c.fillStyle = s + BIN <= t ? (inB ? "#6b5530" : "#39425a") : (inB ? LAMP : "#8792aa");   // 지난 칸은 꺼진 색
    c.fillRect(i * bw + 1, H - h, Math.max(1, bw - 2), h);
  }
  c.font = "600 11px " + getComputedStyle(document.body).fontFamily; c.fillStyle = LAMP;
  if (W < 500) c.fillText(`${B.min}분에 ${B.share}%`, 2, 11);   // 휴대폰: 짧게, 왼쪽에
  else c.fillText(`${fmt(B.a)}~${fmt(B.b)} · ${B.min}분에 ${B.share}%`, Math.max(2, x(B.a) - 150), 11);
}

// 카드: 막차·남은 시간만 보이고, 나머지(행선지·걷는 시간·택시비·심야버스)는 "자세히"로 접는다
export function setupSimple() {
  document.body.classList.add("simple");
  const card = $("countdown").parentElement, det = document.createElement("details");
  det.className = "more"; det.innerHTML = "<summary>자세히: 행선지 · 걷는 시간 · 택시비 · 심야버스</summary>";
  for (const id of ["dirs", "later", "walk", "ambient"]) det.appendChild($(id));
  det.appendChild(card.querySelector(".taxi"));
  card.appendChild(det);
}
