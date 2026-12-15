// 대합실 진짜 채팅 + 📍 현장 인증.
// web/ 사이트가 쓰는 채팅·위치 코드를 그대로 빌려 온다 (같은 Supabase, 공개용 publishable 키만).
// 여기는 "연결하고, 메시지를 모아 두고, 보내는 것"만 한다. 그리는 건 app.js 의 대합실 화면.
// 연결이 안 되면(공유용 압축본, 오프라인 등) window.MAKCHA_LIVE.status 가 'offline' 이 되고,
// app.js 는 원래 예시 채팅을 그대로 보여 준다.
import { connectChat } from '../../web/chat.js?v=20261215225444';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../web/config.js?v=20261215225444';
import { checkNear, geoAvailable, RADIUS_M } from '../../web/geo.js?v=20261215225444';

const KEEP = 60;                       // 화면에 들고 있을 최근 메시지 수
const VERIFY_KEY = 'makcha-geo-verify'; // 📍 스위치 (이 브라우저에만 기억)
const REASON = {
  need_name: '이름을 먼저 적어 주세요.',
  rate_limited: '천천히요. 3초에 한 번 보낼 수 있어요.',
  invalid: '60자 안으로 써 주세요.',
  not_member: '입장 코드를 먼저 넣어 주세요.',
  error: '보내지 못했어요. 잠시 뒤 다시 해 주세요.',
};

let chat = null;
let stations = null;                   // 이름 → { lat, lon, lines } (현장 인증·노선용)
const ping = () => window.dispatchEvent(new Event('makcha-live'));

const L = window.MAKCHA_LIVE = {
  status: 'connecting',                // connecting | need_code | live | offline
  msgs: [],                            // { id, uid, name, station, line, kind, text, at, verified }
  total: 0,                            // 지금까지 받은 수 (msgs 는 최근 것만 들고 있어서 따로 셈)
  people: 0,                           // 지금 접속 중 (브라우저 수)
  uid: null, isMember: false, myName: null,
  geo: geoAvailable(),
  verify: (() => { try { return localStorage.getItem(VERIFY_KEY) === '1'; } catch (e) { return false; } })(),

  /** 역 이름 → 그 역 노선 번호 하나 ('1'~'9'), 모르면 null */
  lineOf(name) {
    const s = stations && stations[name];
    const k = s && Object.keys(s.lines || {}).find((x) => /^[1-9]$/.test(x));
    return k || null;
  },

  setVerify(on) { L.verify = !!on; try { localStorage.setItem(VERIFY_KEY, on ? '1' : '0'); } catch (e) {} ping(); },

  /** 입장 코드 + 이름. 맞으면 true */
  async join(code, name) {
    if (!chat) return false;
    const ok = await chat.join(code, name);
    if (ok) { L.isMember = true; L.myName = chat.myName; L.status = 'live'; ping(); }
    return ok;
  },

  /** 이미 멤버인데 이름이 없을 때 */
  async setName(name) {
    if (!chat) return false;
    const ok = await chat.setName(name);
    if (ok) { L.myName = chat.myName; ping(); }
    return ok;
  },

  /** 한마디 보내기 → { ok, note } (note 는 토스트로 보여 줄 말) */
  async send(text, station, kind = 'text') {
    if (!chat) return { ok: false, note: '채팅에 연결되지 않았어요.' };
    let verified = false, note = '';
    if (L.verify && L.geo) {
      const s = stations && stations[station];
      const r = s ? await checkNear(s) : { error: 'unavailable' };
      if (r.near) { verified = true; note = '📍 ' + station + '에서 ' + r.dist + 'm, 현장 인증!'; }
      else if (r.error === 'denied') note = '위치 권한이 꺼져 있어서 배지 없이 보냈어요.';
      else if (r.error) note = '위치를 못 받아서 배지 없이 보냈어요.';
      else note = station + '에서 ' + (r.dist >= 1000 ? (r.dist / 1000).toFixed(1) + 'km' : r.dist + 'm') + ' 떨어져 있어서 배지 없이 보냈어요. (' + RADIUS_M + 'm 안이면 📍)';
    }
    const r = await chat.send({ text, kind, station, line: L.lineOf(station), verified });
    if (!r.ok) return { ok: false, note: REASON[r.reason] || '' };
    return { ok: true, note };
  },
};

function add(m) {
  if (L.msgs.some((x) => x.id === m.id)) return;
  L.msgs.push(m); L.total++;
  if (L.msgs.length > KEEP) L.msgs.splice(0, L.msgs.length - KEEP);
  ping();
}

(async () => {
  try {
    const res = await fetch(new URL('../../data/out/stations.json', import.meta.url));
    if (res.ok) { stations = {}; for (const s of await res.json()) stations[s.name] = s; }
  } catch (e) { /* 역 좌표가 없으면 📍 인증만 못 한다 */ }
  try {
    chat = await connectChat({
      url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY,
      onMessage: (m) => add(m),
      onStatus: (s) => { L.status = s === 'need_code' ? 'need_code' : s; ping(); },
      onPresence: (n) => { L.people = n; ping(); },
    });
    L.uid = chat.uid; L.isMember = chat.isMember; L.myName = chat.myName;
    if (!chat.isMember) L.status = 'need_code';
    ping();
  } catch (e) {
    L.status = 'offline'; ping();
  }
})();
