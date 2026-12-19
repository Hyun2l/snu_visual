"""원형 막차 지도(makcha-web/radial)에 지방 4개 도시(부산·대구·광주·대전)를 더하는 자료 만들기.

선 만드는 규칙은 서울·해외와 똑같이 pipeline/international/build_radial_rays.py 의
make_rays() 를 그대로 불러 씁니다 (선 하나 = 도심에서 바깥으로 나가는 막차 한 편).
그 파일은 고치지 않고, 도심 기준점만 여기서 더합니다.

입력 (모두 저장소 안 파일):
  data/out/regional/<도시>/stations.json            역 좌표
  data/out/regional/<도시>/lines.json               노선 색
  data/out/regional/<도시>/last_trains*.json        역별 막차 (서울과 같은 형식, KRIC)
출력:
  data/out/regional/radial_rays_regional.json      radial_rays.json 과 같은 모양 ("cities" 아래 네 도시)

실행:  python3 pipeline/build_radial_regional.py
표준 라이브러리만 씁니다.
"""
import importlib.util
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REG = os.path.join(ROOT, 'data', 'out', 'regional')
OUT = os.path.join(REG, 'radial_rays_regional.json')

# 서울(서울시청)과 같은 기준: 각 도시 시청. radial.js 의 지방 도시 centerKo 와 같은 곳이어야 합니다.
CENTERS = {
    'busan': (35.1798, 129.0750),    # 부산시청
    'daegu': (35.8714, 128.6014),    # 대구시청
    'gwangju': (35.1601, 126.8514),  # 광주시청
    'daejeon': (36.3504, 127.3845),  # 대전시청
}
# 노선 id → (이름, 배지 글자). 색은 lines.json 값을 그대로 씁니다.
NAMES = {
    'busan': {'1': ('1호선', '1'), '2': ('2호선', '2'), '3': ('3호선', '3'), '4': ('4호선', '4'),
              'BGL': ('부산김해경전철', '김해'), 'DH': ('동해선', '동해')},
    'daegu': {'1': ('1호선', '1'), '2': ('2호선', '2'), '3': ('3호선', '3'), 'DG': ('대경선', '대경')},
    'gwangju': {'1': ('1호선', '1')},
    'daejeon': {'1': ('1호선', '1')},
}
FILES = ['last_trains.json', 'last_trains_saturday.json', 'last_trains_holiday.json']  # 평일 · 토 · 일


def load_builder():
    p = os.path.join(ROOT, 'pipeline', 'international', 'build_radial_rays.py')
    spec = importlib.util.spec_from_file_location('build_radial_rays', p)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.CENTERS.update(CENTERS)   # make_rays() 가 도심 기준점을 여기서 찾는다
    return mod


def city_rays(b, city):
    d = os.path.join(REG, city)
    st = {s['name']: s for s in json.load(open(os.path.join(d, 'stations.json'), encoding='utf-8'))}
    lines = json.load(open(os.path.join(d, 'lines.json'), encoding='utf-8'))
    days, miss = [], set()
    for fn in FILES:
        recs = []
        for r in json.load(open(os.path.join(d, fn), encoding='utf-8')):
            s = st.get(r['station'])
            if not s:
                miss.add(r['station'])
                continue
            recs.append((r['line'], r['dir'], r['dest'], r['station'], s['lat'], s['lon'], int(r['t'])))
        days.append(b.make_rays(city, recs, {n: (s['lat'], s['lon']) for n, s in st.items()}))
    if miss:
        print(f'  {city} 좌표 없는 역(제외): {len(miss)}')
    names = NAMES[city]
    return {
        'lines': {l['id']: l['color'] for l in lines if not l.get('excluded')},
        'names': {k: v[0] for k, v in names.items()},
        'badges': {k: v[1] for k, v in names.items()},
        'days': days,
        'h24': [[], [], []],   # 지방은 밤새 다니는 노선이 없다
    }


def main():
    b = load_builder()
    out = {
        'note': '지방 4개 도시 원형 막차 지도 자료. 규칙은 radial_rays.json 과 같음 (build_radial_rays.make_rays).',
        'source': 'KRIC 철도산업정보센터 도시철도 운행정보 (예정 시간표) · data/out/regional',
        'cities': {c: city_rays(b, c) for c in CENTERS},
    }
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    for c, v in out['cities'].items():
        print(c, '선 개수 (평일/토/일):', ' / '.join(str(len(x)) for x in v['days']))
    print('→', os.path.relpath(OUT, ROOT), os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    main()
