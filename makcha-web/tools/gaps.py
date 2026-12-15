"""'막차도 N버스도 없는 역' 목록을 화면용 js/gaps.js 로 만든다.

원본: 팀 저장소 docs/analysis-gaps.md (PR #15)
  - 500m 기준 사각지대 62역 + 300m 에선 사각지대지만 500m 면 N버스가 있는 13역 = 300m 기준 75역
모양: GAPS = [[역, 호선, 가장 가까운 N버스, 500m 안에도 없음(1/0)], ...]
실행: makcha-web 폴더에서 python3 tools/gaps.py
"""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
DOC = HERE.parent / "docs" / "analysis-gaps.md"

rows, section = [], None
for line in DOC.read_text(encoding="utf-8").splitlines():
    if line.startswith("## "):
        section = "500" if line.startswith("## 500m") else "300" if line.startswith("## 300m") else None
        continue
    m = re.match(r"\|\s*\d+\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*[^|]+\|\s*[^|]+\|\s*([^|]+?)\s*\|", line)
    if section and m:
        rows.append([m.group(1), m.group(2), m.group(3), 1 if section == "500" else 0])

# web/ 지도의 빨간 ✕ 는 data/out/nbus.json 으로 바로 계산한다. 두 화면의 역 목록이 어긋나면 여기서 멈춘다
OUT = HERE.parent / "data" / "out"
has = {b["station"] for b in json.loads((OUT / "nbus.json").read_text(encoding="utf-8")) if b["routes"]}
want = {s["id"] for s in json.loads((OUT / "stations.json").read_text(encoding="utf-8"))} - has
assert {r[0] for r in rows} == want, "docs/analysis-gaps.md 와 nbus.json 의 역 목록이 달라요. pipeline/analyze_gaps.py 를 먼저 다시 돌리세요"

js = ("// 막차가 끊긴 뒤 걸어서 300m 안에 N버스 정류장도 없는 역 (평일 막차, 직선거리)\n"
      "// 원본: 팀 저장소 docs/analysis-gaps.md (PR #15). [역, 호선, 가장 가까운 N버스, 500m 안에도 없음]. 만들기: python3 tools/gaps.py\n"
      "window.GAPS = " + json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + ";\n")
(HERE / "js" / "gaps.js").write_text(js, encoding="utf-8")
print(len(rows), "역 ·", sum(r[3] for r in rows), "곳은 500m 안에도 없음")
