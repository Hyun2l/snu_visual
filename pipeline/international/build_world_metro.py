"""해외 지하철 막차에 공식 좌표를 붙여 JSON 으로 남긴다.

이미 모아 둔 막차 파일에 좌표는 없다. 그래서 공식 자료의 역 좌표·노선 모양만 가져와 붙인다.
역 좌표를 짐작해서 넣지 않는다. 좌표를 못 찾은 도시는 빼 둔다.
그림이나 화면은 만들지 않는다.

실행 (저장소 루트):
  python3 pipeline/international/build_world_metro.py

필요한 원본 (data/raw/international/, git 에 올리지 않음):
  nyc_subway_gtfs.zip   뉴욕 지하철 GTFS
  odpt_public/          도에이 열차 시간표·역·노선 (ODPT 공개 주소, 토큰 없음)
  odpt/                 도쿄메트로 열차 시간표·역·노선 (ODPT, 재배포 금지)
  (도쿄 린카이선·유리카모메·쓰쿠바 익스프레스는 원본 없이 저장소의 tokyo_extra_*.csv 로 만든다)
  idfm_gtfs.zip         파리 일드프랑스 GTFS (있으면 파리를 넣고, 없으면 건너뜀)
런던은 TfL API 에서 바로 받는다.
"""

import csv
import io
import json
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw" / "international"
SRC = ROOT / "data" / "international"
OUT = ROOT / "data" / "international" / "metro.json"

# TfL 이 공개한 노선색.
LONDON_LINES = [
    ("Bakerloo", "bakerloo", "#B36305"),
    ("Central", "central", "#E32017"),
    ("Circle", "circle", "#FFD300"),
    ("District", "district", "#00782A"),
    ("Hammersmith & City", "hammersmith-city", "#F3A9BB"),
    ("Jubilee", "jubilee", "#A0A5A9"),
    ("Metropolitan", "metropolitan", "#9B0056"),
    ("Northern", "northern", "#000000"),
    ("Piccadilly", "piccadilly", "#003688"),
    ("Victoria", "victoria", "#0098D4"),
    ("Waterloo & City", "waterloo-city", "#95CDBA"),
    ("DLR", "dlr", "#00A4A7"),
]


def get_json(url):
    # 이 맥의 파이썬 urllib 은 TfL 응답을 기다리다 끊긴다. curl 은 바로 받는다.
    import subprocess
    proc = subprocess.run(
        ["curl", "-fsSL", "--retry", "2", "--max-time", "40", "-A", "snu-visual-makcha/1.0", url],
        check=True, capture_output=True,
    )
    return json.loads(proc.stdout)


def load_gz(name):
    with (SRC / name).open("rb") as raw:
        import gzip
        return json.load(gzip.GzipFile(fileobj=raw))


def to_sec(hms):
    # "25:01:00" 처럼 자정을 넘긴 시각도 그대로 초로 바꾼다.
    hour, minute, sec = (int(part) for part in hms.split(":"))
    return hour * 3600 + minute * 60 + sec


def routes_of(doc):
    return doc.get("routes") or doc.get("route_samples") or []


def day_index(day_type):
    return {"weekday": 0, "saturday": 1, "sunday": 2}[day_type]


def collect_last(doc, route_name, stop_key):
    """노선 이름 -> 역 키 -> [평일, 토, 일] 최댓값(분). 없는 날은 None."""
    by_route = {}
    night = {}
    for route in routes_of(doc):
        name = route_name(route)
        times = defaultdict(lambda: [None, None, None])
        flags = [False, False, False]
        for sample in route["samples"]:
            index = day_index(sample["day_type"])
            flags[index] = bool(sample.get("all_night_service"))
            for stop in sample["stops"]:
                key = stop_key(stop)
                if not key:
                    continue
                minute = to_sec(stop["last_departure"]) // 60
                old = times[key][index]
                if old is None or minute > old:
                    times[key][index] = minute
        by_route[name] = times
        night[name] = flags
    return by_route, night


def clean_london_name(name):
    for suffix in (" Underground Station", " DLR Station"):
        if name.endswith(suffix):
            return name[: -len(suffix)]
    return name


def london_station_id(stop_id):
    # 승강장 9400ZZLUACT1 -> 역 9400ZZ 를 940GZZ 로 바꾸고 끝의 승강장 번호를 뺀다.
    # 예: 9400ZZLUACT1 -> 940GZZLUACT, 9400ZZNEUGST -> 940GZZNEUGST
    if not stop_id.startswith("9400ZZ"):
        return None
    body = stop_id[6:]
    if body and body[-1].isdigit():
        body = body[:-1]
    return "940GZZ" + body


def flatten_paths(data):
    # TfL lineStrings 는 [[[경도, 위도], ...]] 처럼 한 번 더 싸여 있다. 선만 꺼낸다.
    if not data or not isinstance(data, list):
        return []
    head = data[0]
    if isinstance(head, (int, float)):
        return []
    if isinstance(head, list) and head and isinstance(head[0], (int, float)):
        if len(data) >= 2:
            return [data]
        return []
    paths = []
    for part in data:
        paths.extend(flatten_paths(part))
    return paths


def round_path(points):
    # 화면용. 1미터 안쪽(소수점 5자리)으로 맞추고, 거의 같은 점은 하나만 둔다.
    out = []
    for lon, lat in points:
        point = (round(float(lon), 5), round(float(lat), 5))
        if not out or abs(point[0] - out[-1][0]) + abs(point[1] - out[-1][1]) >= 0.00015:
            out.append(point)
    if len(points) >= 2:
        end = (round(float(points[-1][0]), 5), round(float(points[-1][1]), 5))
        if out[-1] != end:
            out.append(end)
    return out if len(out) >= 2 else []


def unique_paths(paths):
    seen = set()
    kept = []
    for path in paths:
        rounded = tuple(round_path(path))
        if len(rounded) < 2:
            continue
        key = rounded if rounded <= rounded[::-1] else rounded[::-1]
        if key in seen:
            continue
        seen.add(key)
        kept.append([list(point) for point in rounded])
    return kept


def london():
    doc = load_gz("london_tfl_metro_last_departures_20261214.json.gz")
    last, night = collect_last(doc, lambda route: route["route"], lambda stop: london_station_id(stop["stop_id"]))
    coords = {}
    drawn = []
    cache_dir = RAW / "tfl"
    cache_dir.mkdir(parents=True, exist_ok=True)
    for name, line_id, color in LONDON_LINES:
        cache = cache_dir / f"{line_id}.json"
        seq = None
        if cache.exists():
            try:
                seq = json.loads(cache.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                seq = None
        if seq is None:
            seq = get_json(f"https://api.tfl.gov.uk/Line/{line_id}/Route/Sequence/all")
            cache.write_text(json.dumps(seq), encoding="utf-8")
        points = list(seq.get("stations") or [])
        for block in seq.get("stopPointSequences") or []:
            points.extend(block.get("stopPoint") or [])
        for station in points:
            if station.get("lat") is None or not station.get("id"):
                continue
            # stations 목록을 먼저 넣었으므로, 같은 역이 승강장 줄에 또 나와도 이름을 바꾸지 않는다.
            coords.setdefault(station["id"], (
                clean_london_name(station.get("name") or station.get("commonName") or station["id"]),
                float(station["lon"]), float(station["lat"]),
            ))
        paths = []
        for item in seq.get("lineStrings") or []:
            data = json.loads(item) if isinstance(item, str) else item
            paths.extend(flatten_paths(data))
        drawn.append({
            "id": line_id,
            "name": name,
            "color": color,
            "night": night.get(name, [False, False, False]),
            "paths": unique_paths(paths),
        })
    missing = set()
    for times in last.values():
        missing.update(key for key in times if key not in coords)
    if missing:
        print("london coords still missing", len(missing))
    for start in range(0, len(missing), 15):
        batch = list(missing)[start:start + 15]
        try:
            payload = get_json("https://api.tfl.gov.uk/StopPoint/" + ",".join(batch))
        except Exception as err:
            print("london lookup failed", err)
            continue
        points = payload if isinstance(payload, list) else [payload]
        for point in points:
            if point.get("lat") is None:
                continue
            coords[point["id"]] = (clean_london_name(point.get("commonName") or point["id"]), float(point["lon"]), float(point["lat"]))
    stations, matched, total = stations_from_last(last, coords)
    print(f"london stations {len(stations)} lines {len(drawn)} matched {matched}/{total}")
    return city(
        "london", "런던",
        "런던 지하철 11개 노선과 DLR. 토요일 밤 일부 노선은 Night Tube 라서 막차가 없습니다.",
        "Powered by TfL Open Data. Contains OS data © Crown copyright and database rights.",
        drawn, stations,
    )


def stations_from_last(last, coords):
    # last: 노선 이름 -> 역 키 -> [평일, 토, 일]
    grouped = defaultdict(list)
    matched = 0
    total = 0
    names = {}
    points = {}
    for line_name, times in last.items():
        for key, days in times.items():
            total += 1
            if key not in coords:
                continue
            matched += 1
            name, lon, lat = coords[key]
            names[key] = name
            points[key] = (round(lon, 5), round(lat, 5))
            grouped[key].append({"line": line_name, "t": days})
    stations = []
    for key, rows in grouped.items():
        lon, lat = points[key]
        stations.append({"id": key, "name": names[key], "lon": lon, "lat": lat, "last": rows})
    stations.sort(key=lambda row: row["name"])
    return stations, matched, total


def city(city_id, name, about, credit, lines, stations):
    return {
        "id": city_id,
        "name": name,
        "about": about,
        "credit": credit,
        "lines": lines,
        "stations": stations,
    }


def zip_reader(path, suffix):
    archive = zipfile.ZipFile(path)
    names = [name for name in archive.namelist() if name.endswith(suffix) and not name.startswith("__MACOSX")]
    if not names:
        raise SystemExit(f"{path.name} 안에 {suffix} 가 없습니다.")
    exact = [name for name in names if name == suffix or name.endswith("/" + suffix)]
    chosen = exact[0] if exact else names[0]
    text = io.TextIOWrapper(archive.open(chosen), encoding="utf-8-sig", newline="")
    return archive, csv.DictReader(text)


def read_rows(path, suffix):
    archive, reader = zip_reader(path, suffix)
    try:
        return list(reader)
    finally:
        archive.close()


def stream_rows(path, suffix):
    archive, reader = zip_reader(path, suffix)
    try:
        for row in reader:
            yield row
    finally:
        archive.close()


def nyc():
    path = RAW / "nyc_subway_gtfs.zip"
    doc = load_gz("nyc_mta_subway_last_departures_20261215.json.gz")
    routes = {row["route_id"]: row for row in read_rows(path, "routes.txt")}
    stops = read_rows(path, "stops.txt")
    coords = {}
    children = defaultdict(list)
    for stop in stops:
        lat = float(stop["stop_lat"])
        lon = float(stop["stop_lon"])
        if stop["location_type"] == "1" or not stop["parent_station"]:
            coords[stop["stop_id"]] = (stop["stop_name"], lon, lat)
        elif stop["parent_station"]:
            children[stop["parent_station"]].append((lon, lat, stop["stop_name"]))
    for parent, kids in children.items():
        if parent not in coords and kids:
            lon = sum(item[0] for item in kids) / len(kids)
            lat = sum(item[1] for item in kids) / len(kids)
            coords[parent] = (kids[0][2], lon, lat)
    last, night = collect_last(
        doc,
        lambda route: route["route"],
        lambda stop: stop.get("parent_station") or stop["stop_id"],
    )
    shape_ids = defaultdict(set)
    for trip in stream_rows(path, "trips.txt"):
        if trip.get("shape_id"):
            shape_ids[trip["route_id"]].add(trip["shape_id"])
    wanted = set()
    for ids in shape_ids.values():
        wanted.update(ids)
    shapes = defaultdict(list)
    for row in stream_rows(path, "shapes.txt"):
        if row["shape_id"] in wanted:
            shapes[row["shape_id"]].append((int(row["shape_pt_sequence"]), float(row["shape_pt_lon"]), float(row["shape_pt_lat"])))
    lines = []
    for route_id, route in sorted(routes.items(), key=lambda item: int(item[1].get("route_sort_order") or 0)):
        short = route["route_short_name"] or route_id
        paths = []
        for shape_id in shape_ids.get(route_id, ()):
            points = [(lon, lat) for _, lon, lat in sorted(shapes.get(shape_id, []))]
            paths.append(points)
        color = "#" + (route.get("route_color") or "C2C1BB")
        lines.append({
            "id": route_id,
            "name": short,
            "color": color,
            "night": night.get(short, [False, False, False]),
            "paths": unique_paths(paths),
        })
    stations, matched, total = stations_from_last(last, coords)
    print(f"nyc stations {len(stations)} lines {len(lines)} matched {matched}/{total}")
    return city(
        "nyc", "뉴욕",
        "뉴욕 지하철. 대부분 24시간 운행이라, 보이는 시각은 막차가 아니라 시간표가 다음 날로 넘어가는 지점입니다.",
        "MTA 에서 받은 자료를 이 저장소에서 다시 제공합니다. 예정 시간표이며 정확성을 보장하지 않습니다.",
        lines, stations,
    )


ODPT_CALENDARS = {"odpt.Calendar:Weekday": [0], "odpt.Calendar:SaturdayHoliday": [1, 2], "odpt.Calendar:Saturday": [1], "odpt.Calendar:Holiday": [2]}
METRO_CREDIT = "도쿄메트로: 공공교통 오픈데이터센터(ODPT) 열차 시간표에서 계산."


EXTRA_MARK = "Extra"
EXTRA_CREDIT = "린카이선·유리카모메·쓰쿠바 익스프레스: 공공교통 오픈데이터센터(ODPT) 시간표에서 계산, 역 위치는 Wikidata (CC0)."
# 막차 표의 노선 이름 -> (자료 이름, 색). 색은 원형 지도(radial_rays.json)와 같은 값.
EXTRA_LINES = {"린카이선": ("りんかい線", "#222D65"), "유리카모메": ("ゆりかもめ", "#0065A6"), "쓰쿠바 익스프레스": ("つくばエクスプレス", "#0036B3")}


def odpt_last(operator, station_rows, railway_rows, trains):
    """ODPT 열차 시간표 -> (노선 목록, 역 목록). 역·노선마다 [평일, 토, 일] 마지막 출발 시각(분)만 남긴다."""
    info = {row["owl:sameAs"]: row for row in station_rows if row.get("geo:lat") and row["owl:sameAs"].startswith(f"odpt.Station:{operator}.")}
    railways = {row["owl:sameAs"]: row for row in railway_rows}

    def minute(text):
        hour, mins = (int(part) for part in text.split(":")[:2])
        return (hour + 24 if hour < 4 else hour) * 60 + mins  # 04시 전은 전날 밤 운행

    last = defaultdict(lambda: defaultdict(lambda: [None, None, None]))
    orders = defaultdict(set)
    no_calendar, no_station = set(), set()
    for train in trains:
        railway = train["odpt:railway"]
        days = ODPT_CALENDARS.get(train["odpt:calendar"])
        if days is None:
            no_calendar.add(train["odpt:calendar"])
            continue
        order = []
        for stop in train["odpt:trainTimetableObject"]:
            key = stop.get("odpt:departureStation") or stop.get("odpt:arrivalStation")
            if key not in info:
                no_station.add(key)
                continue
            order.append(key)
            if stop.get("odpt:departureTime") and stop.get("odpt:departureStation"):  # 도착만 하는 종점은 막차가 아니다
                value = minute(stop["odpt:departureTime"])
                for day in days:
                    old = last[railway][key][day]
                    if old is None or value > old:
                        last[railway][key][day] = value
        orders[railway].add(tuple(order))
    if no_calendar:
        print("모르는 요일 구분이라 뺀 열차:", sorted(no_calendar))
    if no_station:
        print("좌표가 없거나 다른 회사 역이라 뺀 역:", len(no_station))

    point = lambda key: (round(float(info[key]["geo:long"]), 5), round(float(info[key]["geo:lat"]), 5))
    lines, stations = [], []
    for railway, times in sorted(last.items()):
        row = railways[railway]
        lines.append({
            "id": railway, "name": row["dc:title"], "color": row.get("odpt:color", "#C2C1BB").upper(), "night": [False, False, False],
            "paths": unique_paths([[point(key) for key in order] for order in sorted(orders[railway]) if len(order) >= 2]),
        })
        for key, values in sorted(times.items()):
            lon, lat = point(key)
            stations.append({"id": key, "name": info[key]["dc:title"], "ko": info[key].get("odpt:stationTitle", {}).get("ko", ""), "lon": lon, "lat": lat,
                             "last": [{"line": row["dc:title"], "t": values}]})
    return lines, stations


def without_skips(paths):
    """급행이 역을 건너뛴 구간을 뺀다. 같은 노선의 다른 열차가 두 역 사이의 역에 서고, 그렇게 가도 거리가 1.6배 안이면 건너뛴 것으로 본다."""
    import math
    far = lambda a, b: math.hypot((a[0] - b[0]) * 0.8123, a[1] - b[1])  # 0.8123 = cos(북위 35.68도)
    paths = [[tuple(point) for point in path] for path in paths]

    def skipped(a, b):
        for path in paths:
            for i in (i for i, point in enumerate(path) if point == a):
                for j in (j for j, point in enumerate(path) if point == b):
                    part = path[min(i, j):max(i, j) + 1]
                    if len(part) > 2 and sum(map(far, part, part[1:])) <= 1.6 * far(a, b):
                        return True
        return False

    kept, seen = [], set()
    for path in paths:
        run = [path[0]]
        for a, b in zip(path, path[1:]):
            edge = frozenset((a, b))
            if edge in seen or skipped(a, b):
                kept.append(run)
                run = [b]
            else:
                seen.add(edge)
                run.append(b)
        kept.append(run)
    return [[list(point) for point in run] for run in kept if len(run) >= 2]


def tokyo_with(marker, lines, stations, after=False):
    """지금 metro.json 의 도쿄에서 id 에 marker 가 든 것만 새것으로 바꾼다. after 면 뒤에 붙인다 (같은 이름 역은 앞에 있는 것이 먼저 뽑힌다)."""
    old = next(item for item in json.loads(OUT.read_text(encoding="utf-8"))["cities"] if item["id"] == "tokyo")
    keep = lambda item: str(item["id"]).startswith("odpt.") and marker not in str(item["id"])
    join = lambda new, key: [item for item in old[key] if keep(item)] + new if after else new + [item for item in old[key] if keep(item)]
    all_lines, all_stations = join(lines, "lines"), join(stations, "stations")
    all_lines = [{**item, "paths": without_skips(item["paths"])} for item in all_lines]
    print(f"{marker}: 노선 {len(lines)} 역 {len(stations)} / 도쿄 전체 노선 {len(all_lines)}")
    metro = {item["name"].replace("支線", "") for item in all_lines if "TokyoMetro" in str(item["id"])}
    extra = any(EXTRA_MARK in str(item["id"]) for item in all_lines)
    about = "도에이 지하철 4개 노선, 닛포리·도네리 라이너" + (f", 도쿄메트로 {len(metro)}개 노선" if metro else "") + (", 린카이선, 유리카모메, 쓰쿠바 익스프레스" if extra else "")
    about += "가 있습니다. " if extra or not metro else "이 있습니다. "
    about += ("" if metro else "도쿄메트로 9개 노선은 아직 없습니다. ") + ("그 밖의 JR·사철은 없습니다." if extra else "JR·사철은 없습니다.")
    credit = "東京都交通局 (ODPT, CC BY 4.0). " + (METRO_CREDIT if metro else "도쿄메트로는 포함하지 않습니다.") + (" " + EXTRA_CREDIT if extra else "")
    return city("tokyo", "도쿄" if metro or extra else "도쿄 · 도에이", about, credit, all_lines, all_stations)


def odpt_files(folder, names):
    missing = [str((folder / name).relative_to(ROOT)) for name in names if not list(folder.glob(name))]
    if missing:
        raise SystemExit("ODPT 원본이 없습니다: " + ", ".join(missing))
    return [[row for path in sorted(folder.glob(name)) for row in json.loads(path.read_text(encoding="utf-8"))] for name in names]


def toei():
    """도에이 지하철 4개 노선 + 닛포리·도네리 라이너 (도쿄도 교통국, CC BY 4.0). 원본은 토큰 없이 받는다:
    https://api-public.odpt.org/api/v4/odpt:<Station|Railway|TrainTimetable>.json -> data/raw/international/odpt_public/
    예전에는 종점에 도착하는 열차까지 막차로 세어 17개 역이 실제보다 늦게 나왔다. 지금은 떠나는 열차만 센다."""
    station_rows, railway_rows, trains = odpt_files(RAW / "odpt_public", ["Station.json", "Railway.json", "TrainTimetable.json"])
    trains = [row for row in trains if row["odpt:railway"] != "odpt.Railway:Toei.Arakawa"]  # 노면전차는 뺀다
    return tokyo_with("Toei", *odpt_last("Toei", station_rows, railway_rows, trains))


def tokyometro():
    """도쿄메트로 역별 막차. 원본(data/raw/international/odpt/)은 재배포할 수 없어 커밋하지 않는다.
    결과에는 역마다 노선별 마지막 출발 시각만 남아, 원본 시간표로 되돌릴 수 없다."""
    station_rows, railway_rows, trains = odpt_files(RAW / "odpt", ["station_*.json", "railway_TokyoMetro.json", "tokyometro_train_timetable.json"])
    return tokyo_with("TokyoMetro", *odpt_last("TokyoMetro", station_rows, railway_rows, trains))


def tokyoextra():
    """린카이선·유리카모메·쓰쿠바 익스프레스. 막차는 tokyo_extra_last_trains.csv (build_tokyo_extra_last.py 가 만듦),
    역 순서·위치·한국어 이름은 tokyo_extra_stations.csv. 선은 도에이처럼 역과 역을 곧게 잇는다."""
    def table(name):
        with (SRC / name).open(encoding="utf-8-sig", newline="") as file:
            return list(csv.DictReader(file))
    last = defaultdict(lambda: [None, None, None])
    for row in table("tokyo_extra_last_trains.csv"):
        name = EXTRA_LINES[row["line"]][0]
        for day in {"평일": [0], "주말·휴일": [1, 2]}[row["day"]]:
            old, value = last[name, row["station"]][day], int(row["last_min"])
            if old is None or value > old:  # 두 방향 중 늦은 쪽
                last[name, row["station"]][day] = value
    places = table("tokyo_extra_stations.csv")
    if {(row["line"], row["station"]) for row in places} != set(last):
        raise SystemExit("막차 표와 역 표의 역이 서로 다릅니다.")
    lines, stations = [], []
    for name, color in EXTRA_LINES.values():
        rows = sorted((row for row in places if row["line"] == name), key=lambda row: int(row["order"]))
        railway = f"odpt.Railway:{EXTRA_MARK}.{name}"  # ODPT 의 실제 id 가 아니라 이 파일에서 구분하는 이름
        lines.append({"id": railway, "name": name, "color": color, "night": [False, False, False],
                      "paths": unique_paths([[(float(row["lon"]), float(row["lat"])) for row in rows]])})
        for row in rows:
            stations.append({"id": f"odpt.Station:{EXTRA_MARK}.{name}.{row['station']}", "name": row["station"], "ko": row["ko"], "lon": float(row["lon"]), "lat": float(row["lat"]),
                             "last": [{"line": name, "t": last[name, row["station"]]}]})
    return tokyo_with(EXTRA_MARK, lines, stations, after=True)


def paris():
    path = RAW / "idfm_gtfs.zip"
    # 전체 zip(약 170MB)이 아니어도 routes·stops·trips·shapes 만 들어 있으면 된다.
    if not path.exists():
        print("paris: GTFS 가 아직 없어서 건너뜀")
        return None
    doc = load_gz("paris_idfm_metro_bus_last_departures_20261214.json.gz")
    routes = [row for row in read_rows(path, "routes.txt") if row.get("route_type") == "1"]
    by_short = {row["route_short_name"]: row for row in routes}
    stops = {}
    for row in stream_rows(path, "stops.txt"):
        if row.get("stop_lat") and row.get("stop_lon"):
            stops[row["stop_id"]] = row
    # 막차 파일의 stop_id 가 GTFS 와 같은지 먼저 센다. 다르면 선을 지어내지 않고 뺀다.
    sample_ids = []
    for route in routes_of(doc):
        if route.get("mode") != "subway":
            continue
        sample = next(item for item in route["samples"] if item["day_type"] == "weekday")
        sample_ids.extend(stop["stop_id"] for stop in sample["stops"][:3])
    hit = sum(1 for stop_id in sample_ids if stop_id in stops)
    if sample_ids and hit / len(sample_ids) < 0.8:
        print(f"paris: stop_id 가 GTFS 와 안 맞음 ({hit}/{len(sample_ids)}). 예: {sample_ids[:3]} 건너뜀")
        return None
    metro = [route for route in routes_of(doc) if route.get("mode") == "subway"]
    # 막차 파일은 승강장(방향별) 단위다. 런던·뉴욕처럼 GTFS 의 parent_station(역)으로 묶는다.
    def station_of(stop):
        row = stops.get(stop["stop_id"])
        parent = row.get("parent_station") if row else None
        return parent if parent in stops else stop["stop_id"]
    last, night = collect_last({"routes": metro}, lambda route: route["route"], station_of)
    shape_ids = defaultdict(set)
    route_ids = {row["route_id"] for row in routes}
    for trip in stream_rows(path, "trips.txt"):
        if trip["route_id"] in route_ids and trip.get("shape_id"):
            shape_ids[trip["route_id"]].add(trip["shape_id"])
    wanted = set()
    for ids in shape_ids.values():
        wanted.update(ids)
    shapes = defaultdict(list)
    try:
        shape_rows = stream_rows(path, "shapes.txt")
    except SystemExit:
        shape_rows = ()
    for row in shape_rows:
        if row["shape_id"] in wanted:
            shapes[row["shape_id"]].append((int(row["shape_pt_sequence"]), float(row["shape_pt_lon"]), float(row["shape_pt_lat"])))
    coords = {stop_id: (row["stop_name"], float(row["stop_lon"]), float(row["stop_lat"])) for stop_id, row in stops.items()}
    lines = []
    for short, route in sorted(by_short.items(), key=lambda item: item[0]):
        if short not in last:
            continue
        paths = []
        for shape_id in shape_ids.get(route["route_id"], ()):
            paths.append([(lon, lat) for _, lon, lat in sorted(shapes.get(shape_id, []))])
        color = "#" + route["route_color"] if route.get("route_color") else "#C2C1BB"
        lines.append({
            "id": route["route_id"],
            "name": short,
            "color": color,
            "night": night.get(short, [False, False, False]),
            "paths": unique_paths(paths),
        })
    if not any(line["paths"] for line in lines):
        # 선 모양이 없으면 역 순서만으로는 분기를 지어내지 않는다. 점은 좌표가 있으니 둔다.
        print("paris: shapes 가 없어 노선 선 없이 역 점만 넣음")
    stations, matched, total = stations_from_last(last, coords)
    print(f"paris stations {len(stations)} lines {len(lines)} matched {matched}/{total}")
    if total and matched / total < 0.8:
        print("paris: 좌표를 찾은 역이 너무 적어 빼 둠")
        return None
    return city(
        "paris", "파리",
        "파리 메트로 16개 노선. RER·트램은 없습니다. 버스 막차는 bus_paris.json.gz 에 따로 있습니다.",
        "Île-de-France Mobilités GTFS. Licence Mobilités. 예정 시간표입니다.",
        lines, stations,
    )


def main():
    # 도시 이름을 주면 그 도시만 다시 만들고, 나머지는 지금 metro.json 에 있는 것을 그대로 둔다.
    #   python3 pipeline/international/build_world_metro.py paris
    #   python3 pipeline/international/build_world_metro.py tokyometro   (도쿄에 도쿄메트로만 더하기)
    #   python3 pipeline/international/build_world_metro.py tokyoextra   (도쿄에 린카이선·유리카모메·쓰쿠바 익스프레스만 더하기)
    import sys
    makers = {"london": london, "nyc": nyc, "tokyo": toei, "tokyometro": tokyometro, "tokyoextra": tokyoextra, "paris": paris}
    chosen = sys.argv[1:]
    if chosen:
        old = json.loads(OUT.read_text(encoding="utf-8"))["cities"] if OUT.exists() else []
        fresh = {}
        for name in chosen:
            item = makers[name]()
            if item and item["stations"]:
                fresh[item["id"]] = item
        kept = [fresh.pop(item["id"], item) for item in old]
        built = kept + list(fresh.values())
        OUT.write_text(json.dumps({"note": json.loads(OUT.read_text(encoding="utf-8"))["note"] if OUT.exists() else "", "cities": built}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"wrote {OUT.relative_to(ROOT)} cities {[item['name'] for item in built]} bytes {OUT.stat().st_size}")
        return
    built = []
    for maker in (london, nyc, toei, paris):
        item = maker()
        if item and item["stations"]:
            built.append(item)
        elif item:
            print(maker.__name__, "stations empty, skip")
    if not built:
        raise SystemExit("만든 도시가 없습니다.")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "note": "공식 좌표와 이미 모아 둔 예정 막차를 붙인 파일이다. 그림이 아니다. 좌표를 구한 도시만 들어 있다.",
        "cities": built,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} cities {[item['name'] for item in built]} bytes {OUT.stat().st_size}")


if __name__ == "__main__":
    main()
