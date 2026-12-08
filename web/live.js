// 🚇 실시간 열차: 지금 실제로 달리는 지하철 위치 (막차는 빛나게).
// 데이터는 Supabase Edge Function "live-trains" 가 서울시 실시간 API 를 대신 불러 준다 (키는 서버에만).
// 시간 슬라이더(데모 시계)와는 별개로, 버튼을 켜면 "지금 이 순간" 열차가 겹쳐 보인다.
import { S, $ } from "./util.js?v=20261208164511";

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

// 버튼은 아이콘만. 운행 수 같은 글은 지도 위 범례 줄에 한 칸으로 (onChange 로 넘김)
let onChange = () => {};
function label() {
  const b = $("liveBtn");
  b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
  if (!on) return onChange(null);
  if (failedOnce && !updated) return onChange("실시간 연결 안 됨");
  if (!updated) return onChange("실시간 불러오는 중…");
  const last = trains.filter(t => t.last).length;
  const hm = updated.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
  onChange(`지금 운행 ${trains.length}대 · 막차 ${last}대 · ${hm}`);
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

export function initLive(url, key, cb) {
  if (cb) onChange = cb;
  endpoint = new URL(url).origin + "/functions/v1/live-trains";
  apikey = key;
  const b = $("liveBtn");
  b.hidden = false;
  b.onclick = () => {
    on = !on;
    clearInterval(timer);
    if (on) { refresh(); timer = setInterval(refresh, POLL_MS); } else { trains = []; }
    label();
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
    if (t.last) {
      const r = 6 + (now ? Math.sin(now / 260) * 1.5 : 0);
      ctx.save(); ctx.shadowColor = "#f3b84b"; ctx.shadowBlur = 16;
      ctx.fillStyle = "#f3b84b"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore();
      ctx.fillStyle = "#0c1220"; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = color; ctx.strokeStyle = "#0c1220"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 7); ctx.fill(); ctx.stroke();
    }
  }
}
