# 낮은 해상도 도트 지도(292x251)를 촘촘한 고해상도 도트(칸 3px, 점 2px)로 다시 그린다
import sys, numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1], sys.argv[2]
K = 2.5                      # 원본 1칸 → 2.5칸
im = Image.open(src).convert('RGB')
W, H = int(im.width*K), int(im.height*K)
sm = im.filter(ImageFilter.GaussianBlur(0.6)).resize((W, H), Image.BICUBIC)
a = np.asarray(sm).astype(np.float32)
nn = np.asarray(im.resize((W, H), Image.NEAREST)).astype(np.float32)
a = a*0.6 + nn*0.4           # 부드러움과 원래 도트 결을 섞음
rng = np.random.default_rng(22)
lum = a.mean(axis=2, keepdims=True)
a *= (1 + rng.normal(0, .16, (H, W, 1)))          # 점마다 밝기 흔들기
warm = (a[..., 0] > a[..., 2]*1.6) & (lum[..., 0] > 70)
spark = warm & (rng.random((H, W)) < .07)          # 불 켜진 창문
a[spark] = a[spark]*1.35 + np.array([40, 30, 10])
a = np.clip(a*1.22, 0, 255)
P = 3
big = np.repeat(np.repeat(a, P, 0), P, 1)
mask = np.zeros((H*P, W*P), bool)
for dy in range(2):
    for dx in range(2):
        mask[dy::P, dx::P] = True
gap = np.array([6, 8, 14], np.float32)
big[~mask] = big[~mask]*0.18 + gap*0.82
img = Image.fromarray(big.astype(np.uint8)).quantize(96, method=Image.MEDIANCUT, dither=Image.NONE)
img.save(out, optimize=True)
print(img.size)
