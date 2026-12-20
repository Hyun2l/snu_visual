# 도입부 지구(intro-px/index.html) 자료
# 쓰기: makcha-web 폴더에서  python3 tools/geo/globe.py data/raw/ne data/raw/nasa   (numpy, pillow, scipy 필요)
#   data/raw/ne    Natural Earth 10m 육지·강 (공개 자료)
#   data/raw/nasa  NASA 공개 자료: BlackMarble_2016_3km.jpg · BlackMarble_2016_D1.jpg (assets.science.nasa.gov, 144898)
#                  bm_world/asia/korea.jpg = GIBS WMS 의 BlueMarble_ShadedRelief_Bathymetry (아래 LEV 와 같은 범위)
# land*.webp: 해안선까지 거리 (128 = 해안선, 밝을수록 육지 안쪽, 한 칸 = 16). 거리로 저장해서 크게 늘려도 선이 깨지지 않는다
# lite*.webp: 위성이 찍은 밤 불빛 · terra*.webp: 땅과 바다
import struct, sys
import numpy as np
from scipy import ndimage
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt as edt
R, N = sys.argv[1].rstrip("/") + "/", sys.argv[2].rstrip("/") + "/"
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
area = lambda p: 0.5 * np.sum(p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1])
LEV = [("0", (-180, 180), (-90, 90), 360 / 4096), ("1", (95, 150), (15, 55), 0.02), ("2", (124, 132), (33, 39.5), 0.004)]
for name, (x0, x1), (y0, y1), d in LEV:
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
    print("해안선", name, W, H)
# 불빛: NASA Black Marble 2016 (실제 위성 야경). 붉은 채널에서 어두운 땅 밝기를 빼면 불빛만 남는다
Image.MAX_IMAGE_PIXELS = None
world, d1 = Image.open(N + "BlackMarble_2016_3km.jpg"), Image.open(N + "BlackMarble_2016_D1.jpg")   # D1 = 동경 90~180°, 북위 0~90°
def lights(im, name, q):
    a = np.asarray(im.convert("RGB")).astype(np.float32)[:, :, 0]
    top = a - ndimage.grey_opening(a, (5, 1)); a = a - ndimage.grey_dilation(ndimage.grey_opening(top, (1, 13)), (3, 5))   # 위성이 남긴 가로줄 잡티 지우기
    Image.fromarray((np.clip((a - 34) / 221, 0, 1) * 255).astype(np.uint8)).save(f"intro-px/data/lite{name}.webp", quality=q, method=6)
k = 21600 / 90
cut = lambda x0, x1, y0, y1: d1.crop((round((x0 - 90) * k), round((90 - y1) * k), round((x1 - 90) * k), round((90 - y0) * k)))
lights(world.resize((4096, 2048), Image.LANCZOS), "0", 72)
lights(cut(95, 150, 15, 55).resize((2750, 2000), Image.LANCZOS), "1", 72)
lights(cut(124, 132, 33, 39.5).filter(ImageFilter.GaussianBlur(1.1)), "2", 80)   # 원본의 계단 모양을 살짝 편다
# 땅·바다: NASA Blue Marble (산맥 그림자, 바다 깊이)
for name, f, size, q in [("0", "bm_world.jpg", (2048, 1024), 62), ("1", "bm_asia.jpg", (2048, 1490), 62), ("2", "bm_korea.jpg", (1600, 1300), 66)]:
    Image.open(N + f).convert("RGB").resize(size, Image.LANCZOS).save(f"intro-px/data/terra{name}.webp", quality=q, method=6)
# 수도권 길: 버스 노선이 지나는 정류장을 차례로 이은 실제 도로 모양 (T-Data 「TBIS_MS 노선-정류장·정류장 마스터」, build.py 와 같은 원본)
# 위성 사진 한 점이 500m라 서울 가까이에서는 이 길을 따라 불을 켠다. 많은 노선이 지나는 길일수록 밝게
import csv, math
from collections import defaultdict
B = R.replace("/ne/", "/"); x0, x1, y0, y1, d, S = 126.35, 127.60, 36.98, 37.98, 0.0005, 3
W, H = round((x1 - x0) / d), round((y1 - y0) / d)
stop = {r["정류장ID"]: (float(r["좌표X"]), float(r["좌표Y"])) for r in csv.DictReader(open(B + "bus_stops.csv", encoding="utf-8-sig")) if r["좌표X"]}
route = defaultdict(list)
for r in csv.DictReader(open(B + "bus_route_nodes.csv", encoding="utf-8-sig")): route[r["노선ID"]].append((int(r["정류장순번"]), r["노드ID"]))
use = defaultdict(int)
for v in route.values():
    v.sort()
    for (_, a), (_, b) in zip(v, v[1:]):
        if a in stop and b in stop: use[tuple(sorted((a, b)))] += 1
km = lambda a, b: math.hypot((a[0] - b[0]) * 88.5, (a[1] - b[1]) * 111)
im = Image.new("L", (W * S, H * S), 0); dr = ImageDraw.Draw(im); n = 0
Q = lambda p: ((p[0] - x0) / d * S, (y1 - p[1]) / d * S)
# 서울 버스 자료에 없는 경기·인천 길: 길을 따라 늘어선 정류장을 가장 가까운 둘과 잇는다 (500m 안)
from scipy.spatial import cKDTree
P = np.array(list(stop.values())); dd, ii = cKDTree(P * [88.5, 111]).query(P * [88.5, 111], k=4, distance_upper_bound=.5)
for a in range(len(P)):
    for far, b in zip(dd[a][1:], ii[a][1:]):
        if far < .5: dr.line([Q(P[a]), Q(P[b])], fill=66, width=2)
for (a, b), c in sorted(use.items(), key=lambda t: t[1]):
    if km(stop[a], stop[b]) > 1.3: continue   # 고속도로 구간은 정류장 사이가 멀어 직선으로 이으면 실제 길과 다르다
    dr.line([Q(stop[a]), Q(stop[b])], fill=min(255, 70 + int(55 * math.log2(1 + c))), width=2 if c < 6 else 4); n += 1
for p in stop.values():
    X, Y = Q(p); dr.ellipse([X - 2, Y - 2, X + 2, Y + 2], fill=255)
im.resize((W, H), Image.BOX).save("intro-px/data/road.webp", quality=45, method=6)
print("길", W, H, n, "구간, 정류장", len(stop))
