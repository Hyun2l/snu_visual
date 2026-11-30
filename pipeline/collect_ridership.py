"""역별 밤 시간대 승차 인원 → data/out/ridership.json

    python3 pipeline/collect_ridership.py            # 가장 최근 달 자동
    python3 pipeline/collect_ridership.py 202610     # 달 지정

- 출처: CardSubwayTime/{YYYYMM} (서울 열린데이터광장 OA-12252)
- 값은 한 달 합계다. 하루 평균은 화면에서 days 로 나눈다.
- 이 데이터는 코드 없이 이름만 있다 → stations.json 이름과 맞춘다.
  못 맞춘 이름은 pipeline/name_fix.json 에 {"데이터 이름": "stations.json 이름"} 으로 적고 다시 돌린다.
- 환승역은 개찰구 기준이라 한 노선에 몰려 잡힐 수 있어서, 역 단위로 합친다.
"""
import calendar
import datetime as dt
import json
import sys
from collections import defaultdict

from seoul_api import ROOT, ApiError, call, fetch_all, line_id, norm_name, out_dir, save_json


def latest_month():
    d = dt.date.today().replace(day=1)
    for _ in range(6):
        d = (d - dt.timedelta(days=1)).replace(day=1)
        ym = d.strftime("%Y%m")
        try:
            if call("CardSubwayTime", 1, 1, ym).get("row"):
                return ym
        except ApiError:
            pass
    raise SystemExit("최근 6개월 데이터를 못 찾음")


month = sys.argv[1] if len(sys.argv) > 1 else latest_month()
rows, total = fetch_all("CardSubwayTime", month)
print(f"{month}: {len(rows)}/{total}행")

# 기준 역 이름: 실데이터가 있으면 out, 없으면 fixtures
def _has_rows(p):
    return p.exists() and len(json.loads(p.read_text(encoding="utf-8"))) > 0


st_path = next(p for p in (out_dir() / "stations.json", ROOT / "data/out/stations.json", ROOT / "data/fixtures/stations.json") if _has_rows(p))
known = {s["name"] for s in json.loads(st_path.read_text(encoding="utf-8"))}
fix_path = ROOT / "pipeline/name_fix.json"
fix = json.loads(fix_path.read_text(encoding="utf-8")) if fix_path.exists() else {}
print("역 이름 기준:", st_path.relative_to(ROOT), f"({len(known)}개)")

agg = defaultdict(lambda: {"on_23": 0, "on_0": 0, "on_1": 0, "lines": set()})
unmatched = set()
for r in rows:
    line = line_id(r["SBWY_ROUT_LN_NM"])
    if line is None or line == "9":
        continue
    name = norm_name(r["STTN"])
    name = fix.get(name, name)
    if name not in known:
        unmatched.add(f"{name} ({r['SBWY_ROUT_LN_NM']})")
        continue
    a = agg[name]
    a["on_23"] += r["HR_23_GET_ON_NOPE"] or 0
    a["on_0"] += r["HR_0_GET_ON_NOPE"] or 0
    a["on_1"] += r["HR_1_GET_ON_NOPE"] or 0
    a["lines"].add(line)

y, m = int(month[:4]), int(month[4:])
out = {"month": month, "days": calendar.monthrange(y, m)[1], "rows": [
    {"station": n, "line": sorted(a["lines"])[0], "on_23": round(a["on_23"]), "on_0": round(a["on_0"]), "on_1": round(a["on_1"])}
    for n, a in sorted(agg.items())]}
save_json(out_dir() / "ridership.json", out)
print(f"역 {len(out['rows'])}개 맞춤, 못 맞춘 이름 {len(unmatched)}개")
for u in sorted(unmatched):
    print("못 맞춤:", u)
