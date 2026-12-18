"""역마다 '밤에 얼마나 한산한지'를 화면용 js/nightside.js 로 만든다 (밤 이동 안내에 씀).

NIGHTSIDE[역 이름] = [자정~1시 하루 평균 승차 인원, 걸어서 500m 안 밤새 여는 곳(찜질방·사우나·PC방) 수, 500m 안 방범 CCTV 위치 수(자료 없으면 null)]
원본
- 승차: 팀 저장소 data/out/ridership.json (서울 열린데이터광장 2026년 11월, on_0 = 0시대 승차 월 합계 → 일수로 나눔. 호선별 합)
- 밤새 여는 곳: 팀 저장소 data/extra/wait_places.json (서울시 목욕장업·PC방 인허가, 영업 중, 역 500m 안)
- 방범 CCTV: 팀 저장소 data/extra/cctv_near_station.json (행정안전부 CCTV정보 서울특별시 파일에서 역 500m 안 생활방범·다목적·차량방범 위치 수. 서울 밖 역은 자료 없음)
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

cctv = json.loads((ROOT / "data" / "extra" / "cctv_near_station.json").read_text(encoding="utf-8"))["stations"]
cam = lambda s: (cctv[s][1] or None) if s in cctv else None   # 0 은 서울 밖(자료 없음)이라 null

out = {s: [round(v), places.get(s, 0), cam(s)] for s, v in sorted(ride.items())}
js = ("// 역마다 밤에 얼마나 한산한지: [자정~1시 하루 평균 승차, 500m 안 밤새 여는 곳(찜질방·사우나·PC방) 수, 500m 안 방범 CCTV 위치 수 또는 null]\n"
      "// 원본: data/out/ridership.json (서울 열린데이터광장 " + str(rid["month"]) + "), data/extra/wait_places.json (서울시 인허가), data/extra/cctv_near_station.json (행정안전부 CCTV정보). 만들기: python3 tools/nightside.py\n"
      "window.NIGHTSIDE = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
(HERE / "js" / "nightside.js").write_text(js, encoding="utf-8")
print(len(out), "개 역")
