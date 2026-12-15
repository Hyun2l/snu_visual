#!/usr/bin/env python3
"""TransXChange (TfL journey planner timetables) -> per-stop last scheduled departures.

Usage: txc_last_departures.py OUT.json[.gz] MODE_LABEL FILE.xml [FILE.xml ...]
Dates: env DATES="weekday=2027-01-13,saturday=2027-01-16,sunday=2027-01-17"
"""
import gzip, json, os, re, sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import date, timedelta

NS = '{http://www.transxchange.org.uk/}'
DATES = dict(kv.split('=') for kv in os.environ.get(
    'DATES', 'weekday=2027-01-13,saturday=2027-01-16,sunday=2027-01-17').split(','))
DATES = {k: date.fromisoformat(v) for k, v in DATES.items()}
WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
GROUPS = {
    'MondayToFriday': {0, 1, 2, 3, 4}, 'MondayToSaturday': {0, 1, 2, 3, 4, 5},
    'MondayToSunday': set(range(7)), 'Weekend': {5, 6}, 'NotMonday': {1, 2, 3, 4, 5, 6},
    'NotTuesday': {0, 2, 3, 4, 5, 6}, 'NotWednesday': {0, 1, 3, 4, 5, 6},
    'NotThursday': {0, 1, 2, 4, 5, 6}, 'NotFriday': {0, 1, 2, 3, 5, 6},
    'NotSaturday': {0, 1, 2, 3, 4, 6}, 'NotSunday': set(range(6)),
}
for i, n in enumerate(WD):
    GROUPS[n] = {i}

DUR = re.compile(r'P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?')


def dur(s):
    if not s:
        return 0
    m = DUR.fullmatch(s.strip())
    if not m:
        raise ValueError(s)
    d, h, mi, se = m.groups()
    return int(d or 0) * 86400 + int(h or 0) * 3600 + int(mi or 0) * 60 + int(float(se or 0))


def t(el, path):
    x = el.find(path)
    return x.text.strip() if x is not None and x.text else None


def ranges(el):
    out = []
    if el is None:
        return out
    for dr in el.iter(NS + 'DateRange'):
        s = t(dr, NS + 'StartDate')
        e = t(dr, NS + 'EndDate') or s
        out.append((date.fromisoformat(s), date.fromisoformat(e)))
    return out


def in_ranges(d, rr):
    return any(a <= d <= b for a, b in rr)


class Profile:
    """Parsed OperatingProfile."""

    def __init__(self, el, orgs):
        self.days = None  # None = not specified
        self.holidays_only = False
        self.op, self.nonop = [], []
        self.org_op, self.org_nonop = [], []  # lists of date ranges (working days)
        if el is None:
            return
        rdt = el.find(NS + 'RegularDayType')
        if rdt is not None:
            if rdt.find(NS + 'HolidaysOnly') is not None:
                self.holidays_only = True
            dow = rdt.find(NS + 'DaysOfWeek')
            if dow is not None:
                self.days = set()
                for c in dow:
                    tag = c.tag.replace(NS, '')
                    if tag not in GROUPS:
                        raise ValueError('day ' + tag)
                    self.days |= GROUPS[tag]
        sdo = el.find(NS + 'SpecialDaysOperation')
        if sdo is not None:
            self.op = ranges(sdo.find(NS + 'DaysOfOperation'))
            self.nonop = ranges(sdo.find(NS + 'DaysOfNonOperation'))
        sod = el.find(NS + 'ServicedOrganisationDayType')
        if sod is not None:
            for kind, dst in (('DaysOfOperation', self.org_op), ('DaysOfNonOperation', self.org_nonop)):
                k = sod.find(NS + kind)
                if k is None:
                    continue
                for wk in ('WorkingDays', 'Holidays'):
                    w = k.find(NS + wk)
                    if w is None:
                        continue
                    for ref in w.iter(NS + 'ServicedOrganisationRef'):
                        rr = orgs.get((ref.text.strip(), wk), [])
                        dst.append((wk, rr))
        # BankHolidayOperation ignored: representative dates are not bank holidays.

    def runs(self, d, fallback):
        if in_ranges(d, self.nonop):
            return False
        if in_ranges(d, self.op):
            return True
        for wk, rr in self.org_nonop:
            if in_ranges(d, rr):
                return False
        days = self.days if self.days is not None else (fallback.days if fallback else None)
        if self.holidays_only:
            return False
        if days is None or d.weekday() not in days:
            return False
        if self.org_op:
            return any(in_ranges(d, rr) for wk, rr in self.org_op)
        return True


def parse_file(path):
    root = ET.parse(path).getroot()
    stops = {}
    for sp in root.iter(NS + 'StopPoint'):
        code = t(sp, NS + 'AtcoCode')
        stops[code] = t(sp, f'{NS}Descriptor/{NS}CommonName')
    for sp in root.iter(NS + 'AnnotatedStopPointRef'):
        stops.setdefault(t(sp, NS + 'StopPointRef'), t(sp, NS + 'CommonName'))
    orgs = {}
    for so in root.iter(NS + 'ServicedOrganisation'):
        code = t(so, NS + 'OrganisationCode')
        for wk in ('WorkingDays', 'Holidays'):
            orgs[(code, wk)] = ranges(so.find(NS + wk))
    # journey pattern sections
    jps = {}
    for sec in root.iter(NS + 'JourneyPatternSection'):
        links = []
        for l in sec.findall(NS + 'JourneyPatternTimingLink'):
            f, to = l.find(NS + 'From'), l.find(NS + 'To')
            links.append(dict(
                id=l.get('id'), frm=t(f, NS + 'StopPointRef'), to=t(to, NS + 'StopPointRef'),
                fact=t(f, NS + 'Activity') or 'pickUpAndSetDown', tact=t(to, NS + 'Activity') or 'pickUpAndSetDown',
                fwait=dur(t(f, NS + 'WaitTime')), twait=dur(t(to, NS + 'WaitTime')),
                run=dur(t(l, NS + 'RunTime'))))
        jps[sec.get('id')] = links
    services = []
    for svc in root.iter(NS + 'Service'):
        op = svc.find(NS + 'OperatingPeriod')
        s = date.fromisoformat(t(op, NS + 'StartDate'))
        e = t(op, NS + 'EndDate')
        e = date.fromisoformat(e) if e else date(2100, 1, 1)
        lines = {ln.get('id'): t(ln, NS + 'LineName') for ln in svc.iter(NS + 'Line')}
        jp = {}
        for p in svc.iter(NS + 'JourneyPattern'):
            secs = [x.text.strip() for x in p.findall(NS + 'JourneyPatternSectionRefs')]
            jp[p.get('id')] = dict(direction=t(p, NS + 'Direction'), secs=secs,
                                   prof=Profile(p.find(NS + 'OperatingProfile'), orgs))
        services.append(dict(code=t(svc, NS + 'ServiceCode'), start=s, end=e, lines=lines,
                             mode=t(svc, NS + 'Mode'), desc=t(svc, NS + 'Description'), jp=jp,
                             prof=Profile(svc.find(NS + 'OperatingProfile'), orgs)))
    vjs = []
    for vj in root.iter(NS + 'VehicleJourney'):
        if vj.find(NS + 'JourneyPatternRef') is None:
            if vj.find(NS + 'VehicleJourneyRef') is not None:
                raise ValueError('VehicleJourneyRef inheritance not supported: ' + path)
        ovr = {}
        for vl in vj.findall(NS + 'VehicleJourneyTimingLink'):
            ref = t(vl, NS + 'JourneyPatternTimingLinkRef')
            f, to = vl.find(NS + 'From'), vl.find(NS + 'To')
            ovr[ref] = dict(run=t(vl, NS + 'RunTime'),
                            fwait=t(f, NS + 'WaitTime') if f is not None else None,
                            twait=t(to, NS + 'WaitTime') if to is not None else None)
        hh, mm, ss = map(int, t(vj, NS + 'DepartureTime').split(':'))
        vjs.append(dict(service=t(vj, NS + 'ServiceRef'), line=t(vj, NS + 'LineRef'),
                        jp=t(vj, NS + 'JourneyPatternRef'),
                        dep=hh * 3600 + mm * 60 + ss + 86400 * int(t(vj, NS + 'DepartureDayShift') or 0),
                        prof=vj.find(NS + 'OperatingProfile'), orgs=orgs, ovr=ovr))
    return stops, jps, services, vjs


def stop_times(links, dep, ovr):
    """Yield (stop, departure_seconds, can_pick_up)."""
    out = []
    cur = dep
    for i, l in enumerate(links):
        o = ovr.get(l['id'], {})
        fwait = dur(o['fwait']) if o.get('fwait') else l['fwait']
        twait = dur(o['twait']) if o.get('twait') else l['twait']
        run = dur(o['run']) if o.get('run') else l['run']
        if i == 0:  # DepartureTime is the departure from the first stop
            out.append((l['frm'], cur, 'pickUp' in l['fact']))
        else:
            cur += fwait
            out[-1] = (out[-1][0], cur, out[-1][2])
        cur += run
        out.append((l['to'], cur, 'pickUp' in l['tact']))
        cur += twait
        if twait:
            out[-1] = (out[-1][0], cur, out[-1][2])
    return out


def hms(s):
    return f'{s // 3600:02d}:{s % 3600 // 60:02d}:{s % 60:02d}'


def main():
    out_path, mode_label, files = sys.argv[1], sys.argv[2], sys.argv[3:]
    parsed = []
    for f in files:
        try:
            parsed.append((f, *parse_file(f)))
        except Exception as ex:  # noqa
            print('PARSE_FAIL', f, ex, file=sys.stderr)
    # per line name: choose, for each date, the covering service with the shortest period
    by_line = defaultdict(list)
    for f, stops, jps, services, vjs in parsed:
        for s in services:
            name = '|'.join(sorted(set(s['lines'].values())))
            by_line[name].append((f, s))
    routes = []
    stats = defaultdict(lambda: defaultdict(int))
    file_data = {f: (stops, jps, services, vjs) for f, stops, jps, services, vjs in parsed}
    for name in sorted(by_line, key=lambda x: (len(x), x)):
        cands = by_line[name]
        route = dict(route=name, mode=None, samples=[], source_files=sorted({os.path.basename(f) for f, _ in cands}))
        for day_type, d in DATES.items():
            cover = [(f, s) for f, s in cands if s['start'] <= d <= s['end']]
            if not cover:
                route['samples'].append(dict(day_type=day_type, representative_service_date=d.isoformat(),
                                             active_trip_count=0, chosen_service=None, stops=[]))
                stats[day_type]['routes_without_records'] += 1
                continue
            f, s = min(cover, key=lambda fs: ((fs[1]['end'] - fs[1]['start']).days, fs[1]['code']))
            route['mode'] = s['mode']
            stops, jps, services, vjs = file_data[f]
            last = {}
            heads = defaultdict(set)
            n = 0
            night = False
            for vj in vjs:
                if vj['service'] != s['code']:
                    continue
                jp = s['jp'][vj['jp']]
                prof = Profile(vj['prof'], vj['orgs']) if vj['prof'] is not None else None
                fb = jp['prof'] if jp['prof'].days is not None else s['prof']
                ok = (prof or fb).runs(d, fb if prof else s['prof'])
                # overnight service after this service day: next-day-coded 02:00-04:00 trips on d,
                # or plain 02:00-04:00 trips on the next calendar day
                if ok and 93600 <= vj['dep'] < 100800:
                    night = True
                if 7200 <= vj['dep'] < 14400 and (prof or fb).runs(d + timedelta(days=1), fb if prof else s['prof']):
                    night = True
                if not ok:
                    continue
                n += 1
                links = [l for sec in jp['secs'] for l in jps[sec]]
                st = stop_times(links, vj['dep'], vj['ovr'])
                dest = stops.get(st[-1][0], st[-1][0])
                heads[jp['direction']].add(dest)
                for stop, sec, pick in st:
                    if not pick:
                        continue
                    k = (jp['direction'], stop)
                    if k not in last or sec > last[k][0]:
                        last[k] = (sec, dest)
            recs = [dict(direction=k[0], stop_id=k[1], stop_name=stops.get(k[1]), last_departure=hms(v[0]),
                         last_trip_destination=v[1]) for k, v in sorted(last.items(), key=lambda kv: (kv[0][0] or '', stops.get(kv[0][1]) or '', kv[0][1]))]
            route['samples'].append(dict(day_type=day_type, representative_service_date=d.isoformat(),
                                         chosen_service=s['code'], active_trip_count=n,
                                         stop_direction_records=len(recs),
                                         all_night_service=night,
                                         direction_destinations={k: sorted(v) for k, v in heads.items()},
                                         stops=recs))
            stats[day_type]['active_trips'] += n
            stats[day_type]['stop_direction_records'] += len(recs)
            stats[day_type]['routes_with_records' if recs else 'routes_without_records'] += 1
        routes.append(route)
    res = dict(metadata=dict(
        mode_label=mode_label, collected_at=date.today().isoformat(),
        representative_dates={k: v.isoformat() for k, v in DATES.items()},
        route_count=len(routes), per_day=stats, parse_failures=len(files) - len(parsed)), routes=routes)
    op = gzip.open if out_path.endswith('.gz') else open
    with op(out_path, 'wt', encoding='utf-8') as fh:
        json.dump(res, fh, ensure_ascii=False)
    print(json.dumps(res['metadata'], ensure_ascii=False, indent=1, default=dict))


if __name__ == '__main__':
    main()
