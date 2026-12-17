// 🚇 실시간 열차: 지금 실제로 달리는 지하철 위치 (막차는 빛나게).
// web/ 사이트와 같은 Supabase Edge Function "live-trains" 를 부른다 (서울시 실시간 API, 키는 서버에만).
// 여기는 "불러와서 모아 두는 것"만 한다. 그리는 건 app.js 의 mapSvg (역 위치에 점).
// 불러오지 못하면 window.MAKCHA_TRAINS 가 없거나 failed 라서 지도에는 아무것도 안 그린다.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../web/config.js?v=20261215225444';

const POLL_MS = 60_000;   // 서버도 60초 캐시라 더 자주 불러도 같은 값
const ALIAS = { '서울': '서울역', '뚝섬유원지': '자양', '성수지선': '성수' };   // 실시간 API 역 이름 → 지도 역 이름
const endpoint = new URL(SUPABASE_URL).origin + '/functions/v1/live-trains';
let timer = null;
const ping = () => window.dispatchEvent(new Event('makcha-live'));

const T = window.MAKCHA_TRAINS = {
  on: false,
  trains: [],          // { line, no(열차번호), st(지도 역 이름), dest(행선지), dir, status(0 진입·1 도착·2 출발·3 전역 출발), last }
  updated: null,       // 서버가 받아 온 시각 (Date)
  failed: false,
  setOn(v) {
    T.on = !!v; clearInterval(timer);
    if (T.on) { refresh(); timer = setInterval(refresh, POLL_MS); } else { T.trains = []; T.updated = null; T.failed = false; }
    ping();
  },
};

const nameOf = (s) => { const n = String(s || '').replace(/\(.*?\)/g, '').trim(); return ALIAS[n] || n; };

async function refresh() {
  if (!T.on || document.visibilityState !== 'visible') return;
  try {
    const r = await fetch(endpoint, { headers: { apikey: SUPABASE_ANON_KEY } });
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    T.trains = (d.trains || []).map((t) => ({ line: String(t.line), no: String(t.no || ''), st: nameOf(t.st), dest: nameOf(t.dest), dir: String(t.dir), status: String(t.status), last: !!t.last }));
    T.updated = new Date(d.updated || Date.now()); T.failed = false;
  } catch (e) { T.failed = true; }
  ping();
}
document.addEventListener('visibilitychange', () => { if (T.on && document.visibilityState === 'visible') refresh(); });
// 승강장 접근 띠가 버튼 없이도 보이게 처음부터 켠다 (지도 위 열차 점은 app.js 에서 '지금' 모드일 때만)
T.setOn(true);
