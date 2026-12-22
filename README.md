# 막지노선 — Seoul Last-Train Map

밤 11시부터 새벽 1시 30분까지 서울 지하철 막차가 어떤 순서로 끝나는지 지도로 보여 주고, 같은 시간 역에 남은 사람들이 한마디를 나누는 웹 서비스입니다.

**▶ [hyun2l.github.io/snu_visual/makcha-web](https://hyun2l.github.io/snu_visual/makcha-web/)** · SNU ABS 14기 데이터 시각화 팀 프로젝트

> **팀원 안내:** 작업하고 확인하는 링크는 **[발표용 talk.html](https://hyun2l.github.io/snu_visual/makcha-web/talk.html) 하나**입니다. 화면 코드는 `makcha-web/` 에만 있습니다. 옛 버전(`web/`, `makcha-demo/`)은 12/22 `legacy/` 로 옮겼고 고치지 않습니다. 자세한 규칙은 [AGENTS.md](AGENTS.md) 맨 위에 있습니다.

| 막차 직전 · 00:45 | 막차 뒤 · 01:05 |
|---|---|
| <img src="docs/images/app-phone.jpg" width="300" alt="휴대폰 화면: 강남 막차까지 9분, 서울대입구행은 1분 남음"> | <img src="docs/images/app-desktop.jpg" alt="데스크톱 화면: 노선이 대부분 꺼지고, 노란 점이 심야버스 정류장이 있는 역, 내 역 옆에 N61 버스"> |
| **막차의 80%가 00:42~00:58, 17분 사이에 끝납니다.** 같은 역이라도 행선지마다 막차가 달라서(강남: 서울대입구행 00:46, 삼성행 00:54) 구간별로 꺼집니다. | **막차가 끝난 뒤 300m 안에 심야버스 정류장이 없는 역은 249곳 중 75곳입니다.** 노란 점이 없는 역이 그 사각지대입니다. |

**Limitations:**
- 막차는 평일 **시간표** 기준입니다. 공사·파업·임시 연장은 반영되지 않습니다.
- 승차 인원은 2026년 11월 **월 합계를 일수로 나눈 평균**입니다. 오늘 밤 실제 인원이 아닙니다.
- 범위는 서울교통공사 1~8호선입니다. 코레일 구간, 9호선, 신분당선은 빠집니다.
- 역과 정류장 거리는 **직선거리**입니다. 실제로 걷는 길은 더 깁니다.
- 한마디의 📍(현장 인증)는 브라우저 위치라 속일 수 있고, "놓쳤어요"는 약 30명이 누르는 값이라 통계가 아닙니다.

---

## Details

<details>
<summary>할 수 있는 것</summary>

- **막차 지도**: 아래 시간 레일의 슬라이더나 ▶ 재생으로 22:30~01:30을 움직이면 막차가 지난 구간이 흐려집니다. 레일의 곡선은 아직 막차가 남은 역 수입니다. 역 원 크기는 자정 무렵 이용객 수입니다.
- **내 역 카드**: 역을 고르거나 지도에서 누르면 막차 시각, 행선지별 마지막 열차, 남은 시간, 평소 10분당 승차 인원이 보입니다.
- **막차가 끝나면**: 심야버스 정류장이 300m 안에 있는 역에 노란 점이 켜지고, 내 역 옆에 가장 가까운 N버스와 거리(예: N61 · 108m)가 뜹니다. 카드에는 아직 열려 있는 가까운 역이 나옵니다.
- **지금 모드**: 레일의 `지금` 또는 지도의 `🚇 실시간 열차`를 누르면 데모 시계 대신 실제 시각으로 바뀌고, 지금 달리는 열차가 작은 점으로 보입니다(막차는 노랗게 빛남, 밤에만). `데모로`를 누르거나 슬라이더를 만지면 돌아옵니다.
- **한마디**: 이름과 입장 코드로 들어와 버튼(달리는 중·탔어요·놓쳤어요)이나 글로 역 위에 말풍선을 띄웁니다. 📍를 켜면 역 근처일 때 현장 인증 배지가 붙습니다. 위쪽에 지금 접속자 수가 보입니다.

</details>

<details>
<summary>데이터</summary>

| 데이터 | 출처 | 기준 |
|---|---|---|
| 역 좌표·역 코드 | 서울 열린데이터광장 `subwayStationMaster`, `SearchInfoBySubwayNameService` | 역 249곳, 노선 11줄(지선 포함) |
| 막차 (행선지별) | `SearchLastTrainTimeByIDService` | 평일 1,905건, 토요일 2,005건, 휴일 2,002건 |
| 첫차 (역·방향별) | `SearchSTNTimeTableByIDService` 앞 5줄 (`pipeline/collect_first_trains.py`) | 평일·토요일·휴일 1,615건 (성수·신도림 빔) |
| 시간대별 승차 | [OA-12252](https://data.seoul.go.kr/dataList/OA-12252/S/1/datasetView.do) `CardSubwayTime` | 2026년 11월, 역 241곳 |
| 심야버스 정류장 | [OA-1095](https://data.seoul.go.kr/dataList/OA-1095/F/1/datasetView.do) 노선별 정류소 파일 | 2026-11-02판, N버스 18개 노선 |
| 실시간 열차 위치 | 서울시 실시간 지하철 위치 API | 60초마다 갱신 |

파일 설명과 남은 확인 사항은 [데이터 요약](docs/data-release-notes.md), 출처 표기는 [이용 조건 메모](docs/data-usage-notes.md), 파일 형식은 [데이터 계약](docs/data-contract.md)에 있습니다.

</details>

<details>
<summary>실행·구조</summary>

```bash
python3 -m http.server 8000        # http://localhost:8000/makcha-web/
cp .env.example .env               # 서울 열린데이터광장 인증키 (데이터 다시 받을 때만)
python3 pipeline/check_sources.py  # API 확인
python3 pipeline/validate_out.py   # data/out 형식 검사
```

```
makcha-web/ 서비스 화면 (HTML·CSS·JS, 빌드 없음). 새 기능은 모두 여기
legacy/     옛 버전 (web/, makcha-demo/). 고치지 않음
pipeline/   데이터 수집·정제 (Python 표준 라이브러리)
data/out/   화면이 읽는 실데이터 JSON
supabase/   채팅 DB 규칙, 실시간 열차 중계 함수, 테스트
docs/       데이터 계약, 가이드, 확인 결과
```

화면은 GitHub Pages(`main`)로, 채팅·접속자·실시간 열차는 Supabase로 동작합니다.

</details>

<details>
<summary>같이 작업하기</summary>

- `main`은 곧 배포 사이트라 보호되어 있습니다. 작업마다 `이름/할일` 브랜치를 만들고 **PR**로 올립니다. 화면은 `makcha-web/` 에만 만들고, 바뀌면 스크린샷을 붙입니다.
- AI 에이전트(Copilot 등)에게는 [AGENTS.md](AGENTS.md)를 먼저 읽게 합니다.
- 처음이면 [처음 시작하기](docs/guide/00-start.md)부터 봅니다.

</details>
