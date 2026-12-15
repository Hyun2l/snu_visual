"""지방 4개 도시(부산·대구·광주·대전) 지하철역 근처 버스 막차 데이터를 만든다.

서울 #17(data/extra/bus_routes.json, bus_near_station.json)과 같은 모양으로
data/extra/regional/<city>/ 아래에 쓴다. 대전은 첫차·막차 파일이 없어(API 키 필요) 아직 비운다.

원본(data/raw/bus_regional/, git 에 안 올림):
  molit_bus_stops_20261109.csv                    국토교통부_전국 버스정류장 위치정보 (data.go.kr 15067528)
  daegu_bus_stop_route_first_last_20261112.csv    대구광역시_시내버스 정류소별_노선별_평균배차간격 (data.go.kr 15060936)
  busan_LineInfo_20261215.xlsx                    부산 BIMS '노선 운행정보' 엑셀 (bus.busan.go.kr, 2023-02-01 기준표)
  busan_StationInfo_20261215.xls                  부산 BIMS '노선별 정류소' (bus.busan.go.kr, 2026-12-15 기준, WGS84)
  gwangju_bus_lines_20261215.json                 광주 버스운행정보 사이트 노선검색 화면이 쓰는 노선·정류소·첫차막차

실행: python3 pipeline/build_regional_bus.py
"""
import csv
import html
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from xlsx_lite import read_rows  # noqa: E402

RAW = ROOT / "data/raw/bus_regional"
OUT = ROOT / "data/extra/regional"
STATIONS = ROOT / "data/out/regional"
RADIUS = 300
MADE = "2026-12-15"


def dist_m(lat1, lon1, lat2, lon2):
    r = math.pi / 180
    x = (lon2 - lon1) * r * math.cos((lat1 + lat2) / 2 * r)
    y = (lat2 - lat1) * r
    return round(math.hypot(x, y) * 6371000)


def hhmm(v):
    """'5:40', '05시 40분', 0.2361(엑셀 하루 비율) → 'HH:MM'. 못 읽으면 None."""
    if v is None:
        return None
    s = str(v).strip()
    m = re.fullmatch(r"(\d{1,2})\s*(?::|시)\s*(\d{1,2})\s*분?", s)
    if m:
        return f"{int(m.group(1)):02d}:{int(m.group(2)):02d}"
    try:
        f = float(s)
    except ValueError:
        return None
    if 0 <= f < 1.5:
        mins = round(f * 24 * 60)
        return f"{mins // 60:02d}:{mins % 60:02d}"
    return None


def load_stations(city):
    return json.load(open(STATIONS / city / "stations.json", encoding="utf-8"))


def near_stops(stations, stops):
    """역마다 반경 안 정류장 [(stop, walk_m)] (가까운 순)."""
    out = {}
    for s in stations:
        cand = []
        for p in stops:
            if abs(p["lat"] - s["lat"]) > 0.004 or abs(p["lon"] - s["lon"]) > 0.005:
                continue
            d = dist_m(s["lat"], s["lon"], p["lat"], p["lon"])
            if d <= RADIUS:
                cand.append((p, d))
        out[s["name"]] = sorted(cand, key=lambda x: x[1])
    return out


def open_text(path):
    """data.go.kr CSV 는 cp949 인 것이 많다. utf-8 로 먼저 읽어 보고 안 되면 cp949."""
    raw = Path(path).read_bytes()
    try:
        return raw.decode("utf-8-sig").splitlines()
    except UnicodeDecodeError:
        return raw.decode("cp949").splitlines()


def molit_stops(manage_city):
    rows = []
    for r in csv.DictReader(open_text(RAW / "molit_bus_stops_20261109.csv")):
        if r["관리도시명"] != manage_city:
            continue
        rows.append({"id": r["정류장번호"], "name": r["정류장명"], "lat": float(r["위도"]),
                     "lon": float(r["경도"]), "ars": r["모바일단축번호"]})
    return rows


def write(city, name, obj):
    d = OUT / city
    d.mkdir(parents=True, exist_ok=True)
    with open(d / f"{name}.json", "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)


# ---------------- 대구: 정류장별 첫차·막차가 있다 ----------------
DG_DAY = {"평일": ["weekday"], "토요일(감차)": ["saturday"], "토요일(1,3,5주)": ["saturday_1_3_5"],
          "휴일": ["holiday"], "공통": ["weekday", "saturday", "holiday"]}


def build_daegu():
    stations = load_stations("daegu")
    stops = molit_stops("대구BIS")
    times = {}
    for r in csv.DictReader(open_text(RAW / "daegu_bus_stop_route_first_last_20261112.csv")):
        times.setdefault(r["정류소ID"], []).append(r)
    unknown = set()
    res = []
    for st in stations:
        routes = {}
        for p, d in near_stops([st], stops)[st["name"]]:
            sid = p["id"].removeprefix("DGB")
            for r in times.get(sid, []):
                key = (r["노선"], r["진행방향"])
                if key in routes and routes[key]["stop_id"] != sid:
                    continue  # 같은 노선·방향은 가장 가까운 정류장 하나만
                e = routes.setdefault(key, {"no": r["노선"], "dir": r["진행방향"], "stop_id": sid,
                                            "stop_name": p["name"], "walk_m": d})
                days = DG_DAY.get(r["시간표유형"])
                if days is None:
                    unknown.add(r["시간표유형"])
                    continue
                for day in days:
                    e[day] = {"first": r["첫차"], "last": r["막차"]}
        res.append({"station": st["name"], "routes": sorted(routes.values(), key=lambda x: (x["no"], x["dir"]))})
    write("daegu", "bus_near_station", {
        "made": MADE, "radius_m": RADIUS,
        "source": "대구광역시_시내버스 정류소별_노선별_평균배차간격 20261112 + 국토교통부 전국 버스정류장 위치정보 20261109",
        "note": "first/last 는 그 정류장을 지나는 시각(정류장 기준)이라 서울·부산·광주(노선 기점 출발 기준)보다 정확하다. "
                "saturday 는 '토요일(감차)', saturday_1_3_5 는 '토요일(1,3,5주)' 표, '공통' 은 세 요일 모두에 넣었다. "
                "구미·사곡·북삼·왜관(대경선, 대구 밖)은 대구 버스 자료 범위 밖이라 비어 있다.",
        "stations": res})
    return res, unknown


# ---------------- 부산: 노선 단위 첫차·막차 + 노선별 정류장 ----------------
def busan_routes():
    path = RAW / "busan_LineInfo_20261215.xlsx"
    out = []
    for sheet, kind in ((0, "일반"), (1, "심야")):
        rows = list(read_rows(path, sheet))
        for r in rows:
            if not r or not str(r[0]).strip().isdigit() or not str(r[1]).strip():
                continue
            no = str(r[1]).strip()
            if kind == "일반":
                fl, head = r[21] if len(r) > 21 else "", r[13]
            else:
                fl, head = r[14] if len(r) > 14 else "", r[11]
                no = f"{no}(심야)"
            parts = re.split(r"[\s/\n]+", str(fl).strip())
            first = hhmm(parts[0]) if parts and parts[0] else None
            last = hhmm(parts[1]) if len(parts) > 1 else None
            if kind == "심야" and last is None:
                last = first  # 한 번만 다니는 심야 노선(값 하나)
            try:
                head = int(float(head))
            except (TypeError, ValueError):
                head = None
            out.append({"no": no, "type": kind, "from": str(r[3]).replace("\n", " ").strip(),
                        "to": str(r[5]).replace("\n", " ").strip(),
                        "first": first, "last": last, "headway_min": head})
    return out


def busan_route_stops():
    raw = (RAW / "busan_StationInfo_20261215.xls").read_bytes()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("euc-kr")
    stops = []
    for tr in re.findall(r"<tr>(.*?)</tr>", text, re.S)[1:]:
        c = [html.unescape(re.sub("<[^>]+>", "", x)).strip()
             for x in re.findall(r"<td[^>]*>(.*?)(?=<td|$)", tr, re.S)]
        if len(c) < 11:
            continue
        try:
            lon, lat = float(c[7]), float(c[8])
        except ValueError:
            continue
        stops.append({"no": c[0], "seq": int(c[1]), "name": c[2], "lon": lon, "lat": lat,
                      "ars": c[9], "id": c[10]})
    return stops


def route_level_near(stations, routes, route_stops, key="no"):
    """노선 단위(기점 출발) 첫차·막차를 역 근처 정류장에 붙인다. 노선마다 가장 가까운 정류장 하나.
    key: 노선을 구별하는 필드 (부산은 노선번호, 광주는 같은 번호가 여럿이라 line_id)."""
    by_no = {r[key]: r for r in routes}
    res = []
    for st in stations:
        best = {}
        for p in route_stops:
            k = p[key]
            if k not in by_no:
                continue
            if abs(p["lat"] - st["lat"]) > 0.004 or abs(p["lon"] - st["lon"]) > 0.005:
                continue
            d = dist_m(st["lat"], st["lon"], p["lat"], p["lon"])
            if d <= RADIUS and (k not in best or d < best[k][1]):
                best[k] = (p, d)
        rs = []
        for k, (p, d) in best.items():
            r = by_no[k]
            kind = {"type": r["type"]} if "type" in r else {"kind_code": r["kind_code"]}
            rs.append({"no": r["no"], **kind, "stop_id": p["id"], "stop_name": p["name"], "walk_m": d,
                       "first": r["first"], "last": r["last"]})
        res.append({"station": st["name"], "routes": sorted(rs, key=lambda x: (x["walk_m"], x["no"]))})
    return res


def build_busan():
    routes = busan_routes()
    stops = busan_route_stops()
    with_time = [r for r in routes if r["last"]]
    write("busan", "bus_routes", {
        "made": MADE, "source": "부산 BIMS 노선 운행정보 엑셀 (표 기준일 2023-02-01, 2026-12-15 받음)",
        "note": "노선 단위 첫차·막차(기점 출발 기준). 정류장별 도착 시각이 아니다. 표 기준일이 2023-02-01 이라 "
                "그 뒤 바뀐 노선은 다를 수 있다. 마을버스는 이 표에 없어 뺐다.",
        "routes": routes})
    near = route_level_near(load_stations("busan"), with_time, stops)
    write("busan", "bus_near_station", {
        "made": MADE, "radius_m": RADIUS,
        "source": "부산 BIMS 노선별 정류소(2026-12-15, WGS84) + 노선 운행정보(2023-02-01 기준표)",
        "note": "walk_m 은 직선거리. first/last 는 노선 기점 출발 기준이라 이 정류장 통과 시각은 더 늦을 수 있다. "
                "김해·양산·울산 쪽 역은 부산 시내버스만 들어가 있어 비거나 적다.",
        "stations": near})
    return routes, near


# ---------------- 광주: 노선 단위 첫차·막차 + 노선별 정류장 ----------------
def build_gwangju():
    src = json.load(open(RAW / "gwangju_bus_lines_20261215.json", encoding="utf-8"))
    lines = {str(l["LINE_ID"]): l for l in src["lines"]}
    routes, stops = [], []
    for lid, det in src["detail"].items():
        l = lines[lid]
        first, last = hhmm(det.get("FIRST_RUN_TIME")), hhmm(det.get("LAST_RUN_TIME"))
        head = re.findall(r"\d+", det.get("RUN_INTERVAL") or "")
        routes.append({"no": l["LINE_NAME"], "line_id": lid, "kind_code": l["LINE_KIND"],
                       "from": l.get("DIR_DOWN_NAME"), "to": l.get("DIR_UP_NAME"),
                       "first": first, "last": last,
                       "headway_min": "~".join(head) if head else None})
        for p in src["stations"].get(lid, []):
            stops.append({"no": l["LINE_NAME"], "line_id": lid, "name": p["BUSSTOP_NAME"], "id": str(p["BUSSTOP_ID"]),
                          "ars": p.get("ARS_ID"), "lat": p["LATITUDE"], "lon": p["LONGITUDE"]})
    routes.sort(key=lambda r: r["no"])
    write("gwangju", "bus_routes", {
        "made": MADE, "source": "광주 버스운행정보(bus.jeonnam-gwangju.go.kr) 노선검색 노선상세 2026-12-15",
        "note": "노선 단위 첫차·막차(기점 출발 기준). 역 300m 안을 지나는 노선만 모았다. "
                "kind_code 는 사이트의 LINE_KIND 숫자 그대로다(뜻은 사이트가 밝히지 않아 이름을 붙이지 않았다). "
                "from/to 는 사이트의 두 방향 이름(DIR_DOWN_NAME/DIR_UP_NAME).",
        "routes": routes})
    near = route_level_near(load_stations("gwangju"), [r for r in routes if r["last"]], stops, key="line_id")
    write("gwangju", "bus_near_station", {
        "made": MADE, "radius_m": RADIUS,
        "source": "광주 버스운행정보 노선별 정류소 좌표 + 노선상세 첫차·막차 2026-12-15",
        "note": "walk_m 은 직선거리. first/last 는 노선 기점 출발 기준이라 이 정류장 통과 시각은 더 늦을 수 있다.",
        "stations": near})
    return routes, near


def summary(city, near):
    n = sum(1 for s in near if s["routes"])
    r = sum(len(s["routes"]) for s in near)
    empty = [s["station"] for s in near if not s["routes"]]
    print(f"{city}: 역 {len(near)}곳 중 {n}곳에 버스 {r}건, 빈 역 {empty}")


if __name__ == "__main__":
    dg, unknown = build_daegu()
    summary("대구", dg)
    if unknown:
        print("대구 모르는 시간표유형:", unknown)
    br, bn = build_busan()
    print("부산 노선", len(br), "막차 있음", sum(1 for r in br if r["last"]))
    summary("부산", bn)
    if (RAW / "gwangju_bus_lines_20261215.json").exists():
        gr, gn = build_gwangju()
        print("광주 노선", len(gr))
        summary("광주", gn)
