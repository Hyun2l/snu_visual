"""서울 열린데이터광장 OpenAPI 호출 공통 코드 (표준 라이브러리만 씀).

키는 .env 의 SEOUL_API_KEY. 없으면 'sample' 키로 돌고, sample 은 한 번에 5건까지만 준다.
"""
import json
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "http://openapi.seoul.go.kr:8088"


def _load_env():
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


_load_env()
KEY = os.environ.get("SEOUL_API_KEY") or "sample"
PAGE = 5 if KEY == "sample" else 1000


class ApiError(Exception):
    pass


def call(service, start, end, *params):
    """한 페이지 호출. params 는 URL 뒤에 붙는 요청인자(순서 중요)."""
    parts = [BASE, urllib.parse.quote(KEY), "json", service, str(start), str(end)]
    parts += [urllib.parse.quote(str(p)) for p in params]
    url = "/".join(parts) + "/"
    with urllib.request.urlopen(url, timeout=20) as r:
        body = r.read().decode("utf-8")
    if body.lstrip().startswith("<"):
        raise ApiError(body[:200])
    data = json.loads(body)
    if service not in data:
        raise ApiError(data.get("RESULT", data))
    return data[service]


def fetch_all(service, *params, limit=None, pause=0.1):
    """전체 행을 페이지 단위로 모은다. sample 키면 처음 5건만."""
    first = call(service, 1, PAGE, *params)
    total = first["list_total_count"]
    rows = list(first.get("row", []))
    if KEY == "sample":
        return rows, total
    want = min(total, limit or total)
    start = PAGE + 1
    while len(rows) < want:
        page = call(service, start, start + PAGE - 1, *params)
        rows += page.get("row", [])
        start += PAGE
        time.sleep(pause)
    return rows[:want], total


def to_min(hms):
    """'24:46:30' → 1486.5 (운행일 00:00 기준 분, 자정 넘으면 1440 이상)."""
    h, m, s = (int(x) for x in hms.split(":"))
    if h < 4:  # 일부 응답이 '00:46:30' 식으로 오면 다음날로 본다
        h += 24
    return h * 60 + m + s / 60


# ── 범위·이름 규칙 (모든 수집 스크립트가 같이 씀) ──────────────
import re as _re

LINE_COLORS = {"1": "#0052A4", "2": "#00A84D", "3": "#EF7C1C", "4": "#00A5DE",
               "5": "#996CAC", "6": "#CD7C2F", "7": "#747F00", "8": "#E6186C"}
SCOPE_LINES = set(LINE_COLORS)


def norm_name(s):
    """역 이름 정규화: 괄호 부분과 앞뒤 공백 제거. '군자(능동)' → '군자'."""
    return _re.sub(r"\(.*?\)", "", str(s)).strip()


def line_id(s):
    """'02호선' / '2호선' → '2'. 호선이 아니면 None."""
    m = _re.match(r"^0*(\d)호선$", str(s).strip())
    return m.group(1) if m else None


def in_scope(code, line):
    """서울교통공사 운영 1~8호선만. 역코드가 0xxx(1~4호선) 또는 2xxx(5~8호선).
    코레일 구간(1xxx), 9호선(4xxx)은 뺀다. 실데이터로 한 번 더 확인할 것."""
    return line in SCOPE_LINES and str(code)[:1] in ("0", "2")


def out_dir(default="data/out"):
    """sample 키면 data/sample_out (커밋 안 됨)에 쓴다. 진짜 결과와 섞이지 않게."""
    d = ROOT / ("data/sample_out" if KEY == "sample" else default)
    d.mkdir(parents=True, exist_ok=True)
    return d


def save_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("저장:", path.relative_to(ROOT))
