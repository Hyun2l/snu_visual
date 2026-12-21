"""발표 화면(makcha-web/story.html?talk)의 그래프 자료를 만든다.

data/out/compare/city_metrics.json 의 평일·토요일 운행 유지율(5분 간격)과 지표를 그대로 옮긴다. 값은 새로 계산하지 않는다.
다시 만들기: python3 pipeline/compare_cities.py && python3 pipeline/build_talk_data.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAMES = {"seoul": "서울", "tokyo": "도쿄", "singapore": "싱가포르", "london": "런던", "paris": "파리", "nyc": "뉴욕"}

src = json.loads((ROOT / "data/out/compare/city_metrics.json").read_text())
out = []
for city, name in NAMES.items():
    row = {"id": city, "name": name}
    for key, day in (("wd", "weekday"), ("sat", "saturday")):
        d = src["cities"][city]["days"][day]
        row[key] = {
            "half": d["half_time"],
            "night": round(d["all_night_share"] * 100),
            "peak": round(d["peak_slot_share"] * 100),
            "curve": [round(v * 100, 1) for _, v in d["curve"]],  # 21:00 부터 5분 간격
        }
    out.append(row)
(ROOT / "makcha-web/js/talk-data.js").write_text(
    "// 자동 생성: pipeline/build_talk_data.py (자료: data/out/compare/city_metrics.json). 손으로 고치지 않는다\n"
    "window.TALK_CITIES = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"
)
