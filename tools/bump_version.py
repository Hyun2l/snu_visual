"""makcha-web/js/lib/ (채팅·위치·택시 공용 코드)를 고쳤을 때, 그 파일을 불러오는 주소에 버전(?v=...)을 붙인다.

    python3 tools/bump_version.py

GitHub Pages 는 파일을 10분 동안 캐시하라고 보낸다(max-age=600). 그래서 새로 올려도
사람들 브라우저가 옛 JS 를 계속 쓸 수 있다. 주소에 버전을 붙이면 브라우저가 새 파일로 본다.
JS 를 고쳐서 올릴 때마다 한 번 돌리고 같이 커밋한다.
"""
import datetime as dt
import re
from pathlib import Path

js = Path(__file__).resolve().parent.parent / "makcha-web" / "js"
v = dt.datetime.now().strftime("%Y%m%d%H%M%S")
pat = re.compile(r'((?:from|import\()\s*["\'](?:\./)?(?:lib/)?[\w-]+\.js)(\?v=\w+)?(["\'])')
n = 0
for f in list((js / "lib").glob("*.js")) + [js / "chat-live.js", js / "live-trains.js", js / "taxi-fare.js"]:
    s = f.read_text(encoding="utf-8")
    s2, k = pat.subn(lambda m: f"{m.group(1)}?v={v}{m.group(3)}", s)
    if k:
        f.write_text(s2, encoding="utf-8")
        n += k
print(f"버전 {v} 를 {n}곳에 붙임 · app.html 의 chat-live.js·live-trains.js·taxi-fare.js ?v= 도 하나씩 올려 주세요")
