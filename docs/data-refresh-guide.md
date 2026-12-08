# 데이터 최신성 유지 방법

현재 수집은 자동 예약 실행이 아닙니다. 배포 전에 아래 순서로 사람이 최신 자료를 확인하고 다시 만들어야 합니다.

## 매월 갱신

1. **승하차 인원**: 서울 열린데이터광장은 보통 매월 5일 전월 자료를 갱신합니다. 갱신된 뒤 `python3 pipeline/collect_ridership.py`를 실행하면 최근 제공 월을 찾아 `ridership.json`을 다시 만듭니다.
2. **막차**: 시간표 변경 공지나 학기·계절 운행 변경이 있을 때 `python3 pipeline/collect_timetable.py --refresh`를 실행합니다. `--refresh`가 없으면 `data/raw/last/`의 이전 원자료 캐시를 계속 재사용할 수 있습니다.
3. **역 좌표·노선 순서**: 역 신설·출입구/좌표 변경 또는 노선 변경 공지가 있을 때 `python3 pipeline/collect_stations.py`를 다시 실행합니다.
4. **N버스 정류소**: [OA-1095 공식 페이지](https://data.seoul.go.kr/dataList/OA-1095/F/1/datasetView.do)에 더 새로운 기준일의 파일이 있는지 확인합니다. 새 XLSX를 `data/raw/bus/`에 내려받아 `python3 pipeline/extract_nbus_stops.py <새 파일 경로>`와 `python3 pipeline/build_nbus.py`를 차례로 실행합니다.
5. 수집 후 `python3 pipeline/validate_out.py`를 실행하고, 누락·경고 및 기준 월/파일 기준일을 [실데이터 요약](./data-release-notes.md)에 갱신합니다.

## 화면과 발표에 표시

- 승하차 자료의 기준 월을 표시하고, 월 합계인지 일평균인지 구분합니다.
- N버스는 데이터 파일의 기준일을 표시합니다. 정류소 연결은 실시간 도착 정보가 아닙니다.
- 막차는 시간표/API 자료의 기준일과 평일·토요일·휴일 구분을 명시합니다. 현재 배포 데이터는 평일 자료입니다.
- API 제공 주기나 파일 날짜가 명시되지 않은 자료는 최신이라고 추정하지 말고, 공식 페이지의 마지막 수정일과 조회일을 기록합니다.
