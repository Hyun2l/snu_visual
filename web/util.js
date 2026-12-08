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
  layers: { riders: false, bus: false },   // 오른쪽 버튼으로 켜는 층 (기본은 꺼짐)
  stopAt: null,     // 첫 방문 자동 재생이 멈출 시각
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
