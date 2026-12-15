"""막차 사각지대: 막차가 끊긴 뒤 걸어서 닿는 거리 안에 N버스 정류장도 없는 역

    python3 pipeline/analyze_gaps.py                    # 300m·500m 두 기준으로 표 출력
    python3 pipeline/analyze_gaps.py --md docs/analysis-gaps.md   # 결과 문서로 저장

- 입력: data/out (없으면 data/fixtures) 의 stations.json, last_trains.json, ridership.json
        + data/manual/nbus_stops.csv (N버스 정류장 좌표)
- 역의 막차 = 그 역을 떠나는 마지막 열차(행선지 상관없이, 평일 기준). 이 시각이 지나면 역이 "꺼진다".
- 사각지대 = 역에서 기준 거리(300m, 500m) 안에 N버스 정류장이 하나도 없는 역
- 거리는 직선거리(하버사인). 실제 걷는 길은 더 길다.
- 표준 라이브러리만 쓴다.
"""
import argparse
import csv
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RADII = (300, 500)

ap = argparse.ArgumentParser()
ap.add_argument("--md", help="결과를 마크다운으로 저장할 경로 (예: docs/analysis-gaps.md)")
args = ap.parse_args()

# 1) 입력 읽기: 실데이터가 있으면 data/out, 없으면 가짜 데이터
src = ROOT / "data/out" if (ROOT / "data/out/stations.json").exists() else ROOT / "data/fixtures"
read = lambda name: json.loads((src / name).read_text(encoding="utf-8"))
stations = read("stations.json")
trains = read("last_trains.json")
ride = read("ridership.json")
all_stops = list(csv.DictReader((ROOT / "data/manual/nbus_stops.csv").open(encoding="utf-8")))
# 이름에 "(가상)"이 붙은 정류장은 노선 경로를 그리기 위한 점이라 실제로 탈 수 없다 → 뺀다
stops = [b for b in all_stops if "가상" not in b["stop_name"]]


def meters(lat1, lon1, lat2, lon2):
    """하버사인 공식: 지구를 공으로 보고 두 좌표 사이 거리(m). build_nbus.py 와 같은 계산."""
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def hhmm(t):
    """분(예: 1486.5) → '00:46'. 24시를 넘긴 값은 다음 날 새벽."""
    m = int(t) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


# 2) 역마다 막차 시각 (평일 week=1, 행선지 중 가장 늦은 열차)
last = {}
for r in trains:
    if str(r.get("week", "1")) == "1":
        last[r["station"]] = max(last.get(r["station"], 0), r["t"])

# 3) 역마다 자정대(00시) 하루 평균 승차 인원 (노선별 줄을 역 단위로 합침)
days = ride.get("days") or 30
night = {}
for r in ride.get("rows", []):
    night[r["station"]] = night.get(r["station"], 0) + r.get("on_0", 0) / days

# 4) 역마다 가장 가까운 N버스 정류장까지 거리와, 기준 거리 안의 노선
rows = []
for s in stations:
    near = {}   # 노선 → 가장 가까운 거리
    nearest = (float("inf"), None, None)
    for b in stops:
        d = meters(s["lat"], s["lon"], float(b["lat"]), float(b["lon"]))
        if d < nearest[0]:
            nearest = (d, b["route"], b["stop_name"])
        if d <= max(RADII) and (b["route"] not in near or d < near[b["route"]]):
            near[b["route"]] = d
    rows.append({
        "station": s["id"],
        "lines": "·".join(s.get("lines", [])),
        "last": last.get(s["id"]),
        "night": round(night.get(s["id"], 0)),
        "nearest_m": round(nearest[0]),
        "nearest_route": nearest[1],
        "nearest_stop": nearest[2],
        "routes": {R: sorted(k for k, d in near.items() if d <= R) for R in RADII},
    })

# 5) 기준별 사각지대 목록: 막차 이른 순
gaps = {R: sorted((r for r in rows if not r["routes"][R]), key=lambda r: (r["last"] or 9999, r["station"])) for R in RADII}
rescued = [r for r in gaps[300] if r["routes"][500]]   # 300m 에선 사각지대, 500m 면 N버스가 생기는 역

for R in RADII:
    print(f"{R}m 기준 사각지대: {len(gaps[R])}/{len(rows)}역")
print(f"300m → 500m 로 넓히면 빠지는 역: {len(rescued)}개")

if not args.md:
    raise SystemExit

# 6) 마크다운 문서 만들기
def table(items, extra_500=False):
    head = "| # | 역 | 호선 | 막차 | 자정대 승차(하루 평균) | 가장 가까운 N버스 |" + (" 500m 안 N버스 |" if extra_500 else "")
    sep = "|---|---|---|---|---|---|" + ("---|" if extra_500 else "")
    out = [head, sep]
    for i, r in enumerate(items, 1):
        line = (f"| {i} | {r['station']} | {r['lines']} | {hhmm(r['last']) if r['last'] else '-'} | {r['night']:,}명 "
                f"| {r['nearest_route']} {r['nearest_stop']} ({r['nearest_m']:,}m) |")
        if extra_500:
            line += f" {', '.join(r['routes'][500])} |"
        out.append(line)
    return "\n".join(out)


busiest = sorted(gaps[500], key=lambda r: -r["night"])[:10]
md = f"""# 막차 사각지대 분석

> 막차가 끊긴 뒤, 역에서 걸어서 닿는 거리 안에 **심야버스(N버스) 정류장도 없는 역**을 찾았다.
> 만든 사람: 윤주해(kdkook) · 스크립트: `pipeline/analyze_gaps.py` · 데이터: `{src.relative_to(ROOT)}/`, `data/manual/nbus_stops.csv`

## 한눈에 보기

| 기준 거리 | 사각지대 역 | 전체 역 | 비율 |
|---|---|---|---|
| 300m | **{len(gaps[300])}** | {len(rows)} | {len(gaps[300]) / len(rows):.0%} |
| 500m | **{len(gaps[500])}** | {len(rows)} | {len(gaps[500]) / len(rows):.0%} |

- 300m 에서 500m 로 넓히면 **{len(rescued)}개 역**이 사각지대에서 빠진다. 기준을 어떻게 잡느냐에 따라 숫자가 크게 달라진다.
- 500m 로 넓혀도 남는 **{len(gaps[500])}개 역**은 막차가 끊기면 걸어서 갈 만한 대안이 정말 없는 곳이다.

## 어떻게 셌나

1. **역의 막차** = 그 역을 떠나는 마지막 열차 (평일 시간표, 행선지 상관없이 가장 늦은 열차). 이 시각이 지나면 역이 지도에서 꺼진다.
2. **N버스 정류장** = 서울시 버스 노선 정보(OA-1095) 2026-11-02 기준 파일에서 노선명이 N 으로 시작하는 정류장 ({len(all_stops):,}줄). 이 중 이름에 "(가상)"이 붙은 {len(all_stops) - len(stops)}줄은 노선 경로용 점이라 실제로 탈 수 없어서 뺐다.
3. 역 좌표와 정류장 좌표 사이 **직선거리**(하버사인 공식)를 재서, 기준 거리 안에 정류장이 하나도 없으면 사각지대.
4. **자정대 승차** = 2026년 11월 00시대 승차 인원 합계를 일수({days}일)로 나눈 하루 평균. 사각지대 중 어디가 더 급한지 보는 참고값.

## 500m 기준 사각지대 ({len(gaps[500])}역, 막차 이른 순)

걸어서 500m 안에 N버스가 없는 역. 막차가 끊기면 택시 말고는 대안이 거의 없다.

{table(gaps[500])}

## 300m 에선 사각지대지만 500m 면 N버스가 있는 역 ({len(rescued)}역)

조금 더 걸으면 N버스를 탈 수 있는 역. 화면에서 "○○m 걸으면 N○○"처럼 안내하면 도움이 된다.

{table(rescued, extra_500=True)}

## 자정대 승객이 많은 사각지대 (500m 기준, 상위 10)

막차 무렵 타는 사람이 많은데 N버스도 없는 역. 사각지대 중에서도 가장 급한 곳.

{table(busiest)}

## 확인한 것

- 큰 역 10곳(강남, 홍대입구, 신촌, 서울역, 종로3가, 신림, 건대입구, 잠실, 사당, 여의도)의 N버스 번호를 카카오맵 정류장 정보와 대조했다 (2026-12-10). 10곳 모두 일치.
- 여의도는 역 출구 정류장(3·5·6번 출구)에 N버스가 없고, 가장 가까운 N16 정류장(여의도공원1번출입구·여의도환승센터)이 약 420m 라 300m 기준에선 사각지대, 500m 기준에선 아니다. 카카오맵에서도 여의도환승센터 2·3번 승강장에 N16 이 선다.

## 한계 (발표 때 정직하게)

- 거리는 **직선거리**다. 실제 걷는 길·횡단보도·출구 위치는 반영하지 않아서 실제로는 더 멀다.
- N버스 **배차 간격·도착 시간은 없다**. "정류장이 있다"이지 "바로 탈 수 있다"가 아니다.
- 정류장 데이터는 **2026-11-02 기준**이다. 노선 개편이 있으면 달라진다.
- 막차는 **평일 시간표** 기준이다. 토요일·휴일은 다를 수 있다.
- 범위는 서울교통공사 1~8호선 역이다. 9호선·코레일·신분당선 정류장 근처 상황은 빠진다.
- N버스가 아닌 다른 심야 교통(경기 심야버스, 택시)은 세지 않았다. 그래서 **서울 밖 역**(예: 장암, 모란, 진접, 하남·구리·남양주 쪽)은 서울 N버스가 원래 가지 않는 곳이라 사각지대로 많이 잡힌다. 이 역들은 "대안이 없다"기보다 "서울 심야버스 범위 밖"으로 읽어야 한다.
- 자정대 승차는 **00시대(0:00~0:59) 한 시간**의 하루 평균이라 숫자가 작다. 역끼리 비교하는 용도로만 쓴다.
"""
Path(ROOT / args.md).write_text(md, encoding="utf-8")
print(f"저장: {args.md}")
