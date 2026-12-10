// 시작점: 데이터 읽기 → 지도·패널 준비 → 채팅 연결(설정돼 있으면) → 매 프레임 그리기
import { S, $ } from "./util.js?v=20261210103413";
import { loadData, lineOf, todayWeek, WEEK_NAME } from "./data.js?v=20261210103413";
import { initMap, layout, drawMap, stationAt } from "./map.js?v=20261210103413";
import { enqueue, tickBubbles } from "./bubbles.js?v=20261210103413";
import { initPanel, panel, tickPlay, enterNow, exitNow, onLeaveNow, selectStation, refreshData } from "./panel.js?v=20261210103413";
import { checkNear, geoAvailable, RADIUS_M, here, meters } from "./geo.js?v=20261210103413";

const status = msg => { $("chatStatus").textContent = msg; };

// 요일: 주소의 ?요일=토요일 → 없으면 오늘 운행일 요일 (토요일 밤 0시 반 = 토요일 시간표)
const WEEK_OF = Object.fromEntries(Object.entries(WEEK_NAME).flatMap(([k, v]) => [[v, k], [v[0], k]]));
S.week = WEEK_OF[new URLSearchParams(location.search).get("요일")] || todayWeek();
try {
  S.D = await loadData(S.week);
  S.week = S.D.week;            // 토·휴일 파일이 없으면 평일로 돌아옴
} catch (e) {
  $("loadError").hidden = false; $("loadError").textContent = e.message; throw e;
}
$("dataPill").hidden = !S.D.isSample;
initMap($("map"));
initPanel();
layout(); panel(); drawMap(0);

$("map").addEventListener("click", e => {
  const r = e.currentTarget.getBoundingClientRect(), n = stationAt(e.clientX - r.left, e.clientY - r.top);
  if (n) selectStation(n);
});

// ── 지도 위 버튼: 🏘 동네 · 📍 내 주변 · 🔥 막차 뒤 타는 역 ──
const press = (id, on) => { const b = $(id); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); };
$("zoneBtn").onclick = () => { S.zone = !S.zone; press("zoneBtn", S.zone); };
// 요일 바꾸기: 그 요일 막차·첫차로 다시 계산. 주소에도 남겨서 링크로 공유 가능
const weekPick = $("weekPick");
weekPick.value = S.week;
weekPick.onchange = async () => {
  S.D = await loadData(weekPick.value); S.week = weekPick.value = S.D.week;
  const u = new URL(location.href); u.searchParams.set("요일", WEEK_NAME[S.week]); history.replaceState(null, "", u);
  refreshData(); layout(); panel(); drawMap(0);
};
// 🚇 갈 수 있는 역: 지금 내 역에서 환승 없이 갈 수 있는 역만 밝게 (📍 내 주변과는 하나만 켜짐)
$("reachBtn").onclick = () => {
  S.reach = !S.reach; press("reachBtn", S.reach);
  if (S.reach && S.near) { S.near = null; press("nearBtn", false); }
  panel();
};
$("strandBtn").onclick = () => { S.strand = !S.strand; press("strandBtn", S.strand); $("strandCard").hidden = !S.strand; };
// 내 주변: 위치를 한 번 받아 반경 1.5km 안 역과 그 역을 지나는 노선만 밝게. 위치는 저장·전송하지 않는다.
const NEAR_M = 1500;
if (!geoAvailable()) $("nearBtn").hidden = true;
$("nearBtn").onclick = async () => {
  if (S.near) { S.near = null; press("nearBtn", false); return; }
  $("nearBtn").textContent = "📍 찾는 중…";
  const p = await here();
  $("nearBtn").textContent = "📍 내 주변";
  if (p.error) { status(p.error === "denied" ? "위치 권한이 꺼져 있어요." : "위치를 못 잡았어요. 잠시 뒤 다시 눌러 주세요."); return; }
  const d = n => meters(p.lat, p.lon, S.D.ST[n].lat, S.D.ST[n].lon);
  const near = S.D.inScope.filter(n => d(n) <= NEAR_M);
  if (!near.length) { status(`반경 ${NEAR_M / 1000}km 안에 역이 없어요.`); return; }
  S.near = new Set(near); press("nearBtn", true);
  if (S.reach) { S.reach = false; press("reachBtn", false); }
  selectStation(near.sort((a, b) => d(a) - d(b))[0]);   // 가장 가까운 역을 내 역으로
};
window.addEventListener("resize", () => { layout(); panel(); drawMap(0); });

// ── 채팅: web/config.js 에 Supabase 주소가 있으면 연결, 없으면 예시만 ──
// 📍 현장 인증 스위치 (이 브라우저에만 기억)
const geoToggle = $("geoToggle");
if (!geoAvailable()) $("geoRow").hidden = true;
try { geoToggle.checked = localStorage.getItem("geo") === "1"; } catch {}
geoToggle.onchange = () => { try { localStorage.setItem("geo", geoToggle.checked ? "1" : "0"); } catch {} };

async function verifyHere() {
  if (!geoToggle.checked) return { verified: false, note: "" };
  status("위치 확인 중…");
  const r = await checkNear(S.D.ST[S.selected]);
  if (r.error === "denied") { geoToggle.checked = false; return { verified: false, note: "위치 권한이 꺼져 있어서 배지 없이 보냈어요." }; }
  if (r.error) return { verified: false, note: "위치를 못 잡아서 배지 없이 보냈어요. (지하는 잘 안 잡혀요)" };
  if (r.near) return { verified: true, note: `📍 ${S.selected}에서 ${r.dist}m, 현장 인증!` };
  const km = r.dist >= 1000 ? (r.dist / 1000).toFixed(1) + "km" : r.dist + "m";
  return { verified: false, note: `${S.selected}에서 ${km} 떨어져 있어서 배지 없이 보냈어요. (${RADIUS_M}m 안이면 📍)` };
}

const setWritable = on => { $("msgInput").disabled = !on; $("sendBtn").disabled = !on; document.querySelectorAll("[data-preset]").forEach(b => (b.disabled = !on)); };
setWritable(false);

async function startChat() {
  let cfg;
  try { cfg = await import("./config.js?v=20261210103413"); } catch { cfg = {}; }
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) { status("채팅 설정 전이에요."); return; }
  try {   // 🚇 실시간 열차 버튼: 켜면 지금 모드(실제 시각 + 지금 달리는 열차), 끄면 데모 시계로
    const live = await import("./live.js?v=20261210103413");
    live.initLive(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, on => (on ? enterNow() : exitNow()));
    onLeaveNow(() => live.setLiveOn(false));
  } catch {}
  const { connectChat } = await import("./chat.js?v=20261210103413");
  const TEXT = { connecting: "연결 중…", need_code: "입장 코드를 넣어 주세요.", live: "ABS 14기끼리만 보는 대합실이에요.", offline: "연결이 끊겼어요. 새로고침해 주세요." };
  const REASON = { need_name: "이름을 먼저 적어 주세요.", rate_limited: "천천히요. 3초에 한 번 띄울 수 있어요.", invalid: "60자 안으로 써 주세요.", not_member: "입장 코드를 먼저 넣어 주세요.", empty: "", error: "띄우지 못했어요. 잠시 뒤 다시 시도해 주세요." };
  let chat;
  try {
    chat = await connectChat({
      url: cfg.SUPABASE_URL, anonKey: cfg.SUPABASE_ANON_KEY,
      onMessage: (m, { replay }) => enqueue(Object.assign(m, { replay })),
      onStatus: s => status(TEXT[s] || ""),
      onPresence: n => { $("online").hidden = false; $("onlineN").textContent = `${n}명 접속 중`; },
    });
  } catch { status("채팅에 연결하지 못했어요. 새로고침해 주세요."); return; }
  S.myId = chat.uid;
  // 이름: 내부용이라 실명. 입장할 때 받고, 위 "이름 바꾸기"로 고칠 수 있다.
  const showName = () => {
    const b = $("meName"); b.hidden = !chat.myName;
    b.textContent = chat.myName ? `${chat.myName} · 바꾸기` : "";
    $("nameForm").hidden = !!chat.myName;
    setWritable(!!chat.myName);                 // 이름이 있어야 쓸 수 있다
    if (!chat.myName) { status("이름(실명)을 먼저 적어 주세요."); $("nameInput").focus(); }
  };
  const ready = () => { $("joinForm").hidden = true; showName(); };
  if (chat.isMember) ready(); else $("joinForm").hidden = false;
  $("joinForm").onsubmit = async e => {
    e.preventDefault();
    const name = $("joinName").value.trim();
    if (!name) { status("이름을 적어 주세요. (ABS 14기 내부용)"); $("joinName").focus(); return; }
    if (await chat.join($("joinCode").value, name)) { ready(); if (chat.myName) status(`${chat.myName} 님, 어서 오세요.`); } else status("코드가 맞지 않아요.");
  };
  $("nameForm").onsubmit = async e => {
    e.preventDefault();
    if (await chat.setName($("nameInput").value)) { showName(); status(`${chat.myName} 님으로 보여요.`); }
    else status("이름을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.");
  };
  $("meName").onclick = () => { $("nameInput").value = chat.myName || ""; $("nameForm").hidden = false; $("nameInput").focus(); };
  const send = async (text, kind) => {
    const v = await verifyHere();
    const r = await chat.send({ text, kind, station: S.selected, line: lineOf(S.D, S.selected), verified: v.verified });
    if (r.ok) { if (kind === "text") $("msgInput").value = ""; status(v.note || TEXT.live); }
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
