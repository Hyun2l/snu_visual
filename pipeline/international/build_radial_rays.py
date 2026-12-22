"""원형 막차 지도(makcha-web/radial)용 '막차 한 편 = 선 하나' 자료 만들기.

도쿄 원본 지도처럼, 선 하나는 "도심에서 출발해 바깥으로 가는 막차 한 편"입니다.
  - 안쪽 끝: 그 막차가 지나는 역 중 도심에 가장 가까운 역, 그 역의 막차 시각
  - 바깥 끝: 같은 막차 무리 중 도심에서 가장 먼 역, 그 역의 막차 시각
  - 각도: 도심에서 바깥 끝 역을 바라본 방향(북쪽 = 위)

'같은 막차 무리'는 (노선, 방향, 행선지)가 같은 역들입니다. 행선지가 역마다
기록된 도시(서울·런던·뉴욕)는 그 값을, 없는 도시(도쿄·파리)는 방향만 씁니다.
도심 쪽으로 들어오는 막차(바깥 끝이 안쪽 끝보다 가깝거나 시각이 앞서는 것)는
뺍니다. 막지노선 주제가 "도심에서 집에 가는 막차"이기 때문입니다.

입력 (모두 저장소 안 파일. 파리만 로컬 원본 하나가 더 필요):
  data/out/last_trains*.json, data/out/stations.json        서울 1~8호선
  data/extra/line9/*.json                                   서울 9호선 (KRIC)
  data/raw/kric/korail_*.xlsx, stations_*.xlsx (gitignore)  서울 코레일 수도권 노선 (KRIC 운행정보·역 좌표)
  data/raw/kric/arex_*.xlsx, sinbundang_*.xlsx (gitignore)   서울 공항철도·신분당선 (KRIC 운행정보)
  data/international/*_last_departures_*.json.gz            해외 네 도시 막차
  data/international/metro.json                             런던·뉴욕 좌표·색
  data/raw/international/toei_train_gtfs.zip (gitignore)    도쿄 도에이 지하철 GTFS (열차별, CC BY 4.0)
  data/raw/international/odpt/ (gitignore)                  도쿄메트로 열차 시간표·역 (ODPT, 원본은 재배포 안 함)
  data/raw/international/odpt/TWR-Train-GTFS.zip (gitignore) 도쿄 린카이선 GTFS (ODPT, 없으면 빼고 만듦)
  data/raw/international/odpt/MIR-Train-GTFS.zip (gitignore) 도쿄 쓰쿠바 익스프레스 GTFS (ODPT, 없으면 빼고 만듦)
  data/raw/international/odpt/Yurikamome-StationTimetable.json (gitignore) 도쿄 유리카모메 역 시간표 (ODPT, 없으면 빼고 만듦)
  data/raw/international/idfm_gtfs.zip (gitignore)          파리 좌표·색
출력:
  data/international/radial_rays.json

실행:  python3 pipeline/international/build_radial_rays.py
       python3 pipeline/international/build_radial_rays.py tokyo   ← 도쿄만 다시 만들고 다른 도시는 지금 파일 그대로 둠
표준 라이브러리만 씁니다.
"""
import csv
import glob
import gzip
import io
import json
import math
import os
import sys
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
INTL = os.path.join(ROOT, 'data', 'international')
OUT = os.path.join(INTL, 'radial_rays.json')

# 도심 기준점 (radial.js 의 CITIES 와 같은 값이어야 합니다)
CENTERS = {
    'seoul': (37.5663, 126.9779),   # 서울시청
    'tokyo': (35.6812, 139.7671),   # 도쿄역
    'nyc': (40.758, -73.9855),      # 타임스스퀘어
    'london': (51.508, -0.1247),    # 채링크로스
    'paris': (48.8534, 2.3488),     # 노트르담
}
DAYS = ['weekday', 'saturday', 'sunday']
MIN_STOPS = 3        # 역이 이보다 적은 무리는 버림 (짧은 회차 열차)
MIN_OUT_KM = 1.5     # 바깥 끝이 안쪽 끝보다 이만큼은 더 멀어야 '나가는 막차'
# 도심 밖을 옆으로 지나는 노선만 예외: 린카이선은 도쿄역에서 5~8km 떨어진 바다 쪽을 돌아서,
# 신키바 방향(東雲 5.6km → 新木場 6.6km)도 집에 가는 막차인데 1.5km 규칙에 걸려 빠졌다.
MIN_OUT_KM_LINE = {'りんかい線': 0.5}
EARLIEST = 600       # 10:00 보다 이른 '막차 시각'은 원본 오류(첫차가 잘못 잡힘)로 보고 버림


def hms(s):
    """'25:01:00' → 1501 (분). 자정 넘은 시각은 24시 이상 그대로."""
    h, m, *_ = s.split(':')
    return int(h) * 60 + int(m)


def geo(c, lat, lon):
    """도심 c 에서 (lat, lon) 까지 거리(km)와 방위각(라디안, 북=0, 시계방향)."""
    la0, lo0 = c
    x = (lon - lo0) * 111.32 * math.cos(math.radians(la0))
    y = (lat - la0) * 110.57
    return math.hypot(x, y), math.atan2(x, y)


def load_gz(prefix):
    p = sorted(glob.glob(os.path.join(INTL, prefix + '_last_departures_*.json.gz')))[-1]
    with gzip.open(p, 'rt', encoding='utf-8') as f:
        d = json.load(f)
    return d.get('routes') or d.get('route_samples')


def xy_of(st):
    dist, ang = st[0], st[1]
    return dist * math.sin(ang), dist * math.cos(ang)


def arms(st):
    """도심에 가장 가까운 역을 기준으로 한 무리의 역들을 두 갈래(팔)로 나눈다. 기준역에서 가장 먼 역 쪽이 한 갈래, 나머지가 다른 갈래."""
    inner = min(st, key=lambda s: s[0])
    ix, iy = xy_of(inner)
    far = max(st, key=lambda s: math.hypot(xy_of(s)[0] - ix, xy_of(s)[1] - iy))
    fx, fy = xy_of(far)[0] - ix, xy_of(far)[1] - iy
    a, b = [inner], [inner]
    for s in st:
        if s is inner:
            continue
        x, y = xy_of(s)
        (a if (x - ix) * fx + (y - iy) * fy >= 0 else b).append(s)
    return [a, b]


def make_rays(city, recs, dest_xy=None):
    """recs: [(line, dir, dest, name, lat, lon, t)] 한 요일치 → 선 목록.
    dest_xy: 행선지 역 좌표 {이름: (lat, lon)} — 있으면 행선지가 바깥 끝보다
    도심에 가까운 막차(도심 쪽으로 돌아오는 짧은 막차)를 뺍니다."""
    c = CENTERS[city]
    dest_xy = dest_xy or {}
    groups = {}
    for line, dr, dest, name, lat, lon, t in recs:
        dist, ang = geo(c, lat, lon)
        g = groups.setdefault((line, dr, dest), {})
        # 같은 역이 여러 번 나오면 가장 늦은 시각 하나만
        if name not in g or t > g[name][2]:
            g[name] = (dist, ang, t, name)
    rays = []
    for (line, dr, dest), g in groups.items():
        st = list(g.values())
        if len(st) < MIN_STOPS:
            continue
        # 도심을 지나 양쪽으로 뻗는 노선이 많아 늘 두 갈래로 나눠 보고,
        # 시각이 바깥으로 갈수록 늦어지는 갈래(=나가는 쪽)만 남깁니다.
        for arm in arms(st):
            if len(arm) < MIN_STOPS:
                continue
            inner = min(arm, key=lambda s: s[0])
            outer = max(arm, key=lambda s: s[0])
            if outer[0] < inner[0] + MIN_OUT_KM or outer[2] < inner[2]:
                continue
            if dest in dest_xy and geo(c, *dest_xy[dest])[0] < outer[0] - 0.5:
                continue
            rays.append({
                'line': line, 'dest': dest or outer[3],
                'from': inner[3], 'to': outer[3],
                'tin': inner[2], 'tout': outer[2],
                'a': round(outer[1], 4), 'km': round(outer[0], 1),
            })
    # 같은 노선·같은 행선지가 방향 코드만 달리 두 번 나오면 하나만 (안쪽 시각이 늦은 쪽)
    best = {}
    for r in rays:
        k = (r['line'], r['dest'])
        if k not in best or r['tin'] > best[k]['tin']:
            best[k] = r
    return sorted(best.values(), key=lambda r: r['a'])


def seoul():
    # 1~8호선 = data/out (리드 폴더), 9호선 = data/extra/line9 (KRIC 파일, build_line9_kric.py)
    dirs = [os.path.join(ROOT, 'data', 'out'), os.path.join(ROOT, 'data', 'extra', 'line9')]
    dirs = [d for d in dirs if os.path.exists(os.path.join(d, 'stations.json'))]
    st = {}
    for d in dirs:
        for s in json.load(open(os.path.join(d, 'stations.json'), encoding='utf-8')):
            st.setdefault(s['name'], s)
    files = ['last_trains.json', 'last_trains_saturday.json', 'last_trains_holiday.json']
    days, miss = [], set()
    for fn in files:
        recs = []
        rows = [r for d in dirs for r in json.load(open(os.path.join(d, fn), encoding='utf-8'))]
        for r in rows:
            s = st.get(r['station'])
            if not s:
                miss.add(r['station'])
                continue
            recs.append((r['line'], r['dir'], r['dest'], r['station'], s['lat'], s['lon'], int(r['t'])))
        days.append(make_rays('seoul', recs, {n: (s['lat'], s['lon']) for n, s in st.items()}))
    if miss:
        print('  서울 좌표 없는 역(제외):', len(miss))
    # 코레일 수도권 노선: 경의중앙선·수인분당선·서해선·경춘선·경강선은 새로, 1·3·4호선은 코레일 구간까지 이어 그린다.
    kr = korail_rays(korail_trips() + combined_trips())
    if not any(kr):
        return {'lines': {}, 'days': days, 'h24': [[], [], []]}
    for d, rays in enumerate(days):
        k = kr[d]
        merged = []
        for r in rays:
            # 1·3·4호선: 같은 행선지의 코레일 열차가 도심 근처(안쪽 끝이 비슷)에서 출발하면 그쪽이 더 멀리까지 그린다
            kk = k.get((r['line'], r['dest']))
            if kk and kk['km'] > r['km'] and kk['kin'] <= 6:
                continue
            merged.append(r)
        have = {(r['line'], r['dest']) for r in merged}
        for key, kk in k.items():
            if key in have:
                continue
            if key[0] in ('1', '3', '4') and kk['kin'] > 6:
                continue   # 서울 시내에서 출발하지 않는 1·3·4호선 구간 열차는 서울교통공사 자료 선으로 충분
            merged.append({x: v for x, v in kk.items() if x != 'kin'})
        days[d] = sorted(merged, key=lambda r: r['a'])
    lines = {lid: c for lid, (_, c, _) in SEOUL_EXTRA.items()}
    return {'lines': lines, 'names': {lid: n for lid, (n, _, _) in SEOUL_EXTRA.items()},
            'badges': {lid: b for lid, (_, _, b) in SEOUL_EXTRA.items()}, 'days': days, 'h24': [[], [], []]}


# ---- 서울: 코레일 수도권 노선 (KRIC 도시광역철도 운행정보, 로컬 원본) ----------------------
KORAIL_XLSX = os.path.join(ROOT, 'data', 'raw', 'kric', 'korail_20260531.xlsx')       # 한 줄 = 열차 한 편의 한 역
KRIC_STATIONS = os.path.join(ROOT, 'data', 'raw', 'kric', 'stations_20260701.xlsx')   # 전국 도시광역철도 역 (위도·경도)
# 원본 노선명 → (우리 노선 id, 역 좌표를 찾을 노선명들). 1·3·4호선은 서울교통공사 구간과 이어지는 코레일 구간.
KORAIL_LINES = {
    '경인선': ('1', ['1호선']), '경부선': ('1', ['1호선']), '안산과천선': ('4', ['4호선']), '일산선': ('3', ['3호선']),
    '경의중앙선': ('KJ', ['경의중앙선']), '수인분당선': ('SB', ['수인분당선', '분당선', '수인선']),
    '서해선': ('WS', ['서해선']), '경춘선': ('GC', ['경춘선']), '경강선': ('GG', ['경강선']),
}
# 새로 들어오는 노선의 이름·색 (js/geo.js 의 GEO.meta 와 같은 값) + 배지 글자
SEOUL_EXTRA = {'KJ': ('경의중앙선', '#77C4A3', '경의'), 'SB': ('수인분당선', '#F5A200', '수인'),
               'WS': ('서해선', '#8FC31F', '서해'), 'GC': ('경춘선', '#0C8E72', '경춘'), 'GG': ('경강선', '#003DA5', '경강'),
               'AR': ('공항철도', '#0090D2', '공항'), 'DX': ('신분당선', '#D4003B', '신분')}
# 원본 시간표의 줄인 역 이름 → 정식 이름 (앞 글자로 하나로 정해지지 않는 것만)
KORAIL_ALIAS = {
    '1동대': '동대문', '4동대': '동대문', '1종로': '종로3가', '3종로': '종로3가', '종로5': '종로5가', '3을지': '을지로3가',
    '4서울': '서울역', '서울': '서울역', '지하서': '서울역', '1지청': '청량리', '4동운': '동대문역사문화공원',
    '강남구': '강남구청', '효창공': '효창공원앞', '경광주': '경기광주', '과천청': '정부과천청사', '당고개': '불암산',
    '도예촌': '신둔도예촌', '동두중': '동두천중앙', '디엠시': '디지털미디어시티', '로데오': '압구정로데오',
    '별가람': '별내별가람', '세종릉': '세종대왕릉', '시흥청': '시흥시청', '신김포': '김포공항', '쌍용나': '쌍용',
    '평지제': '평택지제', '평촌동': '평촌', '항공대': '한국항공대', '구룡역': '구룡',
}


def _clean_st(n):
    """'초지(신안산대학교)' → '초지', '양평역' → '양평' (단 '서울역'은 그대로)."""
    import re
    n = re.sub(r'\(.*?\)', '', n).replace(' ', '').strip()
    return n[:-1] if n.endswith('역') and len(n) > 2 and n != '서울역' else n


_FINDER = None


def kric_finder():
    """KRIC 전국 역사정보(위도·경도)로 '줄인 역 이름 + 노선' → (정식 이름, lat, lon) 을 찾는 함수. 원본이 없으면 None."""
    global _FINDER
    if _FINDER or not os.path.exists(KRIC_STATIONS):
        return _FINDER
    import re
    import sys
    sys.path.insert(0, os.path.join(ROOT, 'pipeline'))
    from xlsx_lite import read_rows
    # 역 좌표: (노선명, 이름) 과 이름만 두 가지로 찾는다. 위도·경도가 뒤바뀐 줄은 바로잡고, 수도권 밖은 버린다.
    by_line, by_name = {}, {}
    for r in list(read_rows(KRIC_STATIONS))[1:]:
        if len(r) < 20 or not r[18] or not r[19]:
            continue
        try:
            lon, lat = float(r[18]), float(r[19])
        except ValueError:
            continue
        if lon < 90:
            lat, lon = lon, lat
        if lat > 1000:                      # '37650709' 처럼 소수점이 빠진 값
            lat /= 1e6
        if not (36.7 < lat < 38.3 and 126.3 < lon < 128.0):
            continue
        nm = _clean_st(r[4])
        by_line.setdefault((r[1], nm), (lat, lon))
        by_name.setdefault(nm, (lat, lon))
    # 원본 좌표가 틀린 역 바로잡기 (신분당선 판교·동천이 수원 쪽으로 찍혀 있음. 판교는 경강선 판교와 같은 값)
    by_line[('신분당선', '판교')] = by_line.get(('경강선', '판교'), (37.394798, 127.111135))
    by_line[('신분당선', '동천')] = (37.337876, 127.102527)

    def find(abbr, lines):
        """줄인 이름 → (정식 이름, lat, lon) 또는 None. 같은 노선 역을 먼저 본다 (양평: 5호선 ≠ 경의중앙선)."""
        n = KORAIL_ALIAS.get(abbr, _clean_st(abbr))
        cands = [n, re.sub(r'^\d', '', n), re.sub(r'\d$', '', re.sub(r'^\d', '', n))]
        cands += [c[1:] for c in cands if c.startswith('신') and len(c) > 2]   # 신수원 → 수원 (다른 노선과 같은 이름)
        for pool in ([(nm, p) for (ln, nm), p in by_line.items() if ln in lines], list(by_name.items())):
            names = dict(pool)
            for c in cands:
                if c in names:
                    return (c, *names[c])
            for c in cands:
                hit = [k for k in names if k.startswith(c)]
                if len(hit) == 1:
                    return (hit[0], *names[hit[0]])
        return None
    _FINDER = find
    return find


def korail_trips():
    """코레일 원본 → [(노선 id, 요일번호들, 행선지, [(역, lat, lon, 분)...])]. 원본이 없으면 []."""
    find = kric_finder()
    if not (os.path.exists(KORAIL_XLSX) and find):
        return []
    import sys
    sys.path.insert(0, os.path.join(ROOT, 'pipeline'))
    from xlsx_lite import read_rows

    def mins(v):
        f = float(v)
        m = round(f * 1440) % 1440
        return m + 1440 if m < 240 else m   # 04시 전은 전날 운행일

    rows = list(read_rows(KORAIL_XLSX))
    head = next(i for i, r in enumerate(rows) if r and r[0] == '열차번호')
    trips, cache, miss = {}, {}, set()
    for r in rows[head + 1:]:
        if len(r) < 10 or not r[0] or r[0] == '열차번호' or r[2] not in KORAIL_LINES:
            continue
        lid, lines = KORAIL_LINES[r[2]]
        key = (r[2], r[0], r[6])
        if (r[7], lid) not in cache:
            cache[(r[7], lid)] = find(r[7], lines)
        hit = cache[(r[7], lid)]
        t = r[9] or r[8]
        if not hit or not t:
            miss.add(r[7]) if not hit else None
            continue
        if key not in trips:
            d = find(r[4], lines)
            trips[key] = (lid, [0] if r[6] == '평일' else [1, 2], d[0] if d else r[4], [])
        trips[key][3].append((hit[0], hit[1], hit[2], mins(t)))
    print(f'  코레일 열차 {len(trips)}편, 좌표 못 찾은 역 {len(miss)}개 (대구·경북 구간 등 제외): {sorted(miss)[:20]}')
    return list(trips.values())


# 공항철도·신분당선: 한 줄 = 열차 한 편, 역·시각이 한 칸에 '+' 로 이어진 KRIC 운행정보 (9호선과 같은 꼴)
KRIC_COMBINED = [
    # (파일, 노선 id, 좌표 찾을 노선명, 원본 요일 → 요일번호들)
    ('arex_20251231.xlsx', 'AR', ['공항철도선'], {'평일': [0], '휴일': [1, 2]}),
    ('sinbundang_20260930.xlsx', 'DX', ['신분당선'], {'평일': [0], '토요일': [1], '공휴일': [2]}),
]


def combined_trips():
    find = kric_finder()
    if not find:
        return []
    import re
    import sys
    sys.path.insert(0, os.path.join(ROOT, 'pipeline'))
    from xlsx_lite import read_rows
    out = []
    for fn, lid, lines, daymap in KRIC_COMBINED:
        path = os.path.join(ROOT, 'data', 'raw', 'kric', fn)
        if not os.path.exists(path):
            continue
        rows = list(read_rows(path))
        head = next(i for i, r in enumerate(rows) if r and r[0] == '열차번호')
        n = 0
        for r in rows[head + 1:]:
            if len(r) < 10 or not r[0] or r[6] not in daymap:
                continue
            codes = [p.split('-', 1) for p in str(r[7]).split('+') if '-' in p]   # '001-서울' / 'D19-광교'
            name = {c: nm for c, nm in codes}

            def times(cell):  # 'D19-10:17+D18-10:20' 또는 '001+06:00+002+06:45'
                toks = str(cell).split('+')
                if all('-' in t for t in toks if t):
                    return dict(t.split('-', 1) for t in toks if '-' in t)
                return dict(zip(toks[0::2], toks[1::2]))
            dep, arr = times(r[9]), times(r[8])
            stops = []
            for c, nm in codes:
                t = (dep.get(c) or '').strip()
                if not re.match(r'^\d{1,2}:\d{2}', t):
                    t = (arr.get(c) or '').strip()
                if not re.match(r'^\d{1,2}:\d{2}', t):
                    continue
                hit = find(nm, lines)
                if not hit:
                    continue
                h, m = (int(x) for x in t.split(':')[:2])
                stops.append((hit[0], hit[1], hit[2], (h + 24 if h < 4 else h) * 60 + m))
            d = find(r[4], lines)
            out.append((lid, daymap[r[6]], d[0] if d else _clean_st(r[4]), stops))
            n += 1
        print(f'  {fn}: 열차 {n}편')
    return out


def korail_rays(trips):
    """trip_rays 와 같지만, (노선, 행선지)마다 '도심에 가장 가까이 오는 열차들' 중에서만 막차를 고른다.
    (중간 역에서 출발하는 짧은 열차가 더 늦다고 막차로 잡히지 않게)"""
    c = CENTERS['seoul']
    cand = [{}, {}, {}]
    for line, dlist, dest, stops in trips:
        pts = [(geo(c, la, lo), nm, t) for nm, la, lo, t in stops]
        if len(pts) < MIN_STOPS:
            continue
        i = min(range(len(pts)), key=lambda k: pts[k][0][0])
        o = max(pts[i:], key=lambda p: p[0][0])
        (din, _), nin, tin = pts[i]
        (dout, aout), nout, tout = o
        if dout < din + MIN_OUT_KM or tin < EARLIEST or tout < tin:
            continue
        ray = {'line': line, 'dest': dest, 'from': nin, 'to': nout, 'tin': tin, 'tout': tout,
               'a': round(aout, 4), 'km': round(dout, 1), 'kin': round(din, 1)}
        for d in dlist:
            cand[d].setdefault((line, dest), []).append(ray)
    days = []
    for x in cand:
        out = {}
        for k, rs in x.items():
            near = min(r['kin'] for r in rs)
            out[k] = max((r for r in rs if r['kin'] <= near + 1.0), key=lambda r: r['tin'])
        days.append(out)
    return days


def clean(name):
    """런던 역 이름 끝의 ' Station' 같은 꼬리를 떼어 짧게."""
    for suf in (' Underground Station', ' DLR Station', ' Station'):
        if name.endswith(suf):
            return name[:-len(suf)]
    return name


def all_night_rays(cid, allnight):
    """밤새 다니는 노선: 노선의 양 끝(도심에서 먼 두 역) 방향으로 '24시간' 선을 긋는다."""
    c = CENTERS[cid]
    pts = {}
    for line, stops in allnight:
        for lat, lon, name in stops:
            pts.setdefault(line, {})[name] = geo(c, lat, lon)
    out = []
    for line, st in sorted(pts.items()):
        if len(st) < MIN_STOPS:
            continue
        a = max(st.items(), key=lambda kv: kv[1][0])           # 도심에서 가장 먼 끝
        ax, ay = a[1][0] * math.sin(a[1][1]), a[1][0] * math.cos(a[1][1])
        b = max(st.items(), key=lambda kv: math.hypot(kv[1][0] * math.sin(kv[1][1]) - ax,
                                                       kv[1][0] * math.cos(kv[1][1]) - ay))
        for name, (dist, ang) in (a, b):
            if dist >= 3:
                out.append({'line': line, 'dest': name, 'a': round(ang, 4), 'km': round(dist, 1)})
    return sorted(out, key=lambda r: r['a'])


def metro_city(cid):
    m = json.load(open(os.path.join(INTL, 'metro.json'), encoding='utf-8'))
    for c in m['cities']:
        if c['id'] == cid:
            return c
    return None


def world(cid, prefix, coord_of, dest_of, mode_ok, lines):
    """해외 공통: 막차 원본에서 (노선, 방향, 행선지, 역, 좌표, 시각)을 뽑아 선을 만든다."""
    R = [r for r in load_gz(prefix) if mode_ok(r.get('mode'))]
    days, h24 = [], []
    for day in DAYS:
        recs, allnight = [], []
        for r in R:
            line = r['route']
            if line not in lines:
                continue
            for s in r['samples']:
                if s['day_type'] != day:
                    continue
                if s.get('all_night_service'):
                    allnight.append((line, [coord_of(p) + (clean(p['stop_name']),) for p in s['stops'] if coord_of(p)]))
                    continue
                for p in s['stops']:
                    xy = coord_of(p)
                    if not xy or hms(p['last_departure']) < EARLIEST:
                        continue
                    dr = p.get('direction', p.get('direction_id'))
                    recs.append((line, dr, dest_of(p, s, dr), clean(p['stop_name']), xy[0], xy[1], hms(p['last_departure'])))
        days.append(make_rays(cid, recs))
        h24.append(all_night_rays(cid, allnight))
    return {'lines': lines, 'days': days, 'h24': h24}


def london():
    c = metro_city('london')
    xy = {s['id']: (s['lat'], s['lon']) for s in c['stations']}
    lines = {l['name']: l['color'] for l in c['lines']}

    def coord(p):  # 9400ZZLUACT1 → 940GZZLUACT
        return xy.get('940GZZ' + p['stop_id'][6:-1])

    def dest(p, s, dr):
        return clean(p.get('last_trip_destination') or '')
    return world('london', 'london_tfl_metro', coord, dest, lambda m: True, lines)


def nyc():
    c = metro_city('nyc')
    xy = {s['id']: (s['lat'], s['lon']) for s in c['stations']}
    lines = {l['name']: l['color'] for l in c['lines']}
    return world('nyc', 'nyc_mta_subway', lambda p: xy.get(p.get('parent_station')),
                 lambda p, s, dr: p.get('last_trip_headsign') or '', lambda m: m == 'subway', lines)


def trip_rays(cid, trips):
    """열차 한 편씩 있는 자료(도쿄)용: trips = [(노선, 요일번호들, 행선지, [(역, lat, lon, 분)...순서대로])].
    열차마다 도심에 가장 가까운 역 = 안쪽 끝, 그 뒤 정차역 중 가장 먼 역 = 바깥 끝.
    (노선, 행선지)마다 안쪽 끝 출발이 가장 늦은 열차 = 그 행선지의 막차."""
    c = CENTERS[cid]
    days = [{}, {}, {}]
    for line, dlist, dest, stops in trips:
        pts = [(geo(c, la, lo), nm, t) for nm, la, lo, t in stops]
        if len(pts) < MIN_STOPS:
            continue
        i = min(range(len(pts)), key=lambda k: pts[k][0][0])
        after = pts[i:]
        o = max(after, key=lambda p: p[0][0])
        (din, _), nin, tin = pts[i]
        (dout, aout), nout, tout = o
        if dout < din + MIN_OUT_KM_LINE.get(line, MIN_OUT_KM) or tin < EARLIEST:
            continue
        ray = {'line': line, 'dest': dest or nout, 'from': nin, 'to': nout, 'tin': tin, 'tout': tout,
               'a': round(aout, 4), 'km': round(dout, 1)}
        for d in dlist:
            k = (line, ray['dest'])
            if k not in days[d] or tin > days[d][k]['tin']:
                days[d][k] = ray
    return [sorted(x.values(), key=lambda r: r['a']) for x in days]


def tokyo():
    """도에이 지하철 GTFS(열차별, 행선지 있음) + 도쿄메트로 ODPT 열차 시간표. 둘 다 로컬 원본(커밋 안 함).
    없으면 예전 방식(도에이 막차 표, 방향별)으로."""
    raw = os.path.join(ROOT, 'data', 'raw', 'international')
    zp, tm = os.path.join(raw, 'toei_train_gtfs.zip'), os.path.join(raw, 'odpt', 'tokyometro_train_timetable.json')
    if not (os.path.exists(zp) and os.path.exists(tm)):
        return tokyo_old()
    trips, lines, badges = [], {}, {}

    def m(hms):  # '24:15:00' / '00:15' → 분 (04시 전은 다음날)
        h, mm = (int(x) for x in hms.split(':')[:2])
        return (h + 24 if h < 4 else h) * 60 + mm

    # 1) 도에이 GTFS
    z = zipfile.ZipFile(zp)
    rd = lambda f: list(csv.DictReader(io.TextIOWrapper(z.open(f), encoding='utf-8-sig')))
    stops = {r['stop_id']: r for r in rd('stops.txt')}
    routes = {r['route_id']: r for r in rd('routes.txt')}
    TOEI = {'浅草線': 'A', '三田線': 'I', '新宿線': 'S', '大江戸線': 'E'}
    for r in routes.values():
        if r['route_type'] == '0':
            continue
        lines[r['route_long_name']] = '#' + r['route_color'].upper()
        badges[r['route_long_name']] = TOEI.get(r['route_long_name'], '')
    svc = {}
    for r in rd('calendar.txt'):
        svc[r['service_id']] = [i for i, k in enumerate(('monday', 'saturday', 'sunday')) if r[k] == '1']
    st = {}
    for r in rd('stop_times.txt'):
        st.setdefault(r['trip_id'], []).append(r)
    for t in rd('trips.txt'):
        if routes[t['route_id']]['route_type'] == '0':  # 노면전차(도덴 아라카와선)는 지하철이 아니라 뺌
            continue
        seq = sorted(st.get(t['trip_id'], []), key=lambda r: int(r['stop_sequence']))
        pts = [(stops[r['stop_id']]['stop_name'], float(stops[r['stop_id']]['stop_lat']), float(stops[r['stop_id']]['stop_lon']),
                m(r['departure_time'] or r['arrival_time'])) for r in seq
               if r['stop_id'] in stops and (r['departure_time'] or r['arrival_time'])]  # 시각 빈 칸(통과)은 뺌
        trips.append((routes[t['route_id']]['route_long_name'], svc.get(t['service_id'], []), t['trip_headsign'], pts))
    n_toei = len(trips)

    # 2) 도쿄메트로 ODPT (역 이름·좌표는 ODPT 역 목록, 다른 회사 행선지 이름도 거기서)
    names, xy = {}, {}
    for f in glob.glob(os.path.join(raw, 'odpt', 'station_*.json')):
        for s in json.load(open(f, encoding='utf-8')):
            names[s['owl:sameAs']] = s.get('dc:title') or s['owl:sameAs'].split('.')[-1]
            if s.get('geo:lat'):
                xy[s['owl:sameAs']] = (s['geo:lat'], s['geo:long'])
    rw = {r['owl:sameAs']: r for r in json.load(open(os.path.join(raw, 'odpt', 'railway_TokyoMetro.json'), encoding='utf-8'))}
    for r in rw.values():
        lines[r['dc:title']] = r['odpt:color'].upper()
        badges[r['dc:title']] = r.get('odpt:lineCode', '')
    CAL = {'odpt.Calendar:Weekday': [0], 'odpt.Calendar:SaturdayHoliday': [1, 2],
           'odpt.Calendar:Saturday': [1], 'odpt.Calendar:Holiday': [2]}
    for x in json.load(open(tm, encoding='utf-8')):
        line = rw[x['odpt:railway']]['dc:title']
        pts = []
        for o in x['odpt:trainTimetableObject']:
            sid = o.get('odpt:departureStation') or o.get('odpt:arrivalStation')
            tt = o.get('odpt:departureTime') or o.get('odpt:arrivalTime')
            if sid in xy and tt:
                pts.append((names[sid], xy[sid][0], xy[sid][1], m(tt)))
        dest = names.get((x.get('odpt:destinationStation') or [''])[0], '')
        trips.append((line, CAL.get(x['odpt:calendar'], []), dest, pts))
    n_metro = len(trips) - n_toei

    # 3) 지하철처럼 타는 그 밖의 노선 GTFS (ODPT, 원본이 있을 때만)
    #    린카이선: 오다이바를 지남. 노선 색은 자료 값.
    #    쓰쿠바 익스프레스: 아키하바라 출발, 도심 구간 지하. 자료에 색이 없어 회사 CI 색(DIC255 = C100 M70 K30)을 씀.
    EXTRA = [('TWR-Train-GTFS.zip', 'R', None), ('MIR-Train-GTFS.zip', 'TX', '#0036B3')]
    n_extra = {}
    for fname, code, color in EXTRA:
        path = os.path.join(raw, 'odpt', fname)
        if not os.path.exists(path):
            continue
        z = zipfile.ZipFile(path)
        stops = {r['stop_id']: r for r in rd('stops.txt')}
        routes = {r['route_id']: r for r in rd('routes.txt')}
        for r in routes.values():
            lines[r['route_long_name']] = color or '#' + r['route_color'].upper()
            badges[r['route_long_name']] = code  # 공식 노선 기호
        svc = {r['service_id']: [i for i, k in enumerate(('monday', 'saturday', 'sunday')) if r[k] == '1'] for r in rd('calendar.txt')}
        st = {}
        for r in rd('stop_times.txt'):
            st.setdefault(r['trip_id'], []).append(r)
        before = len(trips)
        for t in rd('trips.txt'):
            seq = sorted(st.get(t['trip_id'], []), key=lambda r: int(r['stop_sequence']))
            pts = [(stops[r['stop_id']]['stop_name'], float(stops[r['stop_id']]['stop_lat']), float(stops[r['stop_id']]['stop_lon']),
                    m(r['departure_time'] or r['arrival_time'])) for r in seq
                   if r['stop_id'] in stops and (r['departure_time'] or r['arrival_time'])]
            trips.append((routes[t['route_id']]['route_long_name'], svc.get(t['service_id'], []), t['trip_headsign'], pts))
        n_extra[code] = len(trips) - before
    # 4) 유리카모메 (오다이바). 열차별이 아니라 '역별' 시간표라서, 신바시 출발 한 편을 다음 역마다
    #    '같은 행선지로 그 시각 뒤 첫 출발'로 이어 붙여 열차 한 편으로 만든다. 도심 쪽으로 오는 방향은 어차피 빠지므로 바깥 방향만.
    yk = os.path.join(raw, 'odpt', 'Yurikamome-StationTimetable.json')
    yr = os.path.join(raw, 'odpt', 'railway_Yurikamome.json')
    if os.path.exists(yk) and os.path.exists(yr):
        rail = json.load(open(yr, encoding='utf-8'))[0]
        name = rail['dc:title']
        lines[name], badges[name] = rail['odpt:color'].upper(), rail.get('odpt:lineCode', 'U')
        order = [s['odpt:station'] for s in sorted(rail['odpt:stationOrder'], key=lambda s: s['odpt:index'])]
        tt = {}
        for x in json.load(open(yk, encoding='utf-8')):
            if x['odpt:railDirection'].endswith('Outbound'):
                tt[(x['odpt:station'], x['odpt:calendar'])] = sorted(
                    (m(o['odpt:departureTime']), (o.get('odpt:destinationStation') or [''])[0])
                    for o in x['odpt:stationTimetableObject'] if o.get('odpt:departureTime'))
        before = len(trips)
        for cal in {c for _, c in tt}:
            for t0, dest in tt.get((order[0], cal), []):
                pts, t = [], t0
                for sid in order:
                    if sid == dest:
                        break  # 종점은 출발 시각이 없어 뺌
                    nxt = next((tm for tm, d in tt.get((sid, cal), []) if d == dest and tm >= t), None)
                    if nxt is None or sid not in xy:
                        break
                    t = nxt
                    pts.append((names[sid], xy[sid][0], xy[sid][1], t))
                trips.append((name, CAL.get(cal, []), names.get(dest, ''), pts))
        n_extra['U'] = len(trips) - before
    print(f'  도쿄 열차: 도에이 {n_toei}편 + 도쿄메트로 {n_metro}편 + 그 밖 {n_extra}')
    return {'lines': lines, 'badges': badges, 'days': trip_rays('tokyo', trips), 'h24': [[], [], []]}


def tokyo_old():
    c = metro_city('tokyo')
    xy = {s['id']: (s['lat'], s['lon']) for s in c['stations']}
    lines = {l['name']: l['color'] for l in c['lines']}
    # 역마다 행선지 기록이 없어 방향만으로 묶고, 바깥 끝 역 이름을 행선지로 씁니다.
    return world('tokyo', 'tokyo_toei_metro_bus', lambda p: xy.get(p['stop_id']),
                 lambda p, s, dr: '', lambda m: m == 'metro', lines)


def paris():
    z = os.path.join(ROOT, 'data', 'raw', 'international', 'idfm_gtfs.zip')
    if not os.path.exists(z):
        print('  파리: idfm_gtfs.zip 없음 → 건너뜀')
        return None
    zf = zipfile.ZipFile(z)
    xy = {}
    with zf.open('stops.txt') as f:
        for r in csv.DictReader(io.TextIOWrapper(f, encoding='utf-8-sig')):
            try:
                xy[r['stop_id']] = (float(r['stop_lat']), float(r['stop_lon']))
            except ValueError:
                pass
    lines = {}
    with zf.open('routes.txt') as f:
        for r in csv.DictReader(io.TextIOWrapper(f, encoding='utf-8-sig')):
            if r.get('route_type') == '1' and r.get('route_color'):
                lines.setdefault(r['route_short_name'], '#' + r['route_color'].upper())

    def dest(p, s, dr):
        h = (s.get('direction_headsigns') or {}).get(str(dr)) or []
        return h[0] if len(h) == 1 else ''
    return world('paris', 'paris_idfm_metro_bus', lambda p: xy.get(p['stop_id']), dest,
                 lambda m: m == 'subway', lines)


def main():
    out = {
        'note': '원형 막차 지도용. 선 하나 = 도심에서 바깥으로 나가는 막차 한 편. '
                'tin/tout = 안쪽/바깥 끝 역의 막차 시각(분, 24시 넘으면 1440 이상), '
                'a = 도심에서 바깥 끝 역의 방위각(라디안, 북 0, 시계방향). '
                'days = [평일, 토요일, 일요일·공휴일]. h24 = 그 요일 밤새 다니는 노선의 양 끝 방향 선.',
        'source': 'pipeline/international/build_radial_rays.py',
        'cities': {},
    }
    only = sys.argv[1:]  # 도시 이름을 주면 그 도시만 새로 만들고 나머지는 지금 파일 그대로
    if only:
        out['cities'] = json.load(open(OUT, encoding='utf-8'))['cities']
    for cid, fn in [('seoul', seoul), ('london', london), ('nyc', nyc), ('tokyo', tokyo), ('paris', paris)]:
        if only and cid not in only:
            continue
        r = fn()
        if r is None:
            continue
        out['cities'][cid] = r
        print(f'  {cid:7s} 선 개수 평일/토/일 =', [len(d) for d in r['days']], ' 24시간 노선 =', [len(h) for h in r['h24']])
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('저장:', os.path.relpath(OUT, ROOT), f'{os.path.getsize(OUT) / 1024:.0f} KB')


if __name__ == '__main__':
    main()
