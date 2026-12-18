// 시작점: 데이터 읽기 → 지도·패널 준비 → 채팅 연결(설정돼 있으면) → 매 프레임 그리기
import { S, $ } from "./util.js?v=20261218174649";
import { loadData, lineOf, todayWeek } from "./data.js?v=20261218174649";
import { initMap, layout, drawMap, stationAt } from "./map.js?v=20261218174649";
import { enqueue, tickBubbles } from "./bubbles.js?v=20261218174649";
import { initPanel, panel, tickPlay, enterNow, exitNow, onLeaveNow, selectStation, previewText } from "./panel.js?v=20261218174649";
import { setupSimple } from "./simple.js?v=20261218174649";
import { checkNear, geoAvailable, RADIUS_M, here, meters } from "./geo.js?v=20261218174649";

const status = msg => { $("chatStatus").textContent = msg; };

// 요일: 오늘 운행일 요일의 시간표로 (토요일 밤 0시 반 = 토요일 시간표)
S.week = todayWeek();
try {
  S.D = await loadData(S.week);
  S.week = S.D.week;            // 토·휴일 파일이 없으면 평일로 돌아옴
} catch (e) {
  $("loadError").hidden = false; $("loadError").textContent = e.message; throw e;
}
$("dataPill").hidden = !S.D.isSample;
{ const u = new URL(location.href); S.radar ? u.searchParams.delete("보기") : u.searchParams.set("보기", "레이더"); $("viewLink").href = u.search || "?"; $("viewLink").textContent = S.radar ? "↩ 전체 보기" : "📡 레이더"; }
initMap($("map"));
if (S.simple) setupSimple();
if (S.radar) (await import("./radar.js?v=20261218174649")).setupRadar();
initPanel();
layout(); panel(); drawMap(0);

$("map").addEventListener("click", e => {
  const r = e.currentTarget.getBoundingClientRect(), n = stationAt(e.clientX - r.left, e.clientY - r.top);
  if (n) selectStation(n);
});
// 마우스 올리면 막차 미리보기 (PC만. 휴대폰은 누르면 그 역이 선택됨)
const tip = $("mapTip");
$("map").addEventListener("pointermove", e => {
  if (e.pointerType !== "mouse") return;
  const r = e.currentTarget.getBoundingClientRect(), n = stationAt(e.clientX - r.left, e.clientY - r.top);
  e.currentTarget.style.cursor = n ? "pointer" : "";
  if (!n) { tip.hidden = true; return; }
  tip.textContent = previewText(n);
  tip.style.left = S.P[n][0] + "px"; tip.style.top = S.P[n][1] + "px"; tip.hidden = false;
});
$("map").addEventListener("pointerleave", () => { tip.hidden = true; });

// ── 지도 위 버튼: 🏘 동네 ──
const press = (id, on) => { const b = $(id); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); };
$("zoneBtn").onclick = () => { S.zone = !S.zone; press("zoneBtn", S.zone); };
// 📍 근처 역: 위치로 가장 가까운 역을 내 역으로. 위치는 거리 계산에만 쓰고 저장·전송하지 않는다.
// 오차(acc)가 작으면(대개 지상) 바로 고르고, 크면(지하·노트북) 다른 후보도 보여 줘서 눌러 바꾸게 한다.
// 한 번 고른 역은 기억되니까(selectStation), 역 안에서 다시 열 때는 위치가 없어도 그 역이 바로 나온다.
const SURE_M = 150, FAR_M = 3000, nearMsg = $("nearPick");
if (!geoAvailable()) $("nearBtn").hidden = true;
const toSearch = msg => { nearMsg.textContent = msg + " 역 이름으로 찾아 주세요."; $("pick").focus(); };
$("nearBtn").onclick = async () => {
  const b = $("nearBtn"); b.textContent = "📍 찾는 중…"; b.disabled = true;
  const p = await here();
  b.textContent = "📍 근처 역"; b.disabled = false;
  if (p.error) return toSearch(p.error === "denied" ? "위치 권한이 꺼져 있어요." : "위치를 못 잡았어요.");
  const d = n => meters(p.lat, p.lon, S.D.ST[n].lat, S.D.ST[n].lon);
  const all = [...S.D.inScope].sort((x, y) => d(x) - d(y)), first = all[0];
  if (d(first) > FAR_M) return toSearch("근처에 지도 안 역이 없어요.");
  const acc = Math.round(p.acc || 0);
  S.me = { lat: p.lat, lon: p.lon, acc };   // "지금 출발하면 탈 수 있나"에 씀 (이 탭 안에서만, 저장 안 함)
  selectStation(first);
  const m = n => `${Math.round(d(n) / 10) * 10}m`;
  // 오차 안에 들어오는 다른 역 = 진짜 가장 가까운 역일 수도 있는 후보 (최대 2개)
  const alts = acc > SURE_M ? all.slice(1).filter(n => d(n) <= d(first) + acc).slice(0, 2) : [];
  nearMsg.innerHTML = `📍 <b>${first}</b> ${m(first)}` + (alts.length
    ? ` · 위치 오차 ${acc}m라 혹시: ${alts.map(n => `<button type="button" class="linkbtn" data-st="${n}">${n}</button>`).join(" ")}`
    : "");
};
nearMsg.onclick = e => { const n = e.target.dataset.st; if (n) { selectStation(n); nearMsg.textContent = `📍 ${n}(으)로 바꿨어요`; } };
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
  try { cfg = await import("./config.js?v=20261218174649"); } catch { cfg = {}; }
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) { status("채팅 설정 전이에요."); return; }
  try {   // 🚇 실시간 열차 버튼: 켜면 지금 모드(실제 시각 + 지금 달리는 열차), 끄면 데모 시계로
    const live = await import("./live.js?v=20261218174649");
    live.initLive(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, on => (on ? enterNow() : exitNow()));
    onLeaveNow(() => live.setLiveOn(false));
  } catch {}
  const { connectChat } = await import("./chat.js?v=20261218174649");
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
if (!S.simple) startChat();   // 레이더 보기: 한마디·접속자·실시간 열차는 첫 화면에서 뺌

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
