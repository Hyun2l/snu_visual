// 🚕 택시비 어림: 막차를 놓치면 택시로 얼마가 나오나.
// 요금표 출처: 서울시 교통 누리집 "서울 택시요금" 중형택시 (2023.2.1 04시~, 누리집 수정일 2026-10-14)
//   https://news.seoul.go.kr/traffic/archives/1659
//   주간            기본 1.6km 4,800원 · 131m당 100원
//   22~23시, 02~04시 기본 1.6km 5,800원 · 131m당 120원 (심야 20%)
//   23~02시          기본 1.6km 6,700원 · 131m당 140원 (심야 40%)
//   최종 요금은 십원 단위에서 반올림.
// 넣지 않은 것(그래서 실제보다 조금 낮게 나옴): 시간요금(시속 15.72km 아래로 갈 때 30초당 100~140원),
//   시계외 할증 20%(서울 밖으로 나갈 때), 호출료, 통행료.
// 거리는 길찾기 API 없이 역 좌표 직선거리 × 1.3(도로 보정). 걷는 시간 계산과 같은 어림.
import { meters } from "./geo.js?v=20261215225444";

const BASE_M = 1600, STEP_M = 131, ROAD = 1.3;
const BANDS = {
  day:   { base: 4800, step: 100, label: "" },
  late:  { base: 5800, step: 120, label: "심야 20% 할증" },
  peak:  { base: 6700, step: 140, label: "심야 40% 할증" },
};
// t = 운행일 기준 분 (새벽은 1440 을 더한 값). 시각대 고르기
export function taxiBand(t) {
  const m = ((Math.floor(t) % 1440) + 1440) % 1440;
  if (m >= 1380 || m < 120) return "peak";          // 23:00 ~ 02:00
  if (m >= 1320 || m < 240) return "late";          // 22:00 ~ 23:00, 02:00 ~ 04:00
  return "day";
}
// 도로 거리(m)와 시각대 → 요금(원). 미터기처럼 131m마다 한 번씩 오른다.
export function meterFare(roadM, band) {
  const b = BANDS[band];
  const won = b.base + Math.ceil(Math.max(0, roadM - BASE_M) / STEP_M) * b.step;
  return Math.round(won / 100) * 100;
}
// 도로 거리(m)를 시각 t 에 타면 → { won, label }. makcha-web 도 이 함수를 빌려 쓴다 (요금표는 여기 한 곳에만)
export function fareAt(roadM, t) { const band = taxiBand(t); return { won: meterFare(roadM, band), label: BANDS[band].label }; }
// 역 a → 역 b 를 시각 t 에 타면: { km, won, dayWon, label }
export function taxiBetween(D, a, b, t) {
  const A = D.ST[a], B = D.ST[b];
  if (!A || !B || a === b) return null;
  const roadM = meters(A.lat, A.lon, B.lat, B.lon) * ROAD;
  return { km: roadM / 1000, dayWon: meterFare(roadM, "day"), ...fareAt(roadM, t) };
}
export const won = v => v.toLocaleString("ko-KR") + "원";
