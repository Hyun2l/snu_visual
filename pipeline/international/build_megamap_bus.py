"""해외 메가맵에 겹쳐 그릴 '정류장별 버스 막차' 파일을 만든다 (평일 밤).

공식 시간표의 모든 출발 시각을 읽어 네 도시에 똑같은 기준을 쓴다.
  하룻밤     = 평일 대표 날짜 04:00 ~ 다음 날 04:30. 다음 날 시간표에 적힌 새벽 편도 함께 본다.
  밤새 다님  = 새벽 2시대에도, 3:00~4:30 에도 버스가 떠나는 정류장
  막차       = 그 밖의 정류장에서 03:00 전에 떠나는 마지막 편
               (3시 이후에만 오는 편은 다음 날 첫차라서 막차로 치지 않는다)
  뺀 것      = 내리기만 하는 곳(각 편의 종점 포함), 예약해야 오는 편, 평일에 서는 편이 없는 정류장

회사마다 따로 만든 정류장이 20m 안에 있으면 점 하나로 합치고 더 늦은 쪽을 쓴다.

실행 (저장소 루트): python3 pipeline/international/build_megamap_bus.py [tokyo newyork london paris]
원본: data/raw/international/ (git 에 올리지 않음). 아래 SOURCES 의 경로에 둔다.
결과: makcha-web/megamap-world/bus/<도시>.json
"""

import csv
import io
import json
import os
import re
import sys
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw" / "international"
MAP = ROOT / "makcha-web" / "megamap-world"
WED = date(2026, 12, 16)  # 평일 대표 날짜 (수요일)
DAY_START, TWO, THREE, NIGHT_END = 4 * 60, 26 * 60, 27 * 60, 28 * 60 + 30
MERGE_PX = 8  # 지도 1px 이 약 2.5m 라서 8px = 20m
WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]

# 도시 -> [(회사 이름, 읽는 방법, 경로, 대표 날짜)]
SOURCES = {
    "tokyo": [
        ("도에이 버스", "gtfs", "toei_bus_gtfs_20261214.zip", WED),
        ("도큐 버스", "odpt", "more/tokyu", WED),
        ("세이부 버스", "gtfs", "more/tokyo/seibu.zip", WED),
        ("게이오 버스", "gtfs", "more/tokyo/keio.zip", WED),
        ("간토 버스", "gtfs", "more/tokyo/kanto.zip", WED),
        ("오다큐 버스", "gtfs", "more/tokyo/odakyu.zip", date(2026, 11, 25)),  # 공개 자료가 11월 30일까지만 있다
        ("가와사키 시영 버스", "gtfs", "more/tokyo/kawasaki_city.zip", WED),
        ("가와사키쓰루미린코 버스", "gtfs", "more/tokyo/kawasaki_rinko.zip", WED),
        ("요코하마 시영 버스", "gtfs", "more/tokyo/yokohama.zip", WED),
        ("아사히 버스", "gtfs", "more/tokyo/asahi.zip", WED),
        ("게이세이 버스 지바 웨스트", "gtfs", "more/tokyo/keisei_west.zip", WED),
        *[
            (name, "gtfs", f"more/tokyo/{key}.zip", WED)
            for name, key in [
                ("주오구 에도 버스", "chuo"), ("지요다구 가자구루마", "chiyoda"), ("분쿄구 비구루", "bunkyo"),
                ("다이토구 메구린", "taito"), ("기타구 K버스", "kita"), ("아라카와구 사쿠라", "arakawa"),
                ("가쓰시카구 사쿠라", "katsushika"), ("메구로구 버스", "meguro"), ("오타구 버스", "ota"),
                ("시나가와구 버스", "shinagawa"), ("스기나미구 그린슬로모빌리티", "suginami"),
                ("니시도쿄시 하나 버스", "nishitokyo"), ("와코시 순환버스", "wako"), ("마쓰도시 유메이로 버스", "matsudo"),
                ("마쓰도시 유메이로 왜건", "matsudo_takatsuka"), ("미요시정 MIYO 버스", "miyoshi"),
            ]
        ],
    ],
    "newyork": [
        *[("MTA 버스", "gtfs", f"nyc_bus/gtfs_{part}.zip", WED) for part in ("bx", "b", "m", "q", "si", "busco")],
        ("NJ Transit 버스", "gtfs", "more/newyork/njt.zip", WED),
        ("NICE 버스", "gtfs", "more/newyork/nice.zip", WED),
        ("Bee-Line 버스", "gtfs", "more/newyork/beeline.zip", WED),
        ("Academy 버스", "gtfs", "more/newyork/academy.zip", WED),
    ],
    "london": [
        ("TfL 런던 버스", "txc", "london/xml", date(2027, 1, 13)),  # 12월은 공사·연휴 임시 시간표라 1월
        ("Intalink (하트퍼드셔)", "gtfs", "more/london/intalink.zip", WED),
        ("Metrobus", "gtfs", "more/london/metrobus.zip", WED),
        ("Green Line 702", "gtfs", "more/london/greenline.zip", WED),
        ("Carousel 버스", "gtfs", "more/london/carouselbuses.zip", WED),
    ],
    "paris": [("일드프랑스 버스", "gtfs", "idfm_gtfs", WED)],
}

# 버스 반영률 (노선 수 기준, 2026-12-20 에 센 값). 화면 아래에 그대로 나온다.
#   서울 = 서울시 공식 노선 목록(관광·한강버스, 시험 노선 제외) 693개 중 672개가 자료에 있음
#   해외 = OpenStreetMap 에 등록된 지도 안 버스 노선(고속·관광버스 제외) 중 자료에 있는 것:
#          도쿄 720/1,161 (회사로 맞춤) · 뉴욕 294/308 · 런던 634/655 · 파리 645/682 (노선 번호로 맞춤)
#   OSM 에 등록되지 않은 노선은 셀 수 없어서 어림값이다 (특히 뉴욕의 민간버스).
COVER = {
    "seoul": {"pct": 97, "why": "시내·마을·공항버스가 거의 다 있어요. 새벽 자율주행버스와 출퇴근 맞춤버스 등은 받은 자료(2025년 3월)에 없어요."},
    "tokyo": {"pct": 62, "why": "버스 회사가 많고, 일부 회사는 시간표를 일반에 공개하지 않아 자료를 구하지 못했어요."},
    "newyork": {"pct": 95, "why": "MTA 등 큰 회사 버스는 거의 다 있어요. 일부 민간 통근버스와 셔틀은 자료를 구하지 못했어요."},
    "london": {"pct": 97, "why": "런던 시내버스는 거의 다 있어요. 시 밖에서 들어오는 작은 회사 버스는 일부만 있어요."},
    "paris": {"pct": 95, "why": "파리 교통기관이 공개한 버스는 다 있어요. 동네 무료 셔틀과 일부 공항 셔틀은 그 자료에 없어요."},
}

# 화면 아래 '한계점' 에 작은 글씨로 그대로 나온다.
LIMITS = {
    "tokyo": [
        "회색 테두리는 버스가 서지만 막차 시각 자료를 구하지 못한 정류장이고, 퍼센트 계산에서 뺐습니다.",
        "고쿠사이코교·도부는 공모전 참가자에게만 공개되고, 게이세이 본사·도쿄 베이시티·게이큐·게이세이 타운·도쿄 BRT와 일부 자치구·시 버스는 공개된 시간표 파일을 찾지 못했습니다.",
        "그래서 북부·동부·남부 일부는 막차를 알 수 없는 곳이 많습니다. 자료 있는 회사와 함께 서는 정류장은 자료 있는 회사의 막차만 반영했습니다.",
        "회색 테두리 위치는 OpenStreetMap 기준이라 빠지거나 어긋난 곳이 있을 수 있습니다.",
        "오다큐 버스는 공개 자료가 2026-11-30 까지라 11월 25일(수) 시간표입니다.",
    ],
    "newyork": [
        "MTA, NJ Transit, NICE, Bee-Line, Academy 만 있습니다. 그 밖의 민간 통근버스와 셔틀은 없습니다.",
    ],
    "london": [
        "런던 시내는 TfL 버스 전체입니다. 시 경계 밖에서 들어오는 다른 회사 버스는 일부만 있습니다.",
        "대표 날짜는 2027-01-13(수)이고, 그날 자료가 없는 191번과 경계 밖 회사는 2026-12-16(수)입니다.",
    ],
    "paris": [
        "지역 교통기관(IDFM)의 공식 자료입니다. 버스 공사 우회는 반영되지 않습니다.",
    ],
}
# 한계점 한 줄 요약. 접혀 있어도 늘 보인다.
LIMIT_SHORT = {
    "tokyo": "고쿠사이코교·도부·게이세이 본사·게이큐 등 일부 회사는 막차 시각 자료 없음",
    "newyork": "일부 민간 통근버스·셔틀 자료 없음",
    "london": "시 경계 밖에서 들어오는 버스는 일부만 있음",
    "paris": "버스 공사 우회는 반영 안 됨",
}
CREDIT = {
    "tokyo": "東京都交通局 GTFS (CC BY 4.0), 공공교통 오픈데이터센터(ODPT), GTFS 데이터 리포지토리.",
    "newyork": "MTA, NJ TRANSIT, NICE, Westchester Bee-Line, Academy 공개 시간표를 이 저장소에서 가공해 다시 제공합니다.",
    "london": "Powered by TfL Open Data. Contains OS data © Crown copyright and database rights. Intalink, Metrobus, Green Line, Carousel 공개 시간표.",
    "paris": "Île-de-France Mobilités GTFS. Licence Mobilités (ODbL 기반).",
}


# --- GTFS ---------------------------------------------------------------------------
def opener(path):
    """GTFS zip 또는 풀어 둔 폴더에서 '파일 이름 -> (칸 이름, 줄들)' 을 읽는 함수."""
    if path.is_dir():
        names = {p.name: p for p in path.iterdir()}
        open_one = lambda name: names[name].open(encoding="utf-8-sig", newline="")
    else:
        archive = zipfile.ZipFile(path)
        names = {name.split("/")[-1]: name for name in archive.namelist()}
        open_one = lambda name: io.TextIOWrapper(archive.open(names[name]), encoding="utf-8-sig", newline="")

    def table(name, *columns):
        """원하는 칸만 순서대로 꺼낸다. 없는 칸은 빈 글자."""
        if name not in names:
            return
        with open_one(name) as handle:
            reader = csv.reader(handle)
            head = [cell.strip() for cell in next(reader)]
            at = [head.index(column) if column in head else -1 for column in columns]
            for row in reader:
                if row:
                    yield [row[i].strip() if 0 <= i < len(row) else "" for i in at]

    return table


def services_on(table, day):
    ymd, active = day.strftime("%Y%m%d"), set()
    for service, runs, start, end in table("calendar.txt", "service_id", WEEKDAYS[day.weekday()], "start_date", "end_date"):
        if runs == "1" and start <= ymd <= end:
            active.add(service)
    for service, when, kind in table("calendar_dates.txt", "service_id", "date", "exception_type"):
        if when == ymd:
            (active.add if kind == "1" else active.discard)(service)
    return active


def minutes(clock):
    hour, minute = clock.split(":")[:2]
    return int(hour) * 60 + int(minute)


def fill_gaps(times):
    """시각이 빈 중간 정류장은 앞뒤 시각 사이를 고르게 나눈다 (GTFS 가 정한 방식)."""
    known = [i for i, t in enumerate(times) if t is not None]
    for a, b in zip(known, known[1:]):
        for i in range(a + 1, b):
            times[i] = times[a] + (times[b] - times[a]) * (i - a) // (b - a)
    return times


NAME = {}  # 정류장 -> 이름 (build_radial_bus.py 가 말풍선에 쓴다)


def trips_gtfs(path, day, is_bus=lambda kind: kind == "3" or kind.startswith("7") and len(kind) == 3):
    """버스 한 편씩 (노선 번호, [(정류장, 경도, 위도, 출발 분, 탈 수 있나), ...]). 출발 분은 대표 날짜 0시 기준, 마지막 칸은 종점."""
    table = opener(path)
    bus = {
        route: short or long or route
        for route, kind, short, long in table("routes.txt", "route_id", "route_type", "route_short_name", "route_long_name")
        if is_bus(kind)
    }
    tonight, tomorrow = services_on(table, day), services_on(table, day + timedelta(days=1))
    trips, line_of = {}, {}
    for trip, route, service in table("trips.txt", "trip_id", "route_id", "service_id"):
        shifts = [s for s, on in ((0, service in tonight), (1440, service in tomorrow)) if on]
        if route in bus and shifts:
            trips[trip] = shifts
            line_of[trip] = bus[route]
    if not any(0 in shifts for shifts in trips.values()):
        raise SystemExit(f"{path}: {day} 에 다니는 편이 없습니다.")
    calls = defaultdict(list)
    for trip, seq, stop, leave, arrive, pickup, window in table(
        "stop_times.txt", "trip_id", "stop_sequence", "stop_id", "departure_time", "arrival_time", "pickup_type", "start_pickup_drop_off_window"
    ):
        if trip in trips and not window:
            clock = leave or arrive
            calls[trip].append((int(seq), stop, minutes(clock) if clock else None, pickup not in ("1", "2", "3")))
    where = {}
    for stop, lon, lat, name in table("stops.txt", "stop_id", "stop_lon", "stop_lat", "stop_name"):
        if lon and lat:
            where[stop], NAME[stop] = (float(lon), float(lat)), name
    for trip, items in calls.items():
        items.sort()
        times = fill_gaps([item[2] for item in items])
        for shift in trips[trip]:
            last = len(items) - 1  # 마지막은 종점이라 탈 수 없다
            yield line_of[trip], [
                (stop, *where[stop], leave + shift, can_board and i < last)
                for i, ((_, stop, _, can_board), leave) in enumerate(zip(items, times))
                if leave is not None and stop in where
            ]


AIRPORT = re.compile("^(인천|김포)(국제)?공항")


def trips_ktdb(path, day):
    """국가교통DB GTFS 는 노선 종류 번호가 국제 표준과 다르다: 0 = 시내·마을버스, 5 = 공항버스 (시외 3 은 뺀다).

    공항버스는 시내에서 타서 시내에서 내릴 수 없는데 자료에는 그 표시가 없다.
    그래서 공항이거나, 그 뒤에 공항에 서는 정류장에서만 탈 수 있다고 본다 (공항에서 시내로 온 버스는 내리기만).
    번호가 시내버스와 겹쳐도 섞이지 않게 노선 이름 앞에 '공항' 을 붙인다.
    """
    yield from trips_gtfs(path, day, lambda kind: kind == "0")
    for line, calls in trips_gtfs(path, day, lambda kind: kind == "5"):
        last = max((i for i, call in enumerate(calls) if AIRPORT.match(NAME[call[0]])), default=-1)
        yield f"공항{line}", [(*call[:4], call[4] and i <= last) for i, call in enumerate(calls)]


# --- 도큐 버스 (ODPT JSON) -----------------------------------------------------------
def trips_odpt(path, day):
    poles = {
        pole["owl:sameAs"]: (pole["geo:long"], pole["geo:lat"])
        for pole in json.loads((RAW / "odpt" / "busstop_TokyuBus.json").read_text())
        if pole.get("geo:long") and not NAME.update({pole["owl:sameAs"]: pole.get("dc:title", "")})
    }
    for one in sorted(path.glob("*.json")):  # 평일 시간표만 받아 둔 것: [[정류장, 시각, 심야 표시], ...]
        for trip in json.loads(one.read_text()):
            carry, before, calls = 0, None, []
            for index, (pole, clock, _) in enumerate(trip):
                if not clock:
                    continue
                leave = minutes(clock)
                if before is None and leave < DAY_START:
                    carry = 1440  # 0시 넘어 떠나는 편은 그날 밤 심야 버스
                elif before is not None and leave + carry < before - 720:
                    carry += 1440
                before = leave + carry
                if pole in poles:
                    calls.append((pole, *poles[pole], before, index < len(trip) - 1))
            yield one.stem.split(".")[1], calls


# --- 런던 (TransXChange XML) ---------------------------------------------------------
def txc_group(job):
    """노선 하나의 XML 묶음에서 편마다 (노선, [(정류장, 출발 분, 탈 수 있나)]) 와 정류장 좌표·이름. txc_last_departures.py 와 같은 규칙으로 편을 고른다."""
    from build_world_bus import STOP_RE, osgb_to_wgs84
    from txc_last_departures import Profile, parse_file, stop_times

    files, day = job
    parsed, where, names = [], {}, {}
    for file in files:
        text = Path(file).read_text(encoding="utf-8")
        for code, east, north in STOP_RE.findall(text[text.find("<StopPoints>"):text.find("</StopPoints>")]):
            if float(east) > 0 and float(north) > 0:
                where[code] = osgb_to_wgs84(float(east), float(north))
        for code, name in re.findall(r"<AtcoCode>([^<]+)</AtcoCode>.*?<CommonName[^>]*>([^<]+)<", text, re.S):
            names[code] = name
        parsed.append(parse_file(file))
    by_line = defaultdict(list)
    for data in parsed:
        for service in data[2]:
            by_line["|".join(sorted(set(service["lines"].values())))].append((data, service))
    trips, fallback = [], []
    for name, choices in by_line.items():
        when = day
        cover = [c for c in choices if c[1]["start"] <= when <= c[1]["end"]]
        if not cover:
            when = WED
            cover = [c for c in choices if c[1]["start"] <= when <= c[1]["end"]]
            if not cover:
                continue
            fallback.append(name)
        (_, links_of, _, journeys), service = min(cover, key=lambda c: ((c[1]["end"] - c[1]["start"]).days, c[1]["code"]))
        for journey in journeys:
            if journey["service"] != service["code"]:
                continue
            pattern = service["jp"][journey["jp"]]
            own = Profile(journey["prof"], journey["orgs"]) if journey["prof"] is not None else None
            base = pattern["prof"] if pattern["prof"].days is not None else service["prof"]
            shifts = [
                shift for shift, d in ((0, when), (1440, when + timedelta(days=1)))
                if (own or base).runs(d, base if own else service["prof"])
            ]
            if not shifts:
                continue
            links = [link for section in pattern["secs"] for link in links_of[section]]
            calls = stop_times(links, journey["dep"], journey["ovr"])
            for shift in shifts:
                trips.append((name, [(stop, second // 60 + shift, can_board and i < len(calls) - 1) for i, (stop, second, can_board) in enumerate(calls)]))
    return where, names, trips, fallback


def trips_txc(path, day):
    groups = defaultdict(list)
    for file in sorted(path.glob("*.xml")):
        groups[file.name.split("-")[1]].append(str(file))
    lost = set()
    with ProcessPoolExecutor(os.cpu_count()) as pool:
        for where, names, trips, fallback in pool.map(txc_group, [(files, day) for files in groups.values()], chunksize=4):
            NAME.update(names)
            if fallback:
                print("   12월 16일 시간표를 쓴 노선:", ", ".join(fallback))
            for line, calls in trips:
                lost.update(stop for stop, *_ in calls if stop not in where)
                yield line, [(stop, *where[stop], leave, can_board) for stop, leave, can_board in calls if stop in where]
    if lost:
        print("   좌표 없는 정류장", len(lost), sorted(lost)[:5])


TRIPS = {"gtfs": trips_gtfs, "odpt": trips_odpt, "txc": trips_txc, "ktdb": trips_ktdb}


def boardings(kind, path, day):
    """탈 수 있는 출발을 (정류장, 경도, 위도, 출발 분) 으로 하나씩."""
    for _, calls in TRIPS[kind](path, day):
        for stop, lon, lat, leave, can_board in calls:
            if can_board:
                yield stop, lon, lat, leave


# --- 모으기 --------------------------------------------------------------------------
def summarize(calls, project):
    """정류장 -> (x, y, t). t = 막차(분) 또는 밤새 다니면 -1."""
    seen = {}
    for stop, lon, lat, leave in calls:
        if not DAY_START <= leave < NIGHT_END:
            continue
        cell = seen.get(stop)
        if cell is None:
            xy = project(lon, lat)
            cell = seen[stop] = [xy, -1, False, False] if xy else False
        if not cell:
            continue
        if leave < THREE:
            cell[1] = max(cell[1], leave)
            cell[2] = cell[2] or leave >= TWO
        else:
            cell[3] = True
    result = []
    for cell in seen.values():
        if cell and cell[1] >= 0:  # 3시 이후에만 오는 곳은 첫차뿐이라 뺀다
            result.append((*cell[0], -1 if cell[2] and cell[3] else cell[1]))
    return result


def later(a, b):
    return -1 if a < 0 or b < 0 else max(a, b)


def build(city):
    info = json.loads((MAP / "tiles" / city / "v1" / "tiles.json").read_text())
    width, height, geo = info["width"], info["height"], info["geo"]

    def project(lon, lat):  # world.js 의 goHash 와 같은 식
        x = round((lon - geo["lon0"]) / geo["lon_span"] * width)
        y = round((geo["lat0"] - lat) / geo["lat_span"] * height)
        return (x, y) if 0 <= x < width and 0 <= y < height else None

    points, grid, used = [], defaultdict(list), Counter()
    for order, (name, kind, where, day) in enumerate(SOURCES[city]):
        path = RAW / where
        if not path.exists():
            raise SystemExit(f"{city}: {path} 이 없습니다.")
        found = summarize(boardings(kind, path, day), project)
        merged = 0
        for x, y, t in found:
            twin = None
            for gx in (x // MERGE_PX - 1, x // MERGE_PX, x // MERGE_PX + 1):
                for gy in (y // MERGE_PX - 1, y // MERGE_PX, y // MERGE_PX + 1):
                    for other in grid[gx, gy]:
                        p = points[other]
                        if p[3] != order and (p[0] - x) ** 2 + (p[1] - y) ** 2 <= MERGE_PX**2:
                            twin = p
            if twin:
                twin[2] = later(twin[2], t)
                merged += 1
            else:
                grid[x // MERGE_PX, y // MERGE_PX].append(len(points))
                points.append([x, y, t, order])
        used[name] += len(found)
        last = max((t for *_, t in found), default=0)
        print(f"  {name} [{where.split('/')[-1]}] {day}: 지도 안 {len(found):,} (합침 {merged}) · 밤새 {sum(t < 0 for *_, t in found):,} · 가장 늦은 막차 {last // 60}:{last % 60:02d}")

    points.sort(key=lambda p: (p[1], p[0], p[2]))
    result = {
        "city": city,
        "date": SOURCES[city][0][3].isoformat(),
        "unit": "x, y 는 메가맵 그림 픽셀. t 는 평일 막차를 0시부터 센 분 (1440 이상은 자정 넘김), -1 은 밤새 다니는 정류장",
        "operators": [name for name, count in used.items() if count],
        "cover": COVER[city],
        "limit": LIMIT_SHORT[city],
        "limits": LIMITS[city],
        "credit": CREDIT[city],
        "x": [p[0] for p in points],
        "y": [p[1] for p in points],
        "t": [p[2] for p in points],
    }
    out = MAP / "bus" / f"{city}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    share = " ".join(f"{h % 24:02d}시 {sum(t < 0 or t >= h * 60 for t in result['t']) / len(points):.0%}" for h in range(21, 29))
    print(f"{city}: 정류장 {len(points):,} · 밤새 {sum(t < 0 for t in result['t']):,} · {out.stat().st_size / 1000:.0f}KB · {share}")


if __name__ == "__main__":
    for one in sys.argv[1:] or [c for c in SOURCES if c != "tokyo"]:  # 도쿄 지도는 뺐다
        build(one)
