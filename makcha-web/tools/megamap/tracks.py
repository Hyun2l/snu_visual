"""python3 tools/megamap/tracks.py <메가맵.pen> — 02 레이어의 빛 경로만 추출."""
import json
import math
import re
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
page = json.loads(Path(sys.argv[1]).read_text())['children'][0]
layer = next(c for c in page['children'] if c.get('name', '').startswith('02 ·'))
source = '\n'.join((root / 'js' / (name + '.js')).read_text() for name in ('data', 'rail', 'geo'))
data = json.loads(subprocess.check_output(['node'], input=source +
    '\nconsole.log(JSON.stringify({st:MAP.st,lines:MAP.lines}));', text=True))
nodes = {}
tracks = {}
for group in layer['children']:
    if group['name'] == '지하철역 노드':
        for sub in group['children']:
            for n in sub['children']:
                name = n['name'].split(' ·')[0]
                nodes[name] = (n['x'] + n['width']/2, n['y'] + n['height']/2)
        continue
    geometry = group['children'][1]['geometry']
    # 원본의 M은 절대 위치, m과 l은 직전 꼭짓점에서 이동한 거리.
    assert set(re.findall('[a-zA-Z]', geometry)) <= set('Mml')
    paths = []
    x = y = 0
    for op, values in re.findall('([Mml])([^Mml]+)', geometry):
        if op != 'l':
            paths.append([])
        numbers = list(map(float, re.findall(r'-?[0-9.]+', values)))
        for a, b in zip(numbers[::2], numbers[1::2]):
            if op == 'M':
                x, y = a, b
            else:
                x, y = x+a, y+b
            paths[-1].append((round(x, 2), round(y, 2)))
    tracks[group['name']] = paths

# 같은 이름의 다른 지역 역과 잘못 연결되지 않도록 위치도 확인한다.
coords = {}
ids = {}
for i, (name, x, y, *_) in enumerate(data['st']):
    ids[x, y] = i
    app = ((x+72.73)*15530/864.9, (y-44.64)*12875/719.19)
    candidates = [nodes[k] for k in (name+'역', name) if k in nodes]
    point = min(candidates or list(nodes.values()), key=lambda p: math.dist(app, p))
    if math.dist(app, point) < (180 if candidates else 60):
        coords[i] = point

edges = {}
for line in data['lines']:
    for x, y, u, v, *_ in line['s']:
        a, b = ids[x, y], ids[u, v]
        if a not in coords or b not in coords:
            continue
        best = 100
        for path in tracks.get(line['name'], []):
            i, j = [min(range(len(path)), key=lambda k: math.dist(path[k], coords[n])) for n in (a,b)]
            error = max(math.dist(path[i], coords[a]), math.dist(path[j], coords[b]))
            if i == j or error >= best:
                continue
            part = path[i:j+1] if i < j else path[j:i+1][::-1]
            if sum(math.dist(p,q) for p,q in zip(part,part[1:])) > 4*math.dist(coords[a],coords[b]):
                continue
            best = error
            edges[f"{line['name']}:{a}:{b}"] = part
out = root / 'js' / 'tracks.js'
out.write_text('// tools/megamap/tracks.py로 추출한 메가맵 v1 표시 좌표\nconst TRACKS = ' +
               json.dumps(dict(points=coords, edges=edges), ensure_ascii=False, separators=(',', ':')) + ';\n')
print(len(coords), len(edges))
