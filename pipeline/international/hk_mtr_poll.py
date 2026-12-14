"""홍콩 MTR 실시간 "다음 열차" API(data.gov.hk)를 밤사이 2~3분마다 조회해 역별 마지막 열차를 기록한다.
MTR 은 정적 시간표를 공개하지 않아서, 막차는 이 관측값에서 뽑는다.
실행(저장소 루트): MTR_END=2026-12-15T02:15 python3 pipeline/international/hk_mtr_poll.py
역 목록: https://opendata.mtr.com.hk/data/mtr_lines_and_stations.csv 를 data/raw/international/hong_kong/ 에 받아 둔다.
"""
import csv, json, os, time, urllib.request, datetime, sys
from zoneinfo import ZoneInfo
HK = ZoneInfo('Asia/Hong_Kong')
pairs = sorted({(r['Line Code'], r['Station Code']) for r in csv.DictReader(open(os.environ.get('MTR_LINES_CSV', 'data/raw/international/hong_kong/mtr_lines_and_stations.csv'), encoding='utf-8-sig'))})
# 끝나는 시각(홍콩 시간): 환경변수 MTR_END=2026-12-15T02:15
end = datetime.datetime.fromisoformat(os.environ['MTR_END']).replace(tzinfo=HK)
out = open(os.environ.get('MTR_OUT', 'data/raw/international/hong_kong/mtr_nexttrain_observations.jsonl'), 'a')
rnd = 0
while datetime.datetime.now(HK) < end:
    rnd += 1; t0 = time.time(); ok = 0
    for line, sta in pairs:
        try:
            j = json.load(urllib.request.urlopen(f'https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line={line}&sta={sta}', timeout=20))
            out.write(json.dumps(dict(obs=datetime.datetime.now(HK).isoformat(timespec='seconds'), line=line, sta=sta, resp=j), ensure_ascii=False) + '\n'); ok += 1
        except Exception as e:
            print('ERR', line, sta, e, flush=True)
        time.sleep(0.8)
    out.flush()
    print(datetime.datetime.now(HK).strftime('%H:%M:%S'), 'round', rnd, 'ok', ok, '/', len(pairs), 'secs', int(time.time() - t0), flush=True)
    time.sleep(max(0, 150 - (time.time() - t0)))
print('DONE', flush=True)
