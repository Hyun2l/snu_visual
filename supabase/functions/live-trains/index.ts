// 지금 달리는 지하철 위치 중계 (Supabase Edge Function, 이름: live-trains)
//
// 왜 필요한가: 서울시 실시간 열차 위치 API 는 http 만 되고 키가 필요하다.
//   배포 사이트(https)는 http 를 못 부르고, 키를 브라우저에 두면 공개된다.
//   그래서 이 함수가 키를 숨긴 채 대신 불러서 https 로 돌려준다.
// 키: 대시보드 Edge Functions → Secrets 에 SEOUL_REALTIME_KEY 로 넣는다 (코드·저장소에 쓰지 않음)
// 호출 횟수 아끼기: 60초 동안은 같은 결과를 돌려준다 (사람이 많아도 서울시 API 는 1분에 8번)

const KEY = Deno.env.get("SEOUL_REALTIME_KEY") ?? "";
const LINES = ["1", "2", "3", "4", "5", "6", "7", "8"];
const CACHE_MS = 60_000;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Content-Type": "application/json; charset=utf-8",
};

let cache = { at: 0, body: "" };

async function line(l: string) {
  const url = `http://swopenAPI.seoul.go.kr/api/subway/${KEY}/json/realtimePosition/0/300/${encodeURIComponent(l + "호선")}`;
  const r = await fetch(url);
  const d = await r.json();
  return (d.realtimePositionList ?? []).map((t: Record<string, string>) => ({
    line: l,
    no: t.trainNo,          // 열차번호
    st: t.statnNm,          // 지금 있는 역
    dest: t.statnTnm,       // 행선지
    dir: t.updnLine,        // 0 상행·내선, 1 하행·외선
    status: t.trainSttus,   // 0 진입, 1 도착, 2 출발, 3 전역 출발
    last: t.lstcarAt === "1", // 막차 여부
    at: t.recptnDt,         // 위치를 받은 시각
  }));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (!KEY) return new Response(JSON.stringify({ error: "SEOUL_REALTIME_KEY 없음" }), { status: 500, headers: cors });
  if (cache.body && Date.now() - cache.at < CACHE_MS) return new Response(cache.body, { headers: cors });

  const parts = await Promise.allSettled(LINES.map(line));
  const trains = parts.flatMap((p) => (p.status === "fulfilled" ? p.value : []));
  const failed = LINES.filter((_, i) => parts[i].status === "rejected");
  cache = { at: Date.now(), body: JSON.stringify({ updated: new Date().toISOString(), trains, failed }) };
  return new Response(cache.body, { headers: cors });
});
