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
| 홍콩 | ⚠️ MTR 10개 노선 **평일만**, 실시간 API 관측값 (토·일은 2026-12-19·20 밤 관측 후 추가) | ⚠️ 2,400개 노선, **배차 간격으로 계산한 추정값** | `hong_kong_mtr_*`, `hong_kong_bus_*` | 지하철 2026-12-14(월) 밤 관측, 버스 2026-12-16 / 12-19 / 12-20 |
| 오사카 | ❌ 제외 | ❌ 제외 | `osaka_excluded_20261214.json` | — |

### 빠진 것과 이유
- **오사카 (제외)**: Osaka Metro·오사카 시티버스 모두 공개 시간표 파일이 없다. 회사 사이트는 허가 없는 사용·전재·배포를 금지한다. 확인한 곳은 `osaka_excluded_20261214.json`.
- **도쿄메트로 (보류)**: 공식 GTFS 가 ODPT(일본 공공교통 오픈데이터센터)에 있지만 개발자 계정 승인이 필요하다 (현재 승인 대기). 라이선스(공공교통 오픈데이터 기본 라이선스 8조)는 원본을 거의 복원할 수 있는 형태의 재배포를 금지한다. 역별 막차만 뽑은 표는 원본을 복원할 수 없지만, 공개 저장소에 올릴지는 리드와 정한다.
- **홍콩 MTR (평일만)**: MTR 은 정적 시간표를 공개하지 않고 실시간 "다음 열차" API 만 있다. 2026-12-14(월) 밤 23:06~02:16(홍콩 시간)에 121개 역·노선을 약 2분 30초마다 조회해(76회) 역·방향별 마지막 열차를 기록했다 → `hong_kong_mtr_last_trains_weekday_20261214.json.gz` (10개 노선, 역·방향 217개, 216개 확인). 토·일 값은 토·일 밤에 같은 방법으로 관측해야만 얻을 수 있어서 2026-12-19(토)·20(일) 밤에 수집해 이 PR 에 추가한다. 공개 데이터(DATA.GOV.HK 의 MTR 데이터 4종)에는 시간표가 없다. MTR 홈페이지의 역별 첫차·막차 안내는 이용 조건(5조: 개인·비상업 용도만, 사전 서면 허가 없는 복제·배포 금지) 때문에 쓰지 않았다. 경전철(Light Rail)·MTR 버스는 없다.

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
- **홍콩 버스**: 원본이 배차 간격(frequencies) 기반이라 막차 시각이 **추정값**이다. 중간 정류장 시각이 비어 있는 경우가 많아 시각이 있는 정류장만 넣었다.
- **홍콩 MTR**: 시간표가 아니라 **그날 밤 한 번 관측한 값**이다(그날 지연·변경이 섞일 수 있음). 시각은 API 가 알려 준 역 도착 예정 시각이다. 운행이 끝날 무렵 API 가 한 번만 엉뚱한 시각을 내거나(예: 01:55), 조회 시각을 그대로 열차처럼 계속 내놓는 경우(디즈니선)가 있어서, 두 번 이상 조회에서 같은 열차로 보이고 미리 예고된 시각만 썼다. 그 뒤 조회에서 그날 열차가 더 없으면(빈 목록이거나 다음 날 첫차만 보이면) `last_train_confirmed: true`. 디즈니선 디즈니랜드역 UP 1개만 확인되지 않았다. 중간에 네트워크가 끊겨 일부 회차가 빠졌다(23:38, 00:23~00:35, 01:23~01:25 무렵).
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
| 홍콩 버스 | 운수서(Transport Department) 대중교통 배차 GTFS, DATA.GOV.HK | DATA.GOV.HK 이용 조건: 상업·비상업 재사용 가능, 출처 표기 |
| 홍콩 MTR | MTR 실시간 열차 정보(Next Train API), DATA.GOV.HK | DATA.GOV.HK 이용 조건. 표기: "Data from MTR Corporation Limited via DATA.GOV.HK" |

각 파일의 `metadata.sources` 에 다운로드 주소·버전이 있다.

## 다시 만들기 (`pipeline/international/`, 표준 라이브러리만)

저장소 루트에서 실행한다. 키는 `.env` 에서만 읽고 파일·커밋에 쓰지 않는다.

| 스크립트 | 무엇 |
|---|---|
| `txc_last_departures.py`, `txc_run_groups.py` | 런던 TfL TransXChange → 막차. 지하철: `python3 pipeline/international/txc_last_departures.py out.json tube data/raw/international/london/lul/tfl_1-*.xml` / 버스: `J=5 python3 pipeline/international/txc_run_groups.py out.json.gz bus "data/raw/international/london/bus/*.xml"` |
| `sg_lta_collect.py`, `sg_train_gtfs.py` | 싱가포르 버스 첫차·막차 + MRT/LRT GTFS (`.env` 의 `LTA_DATAMALL_KEY` 필요) |
| `nyc_subway_gtfs.py` | 뉴욕 지하철 GTFS → 막차 |
| `hk_mtr_poll.py`, `hk_mtr_last_trains.py` | 홍콩 MTR 실시간 API 밤사이 관측 → 역·방향별 막차. `python3 pipeline/international/hk_mtr_last_trains.py 관측.jsonl 2026-12-14 weekday` (`OUT=결과.json.gz` 로 저장) |

파리·도쿄·홍콩 버스·뉴욕 버스 결과는 이전 작업 세션에서 같은 방식(GTFS 달력 적용 → 노선·방향·정류장별 가장 늦은 출발)으로 만들었고, 그 스크립트는 이 저장소에 없다. 다시 만들 때는 `nyc_subway_gtfs.py` 를 출발점으로 쓴다.
