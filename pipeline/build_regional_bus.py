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


def build_daegu(by_ars):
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
    _, k_near = kakao_part(stations, ["kakao_station_scan_20261215.json"], "K", by_ars)
    for st in k_near:
        for r in st["routes"]:
            r["src"] = "kakao"
    res = merge_near(res, k_near)
    write("daegu", "bus_near_station", {
        "made": MADE, "radius_m": RADIUS,
        "source": "대구광역시_시내버스 정류소별_노선별_평균배차간격 20261112 + 국토교통부 전국 버스정류장 위치정보 20261109",
        "note": "first/last 는 그 정류장을 지나는 시각(정류장 기준)이라 서울·부산·광주(노선 기점 출발 기준)보다 정확하다. "
                "saturday 는 '토요일(감차)', saturday_1_3_5 는 '토요일(1,3,5주)' 표, '공통' 은 세 요일 모두에 넣었다. "
                "구미·사곡·북삼·왜관(대경선, 대구 밖)은 카카오맵 노선 화면에서 읽은 구미·칠곡 버스(src=kakao, 기점 출발 기준)로 채웠다.",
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


def route_level_near(stations, routes, route_stops, key="no", src=None):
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
            e = {"no": r["no"], **kind, "stop_id": p["id"], "stop_name": p["name"], "walk_m": d,
                 "first": r["first"], "last": r["last"]}
            if src or r.get("src"):
                e["src"] = r.get("src") or src
            rs.append(e)
        res.append({"station": st["name"], "routes": sorted(rs, key=lambda x: (x["walk_m"], x["no"]))})
    return res


# ---------------- 카카오맵 화면에서 읽은 노선 (빈칸 채우기) ----------------
# 카카오맵 버스 노선 화면(지도 앱 UI)을 열어 '첫차/막차'(기점 출발 기준)와 정류장 목록(정류장 번호)을 읽어 둔 JSON.
# 정류장 번호(ARS)는 국토교통부 전국 버스정류장 파일의 '모바일단축번호'로 좌표를 찾는다.
def molit_by_ars():
    out = {}
    for r in csv.DictReader(open_text(RAW / "molit_bus_stops_20261109.csv")):
        if r["모바일단축번호"]:
            out.setdefault(r["모바일단축번호"], []).append(
                {"id": r["정류장번호"], "name": r["정류장명"], "lat": float(r["위도"]), "lon": float(r["경도"])})
    return out


def kakao_panels(path):
    """카카오 JSON 에서 노선 화면(panel)들을 꺼낸다. 같은 노선(번호·첫 정류장·끝 정류장)은 하나만."""
    d = json.load(open(RAW / path, encoding="utf-8"))
    panels = []
    if "routes" in d:  # 노선 번호로 찾은 것
        for v in d["routes"].values():
            panels += v.get("res", [])
    else:  # 역 근처 정류장에서 찾은 것
        for stops in d["res"].values():
            for st in stops:
                panels += st["routes"]
    seen, out = set(), []
    for p in panels:
        if not p.get("ok") or not p.get("stops"):
            continue
        no = (p.get("kakao_no") or "").strip() or p["summary"].split(" / ")[0].strip()
        if p.get("type") == "급행" and no.isdigit():
            no = "급행" + no
        k = (no, p["stops"][0]["ars"], p["stops"][-1]["ars"])
        if k in seen:
            continue
        seen.add(k)
        out.append({"no": no, "first": p["first"], "last": p["last"], "provider": p.get("provider", ""),
                    "type": p.get("type") or None, "from": p.get("start") or p["stops"][0]["name"],
                    "to": p.get("end"), "stops": p["stops"]})
    return out


def _norm(name):
    return re.sub(r"[\s.·()\[\]\-_,/]|역$", "", name or "")


def same_stop_name(a, b):
    a, b = _norm(a), _norm(b)
    return bool(a) and bool(b) and (a == b or a in b or b in a)


def kakao_route_stops(panels, by_ars, key_prefix):
    """panel 의 정류장 번호 → 좌표. 같은 번호가 여러 도시에 있으면 좌표 후보를 모두 둔다(역 300m 안만 쓰므로 섞이지 않음)."""
    routes, stops = [], []
    for i, p in enumerate(panels):
        rid = f"{key_prefix}{i}"
        routes.append({"rid": rid, "no": p["no"], "type": p["type"] or "", "first": p["first"], "last": p["last"],
                       "src": "kakao"})
        for s in p["stops"]:
            for c in by_ars.get(s["ars"], []):
                if not same_stop_name(s["name"], c["name"]):
                    continue  # 정류장 번호가 다른 도시와 겹칠 수 있어, 이름까지 맞는 것만 쓴다
                stops.append({"rid": rid, "no": p["no"], "id": c["id"], "name": s["name"] or c["name"],
                              "lat": c["lat"], "lon": c["lon"]})
    return routes, stops


# ---------------- 양산: 시 공개 파일(노선별 정류장 + 기점 출발 시각) ----------------
def yangsan():
    stops = {r["정류장아이디"]: r for r in csv.DictReader(open_text(RAW / "yangsan_stops_20251212.csv"))}
    times = {}
    for r in csv.DictReader(open_text(RAW / "yangsan_departures_20260714.csv")):
        rid = r["노선아이디"].lstrip("'").lstrip("0")
        t = r["기점출발시간"].strip()
        if re.fullmatch(r"\d{1,2}:\d{2}", t):
            h, m = map(int, t.split(":"))
            times.setdefault(rid, []).append((h + 24 if h < 3 else h) * 60 + m)
    names, route_stops = {}, []
    for r in csv.DictReader(open_text(RAW / "yangsan_route_stops_20260616.csv")):
        if r["적용종료일"] < MADE:
            continue
        rid = r["노선아이디"].lstrip("'").lstrip("0")
        names[rid] = r["노선명"]
        st = stops.get(r["정류장아이디"])
        if st:
            route_stops.append({"rid": "Y" + rid, "no": r["노선명"], "id": "Y" + r["정류장아이디"], "name": st["정류장명"],
                                "lat": float(st["위도"]), "lon": float(st["경도"])})
    fmt = lambda v: f"{v // 60 % 24:02d}:{v % 60:02d}"
    routes = []
    for rid, nm in names.items():
        ts = times.get(rid)
        if not ts:
            continue
        routes.append({"rid": "Y" + rid, "no": nm, "type": "양산 시내", "first": fmt(min(ts)), "last": fmt(max(ts)),
                       "src": "yangsan"})
    return routes, route_stops


def merge_near(*parts):
    """역별 결과 여러 개를 합친다. 같은 역에 같은 노선 번호가 이미 있으면 먼저 넣은 쪽(공식 자료)을 남긴다."""
    out = {}
    for part in parts:
        for st in part:
            cur = out.setdefault(st["station"], {"station": st["station"], "routes": []})
            have = {(r["no"], r.get("dir")) for r in cur["routes"]}
            for r in st["routes"]:
                if (r["no"], r.get("dir")) not in have:
                    cur["routes"].append(r)
                    have.add((r["no"], r.get("dir")))
    for v in out.values():
        v["routes"].sort(key=lambda x: (x["walk_m"], x["no"]))
    return list(out.values())


def kakao_part(stations, files, prefix, by_ars):
    panels = []
    for f in files:
        if (RAW / f).exists():
            panels += kakao_panels(f)
    routes, stops = kakao_route_stops(panels, by_ars, prefix)
    near = route_level_near(stations, [r for r in routes if r["last"]], stops, key="rid")
    return routes, near


def busan_kakao_times(route_stops):
    """부산 BIMS 표에 없거나 막차가 빈 노선의 첫차·막차를 카카오맵 노선 화면에서 가져온다.
    부산 마을버스는 카카오 화면에 정류장 번호가 없어서, 정류장은 BIMS '노선별 정류소'를 그대로 쓰고
    카카오에서는 시각만 가져온다. 이름이 같은 노선이 여럿이면 정류장 이름이 가장 많이 겹치는 쪽을 고른다."""
    routes = {}
    for name in ("kakao_busan_routes_20261215.json", "kakao_busan_extra_20261215.json"):
        if (RAW / name).exists():
            routes.update(json.load(open(RAW / name, encoding="utf-8"))["routes"])
    panels = []
    for v in routes.values():
        for pnl in v.get("res", []):
            head = pnl["summary"].split(" / ")[0].strip()  # 예: '2 (심야)', '기장군1 (석산)'
            if re.sub(r"\s*\(.*$", "", head) != (pnl.get("kakao_no") or "").strip() or not pnl.get("last"):
                continue  # 화면이 아직 바뀌기 전 값이거나 막차가 없으면 버린다
            panels.append({**pnl, "kakao_no": head})
    names_by_no = {}
    for st in route_stops:
        names_by_no.setdefault(st["no"], set()).add(_norm(st["name"]))
    key = lambda x: re.sub(r"\s", "", x or "")  # 띄어쓰기만 지운 이름 (괄호는 남김)
    base = lambda x: re.sub(r"\(.*\)$", "", key(x))
    out = {}
    for no, names in names_by_no.items():
        cands = [q for q in panels if key(q["kakao_no"]) == key(no)]
        if not cands and "(" not in no:  # 부산 표 이름에 괄호가 없을 때만 카카오의 변형 이름('38-1 (평일)')과 맞춘다
            cands = [q for q in panels if base(q["kakao_no"]) == base(no)]
        if not cands:
            continue
        best = max(cands, key=lambda q: len(names & {_norm(x["name"]) for x in q["stops"]}))
        if not names & {_norm(x["name"]) for x in best["stops"]}:
            continue
        out[no] = {"no": no, "type": best.get("type") or "", "from": best.get("start"), "to": best.get("end"),
                   "first": best["first"], "last": best["last"], "headway_min": None, "src": "kakao"}
    return out


def gijang_maeul_times(route_stops):
    """기장군 마을버스 운행 현황(data.go.kr 15053836, 2026-09-03)의 노선별 첫차·막차.
    이 파일은 번호(기장2, 기장9 …) 단위라, BIMS 의 변형 이름('기장군9(용소)')은 같은 번호 줄의 시각을 쓴다."""
    path = RAW / "busan_maeul_gijang.csv"
    if not path.exists():
        return {}
    rows = {}
    for r in csv.DictReader(open_text(path)):
        rows.setdefault(r["노선번호"].strip(), r)
    out = {}
    for no in {st["no"] for st in route_stops if st["no"].startswith("기장군")}:
        r = rows.get(re.sub(r"\(.*\)$", "", no).replace("기장군", "기장"))
        if r and hhmm(r["막차"]):
            out[no] = {"no": no, "type": "마을", "from": r["기점"], "to": r["종점"], "first": hhmm(r["첫차"]),
                       "last": hhmm(r["막차"]), "headway_min": r["배차간격"], "src": "gijang"}
    return out


def build_busan(by_ars):
    routes = busan_routes()
    for r in routes:
        r["src"] = "bims"
    stops = busan_route_stops()
    stations = load_stations("busan")
    bims = route_level_near(stations, [r for r in routes if r["last"]], stops)
    for st in bims:
        for r in st["routes"]:
            r["src"] = "bims"
    have = {r["no"] for r in routes if r["last"]}
    kb = {no: r for no, r in busan_kakao_times(stops).items() if no not in have}
    for no, r in gijang_maeul_times(stops).items():
        if no not in have and no not in kb:
            kb[no] = r
    kb_near = route_level_near(stations, list(kb.values()), stops)
    k_routes, k_near = kakao_part(stations, ["kakao_station_scan_20261215.json"], "K", by_ars)
    y_routes, y_stops = yangsan()
    y_near = route_level_near(stations, y_routes, y_stops, key="rid")
    near = merge_near(bims, kb_near, y_near, k_near)
    write("busan", "bus_routes", {
        "made": MADE,
        "source": "bims: 부산 BIMS 노선 운행정보 엑셀(표 기준일 2023-02-01) / yangsan: 양산시 노선별 정차 정류장·기종점 출발시간"
                  "(data.go.kr 15160339·15160355) / kakao: 카카오맵 버스 노선 화면(2026-12-15)",
        "note": "노선 단위 첫차·막차(기점 출발 기준). 정류장별 도착 시각이 아니다. src 로 출처를 구별한다. "
                "kakao 는 부산 표에 없거나 막차가 빈 노선·마을버스(정류장은 BIMS 노선별 정류소), 김해·울산 노선(정류장은 카카오 정류장 번호)을 채운 것이다.",
        "routes": routes + list(kb.values()) + [{k: v for k, v in r.items() if k != "rid"} for r in y_routes + k_routes]})
    write("busan", "bus_near_station", {
        "made": MADE, "radius_m": RADIUS,
        "source": "부산 BIMS 노선별 정류소(2026-12-15) + 노선 운행정보 / 양산시 공개 파일 / 카카오맵 노선 화면 + 국토교통부 정류장 좌표",
        "note": "walk_m 은 직선거리. first/last 는 노선 기점 출발 기준이라 이 정류장 통과 시각은 더 늦을 수 있다. "
                "같은 노선이 여러 출처에 있으면 bims > yangsan > kakao 순으로 하나만 남겼다.",
        "stations": near})
    return routes, near


def build_daejeon(by_ars):
    stations = load_stations("daejeon")
    k_routes, near = kakao_part(stations, ["kakao_daejeon_routes_20261215.json"], "K", by_ars)
    write("daejeon", "bus_routes", {
        "made": MADE, "source": "카카오맵 버스 노선 화면(대전시 제공 표시, 2026-12-15)",
        "note": "노선 단위 첫차·막차(기점 출발 기준). 대전은 공개 파일이 없어 카카오맵 화면에서 읽었다. "
                "역 300m 안을 지나는 노선은 대전시 '노선별 경로 좌표'(data.go.kr 15178240)로 골랐다. "
                "17, 88, 99, 특구1 은 카카오맵에서 찾지 못해 빠졌다.",
        "routes": [{k: v for k, v in r.items() if k != "rid"} for r in k_routes]})
    write("daejeon", "bus_near_station", {
        "made": MADE, "radius_m": RADIUS,
        "source": "카카오맵 버스 노선 화면(정류장 번호) + 국토교통부 전국 버스정류장 위치정보 20261109",
        "note": "walk_m 은 직선거리. first/last 는 노선 기점 출발 기준이라 이 정류장 통과 시각은 더 늦을 수 있다.",
        "stations": near})
    return k_routes, near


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
    by_ars = molit_by_ars()
    dg, unknown = build_daegu(by_ars)
    summary("대구", dg)
    if unknown:
        print("대구 모르는 시간표유형:", unknown)
    br, bn = build_busan(by_ars)
    summary("부산", bn)
    gr, gn = build_gwangju()
    summary("광주", gn)
    jr, jn = build_daejeon(by_ars)
    print("대전 노선", len(jr))
    summary("대전", jn)
