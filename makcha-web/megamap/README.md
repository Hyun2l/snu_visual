# 서울 메가맵 보기

pen.dev 메가맵(15530 × 12875, 1px ≈ 2.5m)을 타일 피라미드로 잘라, 끌기·확대·축소로 보는 화면입니다.

- 열기: `makcha-web/megamap/` (로컬은 저장소에서 `python3 -m http.server 8771` → http://localhost:8771/makcha-web/megamap/)
- 바로 그 자리 보기: 주소 끝에 `#lat=37.4769&lon=126.9637&s=1` (s = 확대 정도, 1 = 원본 1px)
- 조작: 끌기, 휠, 두 손가락, 두 번 누르기, + / − / 전체 버튼, 키보드(+, −, 화살표, 0)

## 레이어 (아래 → 위)
01 서울 야경 배경 · 02 지하철 노선 · 03 입체 랜드마크 · 04 지명 · 05 역명 · 06 랜드마크 이름 · 07 노란 네모 위치 표시(기본 숨김)
04 지명만 pen.dev 프레임 위치가 달라 (x −110, y −34) 만큼 밀어서 겹칩니다 (`tiles.json` 의 `off`).

## 다시 만들기
1. pen.dev 메가맵에서 레이어 7개를 배율 1로 내보냅니다 (`01.png` ~ `07.png`). 원본 PNG 는 **커밋하지 않습니다** (한 장 최대 137MB). 원본 백업은 팀 드라이브 `visualization/메가맵 에셋 백업 2026-12-15`.
2. `python3 makcha-web/tools/megamap/tiles.py <레이어 폴더> v2` (약 25분, 메모리 약 1GB)
3. `megamap.js` 의 `VER` 를 새 버전으로 바꾸고, 옛 버전 폴더는 지웁니다. (GitHub Pages 캐시 때문에 버전 폴더를 새로 씁니다.)

지도 바탕은 OpenStreetMap 기반입니다: © OpenStreetMap contributors.
