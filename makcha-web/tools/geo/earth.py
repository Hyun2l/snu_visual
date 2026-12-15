# 도입부 지구 장면 자료: Natural Earth(공개 자료) 육지·강·도시 → 경위도 격자 그림(마스크)과 불빛 밀도
# 입력: data/raw/ne/*  출력: intro-px/data/{land0,land1,land2}.png, {lite0,lite1,lite2}.png, levels.json
# 육지 마스크 1비트(흰색=육지), 불빛 8비트(도시 인구로 퍼뜨린 밀도). 화면 픽셀은 이 격자에 고정되어 확대해도 끓지 않음.
import struct, json, sys, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter
R = "data/raw/ne/"
def shp(path):
    b = open(path, "rb").read(); i = 100; out = []
    while i < len(b):
        n, L = struct.unpack(">2i", b[i:i + 8]); c = b[i + 8:i + 8 + L * 2]; i += 8 + L * 2
        t = struct.unpack("<i", c[:4])[0]
        if t == 1: out.append(("pt", struct.unpack("<2d", c[4:20]))); continue
        if t not in (3, 5): out.append((None, None)); continue
        np_, nn = struct.unpack("<2i", c[36:44]); parts = list(struct.unpack("<%di" % np_, c[44:44 + 4 * np_])) + [nn]
        pts = np.frombuffer(c[44 + 4 * np_:44 + 4 * np_ + 16 * nn], "<f8").reshape(-1, 2)
        out.append(("poly" if t == 5 else "line", [pts[parts[k]:parts[k + 1]] for k in range(np_)]))
    return out
def dbf(path):
    b = open(path, "rb").read(); n, hl, rl = struct.unpack("<xxxxIHH", b[:12]); f = []; o = 32
    while b[o] != 0x0D: nm = b[o:o + 11].split(b"\0")[0].decode(); f.append((nm, b[o + 16])); o += 32
    rows = []
    for k in range(n):
        r = b[hl + k * rl + 1:hl + (k + 1) * rl]; d = {}; p = 0
        for nm, ln in f: d[nm] = r[p:p + ln].decode("utf-8", "replace").strip(); p += ln
        rows.append(d)
    return rows
land = shp(R + "ne_10m_land/ne_10m_land.shp")
riv = shp(R + "ne_10m_rivers_lake_centerlines/ne_10m_rivers_lake_centerlines.shp")
rivd = dbf(R + "ne_10m_rivers_lake_centerlines/ne_10m_rivers_lake_centerlines.dbf")
pl = shp(R + "ne_10m_populated_places_simple/ne_10m_populated_places_simple.shp")
pld = dbf(R + "ne_10m_populated_places_simple/ne_10m_populated_places_simple.dbf")
area = lambda p: 0.5 * np.sum(p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1])
# 도시: 인구가 있는 곳 + 지하철역(서울 마지막 장면에서 지도와 같은 자리에 불이 켜지도록)
# 북한은 밤에 실제로 거의 어둡다 (위성 야경): 인구를 불빛으로 옮길 때 크게 줄인다
cities = [(g[1][0], g[1][1], float(d.get("pop_max") or 0) * (0.08 if "North Korea" in (d.get("adm0name") or "") else 1)) for g, d in zip(pl, pld) if g[0] == "pt"]
st = json.load(open(sys.argv[1]))  # [[lon, lat], ...] 수도권 역
cities += [(lo, la, 60000) for lo, la in st]
LEV = [  # 이름, 경도 범위, 위도 범위, 격자 한 칸(도)
    ("0", (-180, 180), (-90, 90), 360 / 4096),
    ("1", (95, 150), (15, 55), 0.02),
    ("2", (124, 132), (33, 39.5), 0.0025),
]
meta = []
for name, (x0, x1), (y0, y1), d in LEV:
    W, H = int(round((x1 - x0) / d)), int(round((y1 - y0) / d))
    P = lambda pts: [((x - x0) / d, (y1 - y) / d) for x, y in pts]
    im = Image.new("L", (W, H), 0); dr = ImageDraw.Draw(im)
    for t, parts in land:
        if t != "poly": continue
        for p in parts:
            if p[:, 0].max() < x0 - 1 or p[:, 0].min() > x1 + 1 or p[:, 1].max() < y0 - 1 or p[:, 1].min() > y1 + 1: continue
            dr.polygon(P(p), fill=255 if area(p) < 0 else 0)  # 시계방향=바깥(육지), 반대=구멍(호수)
    # 큰 강 (확대할수록 더 작은 강까지): 굵기는 실제 폭을 과장해 최소 1칸
    for (t, parts), dd in zip(riv, rivd):
        if t != "line": continue
        sr = float(dd.get("scalerank") or 9)
        if sr > {"0": 3, "1": 6, "2": 9}[name]: continue
        w = max(1, int(round({"0": 0.06, "1": 0.035, "2": 0.006}[name] / d)))
        if name == "2" and "Han" in (dd.get("name") or ""): w = max(w, int(round(0.009 / d)))
        for p in parts: dr.line(P(p), fill=0, width=w)
    im.convert("1").save(f"intro-px/data/land{name}.png", optimize=True)
    # 불빛 밀도: 인구 → 가우시안 (반지름은 인구의 제곱근에 비례, 격자 칸으로)
    li = np.zeros((H, W), np.float32)
    for lo, la, pop in cities:
        if pop < {"0": 300000, "1": 40000, "2": 5000}[name]: continue
        cx, cy = (lo - x0) / d, (y1 - la) / d
        if not (-50 < cx < W + 50 and -50 < cy < H + 50): continue
        rad_deg = 0.012 * math.sqrt(pop / 1e4) ** 0.9 + 0.01
        r = max(0.7, rad_deg / d); k = int(3 * r) + 1
        xs, ys = np.arange(int(cx) - k, int(cx) + k + 1), np.arange(int(cy) - k, int(cy) + k + 1)
        xs, ys = xs[(xs >= 0) & (xs < W)], ys[(ys >= 0) & (ys < H)]
        if not len(xs) or not len(ys): continue
        g = np.exp(-(((xs[None, :] - cx) ** 2 + (ys[:, None] - cy) ** 2) / (2 * r * r)))
        li[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1] += g * min(1.6, 0.5 + math.log10(max(pop, 1e3) / 1e3) * 0.35)
    li = np.clip(li / 1.2, 0, 1) ** 0.8
    Image.fromarray((li * 255).astype(np.uint8)).save(f"intro-px/data/lite{name}.png", optimize=True)
    meta.append({"name": name, "lon": [x0, x1], "lat": [y0, y1], "d": d, "w": W, "h": H})
    print(name, W, H, round(float((np.asarray(im) > 0).mean()), 3), round(float(li.mean()), 4))
json.dump(meta, open("intro-px/data/levels.json", "w"))
