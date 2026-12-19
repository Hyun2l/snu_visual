"""서울과 해외 5개 도시의 지하철 막차를 같은 기준으로 비교하는 지표를 만든다.

입력 (저장소에 이미 있는 파일만 읽음, 표준 라이브러리만 씀)
  - 서울: data/out/last_trains*.json (1~8호선) + data/extra/line9/last_trains*.json (9호선)
  - 해외: data/international/*_last_departures_*.json.gz (지하철·경전철만, 버스 제외)

출력
  - data/out/compare/city_metrics.json  지표 + 5분 간격 유지율 곡선 (시각화용)
  - data/out/compare/city_metrics.csv   도시 × 요일 한 줄씩 (표·발표용)

비교 단위: "노선 · 방향 · 역" 하나 (= 그 역에서 그 노선을 그 방향으로 탈 수 있는 마지막 시각).
  - 분모는 21:00 에 아직 운행 중인 단위만 (낮에만 서는 운행 패턴 제외, 제외 수는 출력에 남김).
  - 서울 원본은 행선지마다 한 줄이라, 같은 역·방향 안에서 가장 늦은 시각을 쓴다.
  - 한 역에 승강장이 여러 줄이면 README 규칙대로 역 단위로 묶고 가장 늦은 시각을 쓴다.
  - 24시간 노선(뉴욕 대부분, 런던 토요일 Night Tube)의 역은 "막차 없음"으로 센다.

실행: 저장소 루트에서  python3 pipeline/compare_cities.py
"""
import csv
import gzip
import json
import os
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INTL = os.path.join(ROOT, 'data', 'international')
OUT = os.path.join(ROOT, 'data', 'out', 'compare')

DAYS = ['weekday', 'saturday', 'sunday']
DAY_KO = {'weekday': '평일', 'saturday': '토요일', 'sunday': '일요일·휴일'}
SEOUL_WEEK = {'weekday': '1', 'saturday': '2', 'sunday': '3'}  # 서울 week 코드 (3 = 휴일)

# 곡선 범위: 21:00 ~ 05:00 (자정 넘은 시각은 24시 이상으로 셈), 5분 간격
T0, T1, STEP = 21 * 60, 29 * 60, 5
# 24시간 노선 역 판정: all_night_service 노선에서 마지막 시각이 이 시각 이후면 밤새 운행으로 봄.
# - 런던: Night Tube 노선 안에서도 밤에 안 다니는 구간이 있다. 밤에 다니는 역은 26~28시, 안 다니는 역은
#   23~25시로 뚜렷이 갈려서 26:00 을 기준으로 쓴다 (그보다 이른 역은 그 시각이 진짜 막차).
# - 뉴욕: 시간표가 다음 날로 넘어가는 지점이 노선마다 00시~03시로 달라 역별로 가를 수 없다.
#   22:00 이후 값이면 밤새 운행으로 보고, 낮에만 서는 패턴(22:00 전)만 그 시각에 끝난 것으로 둔다.
ALL_NIGHT_FROM = {'london': 26 * 60, 'nyc': 22 * 60}

CITIES = [
    # id, 한국어 이름, 파일, 역 묶는 열, 범위 설명
    ('london', '런던', 'london_tfl_metro_last_departures_20261214.json.gz', 'london', 'Tube 11개 노선 + DLR'),
    ('paris', '파리', 'paris_idfm_metro_bus_last_departures_20261214.json.gz', 'stop_id', '메트로 16개 노선 (RER 제외)'),
    ('nyc', '뉴욕', 'nyc_mta_subway_last_departures_20261215.json.gz', 'parent_station', '지하철 28개 운행계통 + 스태튼아일랜드 철도'),
    ('tokyo', '도쿄', 'tokyo_toei_metro_bus_last_departures_20261214.json.gz', 'stop_id', '도에이 지하철 4개 노선만 (도쿄메트로 9개 노선 없음)'),
    ('singapore', '싱가포르', 'singapore_lta_metro_last_departures_20261215.json.gz', 'station_code', 'MRT 6개 노선 + LRT 3개'),
]
SEOUL_SCOPE = '1~9호선 (서울교통공사 1~8호선 + 9호선). 코레일·신분당선·공항철도 등 제외'
ORDER = ['seoul', 'tokyo', 'singapore', 'london', 'paris', 'nyc']


def minutes(hms):
    """'25:01:00' → 1501. 자정 넘은 시각은 24시 이상 그대로 둔다."""
    h, m, *rest = hms.split(':')
    s = int(rest[0]) if rest else 0
    return int(h) * 60 + int(m) + s / 60


def station_key(stop, how):
    if how == 'london':
        return stop['stop_id'][:11]
    return stop.get(how) or stop['stop_id']


def load_foreign(cid, fname, how):
    """{day: [막차 시각(분) 또는 None(24시간)]}"""
    with gzip.open(os.path.join(INTL, fname)) as f:
        d = json.load(f)
    routes = d.get('routes') or d.get('route_samples')
    meta = d['metadata']
    out = {day: {} for day in DAYS}
    rep = {}
    for r in routes:
        if r['mode'] == 'bus':
            continue
        for s in r['samples']:
            day = s['day_type']
            rep[day] = s.get('representative_service_date')
            night = bool(s.get('all_night_service'))
            for st in s['stops']:
                if not st.get('last_departure'):
                    continue
                t = minutes(st['last_departure'])
                if night and t >= ALL_NIGHT_FROM[cid]:
                    t = None  # 밤새 운행
                direction = st.get('direction', st.get('direction_id'))
                k = (r['route'], direction, station_key(st, how))
                old = out[day].get(k, 0)
                # 가장 늦은 시각 (None = 밤새 운행이 가장 늦음)
                if old is None or t is None:
                    out[day][k] = None
                else:
                    out[day][k] = max(old, t)
    return {day: list(v.values()) for day, v in out.items()}, rep, meta


def load_seoul():
    out = {day: {} for day in DAYS}
    for day in DAYS:
        suffix = {'weekday': '', 'saturday': '_saturday', 'sunday': '_holiday'}[day]
        rows = []
        for p in (os.path.join(ROOT, 'data', 'out', 'last_trains%s.json' % suffix),
                  os.path.join(ROOT, 'data', 'extra', 'line9', 'last_trains%s.json' % suffix)):
            with open(p, encoding='utf-8') as f:
                rows += json.load(f)
        for x in rows:
            assert x['week'] == SEOUL_WEEK[day], (day, x)
            t = x['t'] if x['t'] >= 12 * 60 else x['t'] + 1440  # 안전장치 (현재 자료는 모두 22시 이후 값)
            k = (x['line'], x['dir'], x['code'])
            out[day][k] = max(out[day].get(k, 0), t)
    return {day: list(v.values()) for day, v in out.items()}


FAR_K = 5  # 점검용: "5개 역 이상 가는 열차" 기준


def seoul_line_orders():
    """노선별 역 순서 (거리 계산용). 2호선 지선·5호선 마천 지선은 같은 노선 번호로 묶는다."""
    seqs = {}
    with open(os.path.join(ROOT, 'data', 'out', 'lines.json'), encoding='utf-8') as f:
        for l in json.load(f):
            seqs.setdefault(l['id'][0], []).append((l['stops'], l['loop']))
    with open(os.path.join(ROOT, 'data', 'extra', 'line9', 'stations.json'), encoding='utf-8') as f:
        nine = sorted(json.load(f), key=lambda s: s['lines']['9'])
    seqs['9'] = [([s['name'] for s in nine], False)]
    return seqs


def seoul_far(day, seqs):
    """점검용 서울 막차: 그 역에서 5개 역 이상 가는 열차(또는 서울교통공사 구간 밖까지 가는 열차) 중 마지막.
    서울은 몇 정거장만 가고 들어가는 열차가 막차인 역이 많아서, 이 효과가 얼마나 큰지 본다.
    해외 자료 일부(파리·도쿄)는 정류장별 행선지가 없어 같은 점검을 할 수 없다."""
    def dist(line, a, b):
        best = None
        for st, loop in seqs.get(line, []):
            if a in st and b in st:
                d = abs(st.index(a) - st.index(b))
                if loop:
                    d = min(d, len(st) - d)
                best = d if best is None else min(best, d)
        return best
    suffix = {'weekday': '', 'saturday': '_saturday', 'sunday': '_holiday'}[day]
    rows = []
    for p in (os.path.join(ROOT, 'data', 'out', 'last_trains%s.json' % suffix),
              os.path.join(ROOT, 'data', 'extra', 'line9', 'last_trains%s.json' % suffix)):
        with open(p, encoding='utf-8') as f:
            rows += json.load(f)
    far = {}
    for x in rows:
        d = dist(x['line'], x['station'], x['dest'])
        if d is None or d >= FAR_K:
            k = (x['line'], x['dir'], x['code'])
            far[k] = max(far.get(k, 0), x['t'])
    return list(far.values())


def hhmm(t):
    if t is None:
        return None
    t = int(t)  # 초는 버림 (시간표 표기와 같게: 23:53:30 → 23:53)
    return '%02d:%02d' % (t // 60 % 24, t % 60)


def metrics(vals):
    # 기준 = 21:00 에 아직 운행 중인 단위 (저녁 노선망). 낮에만 서는 운행 패턴(뉴욕 출퇴근 급행 등)은
    # 21:00 전에 이미 끝나 "밤에 끊기는 막차"가 아니므로 분모에서 뺀다.
    day_only = sum(1 for v in vals if v is not None and v < T0)
    vals = [v for v in vals if v is None or v >= T0]
    n = len(vals)
    fin = sorted(v for v in vals if v is not None)
    allnight = n - len(fin)

    def share_at(T):  # T 시각에 아직 탈 수 있는 비율 (막차 시각 >= T, 밤새 운행 포함)
        return (allnight + sum(1 for v in fin if v >= T)) / n

    def when_share_falls(p):  # 유지율이 p 아래로 처음 떨어지는 시각 = 끊긴 비율이 1-p 를 넘는 순간
        need = int((1 - p) * n) + 1   # 이만큼 끊겨야 p 미만
        return fin[need - 1] if need <= len(fin) else None

    curve = [[T, round(share_at(T), 4)] for T in range(T0, T1 + 1, STEP)]
    # 막차가 가장 몰리는 30분 구간 (정시·반 기준)
    slots = Counter(int(v // 30) * 30 for v in fin)
    peak, peak_n = max(slots.items(), key=lambda kv: (kv[1], -kv[0])) if slots else (None, 0)
    return {
        'units': n,
        'excluded_day_only_units': day_only,
        'all_night_units': allnight,
        'all_night_share': round(allnight / n, 4),
        'last_first': hhmm(fin[0]) if fin else None,
        'p75_time': hhmm(when_share_falls(0.75)),
        'half_time': hhmm(when_share_falls(0.5)),
        'half_time_min': int(when_share_falls(0.5)) if when_share_falls(0.5) is not None else None,
        'p25_time': hhmm(when_share_falls(0.25)),
        'last_last': hhmm(fin[-1]) if fin else None,
        'peak_slot': (hhmm(peak) + '~' + hhmm(peak + 30)) if peak is not None else None,
        'peak_slot_share': round(peak_n / n, 4),
        'share_at': {hhmm(T): round(share_at(T), 4) for T in (23 * 60, 24 * 60, 25 * 60, 26 * 60)},
        'curve': curve,
    }


def main():
    os.makedirs(OUT, exist_ok=True)
    cities = {}
    seoul = load_seoul()
    cities['seoul'] = {'ko': '서울', 'scope': SEOUL_SCOPE,
                       'source': '서울 열린데이터광장 역별 시간표(1~8호선, data/out) · KRIC 9호선 운행정보 2026-02-28 (data/extra/line9)',
                       'days': {day: metrics(seoul[day]) for day in DAYS}}
    seqs = seoul_line_orders()
    cities['seoul']['check_far_trains'] = {
        'note': '점검용: 5개 역 이상 가는 열차만 셌을 때 (그런 열차가 없는 종점 근처 단위는 빠짐). 비교 그래프에는 쓰지 않음.',
        'days': {day: {k: v for k, v in metrics(seoul_far(day, seqs)).items() if k != 'curve'} for day in DAYS}}
    for cid, ko, fname, how, scope in CITIES:
        vals, rep, meta = load_foreign(cid, fname, how)
        src = '; '.join(s.get('name') or s.get('title') or str(s)[:80] for s in meta.get('sources', []) if isinstance(s, dict)) or str(meta.get('sources'))[:200]
        cities[cid] = {'ko': ko, 'scope': scope, 'source': src, 'representative_dates': rep,
                       'days': {day: metrics(vals[day]) for day in DAYS}}
    for c in cities.values():
        w, s, h = (c['days'][d] for d in DAYS)
        def diff(a, b):
            return None if a['half_time_min'] is None or b['half_time_min'] is None else b['half_time_min'] - a['half_time_min']
        c['weekend_vs_weekday'] = {
            'half_time_shift_min': {'saturday': diff(w, s), 'sunday': diff(w, h)},
            'share_at_01_00': {d: c['days'][d]['share_at']['01:00'] for d in DAYS},
        }
    doc = {
        'note': '지하철·경전철 예정 시간표 기준 (실제 운행 아님). 단위 = 노선·방향·역 (21:00 에 운행 중인 것만). 유지율 = 그 시각에 아직 막차가 남은 단위의 비율. '
                '24시간 노선 역은 막차 없음으로 셈. 만든 스크립트: pipeline/compare_cities.py',
        'order': ORDER,
        'days': DAY_KO,
        'curve_unit': '[분(자정 넘으면 24시 이상), 유지율 0~1], 21:00~05:00 5분 간격',
        'cities': {k: cities[k] for k in ORDER},
    }
    with open(os.path.join(OUT, 'city_metrics.json'), 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
    cols = ['city', 'day', 'units', 'all_night_share', 'last_first', 'p75_time', 'half_time', 'p25_time', 'last_last',
            'peak_slot', 'peak_slot_share', 'share_23_00', 'share_00_00', 'share_01_00', 'share_02_00']
    with open(os.path.join(OUT, 'city_metrics.csv'), 'w', encoding='utf-8', newline='') as f:
        wr = csv.writer(f)
        wr.writerow(cols)
        for k in ORDER:
            for d in DAYS:
                m = cities[k]['days'][d]
                sa = m['share_at']
                wr.writerow([k, d, m['units'], m['all_night_share'], m['last_first'], m['p75_time'] or '24h', m['half_time'] or '24h',
                             m['p25_time'] or '24h', m['last_last'], m['peak_slot'], m['peak_slot_share'],
                             sa['23:00'], sa['00:00'], sa['01:00'], sa['02:00']])
    for d in DAYS:
        m = cities['seoul']['check_far_trains']['days'][d]
        print('seoul 점검(5역 이상) %-8s n=%d 50%%=%s' % (d, m['units'], m['half_time']))
    for k in ORDER:
        for d in DAYS:
            m = cities[k]['days'][d]
            print('%-9s %-8s n=%5d 24h=%5.1f%% 75%%=%s 50%%=%s 25%%=%s peak=%s(%.0f%%) 01:00=%.0f%%' % (
                k, d, m['units'], m['all_night_share'] * 100, m['p75_time'], m['half_time'] or '24h', m['p25_time'] or '24h',
                m['peak_slot'], m['peak_slot_share'] * 100, m['share_at']['01:00'] * 100))


if __name__ == '__main__':
    main()
