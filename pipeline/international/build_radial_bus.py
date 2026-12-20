"""버스 막차 원형 지도(makcha-web/radial/?mode=bus)용 자료를 만든다 (평일 밤, 서울·도쿄·뉴욕·런던·파리).

지하철 원형 지도와 같은 생각이다: 선 하나 = 도심에서 바깥으로 나가는 막차 한 편. 버스는 노선마다 하나씩 그린다.
  도심      = 기준점(서울시청, 도쿄역, 타임스스퀘어, 채링크로스, 노트르담)에서 2km 안
  막차      = 도심 정류장에서 탈 수 있고, 그 뒤 1.5km 넘게 바깥으로 나가는 편 가운데 03:00 전에 떠나는 마지막 편
  밤새 다님 = 그런 편이 새벽 2시대에도, 3:00~4:30 에도 있는 노선
  방향      = 그 막차가 가장 멀리 가는 정류장 쪽
시간표를 읽는 규칙(대표 날짜, 하룻밤, 뺀 것)은 build_megamap_bus.py 를 그대로 쓴다.

함께 넣는 '지도 전체 정류장' 곡선 = 메가맵 범위 안 모든 정류장 가운데 버스가 남은 비율 (메가맵 화면의 % 와 같은 값).

실행 (저장소 루트): python3 pipeline/international/build_radial_bus.py
원본: data/raw/international/ (커밋 안 함). 서울은 ktdb_gtfs/ = 국가교통DB 대중교통 GTFS (2025년 3월 평일 하루).
결과: data/international/radial_bus.json  (노선별 막차와 비율만. 원본 시간표는 들어 있지 않다)
"""

import json
import math
import unicodedata
from collections import defaultdict

from build_megamap_bus import COVER, DAY_START, MAP, NAME, NIGHT_END, RAW, ROOT, SOURCES, THREE, TRIPS, TWO, WED, summarize
from build_radial_rays import CENTERS

OUT = ROOT / "data" / "international" / "radial_bus.json"
CITIES = {"seoul": "seoul", "tokyo": "tokyo", "nyc": "newyork", "london": "london", "paris": "paris"}  # 원형 지도 id -> 메가맵 id
SEOUL = [("서울·경기 시내·마을·공항버스", "ktdb", "ktdb_gtfs", WED)]  # 요일·날짜 칸이 모두 '매일'이라 날짜는 아무 평일이나 된다
SEOUL_GEO = {"width": 15530, "height": 12875, "geo": {"lon0": 126.755, "lon_span": 0.44, "lat0": 37.71, "lat_span": 0.29}}  # ../megamap 타일과 같은 범위
CORE, OUTWARD, START, STEP = 2.0, 1.5, 22 * 60, 5  # km, km, 분, 분


def build(city):
    lat0, lon0 = CENTERS[city][:2]
    kx = 111.32 * math.cos(math.radians(lat0))

    def km(lon, lat):
        return (lon - lon0) * kx, (lat - lat0) * 110.57

    routes = defaultdict(lambda: {"two": False, "three": False, "best": None})
    stops = []
    if city == "seoul":
        info, old = SEOUL_GEO, None
    else:
        info, old = None, json.loads((MAP / "bus" / f"{CITIES[city]}.json").read_text())

    for _, kind, where, day in SEOUL if city == "seoul" else SOURCES[CITIES[city]]:
        for line, calls in TRIPS[kind](RAW / where, day):
            if old is None:
                stops.extend((s, lon, lat, leave) for s, lon, lat, leave, can_board in calls if can_board)
            if len(calls) < 2 or calls[-1][3] < 21 * 60:
                continue
            spots = [km(lon, lat) for _, lon, lat, _, _ in calls]
            far = [math.hypot(*p) for p in spots]
            if min(far) > CORE:
                continue
            reach = len(calls) - 1  # i 뒤로 가장 멀리 가는 정류장
            for i in range(len(calls) - 2, -1, -1):
                if far[i + 1] > far[reach]:
                    reach = i + 1
                leave = calls[i][3]
                if not calls[i][4] or far[i] > CORE or far[reach] - far[i] < OUTWARD:
                    continue
                if not DAY_START <= leave < NIGHT_END:
                    continue
                route = routes[line]  # 같은 번호가 두 회사 자료에 겹쳐 있으면(런던 N279) 하나로
                if leave >= THREE:
                    route["three"] = True
                    continue  # 같은 편에서 더 이른 도심 정류장이 3시 전일 수 있다
                route["two"] = route["two"] or leave >= TWO
                if route["best"] is None or leave > route["best"][0]:
                    route["best"] = (leave, calls[reach][3], spots[reach], calls[i][0], calls[reach][0])
                break  # 도심에서 마지막으로 탈 수 있는 정류장 하나면 된다

    rays, night, early = [], [], 0
    for line, route in routes.items():
        if route["best"] is None:
            continue  # 3시 이후에만 다니면 첫차뿐
        leave, arrive, (x, y), board, end = route["best"]
        angle = round(math.atan2(x, y) % (2 * math.pi), 3)  # 북쪽 0, 시계 방향
        ray = {"line": unicodedata.normalize("NFKC", line), "dest": NAME.get(end, ""), "from": NAME.get(board, ""), "to": NAME.get(end, ""), "a": angle}
        if route["two"] and route["three"]:
            night.append(ray)
        elif leave < START:
            early += 1
        else:
            rays.append({**ray, "tin": leave, "tout": arrive})
    rays.sort(key=lambda r: (r["tin"], r["line"]))
    night.sort(key=lambda r: (r["a"], r["line"]))

    if old is None:
        geo = info["geo"]

        def project(lon, lat):
            x = round((lon - geo["lon0"]) / geo["lon_span"] * info["width"])
            y = round((geo["lat0"] - lat) / geo["lat_span"] * info["height"])
            return (x, y) if 0 <= x < info["width"] and 0 <= y < info["height"] else None

        times = [t for *_, t in summarize(stops, project)]
    else:
        times = old["t"]
    share = [round(sum(t < 0 or t > now for t in times) / len(times), 4) for now in range(START, 28 * 60 + 1, STEP)]
    left = [(sum(r["tin"] > h * 60 for r in rays) + len(night)) / (len(rays) + len(night)) for h in range(22, 29)]
    print(f"{city}: 노선 {len(rays) + len(night)} (밤새 {len(night)}) · 22시 전에 끊김 {early} · 유지율 {' '.join(f'{v:.0%}' for v in left)} | 정류장 {len(times):,} {' '.join(f'{v:.0%}' for v in share[::12])}")
    return {"days": [rays], "h24": [night], "early": early, "stops": {"n": len(times), "from": START, "step": STEP, "share": share}}


if __name__ == "__main__":
    result = {"note": "평일 예정 시간표로 계산한 도심 버스 막차. 규칙은 pipeline/international/build_radial_bus.py", "cover": {city: COVER[CITIES[city]] for city in CITIES}, "cities": {city: build(city) for city in CITIES}}
    OUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)} {OUT.stat().st_size / 1000:.0f}KB")
