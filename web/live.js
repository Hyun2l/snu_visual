// 🚇 실시간 열차: 지금 실제로 달리는 지하철 위치 (막차는 빛나게).
// 데이터는 Supabase Edge Function "live-trains" 가 서울시 실시간 API 를 대신 불러 준다 (키는 서버에만).
// 시간 슬라이더(데모 시계)와는 별개로, 버튼을 켜면 "지금 이 순간" 열차가 겹쳐 보인다.
import { S, $, roundRect } from "./util.js?v=20261208165904";

const POLL_MS = 60_000;                 // 서버도 60초 캐시라 더 자주 불러도 같은 값
const ALIAS = { "서울": "서울역", "뚝섬유원지": "자양", "성수지선": "성수" };   // 실시간 API 역 이름 → 우리 역 이름

let endpoint = null, apikey = null;
let on = false, timer = null;
let trains = [], updated = null, failedOnce = false;

const stationOf = name => {
  const n = String(name || "").replace(/\(.*?\)/g, "").trim();
  const m = ALIAS[n] || n;
  return S.D.ST[m] ? m : S.D.ST[m + "역"] ? m + "역" : null;
};

function label() {
  const b = $("liveBtn");
  if (!on) { b.textContent = "🚇 실시간 열차"; b.classList.remove("on"); return; }
  b.classList.add("on");
  if (failedOnce && !updated) { b.textContent = "🚇 실시간 연결 안 됨"; return; }
  if (!updated) { b.textContent = "🚇 불러오는 중…"; return; }
  const last = trains.filter(t => t.last).length;
  const hm = updated.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
  b.textContent = `🚇 운행 ${trains.length} · 막차 ${last} · ${hm}`;
}

async function refresh() {
  if (!on || document.visibilityState !== "visible") return;
  try {
    const r = await fetch(endpoint, { headers: { apikey } });
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    trains = (d.trains || []).map(t => ({ ...t, station: stationOf(t.st) })).filter(t => t.station);
    updated = new Date(d.updated || Date.now());
  } catch { failedOnce = true; }
  label();
}

let onToggle = () => {};
export function setLiveOn(v) { if (on !== v) $("liveBtn").click(); }
export function initLive(url, key, toggle) {
  if (toggle) onToggle = toggle;
  endpoint = new URL(url).origin + "/functions/v1/live-trains";
  apikey = key;
  const b = $("liveBtn");
  b.hidden = false;
  b.onclick = () => {
    on = !on;
    clearInterval(timer);
    if (on) { refresh(); timer = setInterval(refresh, POLL_MS); } else { trains = []; }
    label();
    onToggle(on);   // 켜면 지금 모드(실제 시각), 끄면 데모 시계로
  };
  document.addEventListener("visibilitychange", () => { if (on && document.visibilityState === "visible") refresh(); });
  label();
}

// 지도 위에 그리기: 노선 색 점, 막차는 노랗게 빛나며 숨쉬듯 커졌다 작아짐.
// 같은 역의 반대 방향 열차가 겹치지 않게 방향별로 살짝 비켜 그린다.
export function drawLive(ctx, now) {
  if (!on || !trains.length) return;
  for (const t of trains) {
    const p = S.P[t.station]; if (!p) continue;
    const off = t.dir === "0" ? -5 : 5, x = p[0] + off, y = p[1] - off * 0.6;
    const color = (S.D.LINE[t.line] || {}).color || "#e8ecf4";
    ctx.save(); ctx.translate(x, y);
    if (t.last) {   // 막차: 노랗게 빛나며 숨쉬듯
      ctx.shadowColor = "#f3b84b"; ctx.shadowBlur = 14 + (now ? Math.sin(now / 260) * 6 : 0);
      ctx.fillStyle = "#f3b84b"; roundRect(ctx, -8, -5, 16, 10, 3); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = "#0c1220"; ctx.fillRect(-5, -2, 3, 3); ctx.fillRect(-1, -2, 3, 3); ctx.fillRect(3, -2, 2, 3);
    } else {        // 일반 열차: 노선색 작은 열차, 흰 테두리로 역 점과 구분
      ctx.fillStyle = color; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.4;
      roundRect(ctx, -6, -4, 12, 8, 2.5); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
}
