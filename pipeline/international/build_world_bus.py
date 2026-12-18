"""해외 버스 막차에 공식 정류장 좌표를 붙여 도시별 JSON 으로 남긴다.

이미 모아 둔 버스 막차 파일(data/international/*_last_departures_*.json.gz)에는 좌표가 없다.
공식 시간표 자료의 정류장 좌표만 가져와 stop_id 로 붙인다. 좌표를 짐작해서 넣지 않는다.
그림이나 화면은 만들지 않는다 (메가맵 레이어는 다음 작업).

실행 (저장소 루트):
  python3 pipeline/international/build_world_bus.py            # 네 도시 모두
  python3 pipeline/international/build_world_bus.py paris nyc  # 일부만

필요한 원본 (data/raw/international/, git 에 올리지 않음):
  nyc_bus/gtfs_*.zip      뉴욕 MTA 버스 GTFS 6개 (bx, b, m, q, si, busco)
  toei_bus_gtfs.zip       도에이 버스 GTFS (Mobility Database mdb-3175)
  idfm_gtfs.zip           파리 일드프랑스 GTFS (stops.txt 만 쓴다)
  london/bus/*.zip        TfL Journey Planner 시간표 zip 중 "buses part *.zip"
                          (TransXChange XML 안의 StopPoint 위치. 영국 좌표계라 위도·경도로 바꾼다)

결과: data/international/bus_<도시>.json.gz
"""

import csv
import gzip
import io
import json
import math
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw" / "international"
SRC = ROOT / "data" / "international"


def load_gz(name):
    with gzip.open(SRC / name, "rt", encoding="utf-8") as fh:
        return json.load(fh)


def to_min(hms):
    # "25:01:00" 처럼 자정을 넘긴 시각도 그대로 분으로 바꾼다 (그날 운행일 기준).
    hour, minute, _sec = (int(part) for part in hms.split(":"))
    return hour * 60 + minute


DAY = {"weekday": 0, "saturday": 1, "sunday": 2}


def collect(doc, route_key, route_name):
    """버스 노선만 모아 정류장별 [평일, 토, 일] 막차(분)를 만든다.

    돌려주는 값:
      routes: 노선 키 -> {"name": 노선 이름, "night": [평일, 토, 일 24시간 운행 여부]}
      last:   stop_id -> 노선 키 -> [평일, 토, 일] (운행 없는 날은 None)
      names:  stop_id -> 막차 파일에 적힌 정류장 이름
    방향이 둘인 정류장은 두 방향 중 더 늦은 시각을 쓴다 (버스는 보통 방향마다 정류장 번호가 따로다).
    """
    routes = {}
    last = defaultdict(lambda: defaultdict(lambda: [None, None, None]))
    names = {}
    for route in doc.get("routes") or doc.get("route_samples") or []:
        if route.get("mode") != "bus":
            continue
        key = route_key(route)
        night = [False, False, False]
        for sample in route["samples"]:
            day = DAY[sample["day_type"]]
            night[day] = night[day] or bool(sample.get("all_night_service"))
            for stop in sample["stops"]:
                minute = to_min(stop["last_departure"])
                cell = last[stop["stop_id"]][key]
                if cell[day] is None or minute > cell[day]:
                    cell[day] = minute
                names.setdefault(stop["stop_id"], stop.get("stop_name") or "")
        routes[key] = {"name": route_name(route), "night": night}
    return routes, last, names


def gtfs_stops(paths):
    coords = {}
    for path in paths:
        with zipfile.ZipFile(path) as archive:
            member = next(name for name in archive.namelist() if name.endswith("stops.txt"))
            with archive.open(member) as raw:
                for row in csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")):
                    if row.get("stop_lat") and row.get("stop_lon"):
                        coords.setdefault(row["stop_id"], (float(row["stop_lon"]), float(row["stop_lat"])))
    return coords


# --- 영국 좌표(OSGB36 Easting/Northing) -> WGS84 위도·경도 ---------------------------
# Ordnance Survey 가 공개한 공식 계산식 (횡메르카토르 역변환 + Helmert 7변수 변환).
# 오차는 몇 미터 안쪽이라 정류장 점을 찍는 데는 충분하다.
def osgb_to_wgs84(easting, northing):
    a, b = 6377563.396, 6356256.909  # Airy 1830
    f0, lat0, lon0 = 0.9996012717, math.radians(49), math.radians(-2)
    n0, e0 = -100000, 400000
    e2 = 1 - (b * b) / (a * a)
    n = (a - b) / (a + b)
    lat, m = lat0, 0.0
    while True:
        lat = (northing - n0 - m) / (a * f0) + lat
        ma = (1 + n + 5 / 4 * n**2 + 5 / 4 * n**3) * (lat - lat0)
        mb = (3 * n + 3 * n**2 + 21 / 8 * n**3) * math.sin(lat - lat0) * math.cos(lat + lat0)
        mc = (15 / 8 * n**2 + 15 / 8 * n**3) * math.sin(2 * (lat - lat0)) * math.cos(2 * (lat + lat0))
        md = 35 / 24 * n**3 * math.sin(3 * (lat - lat0)) * math.cos(3 * (lat + lat0))
        m = b * f0 * (ma - mb + mc - md)
        if abs(northing - n0 - m) < 0.00001:
            break
    sin, cos, tan = math.sin(lat), math.cos(lat), math.tan(lat)
    nu = a * f0 / math.sqrt(1 - e2 * sin * sin)
    rho = a * f0 * (1 - e2) / (1 - e2 * sin * sin) ** 1.5
    eta2 = nu / rho - 1
    sec = 1 / cos
    vii = tan / (2 * rho * nu)
    viii = tan / (24 * rho * nu**3) * (5 + 3 * tan**2 + eta2 - 9 * tan**2 * eta2)
    ix = tan / (720 * rho * nu**5) * (61 + 90 * tan**2 + 45 * tan**4)
    x = sec / nu
    xi = sec / (6 * nu**3) * (nu / rho + 2 * tan**2)
    xii = sec / (120 * nu**5) * (5 + 28 * tan**2 + 24 * tan**4)
    xiia = sec / (5040 * nu**7) * (61 + 662 * tan**2 + 1320 * tan**4 + 720 * tan**6)
    de = easting - e0
    lat = lat - vii * de**2 + viii * de**4 - ix * de**6
    lon = lon0 + x * de - xi * de**3 + xii * de**5 - xiia * de**7
    # OSGB36 -> WGS84 (Helmert)
    h = 0
    sin, cos = math.sin(lat), math.cos(lat)
    nu = a / math.sqrt(1 - e2 * sin * sin)
    x1 = (nu + h) * cos * math.cos(lon)
    y1 = (nu + h) * cos * math.sin(lon)
    z1 = ((1 - e2) * nu + h) * sin
    tx, ty, tz = 446.448, -125.157, 542.060
    s = 20.4894e-6
    rx, ry, rz = (math.radians(v / 3600) for v in (0.1502, 0.2470, 0.8421))
    x2 = tx + (1 + s) * x1 - rz * y1 + ry * z1
    y2 = ty + rz * x1 + (1 + s) * y1 - rx * z1
    z2 = tz - ry * x1 + rx * y1 + (1 + s) * z1
    a2, b2 = 6378137.0, 6356752.3142  # WGS84
    e22 = 1 - (b2 * b2) / (a2 * a2)
    p = math.sqrt(x2 * x2 + y2 * y2)
    lat = math.atan2(z2, p * (1 - e22))
    for _ in range(10):
        nu = a2 / math.sqrt(1 - e22 * math.sin(lat) ** 2)
        lat = math.atan2(z2 + e22 * nu * math.sin(lat), p)
    return math.degrees(math.atan2(y2, x2)), math.degrees(lat)


STOP_RE = re.compile(
    r"<StopPoint\b.*?<AtcoCode>([^<]+)</AtcoCode>.*?<Easting>([\d.]+)</Easting>\s*<Northing>([\d.]+)</Northing>.*?</StopPoint>",
    re.S,
)


def txc_stops(zips, wanted):
    coords = {}
    for path in zips:
        with zipfile.ZipFile(path) as archive:
            for member in archive.namelist():
                if not member.lower().endswith(".xml"):
                    continue
                text = archive.read(member).decode("utf-8", "replace")
                start, end = text.find("<StopPoints>"), text.find("</StopPoints>")
                if start < 0 or end < 0:
                    continue
                for code, east, north in STOP_RE.findall(text[start:end]):
                    # 위치가 0,0 으로 비어 있는 StopPoint 가 있다 (바다 한가운데가 된다). 다른 파일에서 다시 찾는다.
                    if code in wanted and code not in coords and float(east) > 0 and float(north) > 0:
                        coords[code] = osgb_to_wgs84(float(east), float(north))
    return coords


def tfl_api_stops(ids):
    """시간표 XML 에 위치가 없던 정류장만 TfL StopPoint API 에 물어본다 (키 없이 됨)."""
    import subprocess
    coords = {}
    ids = sorted(ids)
    for start in range(0, len(ids), 15):
        batch = ids[start:start + 15]
        try:
            out = subprocess.run(
                ["curl", "-fsSL", "--retry", "2", "--max-time", "40", "-A", "snu-visual-makcha/1.0",
                 "https://api.tfl.gov.uk/StopPoint/" + ",".join(batch)],
                check=True, capture_output=True,
            ).stdout
        except subprocess.CalledProcessError as err:
            print("  TfL API 실패:", err)
            continue
        data = json.loads(out)
        for point in data if isinstance(data, list) else [data]:
            if point.get("lat"):
                coords[point.get("naptanId") or point["id"]] = (float(point["lon"]), float(point["lat"]))
    return coords


# --- 도시별 --------------------------------------------------------------------------
def london():
    doc = load_gz("london_tfl_bus_last_departures_20261214.json.gz")
    routes, last, names = collect(doc, lambda r: r["route"], lambda r: r["route"])
    zips = sorted((RAW / "london" / "bus").glob("buses part *.zip"))
    if not zips:
        raise SystemExit("london: data/raw/international/london/bus/ 에 'buses part *.zip' 이 없습니다.")
    coords = txc_stops(zips, set(last))
    missing = set(last) - set(coords)
    if missing:
        print(f"  london: 시간표 XML 에 위치가 없는 정류장 {len(missing)}개 -> TfL API 로 찾기")
        coords.update(tfl_api_stops(missing))
    return dict(
        id="london", name="런던", routes=routes, last=last, names=names, coords=coords, doc=doc,
        about="런던 버스 675개 노선. 24시간·심야 노선(night 가 true)은 막차가 없고, 시각은 시간표가 다음 날로 넘어가는 지점입니다.",
        credit="Powered by TfL Open Data. Contains OS data © Crown copyright and database rights.",
        coord_source="TfL Journey Planner timetables (TransXChange) 2026-12-06 판의 StopPoint 위치 (OSGB36 -> WGS84 변환). XML 에 위치가 0 으로 빈 몇 곳만 TfL StopPoint API 위치",
    )


def nyc():
    doc = load_gz("nyc_mta_bus_last_departures_20261214.json.gz")
    routes, last, names = collect(doc, lambda r: r.get("route_id") or r["route"], lambda r: r.get("route_short_name") or r["route"])
    zips = sorted((RAW / "nyc_bus").glob("gtfs_*.zip"))
    if not zips:
        raise SystemExit("nyc: data/raw/international/nyc_bus/gtfs_*.zip 이 없습니다.")
    return dict(
        id="nyc", name="뉴욕", routes=routes, last=last, names=names, coords=gtfs_stops(zips), doc=doc,
        about="뉴욕 MTA 버스 345개 노선 (5개 보로 + MTA Bus Company).",
        credit="MTA 에서 받은 자료를 이 저장소에서 다시 제공합니다. 예정 시간표이며 정확성을 보장하지 않습니다.",
        coord_source="MTA 버스 정적 GTFS 6개 피드 (gtfs_bx, gtfs_b, gtfs_m, gtfs_q, gtfs_si, gtfs_busco) 의 stops.txt, 2026-12-18 받음",
    )


def paris():
    doc = load_gz("paris_idfm_metro_bus_last_departures_20261214.json.gz")
    # 일드프랑스는 회사마다 같은 노선 번호("1" 등)가 여럿이라 route_id 로 구분한다.
    routes, last, names = collect(doc, lambda r: r["route_id"], lambda r: r["route"])
    path = RAW / "idfm_gtfs.zip"
    if not path.exists():
        raise SystemExit("paris: data/raw/international/idfm_gtfs.zip 이 없습니다.")
    return dict(
        id="paris", name="파리 (일드프랑스)", routes=routes, last=last, names=names, coords=gtfs_stops([path]), doc=doc,
        about="일드프랑스 버스 1,972개 노선 (파리 시내 + 근교). 노선 번호가 같아도 회사가 다르면 다른 노선입니다.",
        credit="Île-de-France Mobilités GTFS. Licence Mobilités (ODbL 기반). 예정 시간표입니다.",
        coord_source="Île-de-France Mobilités GTFS (offre-horaires-tc-gtfs-idfm) 의 stops.txt, 2026-12-14 받음",
    )


def tokyo():
    doc = load_gz("tokyo_toei_metro_bus_last_departures_20261214.json.gz")
    routes, last, names = collect(doc, lambda r: r["route_id"], lambda r: r["route"])
    path = RAW / "toei_bus_gtfs.zip"
    if not path.exists():
        raise SystemExit("tokyo: data/raw/international/toei_bus_gtfs.zip 이 없습니다.")
    return dict(
        id="tokyo", name="도쿄 · 도에이 버스", routes=routes, last=last, names=names, coords=gtfs_stops([path]), doc=doc,
        about="도에이 버스(도쿄도 교통국) 150개 노선만 있습니다. 다른 버스 회사는 없습니다.",
        credit="東京都交通局 GTFS (CC BY 4.0).",
        coord_source="都営バス GTFS (Mobility Database mdb-3175) 의 stops.txt, 2026-12-18 받음",
    )


def write(item):
    last, coords, names = item["last"], item["coords"], item["names"]
    stops, missing = [], []
    for stop_id in sorted(last):
        if stop_id not in coords:
            missing.append(stop_id)
            continue
        lon, lat = coords[stop_id]
        rows = [{"route": key, "t": days} for key, days in sorted(last[stop_id].items())]
        stops.append({"id": stop_id, "name": names.get(stop_id, ""), "lon": round(lon, 5), "lat": round(lat, 5), "last": rows})
    total = len(last)
    meta = item["doc"]["metadata"]
    payload = {
        "note": "공식 정류장 좌표와 이미 모아 둔 예정 버스 막차를 붙인 파일이다. 그림이 아니다. 실제 운행이 아니라 예정 시간표다.",
        "id": item["id"],
        "name": item["name"],
        "about": item["about"],
        "credit": item["credit"],
        "time_unit": "t 는 [평일, 토요일, 일요일] 막차 시각을 그날 0시부터 센 분으로 적었다. 1440 이상은 자정을 넘긴 시각 (1452 = 다음 날 0:12). 운행이 없는 날은 null.",
        "representative_dates": meta.get("representative_dates") or meta.get("day_types"),
        # 막차 파일마다 출처 칸 모양이 달라(글자 또는 {name, url, ...}) 이름만 꺼낸다.
        "last_departure_source": [s.get("name") or s.get("url") if isinstance(s, dict) else s for s in meta.get("sources") or []],
        "coord_source": item["coord_source"],
        "coverage": {"stops_in_timetable": total, "stops_with_coords": len(stops), "stops_without_coords": missing},
        "routes": item["routes"],
        "stops": stops,
    }
    out = SRC / f"bus_{item['id']}.json.gz"
    with gzip.open(out, "wt", encoding="utf-8", compresslevel=9) as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{item['id']}: 노선 {len(item['routes'])}, 정류장 {len(stops)}/{total} 좌표 붙음, 못 붙임 {len(missing)} -> {out.relative_to(ROOT)} {out.stat().st_size // 1024}KB")
    return len(stops), total


def main():
    makers = {"london": london, "nyc": nyc, "paris": paris, "tokyo": tokyo}
    chosen = sys.argv[1:] or list(makers)
    for name in chosen:
        hit, total = write(makers[name]())
        if total and hit / total < 0.95:
            print(f"  주의: {name} 좌표를 붙인 정류장이 95% 미만입니다.")


if __name__ == "__main__":
    main()
