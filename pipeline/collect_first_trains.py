"""모든 역·노선·방향의 첫차 → data/out/first_trains.json

    python3 pipeline/collect_first_trains.py --limit 3   # 먼저 3개 역만
    python3 pipeline/collect_first_trains.py             # 전체 (평일·토요일·휴일, 몇 분)

- 출처: SearchSTNTimeTableByIDService/{STATION_CD}/{WEEK_TAG}/{INOUT_TAG}
  이 API는 그 역·방향의 열차를 출발 시각(LEFTTIME) 순으로 준다. 여기서 끝나는 열차(00:00:00)가 맨 앞,
  그다음이 첫차부터다. 출발 열차가 나올 때까지 5줄씩 받으니 sample 키(한 번에 5줄)로도 같은 결과가 나온다. 그래도 순서를 믿지 않고 받은 줄 중 가장 이른 출발을 고른다.
  단, sample 키는 6줄째부터 못 받아서 '끝나는 열차'만 5줄 넘게 있는 역(성수·신도림)은 빈다.
- LEFTTIME 00:00:00 과 행선지가 자기 역인 줄은 '여기서 끝나는 열차'라서 뺀다.
- 역 목록은 data/out/stations.json 의 lines(노선별 역코드)를 그대로 쓴다. 지도에 있는 역만 받는다.
- 결과는 역·노선·요일·방향마다 한 줄: 가장 이른 출발 시각과 그 열차의 행선지.
"""
import argparse
import json

from seoul_api import ROOT, ApiError, call, norm_name, save_json, to_min

ap = argparse.ArgumentParser()
ap.add_argument("--limit", type=int, help="앞에서부터 이 개수의 역만")
ap.add_argument("--weeks", default="123", help="1 평일, 2 토요일, 3 휴일 (예: 1 또는 123)")
args = ap.parse_args()

stations = json.loads((ROOT / "data/out/stations.json").read_text(encoding="utf-8"))
codes = sorted((code, line, s["id"]) for s in stations for line, code in s["lines"].items())
if args.limit:
    codes = codes[: args.limit]
print(f"역·노선 {len(codes)}개 × 요일 {len(args.weeks)}개 × 방향 2개")


def early(hms):
    """첫차는 새벽이라 to_min 의 '4시 전이면 다음날' 규칙을 쓰면 안 된다. 04:xx 첫차도 그대로 둔다."""
    h, m, s = (int(x) for x in hms.split(":"))
    return h * 60 + m + s / 60


out, failed, unsorted, need_key = [], [], 0, set()
for i, (code, line, name) in enumerate(codes, 1):
    for week in args.weeks:
        for d in ("1", "2"):
            # 응답은 LEFTTIME 순이라 '여기서 끝나는 열차'(00:00:00)가 맨 앞에 온다.
            # 성수·신도림처럼 끝나는 열차가 많은 역은 앞 5줄이 다 그런 줄이라, 출발 열차가 나올 때까지 다음 5줄을 더 받는다.
            dep, start = [], 1
            try:
                while not dep and start <= 300:
                    rows = call("SearchSTNTimeTableByIDService", start, start + 4, code, week, d).get("row", [])
                    dep = [(early(r["LEFTTIME"]), norm_name(r["SUBWAYENAME"]))
                           for r in rows if r["LEFTTIME"] != "00:00:00" and norm_name(r["SUBWAYENAME"]) != name]
                    if len(rows) < 5:
                        break
                    start += 5
            except ApiError as e:
                if "ERROR-335" in str(e) and start > 1:
                    # sample 키는 1~5줄만 준다. 앞 5줄이 모두 '끝나는 열차'면 더 못 받음 → 진짜 키로 다시 돌리면 채워짐
                    need_key.add(f"{name} {line}호선")
                    continue
                if "INFO-200" in str(e):
                    continue  # 이 방향 열차가 아예 없음 (6호선 응암 순환 구간은 한 방향만 다님)
                failed.append(f"{name} {line}호선 {code} 요일{week} 방향{d}: {str(e)[:60]}")
                continue
            if not dep:
                continue  # 이 방향으로 출발하는 열차가 없음 (종착역 쪽 방향)
            if [t for t, _ in dep] != sorted(t for t, _ in dep):
                unsorted += 1
            t, dest = min(dep)
            out.append({"station": name, "line": line, "code": code, "week": week, "dir": d,
                        "dest": dest, "t": round(t, 2)})
    if i % 20 == 0:
        print(f"  {i}/{len(codes)}")

save_json(ROOT / "data/out/first_trains.json", out)
print(f"첫차 {len(out)}줄, 실패 {len(failed)}건, 순서가 뒤섞인 응답 {unsorted}건")
# 종착역 쪽 방향(출발 열차 없음)도 여기에 들어온다. 그 역의 다른 방향 첫차가 있으면 문제없음.
got = {(r["station"], r["line"]) for r in out}
missing = sorted(x for x in need_key if tuple(x[:-2].rsplit(" ", 1)) not in got)
if missing:
    print("sample 키라 못 받은 역 (진짜 키로 다시 돌리면 채워짐):", ", ".join(missing))
for f in failed:
    print("확인:", f)
