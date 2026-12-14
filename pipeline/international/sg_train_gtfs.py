import csv, json, gzip, shutil
from collections import defaultdict
from datetime import date
import os, sys
D = (sys.argv[1].rstrip('/') + '/') if len(sys.argv) > 1 else 'data/raw/international/singapore/train_gtfs/'
DATES = {'weekday': date(2026, 12, 16), 'saturday': date(2026, 12, 19), 'sunday': date(2026, 12, 20)}
cal = list(csv.DictReader(open(D + 'calendar.txt')))
exc = list(csv.DictReader(open(D + 'calendar_dates.txt')))
WD = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
def active(d):
    ds = d.strftime('%Y%m%d'); s = set()
    for c in cal:
        if c['start_date'] <= ds <= c['end_date'] and c[WD[d.weekday()]] == '1': s.add(c['service_id'])
    for e in exc:
        if e['date'] == ds: (s.add if e['exception_type'] == '1' else s.discard)(e['service_id'])
    return s
routes = {r['route_id']: r for r in csv.DictReader(open(D + 'routes.txt'))}
trips = {t['trip_id']: t for t in csv.DictReader(open(D + 'trips.txt'))}
stops = {s['stop_id']: s for s in csv.DictReader(open(D + 'stops.txt'))}
st = defaultdict(list)
for r in csv.DictReader(open(D + 'stop_times.txt')):
    st[r['trip_id']].append(r)
def sec(t):
    h, m, s = map(int, t.split(':')); return h * 3600 + m * 60 + s
def hms(x): return f'{x//3600:02d}:{x%3600//60:02d}:{x%60:02d}'
lines = defaultdict(lambda: dict(samples={}))
per = defaultdict(lambda: defaultdict(int))
for dt, d in DATES.items():
    act = active(d)
    last = defaultdict(dict); ntrip = defaultdict(int); heads = defaultdict(lambda: defaultdict(set))
    for tid, t in trips.items():
        if t['service_id'] not in act: continue
        r = routes[t['route_id']]; key = (r['route_short_name'], r['route_long_name'])
        rows = sorted(st[tid], key=lambda x: int(x['stop_sequence']))
        if not rows: continue
        ntrip[key] += 1
        dest = stops[rows[-1]['stop_id']]['stop_name']
        heads[key][t['direction_id']].add(dest)
        for x in rows[:-1]:  # final stop is arrival only
            s = sec(x['departure_time'] or x['arrival_time'])
            k = (t['direction_id'], x['stop_id'])
            if k not in last[key] or s > last[key][k][0]: last[key][k] = (s, dest, t['route_id'])
    for key in set(list(last) + [(r['route_short_name'], r['route_long_name']) for r in routes.values()]):
        recs = [dict(direction_id=k[0], stop_id=k[1], station_code=stops[k[1]]['stop_code'], stop_name=stops[k[1]]['stop_name'],
                     last_departure=hms(v[0]), last_trip_destination=v[1]) for k, v in sorted(last.get(key, {}).items(), key=lambda kv: (kv[0][0], kv[1][0]))]
        lines[key]['samples'][dt] = dict(day_type=dt, representative_service_date=d.isoformat(), active_trip_count=ntrip.get(key, 0),
                                         stop_direction_records=len(recs), direction_destinations={k: sorted(v) for k, v in heads[key].items()}, stops=recs)
        per[dt]['active_trips'] += ntrip.get(key, 0); per[dt]['stop_direction_records'] += len(recs)
        per[dt]['routes_with_records' if recs else 'routes_without_records'] += 1
out = []
for (short, long), v in sorted(lines.items()):
    out.append(dict(mode='light_metro' if 'LRT' in long else 'subway', route=short, route_long_name=long,
                    operator=sorted({r['agency_id'] for r in routes.values() if r['route_short_name'] == short}),
                    samples=[v['samples'][k] for k in DATES]))
fi = list(csv.DictReader(open(D + 'feed_info.txt')))[0]
meta = dict(title="Singapore MRT and LRT last departures (LTA DataMall GTFS Schedule - Train)", collected_at="2026-12-15",
  scope="All MRT lines and LRT systems in LTA's official train GTFS (route_type 1). Lines are grouped by route_short_name (CG = Changi Airport branch of the East-West Line).",
  method="Applied calendar.txt and calendar_dates.txt to each representative date. For each active trip, kept the latest departure per line, direction_id and platform stop; the final stop of each trip (arrival only) is excluded. Times past midnight are 24:xx+ as in the source.",
  representative_dates={k: v.isoformat() for k, v in DATES.items()},
  sources=[dict(name="LTA DataMall - GTFS Schedule (Train)", api="https://datamall2.mytransport.sg/ltaodataservice/GTFSScheduleTrain",
    feed_version=fi['feed_version'], feed_end_date=fi['feed_end_date'], files_dated="2026-12-03",
    license="Singapore Open Data Licence v1.0", license_url="https://datamall.lta.gov.sg/content/datamall/en/SingaporeOpenDataLicence.html",
    attribution="Contains information from LTA DataMall accessed on 15 Dec 2026, made available under the Singapore Open Data Licence version 1.0.")],
  limitations=["Planned schedule, not real-time.", "The feed's calendar ends on 2026-12-31, so the representative dates are in December 2026 (same dates as the Paris data).",
    "In this feed, Sunday services use the public-holiday (PH) service IDs.",
    "Stops are platform-level stop_ids (e.g. NS1_A); station_code groups them.",
    "Fridays and eves of public holidays may have extended hours that this Wednesday sample does not show."],
  route_count=len(out), per_day=per)
fn = 'singapore_lta_metro_last_departures_20261215.json.gz'
with gzip.open(fn, 'wt', encoding='utf-8') as f: json.dump(dict(metadata=meta, routes=out), f, ensure_ascii=False)
shutil.move(fn, os.path.join('data/international', fn))
for r in out:
    print(r['route'], r['route_long_name'], [(s['day_type'][:3], s['active_trip_count'], len(s['stops']), max([x['last_departure'] for x in s['stops']] or ['-'])) for s in r['samples']])
for r in out:
    for s in r['samples'][:1]:
        for x in s['stops']:
            if x['stop_name'] in ('Raffles Place', 'Dhoby Ghaut', 'City Hall'): print(r['route'], x['direction_id'], x['stop_name'], x['last_departure'], '->', x['last_trip_destination'])
print(dict(per))
