"""낙성대를 지나는 시내버스의 실제 막차(정류소를 마지막으로 지난 시각)를 화면용 js/buslast.js 로 만든다.

원본: 팀 저장소 data/extra/nakseongdae_bus_last.csv (PR #18)
      서울시 버스정보 정류소 화면의 "[전일] 첫차 ~ 막차" = 12/13(일)에 그 정류소를 마지막으로 지난 시각
모양: BUSLAST[버스 번호] = [막차(21:00 기준 분), 정류소 이름, 기준]  (낙성대 근처 정류소·방향 중 가장 늦은 것)
실행: makcha-web 폴더에서 python3 tools/buslast.py
"""
import csv
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
SRC = HERE.parent / "data" / "extra" / "nakseongdae_bus_last.csv"

best = {}
with open(SRC, encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        if not r["last_min"]:
            continue
        m = int(r["last_min"]) - 1260                    # 자정 기준 분 → 21:00 기준 분
        if m < 0:                                        # 새벽에만 다니는 노선(8541): 밤엔 처음부터 안 다님 → 21:00에 꺼진 것으로
            m = 0
        if r["bus_no"] not in best or m > best[r["bus_no"]][0]:
            best[r["bus_no"]] = [m, r["stop_name"], r["basis"]]

js = ("// 낙성대를 지나는 시내버스 실제 막차 (정류소를 마지막으로 지난 시각). 원본: 팀 저장소 data/extra/nakseongdae_bus_last.csv (PR #18)\n"
      "// BUSLAST[번호] = [21:00 기준 분, 정류소, 기준]. 만들기: python3 tools/buslast.py\n"
      "window.BUSLAST = " + json.dumps(best, ensure_ascii=False, separators=(",", ":")) + ";\n")
(HERE / "js" / "buslast.js").write_text(js, encoding="utf-8")
print(len(best), "개 노선")
