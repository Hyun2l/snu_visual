#!/usr/bin/env python3
"""막차 대합실 — 서울 지하철의 하루를 픽셀아트 영상으로 (1920x1080, 16:9, 글씨 없이 시각만).

위에서 내려다본 서울. 시간은 땅에 비치는 빛의 색·방향으로 보인다.
새벽 → 첫차가 지나가며 호선 색으로 노선에 불이 켜짐 → 낮 → 해 질 녘 → 막차가 지난 역부터 꺼짐
→ 지하철이 다 꺼진 어두운 서울 → N버스 노선이 밤을 밝힘.

사용법
  python3 demo-video/render.py                 # demo-video/makcha_day.mp4 만들기 (ffmpeg 필요)
  python3 demo-video/render.py --still 1470    # 시계 24:30 장면 한 장을 PNG 로 (확인용)

데이터
  역·노선·막차: data/out/ 에 있으면 그것, 없으면 data/fixtures/ (가짜 데이터)
  N버스 정류장: data/manual/nbus_stops.csv (실제, OA-1095)
  서울 구 경계: demo-video/geo/seoul_gu.json (southkorea/seoul-maps, 통계청 2013)
  첫차 시각은 데이터가 없어 05:30 전후 출발로 연출한다 (화면에 표시).
"""
import argparse, csv, json, math, random, subprocess, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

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


def hx(c):
    return np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def keyframes(table, m):
    """[(분, 값...)] 표에서 m 분의 값을 선형 보간 (하루 단위로 돈다)."""
    m = m % 1440
    for (a, *va), (b, *vb) in zip(table, table[1:]):
        if a <= m <= b:
            u = (m - a) / (b - a) if b > a else 0
            return [x + (y - x) * u for x, y in zip(va, vb)]
    return table[-1][1:]


def K(rows):
    return [(m, *[hx(c) for c in cs]) for m, *cs in rows]


# 땅 바탕색(햇빛 색을 입히기 전): (분, 서울 밖, 서울, 구 경계, 한강). 밝기만 바뀌고 색은 SUN 이 입힌다
LAND = K([(0, "0c0e1c", "141829", "1c2138", "0a0d20"), (300, "0e1020", "161a2c", "1e223a", "0c0f24"),
          (360, "3a3a4a", "55525e", "625e6a", "3e4a6a"), (430, "667462", "959186", "85827a", "5e86b4"),
          (720, "748a6c", "a9a69a", "94928a", "5f94c8"), (1020, "6c7c62", "9c968a", "8a867c", "5c88b8"),
          (1110, "3e3e4a", "58545e", "625e68", "3a466a"), (1180, "15182a", "1e2236", "282c46", "121633"),
          (1260, "0c0e1c", "141829", "1c2138", "0a0d20"), (1440, "0c0e1c", "141829", "1c2138", "0a0d20")])
SUN = [(0, "8a9cff", .10), (300, "8a9cff", .10), (335, "ff8fb8", .30), (370, "ff9e7a", .45),
       (420, "ffc078", .38), (520, "ffe2b0", .22), (720, "fff6e6", .14), (930, "ffe6b8", .2),
       (1030, "ffb064", .38), (1090, "ff7a4a", .48), (1125, "d8609a", .36), (1170, "8a6aff", .16),
       (1230, "8a9cff", .10), (1440, "8a9cff", .10)]
SUN = [(t, hx(c), np.float32(k)) for t, c, k in SUN]
NIGHT = [(0, 1.0), (300, 1.0), (390, 0.35), (430, 0.0), (1050, 0.0), (1140, 0.6), (1200, 1.0), (1440, 1.0)]


def nightness(m):
    return keyframes([(a, np.float32(b)) for a, b in NIGHT], m)[0]


BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16 - 0.5
BAY = np.tile(BAYER, (H // 4 + 1, W // 4 + 1))[:H, :W][..., None]


def dither(img, step=10.0):
    """색을 step 단위로 끊고 4x4 패턴을 섞는다 → 픽셀아트식 그라데이션."""
    return np.clip(np.floor(img / step + 0.5 + BAY) * step, 0, 255)


# ── 지도 투영: 위에서 똑바로 내려다본 시점(bird's-eye), 북쪽이 위
LON_C, LAT_C, KX, KY = 126.99, 37.563, 88.2, 110.5
PX, CX, CY = 7.6, 214, 110                   # 1km = 7.6픽셀, 서울 중심 → 화면 (214, 110)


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
        i = max(0, min(len(self.cum) - 2, np.searchsorted(self.cum, s) - 1))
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


# ── 정적인 바탕(마스크) 미리 만들기
def build_static(gu, river_ll):
    seoul = Image.new("L", (W, H), 0)
    border = Image.new("L", (W, H), 0)
    ds, db = ImageDraw.Draw(seoul), ImageDraw.Draw(border)
    for i, f in enumerate(gu["features"]):
        g = f["geometry"]
        polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        for p in polys:
            ds.polygon([proj(*q) for q in p[0]], fill=10 + i * 9)
            db.line([proj(*q) for q in p[0]], fill=255, width=1)
    river = Image.new("L", (W, H), 0)
    ImageDraw.Draw(river).line([proj(*p) for p in river_ll], fill=255, width=6, joint="curve")
    seoul = np.array(seoul)
    st = {
        "dist": seoul,                                       # 0=서울 밖, 그 외 구 번호
        "seoul": seoul > 0,
        "border": (np.array(border) > 0) & (seoul > 0),
        "river": np.array(river) > 0,
    }
    rng = np.random.default_rng(7)
    st["grain"] = rng.integers(-1, 2, (H, W)).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    st["vignette"] = np.clip(1 - (((xx - W / 2) / (W * .62)) ** 2 + ((yy - H / 2) / (H * .7)) ** 2) * .55, 0, 1)[..., None]
    # 강물 반짝임 위치
    rv = np.argwhere(st["river"])
    st["glints"] = [(int(y), int(x), rng.uniform(0, 6.28)) for y, x in rv[rng.choice(len(rv), 60, replace=False)]]
    st["u"], st["v"] = (xx / W - .5)[..., None], (yy / H - .5)[..., None]   # 화면 가운데 기준 좌표
    # 집·건물 불빛 (서울 안, 강 밖)
    cand = np.argwhere(st["seoul"] & ~st["river"] & ~st["border"])
    pick = cand[rng.choice(len(cand), 650, replace=False)]
    lights = []
    for y, x in pick:
        on = rng.uniform(1050, 1170)
        u = rng.random()
        off = rng.uniform(1320, 1500) if u < .55 else rng.uniform(1500, 1620) if u < .85 else 9999
        early = rng.random() < .18                   # 새벽부터 켜진 집
        lights.append((int(y), int(x), on, off, early, rng.uniform(.5, 1)))
    st["lights"] = lights
    return st


def draw_base(st, m, sec):
    """위에서 내려다본 땅: 서울 밖 / 구 / 구 경계 / 한강 + 구름 그림자 + 집 불빛."""
    out_c, seo_c, bor_c, riv_c = keyframes(LAND, m)
    nt = nightness(m)
    g = st["grain"][..., None]
    img = out_c + g * 3
    dist = st["dist"][..., None].astype(np.float32)
    seo = seo_c + ((dist * 37) % 9 - 4) * .9 + g * 2
    img = np.where(st["seoul"][..., None], seo, img)
    img = np.where(st["border"][..., None], bor_c, img)
    rv = riv_c + g * 4
    img = np.where(st["river"][..., None], rv, img)
    # 땅에 비치는 빛: 해(낮)·달(밤)이 있는 쪽이 밝고 따뜻하게, 반대쪽은 어둡게
    lc, ls = keyframes(SUN, m)
    mm = m % 1440
    if 330 <= mm <= 1130:                                   # 해: 동쪽(오른쪽) → 남쪽(아래) → 서쪽(왼쪽)
        th = math.pi * (mm - 330) / 800
    else:                                                   # 달: 밤새 천천히 같은 길을 간다
        th = math.pi * (((mm - 1130) % 1440) / 640)
    lx, ly = math.cos(th), math.sin(th)
    side = np.clip(.5 + (st["u"] * lx * 1.6 + st["v"] * ly * 1.2), 0, 1)
    img = img * (1 - ls * .55 * (1 - side))                  # 빛 반대쪽 그늘
    img = img + (lc - img * .35) * (ls * side)               # 빛 받는 쪽 물들이기
    # 강물 반짝임 (낮엔 햇빛, 밤엔 달빛)
    for y, x, ph in st["glints"]:
        a = max(0.0, math.sin(sec * 2.0 + ph)) ** 6 * (.8 - .4 * nt)
        img[y, x] = img[y, x] * (1 - a) + np.array([255, 250, 235]) * a
    # 집 불빛
    if nt > .1:
        for y, x, on, off, early, b in st["lights"]:
            if (on <= m < off) or (early and m < 400):
                k = nt * b * .75
                img[y, x] = img[y, x] * (1 - k) + np.array([255, 205, 130]) * k
    img = img * (.55 + .45 * st["vignette"])
    return dither(img, 5.0)            # 빛의 그라데이션을 픽셀아트식 점무늬로


# ── 지하철
FIRST_DEP = 330                       # 첫차 출발(연출): 05:30 + 노선마다 조금씩
FIRST_SPEED = 0.6                     # km/분 (약 36km/h)


class Line:
    def __init__(self, l, idx, stations, last):
        self.id, self.loop = l["id"], l["loop"]
        self.col = hx(l["color"][1:])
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


def lighten(c, k):
    return c + (255 - c) * k


def T(c):
    return tuple(int(max(0, min(255, v))) for v in c)


def draw_subway(img_pil, glow, lines, m, sec, nt):
    """노선: 꺼진 흔적(호선 색이 희미하게) → 첫차가 지나간 곳부터 호선 색으로 켜짐 → 막차 뒤 꺼짐."""
    d, g = ImageDraw.Draw(img_pil), ImageDraw.Draw(glow)
    seo = keyframes(LAND, m)[1]
    outline = T(seo * .45)
    for ln in lines:                                    # 꺼진 노선: 호선 색이 아주 희미하게 남은 관
        d.line(ln.path.xy, fill=T(seo * .78 + ln.col * .14), width=2)
    for ln in lines:
        P, L, p = ln.path, ln.path.L, ln.head(m)
        lit_iv = [(0, min(p, L)), (max(L - p, 0), L)]
        for i in range(len(P.cum) - 1):
            b = ln.seg_night(i, m)
            if b <= 0:
                continue
            for a0, a1 in lit_iv:
                s0, s1 = max(a0, P.cum[i]), min(a1, P.cum[i + 1])
                pts = P.piece(s0, s1)
                if len(pts) < 2:
                    continue
                if nt < .6:                             # 낮: 진한 테두리로 색이 또렷하게
                    d.line(pts, fill=outline, width=4)
                col = seo * .78 + ln.col * .14 + (ln.col - (seo * .78 + ln.col * .14)) * b
                d.line(pts, fill=T(col), width=2)
                g.line(pts, fill=T(ln.col * b * (.12 + .5 * nt)), width=5)
        # 첫차: 호선 색 혜성처럼 꼬리를 끌며 노선에 불을 붙인다
        if 0 < p < L / 2 + 1:
            for s, back in ((p, -1), (L - p, 1)):
                tail = P.piece(max(0, s - 1.6), s) if back < 0 else P.piece(s, min(L, s + 1.6))
                if len(tail) >= 2:
                    d.line(tail, fill=T(lighten(ln.col, .45)), width=3)
                x, y = P.at(s)
                d.rectangle([x - 1, y - 1, x + 1, y + 1], fill=T(lighten(ln.col, .8)))
                g.ellipse([x - 7, y - 7, x + 7, y + 7], fill=T(ln.col))
        # 낮 동안 다니는 열차: 호선 색 차량 + 밝은 머리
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
                    if ln.seg_night(i, m) < .6:
                        continue
                    hx_, hy = P.at(s)
                    tx, ty = P.at(s - .7 if fwd else s + .7)
                    d.line([(tx, ty), (hx_, hy)], fill=T(lighten(ln.col, .25)), width=2)
                    d.rectangle([hx_ - .5, hy - .5, hx_ + .5, hy + .5], fill=T(lighten(ln.col, .85)))
                    g.ellipse([hx_ - 3, hy - 3, hx_ + 3, hy + 3], fill=T(ln.col * (.3 + .7 * nt)))


def draw_stations(img_pil, glow, lines, stations, m, nt, sec):
    """역: 한 노선 역은 그 호선 색, 환승역은 흰색(켜진 노선이 하나 남으면 그 색). 막차 순간 호선 색 고리."""
    d, g = ImageDraw.Draw(img_pil), ImageDraw.Draw(glow)
    st_lines = {}
    for ln in lines:
        for i, s in enumerate(ln.stops):
            if (ln, i) not in st_lines.get(s, []) and not (ln.loop and i == len(ln.stops) - 1):
                st_lines.setdefault(s, []).append((ln, i))
    seo = keyframes(LAND, m)[1]
    dark = seo * .78
    for s, lst in st_lines.items():
        x, y = proj(stations[s]["lon"], stations[s]["lat"])
        ons = [(ln.station_on(i, m), ln) for ln, i in lst]
        lit = [(o, ln) for o, ln in ons if o > 0]
        if not lit:
            d.rectangle([x - 1, y - 1, x + 1, y + 1], fill=T(dark * .9 + np.mean([ln.col for _, ln in ons], 0) * .1))
        else:
            o = max(v for v, _ in lit)
            col = np.array([250, 250, 244.]) if len(lit) > 1 else lighten(lit[0][1].col, .3)
            col = dark + (col - dark) * o
            if nt < .6:
                d.rectangle([x - 2, y - 2, x + 2, y + 2], fill=T(seo * .4))
            d.rectangle([x - 1, y - 1, x + 1, y + 1], fill=T(col))
            g.ellipse([x - 4, y - 4, x + 4, y + 4], fill=T(np.mean([l.col for _, l in lit], 0) * o * (.2 + .6 * nt)))
        # 막차가 지나가는 순간: 그 호선 색 고리가 퍼지며 꺼진다
        for ln, i in lst:
            dt = m - ln.last[i]
            if 0 <= dt < 6:
                r, a = 2 + dt * 1.3, 1 - dt / 6
                d.ellipse([x - r, y - r, x + r, y + r], outline=T(dark + (lighten(ln.col, .3) - dark) * a))
                g.ellipse([x - r - 1, y - r - 1, x + r + 1, y + r + 1], outline=T(ln.col * a * .8), width=2)


# ── N버스
def nbus_level(m, sub_off):
    mm = m % 1440
    if m < 1440 and mm < 600:                           # 새벽: 막 운행이 끝나는 중
        return float(np.clip((345 - mm) / 40, 0, 1)) * .55
    a = float(np.clip((m - 1415) / 50, 0, 1)) * .22
    b = float(np.clip((m - sub_off) / 25, 0, 1)) * .78
    return a + b


AMBER = np.array([255, 182, 72], np.float32)


def draw_nbus(img_pil, glow, routes, m, sec, level):
    if level <= 0.01:
        return
    d, g = ImageDraw.Draw(img_pil), ImageDraw.Draw(glow)
    for rt in routes:
        xy = rt.xy
        col = tuple(int(v) for v in AMBER * (.3 + .6 * level))
        d.line(xy, fill=col, width=1)
        g.line(xy, fill=tuple(int(v * level * .22) for v in AMBER), width=3)
        # 정류장 = 가로등처럼 반짝
        for j, (x, y) in enumerate(xy[::3]):
            tw = .6 + .4 * math.sin(sec * 3 + j * 1.7 + rt.L)
            if 0 <= x < W and 0 <= y < H:
                d.point((x, y), fill=tuple(int(v) for v in lighten(AMBER, .4) * min(1, level * tw + .2)))
        # 달리는 버스
        n = max(2, int(rt.L / 9))
        for k in range(n):
            s = (sec * 2.2 + k * rt.L / n + rt.L * .13) % rt.L
            x, y = rt.at(s)
            if 0 <= x < W and 0 <= y < H and level > .25:
                d.rectangle([x - 1, y, x + 1, y], fill=(255, 238, 190))
                g.ellipse([x - 3, y - 3, x + 3, y + 3], fill=tuple(int(v * level * .6) for v in AMBER))


# ── 글자
def clock_font():
    f = HERE / "fonts/Galmuri11-Bold.ttf"
    if not f.exists():
        sys.exit("폰트가 없습니다: demo-video/fonts/Galmuri11-Bold.ttf\n→ demo-video/README.md 의 '폰트 받기'를 따라 해 주세요.")
    return ImageFont.truetype(str(f), 12)          # Galmuri11 은 12px 에서 픽셀이 정확히 맞는다


def text(img, xy, s, font, col=(240, 238, 230), alpha=1.0, scale=1, shadow=(14, 14, 30), anchor="la"):
    if alpha <= 0.01:
        return
    tmp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    td.fontmode = "1"
    x, y = xy
    if scale > 1:
        bb = td.textbbox((0, 0), s, font=font, anchor=anchor)
        small = Image.new("RGBA", (bb[2] - bb[0] + 4, bb[3] - bb[1] + 4), (0, 0, 0, 0))
        sd = ImageDraw.Draw(small)
        sd.fontmode = "1"
        for dx, dy in ((1, 0), (0, 1), (1, 1), (-1, 0), (0, -1)):
            sd.text((2 - bb[0] + dx, 2 - bb[1] + dy), s, font=font, fill=shadow + (255,), anchor=anchor)
        sd.text((2 - bb[0], 2 - bb[1]), s, font=font, fill=col + (255,), anchor=anchor)
        small = small.resize((small.width * scale, small.height * scale), Image.NEAREST)
        if anchor[0] == "m":
            x -= small.width // 2
        tmp.paste(small, (int(x), int(y)))
    else:
        for dx, dy in ((1, 0), (0, 1), (1, 1), (-1, 0), (0, -1)):
            td.text((x + dx, y + dy), s, font=font, fill=shadow + (255,), anchor=anchor)
        td.text((x, y), s, font=font, fill=col + (255,), anchor=anchor)
    if alpha < 1:
        a = np.array(tmp)
        a[..., 3] = (a[..., 3] * alpha).astype(np.uint8)
        tmp = Image.fromarray(a)
    img.alpha_composite(tmp)


def hhmm(m):
    m = int(m) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def render_frame(sec, S):
    m = clock_at(sec)
    nt = nightness(m)
    base = draw_base(S["st"], m, sec)
    img = Image.fromarray(base.astype(np.uint8))
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    draw_nbus(img, glow, S["routes"], m, sec, nbus_level(m, S["sub_off"]))
    draw_subway(img, glow, S["lines"], m, sec, nt)
    draw_stations(img, glow, S["lines"], S["stations"], m, nt, sec)
    gl = np.array(glow.filter(ImageFilter.BoxBlur(2)), np.float32)
    arr = np.clip(np.array(img, np.float32) + gl * (.3 + .7 * nt), 0, 255)
    # 처음엔 어둠에서 밝아지고, 끝엔 어둠으로
    fade = min(1.0, sec / .8, (DUR - sec) / 1.2)
    arr *= max(0.0, fade)
    img = Image.fromarray(arr.astype(np.uint8)).convert("RGBA")
    # 위쪽 가운데: 시각(숫자만)
    text(img, (W // 2, 5), hhmm(m), S["font"], col=(244, 240, 230), alpha=max(0.0, fade), anchor="ma",
         shadow=(10, 10, 24))
    return img.convert("RGB")


def setup():
    dd, stations, lines_raw, last, routes_ll, gu = load()
    river = river_centerline(gu)
    st = build_static(gu, river)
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
