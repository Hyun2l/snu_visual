// 지도 그리기: 노선, 역, 승객 점, 심야버스. (말풍선·열차는 bubbles.js)
import { S, hash, roundRect } from "./util.js?v=20261208164511";
import { busFor, ratePerMin, stationLast } from "./data.js?v=20261208164511";
import { drawTrains, placeAll } from "./bubbles.js?v=20261208164511";
import { drawLive } from "./live.js?v=20261208164511";

let cv, ctx, font;
const people = {};          // 역마다 승객 점 30개의 고정 위치
let labels = new Set();     // 이름을 늘 보여 줄 역 (자정 승차 상위)
const KX = Math.cos(37.55 * Math.PI / 180);   // 서울 위도에서 경도 1도는 위도 1도보다 짧다

export function initMap(canvas) {
  cv = canvas; ctx = cv.getContext("2d");
  font = getComputedStyle(document.body).fontFamily;
  const D = S.D;
  for (const n in D.ST) {
    const h = hash(n);
    people[n] = Array.from({ length: 30 }, (_, i) => ({ a: ((h * (i + 3)) % 628) / 100, r: 5 + ((h * (i + 7)) % 13), sp: 0.2 + ((h + i) % 10) / 25 }));
  }
  labels = new Set(Object.keys(D.ride).sort((a, b) => D.ride[b].h0 - D.ride[a].h0).slice(0, 24));
  if (!labels.size) labels = new Set(D.inScope.slice(0, 24));
}

// 위도·경도 → 캔버스 좌표. 모든 역이 들어오게 비율을 맞춘다.
export function layout() {
  const D = S.D, dpr = window.devicePixelRatio || 1, r = cv.getBoundingClientRect();
  S.W = r.width; S.H = r.height;
  cv.width = S.W * dpr; cv.height = S.H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pts = Object.values(D.ST);
  const xs = pts.map(s => s.lon * KX), ys = pts.map(s => s.lat);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  // 지도가 그려질 빈 영역: 위 바·범례 아래, 오른쪽 버튼 왼쪽, 아래 시트 위 (큰 화면은 시트 오른쪽)
  let x0 = 16, y0 = 16, x1 = S.W - 64, y1 = S.H - 16;
  const top = document.querySelector(".legend"), sheet = document.getElementById("sheet");
  if (top) y0 = top.getBoundingClientRect().bottom - r.top + 12;
  if (sheet) { const b = sheet.getBoundingClientRect(); if (b.width > S.W * 0.7) y1 = b.top - r.top - 12; else x0 = b.right - r.left + 16; }
  const s = Math.min((x1 - x0) / (maxX - minX), (y1 - y0) / (maxY - minY));
  const ox = x0 + ((x1 - x0) - (maxX - minX) * s) / 2, oy = y0 + ((y1 - y0) - (maxY - minY) * s) / 2;
  for (const n in D.ST) S.P[n] = [ox + (D.ST[n].lon * KX - minX) * s, oy + (maxY - D.ST[n].lat) * s];
  placeAll();
}

export function stationAt(x, y) {
  let best = null, bd = 16;
  for (const n of S.D.inScope) { const d = Math.hypot(S.P[n][0] - x, S.P[n][1] - y); if (d < bd) { bd = d; best = n; } }
  return best;
}

export function drawMap(now) {
  const D = S.D, P = S.P, t = S.t;
  ctx.clearRect(0, 0, S.W, S.H);
  const hl = new Set(S.active.map(a => a.line));
  const anyHl = hl.size > 0;

  // 노선: 강조 안 된 것 먼저, 강조된 것은 빛나게 위에
  for (const pass of [0, 1]) for (const L of D.LINES) {
    const isHl = hl.has(L.id);
    if ((pass === 1) !== isHl) continue;
    const n = L.stops.length, segs = L.loop ? n : n - 1;
    for (let k = 0; k < segs; k++) {
      const a = P[L.stops[k]], b = P[L.stops[(k + 1) % n]];
      if (!a || !b) continue;
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b);
      if (L.excluded) { ctx.setLineDash([4, 4]); ctx.strokeStyle = "#56607a"; ctx.lineWidth = 2; ctx.globalAlpha = anyHl ? 0.35 : 0.8; }
      else {
        const alive = t < D.seg[L.id][k];
        ctx.setLineDash([]); ctx.strokeStyle = alive ? L.color : "#3a4560";
        if (isHl) { ctx.lineWidth = alive ? 7 : 4; ctx.shadowColor = L.color; ctx.shadowBlur = 16; ctx.globalAlpha = 1; }
        else { ctx.lineWidth = alive ? 4 : 2.5; ctx.globalAlpha = anyHl ? 0.3 : 1; }
      }
      ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
  }

  // 역과 승객 점
  const maxH0 = Math.max(1, ...Object.values(D.ride).map(r => r.h0));
  const names = [];   // 이름을 그릴 역 (아래에서 겹침 확인 후 그림)
  for (const n in D.ST) {
    const [x, y] = P[n], sl = stationLast(D, n);
    if (sl === null) { ctx.fillStyle = "#56607a"; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fill(); continue; }
    const left = sl - t, onHl = anyHl && Object.keys(D.ST[n].lines || {}).some(id => hl.has(id) || [...hl].some(h => h[0] === id));
    const fade = anyHl && !onHl ? 0.35 : 1;
    const rr = S.layers.riders ? 2 + Math.sqrt(((D.ride[n] || {}).h0 || 0) / maxH0) * 6 : 2.8;   // 이용객 층을 켜면 원 크기 = 자정 이용객
    if (left > 0) {
      ctx.globalAlpha = fade; ctx.fillStyle = left < 10 ? "#ff6b5e" : "#e8ecf4";
      ctx.strokeStyle = "#0c1220"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.fill(); ctx.stroke();
    } else { ctx.globalAlpha = fade; ctx.strokeStyle = "#3a4560"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, Math.max(2, rr - 1), 0, 7); ctx.stroke(); }
    ctx.globalAlpha = 1;
    if (n === S.selected) { ctx.strokeStyle = "#f3b84b"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke(); }
    const bubbleHere = S.active.some(a => a.station === n && a.phase === "show");
    if (!bubbleHere && (n === S.selected || labels.has(n))) names.push({ n, x, y, left, fade });
  }
  // 역 이름: 내 역 먼저, 그다음 자정 승차 많은 순. 이미 그린 이름과 겹치면 건너뛴다 (역이 많아도 읽히게).
  const order = [...labels];
  names.sort((a, b) => (b.n === S.selected) - (a.n === S.selected) || order.indexOf(a.n) - order.indexOf(b.n));
  const drawn = [];
  for (const { n, x, y, left, fade } of names) {
    const sel = n === S.selected;
    ctx.font = (sel ? "600 13px " : "12px ") + font;
    const w = ctx.measureText(n).width, box = [x + 6, y - 20, x + 10 + w, y - 3];
    if (!sel && drawn.some(d => box[0] < d[2] && box[2] > d[0] && box[1] < d[3] && box[3] > d[1])) continue;
    drawn.push(box);
    ctx.globalAlpha = fade;
    ctx.fillStyle = left > 0 ? (sel ? "#f3b84b" : "#c9d0de") : "#5b6680";
    ctx.strokeStyle = "#0c1220"; ctx.lineWidth = 3; ctx.lineJoin = "round";   // 글자 뒤 어두운 테두리: 선 위에서도 읽히게
    ctx.strokeText(n, x + 8, y - 7);
    ctx.fillText(n, x + 8, y - 7); ctx.globalAlpha = 1;
  }
  drawBuses(now);
  drawLive(ctx, now);
  drawTrains(ctx, now);
}

// ── 심야버스: 막차가 끊긴 역 옆에 작은 버스, 내 역은 크게 ──
function drawBuses(now) {
  const D = S.D, P = S.P, t = S.t;
  // 막차 끊긴 역 중 300m 안에 N버스가 있는 곳: 작은 노란 점 (역이 많아서 버스 그림은 내 역에만)
  ctx.fillStyle = "#ffcf5c"; ctx.globalAlpha = 0.9;
  if (S.layers.bus) for (const n in D.NB) if (n !== S.selected && stationLast(D, n) !== null && stationLast(D, n) <= t) { ctx.beginPath(); ctx.arc(P[n][0] + 6, P[n][1] + 6, 2.6, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  if (!S.selected || stationLast(D, S.selected) > t) return;
  const b = busFor(D, S.selected); if (!b) return;
  const [sx, sy] = P[S.selected], [bx, by] = P[b.station];
  if (b.station !== S.selected) {
    ctx.setLineDash([3, 5]); ctx.strokeStyle = "#ffcf5c"; ctx.lineWidth = 2; ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(bx + 18, by + 18); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  drawBus(bx + 18, by + 18, 1.7, now, 1, true);
}

function drawBus(x, y, s, now, alpha, glow) {
  const bob = now ? Math.sin(now / 280) * 1.2 : 0, blink = now && now % 3600 < 130;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y + bob); ctx.scale(s, s);
  if (glow) { ctx.shadowColor = "#ffcf5c"; ctx.shadowBlur = 18; }
  ctx.fillStyle = "#ff6b5e"; roundRect(ctx, -4, -12, 8, 5, 2); ctx.fill();          // N 표지
  ctx.fillStyle = "#ffcf5c"; roundRect(ctx, -11, -8, 22, 14, 5); ctx.fill();        // 몸통
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#fff"; ctx.font = "700 4.5px " + font; ctx.textAlign = "center"; ctx.fillText("N", 0, -8.3); ctx.textAlign = "start";
  ctx.fillStyle = "#1b2537"; roundRect(ctx, -9, -6, 18, 6, 2.5); ctx.fill();        // 앞유리
  for (const ex of [-4.5, 4.5]) {                                                    // 눈
    if (blink) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(ex - 2, -3); ctx.lineTo(ex + 2, -3); ctx.stroke(); }
    else { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ex, -3, 2.2, 0, 7); ctx.fill(); ctx.fillStyle = "#1b2537"; ctx.beginPath(); ctx.arc(ex + 0.5, -2.7, 1.1, 0, 7); ctx.fill(); }
  }
  ctx.fillStyle = "#ff8fa0"; ctx.globalAlpha = alpha * 0.7;                            // 볼
  for (const cx of [-7.5, 7.5]) { ctx.beginPath(); ctx.arc(cx, 2.3, 1.5, 0, 7); ctx.fill(); }
  ctx.globalAlpha = alpha; ctx.strokeStyle = "#1b2537"; ctx.lineWidth = 0.9;           // 웃는 입
  ctx.beginPath(); ctx.arc(0, 1.2, 2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.fillStyle = "#1b2537"; for (const wx of [-6, 6]) { ctx.beginPath(); ctx.arc(wx, 6.5, 2.4, 0, 7); ctx.fill(); }  // 바퀴
  ctx.restore(); ctx.globalAlpha = 1;
}
