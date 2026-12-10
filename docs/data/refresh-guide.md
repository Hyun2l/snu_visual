# 데이터 최신성 유지 방법

확인일: 2026-12-08

수집 코드는 최신 공개 자료를 요청할 수 있지만, 이 프로젝트에는 자동 예약 실행이 없습니다. 아래 공식 주기대로 원천 자료를 확인하고 수동으로 수집·검증해야 합니다.

## 공식 페이지에서 확인한 갱신 정보

| 데이터 | 공식 안내 / 현재 확인한 자료 | 프로젝트에서 할 일 |
|---|---|---|
| 승하차 인원 (OA-12252) | [공식 페이지](https://data.seoul.go.kr/dataList/OA-12252/S/1/datasetView.do)에 매월 5일 전월 자료 갱신이라고 안내되어 있습니다. 현재 수집 결과는 2026년 11월 자료입니다. | 매월 5일 이후 `python3 pipeline/collect_ridership.py`를 실행합니다. 스크립트가 최근 6개월 중 자료가 있는 가장 최신 월을 찾습니다. |
| 막차 시간표 API (OA-108) | [공식 페이지](https://data.seoul.go.kr/dataList/OA-108/A/1/datasetView.do)는 서울교통공사 1~8호선 막차 API를 설명하지만 정기 갱신 주기는 안내하지 않습니다. 포털 검색 목록의 수정일은 2026-12-08입니다. 수정일은 실제 운행표의 적용일과 같다고 단정하지 않습니다. | 고정 주기는 없다고 보고 매월 페이지 수정일을 확인하고, 운행 변경 공지가 있으면 `python3 pipeline/collect_timetable.py --refresh`로 다시 받습니다. |
| 전체 열차운행시각표 파일 (OA-22522) | [공식 페이지](https://data.seoul.go.kr/dataList/OA-22522/S/1/datasetView.do)의 내려받기 파일은 `250930` 기준이며 페이지의 데이터 갱신일은 2026-11-23입니다. 이 파일은 프로젝트의 평일 막차 API와 별도 자료입니다. | 이 페이지의 파일 기준일과 API의 수정일을 혼동하지 말고, 열차번호 기반 전체 시간표 기능을 사용할 때 별도로 확인합니다. |
| 전체 기관 도시철도 운행정보 (KRIC) | [KRIC 파일 페이지](https://openapi.kric.go.kr/rips/M_01_01/detail.do?id=900)의 현재 파일 기준명은 `전체_도시철도운행정보_20260630`, 페이지 수정일은 2026-10-12이며 정기 갱신 주기는 “없음”입니다. 노선별 실제 기준일은 서로 다릅니다. | 매월 [KRIC 파일 목록](https://openapi.kric.go.kr/rips/M_01_01/intro.do)을 확인하고 새 파일의 노선별 `데이터기준일자`를 비교합니다. 전체 노선 분석과 변환 전 주의점은 [KRIC 파일 분석](./kric-rail-timetable.md)을 참고합니다. 원본은 `data/raw/`에만 두고 커밋하지 않습니다. |
| N버스 노선·정류소 (OA-1095) | [공식 페이지](https://data.seoul.go.kr/dataList/OA-1095/F/1/datasetView.do)는 공개 주기를 “비정기(수시, 자료변경시)”로 안내합니다. 현재 최신 파일 기준일은 2026-11-02입니다. | 매월 페이지를 확인하고 더 새로운 기준일 파일이 있으면 내려받아 다시 추출합니다. |

## 정기 확인 절차

1. **매월 5일 이후 승하차 갱신**: `python3 pipeline/collect_ridership.py`. 실행 결과의 월이 이전 결과보다 최신인지 확인합니다.
2. **막차 최신화 확인**: 매월 OA-108 페이지의 수정일을 살펴보고, 지하철 운행 변경 공지가 있으면 `python3 pipeline/collect_timetable.py --refresh`를 실행합니다. `--refresh`는 `data/raw/last/`의 오래된 캐시를 건너뛰고 API를 다시 호출합니다.
3. **버스 파일 확인**: OA-1095에 현재 `nbus_stops.csv`보다 새로운 기준일 파일이 있으면 `data/raw/bus/`에 저장하고, 아래 명령을 차례로 실행합니다.
   - `python3 pipeline/extract_nbus_stops.py data/raw/bus/<다운로드한 파일명>.xlsx`
   - `python3 pipeline/build_nbus.py`
4. **KRIC 시간표 파일 확인**: 매월 KRIC 파일 목록에서 새 파일을 확인하고, 파일명 외에도 노선별 `데이터기준일자`를 비교합니다. 이 파일은 현재 앱 데이터 계약과 다르므로, 역·노선·운행 유형을 대조하고 리드와 반영 범위를 합의하기 전에는 `data/out/`으로 변환하거나 교체하지 않습니다. 상세 내용은 [KRIC 파일 분석](./kric-rail-timetable.md)을 참고합니다.
5. **역·노선 변경 확인**: 신설역·노선 변경 공지가 있거나 역 마스터 API 자료가 바뀌면 `python3 pipeline/collect_stations.py`를 실행한 뒤 `python3 pipeline/build_nbus.py`도 다시 실행합니다.
6. 수집 후 `python3 pipeline/validate_out.py`를 실행하고, `docs/data/release-notes.md`에 자료 기준 월 또는 파일 기준일을 기록합니다.

## 꼭 알아둘 점

- API 키는 데이터를 실시간으로 만들어 주는 것이 아니라 API 접근을 허용합니다. 실제 최신성은 제공기관이 공개한 자료에 달려 있습니다.
- `collect_timetable.py`는 기본 실행에서 `data/raw/last/` 캐시를 재사용합니다. 새 자료를 받으려면 `--refresh`를 붙여야 합니다.
- 막차 자료는 시간표 기준이며 실시간 운행 변경을 반영하지 않습니다. 승하차는 월 합계이고, N버스 자료에는 실시간 도착 정보가 없습니다.
- 수집은 현재 수동입니다. 팀에서 갱신 담당자를 정하고, 매월 확인 결과를 PR로 검토받은 뒤 `data/out/`을 반영합니다.
