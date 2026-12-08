"""역 마스터와 노선 순서를 만든다 → data/out/stations.json, data/out/lines.json

    python3 pipeline/collect_stations.py

- 좌표: subwayStationMaster (BLDN_ID, BLDN_NM, ROUTE, LAT, LOT)
- 코드·순서: SearchInfoBySubwayNameService (STATION_CD, STATION_NM, LINE_NUM, FR_CODE)
- BLDN_ID 와 STATION_CD 는 같은 번호 체계라서 이름이 아니라 코드로 붙인다.
- 노선 순서는 FR_CODE(외부코드) 숫자 순. '211-1' 같은 가지 번호, 'P549' 같은 글자 앞머리는 지선으로 따로 뺀다.
"""
import re
from collections import defaultdict

import json

from seoul_api import ROOT, KEY, LINE_COLORS, fetch_all, in_scope, line_id, norm_name, out_dir, save_json

master, total_m = fetch_all("subwayStationMaster")
info, total_i = fetch_all("SearchInfoBySubwayNameService")
print(f"좌표 {len(master)}/{total_m}행, 코드 {len(info)}/{total_i}행" + ("  (sample 키: 일부만)" if KEY == "sample" else ""))

coord = {r["BLDN_ID"]: (float(r["LAT"]), float(r["LOT"])) for r in master if r.get("LAT") and r.get("LOT")}
# 코드에 좌표가 없으면 같은 이름 역(다른 노선)의 좌표를 쓴다. 예: 까치산 2호선 0200 → 5호선 까치산 좌표
by_name_coord = {}
for r in master:
    if r.get("LAT") and r.get("LOT"):
        by_name_coord.setdefault(norm_name(r["BLDN_NM"]), (float(r["LAT"]), float(r["LOT"])))
lines_fix_path = ROOT / "pipeline/lines_fix.json"
lines_fix = json.loads(lines_fix_path.read_text(encoding="utf-8")) if lines_fix_path.exists() else {}

stations = {}                 # 이름 → {id, name, lat, lon, lines}
by_line = defaultdict(list)   # 노선 → [(FR_CODE, 이름)]
no_coord = []

for r in info:
    code, line = r["STATION_CD"], line_id(r["LINE_NUM"])
    if not in_scope(code, line):
        continue
    name = norm_name(r["STATION_NM"])
    if code not in coord and name not in by_name_coord:
        no_coord.append(f"{name} {line}호선 {code}")
        continue
    lat, lon = coord.get(code) or by_name_coord[name]
    s = stations.setdefault(name, {"id": name, "name": name, "_pts": [], "lines": {}})
    s["_pts"].append((lat, lon))
    s["lines"][line] = code
    by_line[line].append((r["FR_CODE"], name))

# 환승역은 노선별 좌표가 조금씩 달라서 평균을 쓴다
out_st = []
for s in sorted(stations.values(), key=lambda s: s["name"]):
    pts = s.pop("_pts")
    s["lat"] = round(sum(p[0] for p in pts) / len(pts), 6)
    s["lon"] = round(sum(p[1] for p in pts) / len(pts), 6)
    out_st.append({k: s[k] for k in ("id", "name", "lat", "lon", "lines")})


def parse_fr(fr):
    """'222' → ('', 222, None), '211-1' → ('', 211, 1), 'P549' → ('P', 549, None)"""
    m = re.match(r"^([A-Z]*)(\d+)(?:-(\d+))?$", str(fr).strip())
    if not m:
        return None
    return m.group(1), int(m.group(2)), int(m.group(3)) if m.group(3) else None


out_lines, warn = [], []
for line in sorted(by_line):
    main, branches = [], defaultdict(list)
    for fr, name in by_line[line]:
        p = parse_fr(fr)
        if p is None:
            warn.append(f"{line}호선 {name}: FR_CODE '{fr}' 를 못 읽음")
            continue
        pre, num, sub = p
        if pre:
            branches[pre].append((num, 0, name))
        elif sub is not None:
            branches[f"{num}"].append((num, sub, name))
        else:
            main.append((num, 0, name))
    main.sort()
    num_to_name = {n: nm for n, _, nm in main}
    out_lines.append({"id": line, "color": LINE_COLORS[line], "loop": line == "2", "excluded": False,
                      "stops": [nm for _, _, nm in main]})
    for i, (key, stops) in enumerate(sorted(branches.items())):
        stops.sort()
        # 가지 번호(211-1)면 211번 역에서 갈라진다. 글자 앞머리(P549)는 갈라지는 역을 모르니 확인 필요.
        root = num_to_name.get(int(key)) if key.isdigit() else lines_fix.get(line + key)
        seq = ([root] if root else []) + [nm for _, _, nm in stops]
        if not root:
            warn.append(f"{line}호선 지선 '{key}': 어느 역에서 갈라지는지 확인 필요 → pipeline/lines_fix.json")
        out_lines.append({"id": f"{line}{'abcdefgh'[i]}", "color": LINE_COLORS[line], "loop": False,
                          "excluded": False, "stops": seq})

d = out_dir()
save_json(d / "stations.json", out_st)
save_json(d / "lines.json", out_lines)
print(f"역 {len(out_st)}개, 노선 {len(out_lines)}줄 (지선 포함)")
for w in no_coord:
    print("좌표 없음:", w)
for w in warn:
    print("확인:", w)
