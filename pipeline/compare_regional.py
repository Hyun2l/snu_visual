"""지방 4개 도시(부산·대구·광주·대전) 지하철 막차 지표를 서울·해외와 같은 기준으로 만든다.

계산 규칙은 pipeline/compare_cities.py (PR #63) 의 metrics() 를 그대로 불러 씁니다.
  - 단위 = 노선 · 방향 · 역 하나 (그 역에서 그 방향으로 탈 수 있는 마지막 시각)
  - 21:00 에 아직 운행 중인 단위만 분모에 넣음
  - 유지율 = 그 시각에 아직 막차가 남은 단위의 비율
지방 자료는 서울과 같은 형식이라 서울 읽는 방법(load_seoul)과 똑같이 읽습니다.

입력:  data/out/regional/<도시>/last_trains*.json  (KRIC 도시철도 운행정보, 예정 시간표)
출력:  data/out/regional/city_metrics_regional.json, .csv

실행:  python3 pipeline/compare_regional.py   (먼저 pipeline/compare_cities.py 가 있어야 함)
표준 라이브러리만 씁니다.
"""
import csv
import importlib.util
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REG = os.path.join(ROOT, 'data', 'out', 'regional')
CITIES = [
    ('busan', '부산', '도시철도 1~4호선 + 부산김해경전철 + 동해선'),
    ('daegu', '대구', '도시철도 1~3호선 + 대경선'),
    ('gwangju', '광주', '도시철도 1호선'),
    ('daejeon', '대전', '도시철도 1호선'),
]
SUFFIX = {'weekday': '', 'saturday': '_saturday', 'sunday': '_holiday'}


def load_rules():
    p = os.path.join(ROOT, 'pipeline', 'compare_cities.py')
    spec = importlib.util.spec_from_file_location('compare_cities', p)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def load_city(rules, cid):
    """{요일: [단위별 막차 시각(분)]} — compare_cities.load_seoul() 과 같은 방법."""
    out = {}
    for day in rules.DAYS:
        with open(os.path.join(REG, cid, 'last_trains%s.json' % SUFFIX[day]), encoding='utf-8') as f:
            rows = json.load(f)
        units = {}
        for x in rows:
            t = x['t'] if x['t'] >= 12 * 60 else x['t'] + 1440   # 자정 넘은 시각은 24시 이상으로
            k = (x['line'], x['dir'], x['code'])
            units[k] = max(units.get(k, 0), t)
        out[day] = list(units.values())
    return out


def main():
    rules = load_rules()
    cities = {}
    for cid, ko, scope in CITIES:
        vals = load_city(rules, cid)
        cities[cid] = {'ko': ko, 'scope': scope,
                       'source': 'KRIC 철도산업정보센터 도시철도 운행정보 (data/out/regional)',
                       'days': {d: rules.metrics(vals[d]) for d in rules.DAYS}}
    # 평일 vs 주말 (compare_cities.py main() 과 같은 계산)
    for c in cities.values():
        w, s, h = (c['days'][d] for d in rules.DAYS)
        def diff(a, b):
            return None if a['half_time_min'] is None or b['half_time_min'] is None else b['half_time_min'] - a['half_time_min']
        c['weekend_vs_weekday'] = {
            'half_time_shift_min': {'saturday': diff(w, s), 'sunday': diff(w, h)},
            'share_at_01_00': {d: c['days'][d]['share_at']['01:00'] for d in rules.DAYS},
        }
    doc = {
        'note': '지방 4개 도시. 규칙은 data/out/compare/city_metrics.json (pipeline/compare_cities.py) 과 같음. 예정 시간표 기준.',
        'order': [c[0] for c in CITIES],
        'days': rules.DAY_KO,
        'curve_unit': '[분(자정 넘으면 24시 이상), 유지율 0~1], 21:00~05:00 5분 간격',
        'cities': cities,
    }
    with open(os.path.join(REG, 'city_metrics_regional.json'), 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
    # 칸 구성은 data/out/compare/city_metrics.csv 와 똑같이
    cols = ['city', 'day', 'units', 'all_night_share', 'last_first', 'p75_time', 'half_time', 'p25_time', 'last_last',
            'peak_slot', 'peak_slot_share', 'share_23_00', 'share_00_00', 'share_01_00', 'share_02_00']
    with open(os.path.join(REG, 'city_metrics_regional.csv'), 'w', encoding='utf-8', newline='') as f:
        wr = csv.writer(f)
        wr.writerow(cols)
        for cid, _, _ in CITIES:
            for d in rules.DAYS:
                m = cities[cid]['days'][d]
                sa = m['share_at']
                wr.writerow([cid, d, m['units'], m['all_night_share'], m['last_first'], m['p75_time'] or '24h', m['half_time'] or '24h',
                             m['p25_time'] or '24h', m['last_last'], m['peak_slot'], m['peak_slot_share'],
                             sa['23:00'], sa['00:00'], sa['01:00'], sa['02:00']])
    for cid, ko, _ in CITIES:
        for d in rules.DAYS:
            m = cities[cid]['days'][d]
            print('%-8s %-8s n=%4d 첫막차=%s 50%%=%s 마지막=%s peak=%s(%.0f%%) 23:00=%.0f%% 00:00=%.0f%%' % (
                cid, d, m['units'], m['last_first'], m['half_time'], m['last_last'], m['peak_slot'],
                m['peak_slot_share'] * 100, m['share_at']['23:00'] * 100, m['share_at']['00:00'] * 100))


if __name__ == '__main__':
    main()
