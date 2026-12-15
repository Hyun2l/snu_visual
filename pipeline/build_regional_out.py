"""지방 4개 도시(부산·대구·광주·대전)를 서울과 같은 모양의 JSON으로 만든다.

    python3 pipeline/build_regional_out.py data/raw/kric/<KRIC 시간표>.xlsx

결과: data/out/regional/<도시>/ 아래에 서울(data/out/)과 같은 이름·같은 모양
  stations.json, lines.json, last_trains.json(평일), last_trains_saturday.json, last_trains_holiday.json
모양은 docs/data-contract.md 를 그대로 따른다. 다른 점만:
  - 노선 ID: "1"~"4" = 그 도시 1~4호선, "BGL" = 부산김해경전철
  - dir: "1" = lines.json stops 의 첫 역 쪽으로 가는 열차, "2" = 마지막 역 쪽
  - 역 ID 는 그 도시 안에서만 겹치지 않는다 (부산 '시청'과 서울 '시청'은 다른 파일)

입력 (모두 저장소 안, 원본 xlsx 만 data/raw):
  data/manual/regional_station_coords_kric_20260630.csv  역 위경도 (국가철도공단 도시광역철도 역사정보 20260630)
  data/manual/busan_humetro_lastdest_20261214.csv        부산 1~4호선 행선지별 막차 (부산교통공사 공식)
  data/manual/gimhae_bglrt_first_last_20261214.csv       부산김해경전철 첫차/막차 (공식)
  KRIC 시간표 xlsx                                       대구·광주·대전 행선지별 막차
"""
import collections
import csv
import json
import os
import re
import sys

import build_regional_last as base

CITY = {'부산': 'busan', '대구': 'daegu', '광주': 'gwangju', '대전': 'daejeon'}
LINE_ID = {
    '부산 1호선': '1', '부산 2호선': '2', '부산 3호선': '3', '부산 4호선': '4', '부산김해경전철': 'BGL',
    '대구 1호선': '1', '대구 2호선': '2', '대구 3호선': '3', '광주 1호선': '1', '대전 1호선': '1',
    '동해선': 'DH', '대경선': 'DG',
}
LINE_CITY = {'동해선': '부산', '대경선': '대구'}  # 이름이 도시로 시작하지 않는 노선
# 노선 색 (각 운영기관 노선도 색에 가깝게)
COLOR = {
    '부산 1호선': '#F06A00', '부산 2호선': '#81BF48', '부산 3호선': '#BB8C00', '부산 4호선': '#217DCB',
    '부산김해경전철': '#8652A1', '대구 1호선': '#D93F5C', '대구 2호선': '#00AA80', '대구 3호선': '#FFB100',
    '광주 1호선': '#009088', '대전 1호선': '#007448',
    '동해선': '#5AB0E0', '대경선': '#6B7B8C',  # 이 두 색은 노선도 색을 확인 못 해 임시로 고른 색
}
# 역사정보 파일의 코레일 역 이름('부전역')을 도시철도 쪽 이름에 맞춘다
COORD_NAME = {
    '동해선': {'좌천역': '좌천(동해선)'},  # 1호선 좌천과 이름만 같고 17km 떨어진 다른 역
    '대경선': {'대구역': '대구역', '동대구역': '동대구역'},  # 1호선과 같은 역 (이름 그대로)
}
# 역번호 순서가 실제 순서와 다른 노선: 시간표 순서를 쓴다 (동해선 부산원동 8015 는 안락과 재송 사이)
TIMETABLE_ORDER = {'동해선'}
ALIAS = base.ALIAS  # 시간표 쪽 역 이름 → 역사정보(좌표 파일) 쪽 이름
WEEK = {'평일': '1', '토요일': '2', '휴일': '3'}
OUT_FILE = {'1': 'last_trains.json', '2': 'last_trains_saturday.json', '3': 'last_trains_holiday.json'}


def norm(name):
    """괄호 표기를 떼고 줄바꿈·공백 정리 (서울 규칙과 같음)."""
    return re.sub(r'\s+', '', re.sub(r'\(.*?\)', '', name, flags=re.S))


def canon(name):
    return ALIAS.get(name, name)


def load_coords():
    rows = list(csv.DictReader(open('data/manual/regional_station_coords_kric_20260630.csv', encoding='utf-8')))
    by_line = collections.defaultdict(list)
    for r in rows:
        name = COORD_NAME.get(r['line'], {}).get(r['kric_name'])
        if name is None:
            name = norm(r['kric_name'])
            if r['line'] in LINE_CITY and name.endswith('역'):
                name = name[:-1]
        by_line[r['line']].append((r['station_no'], name, float(r['lat']), float(r['lon'])))
    for v in by_line.values():
        v.sort()  # 역번호 순서 = 노선 위 순서
    return by_line


def kric_last(rows):
    """대구·광주·대전: (노선, 역, 방면 종점, 요일, 행선지) → 가장 늦은 출발 분."""
    best = {}
    by_line = collections.defaultdict(list)
    seen = set()
    for code, train, day, dest, stops in base.trips(rows):
        city, line = base.LINES[code]
        if city == '부산' and line != '동해선':  # 부산 1~4호선·김해는 공식 사이트 값을 쓴다
            continue
        stops = [(base.RENAME.get(n, n), v) for n, v in stops if n not in base.DEPOT]
        key = (code, train, day, tuple(stops))
        if key in seen:
            continue
        seen.add(key)
        by_line[line].append((day, stops))
    orders = {}
    for line, ts in by_line.items():
        b = max((s for _, s in ts if all(n for n, _ in s)), key=len)
        order = {n: i for i, (n, _) in enumerate(b)}
        names = [n for n, _ in b]
        orders[line] = [canon(n) for n in names]
        for day, stops in ts:
            stops = base.fill(stops, order, names)
            known = [order[n] for n, _ in stops if n in order]
            if len(known) < 2:
                continue
            end = names[0] if known[-1] < known[0] else names[-1]
            dest = stops[-1][0]
            for n, v in stops[:-1]:
                if v is None:
                    continue
                k = (line, canon(n), canon(end), day, canon(dest))
                if v > best.get(k, -1):
                    best[k] = v
    return best, orders


def busan_last():
    best = {}
    for r in csv.DictReader(open('data/manual/busan_humetro_lastdest_20261214.csv', encoding='utf-8')):
        end = r['direction'].replace(' 방면', '')
        for day in WEEK:
            best[(r['line'], canon(r['station']), canon(end), day, canon(r['dest']))] = int(r['last_min'])
    for r in csv.DictReader(open(base.DAEGYEONG, encoding='utf-8')):
        end = r['direction'].replace(' 방면', '')
        for day in WEEK:
            k = ('대경선', r['station'], end, day, r['dest'])
            best[k] = max(best.get(k, 0), base.to_min(r['last']))
    for r in csv.DictReader(open(base.GIMHAE, encoding='utf-8')):
        for end, col in (('가야대', 'gaya_last'), ('사상', 'sasang_last')):
            if r[col]:
                for day in WEEK:
                    best[('부산김해경전철', r['station'], end, day, end)] = base.to_min(r[col])
    return best


def main(path):
    from xlsx_lite import read_rows
    rows = read_rows(path)
    next(rows)
    rows = [tuple(r) + ('',) * (13 - len(r)) for r in rows]
    coords = load_coords()
    last, orders = kric_last(rows)
    last.update(busan_last())
    for line in TIMETABLE_ORDER:
        pos = {n: i for i, n in enumerate(orders[line])}
        missing = [n for _, n, _, _ in coords[line] if n not in pos]
        if missing:
            sys.exit(f'{line}: 시간표 순서에 없는 역 {missing}')
        coords[line].sort(key=lambda x: pos[x[1]])

    for city, slug in CITY.items():
        lines_here = [l for l in LINE_ID if LINE_CITY.get(l, l).startswith(city)]
        stations, lines, trains = {}, [], collections.defaultdict(list)
        for line in lines_here:
            lid = LINE_ID[line]
            stops = [n for _, n, _, _ in coords[line]]
            lines.append({'id': lid, 'color': COLOR[line], 'loop': False, 'excluded': False, 'stops': stops})
            for no, n, la, lo in coords[line]:
                s = stations.setdefault(n, {'id': n, 'name': n, 'lat': round(la, 6), 'lon': round(lo, 6), 'lines': {}})
                s['lines'][lid] = no
        missing = set()
        for (line, st, end, day, dest), t in last.items():
            if line not in lines_here:
                continue
            if st not in stations:
                missing.add(st)
                continue
            lid = LINE_ID[line]
            stops = next(l['stops'] for l in lines if l['id'] == lid)
            d = '1' if end == stops[0] else '2' if end == stops[-1] else None
            if d is None:
                missing.add(f'방면?{end}')
                continue
            trains[WEEK[day]].append({'station': st, 'line': lid, 'code': stations[st]['lines'][lid],
                                      'week': WEEK[day], 'dir': d, 'dest': dest, 't': float(t)})
        if missing:
            sys.exit(f'{city}: 좌표/방면을 못 찾은 이름 {sorted(missing)}')
        out = f'data/out/regional/{slug}'
        os.makedirs(out, exist_ok=True)
        dump(f'{out}/stations.json', sorted(stations.values(), key=lambda s: s['id']))
        dump(f'{out}/lines.json', lines)
        for w, fn in OUT_FILE.items():
            # 행선지별 막차 중, 낮에 끊기는 짧은 구간 열차(예: 토요일 아침에만 학동증심사입구까지 가는 열차)는
            # 서울 계약의 막차 범위(t 1300~1600, 21:40~26:40)를 벗어난다. 같은 역·방향에 밤 막차가 따로 있으면 뺀다.
            late = {(r['line'], r['code'], r['dir']) for r in trains.get(w, []) if r['t'] >= 1300}
            dropped = [r for r in trains.get(w, []) if r['t'] < 1300 and (r['line'], r['code'], r['dir']) in late]
            alone = [r for r in trains.get(w, []) if r['t'] < 1300 and (r['line'], r['code'], r['dir']) not in late]
            if alone:
                sys.exit(f'{city} {fn}: 밤 막차가 없는 역·방향 {[(r["station"], r["dest"], r["t"]) for r in alone][:5]}')
            trains[w] = [r for r in trains.get(w, []) if r not in dropped]
            rows_w = sorted(trains.get(w, []), key=lambda r: (r['line'], r['code'], r['dir'], -r['t']))
            if rows_w:
                dump(f'{out}/{fn}', rows_w)
        print(city, f'역 {len(stations)}', f'노선 {len(lines)}',
              ' '.join(f'{OUT_FILE[w]}:{len(trains.get(w, []))}' for w in OUT_FILE))


def dump(p, obj):
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1])
