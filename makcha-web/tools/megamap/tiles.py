"""메가맵 레이어 PNG → 타일 피라미드 (512px, 6단계, WebP)

쓰는 법 (저장소 밖에 둔 레이어 원본 폴더를 넣는다. 원본 PNG 는 커밋하지 않는다):
  python3 makcha-web/tools/megamap/tiles.py ~/Documents/kdt14th-visual/megamap/export/layers v1

- 입력: 01.png ~ 07.png (pen.dev 메가맵에서 배율 1로 내보낸 15530 x 12875 레이어)
- 출력: makcha-web/megamap/tiles/<버전>/<레이어>/<단계>/<x>_<y>.webp 와 tiles/<버전>/tiles.json
- 단계 5 = 원본, 4 = 1/2 ... 0 = 1/32. 줄일 때 Image.BOX.
- 타일마다 무손실 WebP 와 품질 90 WebP 를 만들어 작은 쪽을 저장한다.
- 완전히 투명한 타일은 저장하지 않고 tiles.json 에 '없음'으로 적는다.
- 그림을 다시 자를 땐 버전 이름을 바꾼다 (GitHub Pages 캐시 때문에 옛 타일이 섞이지 않게).
"""
import io, json, os, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
TILE, LEVELS = 512, 6
LAYERS = {
    '01': {'name': '서울 야경 배경', 'off': [0, 0], 'show': True},
    '02': {'name': '지하철 노선', 'off': [0, 0], 'show': True},
    '03': {'name': '입체 랜드마크', 'off': [0, 0], 'show': True},
    '04': {'name': '지명', 'off': [-110, -34], 'show': True},  # 04 프레임만 (1410,4129) 에 있음
    '05': {'name': '역명', 'off': [0, 0], 'show': True},
    '06': {'name': '랜드마크 이름', 'off': [0, 0], 'show': True},
    '07': {'name': '노란 네모 위치 표시', 'off': [0, 0], 'show': False},  # pen.dev 문서에서도 숨김
}


def best_webp(t):
    a = io.BytesIO(); t.save(a, 'WEBP', lossless=True, method=6)
    b = io.BytesIO(); t.save(b, 'WEBP', quality=90, method=6)
    return min(a.getvalue(), b.getvalue(), key=len)


def cut(args):
    src, key, out = args
    im = Image.open(os.path.join(src, key + '.png'))
    im = im.convert('RGB') if key == '01' else im.convert('RGBA')
    W, H = im.size
    levels, empty, total = [], [], 0
    for z in range(LEVELS - 1, -1, -1):
        w, h = im.size
        cols, rows = -(-w // TILE), -(-h // TILE)
        d = os.path.join(out, key, str(z)); os.makedirs(d, exist_ok=True)
        miss = []
        for y in range(rows):
            for x in range(cols):
                t = im.crop((x * TILE, y * TILE, min(w, (x + 1) * TILE), min(h, (y + 1) * TILE)))
                if t.mode == 'RGBA' and t.getchannel('A').getbbox() is None:
                    miss.append(f'{x}_{y}'); continue
                data = best_webp(t); total += len(data)
                open(os.path.join(d, f'{x}_{y}.webp'), 'wb').write(data)
        levels.append({'z': z, 'w': w, 'h': h, 'cols': cols, 'rows': rows, 'empty': miss})
        empty.append(len(miss))
        if z:
            im = im.resize(((w + 1) // 2, (h + 1) // 2), Image.BOX)
    levels.sort(key=lambda l: l['z'])
    print(key, 'tiles', sum(l['cols'] * l['rows'] for l in levels) - sum(empty), 'MB', round(total / 1e6, 1), flush=True)
    return key, {'w': W, 'h': H, 'levels': levels}


def main():
    src, ver = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'v1'
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(here, '..', '..', 'megamap', 'tiles', ver)
    os.makedirs(out, exist_ok=True)
    with ProcessPoolExecutor(max_workers=4) as ex:
        res = dict(ex.map(cut, [(src, k, out) for k in LAYERS]))
    man = {'tile': TILE, 'levels': LEVELS, 'width': res['01']['w'], 'height': res['01']['h'],
           'geo': {'lon0': 126.755, 'lon_span': 0.44, 'lat0': 37.71, 'lat_span': 0.29},
           'layers': [dict(id=k, **LAYERS[k], **res[k]) for k in LAYERS]}
    json.dump(man, open(os.path.join(out, 'tiles.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print('done', out)


if __name__ == '__main__':
    main()
