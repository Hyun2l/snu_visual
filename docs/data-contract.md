# 데이터 계약

파이프라인(Python)이 `data/out/*.json` 을 만들고, 웹은 그 파일만 읽는다.
실데이터가 나오기 전에는 `data/fixtures/` 의 가짜 파일로 개발한다. **모양은 둘이 같아야 한다.**
형식을 바꾸려면 리드에게 먼저 말하고 이 문서부터 고친다.

## 공통 규칙

1. **역 ID = 정규화한 역 이름** (`"서울역"`, `"강남"`). 괄호 표기는 뗀다: `"군자(능동)"` → `"군자"`.
   노선별 코드는 `lines` 안에 따로 둔다. 같은 이름의 다른 역(예: 5호선 양평 vs 경의중앙 양평)은 범위 밖이라 지금은 무시한다.
2. **시각 = 운행일 00:00부터 센 분(float)**. 자정을 넘기면 1440 이상: `24:46:30` → `1486.5`.
   변환은 `pipeline/seoul_api.py` 의 `to_min()` 하나만 쓴다.
3. **범위**: 서울교통공사 운영 1~8호선 + 9호선 2·3단계. 막차는 평일(`week: "1"`), 토요일(`week: "2"`), 휴일(`week: "3"`) 자료를 구분해 보관한다.
4. 노선 ID는 문자열 `"1"`~`"9"`.
5. 원본은 `data/raw/`(git 제외), 결과는 `data/out/`(git 포함, 작게 유지).

## stations.json — 담당: 역 마스터

```json
[{ "id": "강남", "name": "강남", "lat": 37.4979, "lon": 127.0276, "lines": { "2": "0222" } }]
```
- 출처: `subwayStationMaster`(좌표, BLDN_ID), `SearchInfoBySubwayNameService`(STATION_CD)
- BLDN_ID 와 STATION_CD 는 같은 코드 체계다 (서울역 1호선 = `0150`, 둘 다 확인함).

## lines.json — 담당: 역 마스터

```json
[{ "id": "2", "color": "#1fb35a", "loop": true, "excluded": false, "stops": ["시청", "을지로입구", "..."] }]
```
- 지도에 노선을 그리려면 **노선별 역 순서**가 필요하다. `stations.json` 만으로는 선을 못 긋는다.
- 순서는 `SearchInfoBySubwayNameService` 의 `FR_CODE`(역 외부코드, 예: 강남 `222`)로 정렬해서 만든다.
- 갈라지는 노선(2호선 성수·신정 지선, 5호선 마천 지선)은 `"id": "2a"` 처럼 따로 한 줄로 둔다.
- `excluded: true` 는 데이터 범위 밖 구간(점선 회색)이다. 색은 노선 공식 색에 가깝게.

## last_trains.json — 담당: 시간표 수집 → 리드 검증

```json
[{ "station": "강남", "line": "2", "code": "0222", "week": "1", "dir": "1", "dest": "서울대입구", "t": 1486.5 }]
```
- 출처: `SearchLastTrainTimeByIDService/{STATION_CD}/{WEEK_TAG}/{INOUT_TAG}`
- 파일은 평일 `last_trains.json`, 토요일 `last_trains_saturday.json`, 휴일 `last_trains_holiday.json`로 나눈다. 웹 화면 위쪽 요일 고르기로 바꿔 읽는다(처음엔 오늘 요일).
- **행선지(dest)마다 한 줄.** 같은 강남·내선이라도 신도림행 24:00, 서울대입구행 24:46처럼 다르다.
  화면에서 "이 역 막차"는 리드가 정한 규칙(예: 그 방면 가장 늦은 열차)으로 고른다.

## first_trains.json — 담당: 기획(LEE)
```json
[{ "station": "사당", "line": "4", "code": "0433", "week": "3", "dir": "1", "dest": "진접", "t": 332.0 }]
```
- 출처: `SearchSTNTimeTableByIDService/{STATION_CD}/{WEEK_TAG}/{INOUT_TAG}` 앞쪽 줄. `pipeline/collect_first_trains.py`
- 역·노선·요일·방향마다 가장 이른 출발 한 줄. 시각은 새벽이라 1440을 더하지 않는다(05:32 → 332).
- 출발 열차가 없는 방향(종착역 쪽)은 줄이 없다. 성수·신도림 2호선은 sample 키 한계로 비어 있다.
- 웹은 막차가 모두 떠난 뒤 카드에 "이 역 첫차"로 보여 준다. 없으면 그 줄만 안 나온다.

## ridership.json — 담당: 역 마스터

```json
{ "month": "202610", "days": 31, "rows": [{ "station": "강남", "line": "2", "on_23": 0, "on_0": 0, "on_1": 0 }] }
```
- 출처: `CardSubwayTime/{YYYYMM}` (OA-12252)
- 값은 **월 합계**다. 하루 평균은 웹에서 `/ days` 로 나눈다.
- 환승역은 개찰구 기준이라 한 노선에 몰려 잡힐 수 있다 (충무로 3호선 23시 = 2명처럼). 역 단위로 합쳐서 쓴다.

## nbus.json — 담당: 심야버스

```json
[{ "station": "강남", "routes": [{ "no": "N13", "stop_id": "122000123", "stop_name": "강남역", "walk_m": 140 }] }]
```
- 정류장 좌표: `busStopLocationXyInfo` (확인함)
- 노선↔정류장 연결: 서울 열린데이터광장 OA-1095 의 월별 파일 `서울시버스노선별정류소정보(YYYYMMDD).xlsx` (키 불필요). API 쪽은 신규 키 발급 중단.
  노선명이 `N` 으로 시작하는 줄만 쓴다.
- 도착 시간(분)은 실시간 API가 필요해서 보너스. 기본은 노선 번호와 걷는 거리만 보여 준다.

## 채팅 (Supabase) — 담당: 채팅·배포

- 표: `messages(id, uid, name, station, line, kind, text, verified, created_at)` (`name` 은 서버가 members 에서 채움) — `verified` = 📍 현장 인증 (역 300m 안에서 보냄, 좌표는 저장 안 함), `members(uid, is_admin)`, `settings(key, value)`
- 전체 정의와 권한 규칙은 [`supabase/schema.sql`](../supabase/schema.sql), 설정 순서는 [`supabase/README.md`](../supabase/README.md)
- 웹 쪽 연결은 [`web/chat.js`](../web/chat.js) 의 `connectChat()`. 화면이 받는 메시지 모양:
  ```js
  { id, uid, station: "강남", line: "2", kind: "text" | "preset", text: "탔어요", at: 1763380000000, verified: false }
  ```
- 입장은 익명 로그인 + 이름(실명) + 입장 코드. 이메일은 받지 않는다. `members(uid, name, is_admin)`
- 프론트에는 anon 키만 넣는다. service_role 키는 절대 커밋하지 않는다.
