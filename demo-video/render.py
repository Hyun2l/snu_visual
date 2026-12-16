#!/usr/bin/env python3
"""막차 대합실 — 서울 지하철의 하루를 사이버펑크 픽셀아트 영상으로 (1920x1080, 16:9).

위에서 내려다본 서울이 화면을 꽉 채운다. 건물 지붕 블록 + 창문 불빛 + 네온사인처럼 빛나는 노선.
새벽: 첫차가 지나가며 노선 네온이 깜빡이다 켜짐(호선 색) → 낮: 땅이 밝아지고 열차가 오감
→ 밤: 막차가 지난 역부터 네온이 깜빡이며 꺼짐 → 지하철이 다 꺼진 서울을 N버스 네온이 밝힘.
글씨는 없고 위쪽 가운데 시각 숫자만 있다.

사용법
  python3 demo-video/render.py                    # demo-video/makcha_day.mp4 만들기 (ffmpeg 필요)
  python3 demo-video/render.py --still 345 1470   # 05:45, 24:30 장면을 PNG 로 (확인용)

데이터
  역·노선·막차: data/out/ 에 있으면 그것, 없으면 data/fixtures/ (가짜 데이터)
  N버스 정류장: data/manual/nbus_stops.csv (실제, OA-1095)
  서울 구 경계: demo-video/geo/seoul_gu.json (southkorea/seoul-maps, 통계청 2013, Apache 2.0)
  화면은 지하철역 전체에 맞춘다. 노선·N버스는 화면 밖·서울 밖으로 나가도 된다.
  첫차 시각은 데이터가 없어 05:30 전후 출발로 연출한다. 건물 블록·창문은 장식(가짜 지형)이다.
"""
import argparse, colorsys, csv, json, math, subprocess, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
W, H, SCALE, FPS = 384, 216, 5, 30          # 픽셀 캔버스 384x216 → 5배 = 1920x1080
DUR = 46.0                                   # 영상 길이(초)

# ── 영상 시간(초) → 시계(분). 24시 넘으면 1440 이상 (막차 데이터 t 와 같은 방식)
TIMELINE = [(0, 280), (3.0, 318), (11.5, 410), (16.0, 1020), (21.0, 1300),
            (23.0, 1425), (35.0, 1522), (42.0, 1600), (DUR, 1625)]


def clock_at(sec):
    for (s0, m0), (s1, m1) in zip(TIMELINE, TIMELINE[1:]):
        if sec <= s1:
            u = (sec - s0) / (s1 - s0)
            u = u * u * (3 - 2 * u)              # 구간 경계에서 부드럽게
            return m0 + (m1 - m0) * u
    return TIMELINE[-1][1]


def hhmm(m):
    m = int(m) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def hx(c):
    return np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def daylight(m):
    """땅의 밝기 0(밤)~1(낮). 해 뜨는 방향·노을 없이 단순하게."""
    mm = m % 1440
    if mm < 330 or mm >= 1200:
        return 0.0
    if mm < 420:
        u = (mm - 330) / 90
    elif mm < 1080:
        return 1.0
    else:
        u = 1 - (mm - 1080) / 120
    return u * u * (3 - 2 * u)


def rnd(*k):
    """같은 입력이면 늘 같은 0~1 난수 (네온 깜빡임용)."""
    v = math.sin(sum(x * c for x, c in zip(k, (12.9898, 78.233, 37.719, 4.581)))) * 43758.5453
    return v - math.floor(v)


BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16 - 0.5
BAY = np.tile(BAYER, (H // 4 + 1, W // 4 + 1))[:H, :W][..., None]
CHECK = (np.add.outer(np.arange(H), np.arange(W)) % 2 == 0)


def posterize(img, step=10.0):
    """색을 step 단위로 끊고 4x4 점무늬로 섞는다 → 밤낮이 바뀔 때도 픽셀아트식."""
    return np.clip(np.floor(img / step + 0.5 + BAY) * step, 0, 255)


# ── 지도 투영: 위에서 내려다본 시점. 중심은 지하철 노선도 (fit_to_network 가 역 전체가 꽉 차게 맞춘다)
LON_C, LAT_C, KX, KY = 126.976, 37.562, 88.2, 110.5
PX, CX, CY = 9.4, W / 2, H / 2               # 1km = PX 픽셀


def fit_to_network(stations):
    """모든 역이 화면 안에 꽉 차도록 중심과 배율을 정한다. 노선·N버스는 화면 밖으로 나가도 된다."""
    global LON_C, LAT_C, PX
    lons = [s["lon"] for s in stations]
    lats = [s["lat"] for s in stations]
    LON_C, LAT_C = (min(lons) + max(lons)) / 2, (min(lats) + max(lats)) / 2
    wkm = (max(lons) - min(lons)) * KX or 1
    hkm = (max(lats) - min(lats)) * KY or 1
    PX = min((W - 24) / wkm, (H - 34) / hkm)    # 위쪽 시계 자리만 조금 비운다


def proj(lon, lat):
    return CX + (lon - LON_C) * KX * PX, CY - (lat - LAT_C) * KY * PX


def km(a, b):
    return math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY)


class Path_:
    """경도/위도 점 목록 → 길이(km)로 위치를 찾는 선."""

    def __init__(self, ll):
        self.ll = ll
        self.xy = [proj(*p) for p in ll]
        self.cum = [0.0]
        for a, b in zip(ll, ll[1:]):
            self.cum.append(self.cum[-1] + km(a, b))
        self.L = self.cum[-1]

    def at(self, s):
        s = min(max(s, 0), self.L)
        i = max(0, min(len(self.cum) - 2, int(np.searchsorted(self.cum, s)) - 1))
        seg = self.cum[i + 1] - self.cum[i] or 1
        u = (s - self.cum[i]) / seg
        (x0, y0), (x1, y1) = self.xy[i], self.xy[i + 1]
        return x0 + (x1 - x0) * u, y0 + (y1 - y0) * u

    def piece(self, s0, s1):
        """s0~s1 km 구간의 화면 좌표 꺾은선."""
        if s1 <= s0:
            return []
        pts = [self.at(s0)]
        for c, p in zip(self.cum, self.xy):
            if s0 < c < s1:
                pts.append(p)
        pts.append(self.at(s1))
        return pts


def chaikin(pts, n=3):
    for _ in range(n):
        out = [pts[0]]
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            out += [(ax * .75 + bx * .25, ay * .75 + by * .25), (ax * .25 + bx * .75, ay * .25 + by * .75)]
        pts = out + [pts[-1]]
    return pts


# ── 데이터 읽기
def load():
    dd = ROOT / "data/out" if (ROOT / "data/out/lines.json").exists() else ROOT / "data/fixtures"
    stations = {s["id"]: s for s in json.load(open(dd / "stations.json", encoding="utf-8"))}
    lines = [l for l in json.load(open(dd / "lines.json", encoding="utf-8")) if not l.get("excluded")]
    last = {}
    for r in json.load(open(dd / "last_trains.json", encoding="utf-8")):
        k = (r["station"], r["line"])
        last[k] = max(last.get(k, 0), r["t"])
    routes = {}
    with open(ROOT / "data/manual/nbus_stops.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            routes.setdefault(r["route"], []).append((int(r["seq"]), float(r["lon"]), float(r["lat"])))
    routes = {k: [(lo, la) for _, lo, la in sorted(v)] for k, v in routes.items()}
    gu = json.load(open(HERE / "geo/seoul_gu.json", encoding="utf-8"))
    return dd, stations, lines, last, routes, gu


def river_centerline(gu):
    """한강 = 강북 구와 강남 구가 맞닿은 경계선. 서울 밖(강서·강동 바깥 끝)은 구 외곽선을 이어 붙인다."""
    N = {"마포구", "용산구", "성동구", "광진구"}
    S = {"강서구", "영등포구", "동작구", "서초구", "강남구", "송파구", "강동구"}
    feats = {f["properties"]["name"]: f for f in gu["features"]}

    def rings(n):
        g = feats[n]["geometry"]
        return g["coordinates"] if g["type"] == "Polygon" else [r for p in g["coordinates"] for r in p]

    def dseg(p, a, b):
        px, py = (p[0] - a[0]) * KX, (p[1] - a[1]) * KY
        bx, by = (b[0] - a[0]) * KX, (b[1] - a[1]) * KY
        L = bx * bx + by * by
        t = 0 if L == 0 else max(0, min(1, (px * bx + py * by) / L))
        return math.hypot(px - t * bx, py - t * by)

    segs = [(a, b) for n in S for r in rings(n) for a, b in zip(r, r[1:])]
    pts = sorted({tuple(p) for n in N for r in rings(n) for p in r
                  if min(dseg(p, a, b) for a, b in segs) < 0.12})
    gs, gd = rings("강서구")[0], rings("강동구")[0]
    west = [(126.70, 37.655), (126.76, 37.628)] + [tuple(p) for p in gs[69:75]]
    east = [tuple(p) for p in gd[1:11]] + [(127.215, 37.572), (127.27, 37.56)]
    return chaikin(west + pts + east, 3)


# ── 팔레트: 칸 종류별 (밤 색, 낮 색). 레퍼런스처럼 남색·보라 계열
#  0 길  1~3 지붕(낮은→높은)  4 지붕 그늘  5 지붕 윗변 빛  6 서울 밖 길  7 서울 밖 지붕  8 한강  9 강 물결  10 서울 경계
PAL_NIGHT = np.array([hx(c) for c in ["090b26", "141846", "1b2058", "242a70", "0d1034", "343c96",
                                      "05061a", "0b0d2c", "04051a", "141c58", "171b4c"]])
PAL_DAY = np.array([hx(c) for c in ["5862a8", "8890d0", "9aa2dc", "aeb6ea", "6a72b8", "d4d8ff",
                                    "3c4488", "4c5498", "3448a0", "6e84d8", "6a72b8"]])


def build_static(gu, river_ll):
    rng = np.random.default_rng(7)
    seoul = Image.new("L", (W, H), 0)
    ds = ImageDraw.Draw(seoul)
    for f in gu["features"]:
        g = f["geometry"]
        for p in ([g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]):
            ds.polygon([proj(*q) for q in p[0]], fill=255)
    seoul = np.array(seoul) > 0
    # 서울 바깥 경계선(1픽셀)
    sh = np.zeros_like(seoul)
    sh[1:, :] |= seoul[1:, :] != seoul[:-1, :]
    sh[:, 1:] |= seoul[:, 1:] != seoul[:, :-1]
    border = sh & seoul
    river = Image.new("L", (W, H), 0)
    ImageDraw.Draw(river).line([proj(*p) for p in river_ll], fill=255, width=8, joint="curve")
    river = np.array(river) > 0

    # 건물 블록: 화면을 길(1~2픽셀)로 계속 나누어 지붕 블록을 만든다 (장식)
    code = np.zeros((H, W), np.int8)
    blocks = []

    def split(x0, y0, x1, y1, depth):
        w, h = x1 - x0, y1 - y0
        if w < 4 or h < 4:
            return
        if (w <= 8 and h <= 6) or (w <= 12 and h <= 9 and rng.random() < .3):
            blocks.append((x0, y0, x1, y1))
            return
        gap = 2 if depth < 4 else 1
        if w >= h * 1.3 or (w >= h / 1.3 and rng.random() < .5):
            cut = int(rng.integers(x0 + 3, max(x0 + 4, x1 - 3)))
            split(x0, y0, cut, y1, depth + 1)
            split(cut + gap, y0, x1, y1, depth + 1)
        else:
            cut = int(rng.integers(y0 + 3, max(y0 + 4, y1 - 3)))
            split(x0, y0, x1, cut, depth + 1)
            split(x0, cut + gap, x1, y1, depth + 1)

    split(0, 0, W, H, 0)
    # 높은 건물이 모이는 곳(도심·강남·여의도·잠실) 근처일수록 지붕이 밝은 단계
    hubs = [proj(126.978, 37.566), proj(127.028, 37.498), proj(126.925, 37.525), proj(127.100, 37.513)]
    hub_r = 45 * PX / 9.4
    windows, beacons = [], []
    for x0, y0, x1, y1 in blocks:
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
        inside = seoul[min(cy, H - 1), min(cx, W - 1)]
        if not inside:
            code[y0:y1, x0:x1] = 7
            code[y1 - 1, x0:x1] = 6
            if rng.random() < .25:
                windows.append((int(rng.integers(y0, y1 - 1)), int(rng.integers(x0, x1)), .35))
            continue
        near = min(math.hypot(cx - hx_, cy - hy) for hx_, hy in hubs)
        tall = np.clip(1.6 - near / hub_r + rng.normal(0, .5), 0, 2.4)
        t = 1 + int(tall)                                   # 1~3
        code[y0:y1, x0:x1] = t
        code[y1 - 1, x0:x1] = 4                             # 아래 변 그늘
        code[y0:y1, x1 - 1] = 4                             # 오른쪽 변 그늘
        if t >= 2:
            code[y0, x0:x1 - 1] = 5                         # 윗변 빛
        # 창문 불빛 후보
        for _ in range(int((x1 - x0) * (y1 - y0) * (.025 + .02 * t) + rng.random())):
            windows.append((int(rng.integers(y0 + 1, max(y0 + 2, y1 - 1))),
                            int(rng.integers(x0, max(x0 + 1, x1 - 1))), 1.0))
        if t == 3 and rng.random() < .35:                   # 고층 빌딩 꼭대기 빨간 항공등
            beacons.append((y0 + 1, x0 + 1, rng.uniform(0, 6.28)))
    code[river] = 8
    code[border & ~river] = 10

    st = {"code": code, "seoul": seoul, "river": river}
    # 강 물결 위치
    rv = np.argwhere(river)
    st["ripples"] = rv[rng.choice(len(rv), 140, replace=False)]
    st["ripple_ph"] = rng.uniform(0, 6.28, 140)
    # 창문: 위치, 켜지는 시각, 꺼지는 시각, 색
    wy = np.array([w[0] for w in windows])
    wx = np.array([w[1] for w in windows])
    keep = (wy >= 0) & (wy < H) & (wx >= 0) & (wx < W)
    keep &= ~river[np.clip(wy, 0, H - 1), np.clip(wx, 0, W - 1)]
    wy, wx = wy[keep], wx[keep]
    dim = np.array([w[2] for w in windows])[keep]
    n = len(wy)
    u = rng.random(n)
    st["win"] = {
        "y": wy, "x": wx, "dim": dim,
        "on": rng.uniform(1110, 1210, n),
        "off": np.where(u < .5, rng.uniform(1330, 1500, n), np.where(u < .82, rng.uniform(1500, 1600, n), 9999)),
        "early": rng.random(n) < .15,
        "col": np.array([hx("f2eaa8"), hx("cfe4ff"), hx("ffffff"), hx("ff9ad0")])[
            rng.choice(4, n, p=[.55, .25, .14, .06])],
    }
    st["beacons"] = beacons
    return st


def draw_base(st, m, sec):
    """건물 지붕 블록 + 한강 + 창문 + 항공등. 낮에는 팔레트가 밝아진다."""
    k = daylight(m)
    pal = PAL_NIGHT + (PAL_DAY - PAL_NIGHT) * k
    img = pal[st["code"]]
    # 강 물결: 가로로 짧은 줄이 반짝
    for (y, x), ph in zip(st["ripples"], st["ripple_ph"]):
        if math.sin(sec * 1.6 + ph) > -.1:
            for dx in range(3):
                if x + dx < W and st["river"][y, x + dx]:
                    img[y, x + dx] = pal[9]
    img = posterize(img, 8.0)
    night = 1 - k
    if night > .05:
        w = st["win"]
        lit = ((w["on"] <= m) & (m < w["off"])) | (w["early"] & (m < 400))
        flick = np.sin(sec * 9 + w["x"] * 3.1 + w["y"] * 1.7) > .97      # 아주 일부는 지직
        lit &= ~flick
        a = (night * w["dim"])[lit][:, None]
        yy, xx = w["y"][lit], w["x"][lit]
        img[yy, xx] = img[yy, xx] * (1 - a) + w["col"][lit] * a
    for y, x, ph in st["beacons"]:
        if math.sin(sec * 3.2 + ph) > .2:
            img[y, x] = hx("ff3050") * (.5 + .5 * night) + img[y, x] * (.5 - .5 * night)
    return img


# ── 네온: 점무늬 후광(밤) → 진한 테두리 → 호선 색 → 밝은 심지. 흐림(blur) 없이 픽셀로만
def neon_color(c):
    """노선 색을 네온처럼 밝고 진하게."""
    h, s, v = colorsys.rgb_to_hsv(*(c / 255))
    r, g, b = colorsys.hsv_to_rgb(h, max(s, .7), 1.0)
    return np.array([r, g, b], np.float32) * 255


def lighten(c, k):
    return c + (255 - c) * k


def T(c):
    return tuple(int(max(0, min(255, v))) for v in c)


class Neon:
    """한 프레임 동안 네온을 모아 두었다가 한꺼번에 찍는다."""

    def __init__(self):
        self.halo = Image.new("RGB", (W, H), (0, 0, 0))
        self.hm = Image.new("L", (W, H), 0)
        self.top = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        self.dh, self.dm, self.dt = ImageDraw.Draw(self.halo), ImageDraw.Draw(self.hm), ImageDraw.Draw(self.top)

    def line(self, pts, col, core=True, width=3, halo=7):
        if len(pts) < 2:
            return
        self.dh.line(pts, fill=T(col), width=halo, joint="curve")
        self.dm.line(pts, fill=255, width=halo, joint="curve")
        if width >= 3:
            self.dt.line(pts, fill=T(col * .45) + (255,), width=width, joint="curve")
        self.dt.line(pts, fill=T(col) + (255,), width=max(1, width - 1), joint="curve")
        if core:
            self.dt.line(pts, fill=T(lighten(col, .7)) + (255,), width=1)

    def dot(self, x, y, col, r=1, ring=None):
        self.dh.rectangle([x - r - 3, y - r - 3, x + r + 3, y + r + 3], fill=T(col))
        self.dm.rectangle([x - r - 3, y - r - 3, x + r + 3, y + r + 3], fill=255)
        ring = col * .4 if ring is None else ring
        self.dt.rectangle([x - r - 1, y - r - 1, x + r + 1, y + r + 1], fill=T(ring) + (255,))
        self.dt.rectangle([x - r, y - r, x + r, y + r], fill=T(col) + (255,))

    def apply(self, img, night):
        if night > .05:
            hm = (np.array(self.hm) > 0) & CHECK
            hc = np.array(self.halo, np.float32)
            a = .45 * night
            img[hm] = img[hm] * (1 - a) + hc[hm] * a
        top = np.array(self.top, np.float32)
        al = top[..., 3:] / 255
        return img * (1 - al) + top[..., :3] * al


# ── 지하철
FIRST_DEP = 330                       # 첫차 출발(연출): 05:30 + 노선마다 조금씩
FIRST_SPEED = 0.6                     # km/분 (약 36km/h)


class Line:
    def __init__(self, l, idx, stations, last):
        self.id, self.loop, self.idx = l["id"], l["loop"], idx
        self.col = neon_color(hx(l["color"][1:]))
        stops = list(l["stops"]) + ([l["stops"][0]] if l["loop"] else [])
        self.stops = stops
        self.path = Path_([(stations[s]["lon"], stations[s]["lat"]) for s in stops])
        self.dep = FIRST_DEP + [0, 4, 2, 7, 5, 9, 11, 3, 6][idx % 9]
        lt = [last.get((s, self.id)) for s in stops]
        dflt = max([t for t in lt if t] or [1500])
        self.last = [t or dflt for t in lt]
        self.ntrain = max(3, round(self.path.L / 1.6))

    def head(self, m):                 # 첫차가 양 끝에서 들어와 간 거리(km)
        return max(0.0, (m - self.dep) * FIRST_SPEED)

    def seg_night(self, i, m):         # i 번째 구간 밝기(막차 기준) 1→0
        a, b = sorted((self.last[i], self.last[i + 1]))
        if m < a:
            return 1.0
        return max(0.0, 1 - (m - a) / max(3.0, b - a + 3))

    def station_on(self, i, m):        # 이 노선에서 이 역이 켜져 있나 (0~1)
        p, L, c = self.head(m), self.path.L, self.path.cum[i]
        morning = 1.0 if p > 0 and (c <= p or c >= L - p) else 0.0
        if m < self.last[i]:
            return morning
        return max(0.0, 1 - (m - self.last[i]) / 3)


def draw_subway(neon, d_off, lines, m, sec, frame):
    """꺼진 네온관 → 첫차가 지나간 곳부터 깜빡이며 켜짐 → 막차 뒤 지직거리며 꺼짐."""
    fl = frame // 2                                     # 깜빡임은 2프레임마다 바뀜
    for ln in lines:                                    # 꺼진 네온관: 호선 색이 아주 어둡게
        d_off.line(ln.path.xy, fill=T(ln.col * .22) + (255,), width=2)
    for ln in lines:
        P, L, p = ln.path, ln.path.L, ln.head(m)
        lit_iv = [(0, min(p, L)), (max(L - p, 0), L)]
        for i in range(len(P.cum) - 1):
            b = ln.seg_night(i, m)
            if b <= 0:
                continue
            if b < 1 and rnd(ln.idx, i, fl) > b * .9:   # 막차 뒤: 지직거리다 꺼짐
                continue
            for a0, a1 in lit_iv:
                s0, s1 = max(a0, P.cum[i]), min(a1, P.cum[i + 1])
                neon.line(P.piece(s0, s1), ln.col)
        # 첫차: 밝은 머리, 바로 뒤 1.2km 는 막 켜지는 중이라 깜빡깜빡
        if 0 < p < L / 2 + 1.2:
            for s, sgn in ((p, -1), (L - p, 1)):
                if rnd(ln.idx, sgn, fl) < .5:
                    tail = P.piece(max(0, s - 1.2), s) if sgn < 0 else P.piece(s, min(L, s + 1.2))
                    if len(tail) >= 2:
                        neon.dt.line(tail, fill=T(ln.col * .3) + (255,), width=3)
                x, y = P.at(s)
                neon.dot(x, y, lighten(ln.col, .85), r=1, ring=ln.col)
        # 낮 동안 다니는 열차: 밝은 차량 + 흰 머리
        if p >= L / 2:
            for k in range(ln.ntrain):
                for direction in (1, -1):
                    per = 2 * L if not ln.loop else L
                    s = (sec * 3.0 + k * per / ln.ntrain + (0 if direction > 0 else per * .29)) % per
                    if not ln.loop:
                        fwd = s < L
                        s = s if fwd else 2 * L - s
                    else:
                        fwd = direction > 0
                        s = s if fwd else L - s
                    i = max(0, min(len(P.cum) - 2, int(np.searchsorted(P.cum, s)) - 1))
                    if ln.seg_night(i, m) < .7:
                        continue
                    hx_, hy = P.at(s)
                    tx, ty = P.at(s - .8 if fwd else s + .8)
                    neon.dt.line([(tx, ty), (hx_, hy)], fill=T(lighten(ln.col, .55)) + (255,), width=2)
                    neon.dt.point((hx_, hy), fill=(255, 255, 255, 255))


def draw_stations(neon, lines, stations, m, frame):
    """역: 한 노선 역은 그 호선 색, 환승역은 흰 네온 사각(켜진 노선이 하나 남으면 그 색)."""
    fl = frame // 2
    st_lines = {}
    for ln in lines:
        for i, s in enumerate(ln.stops):
            if not (ln.loop and i == len(ln.stops) - 1):
                st_lines.setdefault(s, []).append((ln, i))
    for j, (s, lst) in enumerate(st_lines.items()):
        x, y = proj(stations[s]["lon"], stations[s]["lat"])
        lit = [(ln.station_on(i, m), ln) for ln, i in lst]
        lit = [(o, ln) for o, ln in lit if o >= 1 or (o > 0 and rnd(j, fl, 3) < o)]
        if len(lit) > 1:
            neon.dot(x, y, np.array([255, 255, 255.]), r=1, ring=np.array([70, 76, 170.]))
        elif lit:
            neon.dot(x, y, lighten(lit[0][1].col, .5), r=1, ring=lit[0][1].col * .5)
        # 막차가 지나가는 순간: 그 호선 색 네모 고리가 퍼지며 꺼진다
        for ln, i in lst:
            dt = m - ln.last[i]
            if 0 <= dt < 6:
                r = int(2 + dt * 1.2)
                neon.dt.rectangle([x - r, y - r, x + r, y + r], outline=T(ln.col * (1 - dt / 6) + 20) + (255,))


# ── N버스: 연한 노란 네온 (레퍼런스의 간판 색)
NBUS = hx("f4d870")


def nbus_level(m, sub_off):
    mm = m % 1440
    if m < 1440 and mm < 600:                           # 새벽: 막 운행이 끝나는 중
        return float(np.clip((345 - mm) / 40, 0, 1)) * .6
    a = float(np.clip((m - 1415) / 50, 0, 1)) * .3
    b = float(np.clip((m - sub_off) / 25, 0, 1)) * .7
    return a + b


def draw_nbus(neon, routes, m, sec, level, frame):
    """N버스: 깜빡임 없이 서서히. 노선 빛은 level 만큼, 달리는 버스는 level 이 오를수록 한 대씩 늘어난다."""
    if level <= 0.02:
        return
    col = NBUS * (.25 + .75 * level)
    for r, rt in enumerate(routes):
        neon.line(rt.xy, col, core=False, width=1, halo=5)
    for r, rt in enumerate(routes):
        n = max(2, int(rt.L / 9))
        for k in range(n):
            if (k + .5) / n > level:                    # 아직 출발 안 한 버스
                continue
            x, y = rt.at((sec * 2.2 + k * rt.L / n + rt.L * .13) % rt.L)
            neon.dt.rectangle([x - 1, y - 1, x, y], fill=(255, 255, 240, 255))


# ── 시계
def clock_font():
    f = HERE / "fonts/Galmuri11-Bold.ttf"
    if not f.exists():
        sys.exit("폰트가 없습니다: demo-video/fonts/Galmuri11-Bold.ttf")
    return ImageFont.truetype(str(f), 12)          # Galmuri11 은 12px 에서 픽셀이 정확히 맞는다


def draw_clock(img, s, font, alpha):
    """위쪽 가운데, 네온 간판처럼 테두리 있는 작은 상자 안에 시각."""
    if alpha <= .01:
        return img
    lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    d.fontmode = "1"
    bb = d.textbbox((0, 0), s, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    x0, y0 = W // 2 - tw // 2 - 5, 4
    d.rectangle([x0, y0, x0 + tw + 9, y0 + th + 7], fill=(8, 10, 34, 235), outline=(90, 100, 220, 255))
    d.text((x0 + 5 - bb[0], y0 + 4 - bb[1]), s, font=font, fill=(214, 220, 255, 255))
    a = np.array(lay)
    a[..., 3] = (a[..., 3] * alpha).astype(np.uint8)
    img.alpha_composite(Image.fromarray(a))
    return img


def render_frame(sec, S):
    m = clock_at(sec)
    frame = int(round(sec * FPS))
    night = 1 - daylight(m)
    img = draw_base(S["st"], m, sec)
    neon = Neon()
    off = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw_subway(neon, ImageDraw.Draw(off), S["lines"], m, sec, frame)
    draw_nbus(neon, S["routes"], m, sec, nbus_level(m, S["sub_off"]), frame)
    draw_stations(neon, S["lines"], S["stations"], m, frame)
    o = np.array(off, np.float32)
    img = img * (1 - o[..., 3:] / 255) + o[..., :3] * (o[..., 3:] / 255)
    img = neon.apply(img, night)
    fade = max(0.0, min(1.0, sec / .8, (DUR - sec) / 1.2))   # 처음·끝은 어둠에서/으로
    pil = Image.fromarray(np.clip(img * fade, 0, 255).astype(np.uint8)).convert("RGBA")
    pil = draw_clock(pil, hhmm(m), S["font"], fade)
    return pil.convert("RGB")


def setup():
    dd, stations, lines_raw, last, routes_ll, gu = load()
    used = {s for l in lines_raw for s in l["stops"]}
    fit_to_network([stations[s] for s in used])
    st = build_static(gu, river_centerline(gu))
    lines = [Line(l, i, stations, last) for i, l in enumerate(lines_raw)]
    sub_off = max(max(ln.last) for ln in lines) + 3
    routes = [Path_(v) for k, v in sorted(routes_ll.items())]
    print(f"데이터: {dd.relative_to(ROOT)} · 노선 {len(lines)}개 · N버스 {len(routes)}개 노선 · "
          f"지하철 완전 종료 {hhmm(sub_off)}")
    return {"st": st, "lines": lines, "stations": stations, "routes": routes, "sub_off": sub_off,
            "font": clock_font()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--still", type=float, nargs="*", help="이 시계(분) 장면들을 PNG 로 (예: 340 720 1470)")
    ap.add_argument("--out", default=str(HERE / "makcha_day.mp4"))
    a = ap.parse_args()
    S = setup()
    if a.still:
        for target in a.still:
            sec = min(np.linspace(0, DUR, 4000), key=lambda s: abs(clock_at(s) - target))
            im = render_frame(sec, S).resize((W * SCALE, H * SCALE), Image.NEAREST)
            p = HERE / f"still_{int(target)}.png"
            im.save(p)
            print("저장:", p)
        return
    n = int(DUR * FPS)
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
                           "-s", f"{W * SCALE}x{H * SCALE}", "-r", str(FPS), "-i", "-",
                           "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-tune", "animation",
                           "-pix_fmt", "yuv420p", "-movflags", "+faststart", a.out], stdin=subprocess.PIPE)
    for f in range(n):
        fr = np.array(render_frame(f / FPS, S))
        ff.stdin.write(fr.repeat(SCALE, 0).repeat(SCALE, 1).tobytes())
        if f % 150 == 0:
            print(f"  {f}/{n} 프레임  (시계 {hhmm(clock_at(f / FPS))})", flush=True)
    ff.stdin.close()
    ff.wait()
    print("완성:", a.out)


if __name__ == "__main__":
    main()
