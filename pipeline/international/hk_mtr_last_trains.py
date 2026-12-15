"""홍콩 MTR 관측값(hk_mtr_poll.py 결과) → 역·방향별 마지막 열차 시각.

실행(저장소 루트):
  python3 pipeline/international/hk_mtr_last_trains.py OBS.jsonl SERVICE_DATE DAY_TYPE
  예) ... data/raw/international/hong_kong/mtr_nexttrain_observations.jsonl 2026-12-14 weekday
운행일 기준: SERVICE_DATE 04:00 ~ 다음 날 03:59 (홍콩 시간). 자정 넘은 시각은 24:xx 로 적는다.
막차 '확인' 기준: 마지막 열차 시각 이후에 같은 역·방향을 다시 조회했을 때 그날 운행일 안의 열차가
  하나도 없었으면(빈 목록이거나 다음 날 아침 첫차만 보이면) confirmed.
잡음 거르기: 같은 열차로 볼 만한 시각(±90초)이 두 번 이상의 조회에서 보이고, 그중 한 번은 도착 1분 이상 전에
  미리 보인 시각만 쓴다. 운행 종료 뒤 API 가 한 번만 엉뚱한 시각을 내거나, 조회 시각을 그대로 열차 시각처럼
  계속 내놓는 경우(디즈니선에서 확인)가 있어서다.
"""
import csv, gzip, json, os, sys
from collections import defaultdict
from datetime import datetime, timedelta

obs_path, sdate, day_type = sys.argv[1], sys.argv[2], sys.argv[3]
lines_csv = os.environ.get('MTR_LINES_CSV', 'data/raw/international/hong_kong/mtr_lines_and_stations.csv')
d0 = datetime.fromisoformat(sdate + 'T04:00:00')
d1 = d0 + timedelta(days=1)

names, line_dirs = {}, defaultdict(set)
for r in csv.DictReader(open(lines_csv, encoding='utf-8-sig')):
    names[(r['Line Code'], r['Station Code'])] = (r['English Name'], r['Chinese Name'])
    line_dirs[r['Line Code']].add(r['Direction'])

cands = defaultdict(list)       # (line, sta, dir) -> [(train time, obs time, dest, plat)]
seen_empty_after = defaultdict(list)  # (line, sta, dir) -> [obs time when no train of this service day was listed]
polls = defaultdict(int)
for row in open(obs_path, encoding='utf-8'):
    o = json.loads(row)
    obs = datetime.fromisoformat(o['obs']).replace(tzinfo=None)
    if not (d0 <= obs < d1 + timedelta(hours=1)):
        continue
    data = (o['resp'].get('data') or {}).get(f"{o['line']}-{o['sta']}") or {}
    for dkey in ('UP', 'DOWN'):
        k = (o['line'], o['sta'], dkey)
        polls[k] += 1
        n_in_day = 0
        for t in data.get(dkey) or []:
            if t.get('valid', 'Y') != 'Y':
                continue
            tt = datetime.fromisoformat(t['time'])
            if not (d0 <= tt < d1):
                continue
            n_in_day += 1
            cands[k].append((tt, obs, t.get('dest'), t.get('plat')))
        if data and n_in_day == 0:
            seen_empty_after[k].append(obs)

TOL = 90  # 같은 열차로 볼 시각 차이(초)
last, dropped = {}, []
for k, cs in cands.items():
    def same_train(c):
        return [o for o in cs if abs((o[0] - c[0]).total_seconds()) <= TOL]
    # 같은 열차로 보이는 관측이 2번 이상 있고, 그중 하나는 도착 1분 이상 전에 미리 보였어야 한다
    ok = [c for c in cs if len({o[1] for o in same_train(c)}) >= 2
          and any((o[0] - o[1]).total_seconds() >= 60 for o in same_train(c))]
    if not ok:
        continue
    best = max(ok)
    last[k] = (best[0], best[2], best[3])
    raw_max = max(cs)
    if raw_max[0] > best[0]:
        dropped.append(k)


def svc_hms(tt):
    s = int((tt - d0.replace(hour=0)).total_seconds())
    return f'{s // 3600:02d}:{s % 3600 // 60:02d}:{s % 60:02d}'


routes = defaultdict(list)
for (line, sta, dkey), (tt, dest, plat) in sorted(last.items()):
    confirmed = any(e > tt for e in seen_empty_after[(line, sta, dkey)])
    en, zh = names.get((line, sta), (None, None))
    routes[line].append(dict(direction=dkey, stop_id=sta, stop_name=en, stop_name_zh=zh, platform=plat,
                             last_departure=svc_hms(tt), last_train_destination=dest,
                             last_train_confirmed=confirmed))
out = [dict(mode='light_metro' if l == 'DRL' else 'subway', route=l, samples=[dict(
    day_type=day_type, representative_service_date=sdate, observed=True, stop_direction_records=len(recs),
    confirmed_records=sum(r['last_train_confirmed'] for r in recs), stops=recs)]) for l, recs in sorted(routes.items())]
summary = {l: dict(records=len(r), confirmed=sum(x['last_train_confirmed'] for x in r),
                   latest=max(x['last_departure'] for x in r)) for l, r in routes.items()}
print(json.dumps(summary, ensure_ascii=False, indent=1))
print('stop-directions where a later noisy time was dropped:', len(dropped))
outp = os.environ.get('OUT')
if outp:
    meta = dict(title='Hong Kong MTR last trains observed from the real-time Next Train API', service_date=sdate, day_type=day_type,
                method='Polled data.gov.hk MTR Next Train API (next 4 trains per line, station and direction) every ~2.5 minutes overnight. For each station and direction the latest train time within the service day (04:00-03:59 HKT) is kept. A train time is kept only if a matching time (+/-90 s) appears in at least two polls and at least one of them saw it 60 s or more in advance; single sightings and entries that just echo the poll time are dropped as noise. confirmed = a later poll listed no further train of this service day (empty, or only next-morning trains).',
                sources=[dict(name='Real-time MTR train information (MTR Corporation via DATA.GOV.HK)', url='https://data.gov.hk/en-data/dataset/mtr-data2-nexttrain-data',
                              api='https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php', license='DATA.GOV.HK Terms and Conditions of Use (free re-use with attribution)',
                              attribution='Data from MTR Corporation Limited via DATA.GOV.HK')],
                limitations=['Observed for one night only; reflects that night (planned timetable plus any same-night changes), not a published timetable.',
                             'Times are the API arrival/departure estimates for each train at the station.',
                             'Light Rail and MTR Bus are not included. Records not confirmed may be cut off by the end of polling.'],
                per_line=summary, stop_directions_with_later_noise_dropped=len(dropped))
    with gzip.open(outp, 'wt', encoding='utf-8') as f:
        json.dump(dict(metadata=meta, routes=out), f, ensure_ascii=False)
    print('saved', outp)
