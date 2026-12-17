# 해외 메가맵 만들기 (OSM → 픽셀 레이어 → 타일)

Node 만 있으면 됩니다 (Python 필요 없음). 결과 타일은 `makcha-web/megamap-world/tiles/<도시>/v1/` 에 바로 써집니다.

## 준비 (처음 한 번)
```bash
cd makcha-web/tools/megamap-world
npm install            # sharp, osm-pbf-parser
```
작업 폴더(용량 큼, 저장소 밖)는 기본이 저장소 옆 `../megamap-world-work/` 입니다. 바꾸려면 환경변수 `MEGA_WORK`.
OSM 원본은 `<작업폴더>/osm/` 에 Geofabrik 추출본을 받아 둡니다 (합계 약 1.7GB):

| 도시 | 파일 (https://download.geofabrik.de/ 아래) | 크기 |
|---|---|---|
| 도쿄 | `asia/japan/kanto-latest.osm.pbf` → `kanto.osm.pbf` | 531MB |
| 뉴욕 | `north-america/us/new-york-latest.osm.pbf` → `new-york.osm.pbf` + `north-america/us/new-jersey-latest.osm.pbf` → `new-jersey.osm.pbf` | 501MB + 167MB |
| 런던 | `europe/united-kingdom/england/greater-london-latest.osm.pbf` → `greater-london.osm.pbf` | 131MB |
| 파리 | `europe/france/ile-de-france-latest.osm.pbf` → `ile-de-france.osm.pbf` | 342MB |

## 실행
```bash
node --max-old-space-size=24000 extract.js tokyo     # OSM → <작업폴더>/out/tokyo/feat/ (도시당 10~40초)
node --max-old-space-size=24000 run.js tokyo 01,02,03,04,05,06,07 --png --tiles
#   --png   : <작업폴더>/out/tokyo/layers/01.png~07.png (pen.dev 에서 다듬을 원본, 커밋 안 함)
#   --tiles : makcha-web/megamap-world/tiles/tokyo/v1/ (뷰어용, 커밋함)
#   --crop "위도,경도,폭,높이,배율;..." : <작업폴더>/out/tokyo/preview/ 에 확대 미리보기 (combo_* = 레이어 합친 것)
node sheet.js tokyo 2   # 랜드마크 스프라이트 모아 보기 → <작업폴더>/out/sheet_tokyo.png
```
레이어 하나만 고쳤으면 그 번호만 다시: `node run.js paris 03,06 --tiles`. 메모리는 도시당 약 4~6GB 씁니다.

## 파일
- `cities.js` 도시 범위(왼쪽 위 경위도, 폭), 광역철도 중 지도에 넣을 노선
- `extract.js` .osm.pbf → 픽셀 좌표 도형(건물·도로·물·녹지·철도…), 역, 노선, 이름 있는 장소
- `base.js` 01 야경 배경 (색은 서울 메가맵 타일에서 뽑은 팔레트)
- `transit.js` 02 노선·역 표시, 05 역명 / `labels.js` 글자(픽셀 폰트 `web/fonts/Moneygraphy-Pixel.otf`), 04 지명
- `landmarks.js` 03·06·07, `lm_<도시>.js` 랜드마크 스프라이트, `sprite.js` 스프라이트 도구
- `raster.js` 다각형 채우기·굵은 선, `tiles.js` 타일 피라미드(서울 `tiles.py` 와 같은 규칙), `run.js` 실행

## 알려진 점
- 런던: Greater London 추출본 밖(지도 네 귀퉁이 일부)은 빈 땅으로 보임
- 역명: 도쿄 외에는 OSM 한국어 이름이 거의 없어 영어·현지어로 나옴
