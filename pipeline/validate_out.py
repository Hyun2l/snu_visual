"""data/out (또는 인자로 준 폴더)의 JSON 이 데이터 계약을 지키는지 검사한다.

    python3 pipeline/validate_out.py                  # data/out
    python3 pipeline/validate_out.py data/fixtures

문제가 하나라도 있으면 종료코드 1. PR 올리기 전에 꼭 돌린다.
"""
import json
import sys
from pathlib import Path

from seoul_api import ROOT

d = ROOT / (sys.argv[1] if len(sys.argv) > 1 else "data/out")
problems, notes = [], []


def load(name, required=True):
    p = d / name
    if not p.exists():
        (problems if required else notes).append(f"{name} 없음")
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        problems.append(f"{name} JSON 깨짐: {e}")
        return None


def need(name, rows, fields):
    for i, r in enumerate(rows):
        miss = [f for f in fields if f not in r]
        if miss:
            problems.append(f"{name}[{i}] 필드 없음: {miss}")
            return


st = load("stations.json")
names = set()
if st is not None:
    need("stations.json", st, ["id", "name", "lat", "lon", "lines"])
    names = {s["id"] for s in st}
    for s in st:
        if not (37.3 < s["lat"] < 37.8 and 126.6 < s["lon"] < 127.3):
            problems.append(f"stations.json {s['id']}: 좌표가 서울 밖 ({s['lat']}, {s['lon']})")
    notes.append(f"역 {len(st)}개")

ln = load("lines.json")
if ln is not None:
    need("lines.json", ln, ["id", "color", "loop", "excluded", "stops"])
    for L in ln:
        bad = [n for n in L["stops"] if n not in names]
        if bad and not L.get("excluded"):
            problems.append(f"lines.json {L['id']}: stations.json 에 없는 역 {bad[:5]}")
        if len(L["stops"]) < 2:
            problems.append(f"lines.json {L['id']}: 역이 2개 미만")
    notes.append(f"노선 {len(ln)}줄")

for filename, expected_week, required in (
    ("last_trains.json", "1", True),
    ("last_trains_saturday.json", "2", False),
    ("last_trains_holiday.json", "3", False),
):
    lt = load(filename, required=required)
    if lt is None:
        continue
    need(filename, lt, ["station", "line", "code", "week", "dir", "dest", "t"])
    bad = sorted({r["station"] for r in lt if r["station"] not in names})
    if bad:
        problems.append(f"{filename}: stations.json 에 없는 역 {len(bad)}개 {bad[:5]}")
    odd = [r for r in lt if not 1300 <= r["t"] <= 1600]
    if odd:
        problems.append(f"{filename}: t 가 1300~1600 밖인 줄 {len(odd)}개 (예: {odd[0]['station']} {odd[0]['t']})")
    wrong_week = [r for r in lt if r["week"] != expected_week]
    if wrong_week:
        problems.append(f"{filename}: week 값이 {expected_week}가 아닌 줄 {len(wrong_week)}개")
    no_last = sorted(names - {r["station"] for r in lt})
    if no_last:
        notes.append(f"{filename}: 막차 정보 없는 역 {len(no_last)}개: {no_last[:8]}")
    notes.append(f"{filename}: 막차 {len(lt)}줄")

rd = load("ridership.json")
if rd is not None:
    need("ridership.json", rd.get("rows", []), ["station", "line", "on_23", "on_0", "on_1"])
    bad = sorted({r["station"] for r in rd.get("rows", []) if r["station"] not in names})
    if bad:
        problems.append(f"ridership.json: stations.json 에 없는 역 {bad[:5]}")
    if not rd.get("days"):
        problems.append("ridership.json: days 없음")

nb = load("nbus.json", required=False)
if nb is not None:
    need("nbus.json", nb, ["station", "routes"])
    bad = sorted({r["station"] for r in nb if r["station"] not in names})
    if bad:
        problems.append(f"nbus.json: stations.json 에 없는 역 {bad[:5]}")

print(f"검사: {d.relative_to(ROOT)}")
for n in notes:
    print("  ·", n)
for p in problems:
    print("  ✗", p)
print("통과" if not problems else f"문제 {len(problems)}건")
sys.exit(1 if problems else 0)
