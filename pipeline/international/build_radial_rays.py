"""원형 막차 지도(makcha-web/radial)용 '막차 한 편 = 선 하나' 자료 만들기.

도쿄 원본 지도처럼, 선 하나는 "도심에서 출발해 바깥으로 가는 막차 한 편"입니다.
  - 안쪽 끝: 그 막차가 지나는 역 중 도심에 가장 가까운 역, 그 역의 막차 시각
  - 바깥 끝: 같은 막차 무리 중 도심에서 가장 먼 역, 그 역의 막차 시각
  - 각도: 도심에서 바깥 끝 역을 바라본 방향(북쪽 = 위)

'같은 막차 무리'는 (노선, 방향, 행선지)가 같은 역들입니다. 행선지가 역마다
기록된 도시(서울·런던·뉴욕)는 그 값을, 없는 도시(도쿄·파리)는 방향만 씁니다.
도심 쪽으로 들어오는 막차(바깥 끝이 안쪽 끝보다 가깝거나 시각이 앞서는 것)는
뺍니다. 막차 대합실 주제가 "도심에서 집에 가는 막차"이기 때문입니다.

입력 (모두 저장소 안 파일. 파리만 로컬 원본 하나가 더 필요):
  data/out/last_trains*.json, data/out/stations.json        서울 1~8호선
  data/extra/line9/*.json                                   서울 9호선 (KRIC)
  data/international/*_last_departures_*.json.gz            해외 네 도시 막차
  data/international/metro.json                             런던·뉴욕·도쿄 좌표·색
  data/raw/international/idfm_gtfs.zip (gitignore)          파리 좌표·색
출력:
  data/international/radial_rays.json

실행:  python3 pipeline/international/build_radial_rays.py
표준 라이브러리만 씁니다.
"""
import csv
import glob
import gzip
import io
import json
import math
import os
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
    return {'lines': {}, 'days': days, 'h24': [[], [], []]}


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


def tokyo():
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
    for cid, fn in [('seoul', seoul), ('london', london), ('nyc', nyc), ('tokyo', tokyo), ('paris', paris)]:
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
