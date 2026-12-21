// 채팅 순수 함수 (네트워크 없음). chat.js 와 지도 화면이 같이 쓴다.

export const MAX_LEN = 60;
export const REPLAY_MS = 30 * 60 * 1000; // 처음 열 때 다시 띄울 범위
export const REPLAY_MAX = 3;
export const STALE_MS = 60 * 1000;      // 대기열에서 1분 넘으면 버림

// 화면에 띄우기 전에 거르는 것 (서버도 60자는 막는다)
const BAN = ["시발", "씨발", "병신", "개새", "좆", "fuck"];
export function clean(s) {
  s = String(s || "").replace(/\s+/g, " ").trim().slice(0, MAX_LEN);
  s = s.replace(/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g, "***-****-****");
  for (const w of BAN) s = s.split(w).join("♡".repeat(w.length));
  return s;
}

// 몰릴 때 말풍선 속도. 발표 때 30명이 한꺼번에 써도 대기열이 몇 분씩 밀리지 않게.
export function pacing(queued) {
  if (queued > 20) return { show: 2000, maxOn: 6 };
  if (queued > 8) return { show: 3500, maxOn: 5 };
  return { show: 7000, maxOn: 3 };
}

// uid → 익명 닉네임 (모두에게 같은 이름으로 보임)
const ADJ = ["뛰는", "졸린", "환승하는", "버티는", "느긋한", "급한", "야근한", "배고픈"];
const NOUN = ["막차러", "승객", "귀가러", "올빼미"];
export function nick(uid) {
  let h = 7;
  for (const c of String(uid || "x")) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return `${ADJ[h % ADJ.length]} ${NOUN[(h >> 3) % NOUN.length]} #${h % 100}`;
}
