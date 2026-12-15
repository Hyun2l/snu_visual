# 대합실 세 번째 공간 '출구 앞' 배경 (448×250 픽셀 그림) → img/exit.png
# 실행: python3 tools/draw_exit.py img/exit.png  (Pillow 필요)
# 자정 넘은 낙성대역 3번 출구 앞: 뒤쪽 길 건너 편의점·가게, 가운데 찻길과 빈 택시, 앞쪽 보도(캐릭터가 걷는 바닥),
# 왼쪽 지하철 출입구, 오른쪽 심야버스 정류장. 사람과 글자는 그리지 않는다(앱이 얹는다).
# 바닥은 승강장·룸처럼 한 점 투시: 소실점 (224, 112), 보도 뒤 끝 y=154.
import random, sys
from PIL import Image, ImageDraw

W, H = 448, 250
VX, VY = 224, 112
rnd = random.Random(7)
im = Image.new('RGB', (W, H)); px = im.load(); d = ImageDraw.Draw(im)
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]

def mix(a, b, t): return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
def hexc(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
def band(y0, y1, c0, c1, steps=6):            # 계단식 그라데이션 + 디더
    for y in range(y0, y1):
        t = (y - y0) / max(1, y1 - y0 - 1) * (steps - 1)
        for x in range(W):
            k = int(t) + (1 if (t - int(t)) * 16 > BAYER[y % 4][x % 4] else 0)
            px[x, y] = mix(c0, c1, min(steps - 1, k) / (steps - 1))
def rect(x0, y0, x1, y1, c): d.rectangle([x0, y0, x1 - 1, y1 - 1], fill=hexc(c) if isinstance(c, str) else c)
def glow(cx, cy, rx, ry, col, amt):             # 불빛 웅덩이: 칸마다 밝게 (계단 4단 + 디더)
    col = hexc(col)
    for y in range(max(0, int(cy - ry)), min(H, int(cy + ry) + 1)):
        for x in range(max(0, int(cx - rx)), min(W, int(cx + rx) + 1)):
            r = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            if r >= 1: continue
            t = (1 - r) * 4; k = int(t) + (1 if (t - int(t)) * 16 > BAYER[y % 4][x % 4] else 0)
            px[x, y] = mix(px[x, y], col, amt * min(4, k) / 4)

# 1) 하늘
band(0, 120, hexc('#05071A'), hexc('#1B2142'), 7)
for _ in range(40):
    x, y = rnd.randrange(W), rnd.randrange(0, 70)
    px[x, y] = hexc('#C8D0F0') if rnd.random() < .3 else hexc('#6A75A8')
rect(372, 22, 380, 30, '#F2E6C0'); rect(371, 24, 381, 28, '#F2E6C0'); rect(376, 23, 380, 27, '#C9BB92')   # 달

# 2) 먼 빌딩 실루엣과 창문
x = 0
while x < W:
    w = rnd.randrange(18, 44); top = rnd.randrange(30, 78)
    rect(x, top, x + w, 120, '#0C1026')
    for wy in range(top + 4, 112, 6):
        for wx in range(x + 3, x + w - 3, 5):
            if rnd.random() < .16: rect(wx, wy, wx + 2, wy + 2, rnd.choice(['#FFC873', '#FFC873', '#9EC4FF', '#FFE4A8']))
    x += w + rnd.randrange(0, 4)

# 3) 길 건너 가게 줄 (밑단 y=118)
rect(0, 70, W, 118, '#151A30')
for x0, x1 in [(120, 182), (186, 246)]:      # 셔터 내린 가게
    rect(x0, 84, x1, 118, '#2A2F40')
    for y in range(86, 117, 3): rect(x0 + 2, y, x1 - 2, y + 1, '#3A4054')
    rect(x0, 76, x1, 84, '#20263A')
# 편의점 (밝은 유리창 + 차양 + 간판 자리)
rect(250, 68, 342, 118, '#1E2438')
rect(252, 70, 340, 80, '#EAF6FF'); rect(254, 72, 338, 78, '#CFE7FF')                 # 간판(글자는 앱이 얹음)
for i, x in enumerate(range(250, 342, 8)): rect(x, 81, x + 8, 87, '#2E9E8A' if i % 2 else '#E9F3F0')   # 차양 줄무늬
rect(254, 88, 338, 116, '#FFF1C8')
for y in (95, 103, 111): rect(256, y, 336, y + 1, '#E2C88C')                          # 선반
for _ in range(70):
    x, y = rnd.randrange(257, 335), rnd.choice([92, 93, 100, 101, 108, 109])
    rect(x, y, x + 2, y + 2, rnd.choice(['#E8403A', '#3F6FE8', '#4CC764', '#F5C431', '#FFFFFF']))
rect(292, 88, 300, 116, '#B9D9E8')                                                   # 문
rect(342, 74, 448, 118, '#1A1E32')
rect(350, 78, 408, 88, '#7A1E16'); rect(352, 80, 406, 86, '#E05A3A')                  # 치킨집 간판(빈 자리)
rect(352, 92, 404, 116, '#5A2A18'); rect(354, 94, 402, 114, '#C8783A')
rect(0, 76, 116, 118, '#12162A')

# 4) 찻길
band(118, 150, hexc('#1A1C26'), hexc('#262833'), 4)
for x in range(0, W, 26): rect(x + 6, 133, x + 18, 135, '#B8BCC8')                   # 차선
glow(296, 124, 70, 10, '#FFE9B0', .35)                                                 # 편의점 불빛이 찻길에 비침
# 빈 택시
rect(148, 128, 218, 144, '#2A1408'); rect(150, 129, 216, 142, '#E8892A'); rect(160, 120, 204, 129, '#2A1408'); rect(162, 121, 202, 128, '#F0A050')
rect(165, 122, 181, 127, '#36506A'); rect(183, 122, 199, 127, '#36506A')              # 창
rect(176, 116, 188, 120, '#FF5A4A')                                                    # 지붕 '빈차' 불
glow(182, 118, 14, 6, '#FF6A5A', .5)
rect(150, 140, 216, 142, '#7A3E14'); rect(154, 141, 166, 147, '#0A0A0E'); rect(198, 141, 210, 147, '#0A0A0E')   # 바퀴
rect(214, 132, 218, 136, '#FFF4D0'); glow(226, 134, 16, 5, '#FFF4D0', .4)            # 전조등

# 5) 연석과 보도 (캐릭터가 걷는 바닥)
rect(0, 150, W, 153, '#8A8F9A'); rect(0, 153, W, 155, '#4A4E58')
band(155, 250, hexc('#3A3846'), hexc('#5E5A66'), 6)
y, gap = 155.0, 5.0                                                                    # 보도블록 가로줄 (앞으로 올수록 넓게)
while y < H:
    rect(0, int(y), W, int(y) + 1, '#2A2834'); gap *= 1.28; y += gap
for bx in range(-900, W + 900, 52):                                                    # 세로줄은 소실점으로
    for yy in range(155, H):
        t = (yy - VY) / (H - VY); xx = round(VX + (bx - VX) * t)
        if 0 <= xx < W: px[xx, yy] = hexc('#2A2834')
for lx, ly in [(138, 196), (296, 200)]: glow(lx, ly, 74, 30, '#FFD9A0', .42)            # 가로등 불빛 웅덩이

# 6) 왼쪽: 지하철 출입구
rect(6, 96, 122, 100, '#1E3A2A'); rect(4, 92, 124, 97, '#3CB44A')                     # 지붕(2호선 초록)
for x in (8, 118): rect(x, 98, x + 4, 176, '#2E3440')
rect(12, 100, 118, 176, '#16242A')                                                     # 유리벽 안쪽 어둠
for i, yy in enumerate(range(112, 176, 6)):                                            # 내려가는 계단
    rect(26 + i * 2, yy, 104 - i * 2, yy + 2, mix(hexc('#5A6068'), hexc('#1A1E26'), i / 10))
rect(12, 100, 18, 176, '#2A4A50'); rect(112, 100, 118, 176, '#2A4A50')                  # 옆 유리
glow(64, 104, 44, 8, '#FFF1C8', .35)
rect(18, 50, 66, 76, '#0E1A12'); rect(20, 52, 64, 74, '#EAF6EC')                       # 출구 간판(글자는 앱이 얹음)
rect(40, 76, 44, 92, '#2E3440')
rect(0, 176, 126, 180, '#22262E')

# 7) 오른쪽: 심야버스 정류장
rect(326, 96, 446, 102, '#2A2F3A'); rect(328, 102, 444, 104, '#FFF4D8')                # 지붕 + 아래 조명
for x in (330, 440): rect(x, 102, x + 3, 180, '#3A404C')
rect(333, 104, 440, 150, '#1C2A3A'); rect(335, 106, 405, 148, '#22344A')               # 뒤 유리
rect(408, 108, 438, 168, '#0E1018'); rect(410, 110, 436, 166, '#D8ECFF')               # 노선도 광고판(밝음)
for yy in range(116, 162, 7): rect(413, yy, 433, yy + 1, '#8AA8C8')
rect(340, 156, 402, 160, '#7A5A3A'); rect(342, 160, 346, 170, '#3A404C'); rect(396, 160, 400, 170, '#3A404C')   # 의자
glow(388, 168, 60, 16, '#FFF4D8', .3)
rect(312, 58, 316, 176, '#3A404C'); rect(304, 44, 324, 64, '#0E1A2A'); rect(306, 46, 322, 62, '#5CC4F0')   # 정류장 표지

# 8) 가로등
for lx in (138, 296):
    rect(lx - 1, 46, lx + 2, 154, '#2A2E38'); rect(lx - 8, 42, lx + 9, 47, '#2A2E38')
    rect(lx - 6, 47, lx + 7, 50, '#FFE9B8'); glow(lx, 50, 22, 12, '#FFE2A0', .45)

# 9) 앞쪽 소품: 쓰레기통, 웅덩이
rect(236, 168, 250, 186, '#2A2E38'); rect(237, 169, 249, 172, '#4A5060')
rect(196, 214, 250, 220, '#2C3A52'); rect(204, 215, 240, 217, '#6E86B0')

im.save(sys.argv[1] if len(sys.argv) > 1 else 'img/exit.png', optimize=True)
print('ok', im.size)
