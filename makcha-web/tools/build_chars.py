# 대합실 캐릭터 시트 만들기: img/sprite1-t.png(승강장 캐릭터 8종) → img/chars.png
# 실행: python3 tools/build_chars.py img/sprite1-t.png img/chars.png  (Pillow 필요). 출력 숫자 = js/looks.js 의 GEO
# 윗줄 = 캐릭터(프레임 사이 떨어진 부스러기 제거), 아랫줄 = 색을 바꿔도 되는 픽셀(흰색) 마스크
# 얼굴·손(살색), 얼굴 가까이의 다른 색(볼·부리·머리카락), 흰색·검은 선은 마스크에서 뺀다.
import sys, colorsys, json
from collections import Counter
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
SK = (253, 200, 163)
def dist(a, b): return sum((x - y) ** 2 for x, y in zip(a, b)) ** .5
sheet = Image.new('RGBA', (960, 240), (0, 0, 0, 0)); geo = []
for f in range(8):
    fr = im.crop((f * 120, 0, f * 120 + 120, 120)); W = fr.load()
    on = lambda x, y: 0 <= x < 120 and 0 <= y < 120 and W[x, y][3] > 0
    # 1) 떨어진 부스러기(가장 큰 덩어리의 10% 미만) 지우기
    seen, comps = set(), []
    for y in range(120):
        for x in range(120):
            if (x, y) in seen or not on(x, y): continue
            comp, st = [], [(x, y)]
            while st:
                p = st.pop()
                if p in seen or not on(*p): continue
                seen.add(p); comp.append(p); st += [(p[0]+1, p[1]), (p[0]-1, p[1]), (p[0], p[1]+1), (p[0], p[1]-1)]
            comps.append(comp)
    big = max(len(c) for c in comps)
    for comp in comps:
        if len(comp) < big * 0.1:
            for p in comp: W[p] = (0, 0, 0, 0)
    # 2) 얼굴(살색 덩어리) 찾기
    thr = 14 if f == 7 else 30
    skin = lambda x, y: on(x, y) and dist(W[x, y][:3], SK) < thr
    # 가장 큰 살색 덩어리 = 얼굴 (손·귀 안쪽은 작다)
    comp, done = set(), set()
    for y in range(20, 90):
        for x in range(120):
            if (x, y) in done or not skin(x, y): continue
            c, st = set(), [(x, y)]
            while st:
                p = st.pop()
                if p in c or not skin(*p): continue
                c.add(p); st += [(p[0]+1, p[1]), (p[0]-1, p[1]), (p[0], p[1]+1), (p[0], p[1]-1)]
            done |= c
            if len(c) > len(comp): comp = c
    rows = {}
    for x, y in comp: a = rows.setdefault(y, [x, x]); a[0] = min(a[0], x); a[1] = max(a[1], x)
    face = {(x, y) for y, (a, b) in rows.items() for x in range(a, b + 1)}
    near = {(x + dx, y + dy) for x, y in face for dx in range(-6, 7) for dy in range(-6, 7)}
    # 3) 바꿀 수 있는 픽셀 후보와 대표 색상(가장 많은 색상)
    def hsv(p): r, g, b, a = W[p]; return colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    cand = [(x, y) for y in range(120) for x in range(120) if on(x, y) and not skin(x, y) and (x, y) not in face and hsv((x, y))[2] >= .3 and hsv((x, y))[1] >= .2]
    main = Counter(round(hsv(p)[0] * 24) % 24 for p in cand).most_common(1)[0][0] / 24
    hd = lambda h: min(abs(h - main), 1 - abs(h - main))
    M = Image.new('RGBA', (120, 120), (0, 0, 0, 0)); MW = M.load()
    for p in cand:
        if p in near and hd(hsv(p)[0]) > .08: continue      # 얼굴 가까이의 다른 색(볼·부리·머리카락)은 그대로
        MW[p] = (255, 255, 255, 255)
    sheet.alpha_composite(fr, (f * 120, 0)); sheet.alpha_composite(M, (f * 120, 120))
    # 4) 소품 자리: 얼굴 상자와 두 눈
    ys = sorted(rows); y0, y1 = ys[0], ys[-1]; x0 = min(a for a, b in rows.values()); x1 = max(b for a, b in rows.values())
    eyes = [(x, y) for (x, y) in face if not skin(x, y) and hsv((x, y))[2] < .25 and y < (y0 + y1) / 2 + 4]
    L = [p for p in eyes if p[0] < (x0 + x1) / 2]; R = [p for p in eyes if p[0] >= (x0 + x1) / 2]
    c = lambda P: (round(sum(p[0] for p in P) / len(P)), round(sum(p[1] for p in P) / len(P))) if P else None
    geo.append([x0, y0, x1, y1, *(c(L) or (x0 + 8, y0 + 12)), *(c(R) or (x1 - 8, y0 + 12))])
sheet.save(out, optimize=True)
print(json.dumps(geo))
