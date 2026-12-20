# 도입부 지구(intro-px/index.html) 자료: Natural Earth(공개 자료) 육지·강·도시 → 해안선 거리 그림과 불빛 밀도 그림
# 쓰기: makcha-web 폴더에서  python3 tools/geo/globe.py data/raw/ne 역좌표.json   (numpy, pillow, scipy 필요)
#   역좌표.json = [[경도, 위도], ...] 수도권 역. 서울에 다가갈 때 지도와 같은 자리에 불이 켜지게 한다
# land*.webp: 해안선까지 거리 (128 = 해안선, 밝을수록 육지 안쪽, 한 칸 = 16). 거리로 저장해서 크게 늘려도 선이 깨지지 않는다
# lite*.webp: 도시 인구로 퍼뜨린 불빛 밀도
import json, math, struct, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt as edt
R = sys.argv[1].rstrip("/") + "/"
def shp(path):
    b = open(path, "rb").read(); i = 100; out = []
    while i < len(b):
        n, L = struct.unpack(">2i", b[i:i + 8]); c = b[i + 8:i + 8 + L * 2]; i += 8 + L * 2
        t = struct.unpack("<i", c[:4])[0]
        if t == 1: out.append(struct.unpack("<2d", c[4:20])); continue
        if t not in (3, 5): out.append([]); continue
        a, n = struct.unpack("<2i", c[36:44]); parts = list(struct.unpack("<%di" % a, c[44:44 + 4 * a])) + [n]
        pts = np.frombuffer(c[44 + 4 * a:44 + 4 * a + 16 * n], "<f8").reshape(-1, 2)
        out.append([pts[parts[k]:parts[k + 1]] for k in range(a)])
    return out
def dbf(path):
    b = open(path, "rb").read(); n, hl, rl = struct.unpack("<xxxxIHH", b[:12]); f = []; o = 32; rows = []
    while b[o] != 0x0D: f.append((b[o:o + 11].split(b"\0")[0].decode(), b[o + 16])); o += 32
    for k in range(n):
        r = b[hl + k * rl + 1:hl + (k + 1) * rl]; d = {}; p = 0
        for nm, ln in f: d[nm] = r[p:p + ln].decode("utf-8", "replace").strip(); p += ln
        rows.append(d)
    return rows
P = lambda n: R + n + "/" + n
land = shp(P("ne_10m_land") + ".shp")
riv, rivd = shp(P("ne_10m_rivers_lake_centerlines") + ".shp"), dbf(P("ne_10m_rivers_lake_centerlines") + ".dbf")
pl, pld = shp(P("ne_10m_populated_places_simple") + ".shp"), dbf(P("ne_10m_populated_places_simple") + ".dbf")
area = lambda p: 0.5 * np.sum(p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1])
# 북한은 밤에 실제로 거의 어둡다 (위성 야경): 인구를 불빛으로 옮길 때 크게 줄인다
cities = [(g[0], g[1], float(d.get("pop_max") or 0) * (0.08 if "North Korea" in (d.get("adm0name") or "") else 1)) for g, d in zip(pl, pld)]
cities += [(lo, la, 60000) for lo, la in json.load(open(sys.argv[2]))]
LEV = [("0", (-180, 180), (-90, 90), 360 / 4096, 300000), ("1", (95, 150), (15, 55), 0.02, 40000), ("2", (124, 132), (33, 39.5), 0.004, 5000)]
for name, (x0, x1), (y0, y1), d, least in LEV:
    W, H, S = round((x1 - x0) / d), round((y1 - y0) / d), 3   # S배로 크게 그려 해안선을 칸보다 곱게 잰다
    im = Image.new("L", (W * S, H * S), 0); dr = ImageDraw.Draw(im)
    Q = lambda pts: [((x - x0) / d * S, (y1 - y) / d * S) for x, y in pts]
    for parts in land:
        for p in parts:
            if len(p) < 3 or p[:, 0].max() < x0 - 1 or p[:, 0].min() > x1 + 1 or p[:, 1].max() < y0 - 1 or p[:, 1].min() > y1 + 1: continue
            dr.polygon(Q(p), fill=255 if area(p) < 0 else 0)   # 시계방향 = 육지, 반대 = 호수
    if name == "2":
        for parts, dd in zip(riv, rivd):
            if "Han" in (dd.get("name") or ""):
                for p in parts: dr.line(Q(p), fill=0, width=round(0.009 / d * S))
    m = np.asarray(im) > 0
    dist = (edt(m) - edt(~m)) / S
    dist = dist[S // 2::S, S // 2::S][:H, :W]
    Image.fromarray(np.clip(128 + dist * 16, 0, 255).astype(np.uint8)).save(f"intro-px/data/land{name}.webp", quality=82, method=6)
    li = np.zeros((H, W), np.float32)
    for lo, la, pop in cities:
        if pop < least: continue
        cx, cy = (lo - x0) / d, (y1 - la) / d
        if not (-50 < cx < W + 50 and -50 < cy < H + 50): continue
        r = max(0.8, (0.012 * math.sqrt(pop / 1e4) ** 0.9 + 0.01) / d); k = int(3 * r) + 1
        xs, ys = np.arange(int(cx) - k, int(cx) + k + 1), np.arange(int(cy) - k, int(cy) + k + 1)
        xs, ys = xs[(xs >= 0) & (xs < W)], ys[(ys >= 0) & (ys < H)]
        if not len(xs) or not len(ys): continue
        li[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1] += np.exp(-((xs[None] - cx) ** 2 + (ys[:, None] - cy) ** 2) / (2 * r * r)) * min(1.6, 0.5 + math.log10(max(pop, 1e3) / 1e3) * 0.35)
    li = np.clip(li / 1.2, 0, 1) ** 0.8
    Image.fromarray((li * 255).astype(np.uint8)).save(f"intro-px/data/lite{name}.webp", quality=80, method=6)
    print(name, W, H)
