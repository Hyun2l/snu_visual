"""심야버스: 역 ↔ 근처 N버스 정류장 → nbus.json

    python3 pipeline/build_nbus.py                 # 역은 data/out (없으면 data/fixtures)
    python3 pipeline/build_nbus.py --radius 300

- 입력: data/manual/nbus_stops.csv (extract_nbus_stops.py 로 만든 N버스 정류장, 좌표 포함)
- 역에서 radius(m) 안에 있는 N버스 정류장을 찾고, 노선마다 가장 가까운 정류장 하나만 남긴다
- 결과는 역 파일과 같은 폴더에 쓴다 (data/out/stations.json 이면 data/out/nbus.json)
"""
import argparse
import csv
import json
import math

from seoul_api import ROOT, save_json

ap = argparse.ArgumentParser()
ap.add_argument("--radius", type=int, default=300, help="역에서 정류장까지 최대 거리(m)")
args = ap.parse_args()

st_file = next(p for p in (ROOT / "data/out/stations.json", ROOT / "data/fixtures/stations.json") if p.exists())
stations = json.loads(st_file.read_text(encoding="utf-8"))
stops = list(csv.DictReader((ROOT / "data/manual/nbus_stops.csv").open(encoding="utf-8")))
print(f"역 {len(stations)}개 ({st_file.relative_to(ROOT)}), N버스 정류장 {len(stops)}줄")


def meters(lat1, lon1, lat2, lon2):
    """하버사인 공식: 지구를 공으로 보고 두 좌표 사이 거리(m)"""
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


out = []
for s in stations:
    best = {}   # 노선 → 가장 가까운 정류장
    for b in stops:
        d = meters(s["lat"], s["lon"], float(b["lat"]), float(b["lon"]))
        if d <= args.radius and (b["route"] not in best or d < best[b["route"]][0]):
            best[b["route"]] = (d, b)
    if best:
        routes = sorted(({"no": k, "stop_id": v[1]["ars_id"], "stop_name": v[1]["stop_name"], "walk_m": round(v[0])} for k, v in best.items()),
                        key=lambda r: (r["walk_m"], r["no"]))
        out.append({"station": s["id"], "routes": routes})

save_json(st_file.parent / "nbus.json", out)
print(f"N버스가 {args.radius}m 안에 있는 역 {len(out)}/{len(stations)}개")
miss = [s["id"] for s in stations if s["id"] not in {o["station"] for o in out}]
print("없는 역(예):", miss[:15])
