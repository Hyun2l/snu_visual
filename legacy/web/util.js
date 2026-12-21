// 여러 파일이 같이 쓰는 상태와 작은 도구들.

// 화면 전체 상태 (한 곳에 모아 두면 어디서 무엇을 바꾸는지 찾기 쉽다)
export const S = {
  D: null,          // data.js 가 만든 데이터
  t: 1420,          // 지도 시각 (운행일 00:00 기준 분. 1440 = 자정)
  playing: false,
  speed: 60,        // 재생 속도: 실제 1초에 지도 몇 초
  selected: null,   // 내 역
  P: {},            // 역 이름 → 화면 좌표 [x, y]
  W: 0, H: 0,       // 지도 크기
  active: [],       // 지금 떠 있는 말풍선·열차
  queue: [],        // 띄울 차례를 기다리는 한마디
  seen: new Set(),
  myId: null,
  passed: 0,
  live: false,      // 🚇 지금 모드 (실제 시각·실시간 열차)
  zone: false,      // 🏘 동네 지도: 역마다 가장 가까운 구역을 면으로
  radar: new URLSearchParams(location.search).get("보기") !== "전체",   // 📡 레이더가 첫 화면 (예전 지도는 ?보기=전체)
  get simple() { return this.radar; },   // 레이더는 단순한 화면(머리글·분포 막대·접힌 카드)을 함께 쓴다
  taxiTo: null,     // 🚕 택시 도착 역 (이 브라우저에 기억)
  me: null,         // 📍 근처 역을 누를 때 받은 내 위치 {lat, lon, acc} (저장·전송 안 함)
  week: "1",        // 요일: 1 평일, 2 토요일, 3 휴일
  pxPerKm: 1,       // 지도에서 1km 가 몇 픽셀인지 (layout 이 계산)
};

export const $ = id => document.getElementById(id);

// 문자열 → 0~9972 정수 (같은 입력이면 항상 같은 값)
export const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 9973; return h; };

// 1486.5 → "00:46"
export const fmt = m => { m = ((Math.floor(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
