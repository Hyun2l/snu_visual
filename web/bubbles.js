// 한마디: 역 위 말풍선 → 작은 열차가 되어 노선을 따라 떠남.
import { S, $, roundRect } from "./util.js?v=20261210103413";
import { lineOf } from "./data.js?v=20261210103413";
import { STALE_MS, nick, pacing } from "./chat-utils.js?v=20261210103413";

const SHRINK = 500, RUN = 2800;

export function enqueue(m) {
  if (!m || S.seen.has(m.id) || !S.D.ST[m.station]) return;
  S.seen.add(m.id); m.queuedAt = Date.now();
  if (m.uid && m.uid === S.myId && !m.replay) {
    // 내가 방금 쓴 한마디는 줄 맨 앞으로. 같은 역에 떠 있는 말풍선은 바로 열차로 보내 자리를 비운다.
    S.queue.unshift(m);
    const now = performance.now();
    for (const a of S.active) if (a.station === m.station && a.phase === "show") a.t0 = now - a.show;
  } else S.queue.push(m);
}

// 노선을 따라 이 역에서 약 160px 앞까지의 경로
function pathFrom(station, lineId) {
  const L = S.D.LINE[lineId], P = S.P;
  if (!L) return [P[station]];
  let i = L.stops.indexOf(station); if (i < 0) return [P[station]];
  const n = L.stops.length, dir = (L.loop || i < n - 1) ? 1 : -1, pts = [P[station]];
  let len = 0;
  for (let s = 0; s < n && len < 160; s++) {
    let j = i + dir; if (L.loop) j = (j + n) % n; if (j < 0 || j >= n) break;
    const a = P[L.stops[i]], b = P[L.stops[j]]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); pts.push(b); i = j;
  }
  return pts;
}
function pointAt(pts, d) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l || i === pts.length - 2) { const q = l ? Math.min(1, d / l) : 0; return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, Math.atan2(b[1] - a[1], b[0] - a[0])]; }
    d -= l;
  }
  return [pts[0][0], pts[0][1], 0];
}
const pathLen = pts => pts.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - pts[i][0], b[1] - pts[i][1]), 0);

function placeBubble(a) {
  const el = a.el, [x, y] = S.P[a.station], w = el.offsetWidth || 160, h = el.offsetHeight || 50;
  el.classList.toggle("below", y - h - 22 < 30);
  const cx = Math.max(w / 2 + 8, Math.min(S.W - w / 2 - 8, x));
  el.style.left = cx + "px"; el.style.top = y + "px";
  el.style.setProperty("--tail", (50 + (x - cx) / w * 100) + "%");
}
export const placeAll = () => S.active.forEach(placeBubble);

function start(m, now, show) {
  const D = S.D, el = document.createElement("div");
  const line = D.LINE[m.line] && !D.LINE[m.line].excluded ? m.line : lineOf(D, m.station);
  const color = (D.LINE[line] || D.LINES[0]).color;
  const mine = m.uid && m.uid === S.myId;
  el.className = "bubble" + (mine ? " me" : "") + (m.sample ? " sample" : "") + (m.verified ? " verified" : "");
  const who = document.createElement("div"); who.className = "who";
  const dot = document.createElement("i"); dot.style.background = color;
  who.append(dot, document.createTextNode(`${m.verified ? "📍 " : ""}${m.station} · ${mine ? "나" : (m.name || nick(m.uid))}`));
  const tx = document.createElement("div"); tx.className = "txt"; tx.textContent = m.text;
  el.append(who, tx); $("bubbles").appendChild(el);
  const a = { m, el, station: m.station, line: D.LINE[line] ? line : null, t0: now, show, phase: "show", path: null, len: 0 };
  S.active.push(a); placeBubble(a);
  requestAnimationFrame(() => el.classList.add("in"));
}

export function tickBubbles(now) {
  // 1분 넘게 기다린 실시간 한마디는 버린다 (발표 때 몰려도 밀리지 않게)
  const cut = Date.now() - STALE_MS;
  S.queue = S.queue.filter(m => m.replay || m.sample || m.queuedAt > cut);
  // 몰리면 빨리 넘기고 동시에 더 많이
  const { show, maxOn } = pacing(S.queue.length);
  for (let i = 0; i < S.queue.length && S.active.filter(a => a.phase === "show").length < maxOn;) {
    if (S.active.some(a => a.station === S.queue[i].station && a.phase === "show")) { i++; continue; }
    start(S.queue.splice(i, 1)[0], now, show);
  }
  for (let i = S.active.length - 1; i >= 0; i--) {
    const a = S.active[i], age = now - a.t0;
    if (a.phase === "show" && age >= a.show) {
      a.phase = "run"; a.el.classList.remove("in"); a.el.classList.add("out");
      a.path = a.line ? pathFrom(a.station, a.line) : [S.P[a.station]]; a.len = pathLen(a.path);
    }
    if (a.phase === "run" && age >= a.show + SHRINK && a.el.parentNode) a.el.remove();
    if (age >= a.show + RUN) { S.active.splice(i, 1); S.passed++; $("passed").textContent = `방금 떠난 한마디 ${S.passed}개`; }
  }
}

export function drawTrains(ctx, now) {
  for (const a of S.active) {
    if (a.phase !== "run" || !a.line) continue;
    const q = Math.min(1, (now - a.t0 - a.show) / RUN), d = q * q * a.len;
    const [x, y, ang] = pointAt(a.path, d), color = S.D.LINE[a.line].color;
    for (let s = 1; s <= 6; s++) {     // 꼬리 불빛
      const [tx, ty] = pointAt(a.path, Math.max(0, d - s * 7));
      ctx.globalAlpha = (1 - q) * 0.4 * (1 - s / 7); ctx.fillStyle = "#f3b84b";
      ctx.beginPath(); ctx.arc(tx, ty, 4 - s * 0.4, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4;
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.shadowColor = color; ctx.shadowBlur = 12;
    ctx.fillStyle = "#eef1f7"; roundRect(ctx, -13, -5.5, 26, 11, 4); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = color; ctx.fillRect(-13, -5.5, 26, 2.5);
    ctx.fillStyle = "#1b2537"; for (const wx of [-9, -3, 3]) ctx.fillRect(wx, -1.5, 4, 4);
    ctx.restore(); ctx.globalAlpha = 1;
  }
}
