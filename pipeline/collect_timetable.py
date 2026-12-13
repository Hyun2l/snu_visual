"""모든 역·방향의 막차 → data/out/last_trains.json

    python3 pipeline/collect_timetable.py --limit 3 --week 2  # 토요일 자료 3개 역만 시험
    python3 pipeline/collect_timetable.py --week 2           # 토요일 전체
    python3 pipeline/collect_timetable.py --week 3           # 휴일 전체
    python3 pipeline/collect_timetable.py --refresh          # 캐시 무시하고 API에서 다시 받기

- 출처: SearchLastTrainTimeByIDService/{STATION_CD}/{WEEK_TAG}/{INOUT_TAG}
  평일(1)·토요일(2)·휴일(3)을 각각 수집한다. 방향 1·2 모두 조회한다.
- 결과는 요일별 파일로 분리한다. 기존 웹 화면은 평일 파일만 사용한다.
- 이 API는 그 역·방향의 열차를 늦은 순으로 준다. 행선지(SUBWAYENAME)마다 가장 늦은 열차 하나만 남긴다.
- LEFTTIME 00:00:00 과 행선지가 자기 역인 줄은 '여기서 끝나는 열차'라서 뺀다.
- 22시 전에 끝나는 행선지(낮에만 있는 회차 열차 등)는 막차 지도와 상관없어서 뺀다.
- 원본은 data/raw/last/ 에 저장해 두고, 있으면 다시 부르지 않는다 (중간에 끊겨도 이어서 돈다).
"""
import argparse
import json

from seoul_api import KEY, ROOT, ApiError, fetch_all, in_scope, line_id, norm_name, out_dir, save_json, to_min

ap = argparse.ArgumentParser()
ap.add_argument("--limit", type=int, help="앞에서부터 이 개수의 역만")
ap.add_argument("--week", choices=("1", "2", "3"), default="1", help="1 평일, 2 토요일, 3 휴일")
ap.add_argument("--refresh", action="store_true", help="기존 원자료 캐시를 쓰지 않고 API에서 다시 받기")
args = ap.parse_args()

info, _ = fetch_all("SearchInfoBySubwayNameService")
codes = [(r["STATION_CD"], line_id(r["LINE_NUM"]), norm_name(r["STATION_NM"]))
         for r in info if in_scope(r["STATION_CD"], line_id(r["LINE_NUM"]))]
codes.sort()
if KEY == "sample" and not codes:
    # sample 키는 역 목록도 5건뿐이라 범위 안 역이 없을 수 있다 → 확인된 역 2곳으로 시험
    codes = [("0222", "2", "강남"), ("0150", "1", "서울역")]
if args.limit:
    codes = codes[: args.limit]
print(f"역·노선 {len(codes)}개 × 방향 2개")

raw_dir = ROOT / "data/raw/last"
raw_dir.mkdir(parents=True, exist_ok=True)
out, failed = [], []
for i, (code, line, name) in enumerate(codes, 1):
    for d in ("1", "2"):
        cache = raw_dir / f"{code}_{args.week}_{d}.json"
        if cache.exists() and KEY != "sample" and not args.refresh:
            rows = json.loads(cache.read_text(encoding="utf-8"))
        else:
            try:
                rows, _ = fetch_all("SearchLastTrainTimeByIDService", code, args.week, d)
            except ApiError as e:
                failed.append(f"{name} {line}호선 {code} 방향{d}: {str(e)[:60]}")
                continue
            if KEY != "sample":
                cache.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
        best = {}
        for r in rows:
            # LEFTTIME "00:00:00" = 이 역에서 끝나는 열차(출발 안 함)를 뜻하는 빈 값. 행선지가 자기 역인 줄도 같은 뜻.
            if r["LEFTTIME"] == "00:00:00" or norm_name(r["SUBWAYENAME"]) == name:
                continue
            t = to_min(r["LEFTTIME"])
            dest = norm_name(r["SUBWAYENAME"])
            if t >= 22 * 60 and (dest not in best or t > best[dest]):
                best[dest] = t
        if not best:
            failed.append(f"{name} {line}호선 {code} 방향{d}: 22시 이후 열차 없음")
        for dest, t in sorted(best.items(), key=lambda x: -x[1]):
            out.append({"station": name, "line": line, "code": code, "week": args.week, "dir": d, "dest": dest, "t": round(t, 2)})
    if i % 20 == 0:
        print(f"  {i}/{len(codes)}")

output_by_week = {
    "1": "last_trains.json",
    "2": "last_trains_saturday.json",
    "3": "last_trains_holiday.json",
}
save_json(out_dir() / output_by_week[args.week], out)
print(f"막차 {len(out)}줄, 문제 {len(failed)}건")
for f in failed:
    print("확인:", f)
