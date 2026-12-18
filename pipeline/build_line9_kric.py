"""서울 9호선 역 좌표 + 역별 막차 → data/extra/line9/  (API 키 없이 KRIC 파일로)

원본: KRIC 철도산업정보센터 "서울시메트로9호선 도시철도 운행정보" xlsx (기준일 2026-02-28).
      data/raw/kric/line9_20260228.xlsx 에 두고 커밋하지 않는다.
      한 줄 = 열차 한 편. '운행구간정거장'·'정거장출발시각' 칸에 '4115-00:49+4117-00:52' 식으로 역코드-시각이 이어져 있다.

    python3 pipeline/build_line9_kric.py [xlsx 경로]

결과 (data/out 과 같은 모양, 리드 폴더 data/out 은 건드리지 않음):
  data/extra/line9/stations.json               9호선 38개 역 (이름·좌표·역코드)
  data/extra/line9/last_trains.json            평일 막차
  data/extra/line9/last_trains_saturday.json   토요일 (원본에 토요일 표가 없어 '휴일' 표를 씀)
  data/extra/line9/last_trains_holiday.json    일요일·휴일

규칙 (pipeline/collect_timetable.py 와 같게):
  - 역·방향·행선지마다 가장 늦은 출발 하나. 그 역이 종착인 열차는 뺀다.
  - 04:00 전 시각은 전날 운행일로 보고 24시를 더한다 (00:49 → 24:49 → 1489분).
  - 22시 전에 끝나는 행선지는 뺀다.
  - 방향: 역코드가 커지는 쪽(개화→중앙보훈병원) = '1', 작아지는 쪽 = '2' (서울 API 와 같음).
좌표: 앱 지도(makcha-web/js/data.js·geo.js)의 역 위치(x, y)를 위도·경도로 되돌린다.
      1~8호선 249개 역으로 변환식을 맞춰 보면 오차 0 m 이다 (같은 직선 투영).
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from xlsx_lite import read_rows  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data/raw/kric/line9_20260228.xlsx"
OUT = ROOT / "data/extra/line9"


def norm(name):
    """'마곡나루(서울식물원)' → '마곡나루' (기존 자료와 같은 규칙)."""
    return re.sub(r"\(.*?\)", "", name).strip()


def to_min(hhmm):
    h, m = (int(x) for x in hhmm.split(":")[:2])
    return (h + 24 if h < 4 else h) * 60 + m


def pairs(cell):
    """'4138-05:52+4136-05:56' → [('4138', '05:52'), ...] / 역 칸이면 ('4138', '중앙보훈병원')"""
    return [tuple(p.split("-", 1)) for p in str(cell).split("+") if "-" in p]


# 1) 원본 읽기: 머리줄('열차번호')을 찾아 그 아래만
rows = list(read_rows(SRC))
head = next(i for i, r in enumerate(rows) if r and r[0] == "열차번호")
H = rows[head]
col = {k: H.index(k) for k in ("열차번호", "운행구간종점", "운행유형", "요일구분", "운행구간정거장", "정거장출발시각")}
trips = [r for r in rows[head + 1:] if len(r) > col["정거장출발시각"] and r[col["열차번호"]]]
print(f"열차 {len(trips)}편, 요일 {sorted({r[col['요일구분']] for r in trips})}")

# 2) 역 이름 (역코드 → 이름)
names = {}
for r in trips:
    for code, nm in pairs(r[col["운행구간정거장"]]):
        names[code] = norm(nm)

# 3) 좌표: 앱 지도 x, y → 위도·경도 (1~8호선 역으로 변환식 맞추기)
d = (ROOT / "makcha-web/js/data.js").read_text(encoding="utf-8")
g = (ROOT / "makcha-web/js/geo.js").read_text(encoding="utf-8")
XY = {}
for n, x, y in re.findall(r'\["([^"\]]+)",(-?[\d.]+),(-?[\d.]+)\]', d):
    XY.setdefault(n, (float(x), float(y)))
for n, x, y in re.findall(r'\["([^"\]]+)",(-?[\d.]+),(-?[\d.]+),\[[^\]]*\]', g):
    XY.setdefault(n, (float(x), float(y)))
known = {s["name"]: s for s in json.loads((ROOT / "data/out/stations.json").read_text(encoding="utf-8"))}
common = [(XY[n], known[n]) for n in known if n in XY]


def fit(xs, ys):  # 최소제곱 직선 y = a·x + b
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    a = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
    return a, my - a * mx


ax, bx = fit([p[0] for p, _ in common], [s["lon"] for _, s in common])
ay, by = fit([p[1] for p, _ in common], [s["lat"] for _, s in common])
worst = max(abs(ax * p[0] + bx - s["lon"]) * 88_000 + abs(ay * p[1] + by - s["lat"]) * 111_000 for p, s in common)
print(f"좌표 변환식: 기준역 {len(common)}개, 최대 오차 {worst:.0f} m")

stations, nocoord = [], []
for code in sorted(names):
    nm = names[code]
    if nm in known:  # 여의도·당산처럼 1~8호선과 갈아타는 역은 기존 좌표 그대로
        lat, lon = known[nm]["lat"], known[nm]["lon"]
    elif nm in XY:
        lon, lat = ax * XY[nm][0] + bx, ay * XY[nm][1] + by
    else:
        nocoord.append(nm)
        continue
    stations.append({"id": nm, "name": nm, "lat": round(lat, 6), "lon": round(lon, 6), "lines": {"9": code}})
if nocoord:
    print("좌표 없는 역:", nocoord)

# 4) 막차: 요일별로 역·방향·행선지마다 가장 늦은 출발
DAYS = {"last_trains.json": ("평일", "1"), "last_trains_saturday.json": ("휴일", "2"), "last_trains_holiday.json": ("휴일", "3")}
OUT.mkdir(parents=True, exist_ok=True)
for fn, (src_day, week) in DAYS.items():
    best = {}
    for r in trips:
        if r[col["요일구분"]] != src_day:
            continue
        dest = norm(r[col["운행구간종점"]])
        dep = pairs(r[col["정거장출발시각"]])
        if len(dep) < 1:
            continue
        codes = [c for c, _ in pairs(r[col["운행구간정거장"]])]
        dr = "1" if int(codes[-1]) > int(codes[0]) else "2"
        for code, hhmm in dep:
            nm = names.get(code)
            if not nm or nm == dest:
                continue
            k, t = (nm, code, dr, dest), to_min(hhmm)
            if k not in best or t > best[k]:
                best[k] = t
    out = [{"station": nm, "line": "9", "code": code, "week": week, "dir": dr, "dest": dest, "t": float(t)}
           for (nm, code, dr, dest), t in sorted(best.items(), key=lambda kv: (kv[0][1], kv[0][2], -kv[1]))
           if t >= 22 * 60]
    (OUT / fn).write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"저장: data/extra/line9/{fn}  {len(out)}줄 (원본 요일 '{src_day}')")
(OUT / "stations.json").write_text(json.dumps(stations, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"저장: data/extra/line9/stations.json  역 {len(stations)}개")
