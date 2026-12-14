"""일반버스 막차 + 첫차 기다릴 곳(찜질방·사우나·PC방) → data/extra/

    python3 pipeline/build_extra_bus_wait.py
    python3 pipeline/build_extra_bus_wait.py --bus-radius 300 --wait-radius 500

입력 (data/raw/extra/, 커밋하지 않음. 서울 열린데이터광장에서 키 없이 내려받음)
- 서울시버스노선기본정보(YYYYMMDD).xlsx      OA-15066  노선별 첫차·막차·배차간격
- 서울시버스노선별정류소정보(YYYYMMDD).xlsx  OA-1095   노선별 정류소와 좌표(WGS84)
- 서울시 목욕장업 인허가 정보.csv               OA-16146  찜질방·사우나·목욕탕
- 서울시 인터넷컴퓨터게임시설제공업 인허가 정보.csv  OA-16018  PC방

출력 (새 파일만 만든다. data/out, web 은 건드리지 않는다)
- data/extra/bus_routes.json       서울 버스 노선별 첫차·막차 (N버스 제외)
- data/extra/bus_near_station.json 역 근처(기본 300m) 일반버스 노선과 그 노선 막차
- data/extra/wait_places.json      역 근처(기본 500m) 영업 중인 찜질방·사우나·PC방

역 목록은 data/out/stations.json (없으면 data/fixtures). 표준 라이브러리만 쓴다 (엑셀은 xlsx_lite.py).
"""
import argparse
import csv
import glob
import json
import math
from datetime import date

from seoul_api import ROOT, save_json
from xlsx_lite import read_rows

ap = argparse.ArgumentParser()
ap.add_argument("--bus-radius", type=int, default=300, help="역에서 버스 정류장까지 최대 거리(m)")
ap.add_argument("--wait-radius", type=int, default=500, help="역에서 찜질방·PC방까지 최대 거리(m)")
args = ap.parse_args()

RAW = ROOT / "data/raw/extra"
OUT = ROOT / "data/extra"


def latest(pattern):
    files = sorted(glob.glob(str(RAW / pattern)))
    if not files:
        raise SystemExit(f"{RAW / pattern} 가 없어요. 서울 열린데이터광장에서 내려받아 data/raw/extra/ 에 넣어 주세요.")
    return files[-1]


def meters(lat1, lon1, lat2, lon2):
    """하버사인 공식: 지구를 공으로 보고 두 좌표 사이 거리(m) (build_nbus.py 와 같음)"""
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


# ---------- 인허가 좌표(중부원점 TM, 베셀 타원체) → 위도·경도(WGS84) ----------
# 서울시 인허가 자료의 좌표는 EPSG:5174 (중부원점, 베셀 1841) 이다.
# pyproj 없이 쓰려고 직접 계산한다: ① TM 역변환으로 베셀 위경도 ② 7변수 변환으로 WGS84.
BESSEL_A, BESSEL_F = 6377397.155, 1 / 299.1528128
WGS_A, WGS_F = 6378137.0, 1 / 298.257223563
LAT0, LON0 = math.radians(38.0), math.radians(127.0028902777778)
K0, X0, Y0 = 1.0, 200000.0, 500000.0
TOWGS = (-115.80, 474.99, 674.11, 1.16, -2.31, -1.63, 6.43)  # dx dy dz(m) rx ry rz(초) ds(ppm)


def _meridian(phi, a, e2):
    e4, e6 = e2 * e2, e2 * e2 * e2
    return a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
                - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi)
                + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi)
                - (35 * e6 / 3072) * math.sin(6 * phi))


def _tm_inverse(x, y, a, f):
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    m = _meridian(LAT0, a, e2) + (y - Y0) / K0
    mu = m / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    phi1 = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu)
            + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
            + (151 * e1 ** 3 / 96) * math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * math.sin(8 * mu))
    c1 = ep2 * math.cos(phi1) ** 2
    t1 = math.tan(phi1) ** 2
    n1 = a / math.sqrt(1 - e2 * math.sin(phi1) ** 2)
    r1 = a * (1 - e2) / (1 - e2 * math.sin(phi1) ** 2) ** 1.5
    d = (x - X0) / (n1 * K0)
    lat = phi1 - (n1 * math.tan(phi1) / r1) * (d * d / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4 / 24
                                               + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d ** 6 / 720)
    lon = LON0 + (d - (1 + 2 * t1 + c1) * d ** 3 / 6
                  + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d ** 5 / 120) / math.cos(phi1)
    return lat, lon


def _to_xyz(lat, lon, a, f):
    e2 = f * (2 - f)
    n = a / math.sqrt(1 - e2 * math.sin(lat) ** 2)
    return (n * math.cos(lat) * math.cos(lon), n * math.cos(lat) * math.sin(lon), n * (1 - e2) * math.sin(lat))


def _from_xyz(x, y, z, a, f):
    e2 = f * (2 - f)
    lon = math.atan2(y, x)
    p = math.hypot(x, y)
    lat = math.atan2(z, p * (1 - e2))
    for _ in range(6):
        n = a / math.sqrt(1 - e2 * math.sin(lat) ** 2)
        lat = math.atan2(z + e2 * n * math.sin(lat), p)
    return lat, lon


def tm_to_wgs84(x, y):
    lat, lon = _tm_inverse(x, y, BESSEL_A, BESSEL_F)
    X, Y, Z = _to_xyz(lat, lon, BESSEL_A, BESSEL_F)
    dx, dy, dz, rx, ry, rz, ds = TOWGS
    rx, ry, rz = (math.radians(v / 3600) for v in (rx, ry, rz))
    s = 1 + ds * 1e-6
    X2 = dx + s * (X - rz * Y + ry * Z)
    Y2 = dy + s * (rz * X + Y - rx * Z)
    Z2 = dz + s * (-ry * X + rx * Y + Z)
    lat, lon = _from_xyz(X2, Y2, Z2, WGS_A, WGS_F)
    return math.degrees(lat), math.degrees(lon)


# ---------- 역 ----------
st_file = next(p for p in (ROOT / "data/out/stations.json", ROOT / "data/fixtures/stations.json") if p.exists())
stations = json.loads(st_file.read_text(encoding="utf-8"))

# ---------- 1. 버스 노선 첫차·막차 ----------
route_file = latest("서울시버스노선기본정보(*).xlsx")
rows = list(read_rows(route_file))
head = rows[0]
col = {name: i for i, name in enumerate(head)}
routes = {}
for r in rows[1:]:
    no = str(r[col["노선번호"]] or "").strip()
    if not no or no.startswith("N"):        # N버스는 nbus.json 에서 따로 다룬다
        continue
    if no in routes:                        # 업체가 둘인 노선은 한 번만
        continue
    routes[no] = {
        "no": no,
        "type": str(r[col["유형"]] or "").strip() or "기타",
        "from": r[col["기점명"]], "to": r[col["종점명"]],
        "first": r[col["첫차시간"]], "last": r[col["막차시간"]],
        "headway_min": int(float(r[col["배차간격"]])) if str(r[col["배차간격"]]).strip() else None,
    }
route_date = route_file.split("(")[-1].split(")")[0]

# ---------- 2. 역 근처 일반버스 ----------
stop_file = latest("서울시버스노선별정류소정보(*).xlsx")
srows = list(read_rows(stop_file))
sc = {name: i for i, name in enumerate(srows[0])}
stops = []
no_route = set()
for r in srows[1:]:
    no = str(r[sc["노선명"]] or "").strip()
    if not no or no.startswith("N"):
        continue
    if no not in routes:
        no_route.add(no)
        continue
    try:
        lon, lat = float(r[sc["X좌표"]]), float(r[sc["Y좌표"]])
    except (TypeError, ValueError):
        continue
    stops.append((no, str(r[sc["ARS_ID"]] or ""), r[sc["정류소명"]], lat, lon))

near = []
for s in stations:
    best = {}
    for no, ars, name, lat, lon in stops:
        if abs(lat - s["lat"]) > 0.005 or abs(lon - s["lon"]) > 0.006:   # 대충 500m 밖은 계산 생략
            continue
        d = meters(s["lat"], s["lon"], lat, lon)
        if d <= args.bus_radius and (no not in best or d < best[no][0]):
            best[no] = (d, ars, name)
    if best:
        rs = [{"no": no, "type": routes[no]["type"], "stop_id": ars, "stop_name": name, "walk_m": round(d),
               "first": routes[no]["first"], "last": routes[no]["last"]}
              for no, (d, ars, name) in best.items()]
        rs.sort(key=lambda x: (x["walk_m"], x["no"]))
        near.append({"station": s["id"], "routes": rs})

# ---------- 3. 첫차 기다릴 곳 ----------
def kind_of_bath(biz):
    if "찜질" in biz or "한증막" in biz:
        return "찜질방"
    return "사우나·목욕탕"


places = []
skipped = 0
for path, kind_fn in ((RAW / "서울시 목욕장업 인허가 정보.csv", lambda r: kind_of_bath(r.get("업태구분명", ""))),
                      (RAW / "서울시 인터넷컴퓨터게임시설제공업 인허가 정보.csv", lambda r: "PC방")):
    for r in csv.DictReader(path.open(encoding="cp949")):
        if not r["영업상태명"].startswith("영업"):      # 폐업·말소 빼고 영업 중인 곳만
            continue
        try:
            x, y = float(r["좌표정보(X)"]), float(r["좌표정보(Y)"])
        except ValueError:
            skipped += 1
            continue
        lat, lon = tm_to_wgs84(x, y)
        places.append({"name": r["사업장명"].strip(), "kind": kind_fn(r),
                       "address": (r["도로명주소"] or r["지번주소"]).strip(),
                       "lat": round(lat, 6), "lon": round(lon, 6)})

wait = []
for s in stations:
    ps = []
    for p in places:
        if abs(p["lat"] - s["lat"]) > 0.008 or abs(p["lon"] - s["lon"]) > 0.01:
            continue
        d = meters(s["lat"], s["lon"], p["lat"], p["lon"])
        if d <= args.wait_radius:
            ps.append({**p, "walk_m": round(d)})
    if ps:
        ps.sort(key=lambda x: (x["walk_m"], x["name"]))
        wait.append({"station": s["id"], "places": ps})

# ---------- 저장 ----------
OUT.mkdir(parents=True, exist_ok=True)
today = date.today().isoformat()
save_json(OUT / "bus_routes.json", {
    "made": today, "source": f"서울시 버스노선 기본정보 {route_date} (OA-15066)",
    "note": "노선 단위 첫차·막차(기점 출발 기준). 정류장별 도착 시각이 아니다. N버스는 nbus.json 쪽.",
    "routes": sorted(routes.values(), key=lambda x: x["no"])})
save_json(OUT / "bus_near_station.json", {
    "made": today, "radius_m": args.bus_radius,
    "source": f"OA-1095 노선별정류소 {stop_file.split('(')[-1].split(')')[0]} + OA-15066 노선 막차",
    "note": "walk_m 은 직선거리. first/last 는 노선 기점 출발 기준이라 이 정류장 통과 시각은 더 늦을 수 있다.",
    "stations": near})
save_json(OUT / "wait_places.json", {
    "made": today, "radius_m": args.wait_radius,
    "source": "서울시 목욕장업 인허가(OA-16146), 인터넷컴퓨터게임시설제공업 인허가(OA-16018), 영업 중인 곳만",
    "note": "영업시간·24시간 여부는 원본에 없다. 좌표는 EPSG:5174 를 WGS84 로 바꾼 값(수 m 오차 가능). walk_m 은 직선거리.",
    "stations": wait})

print(f"버스 노선 {len(routes)}개 (N 제외), 정류장 줄 {len(stops)}, 노선표에 없는 노선명 {len(no_route)}개")
print(f"역 {len(stations)}개 중 {args.bus_radius}m 안에 일반버스 있는 역 {len(near)}개")
print(f"기다릴 곳 {len(places)}곳 (좌표 없음 {skipped}), {args.wait_radius}m 안에 하나라도 있는 역 {len(wait)}개")
