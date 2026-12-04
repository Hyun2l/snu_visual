# 막차 대합실

SNU ABS 14기 데이터 시각화 팀프로젝트 레포지토리입니다.

**▶ 배포 주소: https://hyun2l.github.io/snu_visual/** (휴대폰 가능, 한마디는 입장 코드 필요 — 단톡방 참고)

밤 11시부터 새벽 1시 30분까지만 여는 서울 지하철 막차 지도.

시간이 지나면서 막차가 끝난 노선이 하나씩 꺼지고, 역마다 "평소 이 시각에 여기서 타는 사람"이 점으로 보인다.
내 역을 고르면 막차까지 남은 시간이 줄어들고, 익명으로 한마디를 남기면 지도 위에 잠깐 떴다가 열차가 되어 노선을 따라 떠난다.
막차가 끊기면 그 역 옆에 심야버스가 나타난다.

> **지금 단계: 실제 화면(`web/`)과 수집 코드(`pipeline/`)까지 완성, 실데이터 수집만 남음 (개인 API 키 필요).**
> 지금 화면은 `data/out/` 이 비어 있어서 가짜 데이터(`data/fixtures/`)로 보인다. 실데이터가 들어오면 자동으로 바뀐다.

## 팀원이라면 여기부터

0. **[팀 공지: 지금까지 된 것 · 해야 할 것 · 사용법(휴대폰 포함)](docs/announce.md)**
0. **AI 에이전트(Copilot 등)에게 줄 파일**: 공통 규칙 [AGENTS.md](AGENTS.md) + 내 지시서 `docs/agents/<내 이름 브랜치>.md` — [hyun](docs/agents/hyun.md) · [LEE](docs/agents/LEE.md) · [Min](docs/agents/Min.md) · [Walnut](docs/agents/Walnut.md) · [jun](docs/agents/jun.md) · [kdkook](docs/agents/kdkook.md)
1. **[처음 시작하기](docs/guide/00-start.md)**: 설치, 내 브랜치, 커밋·PR, AI(Copilot) 쓰는 법. 개발 처음이어도 이것만 따라 하면 된다
2. 내 역할 가이드 (할 일, AI에게 복사해서 줄 말, 확인 방법, 발표 때 설명할 것)

| # | 역할 | 가이드 | 이슈 |
|---|---|---|---|
| 1 | 리드: 막차 규칙·검증·머지 | [01-lead](docs/guide/01-lead.md) | #1 |
| 2 | 시간표·막차 수집 | [02-timetable](docs/guide/02-timetable.md) | #2 |
| 3 | 역 마스터·노선 순서·승하차 | [03-stations](docs/guide/03-stations.md) | #3 |
| 4 | 심야버스 | [04-nbus](docs/guide/04-nbus.md) | #4 |
| 5 | 지도 화면 | [05-map](docs/guide/05-map.md) | #5 |
| 6 | 채팅·배포 | [06-chat](docs/guide/06-chat.md) | #6 |

3. 같이 지키는 것: [팀 분담과 규칙](docs/team.md), [데이터 계약](docs/data-contract.md)

## 화면 (프로토타입, 가짜 데이터)

| 막차 전: 한마디가 역 위에 떴다가 열차가 되어 떠남 | 막차 뒤: 끊긴 역 옆에 심야버스 |
| --- | --- |
| ![00:00, 한마디 말풍선과 강조된 2호선](docs/images/chat.jpg) | ![01:15, 노선이 모두 꺼지고 강남 옆에 N61 버스](docs/images/bus.jpg) |

## 진행 현황

| 항목 | 상태 | 어디 |
|---|---|---|
| 화면 프로토타입 (지도, 시간 슬라이더, 한마디 → 열차, 심야버스) | ✅ 완료 (가짜 데이터) | `makcha-demo/` |
| 공공데이터 확인 (막차, 열차번호, 승하차 0·1시, 역 좌표, 버스 정류장) | ✅ 6개 모두 확인 | `pipeline/check_sources.py`, [확인 결과](docs/data-check-latest.md) |
| 데이터 계약 + 가짜 데이터 (화면 먼저 만들 수 있게) | ✅ 완료 | [데이터 계약](docs/data-contract.md), `data/fixtures/` |
| 채팅 시작 코드 (Supabase, 익명 + 입장 코드) | ✅ 코드 완료, ⚠️ 실제 Supabase에서 미검증 | `supabase/`, `web/chat.js` |
| 역할 분담, 브랜치 6개, 이슈 6개, 역할별 가이드 | ✅ 완료 | `docs/guide/` |
| 수집·검증 스크립트 (역·노선 순서, 승하차, 막차, 심야버스, 계약 검사) | ✅ 코드 완료, sample 키로 시험 | `pipeline/collect_*.py`, `build_nbus.py`, `validate_out.py` |
| 실제 화면: 모듈 분리, JSON 읽기, 구간별 막차, 열린 역 곡선, 휴대폰 | ✅ 완료 (가짜 데이터로 확인) | `web/` |
| **실데이터 수집** | ⏳ 개인 API 키로 실행만 하면 됨 (2·3번) | `data/out/` |
| 심야버스 정류장 | ✅ 실제 데이터 반영, 역 대조만 남음 | `data/manual/nbus_stops.csv`, `pipeline/build_nbus.py` |
| 실시간 채팅 (Supabase) | ✅ 실제 프로젝트로 권한 10개·실시간·30명 동시 전송 확인 | `supabase/`, `web/chat.js` |
| 배포 주소 | ✅ GitHub Pages | https://hyun2l.github.io/snu_visual/ |
| 📍 현장 인증 배지 (역 300m 안에서 보낸 한마디, 좌표 저장 안 함) | ✅ | `web/geo.js` |

## 왜 만드나

- 막차 시각 조회는 카카오맵, 네이버지도에도 있다. 그런데 "지금 서울에서 어디가 먼저 끊기는지", "막차 직전에 사람이 어디 몰리는지"를 한눈에 보는 화면은 없다.
- 기존 서울 지하철 도달시간 지도는 평균 배차간격 기반이라 막차를 다루지 않는다.
- 카드 데이터에는 막차를 **탄 사람만** 남는다. 놓친 사람은 어디에도 기록되지 않는다. "놓쳤어요" 버튼으로 그 빈칸을 채워 보는 게 이 프로젝트에서 제일 해 보고 싶은 부분.

분위기는 "온라인 담타"에서 가져왔다. 정해진 짧은 시간, 같이 있는 느낌, 익명. 다른 점은 화면의 점이 접속자가 아니라 통계 속 승객이라는 것. 그래서 접속자가 적어도 대합실이 비어 보이지 않는다.

## 프로토타입에서 되는 것

- 시간 슬라이더 / 재생: 22:30 ~ 01:30, 막차가 끝난 구간은 어둡게
- 역별 승객 점: 23시대·00시대 승차 인원 기준
- 내 역 카운트다운: 막차 10분 전부터 빨간색, 막차가 떠나면 가장 가까운 열린 역 안내
- 막차가 끊긴 역 옆에 심야버스 아이콘. 내 역이면 크게 뜨고 "N61 11분 뒤", 버스가 없는 역이면 가장 가까운 정류장 역까지 점선
- 데이터 범위 밖 구간(코레일 1호선, 9호선 1단계)은 점선 회색
- 한마디: 역 위 말풍선 7초 → 작은 열차가 되어 노선을 따라 떠남, 그동안 그 노선만 강조 (동시에 3개, 60자, 3초에 한 번)

## 실행

```bash
# 프로토타입 (파일 하나, 바로 열림. 한마디는 예시만 보임)
open makcha-demo/index.html

# 데이터 소스 확인 (키 없으면 sample 키로 5건씩)
cp .env.example .env
python3 pipeline/check_sources.py

# 실제 화면 (모듈이라 로컬 서버 필요)
python3 -m http.server 8000
# 브라우저: http://localhost:8000/web/            ← 지도
#          http://localhost:8000/web/?data=fixtures  ← 가짜 데이터 강제
#          http://localhost:8000/web/chat-test.html  ← 채팅만 시험

# 실데이터 만들기 (.env 에 SEOUL_API_KEY 필요)
python3 pipeline/collect_stations.py
python3 pipeline/collect_ridership.py
python3 pipeline/collect_timetable.py
python3 pipeline/validate_out.py
```

## 데이터

| 데이터 | 출처 | 용도 | 확인 |
| --- | --- | --- | --- |
| 역별 막차 (행선지별) | 서울 열린데이터광장 `SearchLastTrainTimeByIDService` | 막차 시각 | ✅ |
| 역별 열차 시간표 (열차번호 포함) | `SearchSTNTimeTableByIDService` | 도달 범위 (보너스) | ✅ |
| 역 좌표 | `subwayStationMaster` | 지도 | ✅ |
| 역 코드·외부코드 | `SearchInfoBySubwayNameService` | 데이터 잇기, 노선 순서 | ✅ |
| 시간대별 승하차 | [OA-12252](https://data.seoul.go.kr/dataList/OA-12252/S/1/datasetView.do) `CardSubwayTime` | 승객 점 | ✅ |
| 버스 정류장 좌표 | `busStopLocationXyInfo` | 심야버스 위치 | ✅ |
| N버스 노선별 정류장 (좌표 포함) | [OA-1095](https://data.seoul.go.kr/dataList/OA-1095/F/1/datasetView.do) 월별 파일 (키 불필요) | 심야버스 안내 | ✅ 받아서 반영 (18개 노선, 2,228 정류장) |

확인하면서 알게 된 것:
- **역의 막차 하나로는 틀린다.** 영등포구청 5호선은 00:39 열차가 있지만 애오개행(회차)이다. 상일동 방면은 00:01이 마지막. 그래서 지도는 **구간마다** 그 구간을 지나는 가장 늦은 열차로 꺼진다 (`web/data.js` 의 `segments`)
- 막차는 **행선지마다 다르다** (강남 내선: 신도림행 24:00, 서울대입구행 24:46). 화면에 보일 "대표 막차" 규칙이 필요하다
- 승하차 값은 **월 합계**다. 하루 평균은 일수로 나눈다
- 역 좌표와 시간표의 역 코드는 같은 체계다 (서울역 1호선 = `0150`). 이름 대신 코드로 붙일 수 있다
- 범위는 서울교통공사 운영 구간만. 코레일 구간, 신분당선, 9호선 1단계는 빠진다

## 할 일

**1단계 (MVP)**: 실제 역 좌표 + 실제 막차 + 시간 슬라이더 + 배포 주소
- [ ] 개인 키로 수집 실행: 역·노선 순서·승하차 (#3), 막차 (#2)
- [ ] `validate_out.py` 통과, 못 맞춘 이름·지선 경고 0개 (#3)
- [x] 구간별 막차 규칙 (`web/data.js`)
- [ ] 막차 20곳 카카오맵 대조 (#1)
- [x] 화면 모듈화, JSON 읽기, 휴대폰 폭 (#5)
- [x] GitHub Pages 배포 (#6)

**2단계**: 승객 점(실데이터), 채팅 연결, 심야버스 정적 안내 (#3, #4, #6)

**보너스**: 환승 포함 도달 범위, 심야버스 실시간 도착, "놓쳤어요" 역별 집계

## 한계

- 시간표 기준이라 실제 운행과 다를 수 있다. 공사, 파업, 임시 연장은 반영 안 됨
- "닿을 수 있는 역"이지 "집에 갈 수 있는지"가 아니다. 역에서 집까지는 빠진다
- 승하차 인원은 월 평균이라 오늘 밤 실제 인원과 다르다
- "놓쳤어요"는 약 30명이 누르는 값이라 통계가 아니다. 기능으로만 보여 준다
- 막차 시각 공식 안내가 아니다

## 폴더

```
makcha-demo/        프로토타입 한 장 (화면 시안, 데이터는 가짜)
pipeline/           Python 수집·정제 (표준 라이브러리만)
  seoul_api.py        서울 열린데이터광장 호출 공통 코드, 범위·이름 규칙
  check_sources.py    데이터 소스가 기대한 모양인지 확인
  collect_stations.py 역 좌표·코드 → stations.json, lines.json
  collect_ridership.py 승하차 → ridership.json
  collect_timetable.py 막차 → last_trains.json
  extract_nbus_stops.py 버스 노선별 정류소 xlsx → N버스 정류장 csv
  xlsx_lite.py        외부 라이브러리 없이 xlsx 읽기
  build_nbus.py       N버스 정류장 + 역 좌표 → nbus.json (300m 안)
  validate_out.py     결과가 계약을 지키는지 검사
data/
  fixtures/         가짜 데이터 (계약과 같은 모양, 화면 개발용)
  out/              실제 결과 JSON (커밋함)
  manual/           손으로 모은 데이터 (예: 심야버스)
  raw/              API 원본 (커밋 안 함)
web/                실제 화면 (로컬 서버로 열기)
  index.html          화면 뼈대·스타일
  main.js             시작점: 데이터 → 지도 → 채팅 → 매 프레임
  data.js             JSON 읽기, 구간별 막차 계산, 버스·열린 역 계산
  map.js              노선·역·승객 점·심야버스 그리기
  bubbles.js          한마디 말풍선 → 열차
  panel.js            내 역 카드, 시간 레일, 열린 역 곡선
  chat-utils.js       채팅 순수 함수 (금칙어, 속도 조절, 닉네임)
  geo.js              📍 현장 인증: 역까지 거리 계산 (브라우저 안에서만)
  chat.js             채팅 연결 (Supabase)
  chat-test.html      채팅만 시험하는 페이지
  config.example.js   Supabase 주소·anon 키 자리
supabase/           채팅 표·권한 규칙(schema.sql), 설정 순서(README)
docs/
  guide/            처음 시작하기 + 역할별 가이드
  team.md           분담과 규칙
  data-contract.md  JSON 모양 약속
  images/           README 화면 사진
```
