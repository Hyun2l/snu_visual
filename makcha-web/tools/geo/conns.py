"""어느 역에서 출발하든 막차를 계산할 수 있게, KRIC 평일 시간표의 밤 열차(21:00~02:30)를 js/conns.js 로 뽑는다.

화면(js/app.js)은 이 자료로 '도착역까지 가장 늦게 출발해도 닿는 열차'를 바로 계산한다(역방향 CSA).
역 목록은 이미 만들어진 js/data.js + js/geo.js 를 그대로 쓰므로 역 번호가 화면과 같다.

실행 (makcha-web 폴더에서, openpyxl 필요):
  python3 tools/geo/conns.py [KRIC 엑셀 경로]
  기본 경로: ../data/raw/kric/all-urban-rail-operation-20260630.xlsx  (원본은 커밋하지 않음)
확인: 낙성대 출발로 다시 계산해서 geo.js 에 있는 기존 경로(build.py 결과)와 막차 시각이 얼마나 같은지 출력한다.
"""
import json, math, re, sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
XLSX = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "data/raw/kric/all-urban-rail-operation-20260630.xlsx"


def load_js(p, name):
    s = (ROOT / p).read_text(encoding="utf-8")
    i = s.index("const " + name + " = ") + len("const " + name + " = ")
    return json.JSONDecoder().raw_decode(s[i:])[0]


MAP = load_js("js/data.js", "MAP")
GEO = load_js("js/geo.js", "GEO")
# 화면과 같은 순서: data.js 역 249개 다음에 geo.js 새 역
ST = [[n, x, y] for n, x, y in MAP["st"]] + [[s[0], s[1], s[2]] for s in GEO["st"]]
STL = [[re.sub(r"[ab]$", "", str(l)) for l in ls] for ls in MAP["stLines"]] + [[str(l) for l in s[3]] for s in GEO["st"]]
M = GEO["M"]
a, b, c, d = M[0][0], M[0][1], M[1][0], M[1][1]
det = a * d - b * c
def latlon(x, y):
    x, y = x - M[2][0], y - M[2][1]
    return ((-c * x + a * y) / det, (d * x - b * y) / det)
LL = [latlon(x, y) for n, x, y in ST]
def km(p, q):
    return 6371 * math.hypot(math.radians(q[0] - p[0]), math.radians(q[1] - p[1]) * math.cos(math.radians((p[0] + q[0]) / 2)))

# ---------- build.py 와 같은 노선 정의·시각 읽기 ----------
LINES = {
    "서울 도시철도 1호선": "1", "경부선": "1", "경인선": "1", "서울 도시철도 2호선": "2", "서울 도시철도 3호선": "3", "일산선": "3",
    "서울 도시철도 4호선": "4", "안산과천선": "4", "서울 도시철도 5호선": "5", "서울 도시철도 6호선": "6", "서울 도시철도 7호선": "7",
    "수도권 도시철도 7호선": "7", "서울 도시철도 8호선": "8", "서울 도시철도 9호선": "9", "인천국제공항선": "AR", "경의중앙선": "KJ",
    "수인분당선": "SB", "신분당선": "DX", "수도권 경량도시철도 우이신설선": "UI", "수도권 경량도시철도 신림선": "SL", "서해선": "WS",
    "경춘선": "GC", "경강선": "GG", "김포골드라인": "GL", "의정부": "UJ", "에버라인": "EV", "인천지하철 1호선": "I1", "인천지하철 2호선": "I2",
}
KORAIL = {"경부선", "경인선", "일산선", "안산과천선", "경의중앙선", "수인분당선", "경춘선", "경강선", "서해선"}
ALIAS = {"서울": "서울역", "지하서": "서울역", "1동대": "동대문", "1종로": "종로3가", "1지청": "청량리", "종로5": "종로5가", "디엠시": "디지털미디어시티",
         "홍대입": "홍대입구", "효창공": "효창공원앞", "강남구": "강남구청", "항공대": "한국항공대", "1양원": "양원", "1양정": "양정", "구룡역": "구룡",
         "시흥연": "구일", "한국항공대": "화전", "대모산": "대모산입구", "로데오": "압구정로데오", "평지제": "평택지제", "성균관": "성균관대",
         "가산디": "가산디지털단지", "미아4": "미아사거리", "자양": "뚝섬유원지", "평촌동": "평촌", "신판교": "판교", "신이매": "이매", "세종릉": "세종대왕릉", "신소사": "소사", "신신천": "신천", "신신현": "신현", "시흥청": "시흥시청", "신초지": "초지", "신김포": "김포공항", "시청·용인대": "시청.용인대", "전대·에버랜드": "전대.에버랜드", "센럴파크": "센트럴파크", "과천청": "정부과천청사", "경광주": "경기광주", "별가람": "별내별가람", "동두중": "동두천중앙", "당고개": "불암산", "금호3": "금호", "동운": "동대문역사문화공원", "인천가좌": "가좌", "도예촌": "도예촌", "금천구": "금천구청", "온양온": "온양온천", "쌍용나": "쌍용", "1양주": "양주"}


def tmin(v):
    m = re.search(r"(\d{1,2}):(\d{2})(?::(\d{2}))?", str(v or ""))
    if not m: return None
    h, mi, s = int(m[1]), int(m[2]), int(m[3] or 0)
    t = h * 60 + mi + s / 60
    if h < 4: t += 1440
    return round(t - 1260, 1)          # 21:00 부터 지난 분


def pairs(field):
    out = {}
    for x in re.split(r"[+,/]", str(field or "")):
        if "-" in x:
            k, v = x.split("-", 1); out[k.strip()] = tmin(v)
    return out


import openpyxl
rows = defaultdict(list)
for j, r in enumerate(openpyxl.load_workbook(XLSX, read_only=True).active.iter_rows(values_only=True)):
    if j: rows[r[2]].append(r[:13])

trains = []      # (노선id, [(원래이름, 시각)])
for L, rs in rows.items():
    if L not in LINES: continue
    lid = LINES[L]
    wk = [r for r in rs if r[6] and "평일" in str(r[6])]
    if L in KORAIL:
        g = defaultdict(list)
        for r in wk: g[(r[0], r[3], r[4])].append(r)
        for rr in g.values():
            sq = [(r[7], tmin(r[9]) if tmin(r[9]) is not None else tmin(r[8])) for r in rr]
            run, last = [], None
            for x in sq:
                if x[1] is None: continue
                if last is not None and (x[1] < last or x[1] - last > 30):
                    trains.append((L, lid, run)); run = []
                run.append(x); last = x[1]
            if run: trains.append((L, lid, run))
    else:
        for r in wk:
            items = [x for x in re.split(r"[+,]", str(r[7])) if x]
            codes = [x.split("-", 1)[0] if "-" in x else x for x in items]
            names = [x.split("-", 1)[1] if "-" in x else x for x in items]
            if L == "인천국제공항선":
                p = str(r[9]).split("+"); dep = {p[i]: tmin(p[i + 1]) for i in range(0, len(p) - 1, 2)}; arr = {}
            else:
                dep, arr = pairs(r[9]), pairs(r[8])
            if L == "에버라인": dep, arr = {}, {}
            # 출발 시각을 쓰되, 없거나 도착보다 이르면(종착역의 '00:00' 같은 빈 값) 도착 시각을 쓴다
            def pick(c):
                dv, av = dep.get(c), arr.get(c)
                return dv if dv is not None and (av is None or dv >= av) else av
            trains.append((L, lid, [(n, pick(c)) for c, n in zip(codes, names)]))

# ---------- 역 이름 → 화면 역 번호 ----------
norm = lambda n: re.sub(r"\(.*?\)", "", str(n)).strip().replace(" ", "")
by_name = defaultdict(list)
for i, (n, x, y) in enumerate(ST): by_name[norm(n)].append(i)


def find(raw, lid, prev, korail):
    n = ALIAS.get(norm(raw), norm(raw))
    if n not in by_name: n = ALIAS.get(re.sub(r"^\d+", "", n) or n, re.sub(r"^\d+", "", n) or n)
    if n.endswith("역") and n != "서울역" and n[:-1] in by_name: n = n[:-1]
    cands = list(by_name.get(n, []))
    exact = bool(cands)
    if not cands and korail and len(n) >= 2:
        cands = [i for k, v in by_name.items() if k.startswith(n.lstrip("1")) for i in v]
    if not cands: return None
    best = min(cands, key=lambda i: (0 if lid in STL[i] else 1, km(LL[prev], LL[i]) if prev is not None else 0))
    if prev is not None and km(LL[prev], LL[best]) > (13 if exact else 12): return None
    return best


out_trips, unmatched = [], defaultdict(int)
for L, lid, seq in trains:
    prev, stops = None, []
    for raw, t in seq:
        i = find(raw, lid, prev, L in KORAIL)
        if i is None: unmatched[(L, str(raw))] += 1; stops.append(None); continue
        prev = i
        stops.append((i, t))
    # 21:00~02:30 사이 시각이 있는 역만, 이웃 역이 13km 넘게 떨어지면 끊는다(잘못 붙은 자료)
    run = []
    def flush():
        if len(run) >= 2: out_trips.append([lid, [s for s, _ in run], [t for _, t in run]])
    for s in stops:
        if not s or s[1] is None or not (-60 <= s[1] <= 330) or (run and (s[0] == run[-1][0] or km(LL[run[-1][0]], LL[s[0]]) > 13 or s[1] < run[-1][1])):
            flush(); run = [] if not s or s[1] is None or not (-60 <= s[1] <= 330) else [s]
            continue
        run.append(s)
    flush()

print("열차 토막", len(out_trips), "연결", sum(len(t[1]) - 1 for t in out_trips), "못 맞춘 이름", len(unmatched))

# ---------- 확인: 낙성대 출발로 다시 계산해서 기존 경로와 비교 ----------
XFER = 4
conns = sorted(((tr[1][k], tr[1][k + 1], tr[2][k], tr[2][k + 1], ti) for ti, tr in enumerate(out_trips) for k in range(len(tr[1]) - 1)), key=lambda c: -c[2])
ORIG = GEO["orig"]
same = diff = miss = 0; bad = []
for D_s, p in GEO["plans"].items():
    D = int(D_s)
    Lt = {D: 1e9}; exit_ = set()
    for u, v, td, ta, tr in conns:
        if tr in exit_ or Lt.get(v, -1e9) >= ta + (0 if v == D else XFER):
            exit_.add(tr)
            if td > Lt.get(u, -1e9): Lt[u] = td
    if ORIG not in Lt: miss += 1; continue
    if abs(Lt[ORIG] - p["lv"]) < 0.6: same += 1
    else: diff += 1; bad.append((ST[D][0], p["ls"], round(Lt[ORIG], 1), p["lv"]))
print("낙성대 출발 막차 비교: 같음", same, "다름", diff, "경로 없음", miss)
for x in bad[:15]: print("  다름", x)

(ROOT / "js/conns.js").write_text(
    "// 수도권 지하철 평일 밤 열차(21:00~02:30), KRIC 전체_도시철도운행정보(2026-06-30). 만들기: python3 tools/geo/conns.py\n"
    "// [노선id, [역 번호...], [21:00부터 지난 분...]]  역 번호는 MAP.st(data.js + geo.js) 순서\n"
    "const CONNS = " + json.dumps(out_trips, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print("saved js/conns.js", (ROOT / "js/conns.js").stat().st_size, "bytes")
