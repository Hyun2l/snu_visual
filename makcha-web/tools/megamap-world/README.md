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

### 도쿄 ODPT 자료 (역명 한국어·심야 버스, 없어도 지도는 그려짐)
1. https://developer.odpt.org/ 에서 개발자 등록 후 액세스 토큰을 받습니다.
2. 토큰은 **저장소 밖** `<작업폴더>/odpt.env` 에 `ODPT_TOKEN=토큰` 한 줄로 넣습니다. 저장소·커밋·PR 에 절대 쓰지 않습니다.
3. 자료는 `<작업폴더>/odpt/` 에 받습니다 (API `https://api.odpt.org/api/v4/<종류>?acl:consumerKey=토큰&odpt:operator=odpt.Operator:<사업자>`):
   - `station_<사업자>.json` : `odpt:Station` (TokyoMetro, Toei, TWR, Yurikamome, MIR 등 철도 사업자)
   - `busroute_<회사>.json`, `busstop_<회사>.json` : `odpt:BusroutePattern`, `odpt:BusstopPole` (Toei, TokyuBus, SeibuBus)
   - `bustrips_<회사>.json` : `odpt:BusTimetable` 를 **경로(`odpt:busroutePattern`)마다** 받아 운행별 `{p, cal, dep, arr, mid}` 로 줄인 것.
     한 번 요청에 최대 1000건까지만 와서 회사 단위로는 잘리고, 너무 빨리 보내면 429(요청 제한)가 나니 요청 사이를 띄웁니다.
4. **라이선스 주의**: ODPT 기본 라이선스는 받은 자료나 원본을 되살릴 수 있는 가공본을 남이 다시 쓸 수 있는 형태로 공개하는 것을 금지합니다.
   그래서 ODPT JSON 은 커밋하지 않고, 지도에는 그림(타일)으로만 넣습니다. 지도에는 ODPT 출처와 "정확성 보장 안 됨·사업자에게 직접 문의 금지" 안내를 표시합니다(`world.js`).

## 실행
```bash
node --max-old-space-size=24000 extract.js tokyo     # OSM → <작업폴더>/out/tokyo/feat/ (도시당 10~40초)
node --max-old-space-size=24000 run.js tokyo 01,02,03,04,05,06,07,08,09 --png --tiles   # 08·09 는 도쿄만 (번호를 안 주면 도쿄는 자동 포함)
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
- `transit.js` 02 노선·역 표시, 05 역명 (역 아닌 곳 빼기, 같은 역 합치기) / `odpt.js` 도쿄 ODPT 역명 읽기 / `bus.js` 08 심야 버스·09 버스 노선 전체 / `labels.js` 글자(픽셀 폰트 `web/fonts/Moneygraphy-Pixel.otf`), 04 지명
- `landmarks.js` 03·06·07, `lm_<도시>.js` 랜드마크 스프라이트, `sprite.js` 스프라이트 도구
- `raster.js` 다각형 채우기·굵은 선, `tiles.js` 타일 피라미드(서울 `tiles.py` 와 같은 규칙), `run.js` 실행

## 알려진 점
- 런던: Greater London 추출본 밖(지도 네 귀퉁이 일부)은 빈 땅으로 보임
- 역명: 도쿄 외에는 OSM 한국어 이름이 부족해 영어·현지어가 섞여 나옴 (런던이 가장 적음)
- 도쿄역 랜드마크: OSM 에 역사 건물 이름이 없어 마루노우치 역사 안의 `東京ステーションホテル` 위치에 맞춤
- 메모리: 24GB 컴퓨터에서는 `--max-old-space-size=12000` 으로 충분했음 (도시당 추출 약 2.5GB)
