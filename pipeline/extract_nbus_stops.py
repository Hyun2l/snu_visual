"""서울시 버스노선별 정류소 파일(xlsx)에서 N버스(심야버스) 정류장만 뽑는다 → data/manual/nbus_stops.csv

    python3 pipeline/extract_nbus_stops.py data/raw/bus/route_stops_20261102.xlsx

- 원본: 서울 열린데이터광장 OA-1095 "서울시버스노선별정류소정보(YYYYMMDD).xlsx" (키 불필요, 약 3MB)
  원본은 data/raw/ 에 두고 커밋하지 않는다. 뽑은 csv(작음)만 커밋한다.
- 원본 열: ROUTE_ID, 노선명, 순번, NODE_ID, ARS_ID, 정류소명, X좌표(경도), Y좌표(위도)
"""
import csv
import sys

from seoul_api import ROOT
from xlsx_lite import read_rows

src = sys.argv[1] if len(sys.argv) > 1 else sorted((ROOT / "data/raw/bus").glob("*.xlsx"))[-1]
rows = read_rows(src)
hdr = next(rows)
want = ["ROUTE_ID", "노선명", "순번", "NODE_ID", "ARS_ID", "정류소명", "X좌표", "Y좌표"]
if hdr[: len(want)] != want:
    raise SystemExit(f"열 이름이 예상과 다름: {hdr}")

out = ROOT / "data/manual/nbus_stops.csv"
n = 0
with out.open("w", encoding="utf-8", newline="") as f:
    w = csv.writer(f)
    w.writerow(["route", "seq", "node_id", "ars_id", "stop_name", "lon", "lat"])
    for r in rows:
        if len(r) >= 8 and str(r[1]).startswith("N"):
            w.writerow([r[1], r[2], r[3], r[4], r[5], round(float(r[6]), 6), round(float(r[7]), 6)])
            n += 1
print(f"N버스 정류장 {n}줄 → {out.relative_to(ROOT)} (원본: {src})")
