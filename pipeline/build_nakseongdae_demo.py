"""시연용(낙성대역, 평일 00:30) 데이터 4가지를 CSV 로 만든다.

  ① data/extra/nakseongdae_wait_places.csv   낙성대역 1.5km 안 첫차 기다릴 곳
  ② data/extra/nakseongdae_bus_last.csv      낙성대역 근처 정류소별 일반·마을·경기 버스 첫차·막차
  ③ data/extra/nakseongdae_nbus.csv          낙성대역 근처 정류소별 N15·N61·N75 첫차·막차
  ④ data/extra/light_rail_last_weekday.csv   용인에버라인·인천2호선·GTX-A 평일 막차

입력
  data/raw/extra/ 의 목욕장업·PC방 인허가 CSV (커밋 안 함)
  data/extra/bus_routes.json   (build_extra_bus_wait.py 결과)
  data/raw/extra/서울시버스노선별정류소정보(*).xlsx (정류소 좌표·순번, 커밋 안 함)
  data/manual/nbus_public_timetable_20261213.json   (N버스 배차간격)
  data/manual/nakseongdae_kakao_check_20261214.json  (카카오맵에서 본 영업시간·좌표)
  data/manual/nakseongdae_stop_times_20261214.json   (bus.go.kr 정류소별 첫차·막차)
  data/manual/light_rail_last_weekday_20261214.json  (운영사 공식 시간표, GTX-A 는 카카오맵 역별 시간표)

표준 라이브러리만 쓴다. 실행: python3 pipeline/build_nakseongdae_demo.py
"""
import csv
import glob
import json
import math
from pathlib import Path

from xlsx_lite import read_rows

ROOT = Path(__file__).resolve().parent.parent
EXTRA = ROOT / "data/extra"
MANUAL = ROOT / "data/manual"
STATION = "낙성대"
PLACE_RADIUS = 1500   # ① 반경 (m)


def meters(lat1, lon1, lat2, lon2):
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


# ---------- 좌표 변환 ----------
# 서울시 인허가 좌표(EPSG:5174) → 위경도. build_extra_bus_wait.py 와 같은 계산(그 파일에서 그대로 옮김).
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



# 카카오맵 공개 길찾기 링크(map.kakao.com/link/to/<장소id>)가 주소창에 남기는 좌표(WCONGNAMUL) → 위경도.
# 2.5 로 나누면 경도 원점이 127도인 횡메르카토르 좌표가 되고, 이미 세계측지계라 데이텀 변환은 하지 않는다.
# 인허가 좌표가 있는 3곳(콤마PC·콤마 피시방·관악24시불가마사우나)과 맞춰 보니 3~12m 차이였다.
def wcong_to_wgs84(x, y):
    global LON0
    keep, LON0 = LON0, math.radians(127.0)
    lat, lon = _tm_inverse(x / 2.5, y / 2.5, BESSEL_A, BESSEL_F)
    LON0 = keep
    return math.degrees(lat), math.degrees(lon)


def kind_of_bath(uptae):
    return "찜질방" if ("찜질" in uptae or "한증막" in uptae) else "사우나·목욕탕"


def overnight(hours):
    """00:30~첫차(05시대)까지 열려 있나. 시간을 못 봤으면 '미확인'."""
    if not hours:
        return "미확인"
    if "00:00~24:00" in hours:
        return "Y"
    return "N"


def write_csv(path, fields, rows):
    with open(path, "w", encoding="utf-8-sig", newline="") as fp:
        w = csv.DictWriter(fp, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    print(f"저장: {path.relative_to(ROOT)} ({len(rows)}줄)")


st_file = next(p for p in (ROOT / "data/out/stations.json", ROOT / "data/fixtures/stations.json") if p.exists())
st = next(s for s in json.loads(st_file.read_text(encoding="utf-8")) if s["id"] == STATION)
SLAT, SLON = st["lat"], st["lon"]

# ---------- ① 첫차 기다릴 곳 ----------
kakao = json.loads((MANUAL / "nakseongdae_kakao_check_20261214.json").read_text(encoding="utf-8"))
lic_hours = kakao["license_hours"]
RAW = ROOT / "data/raw/extra"
places = []
for path, kind_fn in ((RAW / "서울시 목욕장업 인허가 정보.csv", lambda r: kind_of_bath(r.get("업태구분명", ""))),
                      (RAW / "서울시 인터넷컴퓨터게임시설제공업 인허가 정보.csv", lambda r: "PC방")):
    for r in csv.DictReader(path.open(encoding="cp949")):
        if not r["영업상태명"].startswith("영업"):
            continue
        try:
            lat, lon = tm_to_wgs84(float(r["좌표정보(X)"]), float(r["좌표정보(Y)"]))
        except ValueError:
            continue
        places.append({"name": r["사업장명"].strip(), "kind": kind_fn(r), "lat": lat, "lon": lon,
                       "addr": (r["도로명주소"] or r["지번주소"]).strip(), "tel": (r.get("전화번호") or "").strip()})
rows = []
for p in places:
    d = meters(SLAT, SLON, p["lat"], p["lon"])
    if d > PLACE_RADIUS:
        continue
    k = lic_hours.get(p["name"], {})
    hours = k.get("hours", "")
    rows.append({
        "name": p["name"], "kind": p["kind"], "lat": round(p["lat"], 6), "lon": round(p["lon"], 6),
        "walk_m": round(d), "hours": hours or "확인 못 함", "overnight": overnight(hours), "price": k.get("price", ""),
        "tel": p.get("tel", ""), "addr": p.get("addr", ""), "kakao_name": k.get("kakao_name", ""),
        "source": "서울시 인허가(좌표) + 카카오맵(영업시간)" if hours else "서울시 인허가",
        "note": k.get("note", "") or ("" if k else "카카오맵 주변 검색 결과에 안 나옴(폐업·이름 변경일 수 있음)"),
    })
for p in kakao["kakao_only"]:
    lat, lon = wcong_to_wgs84(p["wcong_x"], p["wcong_y"])
    d = meters(SLAT, SLON, lat, lon)
    if d > PLACE_RADIUS:
        continue
    rows.append({
        "name": p["name"], "kind": p["kind"], "lat": round(lat, 6), "lon": round(lon, 6),
        "walk_m": round(d), "hours": p["hours"] or "확인 못 함", "overnight": overnight(p["hours"]), "price": p.get("price", ""),
        "tel": "", "addr": p["addr"], "kakao_name": p["name"], "source": "카카오맵(좌표·영업시간)", "note": p.get("note", ""),
    })
order = {"Y": 0, "미확인": 1, "N": 2}
rows.sort(key=lambda r: (order[r["overnight"]], r["walk_m"]))
write_csv(EXTRA / "nakseongdae_wait_places.csv",
          ["name", "kind", "lat", "lon", "walk_m", "hours", "overnight", "price", "tel", "addr", "kakao_name", "source", "note"], rows)

# ---------- ②③ 정류소별 첫차·막차 ----------
# bus.go.kr 정류소 화면의 "[전일] 첫차 ~ 막차" = 전날 그 정류소를 실제로 처음·마지막으로 지난 시각.
# (12/14 에 본 값이라 전일은 12/13 일요일. 평일 값은 평일 다음 날 다시 보면 됨)
stop_times = json.loads((MANUAL / "nakseongdae_stop_times_20261214.json").read_text(encoding="utf-8"))
routes = {r["no"]: r for r in json.loads((EXTRA / "bus_routes.json").read_text(encoding="utf-8"))["routes"]}
stop_file = sorted(glob.glob(str(ROOT / "data/raw/extra/서울시버스노선별정류소정보(*).xlsx")))[-1]
srows = list(read_rows(stop_file))
c = {n: i for i, n in enumerate(srows[0])}
stop_pos = {}
for r in srows[1:]:
    try:
        stop_pos[str(r[c["ARS_ID"]])] = (float(r[c["Y좌표"]]), float(r[c["X좌표"]]))
    except (TypeError, ValueError):
        continue


def hm_to_min(t):
    """'00:21' → 1461 처럼 운행일 기준 분. 새벽 4시 전은 전날 밤의 연장으로 본다."""
    h, m = map(int, t.split(":"))
    return (h + 24 if h < 4 else h) * 60 + m


bus_rows, n_rows = [], []
for r in stop_times["rows"]:
    lat, lon = stop_pos.get(r["ars_id"], (None, None))
    walk = round(meters(SLAT, SLON, lat, lon)) if lat is not None else ""
    base = {"bus_no": r["bus_no"], "type": r["type"], "stop_name": r["stop_name"], "ars_id": r["ars_id"],
            "walk_m": walk, "toward": r["toward"], "first_at_stop": r["first"], "last_at_stop": r["last"],
            "last_min": hm_to_min(r["last"]), "basis": "12/13(일) 실제" if r["basis"] == "전일" else "시간표"}
    if r["bus_no"].startswith("N"):
        base.pop("type")
        n_rows.append(base)
    else:
        rt = routes.get(r["bus_no"])
        note = ""
        if r["type"] == "경기":
            note = "경기도 버스(서울시 노선 자료에는 없음)"
        elif r["last"] < "12:00" and r["last"] >= "03:00":
            note = "새벽 출근 시간대만 다니는 노선"
        base.update({"route": f'{rt["from"]}→{rt["to"]}' if rt else "", "last_from_start": rt["last"] if rt else "", "note": note})
        bus_rows.append(base)
bus_rows.sort(key=lambda r: (r["walk_m"], r["bus_no"]))
write_csv(EXTRA / "nakseongdae_bus_last.csv",
          ["bus_no", "type", "route", "stop_name", "ars_id", "walk_m", "toward", "first_at_stop", "last_at_stop",
           "last_min", "basis", "last_from_start", "note"], bus_rows)

tt = {r["route_no"]: r for r in json.loads((MANUAL / "nbus_public_timetable_20261213.json").read_text(encoding="utf-8"))["city_night_routes"]}
for r in n_rows:
    r.update({"route_first_last": tt[r["bus_no"]]["first_last"], "headway": tt[r["bus_no"]]["headway"]})
n_rows.sort(key=lambda r: (r["bus_no"], r["walk_m"]))
write_csv(EXTRA / "nakseongdae_nbus.csv",
          ["bus_no", "stop_name", "ars_id", "walk_m", "toward", "first_at_stop", "last_at_stop", "last_min", "basis",
           "route_first_last", "headway"], n_rows)

# ---------- ④ 에버라인·인천2호선·GTX-A (전 역) ----------
lr = json.loads((MANUAL / "light_rail_last_weekday_20261214.json").read_text(encoding="utf-8"))
write_csv(EXTRA / "light_rail_last_weekday.csv", ["line", "station", "direction", "first", "last", "last_min", "source"], lr["rows"])
