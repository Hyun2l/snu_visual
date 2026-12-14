"""배포 전에 web/ 의 모든 JS 불러오기 주소에 버전(?v=...)을 붙인다.

    python3 tools/bump_version.py

GitHub Pages 는 파일을 10분 동안 캐시하라고 보낸다(max-age=600). 그래서 새로 올려도
사람들 브라우저가 옛 JS 를 계속 쓸 수 있다. 주소에 버전을 붙이면 브라우저가 새 파일로 본다.
JS 를 고쳐서 올릴 때마다 한 번 돌리고 같이 커밋한다.
"""
import datetime as dt
import re
from pathlib import Path

web = Path(__file__).resolve().parent.parent / "web"
v = dt.datetime.now().strftime("%Y%m%d%H%M%S")
pat = re.compile(r'((?:from|import\(|src=)\s*["\'](?:\./)?[\w-]+\.js)(\?v=\w+)?(["\'])')
n = 0
for f in list(web.glob("*.js")) + list(web.glob("*.html")):
    s = f.read_text(encoding="utf-8")
    s2, k = pat.subn(lambda m: f"{m.group(1)}?v={v}{m.group(3)}", s)
    if k:
        f.write_text(s2, encoding="utf-8")
        n += k
print(f"버전 {v} 를 {n}곳에 붙임")
