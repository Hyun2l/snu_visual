"""GTX-A·용인에버라인·인천2호선의 실제 평일 막차를 화면용 js/raillast.js 로 만든다.

이 세 노선은 KRIC 시간표 파일에 시각이 없어 지도에서 막차를 00:00으로 추정해 왔다(tools/geo/build.py).
원본: 팀 저장소 data/extra/light_rail_last_weekday.csv (PR #20, 각 운영사 시간표·카카오맵 역별 시간표)
모양: RAILLAST[노선 id][역 이름] = 그 역에서 마지막 열차가 떠나는 시각(21:00 기준 분, 방향 중 늦은 것)
실행: makcha-web 폴더에서 python3 tools/raillast.py
"""
import csv
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
SRC = HERE.parent / "data" / "extra" / "light_rail_last_weekday.csv"
LINE = {"GTX-A": "GA", "용인에버라인": "EV", "인천2호선": "I2"}
# 원본 역 이름 → 지도(js/geo.js) 역 이름. 바뀐 역 이름·가운데 점 차이만
ALIAS = {"시청·용인대": "시청.용인대", "전대·에버랜드": "전대.에버랜드", "인천가좌": "가좌", "서해구청": "서구청"}

out = {}
with open(SRC, encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        lid = LINE.get(r["line"])
        if not lid or not r["last_min"]:
            continue
        if r["direction"].replace(" 방면", "") == r["station"]:
            continue                                     # 종점에 '도착'하는 시각(운연·검단오류 25:06)은 떠나는 막차가 아님
        name = ALIAS.get(r["station"], r["station"])
        m = int(r["last_min"]) - 1260                    # 자정 기준 분 → 21:00 기준 분
        d = out.setdefault(lid, {})
        d[name] = max(d.get(name, m), m)

js = ("// GTX-A·용인에버라인·인천2호선 실제 평일 막차 (역에서 마지막 열차가 떠나는 시각, 21:00 기준 분). 원본: data/extra/light_rail_last_weekday.csv (PR #20)\n"
      "// 만들기: python3 tools/raillast.py\n"
      "window.RAILLAST = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
(HERE / "js" / "raillast.js").write_text(js, encoding="utf-8")
print({k: len(v) for k, v in out.items()})
