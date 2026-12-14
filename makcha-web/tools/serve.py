# 개발용 서버: 브라우저가 옛 파일을 붙잡지 않게 캐시를 끈다.  python3 makcha-web/tools/serve.py 8765
import sys, functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

class NoCache(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
root = Path(__file__).resolve().parent.parent
ThreadingHTTPServer(("127.0.0.1", port), functools.partial(NoCache, directory=str(root))).serve_forever()
