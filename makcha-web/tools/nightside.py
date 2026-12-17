"""역마다 '밤에 얼마나 한산한지'를 화면용 js/nightside.js 로 만든다 (밤 이동 안내에 씀).

NIGHTSIDE[역 이름] = [자정~1시 하루 평균 승차 인원, 걸어서 500m 안 밤새 여는 곳(찜질방·사우나·PC방) 수]
원본
- 승차: 팀 저장소 data/out/ridership.json (서울 열린데이터광장 2026년 11월, on_0 = 0시대 승차 월 합계 → 일수로 나눔. 호선별 합)
- 밤새 여는 곳: 팀 저장소 data/extra/wait_places.json (서울시 목욕장업·PC방 인허가, 영업 중, 역 500m 안)
실행: makcha-web 폴더에서 python3 tools/nightside.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
ROOT = HERE.parent

rid = json.loads((ROOT / "data" / "out" / "ridership.json").read_text(encoding="utf-8"))
days = rid["days"]
ride = {}
for r in rid["rows"]:
    ride[r["station"]] = ride.get(r["station"], 0) + r["on_0"] / days

wait = json.loads((ROOT / "data" / "extra" / "wait_places.json").read_text(encoding="utf-8"))
places = {s["station"]: len(s["places"]) for s in wait["stations"]}

out = {s: [round(v), places.get(s, 0)] for s, v in sorted(ride.items())}
js = ("// 역마다 밤에 얼마나 한산한지: [자정~1시 하루 평균 승차, 500m 안 밤새 여는 곳(찜질방·사우나·PC방) 수]\n"
      "// 원본: data/out/ridership.json (서울 열린데이터광장 " + str(rid["month"]) + "), data/extra/wait_places.json (서울시 인허가). 만들기: python3 tools/nightside.py\n"
      "window.NIGHTSIDE = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
(HERE / "js" / "nightside.js").write_text(js, encoding="utf-8")
print(len(out), "개 역")
