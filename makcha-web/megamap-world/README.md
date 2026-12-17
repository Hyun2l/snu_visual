# 해외 메가맵 보기 (도쿄 · 뉴욕 · 런던 · 파리)

서울 메가맵(`../megamap/`)과 같은 방식의 픽셀 야경 지도입니다. 축척도 같습니다: 1px ≈ 2.5m, 도시마다 약 15000 × 13000px.
서울은 pen.dev 에서 그렸고, 해외 네 도시는 OpenStreetMap 데이터로 `makcha-web/tools/megamap-world/` 가 직접 그립니다.

- 열기: `makcha-web/megamap-world/?city=tokyo` (`newyork`, `london`, `paris`). 오른쪽 위 버튼으로 도시 바꾸기, '서울'은 서울 메가맵으로.
- 로컬: 저장소에서 `python3 -m http.server 8771` → http://localhost:8771/makcha-web/megamap-world/?city=tokyo
- 바로 그 자리: 주소 끝에 `#lat=35.6586&lon=139.7454&s=1` (s = 확대 정도, 1 = 원본 1px)
- 조작은 서울 메가맵과 같음: 끌기, 휠, 두 손가락, 두 번 누르기, + / − / 전체, 키보드(+, −, 화살표, 0)

## 레이어 (아래 → 위, 서울과 같은 번호)
01 야경 배경 · 02 지하철 노선(+역 표시, 환승역은 흰 네모) · 03 입체 랜드마크 · 04 지명 · 05 역명 · 06 랜드마크 이름 · 07 노란 네모 위치 표시(기본 숨김)

- 01: OSM 건물(지붕 + 남쪽 벽, 불 켜진 창), 도로(큰길 가로등), 철도, 공원·숲(나무), 강·바다(해안선 방향으로 물 쪽 판별)
- 02: OSM 노선 관계(route=subway/light_rail/monorail + 도시별 일부 광역철도)의 공식 색. 검정 노선(런던 노던선)은 밝은 회색으로.
- 03: 도시별 랜드마크 11개를 코드로 그린 픽셀 스프라이트 (`tools/megamap-world/lm_<도시>.js`). 위치는 OSM 의 같은 이름 장소에 맞춤.
- 04: 한국어 지명 (`labels.js` 의 PLACES). 05: 역명은 OSM `name:ko` → `name:en` → `name` 순서.

## 다시 만들기
`makcha-web/tools/megamap-world/README.md` 참고. 원본 OSM 파일과 레이어 원본 PNG(한 장 최대 ~70MB)는 **커밋하지 않습니다**.

지도 바탕은 OpenStreetMap 기반입니다: © OpenStreetMap contributors.
