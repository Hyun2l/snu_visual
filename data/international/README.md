# 해외 도시 지하철·버스 막차 (정류장별 예정 시간표)

서울 막차와 비교하려고 해외 주요 도시의 **지하철·버스 정류장별 마지막 예정 출발 시각**을 공식 공개 시간표에서 뽑았다.
평일·토요일·일요일을 따로 계산했다. 원본 시간표(수백 MB~수 GB)는 올리지 않았고 `data/raw/`(git 제외)에만 둔다.

> 모두 **예정 시간표**다. 공사·지연·임시 연장은 반영되지 않는다. 화면이나 발표에서 "실제 운행"이라고 말하지 않기.

## 도시별 현황 (2026-12-15)

| 도시 | 지하철 | 버스 | 파일 | 대표 날짜 (평일/토/일) |
|---|---|---|---|---|
| 런던 | ✅ Tube 11개 노선 + DLR | ✅ 675개 노선 | `london_tfl_*` | 2027-01-13 / 01-16 / 01-17 |
| 파리 (일드프랑스) | ✅ 메트로 16개 노선 | ✅ 1,972개 노선 | `paris_idfm_*` | 2026-12-16 / 12-19 / 12-20 |
| 뉴욕 | ✅ 29개 노선 (스태튼아일랜드 철도 포함) | ✅ 345개 노선 | `nyc_mta_*` | 2026-12-16 / 12-19 / 12-20 |
| 싱가포르 | ✅ MRT 6개 노선(창이공항 지선 CG 따로) + LRT 3 | ✅ 605개 노선 | `singapore_lta_*` | 지하철 2026-12-16 / 12-19 / 12-20, 버스는 요일 구분값(WD/SAT/SUN) |
| 도쿄 | ⚠️ 도에이 지하철 4개 노선만 | ✅ 도에이 버스 150개 노선 | `tokyo_toei_*` | 2026-12-16 / 12-19 / 12-20 |
| 홍콩 | ⏸ 비워 둠 (아래 참고) | ⏸ 비워 둠 | — | — |
| 오사카 | ❌ 제외 | ❌ 제외 | `osaka_excluded_20261214.json` | — |

### 빠진 것과 이유
- **오사카 (제외)**: Osaka Metro·오사카 시티버스 모두 공개 시간표 파일이 없다. 회사 사이트는 허가 없는 사용·전재·배포를 금지한다. 확인한 곳은 `osaka_excluded_20261214.json`.
- **도쿄메트로 (원본은 올리지 않음)**: ODPT(공공교통 오픈데이터센터) 열차 시간표에서 역별 막차만 뽑아 `metro.json` 에 넣었다. 라이선스(공공교통 오픈데이터 기본 라이선스 8조)가 원본을 거의 복원할 수 있는 형태의 재배포를 금지하므로 원본은 커밋하지 않는다.
  - 다시 만들기: 원본이 있는 컴퓨터에서 `python3 pipeline/international/build_world_metro.py tokyometro` → `python3 pipeline/international/build_megamap_metro.py`. 도에이와 다른 노선은 그대로 둔다.
  - 해외도시 막차지도에는 막차 자료가 없는 노선(JR·다른 사철)을 그리지 않는다.
  - 도쿄 노선의 선 모양은 OpenStreetMap 선로다(© OpenStreetMap contributors, ODbL). ODPT 에는 선로 모양이 없어 예전에는 역과 역을 곧은 선으로 이었다. 도쿄를 다시 만들었으면 `python3 pipeline/international/build_tokyo_tracks.py` 도 돌린다.
- **홍콩 (비워 둠)**: 지하철(MTR)은 시간표가 공개되지 않아 실시간 API 를 밤새 관측해야 하고, 토·일 값은 주말 밤에만 얻을 수 있다. 평일·주말이 다 모이면 버스와 함께 다음 PR 로 올린다. 관측·정리 스크립트(`hk_mtr_poll.py`, `hk_mtr_last_trains.py`)는 이 PR 에 들어 있다.

## 파일 모양

도시마다 원본 형식이 달라 필드 이름이 조금씩 다르지만 큰 틀은 같다.

```
{
  "metadata": { title, collected_at, scope, method, representative_dates, sources(출처·라이선스), limitations, ... },
  "routes" (뉴욕은 "route_samples"): [
    { "mode": "subway|bus|light_metro|rail|metro", "route": "노선 이름", ...,
      "samples": [
        { "day_type": "weekday|saturday|sunday", "representative_service_date": "YYYY-MM-DD",
          "all_night_service": true/false (런던·뉴욕 지하철만),
          "stops": [ { "direction" 또는 "direction_id", "stop_id", "stop_name", "last_departure": "HH:MM:SS", ... } ] }
      ] }
  ]
}
```

- **시각 표기**: 자정을 넘으면 `24:15:00` 처럼 24시 이상으로 적는다 (그날 운행일 기준). 싱가포르 버스는 LTA 가 `0015` 로 주는 값을 같은 방식으로 바꿨다.
- **정류장 단위**: 지하철은 승강장(방향별) 단위다. 한 역이 같은 노선·방향에 여러 줄 나올 수 있다. 런던은 `stop_id` 앞 11자리, 뉴욕은 `parent_station`, 싱가포르는 `station_code` 로 역 단위로 묶는다.
- **종점**: 런던·뉴욕·싱가포르 지하철은 종점(내리기만 하는 곳)을 뺐다. 싱가포르 버스 종점은 LTA 가 준 도착 시각 그대로다.
- `*_coverage_*.json` 은 요일별 노선 수·운행 수·빈 노선 목록 같은 점검용 요약이다.

## 꼭 알아야 할 한계

- **24시간 노선**: 뉴욕 지하철 대부분, 런던 Night Tube(토요일 밤 5개 노선), 런던 24시간·심야 버스(133개 노선)는 막차가 없다. `all_night_service: true` 인 곳의 `last_departure` 는 시간표가 다음 날로 넘어가는 지점이지 실제 운행 종료가 아니다.
- **대표 날짜**: 하루짜리 예시다. 런던은 12월 공사·크리스마스 임시 시간표가 1월 10일에 끝나서 1월 중순으로 잡았다. 싱가포르 지하철 시간표는 2026-12-31 까지만 들어 있다. 공휴일은 따로 다루지 않았다 (싱가포르 버스 일요일 값은 공휴일과 같다).
- **도쿄**: 도에이(도쿄도 교통국)만이다. 도쿄메트로 9개 노선은 빠져 있다.
- **런던 버스**: 평일에 결과가 빈 노선 3개(969, N97, 191)는 원인을 아직 확인하지 않았다. 통학버스(6xx)는 주말에 비어 있는 게 정상이다.

## 출처와 표기 (화면·발표에 출처를 적을 때)

| 도시 | 출처 | 라이선스·조건 |
|---|---|---|
| 런던 | TfL Journey Planner timetables (TransXChange), 2026-12-06 판 | TfL Open Data. 표기: "Powered by TfL Open Data. Contains OS data © Crown copyright and database rights." |
| 파리 | Île-de-France Mobilités, `offre-horaires-tc-gtfs-idfm` (앞으로 30일 시간표) | Licence Mobilités (ODbL 기반). 출처 표기, 가공 데이터베이스를 공개하면 같은 조건 유지 |
| 뉴욕 | MTA 정적 GTFS (지하철 `gtfs_subway.zip`, 버스 6개 피드) | MTA data feed terms: MTA 서버가 아닌 곳에 두고 제공 가능, 일부만 사용 가능, 값 수정 금지, 정확성 보장 표현 금지. "MTA 에서 받은 자료를 이 저장소에서 다시 제공" 이라고 적기 |
| 싱가포르 | LTA DataMall (BusRoutes, GTFS Schedule Train) | Singapore Open Data Licence v1.0. 표기: "Contains information from LTA DataMall accessed on 15 Dec 2026, made available under the Singapore Open Data Licence version 1.0." |
| 도쿄 | 도쿄도 교통국 GTFS (Mobility Database mdb-3176, mdb-3175) | CC BY 4.0. 표기: "東京都交通局 GTFS" |

각 파일의 `metadata.sources` 에 다운로드 주소·버전이 있다.

## 좌표를 붙인 지하철 (그림 아님)

막차 파일에는 역 좌표가 없다. 공식 자료의 역 좌표와 노선 모양만 붙여 `data/international/metro.json` 에 두었다. 화면용 그림은 아니다.

| 도시 | 역 | 노선 | 좌표 출처 |
|---|---|---|---|
| 런던 | 317 | Tube 11개 + DLR | TfL Route/Sequence API |
| 뉴욕 | 491 | 29 | MTA 지하철 GTFS |
| 도쿄 | 349 | 도에이 4개 + 닛포리·도네리 라이너 + 도쿄메트로 9개(+ 마루노우치 지선) + 린카이선·유리카모메·쓰쿠바 익스프레스 | 도에이: ODPT 공개 자료 (CC BY 4.0, 2026-12-22 받음). 도쿄메트로: ODPT. 나머지 세 노선: Wikidata (CC0, 2026-12-22 받음) |
| 파리 | 321 | 메트로 16개 | 일드프랑스 GTFS (2026-12-14 받음) |

런던·뉴욕·파리는 막차 파일의 역 id 와 좌표 파일의 역 id 가 빠짐없이 맞았다. 도쿄는 `tokyo_toei_*` 막차 파일 대신 ODPT 열차 시간표에서 바로 계산한다. 그 막차 파일은 종점에 도착하는 열차까지 세어 17개 역이 실제보다 늦다 (예: 니시마고메 00:32, 실제 출발 23:49). 좌표를 짐작해서 채우지 않았다.

- 다시 만들기: 저장소 루트에서 `python3 pipeline/international/build_world_metro.py`. 도시 이름을 주면 그 도시만 다시 만들고 나머지는 그대로 둔다 (예: `... build_world_metro.py paris`).
- 도쿄 린카이선·유리카모메·쓰쿠바 익스프레스 44역은 원본 없이 `tokyo_extra_last_trains.csv`(막차)와 `tokyo_extra_stations.csv`(역 순서·위치·한국어 이름)로 만든다: `python3 pipeline/international/build_world_metro.py tokyoextra`. 이어서 `build_megamap_metro.py`. 선은 역과 역을 곧게 이은 것이다.
- 파리는 승강장(방향별) 405곳을 GTFS 의 `parent_station`(역)으로 묶었다. 같은 이름이어도 GTFS 에서 역 번호가 다르면 따로 남는다 (그래서 메트로 역 수보다 조금 많다).
- 빠짐: 싱가포르는 좌표 파일에 키가 필요하고, 키 없이 좌표를 지어 넣지 않았다. 홍콩·오사카는 원래 자료가 없다.
- 다시 만들 때 필요한 원본은 `data/raw/international/` 에 둔다 (깃 제외). 런던은 TfL API. 뉴욕은 `nyc_subway_gtfs.zip`. 도에이는 `odpt_public/` 의 `Station.json`, `Railway.json`, `TrainTimetable.json`. 파리는 `idfm_gtfs.zip` (전체 zip 이 아니어도 `routes.txt`, `stops.txt`, `trips.txt`, `shapes.txt` 만 있으면 된다).

## 좌표를 붙인 버스 막차 (그림 아님)

버스 막차 파일에도 정류장 좌표가 없다. 공식 시간표 자료의 정류장 좌표를 `stop_id` 로 붙여 도시마다 한 파일로 두었다.

| 도시 | 파일 | 노선 | 정류장 (좌표 붙음/전체) | 좌표 출처 |
|---|---|---|---|---|
| 런던 | `bus_london.json.gz` | 675 | 19,674 / 19,674 | TfL TransXChange 시간표 안의 정류장 위치 (영국 좌표계 → 위도·경도 변환) |
| 뉴욕 | `bus_nyc.json.gz` | 345 | 13,463 / 13,463 | MTA 버스 GTFS 6개 피드 `stops.txt` (2026-12-18 받음) |
| 파리 | `bus_paris.json.gz` | 1,972 | 33,445 / 33,445 | 일드프랑스 GTFS `stops.txt` (2026-12-14 받음) |
| 도쿄 | `bus_tokyo.json.gz` | 도에이 150 | 3,690 / 3,690 | 도에이 버스 GTFS `stops.txt` (mdb-3175, 2026-12-18 받음) |

파일 모양:

```
{ "note", "id", "name", "about", "credit", "time_unit", "representative_dates",
  "last_departure_source", "coord_source",
  "coverage": { "stops_in_timetable", "stops_with_coords", "stops_without_coords": [] },
  "routes": { "노선 키": { "name": "노선 이름", "night": [평일, 토, 일 24시간 운행 여부] } },
  "stops": [ { "id", "name", "lon", "lat", "last": [ { "route": "노선 키", "t": [평일, 토, 일] } ] } ] }
```

- `t` 는 그날 0시부터 센 **분**이다. 1440 이상은 자정을 넘긴 시각 (1452 = 다음 날 0:12). 운행 없는 날은 `null`. `metro.json` 과 같은 방식이다.
- 노선 키: 런던은 노선 번호, 뉴욕·파리·도쿄는 GTFS `route_id`. 파리는 회사마다 같은 번호("1" 등)가 여럿이라 이름이 아니라 키로 구분해야 한다.
- 버스는 보통 방향마다 정류장 번호가 따로다. 한 정류장에 두 방향이 다 있으면 더 늦은 시각을 썼다.
- 런던 `night: true` 노선(24시간·심야 버스)은 막차가 없다. 시각은 시간표가 다음 날로 넘어가는 지점이다.
- 런던 좌표는 Ordnance Survey 공식 변환식(OSGB36 → WGS84)으로 바꿨다. 오차는 몇 미터 안쪽이다. 시간표 XML 에 위치가 0 으로 빈 정류장은 다른 XML 에서 다시 찾고, 그래도 없으면 TfL StopPoint API 위치를 쓴다 (이번에는 API 까지 갈 필요가 없었다).
- 점검: 네 도시 모두 도시 범위 밖으로 튄 점이 없다 (파리 서쪽 끝 1.35°E 는 드뢰 근처를 다니는 실제 일드프랑스 노선). 런던 역 앞 버스 정류장과 지하철역 사이 거리는 중앙값 약 100m 다.
- 다시 만들기: 저장소 루트에서 `python3 pipeline/international/build_world_bus.py` (도시 이름을 주면 그 도시만). 원본은 `data/raw/international/` 에 둔다: `nyc_bus/gtfs_*.zip`, `toei_bus_gtfs.zip`, `idfm_gtfs.zip`, `london/bus/buses part *.zip`.
- 아직 메가맵 레이어로 그리지 않았다 (다음 작업).

## 다시 만들기 (`pipeline/international/`, 표준 라이브러리만)

저장소 루트에서 실행한다. 키는 `.env` 에서만 읽고 파일·커밋에 쓰지 않는다.

| 스크립트 | 무엇 |
|---|---|
| `build_world_metro.py` | 런던·뉴욕·도에이·파리 지하철 좌표와 막차를 붙여 `data/international/metro.json` 을 만든다 |
| `build_world_bus.py` | 네 도시 버스 정류장 좌표와 막차를 붙여 `data/international/bus_<도시>.json.gz` 를 만든다 |
| `txc_last_departures.py`, `txc_run_groups.py` | 런던 TfL TransXChange → 막차. 지하철: `python3 pipeline/international/txc_last_departures.py out.json tube data/raw/international/london/lul/tfl_1-*.xml` / 버스: `J=5 python3 pipeline/international/txc_run_groups.py out.json.gz bus "data/raw/international/london/bus/*.xml"` |
| `sg_lta_collect.py`, `sg_train_gtfs.py` | 싱가포르 버스 첫차·막차 + MRT/LRT GTFS (`.env` 의 `LTA_DATAMALL_KEY` 필요) |
| `nyc_subway_gtfs.py` | 뉴욕 지하철 GTFS → 막차 |
| `hk_mtr_poll.py`, `hk_mtr_last_trains.py` | 홍콩 MTR 실시간 API 밤사이 관측 → 역·방향별 막차. `python3 pipeline/international/hk_mtr_last_trains.py 관측.jsonl 2026-12-14 weekday` (`OUT=결과.json.gz` 로 저장) |

파리·도쿄·뉴욕 버스 결과는 이전 작업 세션에서 같은 방식(GTFS 달력 적용 → 노선·방향·정류장별 가장 늦은 출발)으로 만들었고, 그 스크립트는 이 저장소에 없다. 다시 만들 때는 `nyc_subway_gtfs.py` 를 출발점으로 쓴다.
