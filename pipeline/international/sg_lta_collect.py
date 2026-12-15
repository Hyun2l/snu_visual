"""싱가포르 LTA DataMall: 버스 정류장별 첫차·막차 + MRT/LRT GTFS 다운로드.

키는 환경변수 LTA_DATAMALL_KEY 또는 저장소 루트 .env 의 LTA_DATAMALL_KEY 에서 읽는다 (파일에 쓰지 않음).
실행: python3 pipeline/international/sg_lta_collect.py   (저장소 루트에서)
결과: data/raw/international/singapore/ 에 원본, data/international/singapore_lta_bus_last_departures_*.json.gz
MRT/LRT 는 받은 GTFS 를 sg_train_gtfs.py 로 계산한다.
"""
import gzip, json, os, re, sys, time, urllib.request, zipfile
from collections import Counter, defaultdict
from datetime import date

RAW = 'data/raw/international/singapore'


def key():
    k = os.environ.get('LTA_DATAMALL_KEY')
    if not k and os.path.exists('.env'):
        for line in open('.env', encoding='utf-8'):
            if line.startswith('LTA_DATAMALL_KEY='):
                k = line.split('=', 1)[1].strip().strip('"\'')
    if not k:
        sys.exit('LTA_DATAMALL_KEY 가 없습니다 (.env 확인)')
    return k


def get(url, k):
    req = urllib.request.Request(url, headers={'AccountKey': k, 'accept': 'application/json'})
    for a in range(5):
        try:
            return json.load(urllib.request.urlopen(req, timeout=60))
        except Exception as e:  # noqa
            print('retry', url, e, flush=True)
            time.sleep(3 * (a + 1))
    sys.exit('failed ' + url)


def fetch_all(ep, k):
    rows, skip = [], 0
    while True:
        v = get(f'https://datamall2.mytransport.sg/ltaodataservice/{ep}?$skip={skip}', k)['value']
        if not v:
            return rows
        rows += v
        skip += 500


def mins(t):
    return int(t[:2]) * 60 + int(t[3:5])


def hhmm(x):
    x = (x or '').strip()
    return f'{x[:2]}:{x[2:]}' if re.fullmatch(r'\d{4}', x) else None


def build_bus(svc, stops, br):
    stops = {s['BusStopCode']: s for s in stops}
    cat = {(s['ServiceNo'], s['Operator']): s.get('Category') for s in svc}
    routes = defaultdict(list)
    for r in br:
        routes[(r['ServiceNo'], r['Operator'])].append(r)
    out, per, fix = [], defaultdict(lambda: defaultdict(int)), Counter()
    for (no, op), rows in sorted(routes.items(), key=lambda k: (len(k[0][0]), k[0])):
        rows.sort(key=lambda r: (r['Direction'], r['StopSequence']))
        samples = []
        for dt, p in (('weekday', 'WD'), ('saturday', 'SAT'), ('sunday', 'SUN')):
            recs = []
            for r in rows:
                last, first = hhmm(r[p + '_LastBus']), hhmm(r[p + '_FirstBus'])
                if not last:
                    continue  # '-' = 그 요일 운행 없음
                m = mins(last)
                if (first and m < mins(first)) or (not first and m < 240):
                    m += 1440  # 자정 넘은 막차 → 24:xx
                    fix[dt] += 1
                s = stops.get(r['BusStopCode'], {})
                recs.append(dict(direction=r['Direction'], stop_sequence=r['StopSequence'], stop_id=r['BusStopCode'],
                                 stop_name=s.get('Description'), road=s.get('RoadName'), first_bus=first,
                                 last_departure=f'{m // 60:02d}:{m % 60:02d}:00'))
            samples.append(dict(day_type=dt, stop_direction_records=len(recs), stops=recs))
            per[dt]['stop_direction_records'] += len(recs)
            per[dt]['routes_with_records' if recs else 'routes_without_records'] += 1
        out.append(dict(mode='bus', route=no, operator=op, category=cat.get((no, op)),
                        directions=sorted({r['Direction'] for r in rows}), samples=samples))
    return out, per, fix


def main():
    k = key()
    os.makedirs(RAW, exist_ok=True)
    data = {}
    for ep in ('BusServices', 'BusStops', 'BusRoutes'):
        data[ep] = fetch_all(ep, k)
        json.dump(data[ep], open(f'{RAW}/{ep}.json', 'w'), ensure_ascii=False)
        print(ep, len(data[ep]))
    out, per, fix = build_bus(data['BusServices'], data['BusStops'], data['BusRoutes'])
    today = date.today()
    meta = dict(title='Singapore bus first/last bus by stop (LTA DataMall BusRoutes)', collected_at=today.isoformat(),
                method="LTA's published first/last bus per service, direction and stop for WD/SAT/SUN; last buses earlier than the first bus are rewritten as 24:xx+.",
                sources=[dict(name='LTA DataMall - Bus Routes, Bus Stops, Bus Services', api='https://datamall2.mytransport.sg/ltaodataservice/BusRoutes',
                              license='Singapore Open Data Licence v1.0', license_url='https://datamall.lta.gov.sg/content/datamall/en/SingaporeOpenDataLicence.html')],
                route_count=len(out), per_day=per, after_midnight_rewrites=fix)
    fn = f'data/international/singapore_lta_bus_last_departures_{today:%Y%m%d}.json.gz'
    with gzip.open(fn, 'wt', encoding='utf-8') as f:
        json.dump(dict(metadata=meta, routes=out), f, ensure_ascii=False)
    print('saved', fn, len(out))
    # MRT/LRT GTFS: API 가 임시 다운로드 주소를 준다
    j = get('https://datamall2.mytransport.sg/ltaodataservice/GTFSScheduleTrain', k)
    link = [v for v in json.dumps(j).split('"') if v.startswith('https://') and 'gtfs' in v][0]
    urllib.request.urlretrieve(link, f'{RAW}/train_gtfs.zip')
    zipfile.ZipFile(f'{RAW}/train_gtfs.zip').extractall(f'{RAW}/train_gtfs')
    print('train GTFS ->', f'{RAW}/train_gtfs  (다음: python3 pipeline/international/sg_train_gtfs.py)')


if __name__ == '__main__':
    main()
