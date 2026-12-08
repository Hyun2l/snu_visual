// 시작점: 데이터 읽기 → 지도·시트 준비 → 채팅·접속자·실시간 연결(설정돼 있으면) → 매 프레임 그리기
import { S, $ } from "./util.js?v=20261208164511";
import { loadData, lineOf } from "./data.js?v=20261208164511";
import { initMap, layout, drawMap, stationAt } from "./map.js?v=20261208164511";
import { enqueue, tickBubbles } from "./bubbles.js?v=20261208164511";
import { initPanel, panel, tickPlay } from "./panel.js?v=20261208164511";
import { checkNear, geoAvailable, RADIUS_M } from "./geo.js?v=20261208164511";

const status = msg => { $("chatStatus").textContent = msg; };

try {
  S.D = await loadData();
} catch (e) {
  $("loadError").hidden = false; $("loadError").textContent = e.message; throw e;
}
$("dataPill").hidden = !S.D.isSample;
initMap($("map"));
initPanel();
layout(); panel(); drawMap(0);

$("map").addEventListener("click", e => {
  const r = e.currentTarget.getBoundingClientRect(), n = stationAt(e.clientX - r.left, e.clientY - r.top);
  if (n) { S.selected = n; $("pick").value = n; panel(); }
});
window.addEventListener("resize", () => { layout(); panel(); drawMap(0); });
// 시트 높이가 바뀌면 (입장 칸이 나타나거나 접을 때) 지도를 빈 영역에 다시 맞춤
new ResizeObserver(() => { layout(); drawMap(0); }).observe($("sheet"));

// ── 범례: 켜진 층에 맞춰 한 줄 ──
let liveInfo = null;
function legend() {
  const items = ["흐린 선 = 막차 지난 구간"];
  if (S.layers.riders) items.push("● 크기 = 자정 이용객");
  if (S.layers.bus) items.push("노란 점 = 근처 심야버스");
  if (liveInfo) items.push(liveInfo);
  $("legend").replaceChildren(...items.map(t => Object.assign(document.createElement("span"), { textContent: t })));
}
// ── 오른쪽 층 버튼: 이용객, 심야버스 (실시간은 live.js) ──
for (const [id, key] of [["layRiders", "riders"], ["layBus", "bus"]]) {
  $(id).onclick = () => {
    S.layers[key] = !S.layers[key];
    $(id).classList.toggle("on", S.layers[key]); $(id).setAttribute("aria-pressed", String(S.layers[key]));
    legend();
  };
}
legend();

// ── 📍 현장 인증 버튼 (이 브라우저에만 기억) ──
let geoOn = false;
const geoBtn = $("geoBtn");
const showGeo = () => { geoBtn.classList.toggle("on", geoOn); geoBtn.setAttribute("aria-pressed", String(geoOn)); };
if (!geoAvailable()) geoBtn.hidden = true;
try { geoOn = localStorage.getItem("geo") === "1"; } catch {}
showGeo();
geoBtn.onclick = () => { geoOn = !geoOn; showGeo(); try { localStorage.setItem("geo", geoOn ? "1" : "0"); } catch {} status(geoOn ? "역 근처에서 보내면 📍가 붙어요" : ""); };

async function verifyHere() {
  if (!geoOn) return { verified: false, note: "" };
  status("위치 확인 중…");
  const r = await checkNear(S.D.ST[S.selected]);
  if (r.error === "denied") { geoOn = false; showGeo(); return { verified: false, note: "위치 권한이 꺼져 있어서 📍 없이 보냈어요" }; }
  if (r.error) return { verified: false, note: "위치를 못 잡아서 📍 없이 보냈어요" };
  if (r.near) return { verified: true, note: `📍 ${S.selected} ${r.dist}m, 현장 인증됐어요` };
  const km = r.dist >= 1000 ? (r.dist / 1000).toFixed(1) + "km" : r.dist + "m";
  return { verified: false, note: `${S.selected}에서 ${km} 떨어져 있어서 📍 없이 보냈어요` };
}

const setWritable = on => {
  for (const el of [$("msgInput"), $("sendBtn"), $("writeBtn"), ...document.querySelectorAll("[data-preset]")]) el.disabled = !on;
};
setWritable(false);
$("writeBtn").onclick = () => { const f = $("sendForm"); f.hidden = !f.hidden; if (!f.hidden) $("msgInput").focus(); };

async function startChat() {
  let cfg;
  try { cfg = await import("./config.js?v=20261208164511"); } catch { cfg = {}; }
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) { status("채팅 설정 전이에요"); return; }
  try { (await import("./live.js?v=20261208164511")).initLive(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, info => { liveInfo = info; legend(); }); } catch {}
  const { connectChat } = await import("./chat.js?v=20261208164511");
  const TEXT = { connecting: "연결 중…", need_code: "이름과 입장 코드를 넣어 주세요", live: "", offline: "연결이 끊겼어요. 새로고침해 주세요" };
  const REASON = { need_name: "이름을 먼저 적어 주세요", rate_limited: "3초에 한 번 띄울 수 있어요", invalid: "60자 안으로 써 주세요", not_member: "입장 코드를 먼저 넣어 주세요", empty: "", error: "띄우지 못했어요. 잠시 뒤 다시 해 주세요" };
  let chat;
  try {
    chat = await connectChat({
      url: cfg.SUPABASE_URL, anonKey: cfg.SUPABASE_ANON_KEY,
      onMessage: (m, { replay }) => enqueue(Object.assign(m, { replay })),
      onStatus: s => status(TEXT[s] ?? ""),
      onPresence: n => { $("online").hidden = false; $("onlineN").textContent = `${n}명`; },
    });
  } catch { status("채팅에 연결하지 못했어요. 새로고침해 주세요"); return; }
  S.myId = chat.uid;
  // 이름: 내부용이라 실명. 입장할 때 받고, 아래 "이름 · 바꾸기"로 고칠 수 있다.
  const showName = () => {
    const b = $("meName"); b.hidden = !chat.myName;
    b.textContent = chat.myName ? `${chat.myName} · 바꾸기` : "";
    $("nameForm").hidden = !!chat.myName;
    setWritable(!!chat.myName);                 // 이름이 있어야 쓸 수 있다
    if (!chat.myName) status("이름을 먼저 적어 주세요");
  };
  const ready = () => { $("joinForm").hidden = true; showName(); };
  if (chat.isMember) ready(); else $("joinForm").hidden = false;
  $("joinForm").onsubmit = async e => {
    e.preventDefault();
    const name = $("joinName").value.trim();
    if (!name) { status("이름을 적어 주세요"); $("joinName").focus(); return; }
    if (await chat.join($("joinCode").value, name)) { ready(); if (chat.myName) status(`${chat.myName} 님, 어서 오세요`); } else status("코드가 맞지 않아요");
  };
  $("nameForm").onsubmit = async e => {
    e.preventDefault();
    if (await chat.setName($("nameInput").value)) { showName(); status(`${chat.myName} 님으로 보여요`); }
    else status("이름을 저장하지 못했어요. 잠시 뒤 다시 해 주세요");
  };
  $("meName").onclick = () => { $("nameInput").value = chat.myName || ""; $("nameForm").hidden = false; $("nameInput").focus(); };
  const send = async (text, kind) => {
    const v = await verifyHere();
    const r = await chat.send({ text, kind, station: S.selected, line: lineOf(S.D, S.selected), verified: v.verified });
    if (r.ok) { if (kind === "text") { $("msgInput").value = ""; $("sendForm").hidden = true; } status(v.note); }
    else {
      status((REASON[r.reason] || REASON.error) + (r.reason === "error" && r.detail ? ` (${r.detail.slice(0, 50)})` : ""));
      if (r.reason === "need_name") { chat.myName = null; showName(); }
    }
  };
  $("sendForm").onsubmit = e => { e.preventDefault(); send($("msgInput").value, "text"); };
  document.querySelectorAll("[data-preset]").forEach(b => (b.onclick = () => send(b.dataset.preset, "preset")));
}
startChat();

// ── 매 프레임 ──
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let prev = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  if (tickPlay(dt)) { acc += dt; if (acc > 0.2) { acc = 0; panel(); } }
  tickBubbles(now);
  drawMap(reduce ? 0 : now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
