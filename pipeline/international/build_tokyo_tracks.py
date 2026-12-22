"""도쿄 노선 그림을 실제 선로 모양으로 바꾼다 (data/international/metro.json 의 도쿄 paths 만. 막차 시각과 역은 그대로).

ODPT 자료에는 선로 모양이 없어서 역과 역을 곧은 선으로 이었다. 여기서는 OpenStreetMap 노선 관계에서
이웃한 두 역 사이의 선로를 찾아 그 모양을 넣는다. 방향은 하나만 써서 선이 두 줄로 겹치지 않는다.
build_world_metro.py 로 도쿄를 다시 만들었으면 이 파일도 다시 돌린다.

원본 받기 (© OpenStreetMap contributors, ODbL):
  python3 pipeline/international/build_tokyo_tracks.py --query   # 나온 글을 https://overpass-api.de 에 넣어
  받은 JSON -> data/raw/international/osm_tokyo_tracks.json      # (저장소에는 올리지 않는다)
실행: python3 pipeline/international/build_tokyo_tracks.py
"""
import heapq
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data/raw/international/osm_tokyo_tracks.json"
OUT = ROOT / "data/international/metro.json"
# 노선 이름 -> OSM 노선 관계 번호 (한 방향)
RELATIONS = {
    "千代田線": 21780070, "副都心線": 5375678, "銀座線": 443281, "半蔵門線": 443279, "日比谷線": 443272, "丸ノ内線": 443282,
    "丸ノ内線支線": 8015930, "南北線": 8026070, "東西線": 5371620, "有楽町線": 443269, "浅草線": 3302734, "三田線": 443286,
    "日暮里・舎人ライナー": 3423146, "大江戸線": 3355612, "新宿線": 443259, "りんかい線": 7963668, "ゆりかもめ": 3300716, "つくばエクスプレス": 2549404,
}
STEP = 40  # 선로 점 사이를 이 거리(m) 아래로 쪼개 역에서 가장 가까운 자리를 찾는다


def far(a, b):
    return math.hypot((a[0] - b[0]) * 0.8123, a[1] - b[1]) * 111200  # 0.8123 = cos(북위 35.68도)


def graph(relation):
    links = {}
    for way in relation["members"]:
        if way["type"] != "way" or way["role"].startswith("platform"):
            continue
        points = [(p["lon"], p["lat"]) for p in way["geometry"] if p]
        for a, b in zip(points, points[1:]):
            n = max(1, math.ceil(far(a, b) / STEP))
            steps = [a] + [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(1, n)] + [b]
            for p, q in zip(steps, steps[1:]):
                links.setdefault(p, set()).add(q)
                links.setdefault(q, set()).add(p)
    return links


def track(links, a, b, around=0):
    """두 역 사이 선로에서 가장 짧은 길. 선로가 역에서 300m 넘게 떨어졌거나 너무 돌아가면 None.
    around: 역에서 가장 가까운 점보다 이만큼(m) 더 먼 점까지 출발·도착으로 본다 (승강장 선로가 둘인 도초마에)."""
    dist_a, dist_b = ({p: far(p, s) for p in links} for s in (a, b))
    if min(dist_a.values()) > 300 or min(dist_b.values()) > 300:
        return None
    near_a, near_b = min(dist_a.values()) + around, min(dist_b.values()) + around
    starts = [p for p in links if dist_a[p] <= near_a]
    goals = {p for p in links if dist_b[p] <= near_b}
    best, came, queue = {p: 0 for p in starts}, {}, [(0, p) for p in starts]
    while queue:
        d, p = heapq.heappop(queue)
        if p in goals:
            path = [p]
            while p in came:
                p = came[p]
                path.append(p)
            return path[::-1] if d <= 1.8 * far(a, b) + 300 else None
        if d > best[p]:
            continue
        for q in links[p]:
            if d + far(p, q) < best.get(q, math.inf):
                best[q] = d + far(p, q)
                came[q] = p
                heapq.heappush(queue, (best[q], q))
    return None


def main():
    relations = {r["id"]: r for r in json.loads(RAW.read_text(encoding="utf-8"))["elements"]}
    data = json.loads(OUT.read_text(encoding="utf-8"))
    tokyo = next(c for c in data["cities"] if c["id"] == "tokyo")
    # 역 자리는 stations 에서 읽는다 (이미 바꾼 파일에 다시 돌리면 paths 의 점은 역이 아니므로 멈춘다)
    spots = {(round(s["lon"], 5), round(s["lat"], 5)) for s in tokyo["stations"]}
    straight = 0
    for line in tokyo["lines"]:
        if not all(tuple(p) in spots for path in line["paths"] for p in path):
            raise SystemExit(line["name"] + ": 이미 선로 모양입니다. build_world_metro.py 로 도쿄를 만든 뒤 돌리세요.")
        links, paths = graph(relations[RELATIONS[line["name"]]]), []
        for path in line["paths"]:
            out = []
            for a, b in zip(path, path[1:]):
                part = track(links, a, b) or track(links, a, b, 60)
                if not part:
                    straight += 1
                    print("선로를 못 찾아 곧은 선으로 둠:", line["name"], a, b)
                    part = [a, b]
                out += [[round(x, 5), round(y, 5)] for x, y in part]
            paths.append([p for i, p in enumerate(out) if i == 0 or p != out[i - 1]])
        line["paths"] = paths
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("노선", len(tokyo["lines"]), "· 곧은 선으로 남은 구간", straight)


if __name__ == "__main__":
    if "--query" in sys.argv:
        print("[out:json][timeout:120];relation(id:" + ",".join(map(str, RELATIONS.values())) + ");out geom;")
    else:
        main()
