"""요일별 막차(평일·토요일·휴일)를 화면용 js/weekday.js 로 만든다.

원본: 팀 저장소 data/out/last_trains.json(평일), last_trains_saturday.json, last_trains_holiday.json
      (1~8호선 역·노선·행선지별 막차, 서울 열린데이터광장)
모양: WEEKDAY.t[역][노선][방향][행선지] = [평일, 토요일, 휴일]  (값은 21:00 기준 분, 없으면 null)
      WEEKDAY.stops[노선] = 역 순서, WEEKDAY.loop[노선] = 순환선인지, WEEKDAY.sign[노선][방향] = 역 순서에서 +1/-1 쪽
      방향(dir 1·2)이 역 순서에서 어느 쪽인지는 노선마다 달라서(2호선은 반대), 행선지 위치로 정한다
실행: makcha-web 폴더에서 python3 tools/weekday.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent          # makcha-web
OUT = HERE.parent / "data" / "out"                     # 팀 저장소 data/out
FILES = ["last_trains.json", "last_trains_saturday.json", "last_trains_holiday.json"]

lines = {l["id"]: l for l in json.load(open(OUT / "lines.json", encoding="utf-8"))}


def step(line, a, b):
    """a 역에서 b 역으로 갈 때 역 순서에서 +1 쪽인지 -1 쪽인지 (순환선은 가까운 쪽)."""
    st = lines[line]["stops"]
    if a not in st or b not in st or a == b:
        return 0
    i, j, n = st.index(a), st.index(b), len(st)
    if lines[line].get("loop"):
        return 1 if (j - i) % n <= n / 2 else -1
    return 1 if j > i else -1


table, votes = {}, {}
for i, name in enumerate(FILES):
    for r in json.load(open(OUT / name, encoding="utf-8")):
        m = int(round(r["t"])) - 1260                   # 자정 기준 분 → 21:00 기준 분
        row = (table.setdefault(r["station"], {}).setdefault(r["line"], {})
               .setdefault(r["dir"], {}).setdefault(r["dest"], [None, None, None]))
        row[i] = m if row[i] is None else max(row[i], m)
        if r["line"] in lines:
            v = votes.setdefault(r["line"], {}).setdefault(r["dir"], 0)
            votes[r["line"]][r["dir"]] = v + step(r["line"], r["station"], r["dest"])

sign = {ln: {d: (1 if v > 0 else -1) for d, v in dv.items()} for ln, dv in votes.items()}
data = {"t": table, "stops": {k: l["stops"] for k, l in lines.items()},
        "loop": {k: bool(l.get("loop")) for k, l in lines.items()}, "sign": sign}
js = ("// 요일별 막차 (평일·토요일·휴일). 원본: 팀 저장소 data/out/last_trains*.json, lines.json (1~8호선, 서울 열린데이터광장)\n"
      "// t[역][노선][방향][행선지] = [평일, 토요일, 휴일], 21:00 기준 분. 만들기: python3 tools/weekday.py\n"
      "window.WEEKDAY = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
(HERE / "js" / "weekday.js").write_text(js, encoding="utf-8")
print("역", len(table), "· 크기", len(js.encode()), "바이트 · 방향", sign)
