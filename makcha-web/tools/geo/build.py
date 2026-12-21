"""수도권 전 지하철 노선(지도 모양·평일 막차·홍대입구에서 가는 막차 경로)과 홍대입구를 지나는 일반버스 → js/geo.js

    python3 tools/geo/build.py

입력 (data/raw, 저장소에 넣지 않음):
- kric_timetable.xlsx  철도 데이터 포털(KRIC) 「전체_도시철도운행정보_20260630.xlsx」 (처음 한 번 읽어 kric_rows.pkl로 저장)
- subway_geom.csv      T-Data 「지하철역_GEOM (역사마스터)」 역 위경도
- bus_routes.csv / bus_route_nodes.csv / bus_stops.csv   T-Data 「TBIS_MS 노선·노선-정류장·정류장 마스터」
- team_stations.json   팀 저장소 data/out/stations.json (지도 역 249개 위경도, 좌표 맞추기용)
"""
import csv, json, math, re, pickle
from pathlib import Path
from collections import defaultdict
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data/raw"

def load_js(p, name):
    s = (ROOT / p).read_text(encoding="utf-8")
    i = s.index("const " + name + " = ") + len("const " + name + " = ")
    return json.JSONDecoder().raw_decode(s[i:])[0]

MAP = load_js("js/data.js", "MAP")
W, H = MAP["w"], MAP["h"]
ST0 = MAP["st"]; N0 = len(ST0)
ORIGIN = "낙성대"; NOW = 200          # 출발역(현재 위치)과 지금 시각(00:20 = 21:00부터 200분)
ORIG = [n for n, x, y in ST0].index(ORIGIN)

# ---------- 1) 위경도 → 지도 좌표 (지도 역 249개로 맞춤) ----------
team = {s["name"]: (s["lat"], s["lon"]) for s in json.load(open(RAW / "team_stations.json", encoding="utf-8"))}
A = np.array([[team[n][1], team[n][0], 1] for n, x, y in ST0 if n in team])
B = np.array([[x, y] for n, x, y in ST0 if n in team])
M, *_ = np.linalg.lstsq(A, B, rcond=None)
print(f"좌표 맞춤 평균 오차 {np.sqrt(((A @ M - B) ** 2).sum(1)).mean():.2f}px")
proj = lambda la, lo: tuple(round(float(v), 1) for v in np.array([lo, la, 1]) @ M)
def km(a, b):
    (la1, lo1), (la2, lo2) = a, b
    return 6371 * math.hypot(math.radians(la2 - la1), math.radians(lo2 - lo1) * math.cos(math.radians((la1 + la2) / 2)))

# ---------- 2) 노선 정의 ----------
# KRIC 노선명 → (지도 노선 id, 역 좌표 파일에서 먼저 볼 노선명)
LINES = {
    "서울 도시철도 1호선": ("1", ["1호선", "경부선", "경원선", "경인선"]), "경부선": ("1", ["경부선", "1호선", "경원선", "장항선"]),
    "경인선": ("1", ["경인선", "1호선"]), "서울 도시철도 2호선": ("2", ["2호선"]), "서울 도시철도 3호선": ("3", ["3호선"]),
    "일산선": ("3", ["일산선", "3호선"]), "서울 도시철도 4호선": ("4", ["4호선", "진접선", "과천선", "안산선"]),
    "안산과천선": ("4", ["과천선", "안산선", "4호선", "수인선"]), "서울 도시철도 5호선": ("5", ["5호선"]),
    "서울 도시철도 6호선": ("6", ["6호선"]), "서울 도시철도 7호선": ("7", ["7호선"]), "수도권 도시철도 7호선": ("7", ["7호선(인천)", "7호선"]),
    "서울 도시철도 8호선": ("8", ["8호선", "별내선"]), "서울 도시철도 9호선": ("9", ["9호선"]), "인천국제공항선": ("AR", ["공항철도"]),
    "경의중앙선": ("KJ", ["경의중앙선", "중앙선", "경원선"]), "수인분당선": ("SB", ["수인선", "분당선"]), "신분당선": ("DX", ["신분당선"]),
    "수도권 경량도시철도 우이신설선": ("UI", ["우이신설선"]), "수도권 경량도시철도 신림선": ("SL", ["신림선"]), "서해선": ("WS", ["서해선"]),
    "경춘선": ("GC", ["경춘선"]), "경강선": ("GG", ["경강선"]), "김포골드라인": ("GL", ["김포골드라인"]), "의정부": ("UJ", ["의정부선"]),
    "에버라인": ("EV", ["에버라인선"]), "인천지하철 1호선": ("I1", ["인천1호선"]), "인천지하철 2호선": ("I2", ["인천2호선"]),
}
META = {"9": ("9호선", "#BDB092"), "AR": ("공항철도", "#0090D2"), "KJ": ("경의중앙선", "#77C4A3"), "SB": ("수인분당선", "#F5A200"),
        "DX": ("신분당선", "#D4003B"), "UI": ("우이신설선", "#B7C452"), "SL": ("신림선", "#6789CA"), "WS": ("서해선", "#8FC31F"),
        "GC": ("경춘선", "#0C8E72"), "GG": ("경강선", "#003DA5"), "GL": ("김포골드라인", "#A17800"), "UJ": ("의정부경전철", "#FDA600"),
        "EV": ("용인에버라인", "#6FB245"), "I1": ("인천1호선", "#7CA8D5"), "I2": ("인천2호선", "#ED8B00"), "GA": ("GTX-A", "#9A6292")}
KORAIL = {"경부선", "경인선", "안산과천선", "일산선", "서해선", "경춘선", "경강선", "경의중앙선", "수인분당선"}
# 한국철도 원본은 역명이 3글자로 잘려 있다 → 풀어 쓰기 (나머지는 좌표 파일에서 앞글자로 찾음)
ALIAS = {"서울": "서울역", "지하서": "서울역", "1동대": "동대문", "1종로": "종로3가", "1지청": "청량리", "종로5": "종로5가", "디엠시": "디지털미디어시티",
         "홍대입": "홍대입구", "효창공": "효창공원앞", "강남구": "강남구청", "항공대": "한국항공대", "1양원": "양원", "1양정": "양정", "구룡역": "구룡",
         "시흥연": "구일", "한국항공대": "화전", "대모산": "대모산입구", "로데오": "압구정로데오", "평지제": "평택지제", "성균관": "성균관대",
         "가산디": "가산디지털단지", "미아4": "미아사거리", "자양": "뚝섬유원지", "평촌동": "평촌", "신판교": "판교", "신이매": "이매", "세종릉": "세종대왕릉", "신소사": "소사", "신신천": "신천", "신신현": "신현", "시흥청": "시흥시청", "신초지": "초지", "신김포": "김포공항", "시청·용인대": "시청.용인대", "전대·에버랜드": "전대.에버랜드", "센럴파크": "센트럴파크", "과천청": "정부과천청사", "경광주": "경기광주", "별가람": "별내별가람", "동두중": "동두천중앙", "당고개": "불암산", "금호3": "금호", "동운": "동대문역사문화공원", "인천가좌": "가좌", "도예촌": "도예촌", "금천구": "금천구청", "온양온": "온양온천", "쌍용나": "쌍용", "1양주": "양주"}

# ---------- 3) 역 좌표표 ----------
norm = lambda n: re.sub(r"\(.*?\)", "", str(n)).strip().replace(" ", "")
geo = defaultdict(list)          # 이름 → [(좌표파일 노선명, 위도, 경도)]
for r in list(csv.reader(open(RAW / "subway_geom.csv", encoding="utf-8-sig")))[1:]:
    geo[norm(r[1])].append((r[2], float(r[4]), float(r[3])))
geo["서울역"] = geo.get("서울", [])
geo["화전"] = geo.get("화전", []) or geo.get("한국항공대", [])

def find(raw, prefs, prev, korail):
    n = norm(raw)
    n = ALIAS.get(n, n)
    if n not in geo: n = re.sub(r"^\d+", "", n) or n
    n = ALIAS.get(n, n)
    if n.endswith("역") and n != "서울역" and n[:-1] in geo: n = n[:-1]
    n = ALIAS.get(n, n)
    cands = [(k, v) for k, v in [(n, geo.get(n))] if v]
    exact = bool(cands)
    if not cands and korail and len(n) >= 2:   # 잘린 이름: 앞글자가 같은 역
        cands = [(k, v) for k, v in geo.items() if k.startswith(n.lstrip("1"))]
    best = None
    for k, rows in cands:
        for ln, la, lo in rows:
            score = (0 if any(ln.startswith(p) for p in prefs) else 1, km(prev, (la, lo)) if prev else 0)
            if best is None or score < best[0]: best = (score, k, (la, lo))
    if not best: return None
    if not exact and prev and km(prev, best[2]) > 12: return None    # 엉뚱한 곳(다른 지역 동명 역)
    return best[1], best[2]

# 같은 이름 다른 역(2호선 신촌 ↔ 경의선 신촌, 5호선 양평 ↔ 경의중앙선 양평) 구분
canon = {}       # 키 → (이름, (위도, 경도))
def key_of(name, ll, lid):
    for k in (name, name + "·" + lid):
        if k not in canon: canon[k] = (name, ll); return k
        if km(canon[k][1], ll) < 1.5: return k
    return name + "·" + lid

# 지도에 이미 있는 역과 연결
st_idx = {}
for i, (n, x, y) in enumerate(ST0):
    ll = team.get(n)
    if ll: st_idx[key_of(n, ll, "_")] = i
st_list = []     # 새 역 [이름, x, y, [노선], 막차]
def index_of(k, lid):
    if k in st_idx:
        i = st_idx[k]
    else:
        name, ll = canon[k]
        x, y = proj(*ll)
        st_idx[k] = i = N0 + len(st_list); st_list.append([name, x, y, [], -1e9])
    if i >= N0 and lid not in st_list[i - N0][3]: st_list[i - N0][3].append(lid)
    return i

# ---------- 4) KRIC 평일 열차 읽기 ----------
if not (RAW / "kric_rows.pkl").exists():
    import openpyxl
    rows = defaultdict(list)
    for j, r in enumerate(openpyxl.load_workbook(RAW / "kric_timetable.xlsx", read_only=True).active.iter_rows(values_only=True)):
        if j: rows[r[2]].append(r[:13])
    pickle.dump((None, dict(rows)), open(RAW / "kric_rows.pkl", "wb"))
_, ROWS = pickle.load(open(RAW / "kric_rows.pkl", "rb"))

def tmin(v):
    m = re.search(r"(\d{1,2}):(\d{2})(?::(\d{2}))?", str(v or ""))
    if not m: return None
    h, mi, s = int(m[1]), int(m[2]), int(m[3] or 0)
    t = h * 60 + mi + s / 60
    if h < 4: t += 1440
    return round(t - 1260, 1)
def pairs(field):
    d = {}
    for x in re.split(r"[+,/]", str(field or "")):
        if "-" in x:
            k, v = x.split("-", 1); d[k.strip()] = tmin(v)
    return d

trains = []      # (kric노선, 노선id, 열차번호, 종류, [(원래이름, 시각)])
for L, rs in ROWS.items():
    if L not in LINES: continue
    lid = LINES[L][0]
    wk = [r for r in rs if r[6] and "평일" in str(r[6])]
    if L in KORAIL:
        g = defaultdict(list)
        for r in wk: g[(r[0], r[3], r[4])].append(r)
        for (no, a, b), rr in g.items():
            sq = [(r[7], tmin(r[9]) if tmin(r[9]) is not None else tmin(r[8])) for r in rr]
            # 같은 열차번호에 여러 번 운행이 붙어 있을 수 있어 시각이 거꾸로 가거나 30분 넘게 비면 끊는다
            run, last = [], None
            for x in sq:
                if x[1] is None: continue
                if last is not None and (x[1] < last or x[1] - last > 30):
                    trains.append((L, lid, no, rr[0][5], run)); run = []
                run.append(x); last = x[1]
            if run: trains.append((L, lid, no, rr[0][5], run))
    else:
        for r in wk:
            items = [x for x in re.split(r"[+,]", str(r[7])) if x]
            codes = [x.split("-", 1)[0] if "-" in x else x for x in items]
            names = [x.split("-", 1)[1] if "-" in x else x for x in items]
            if L == "인천국제공항선":
                p = str(r[9]).split("+"); dep = {p[i]: tmin(p[i + 1]) for i in range(0, len(p) - 1, 2)}; arr = {}
            else:
                dep, arr = pairs(r[9]), pairs(r[8])
            if L == "에버라인": dep, arr = {}, {}      # 시각 칸에 '운영시간 17:00~20:00 운행간격 4분'만 있음
            trains.append((L, lid, r[0], r[5], [(n, dep.get(c) if dep.get(c) is not None else arr.get(c)) for c, n in zip(codes, names)]))
print("평일 열차", len(trains))

# ---------- 5) 역 맞추기, 구간·연결 만들기 ----------
unmatched = defaultdict(int)
seg_off = defaultdict(lambda: -1e9)   # (노선id, i, j) 정렬 → 마지막 열차 출발
geom_edges = set()
conns = []                            # (출발역, 도착역, 출발, 도착, 열차키, 노선id)
LL = {}
trips = {}                            # 열차키 → [(역, 시각)], 종착역 이름, 노선id
for ti, (L, lid, no, kind, seq) in enumerate(trains):
    prefs = LINES[L][1]; prev = None; stops = []
    ts_ = [t for _, t in seq if t is not None]
    flat = len(ts_) > 1 and min(ts_) == max(ts_)   # 모든 역 시각이 같은 열차(빈 시각이 00:00 으로 들어감)는 경로 계산에서 뺀다
    for raw, t in seq:
        f = find(raw, prefs, prev, L in KORAIL)
        if not f: unmatched[(L, str(raw))] += 1; stops.append(None); continue
        name, ll = f; prev = ll
        i = index_of(key_of(name, ll, lid), lid); LL[i] = canon[key_of(name, ll, lid)][1]
        stops.append((i, t))
    for a, b in zip(stops, stops[1:]):
        if not a or not b or a[0] == b[0]: continue
        if km(LL[a[0]], LL[b[0]]) > 13: continue     # 이웃 역이 이렇게 멀 리 없음(잘못 붙은 자료)
        k = (lid,) + tuple(sorted((a[0], b[0])))
        if kind != "급행": geom_edges.add(k)
        if a[1] is not None: seg_off[k] = max(seg_off[k], a[1])
        if not flat and a[1] is not None and b[1] is not None and 0 <= a[1] <= 330 and b[1] >= a[1]:
            conns.append((a[0], b[0], a[1], b[1], ti, lid))
    good = [s for s in stops if s and s[1] is not None]
    for i, t in good:
        if i >= N0: st_list[i - N0][4] = max(st_list[i - N0][4], t)
    trips[ti] = (good, lid)
tot=defaultdict(int)
for (L,n),c in unmatched.items(): tot[n]+=c
print("못 맞춘 역 이름(횟수):", sorted(tot.items(), key=lambda x:-x[1])[:60])

# 건너뛰는 열차(급행 표시가 없는 쾌속 등)가 만든 '지름길 선' 빼기:
# 같은 노선 안에서 사이 역들을 거쳐 가는 길이 직선의 1.35배 안이면 그 직선은 실제 선로가 아니다
import heapq as _hq
def _prune(edges):
    by = defaultdict(set)
    for e in edges: by[e[0]].add(e)
    keep = set()
    for lid, es in by.items():
        adj = defaultdict(dict)
        for _, a, b in es:
            d = km(LL[a], LL[b]); adj[a][b] = d; adj[b][a] = d
        for e in sorted(es, key=lambda e: -km(LL[e[1]], LL[e[2]])):
            _, a, b = e; d0 = adj[a].pop(b); adj[b].pop(a)
            dist = {a: 0}; pq = [(0, a)]; found = None
            while pq:
                d, u = _hq.heappop(pq)
                if d > d0 * 1.35: break
                if u == b: found = d; break
                if d > dist.get(u, 1e9): continue
                for v, w in adj[u].items():
                    if d + w < dist.get(v, 1e9): dist[v] = d + w; _hq.heappush(pq, (d + w, v))
            if found is None: adj[a][b] = d0; adj[b][a] = d0; keep.add(e)
    return keep
_before = len(geom_edges); geom_edges = _prune(geom_edges)
print("지름길 선 뺌", _before - len(geom_edges))

# 용인에버라인·인천2호선: 원본에 시각이 없음(운행간격만) → 모양만 그리고 막차는 추정(00:00), 경로 계산에서는 뺀다
EV_EST = 180
NOTIME = {lid for lid in {LINES[L][0] for L in LINES} if not any(seg_off[k] > -1e8 for k in geom_edges if k[0] == lid)}
print("시각 없는 노선:", NOTIME)

# ---------- 6) 지도 구간 ----------
def xy(i): return (ST0[i][1], ST0[i][2]) if i < N0 else (st_list[i - N0][1], st_list[i - N0][2])
exist = defaultdict(set)   # 팀 자료 1~8호선에 이미 있는 구간
at = {(round(x, 1), round(y, 1)): i for i, (n, x, y) in enumerate(ST0)}
for l in MAP["lines"]:
    base = re.sub(r"[ab]$", "", l["id"])
    for g in l["s"]:
        a, b = at.get((round(g[0], 1), round(g[1], 1))), at.get((round(g[2], 1), round(g[3], 1)))
        if a is not None and b is not None: exist[base].add(tuple(sorted((a, b))))
lines_out = defaultdict(list)
for (lid, a, b) in sorted(geom_edges):
    if lid in "12345678" and (a, b) in exist[lid]: continue      # 팀 자료 구간은 그대로
    (x1, y1), (x2, y2) = xy(a), xy(b)
    off = seg_off[(lid, a, b)]
    if off < -1e8: off = EV_EST if lid in NOTIME else None
    if off is None: continue
    if all(not (-400 < x < W + 400 and -400 < y < H + 400) for x, y in ((x1, y1), (x2, y2))): continue
    lines_out[lid].append([x1, y1, x2, y2, round(off, 1)])
# GTX-A: KRIC 시간표 파일에 없음 → T-Data 역 위치로 모양만 그리고 막차는 추정(00:00). 서울역~수서(삼성)는 아직 안 이어져 두 토막.
GTX = [["운정중앙", (37.71614, 126.72841)], ["킨텍스", (37.66532, 126.74843)], ["대곡", (37.63191, 126.81113)], ["연신내", (37.61878, 126.9213)], ["서울역", (37.55569, 126.97296)]], \
      [["수서", (37.48637, 127.10161)], ["성남", (37.39467, 127.12058)], ["구성", (37.29913, 127.10389)], ["동탄", (37.20034, 127.09569)]]
for part in GTX:
    ids = []
    for name, ll in part:
        hit = [k for k, v in canon.items() if v[0] == name and km(v[1], ll) < 1.5]
        k = hit[0] if hit else key_of(name, ll, "GA")
        if k not in canon: canon[k] = (name, ll)
        ids.append(index_of(k, "GA"))
    for a_, b_ in zip(ids, ids[1:]):
        (x1, y1), (x2, y2) = xy(a_), xy(b_)
        lines_out["GA"].append([x1, y1, x2, y2, EV_EST])
NOTIME.add("GA")

for s in st_list:
    if s[4] < -1e8: s[4] = EV_EST
    s[4] = round(s[4], 1)
print("새 역", len(st_list), "노선별 구간", {k: len(v) for k, v in lines_out.items()})

# ---------- 7) 홍대입구에서 각 역까지 '가장 늦게 출발해도 닿는' 경로 (역방향 CSA) ----------
# 갈아타는 데 드는 분 (js/app.js 의 XF 와 같음): 서울교통공사 환승 거리를 분당 60m 로 걷고 3분 여유, 올림, 최소 5분.
# 자료 없는 역은 7분. 한 역에 환승 통로가 여럿이면 가장 긴 것.
XFER_MIN, XFER_WALK, XFER_PAD, XFER_DEF = 5, 60, 3, 7
xfer_m = {}
for r in list(csv.reader(open(ROOT / "data/extra/seoulmetro_transfer_walk_20260831.csv", encoding="utf-8")))[1:]:
    xfer_m[r[2]] = max(xfer_m.get(r[2], 0), float(r[4]))
def XFER(i):
    n = ST0[i][0] if i < N0 else st_list[i - N0][0]
    return XFER_DEF if n not in xfer_m else max(XFER_MIN, math.ceil(xfer_m[n] / XFER_WALK + XFER_PAD))
conns.sort(key=lambda c: -c[2])
names = lambda i: ST0[i][0] if i < N0 else st_list[i - N0][0]
def clock(t): m = int(round(t)) + 1260; return "%02d:%02d" % ((m // 60) % 24, m % 60)
latlon = {}
for k, i in st_idx.items(): latlon[i] = canon[k][1]
plans = {}
NST = N0 + len(st_list)
team_ok = set()   # 팀 경로는 홍대입구 출발이라 쓰지 않고 모든 역을 낙성대 출발로 다시 계산
for D in range(NST):
    if D == ORIG or D in team_ok: continue
    Lt = {D: 1e9}; board = {}; exit_ = {}
    for c in conns:
        u, v, td, ta, tr, lid = c
        if tr in exit_ or Lt.get(v, -1e9) >= ta + (0 if v == D else XFER(v)):
            if tr not in exit_: exit_[tr] = v
            if td > Lt.get(u, -1e9): Lt[u] = td; board[u] = c
    if ORIG not in board: continue
    legs, cur, guard = [], ORIG, 0
    while cur != D and cur in board and guard < 8:
        guard += 1
        u, v, td, ta, tr, lid = board[cur]
        stops, _ = trips[tr]
        ids = [s[0] for s in stops]
        a = ids.index(cur)
        # 이 열차가 도착역을 지나가면 거기서 바로 내린다 (지나쳤다 되돌아오지 않게). 아니면 갈아탈 역
        b = ids.index(D, a + 1) if D in ids[a + 1:] else ids.index(exit_[tr], a + 1) if exit_[tr] in ids[a + 1:] else len(ids) - 1
        path = ids[a:b + 1]
        legs.append([lid, cur, ids[b], names(ids[-1]), clock(td), 0, len(path) - 1, path, stops[b][1]])
        cur = ids[b]
    if cur != D: continue
    legs[-1][5] = 1
    arr = legs[-1].pop(); [g.pop() for g in legs[:-1]] if False else None
    for g in legs[:-1]: g.pop()
    d = km(latlon.get(ORIG, team[ORIGIN]), latlon[D]) * 1.3 if D in latlon else 10
    plans[str(D)] = {"l": sorted({g[0] for g in legs} - {"2"}) or ["2"], "km": round(d, 1), "tx": int(round((4900 + 1071 * d) / 100) * 100),
                     "tm": int(round(2 * d + 5)), "lv": round(Lt[ORIG], 1), "ls": clock(Lt[ORIG]), "as": clock(arr), "s": legs, "src": "KRIC"}
print("새로 만든 경로", len(plans), "/ 전체 역", NST, "(팀 경로", len(team_ok), ")")

# ---------- 8) 출발역 근처(350m)를 지나는 일반버스 ----------
PX_PER_KM = float(np.hypot(*(np.array([0, 0.009, 0]) @ M)))
hx, hy = ST0[ORIG][1:]
stops = {}
for r in list(csv.reader(open(RAW / "bus_stops.csv", encoding="utf-8-sig")))[1:]:
    try: stops[r[0]] = (r[1], float(r[5]), float(r[4]))
    except (ValueError, IndexError): pass
routes = {r[0]: (r[1], r[2], float(r[3] or 0)) for r in list(csv.reader(open(RAW / "bus_routes.csv", encoding="utf-8-sig")))[1:]}
seq = defaultdict(list)
for r in list(csv.reader(open(RAW / "bus_route_nodes.csv", encoding="utf-8-sig")))[1:]:
    seq[r[0]].append((int(r[3]), r[1]))
KIND = {"간선": "#3D5BD9", "지선": "#4CB848", "광역": "#E5443B", "순환": "#F2B70A"}
buses = []
for rid, nodes in seq.items():
    if rid not in routes: continue
    name, kind, rkm = routes[rid]
    if kind not in KIND or "출근" in name or "퇴근" in name: continue
    pts = [proj(stops[n][1], stops[n][2]) for _, n in sorted(nodes) if n in stops]
    if not pts or min(math.hypot(x - hx, y - hy) for x, y in pts) > 0.35 * PX_PER_KM: continue
    keep = [p for p in pts if -60 < p[0] < W + 60 and -60 < p[1] < H + 60]
    thin = [keep[0]] + [p for i, p in enumerate(keep[1:-1], 1) if i % 2 == 0] + [keep[-1]] if len(keep) > 2 else keep
    # 막차 시각은 공개 파일에 없음 → 추정: 기점 막차 22:40 출발, 평균 20km/h로 노선 끝까지 달린 시각
    buses.append({"name": name, "k": kind, "c": KIND[kind], "p": [list(p) for p in thin], "off": 100 + round(rkm / 20 * 60), "km": rkm, "est": 1})
buses.sort(key=lambda b: (list(KIND).index(b["k"]), b["name"]))
print("홍대입구 지나는 버스", len(buses))

# ---------- 9) 경로마다 N버스: 출발역과 도착역 둘 다 600m 안을 지나는 N버스 한 노선 ----------
def xy_any(i): return xy(i)
near = 0.6 * PX_PER_KM
def touches(b, pt): return min(math.hypot(x - pt[0], y - pt[1]) for x, y in b["p"]) < near
ox = xy(ORIG)
nb_here = [b for b in MAP["nb"] if touches(b, ox)]
for k, p in plans.items():
    hit = [b["no"] for b in nb_here if touches(b, xy(int(k)))]
    if hit: p["n"] = [[hit[0]], -1]
print("출발역 근처 N버스", [b["no"] for b in nb_here])

# ---------- 10) 첫 화면 '내 자리에서 지금 다니는 길이 퍼져 나가요' 애니메이션 ----------
allseg = []
for l in MAP["lines"]:
    lid = re.sub(r"[ab]$", "", l["id"])
    if lid in lines_out and not re.match(r"^[1-8]$", lid): continue
    allseg += [(g, l["c"], "l") for g in l["s"]]
seen_ids = {re.sub(r"[ab]$", "", l["id"]) for l in MAP["lines"]}
for lid, segs in lines_out.items():
    c = next((l["c"] for l in MAP["lines"] if l["id"] == lid), META.get(lid, ("", "#8A93AB"))[1])
    allseg += [(g, c, "l") for g in segs]
for b in buses:
    if b["off"] > NOW: allseg += [([p[0], p[1], q[0], q[1], b["off"]], b["c"], "b") for p, q in zip(b["p"], b["p"][1:])]
live = [x for x in allseg if x[0][4] > NOW]
import heapq
adj = defaultdict(list)
P = lambda x, y: (round(x, 1), round(y, 1))
for g, c, kk in live:
    a_, b_ = P(g[0], g[1]), P(g[2], g[3]); d = math.hypot(g[0] - g[2], g[1] - g[3])
    adj[a_].append((b_, d)); adj[b_].append((a_, d))
src = P(*ox); dist = {src: 0}; pq = [(0, src)]
while pq:
    d, u = heapq.heappop(pq)
    if d > dist.get(u, 1e18): continue
    for v, w in adj[u]:
        if d + w < dist.get(v, 1e18): dist[v] = d + w; heapq.heappush(pq, (d + w, v))
SPD = 420.0
rev = []
for g, c, kk in live:
    a_, b_ = P(g[0], g[1]), P(g[2], g[3])
    da, db = dist.get(a_), dist.get(b_)
    if da is None and db is None: continue
    if db is not None and (da is None or db < da): g = [g[2], g[3], g[0], g[1]]; da = db
    ln = math.hypot(g[0] - g[2], g[1] - g[3])
    rev.append({"d": "M%.1f %.1fL%.1f %.1f" % tuple(g[:4]), "c": c, "w": 1.1 if kk == "b" else 2.0, "k": kk, "del": round(0.6 + da / SPD, 2), "dur": round(max(0.05, ln / SPD), 2)})
NST = N0 + len(st_list)
stoff = MAP["stOff"] + [s_[4] for s_ in st_list]
st_pop = []
for i in range(NST):
    d = dist.get(P(*xy(i)))
    st_pop.append(round(0.6 + d / SPD, 2) if d is not None and stoff[i] > NOW else -1)
print("퍼지는 구간", len(rev), "켜지는 역", sum(1 for x in st_pop if x >= 0))

# ---------- 11) 출발역 첫차 (04:00 이후 가장 이른 출발, 방향별) ----------
first = {}
for tr, (stops_, lid) in trips.items():
    for j, (i, t) in enumerate(stops_[:-1]):
        if i == ORIG and -1020 <= t <= -840:   # 04:00~07:00 (시각은 21:00 기준이라 아침은 음수)
            to = names(stops_[-1][0])
            if lid not in first or t < first[lid][0]: first[lid] = (t, to)
first_list = sorted([{"l": k, "t": v[0], "to": v[1]} for k, v in first.items()], key=lambda x: x["t"])
print("첫차", [(f["l"], clock(f["t"]), f["to"]) for f in first_list])

# ---------- 12) 첫차 기다릴 곳: 출발역 근처 사우나·찜질방·PC방 (OpenStreetMap, data/raw/osm_places_*.json) ----------
places = []
for f in sorted(RAW.glob("osm_places_*.json")):
    for e in json.load(open(f, encoding="utf-8")).get("elements", []):
        t = e.get("tags", {}); la = e.get("lat", e.get("center", {}).get("lat")); lo = e.get("lon", e.get("center", {}).get("lon"))
        if not t.get("name") or la is None: continue
        kind = "PC방" if t.get("amenity") == "internet_cafe" or re.search("PC|피씨|피시", t["name"]) else "사우나·찜질방"
        x, y = proj(la, lo)
        places.append({"name": t["name"], "kind": kind, "x": x, "y": y, "m": round(km(team[ORIGIN], (la, lo)) * 1000), "h": t.get("opening_hours", "")})
# 기획팀 자료: data/raw/places_team.csv (머리줄: name,kind,lat,lon,hours) 가 있으면 같이 쓰고, 이름이 같으면 팀 자료가 이긴다
KIND = lambda k: "PC방" if re.search("PC|피씨|피시", k, re.I) else "24시 카페" if re.search("카페|cafe", k, re.I) else "사우나·찜질방"
tf = RAW / "places_team.csv"
# 팀 저장소(snu_visual) 안에서 돌릴 때: 기획팀 원본 data/extra/nakseongdae_wait_places.csv 에서 밤샘 영업(overnight=Y)만 골라 씀
_extra = Path(__file__).resolve().parents[3] / "data" / "extra" / "nakseongdae_wait_places.csv"
if not tf.exists() and _extra.exists():
    RAW.mkdir(parents=True, exist_ok=True)
    with open(tf, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f); w.writerow(["name", "kind", "lat", "lon", "hours"])
        for r in csv.DictReader(open(_extra, encoding="utf-8-sig")):
            if r.get("overnight", "").strip() == "Y": w.writerow([r["name"], r["kind"], r["lat"], r["lon"], r["hours"]])
if tf.exists():
    team_pl = []
    for r in csv.DictReader(open(tf, encoding="utf-8-sig")):
        try: la, lo = float(r["lat"]), float(r["lon"])
        except (KeyError, ValueError): print("  좌표 없는 줄 건너뜀:", r.get("name")); continue
        x, y = proj(la, lo)
        team_pl.append({"name": r["name"].strip(), "kind": KIND(r.get("kind", "")), "x": x, "y": y, "m": round(km(team[ORIGIN], (la, lo)) * 1000), "h": (r.get("hours") or "").strip(), "src": "team"})
    names = {p["name"] for p in team_pl}
    places = team_pl + [p for p in places if p["name"] not in names]
    print("기획팀 장소", len(team_pl))
places.sort(key=lambda p: p["m"])
print("첫차 기다릴 곳", [(p["name"], p["m"]) for p in places])

out = {"meta": META, "lines": lines_out, "st": st_list, "plans": plans, "buses": buses, "est": sorted(NOTIME), "orig": ORIG, "now": NOW, "rev": rev, "stPop": st_pop, "first": first_list, "places": places, "M": [[round(float(v), 4) for v in r] for r in M]}
MERGE = """
// MAP에 합치기. 1~8호선 팀 자료 구간은 그대로 두고 빠진 구간(연장 구간 등)만 더한다. 나머지 노선은 KRIC 구간으로 바꾼다
(function () {
  MAP.stBase = MAP.st.length;
  Object.keys(GEO.lines).forEach(function (id) {
    var s = GEO.lines[id], l = MAP.lines.find(function (x) { return x.id === id; });
    if (!s.length) return;
    if (l && /^[1-8]$/.test(id)) { l.s = l.s.concat(s); return; }
    var m = GEO.meta[id] || [id, '#8A93AB'];
    if (l) { l.s = s; } else { l = { id: id, name: m[0], c: m[1], s: s, lab: [s[0][0], s[0][1]] }; MAP.lines.push(l); }
    l.real = 1; l.src = GEO.est.indexOf(id) >= 0 ? 'EST' : 'KRIC';
  });
  GEO.st.forEach(function (s) { MAP.st.push([s[0], s[1], s[2]]); MAP.stLines.push(s[3]); MAP.stOff.push(s[4]); MAP.stPop.push(-1); });
  MAP.plans = GEO.plans;           // 모든 역: 낙성대 출발 막차 경로 (KRIC 평일 시간표로 계산)
  MAP.orig = GEO.orig; MAP.now = GEO.now; MAP.first = GEO.first; MAP.places = GEO.places; MAP.proj = function (lat, lon) { var M = GEO.M; return [lon * M[0][0] + lat * M[1][0] + M[2][0], lon * M[0][1] + lat * M[1][1] + M[2][1]]; }; MAP.rev = GEO.rev; MAP.stPop = GEO.stPop;
  MAP.buses = GEO.buses;
})();
"""
(ROOT / "js/geo.js").write_text(
    "// 수도권 지하철 전 노선: 역 위치 T-Data 지하철역_GEOM, 평일 막차·경로 KRIC 전체_도시철도운행정보(2026-06-30 파일). 용인에버라인·인천2호선은 원본에 시각이 없어 막차 00:00 추정(GEO.est).\n"
    "// 일반버스: 출발역(낙성대) 350m 안을 지나는 시내버스(T-Data TBIS 마스터). 막차(off)는 추정(est: 1). 만들기: python3 tools/geo/build.py\n"
    "const GEO = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n" + MERGE, encoding="utf-8")
print("→ js/geo.js", (ROOT / "js/geo.js").stat().st_size // 1024, "KB")
