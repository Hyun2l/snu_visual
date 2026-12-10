// 막차 대합실 채팅 — Supabase 실시간 연결.
// 화면(말풍선)은 map.js 쪽이 그린다. 이 파일은 "메시지가 들어오고 나가는 것"만 맡는다.
//
//   import { connectChat, pacing, clean } from "./chat.js?v=20261210094050";
//   const chat = await connectChat({ url, anonKey, onMessage, onStatus });
//   if (!chat.isMember) await chat.join("입장코드");
//   await chat.send({ text: "탔어요", kind: "preset", station: "강남", line: "2" });

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";

import { MAX_LEN, REPLAY_MS, REPLAY_MAX, clean } from "./chat-utils.js?v=20261210094050";
export { MAX_LEN, REPLAY_MS, REPLAY_MAX, STALE_MS, clean, pacing, nick } from "./chat-utils.js?v=20261210094050";

// DB 행 → 화면에서 쓰는 모양
const toMsg = r => ({
  id: r.id, uid: r.uid, station: r.station, line: r.line,
  kind: r.kind, text: r.text, at: Date.parse(r.created_at), verified: !!r.verified, name: r.name || null,
});

// 에러 → 짧은 코드 (화면 문구는 쓰는 쪽에서)
function code(err) {
  const m = (err && (err.message || "")) + "";
  if (m.includes("rate_limited")) return "rate_limited";
  if (m.includes("name_required")) return "need_name";
  if (err && err.code === "23514") return "invalid";       // 길이·형식
  if (err && err.code === "42501") return "not_member";    // RLS 거절
  return "error";
}

/**
 * @param {object} o
 * @param {string} o.url        Supabase 프로젝트 URL
 * @param {string} o.anonKey    anon 키 (공개돼도 되는 키. service_role 키는 절대 넣지 말 것)
 * @param {(m: object, info: {replay: boolean}) => void} o.onMessage
 * @param {(s: string) => void} [o.onStatus]  "connecting" | "need_code" | "live" | "offline"
 */
export async function connectChat({ url, anonKey, onMessage, onStatus = () => {}, onPresence = () => {} }) {
  // 비밀 키(service_role, sb_secret_)는 모든 권한 규칙을 건너뛴다. 브라우저에 절대 두면 안 되니 연결을 거부한다.
  let role = "";
  try { role = JSON.parse(atob(anonKey.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role; } catch {}
  if (anonKey.startsWith("sb_secret_") || role === "service_role") {
    throw new Error("config.js 에 비밀 키가 들어 있어요. anon(public) 또는 publishable 키로 바꿔 주세요.");
  }
  url = new URL(url).origin;   // https://xxxx.supabase.co 뒤에 붙은 경로는 떼기
  const sb = createClient(url, anonKey);
  const seen = new Set();
  let channel = null;

  onStatus("connecting");
  let { data: { session } } = await sb.auth.getSession();
  if (!session) {
    const { data, error } = await sb.auth.signInAnonymously();
    if (error) { onStatus("offline"); throw error; }
    session = data.session;
  }
  const uid = session.user.id;

  // 멤버인지, 이름은 있는지 (name 칸이 아직 없는 DB면 uid 만 다시 본다)
  async function checkMember() {
    let { data, error } = await sb.from("members").select("uid, name").eq("uid", uid).maybeSingle();
    if (error) ({ data } = await sb.from("members").select("uid").eq("uid", uid).maybeSingle());
    return { member: !!data, name: (data && data.name) || null };
  }

  async function start() {
    // 최근 30분 중 마지막 3개만 다시 띄운다
    const since = new Date(Date.now() - REPLAY_MS).toISOString();
    const { data, error } = await sb.from("messages")
      .select("*").gte("created_at", since)
      .order("created_at", { ascending: false }).limit(REPLAY_MAX);
    if (!error) data.reverse().forEach(r => { seen.add(r.id); onMessage(toMsg(r), { replay: true }); });

    channel = sb.channel("messages")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, p => {
        if (seen.has(p.new.id)) return;
        seen.add(p.new.id);
        onMessage(toMsg(p.new), { replay: false });
      })
      .subscribe(s => {
        if (s === "SUBSCRIBED") onStatus("live");
        else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") onStatus("offline");
      });
  }

  const me = await checkMember();
  const api = {
    uid,
    isMember: me.member,
    myName: me.name,

    /** 입장 코드 + 이름으로 멤버 등록. 맞으면 true */
    async join(joinCode, name = "") {
      const code = String(joinCode || "").trim();
      name = String(name || "").trim().slice(0, 20);
      let { data, error } = await sb.rpc("join_room", { code, name });
      if (error && /join_room|function/i.test(error.message || "")) ({ data, error } = await sb.rpc("join_room", { code }));  // 예전 DB
      if (error || !data) return false;
      api.isMember = true;
      if (name) api.myName = name;
      await start();
      return true;
    },

    /** 이미 멤버인 사람이 이름 넣기·바꾸기 */
    async setName(name) {
      name = String(name || "").trim().slice(0, 20);
      if (!name) return false;
      const { data, error } = await sb.rpc("set_name", { name });
      if (error || !data) return false;
      api.myName = name;
      return true;
    },

    /** 한마디 보내기. 실패하면 { ok:false, reason } */
    async send({ text, kind = "text", station, line = null, verified = false }) {
      text = clean(text);
      if (!text) return { ok: false, reason: "empty" };
      let { error } = await sb.from("messages").insert({ text, kind, station, line, verified });
      // DB에 verified 칸이 아직 없으면(schema.sql 새 줄을 안 돌렸으면) 배지 없이 다시 보낸다
      if (error && /verified/.test(error.message || "")) ({ error } = await sb.from("messages").insert({ text, kind, station, line }));
      return error ? { ok: false, reason: code(error), detail: error.message || "" } : { ok: true };
    },

    async close() { if (channel) await sb.removeChannel(channel); },
  };

  if (api.isMember) await start();  // 이름이 없어도 읽기는 된다 (쓰기는 서버가 name_required 로 막음)
  else onStatus("need_code");

  // 지금 접속자 수: Realtime Presence. DB 에 아무것도 안 쓰고, 이름 없이 브라우저 수(uid 기준)만 센다.
  const lobby = sb.channel("lobby", { config: { presence: { key: uid } } });
  lobby.on("presence", { event: "sync" }, () => onPresence(Object.keys(lobby.presenceState()).length))
    .subscribe(async s => { if (s === "SUBSCRIBED") await lobby.track({ at: Date.now() }); });
  return api;
}
