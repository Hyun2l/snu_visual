"""지방 4개 도시(부산·대구·광주·대전) 도시철도 역별 첫차·막차 뽑기.

원본: KRIC 철도산업정보센터 "전체_도시철도운행정보" xlsx (수도권 막차를 뽑은 것과 같은 파일).
      data/raw/kric/ 에 두고 커밋하지 않는다.

    python3 pipeline/build_regional_last.py data/raw/kric/<파일>.xlsx

결과: data/extra/regional_last_trains.csv
  city, line, station, seq(노선 안 순서), direction(어느 종점 방면), day(평일/토요일/휴일),
  first, last(운행일 기준, 자정 넘으면 24:xx), last_min, last_dest(막차의 행선지),
  data_date(원본 기준일), source

- 시각은 그 역을 '출발'하는 시각. 출발 시각이 없으면 도착 시각을 쓴다.
- 열차의 마지막 정거장(종착)은 그 열차로 탈 수 없으므로 뺀다.
- 04:00 전 시각은 전날 운행일의 연장으로 보고 24시를 더한다.
- 원본에 없는 값은 만들지 않는다.
"""
import collections
import csv
import re
import sys

LINES = {
    'S2601': ('부산', '부산 1호선'),
    'S2602': ('부산', '부산 2호선'),
    'S2603': ('부산', '부산 3호선'),
    'L2604': ('부산', '부산 4호선'),
    'L48B1': ('부산', '부산김해경전철'),
    'S2701': ('대구', '대구 1호선'),
    'S2702': ('대구', '대구 2호선'),
    'S2703': ('대구', '대구 3호선'),
    'S2901': ('광주', '광주 1호선'),
    'S3001': ('대전', '대전 1호선'),
    'I26K6': ('부산', '동해선'),  # 코레일 광역전철 (부전~태화강). 서울도 코레일 노선을 넣었으니 맞춘다
}
# 노선별로 원본 요일을 다르게 읽는 곳: 동해선(코레일)은 '휴일' 표가 토요일에도 쓰인다
# (카카오맵 부전역 토요일 막차 22:58·23:19 = KRIC 휴일 값, 2026-12-14 확인)
# 대전 1호선도 원본에 토요일 표가 없고, 카카오맵 시청역 토요일 막차·배차(23:19, 23:31, 23:45, 23:59 …)가 KRIC 휴일 값과 같다
LINE_DAY = {'I26K6': {'휴일': ['토요일', '휴일']}, 'S3001': {'휴일': ['토요일', '휴일']}}
# 노선별 역 이름 바로잡기: 동해선 KRIC 시간표는 역 이름을 줄여 적었다
LINE_RENAME = {'I26K6': {'거제해': '거제해맞이', '부교대': '교대', '부산원': '부산원동', '신해운': '신해운대',
                         '오시리': '오시리아', '좌천': '좌천(동해선)'}}
DAY = {'평일': ['평일'], '토요일': ['토요일'], '공휴일': ['휴일'], '휴일': ['휴일'], '일요일': ['휴일'],
       '평일+토요일+공휴일': ['평일', '토요일', '휴일']}  # '명절'은 뺀다
DEPOT = {'옥동기지', '기지사업소'}  # 광주 차량기지: 손님이 타는 역이 아님
RENAME = {'명덕3': '명덕', '청라언덕3': '청라언덕'}  # 대구 3호선 환승역 표기
SOURCE = 'KRIC 철도산업정보센터 전체_도시철도운행정보'
OUT = 'data/extra/regional_last_trains.csv'

# 부산 1~4호선은 KRIC 원본이 2022-08 기준이라 오래됨 → 부산교통공사 공식 역별 시각표(2026-12-14 확인)로 바꾼다.
# 공식 사이트는 평일·토요일·일/공휴일 첫차·막차가 모든 역에서 같았다.
BUSAN = 'data/manual/busan_humetro_timetable_20261214.csv'
BUSAN_SRC = 'https://www.humetro.busan.kr/homepage/default/stationtime/page/list.do?menu_no=1001010301'
# 부산김해경전철도 KRIC 원본이 2022-04 기준 → 부산김해경전철 공식 '역사별 첫차/막차'(2026-12-09 수정본)로 바꾼다.
# 공식 표는 요일 구분이 없어서 평일·토요일·휴일에 같은 값을 넣는다. 막차 행선지는 종점(가야대/사상).
GIMHAE = 'data/manual/gimhae_bglrt_first_last_20261214.csv'
GIMHAE_SRC = 'https://www.bglrt.com/00014/00161/00364.web'
SAME = {'부산역': '부산', '경성대.부경대': '경성대·부경대', '국제금융.부산은행': '국제금융센터·부산은행'}  # KRIC 표기 → 부산교통공사 표기
# 마지막에 역 이름을 '도시광역철도 역사정보'(좌표 파일) 이름으로 맞춘다. 서울 규칙처럼 괄호 표기는 뗀 이름.
ALIAS = {
    '광주송정': '광주송정역', '금남4가': '금남로4가', '금남5가': '금남로5가', '양동': '양동시장',
    '컨벤션': '김대중컨벤션센터', '학동증심사': '학동증심사입구', '부산': '부산역',
    '경성대.부경대': '경성대·부경대', '국제금융.부산은행': '국제금융센터·부산은행',
}


def to_min(t):
    """'05:18', '05:18:30', time 객체 → 운행일 기준 분. 비었으면 None."""
    if t is None:
        return None
    if not isinstance(t, str):
        t = t.strftime('%H:%M:%S')
    if re.match(r'^\d*\.\d+$|^0$', t.strip()):  # 엑셀 시각(하루의 비율, 예: 0.2257)
        sec = round(float(t) * 86400)
        t = f'{sec // 3600:02d}:{sec % 3600 // 60:02d}'
    m = re.match(r'^\s*(\d{1,2}):(\d{2})', t)
    if not m:
        return None
    v = int(m[1]) * 60 + int(m[2])
    return v + 1440 if v < 240 else v


def fmt(v):
    return f'{v // 60:02d}:{v % 60:02d}'


def packed(s):
    """'001-노포+002-범어사' 또는 '015-05:36+016-05:37' → {번호: 값}."""
    out = {}
    if not s or s == 'None':
        return out
    for part in str(s).split('+'):
        k, _, v = part.partition('-')
        if k.strip():
            out[k.strip()] = v.strip()
    return out


def trips(rows):
    """원본 줄들 → (line_code, train, day, dest, [(역, 분)]) 목록."""
    per_stop = collections.defaultdict(list)  # 광주처럼 한 줄에 한 정거장인 형식
    for r in rows:
        code = r[1]
        if code not in LINES or r[6] not in DAY:
            continue
        st = packed(r[7]) if '+' in str(r[7]) or re.match(r'^\d{3}-', str(r[7])) else None
        if st is None:
            per_stop[(code, str(r[0]), r[6], r[4])].append((r[7], to_min(r[9]) or to_min(r[8])))
            continue
        arr, dep = packed(r[8]), packed(r[9])
        stops = []
        # 역 이름 칸에 번호가 빠졌어도 시각 칸에 있으면 이름 없이(None) 넣고, 나중에 채운다
        for k in sorted(set(st) | set(dep) | set(arr)):
            v = to_min(dep.get(k)) or to_min(arr.get(k))
            stops.append((st.get(k), v))
        ren = LINE_RENAME.get(code, {})
        stops = [(ren.get(n, n), v) for n, v in stops]
        for d in LINE_DAY.get(code, {}).get(r[6], DAY[r[6]]):
            yield code, str(r[0]), d, r[4], stops
    for (code, train, day, dest), stops in per_stop.items():
        stops.sort(key=lambda x: (x[1] is None, x[1]))
        ren = LINE_RENAME.get(code, {})
        stops = [(ren.get(n, n), v) for n, v in stops]
        for d in LINE_DAY.get(code, {}).get(day, DAY[day]):
            yield code, train, d, dest, stops


def fill(stops, order, names):
    """이름이 빠진 정거장: 앞뒤 역 사이 칸 수가 노선 순서와 딱 맞을 때만 그 순서대로 채운다.
    (예: 대구 3호선 칠곡경대병원행 원본에서 수성시장~청라언덕 6개 역 이름 칸만 비어 있음)
    맞지 않으면 그 정거장은 뺀다."""
    out = list(stops)
    i = 0
    while i < len(out):
        if out[i][0] is not None:
            i += 1
            continue
        j = i
        while j < len(out) and out[j][0] is None:
            j += 1
        a = out[i - 1][0] if i > 0 else None
        b = out[j][0] if j < len(out) else None
        if a in order and b in order and abs(order[b] - order[a]) - 1 == j - i:
            step = 1 if order[b] > order[a] else -1
            for k in range(i, j):
                out[k] = (names[order[a] + step * (k - i + 1)], out[k][1])
        i = j
    return [x for x in out if x[0] is not None]


def busan_official(out):
    """부산 1~4호선 줄을 공식 시각표 값으로 바꾼다. 노선 안 순서(seq)는 KRIC 순서를 그대로 쓴다."""
    try:
        rows = list(csv.DictReader(open(BUSAN, encoding='utf-8')))
    except FileNotFoundError:
        return out
    lines = {r['line'] for r in rows}
    seq = {}
    for r in out:
        if r[1] in lines:
            seq[(r[1], SAME.get(r[2], r[2]))] = r[3]
    kept = [r for r in out if r[1] not in lines]
    for r in rows:
        f, l = int(r['first_min']), int(r['last_min'])
        for day in ('평일', '토요일', '휴일'):
            kept.append(['부산', r['line'], r['station'], seq.get((r['line'], r['station']), ''),
                         r['direction'], day, fmt(f), fmt(l), l, r['last_dest'],
                         '2026-12-14', BUSAN_SRC])
    return kept


def gimhae_official(out):
    line = '부산김해경전철'
    try:
        rows = list(csv.DictReader(open(GIMHAE, encoding='utf-8')))
    except FileNotFoundError:
        return out
    seq = {r[2]: r[3] for r in out if r[1] == line}
    kept = [r for r in out if r[1] != line]
    for r in rows:
        for direction, dest, fk, lk in (('가야대 방면', '가야대', 'gaya_first', 'gaya_last'),
                                         ('사상 방면', '사상', 'sasang_first', 'sasang_last')):
            if not r[lk]:
                continue
            f, l = to_min(r[fk]), to_min(r[lk])
            for day in ('평일', '토요일', '휴일'):
                kept.append(['부산', line, r['station'], seq.get(r['station'], ''), direction, day,
                             fmt(f), fmt(l), l, dest, '2026-12-09', GIMHAE_SRC])
    return kept


DAEGYEONG = 'data/manual/daegyeong_kakao_last_20261214.csv'
DAEGYEONG_SRC = '카카오맵 역별 시간표 (2026-12-14 확인, 평일·토·휴일 같음)'
DAEGYEONG_ORDER = ['구미', '사곡', '북삼', '왜관', '서대구', '대구역', '동대구역', '경산']


def daegyeong(out):
    """대경선(코레일 광역철도, 구미~경산): KRIC 시간표에 없어서 카카오맵 역별 시간표에서 옮긴 막차.
    방향별 가장 늦은 막차만 표에 넣는다 (첫차는 모으지 않아 빈칸)."""
    try:
        rows = list(csv.DictReader(open(DAEGYEONG, encoding='utf-8')))
    except FileNotFoundError:
        return out
    best = {}
    for r in rows:
        k = (r['station'], r['direction'])
        t = to_min(r['last'])
        if k not in best or t > best[k][0]:
            best[k] = (t, r['dest'])
    for (st, d), (t, dest) in best.items():
        for day in ('평일', '토요일', '휴일'):
            out.append(['대구', '대경선', st, DAEGYEONG_ORDER.index(st) + 1, d, day, '', fmt(t), t, dest,
                        '2026-12-14', DAEGYEONG_SRC])
    return out


def main(path):
    from xlsx_lite import read_rows  # 표준 라이브러리만으로 xlsx 읽기
    rows = read_rows(path)
    next(rows)
    rows = [tuple(r) + ('',) * (13 - len(r)) for r in rows]
    run(rows)


def run(rows):
    date = {}
    for r in rows:
        if r[1] in LINES and r[1] not in date and r[12]:
            v = r[12]
            if isinstance(v, str) and re.match(r'^\d+(\.0+)?$', v):  # 엑셀 날짜 숫자
                import datetime
                v = datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(v)))
            date[r[1]] = str(v)[:10]
    seen = set()
    by_line = collections.defaultdict(list)
    for code, train, day, dest, stops in trips(rows):
        stops = [(RENAME.get(n, n), v) for n, v in stops if n not in DEPOT]
        key = (code, train, day, tuple(stops))
        if key in seen:  # 같은 열차가 두 번 적힌 줄
            continue
        seen.add(key)
        by_line[code].append((train, day, dest, stops))

    out = []
    for code, (city, line) in LINES.items():
        ts = by_line.get(code, [])
        if not ts:
            print('없음:', line)
            continue
        base = max((t[3] for t in ts if all(n for n, _ in t[3])), key=len)  # 가장 긴 운행의 정거장 순서
        order = {s: i for i, (s, _) in enumerate(base)}
        names = [n for n, _ in base]
        ts = [(a, b, c, fill(st, order, names)) for a, b, c, st in ts]
        ends = (base[0][0], base[-1][0])
        best = {}
        for train, day, dest, stops in ts:
            dest = stops[-1][0] if stops else dest  # 행선지 칸 대신 실제 마지막 정거장 (광주는 행선지 칸이 노선 끝으로 적혀 있음)
            idx = [order.get(s) for s, _ in stops]
            known = [i for i in idx if i is not None]
            if len(known) < 2:
                continue
            up = known[-1] < known[0]
            direction = f'{ends[0] if up else ends[1]} 방면'
            for s, v in stops[:-1]:  # 종착역은 탈 수 없음
                if v is None or s not in order:
                    continue
                k = (s, direction, day)
                f, l, ld = best.get(k, (v, v, dest))
                if v < f:
                    f = v
                if v >= l:
                    l, ld = v, dest
                best[k] = (f, l, ld)
        for (s, direction, day), (f, l, ld) in best.items():
            out.append([city, line, s, order[s] + 1, direction, day, fmt(f), fmt(l), l, ld,
                        date.get(code, ''), SOURCE])
    out = busan_official(out)
    out = gimhae_official(out)
    out = daegyeong(out)
    for r in out:
        r[2] = ALIAS.get(r[2], r[2])
        r[9] = ALIAS.get(r[9], r[9])
    dorder = {'평일': 0, '토요일': 1, '휴일': 2}
    out.sort(key=lambda r: (r[0], r[1], dorder[r[5]], r[4], int(r[3] or 0)))
    with open(OUT, 'w', newline='', encoding='utf-8-sig') as fp:
        w = csv.writer(fp)
        w.writerow(['city', 'line', 'station', 'seq', 'direction', 'day', 'first', 'last',
                     'last_min', 'last_dest', 'data_date', 'source'])
        w.writerows(out)
    print(OUT, len(out), '줄')


if __name__ == '__main__':
    main(sys.argv[1])
