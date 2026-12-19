"""서울 심야 교통 사각지대 · 승차량 · 접근성 분석 (국내 분석, 업무 분장 3번).

질문 세 가지
  1. 사각지대: 막차가 끊긴 뒤 걸어서 갈 만한 곳에 N버스 정류장이 없는 역은 몇 곳인가? (PR #15 와 같은 계산)
  2. 승차량: 그 역들에서 자정 넘어 타는 사람은 얼마나 되나? 수요는 있는데 대안이 없는 역은 어디인가?
  3. 접근성: 역에서 가장 가까운 N버스 정류장까지 얼마나 걸어야 하나? (역 수 기준 · 승객 수 기준)
  + 밤에 한산한 역(PR #55 기준)과 사각지대가 겹치는 역

계산 규칙 (pipeline/analyze_gaps.py, PR #15 와 같음)
  - 거리 = 역 좌표와 정류장 좌표 사이 직선거리(하버사인). 이름에 "(가상)"이 붙은 정류장은 뺌.
  - 자정대 승차 = 2026년 11월 00시대 승차 합계 ÷ 30일 (하루 평균). 노선별 줄을 역 단위로 합침.
  - 막차 = 평일, 행선지 상관없이 그 역을 떠나는 가장 늦은 열차.
  - 밤에 한산한 역 = 자정대 승차 10명 미만이고, 500m 안 밤샘 영업 1곳 이하 또는 CCTV 20곳 미만 (makcha-web/js/app.js quietOf 와 같음)

입력: data/out/stations.json, last_trains.json, ridership.json, data/manual/nbus_stops.csv, makcha-web/js/nightside.js
출력: data/out/night/seoul_night_access.json, .csv
실행: python3 pipeline/analyze_night_access.py   (표준 라이브러리만)
"""
import csv
import json
import math
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'out' / 'night'
BINS = [(0, 300, '300m 안'), (300, 500, '300~500m'), (500, 1000, '500m~1km'), (1000, 10 ** 9, '1km 넘음')]
QUIET_RIDE, QUIET_PLACES, FEW_CCTV = 10, 1, 20   # app.js 와 같은 기준


def meters(lat1, lon1, lat2, lon2):
    """하버사인 공식 (analyze_gaps.py 와 같음)."""
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def hhmm(t):
    m = int(t) % 1440
    return f'{m // 60:02d}:{m % 60:02d}'


def main():
    read = lambda n: json.loads((ROOT / 'data' / 'out' / n).read_text(encoding='utf-8'))
    stations, trains, ride = read('stations.json'), read('last_trains.json'), read('ridership.json')
    stops = [b for b in csv.DictReader((ROOT / 'data/manual/nbus_stops.csv').open(encoding='utf-8')) if '가상' not in b['stop_name']]
    js = (ROOT / 'makcha-web/js/nightside.js').read_text(encoding='utf-8')
    nightside = json.loads(js[js.index('{'):js.rindex('}') + 1])   # {역: [자정대 승차, 밤샘 영업 수, CCTV 수 또는 null]}

    last = {}
    for r in trains:
        if str(r.get('week', '1')) == '1':
            last[r['station']] = max(last.get(r['station'], 0), r['t'])
    days = ride.get('days') or 30
    on = {}
    for r in ride['rows']:
        o = on.setdefault(r['station'], [0, 0, 0])
        o[0] += r.get('on_23', 0) / days
        o[1] += r.get('on_0', 0) / days
        o[2] += r.get('on_1', 0) / days

    rows = []
    for s in stations:
        best = min(((meters(s['lat'], s['lon'], float(b['lat']), float(b['lon'])), b) for b in stops), key=lambda x: x[0])
        v = nightside.get(s['id'])
        quiet = bool(v and v[0] < QUIET_RIDE and (v[1] <= QUIET_PLACES or (v[2] is not None and v[2] < FEW_CCTV)))
        o = on.get(s['id'])
        rows.append({
            'station': s['id'], 'lines': '·'.join(s.get('lines', [])),
            'last': hhmm(last[s['id']]) if s['id'] in last else None,
            'on_23': round(o[0], 1) if o else None, 'on_0': round(o[1], 1) if o else None, 'on_1': round(o[2], 1) if o else None,
            'nearest_m': round(best[0]), 'nearest': f"{best[1]['route']} {best[1]['stop_name']}",
            'gap300': best[0] > 300, 'gap500': best[0] > 500, 'quiet': quiet,
        })

    have = [r for r in rows if r['on_0'] is not None]        # 승하차 자료가 있는 역 (신규역 8곳 없음)
    total0 = sum(r['on_0'] for r in have)
    def share(f, key='on_0'):
        return sum(r[key] for r in have if f(r)) / sum(r[key] for r in have)

    access = []
    for lo, hi, label in BINS:
        inb = [r for r in rows if lo < r['nearest_m'] <= hi or (lo == 0 and r['nearest_m'] <= hi)]
        access.append({'bin': label, 'stations': len(inb), 'station_share': round(len(inb) / len(rows), 4),
                       'midnight_riders': round(sum(r['on_0'] or 0 for r in inb)),
                       'rider_share': round(sum(r['on_0'] or 0 for r in inb) / total0, 4)})

    gap300 = [r for r in rows if r['gap300']]
    gap500 = [r for r in rows if r['gap500']]
    quiet = [r for r in rows if r['quiet']]
    both = [r for r in quiet if r['gap300']]
    top_demand = sorted((r for r in gap500 if r['on_0'] is not None), key=lambda r: -r['on_0'])[:10]
    dists = sorted(r['nearest_m'] for r in rows)

    doc = {
        'note': '서울 1~8호선 역 (data/out). 직선거리 · 평일 막차 · 자정대 승차 = 2026년 11월 00시대 승차 ÷ 30일. 만든 스크립트: pipeline/analyze_night_access.py',
        'stations': len(rows), 'stations_with_ridership': len(have),
        'riders_per_day': {'23시대': round(sum(r['on_23'] for r in have)), '00시대': round(total0), '01시대': round(sum(r['on_1'] for r in have))},
        'nearest_nbus_m': {'median': dists[len(dists) // 2], 'p75': dists[int(len(dists) * 0.75)], 'max': dists[-1]},
        'access': access,
        'gaps': {
            '300m': {'stations': len(gap300), 'station_share': round(len(gap300) / len(rows), 4), 'midnight_riders': round(sum(r['on_0'] or 0 for r in gap300)), 'rider_share': round(share(lambda r: r['gap300']), 4)},
            '500m': {'stations': len(gap500), 'station_share': round(len(gap500) / len(rows), 4), 'midnight_riders': round(sum(r['on_0'] or 0 for r in gap500)), 'rider_share': round(share(lambda r: r['gap500']), 4)},
        },
        'quiet': {'stations': len(quiet), 'and_gap300': len(both), 'names_and_gap300': sorted(r['station'] for r in both)},
        'top_demand_no_nbus_500m': [{k: r[k] for k in ('station', 'lines', 'last', 'on_0', 'nearest_m', 'nearest')} for r in top_demand],
        'rows': rows,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'seoul_night_access.json').write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    with (OUT / 'seoul_night_access.csv').open('w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    print('역', len(rows), '(승하차 자료 있는 역', len(have), ') · 하루 승차 23시대/00시대/01시대 =', doc['riders_per_day'])
    print('가장 가까운 N버스 거리 중간값', doc['nearest_nbus_m'])
    for a in access:
        print('  %-9s 역 %3d (%4.1f%%) · 자정대 승객 %5d명 (%4.1f%%)' % (a['bin'], a['stations'], a['station_share'] * 100, a['midnight_riders'], a['rider_share'] * 100))
    for k, g in doc['gaps'].items():
        print('사각지대 %s: 역 %d (%.0f%%), 자정대 승객 %d명 (%.1f%%)' % (k, g['stations'], g['station_share'] * 100, g['midnight_riders'], g['rider_share'] * 100))
    print('밤에 한산한 역', len(quiet), '· 그중 300m 사각지대', len(both), both and [r['station'] for r in both])
    print('수요 많은데 500m 안 N버스 없는 역 TOP10:', [(r['station'], r['on_0'], r['nearest_m']) for r in top_demand])


if __name__ == '__main__':
    main()
