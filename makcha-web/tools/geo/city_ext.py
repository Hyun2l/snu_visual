# 서울 밖(경기·인천)까지 지도 바닥 그림을 넓힌다: 역이 많은 곳일수록 불빛 점이 빽빽하게.
# 가운데 서울은 원래 그림(img/city-hd.png)을 그대로 넣고 가장자리를 부드럽게 섞는다.
# 입력: 역 좌표 json (node 로 뽑음), 출력: img/city-ext.png  (지도 좌표 X0..X1, Y0..Y1 을 덮음)
import sys, json, numpy as np
from PIL import Image
st = np.array(json.load(open(sys.argv[1]))["st"], float)
X0, Y0, X1, Y1 = -560, -440, 1340, 1340
S = 2.0                                     # 지도 1칸 = 2px
W, H = int((X1 - X0) * S), int((Y1 - Y0) * S)
CELL = 3                                    # 점 하나 3px (2px 점 + 1px 틈)
gw, gh = W // CELL + 1, H // CELL + 1
gx = X0 + (np.arange(gw) + .5) * CELL / S; gy = Y0 + (np.arange(gh) + .5) * CELL / S
GX, GY = np.meshgrid(gx, gy)
dens = np.zeros_like(GX)
for x, y in st:                              # 역 둘레 불빛 (가까울수록 진하게)
    d2 = (GX - x) ** 2 + (GY - y) ** 2
    dens += np.exp(-d2 / (2 * 28 ** 2)) + 0.35 * np.exp(-d2 / (2 * 70 ** 2))
dens = 1 - np.exp(-dens / 3.0)              # 서울 그림과 밀도를 맞춘다 (서울 그림: 점의 약 8%가 켜짐, 번화가 40~70%)
rng = np.random.default_rng(7)
def noise(scale, seed):
    r = np.random.default_rng(seed); n = np.zeros_like(GX)
    for k, a in ((1, .55), (2, .3), (4, .15)):
        g = r.random((int(gh * k / scale) + 3, int(gw * k / scale) + 3))
        img = Image.fromarray((g * 255).astype(np.uint8)).resize((gw, gh), Image.BICUBIC)
        n += a * np.asarray(img, float) / 255
    return n
park = noise(60, 3)                          # 산·공원 (초록, 불 꺼짐)
lit_p = 0.025 + 0.6 * dens ** 1.3
lit = rng.random(GX.shape) < lit_p
greenish = (park > 0.6) & (dens < 0.45)
PAL = np.array([(89, 59, 41), (108, 72, 50), (128, 78, 44), (150, 88, 45), (167, 103, 51), (193, 114, 53), (214, 134, 63), (246, 177, 82)])
lvl = np.clip((dens * 0.45 + rng.random(GX.shape) ** 1.6 * 0.6) * len(PAL), 0, len(PAL) - 1).astype(int)
col = np.zeros(GX.shape + (3,), np.uint8)
col[:] = (20, 23, 36)
col[lit] = PAL[lvl[lit]]
col[greenish & ~lit] = (34, 59, 42); col[greenish & lit & (rng.random(GX.shape) < .7)] = (34, 59, 42)
out = np.zeros((H, W, 3), np.uint8); out[:] = (8, 10, 17)
big = np.repeat(np.repeat(col, CELL, 0), CELL, 1)[:H, :W]
mask = np.zeros((CELL, CELL), bool); mask[:CELL - 1, :CELL - 1] = True
m = np.tile(mask, (gh, gw))[:H, :W]
out[m] = big[m]
base = Image.fromarray(out)
# 한강을 서울 그림 밖으로 이어 그린다 (서쪽 김포·강화 쪽, 동쪽 팔당 쪽, 대략의 모양)
from PIL import ImageDraw
dr = ImageDraw.Draw(base)
P = lambda pts: [((x - X0) * S, (y - Y0) * S) for x, y in pts]
for pts in ([(20, 328), (-80, 300), (-170, 250), (-260, 200), (-360, 150), (-560, 90)],
            [(860, 371), (930, 360), (1000, 330), (1080, 300), (1180, 290), (1340, 270)]):
    dr.line(P(pts), fill=(26, 38, 60), width=int(20 * S), joint="curve")
# 가운데 서울: 원래 그림을 같은 축척으로 넣고 가장자리 60px 을 섞는다
city = Image.open("img/city-hd.png").convert("RGB").resize((int(876 * S), int(753 * S)), Image.NEAREST)
cw, ch = city.size; F = 60
a = np.ones((ch, cw), float)
ramp = lambda n: np.clip(np.arange(n) / F, 0, 1)
a *= np.minimum(ramp(cw), ramp(cw)[::-1])[None, :]; a *= np.minimum(ramp(ch), ramp(ch)[::-1])[:, None]
ox, oy = int(-X0 * S), int(-Y0 * S)
region = np.asarray(base.crop((ox, oy, ox + cw, oy + ch)), float)
blend = (np.asarray(city, float) * a[..., None] + region * (1 - a[..., None])).astype(np.uint8)
base.paste(Image.fromarray(blend), (ox, oy))
q = base.quantize(colors=48, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
q.save("img/city-ext.png", optimize=True)
print("img/city-ext.png", base.size, "covers", (X0, Y0, X1 - X0, Y1 - Y0))
