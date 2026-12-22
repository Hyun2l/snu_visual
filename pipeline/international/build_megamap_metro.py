"""해외 메가맵에 겹쳐 그릴 '역별 지하철 막차' 파일을 만든다 (평일 밤).

data/international/metro.json 의 공식 역 좌표와 막차를 메가맵 그림 픽셀로 옮기기만 한다. 새로 추정하는 값은 없다.
  막차       = 그 역에 서는 모든 노선·방향의 평일 마지막 출발 중 가장 늦은 시각
  밤새 다님  = 평일 밤새 다니는 노선이 하나라도 서는 역 (-1)
  뺀 것      = 메가맵 그림 밖의 역, 평일 막차가 없는 역

실행 (저장소 루트): python3 pipeline/international/build_megamap_metro.py
결과: makcha-web/megamap-world/metro/<도시>.json (버스 파일 bus/<도시>.json 과 같은 모양)
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAP = ROOT / "makcha-web" / "megamap-world"
CITIES = {"tokyo": "tokyo", "nyc": "newyork", "london": "london", "paris": "paris"}  # metro.json id -> 메가맵 id
# 화면에 그대로 나온다: 어떤 노선이 들어 있고 무엇이 빠졌는지
ABOUT = {
    "tokyo": "도에이 지하철 4개 노선, 닛포리·도네리 라이너, 린카이선, 유리카모메, 쓰쿠바 익스프레스가 있어요. 도쿄메트로와 그 밖의 JR·사철은 역별 막차 자료가 없어 뺐어요.",
    "tokyo+metro": "도에이·도쿄메트로 지하철, 닛포리·도네리 라이너, 린카이선, 유리카모메, 쓰쿠바 익스프레스가 있어요. 그 밖의 JR·사철은 역별 막차 자료가 없어 뺐어요.",
    "newyork": "뉴욕 지하철 전체예요. 모든 역에 밤새 다니는 노선이 있어 100%로 남아요.",
    "london": "런던 지하철 11개 노선과 DLR이에요. 오버그라운드·엘리자베스선은 없어요.",
    "paris": "파리 메트로 16개 노선이에요. RER·트램은 없어요.",
}


def main():
    doc = json.loads((ROOT / "data/international/metro.json").read_text(encoding="utf-8"))
    (MAP / "metro").mkdir(exist_ok=True)
    for city in doc["cities"]:
        key = CITIES[city["id"]]
        tiles = json.loads((MAP / "tiles" / key / "v1" / "tiles.json").read_text(encoding="utf-8"))
        geo, night = tiles["geo"], {}
        for line in city["lines"]:
            night[line["id"]] = night[line["name"]] = line["night"][0]
        rows = []
        for station in city["stations"]:
            last = [(item["line"], item["t"][0]) for item in station["last"] if item["t"][0] is not None]
            x = round((station["lon"] - geo["lon0"]) / geo["lon_span"] * tiles["width"])
            y = round((geo["lat0"] - station["lat"]) / geo["lat_span"] * tiles["height"])
            if last and 0 <= x < tiles["width"] and 0 <= y < tiles["height"]:
                rows.append((x, y, -1 if any(night[line] for line, _ in last) else max(t for _, t in last)))
        rows.sort(key=lambda row: (row[1], row[0]))
        out = {
            "city": key,
            "unit": "x, y 는 메가맵 그림 픽셀. t 는 평일 막차를 0시부터 센 분 (1440 이상은 자정 넘김), -1 은 밤새 다님",
            "about": ABOUT["tokyo+metro" if any("TokyoMetro" in str(line["id"]) for line in city["lines"]) else key],
            "credit": city["credit"],
            "x": [row[0] for row in rows], "y": [row[1] for row in rows], "t": [row[2] for row in rows],
        }
        (MAP / "metro" / f"{key}.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        print(key, len(rows), "역 / 밤새", sum(row[2] < 0 for row in rows))


if __name__ == "__main__":
    main()
