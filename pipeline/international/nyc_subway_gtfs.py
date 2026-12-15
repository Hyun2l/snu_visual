import csv, json, gzip, os, shutil
from collections import defaultdict
from datetime import date, timedelta
import sys
D = sys.argv[1].rstrip('/') + '/' if len(sys.argv) > 1 else 'data/raw/international/nyc/subway_gtfs/'
DATES = {'weekday': date(2026, 12, 16), 'saturday': date(2026, 12, 19), 'sunday': date(2026, 12, 20)}
cal = list(csv.DictReader(open(D + 'calendar.txt'))); exc = list(csv.DictReader(open(D + 'calendar_dates.txt')))
WD = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
def active(d):
    ds = d.strftime('%Y%m%d'); s = {c['service_id'] for c in cal if c['start_date'] <= ds <= c['end_date'] and c[WD[d.weekday()]] == '1'}
    for e in exc:
        if e['date'] == ds: (s.add if e['exception_type'] == '1' else s.discard)(e['service_id'])
    return s
routes = {r['route_id']: r for r in csv.DictReader(open(D + 'routes.txt'))}
trips = {t['trip_id']: t for t in csv.DictReader(open(D + 'trips.txt'))}
stops = {s['stop_id']: s for s in csv.DictReader(open(D + 'stops.txt'))}
st = defaultdict(list)
for r in csv.DictReader(open(D + 'stop_times.txt')): st[r['trip_id']].append(r)
def sec(t): h, m, s = map(int, t.split(':')); return h * 3600 + m * 60 + s
def hms(x): return f'{x//3600:02d}:{x%3600//60:02d}:{x%60:02d}'
first_dep = {tid: sec(min(rows, key=lambda x: int(x['stop_sequence']))['departure_time']) for tid, rows in st.items()}
res = defaultdict(dict); per = defaultdict(lambda: defaultdict(int))
for dt, d in DATES.items():
    act, nxt = active(d), active(d + timedelta(days=1))
    for rid in routes:
        last, n, heads, night = {}, 0, defaultdict(set), False
        for tid, t in trips.items():
            if t['route_id'] != rid: continue
            fd = first_dep.get(tid)
            if fd is None: continue
            if t['service_id'] in nxt and 7200 <= fd < 14400: night = True
            if t['service_id'] not in act: continue
            if 93600 <= fd < 100800: night = True
            n += 1
            rows = sorted(st[tid], key=lambda x: int(x['stop_sequence']))
            heads[t['direction_id']].add(t['trip_headsign'])
            for x in rows[:-1]:
                s = sec(x['departure_time']); k = (t['direction_id'], x['stop_id'])
                if k not in last or s > last[k][0]: last[k] = (s, t['trip_headsign'])
        recs = [dict(direction_id=k[0], stop_id=k[1], parent_station=stops[k[1]]['parent_station'], stop_name=stops[k[1]]['stop_name'],
                     last_departure=hms(v[0]), last_trip_headsign=v[1]) for k, v in sorted(last.items())]
        res[rid][dt] = dict(day_type=dt, representative_service_date=d.isoformat(), active_trip_count=n, stop_direction_records=len(recs),
                            all_night_service=night, direction_headsigns={k: sorted(v) for k, v in heads.items()}, stops=recs)
        per[dt]['active_trips'] += n; per[dt]['stop_direction_records'] += len(recs)
        per[dt]['routes_with_records' if recs else 'routes_without_records'] += 1
out = [dict(city='New York', mode='rail' if rid == 'SI' else 'subway', route=routes[rid]['route_short_name'], route_id=rid,
            route_long_name=routes[rid]['route_long_name'], samples=[res[rid][k] for k in DATES]) for rid in routes]
fi = list(csv.DictReader(open(D + 'feed_info.txt')))[0]
meta = dict(title="New York City subway last scheduled departures (MTA NYCT subway GTFS)", collected_at="2026-12-15",
  scope="All routes in the MTA official subway static GTFS (29 routes incl. shuttles and Staten Island Railway, which is marked mode=rail).",
  method="Applied calendar.txt and calendar_dates.txt to each representative date. For each active trip, kept the latest departure per route, direction_id and platform stop (N/S suffix); the final stop of each trip (arrival only) is excluded. Times past midnight are 24:xx+ as in the source.",
  representative_dates={k: v.isoformat() for k, v in DATES.items()},
  sources=[dict(name="MTA New York City Transit subway GTFS (static)", url="https://www.mta.info/developers", download_url="https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip",
    sha256="acb122715bd90aeacf61f4559722ccf0b7de9c63317200a6dd7480246488f1e6", feed_info=fi, calendar_range="20261101-20270515",
    license="MTA developer data terms (same source as the existing NYC bus file)")],
  limitations=["Planned schedule, not real-time; weekend/overnight service changes for planned work are not included in static GTFS.",
    "Most NYC subway lines run 24 hours. all_night_service=true means trips start 02:00-04:00 after this service day; for those lines last_departure is where the timetable switches to the next service day, not a real end of service.",
    "Stops are platform-direction stop_ids (e.g. 101N/101S); parent_station groups them.",
    "Holiday schedules are not represented by these dates."],
  route_count=len(out), per_day=per)
fn = 'nyc_mta_subway_last_departures_20261215.json.gz'
with gzip.open(fn, 'wt', encoding='utf-8') as f: json.dump(dict(metadata=meta, route_samples=out), f, ensure_ascii=False)
shutil.move(fn, os.path.join('data/international', fn))
for r in out:
    print(f"{r['route']:4} {r['route_long_name'][:28]:28}", [(s['day_type'][:3], s['active_trip_count'], len(s['stops']), 'NIGHT' if s['all_night_service'] else max([x['last_departure'] for x in s['stops']] or ['-'])) for s in r['samples']])
print({k: dict(v) for k, v in per.items()})
