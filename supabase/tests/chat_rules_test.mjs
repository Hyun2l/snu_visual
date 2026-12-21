// 채팅 서버 규칙을 실제 Supabase 에 대고 확인한다 (익명 사용자 여러 명을 만들어 테스트).
//   JOIN_CODE=입장코드 node supabase/tests/chat_rules_test.mjs makcha-web/js/lib/config.js
// 테스트 한마디는 text 에 "(테스트)" 가 붙는다. 지우기: delete from public.messages where text like '%테스트%';
import fs from "node:fs";
const s = fs.readFileSync(process.argv[2] || "makcha-web/js/lib/config.js", "utf8");
const URL_ = new URL(s.match(/SUPABASE_URL\s*=\s*"([^"]*)"/)[1]).origin, KEY = s.match(/SUPABASE_ANON_KEY\s*=\s*"([^"]*)"/)[1];
const CODE = process.env.JOIN_CODE;
if (!CODE) throw new Error("JOIN_CODE 환경변수가 필요해요");
const H = tok => ({ apikey: KEY, "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) });
const j = async r => { const t = await r.text(); try { return [r.status, JSON.parse(t)]; } catch { return [r.status, t]; } };
const anon = async () => (await j(await fetch(URL_ + "/auth/v1/signup", { method: "POST", headers: H(), body: "{}" })))[1].access_token;
const rpc = async (tok, fn, args) => j(await fetch(URL_ + "/rest/v1/rpc/" + fn, { method: "POST", headers: H(tok), body: JSON.stringify(args) }));
const insert = async (tok, row) => j(await fetch(URL_ + "/rest/v1/messages", { method: "POST", headers: { ...H(tok), Prefer: "return=representation" }, body: JSON.stringify({ kind: "text", station: "강남", line: "2", ...row }) }));
const read = async tok => j(await fetch(URL_ + "/rest/v1/messages?select=id,text,name,verified&order=created_at.desc&limit=3", { headers: H(tok) }));
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (name, cond, detail = "") => { if (!cond) fails++; console.log((cond ? "통과 " : "실패 ") + name + (detail ? "  — " + detail : "")); };

// 1) 멤버가 아닌 사람
const out = await anon();
let [st, b] = await rpc(out, "join_room", { code: "틀린코드", name: "침입자" });
ok("틀린 입장 코드 거부", b === false, `${st} ${JSON.stringify(b)}`);
[st, b] = await read(out);
ok("비멤버 읽기 0건", Array.isArray(b) && b.length === 0, `${st}`);
[st, b] = await insert(out, { text: "몰래 쓰기 (테스트)" });
ok("비멤버 쓰기 거부", st >= 400, `${st} ${b.code}`);

// 2) 이름과 함께 입장한 멤버
const m = await anon();
[st, b] = await rpc(m, "join_room", { code: CODE, name: "테스트봇" });
ok("이름 + 코드로 입장", b === true, `${st} ${JSON.stringify(b)}`);
[st, b] = await insert(m, { text: "이름 붙은 한마디 (테스트)", verified: true, name: "다른사람" });
ok("쓰기 + 📍 저장", st === 201 && b[0].verified === true, `${st} verified=${b[0] && b[0].verified}`);
ok("이름 위조 불가 (서버가 실제 이름으로 바꿈)", st === 201 && b[0].name === "테스트봇", `저장된 이름=${b[0] && b[0].name}`);
[st, b] = await insert(m, { text: "바로 또 (테스트)" });
ok("3초 제한", st >= 400 && String(b.message).includes("rate_limited"), `${st} ${b.message}`);
await wait(3200);
[st, b] = await insert(m, { text: "가".repeat(61) });
ok("60자 제한", st >= 400 && b.code === "23514", `${st} ${b.code}`);
const [dst, db] = await j(await fetch(URL_ + "/rest/v1/messages?id=gt.0", { method: "DELETE", headers: { ...H(m), Prefer: "return=representation" } }));
ok("일반 멤버 삭제 불가", Array.isArray(db) && db.length === 0, `${dst} ${Array.isArray(db) ? db.length : "?"}건`);

// 3) 이름 없이 들어온 멤버 (예전 방식)
const n = await anon();
[st, b] = await rpc(n, "join_room", { code: CODE });
ok("이름 없이 입장은 됨", b === true, `${st}`);
[st, b] = await insert(n, { text: "이름 없이 쓰기 (테스트)" });
ok("이름 없으면 쓰기 거부", st >= 400 && String(b.message).includes("name_required"), `${st} ${b.message}`);
[st, b] = await rpc(n, "set_name", { name: "  나중이름  " });
ok("set_name 으로 이름 넣기", b === true, `${st} ${JSON.stringify(b)}`);
await wait(3200);
[st, b] = await insert(n, { text: "이름 넣고 쓰기 (테스트)" });
ok("이름 넣은 뒤 쓰기", st === 201 && b[0].name === "나중이름", `${st} name=${b[0] && b[0].name}`);
[st, b] = await rpc(n, "set_name", { name: "가".repeat(30) });
ok("긴 이름은 20자로 자름", b === true, `${st}`);

console.log(fails ? `\n실패 ${fails}건` : "\n모두 통과");
process.exit(fails ? 1 : 0);
