# 손으로 모은 / 원본에서 뽑은 데이터

## nbus_stops.csv — N버스(심야버스) 정류장 전체

- 원본: 서울 열린데이터광장 [OA-1095](https://data.seoul.go.kr/dataList/OA-1095/F/1/datasetView.do) "서울시버스노선별정류소정보(20261102).xlsx" (키 불필요, 약 3MB)
- `python3 pipeline/extract_nbus_stops.py <xlsx 경로>` 로 노선명이 `N` 으로 시작하는 줄만 뽑았다 (2,228줄, N버스 18개 노선)
- 열: route(노선), seq(순번), node_id, ars_id(정류소 번호), stop_name, lon(경도), lat(위도)
- 원본 xlsx 는 `data/raw/bus/` 에 두고 커밋하지 않는다. 새 달 파일이 나오면 받아서 다시 뽑으면 된다

다음 단계: `python3 pipeline/build_nbus.py` → 역 300m 안 N버스 정류장 → `nbus.json`
