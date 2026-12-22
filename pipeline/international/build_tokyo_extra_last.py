"""도쿄 린카이선·유리카모메·쓰쿠바 익스프레스의 '역별 막차' 표 만들기 (평일 / 주말·휴일 따로).

역마다, 방향마다, 요일 종류마다 '그 역에서 탈 수 있는 마지막 열차' 한 편의 출발 시각과 행선지만 남깁니다.
(원본 시간표 전체가 아니라 막차 한 줄씩이라 원본을 되살릴 수 없습니다 → ODPT 기본 라이선스 제4조의 결과물)

입력 (모두 로컬 원본, 커밋 안 함 · ODPT 공공교통 오픈데이터 기본 라이선스):
  data/raw/international/odpt/TWR-Train-GTFS.zip             린카이선 GTFS
  data/raw/international/odpt/MIR-Train-GTFS.zip             쓰쿠바 익스프레스 GTFS
  data/raw/international/odpt/Yurikamome-StationTimetable.json 유리카모메 역 시간표
  data/raw/international/odpt/station_Yurikamome.json        유리카모메 역 이름
출력:
  data/international/tokyo_extra_last_trains.csv
    line, day(평일 / 주말·휴일), station, toward(방면), last_departure(HH:MM), last_min(0시 넘으면 1440 이상), destination(그 막차 행선지)

실행 (저장소 루트):  python3 pipeline/international/build_tokyo_extra_last.py
표준 라이브러리만 씁니다.
"""
import csv
import io
import json
import os
import zipfile
from collections import Counter, defaultdict

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ODPT = os.path.join(ROOT, 'data', 'raw', 'international', 'odpt')
OUT = os.path.join(ROOT, 'data', 'international', 'tokyo_extra_last_trains.csv')
DAY_NAME = {'weekday': '평일', 'weekend': '주말·휴일'}


def minutes(hhmm):
    """'24:15:00' / '00:15' → 분. 새벽 4시 전은 전날 밤으로 보고 24시를 더한다."""
    h, m = (int(x) for x in hhmm.split(':')[:2])
    return (h + 24 if h < 4 else h) * 60 + m


def clock(mins):
    return f'{mins // 60 % 24:02d}:{mins % 60:02d}'


def gtfs(fname, line_ko):
    """GTFS 한 노선: 역·방향·요일마다 탈 수 있는 마지막 출발 (각 편의 종점은 내리기만 해서 뺌)."""
    z = zipfile.ZipFile(os.path.join(ODPT, fname))
    rd = lambda f: list(csv.DictReader(io.TextIOWrapper(z.open(f), encoding='utf-8-sig')))
    stops = {s['stop_id']: s['stop_name'] for s in rd('stops.txt')}
    day = {}
    for c in rd('calendar.txt'):
        day[c['service_id']] = 'weekday' if c['monday'] == '1' else 'weekend' if c['saturday'] == '1' or c['sunday'] == '1' else None
    trips = {t['trip_id']: t for t in rd('trips.txt')}
    calls = defaultdict(list)
    for r in rd('stop_times.txt'):
        calls[r['trip_id']].append(r)
    # 방향 이름 = 그 방향 편들이 가장 많이 끝나는 역 ("大崎 방면")
    ends = defaultdict(Counter)
    for tid, rows in calls.items():
        rows.sort(key=lambda r: int(r['stop_sequence']))
        ends[trips[tid]['direction_id']][stops[rows[-1]['stop_id']]] += 1
    toward = {d: c.most_common(1)[0][0] + ' 방면' for d, c in ends.items()}
    best = {}
    for tid, rows in calls.items():
        t = trips[tid]
        dk = day.get(t['service_id'])
        if not dk:
            continue
        for r in rows[:-1]:  # 마지막 정차역(종점)은 탈 수 없음
            when = r['departure_time'] or r['arrival_time']
            if not when or r.get('pickup_type') in ('1',):
                continue
            k = (dk, stops[r['stop_id']], toward[t['direction_id']])
            v = minutes(when)
            if k not in best or v > best[k][0]:
                best[k] = (v, t['trip_headsign'])
    order = {s: i for i, s in enumerate(stops.values())}
    return [(line_ko, dk, st, tw, v, dest) for (dk, st, tw), (v, dest) in best.items()], order


def yurikamome():
    names = {s['owl:sameAs']: s['dc:title'] for s in json.load(open(os.path.join(ODPT, 'station_Yurikamome.json'), encoding='utf-8'))}
    rows, order = [], {}
    for x in json.load(open(os.path.join(ODPT, 'Yurikamome-StationTimetable.json'), encoding='utf-8')):
        dk = 'weekday' if x['odpt:calendar'].endswith('Weekday') else 'weekend'
        tw = '豊洲 방면' if x['odpt:railDirection'].endswith('Outbound') else '新橋 방면'
        objs = [o for o in x['odpt:stationTimetableObject'] if o.get('odpt:departureTime')]
        if not objs:
            continue
        last = max(objs, key=lambda o: minutes(o['odpt:departureTime']))
        dest = names.get((last.get('odpt:destinationStation') or [''])[0], '')
        rows.append(('유리카모메', dk, names[x['odpt:station']], tw, minutes(last['odpt:departureTime']), dest))
    rail = json.load(open(os.path.join(ODPT, 'railway_Yurikamome.json'), encoding='utf-8'))[0]
    for s in rail['odpt:stationOrder']:
        order[names.get(s['odpt:station'], '')] = s['odpt:index']
    return rows, order


def main():
    out, order = [], {}
    for fn in (lambda: gtfs('TWR-Train-GTFS.zip', '린카이선'), lambda: gtfs('MIR-Train-GTFS.zip', '쓰쿠바 익스프레스'), yurikamome):
        rows, o = fn()
        out += rows
        order.update({(rows[0][0], k): v for k, v in o.items()} if rows else {})
    out.sort(key=lambda r: (r[0], r[1] != 'weekday', r[3], order.get((r[0], r[2]), 99)))
    with open(OUT, 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.writer(f)
        w.writerow(['line', 'day', 'station', 'toward', 'last_departure', 'last_min', 'destination'])
        for line, dk, st, tw, v, dest in out:
            w.writerow([line, DAY_NAME[dk], st, tw, clock(v), v, dest])
    print('저장:', os.path.relpath(OUT, ROOT), len(out), '줄')


if __name__ == '__main__':
    main()
