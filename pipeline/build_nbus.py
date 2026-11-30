"""심야버스: 역 ↔ 근처 N버스 정류장 → data/out/nbus.json

    python3 pipeline/build_nbus.py

- 입력: data/manual/nbus.csv (station, route, stop_name) — 직접 조사한 값
- 정류장 좌표: busStopLocationXyInfo (XCRD 경도, YCRD 위도). data/raw/bus_stops.json 에 저장해서 재사용
- 같은 이름 정류장이 여럿이면(길 건너 양방향) 역에서 가장 가까운 것을 쓴다
- 300m 넘으면 경고 (이름을 잘못 적었을 가능성)
"""
import csv
import json
import math

from seoul_api import KEY, ROOT, fetch_all, norm_name, out_dir, save_json

csv_path = ROOT / "data/manual/nbus.csv"
rows = list(csv.DictReader(csv_path.open(encoding="utf-8")))
if not rows:
    raise SystemExit("data/manual/nbus.csv 가 비어 있음. data/manual/README.md 를 보고 채운 뒤 다시 실행")

st_file = next(p for p in (ROOT / "data/out/stations.json", ROOT / "data/fixtures/stations.json") if p.exists())
stations = {s["name"]: s for s in json.loads(st_file.read_text(encoding="utf-8"))}

cache = ROOT / "data/raw/bus_stops.json"
if cache.exists():
    stops = json.loads(cache.read_text(encoding="utf-8"))
else:
    stops, total = fetch_all("busStopLocationXyInfo")
    print(f"정류장 {len(stops)}/{total}개" + (" (sample 키: 일부만)" if KEY == "sample" else ""))
    if KEY != "sample":
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(stops, ensure_ascii=False), encoding="utf-8")
by_name = {}
for s in stops:
    by_name.setdefault(s["STOPS_NM"].strip(), []).append(s)


def meters(lat1, lon1, lat2, lon2):
    """하버사인 공식: 지구를 공으로 보고 두 좌표 사이 거리(m)"""
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


out, warn = {}, []
for r in rows:
    name, route, stop_name = norm_name(r["station"]), r["route"].strip(), r["stop_name"].strip()
    st = stations.get(name)
    if not st:
        warn.append(f"{name}: stations.json 에 없는 역")
        continue
    cands = by_name.get(stop_name, [])
    if not cands:
        warn.append(f"{name} {route}: 정류장 '{stop_name}' 을 서울시 정류장 데이터에서 못 찾음")
        continue
    best = min(cands, key=lambda s: meters(st["lat"], st["lon"], float(s["YCRD"]), float(s["XCRD"])))
    walk = round(meters(st["lat"], st["lon"], float(best["YCRD"]), float(best["XCRD"])))
    if walk > 300:
        warn.append(f"{name} {route}: 정류장까지 {walk}m (이름 확인)")
    out.setdefault(name, []).append({"no": route, "stop_id": best["STOPS_NO"], "stop_name": stop_name, "walk_m": walk})

save_json(out_dir() / "nbus.json", [{"station": k, "routes": v} for k, v in sorted(out.items())])
for w in warn:
    print("확인:", w)
