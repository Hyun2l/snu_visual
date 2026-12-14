#!/bin/sh
# 팀원 공유용 폴더 share/makcha-web 과 압축 파일 share/makcha-web.zip 을 만든다.
# 지구 장면(intro-px, Pixelcore 엔진)은 녹화 영상(share/intro-px/film.mp4)으로 바꿔 넣어서
# 서버 없이 index.html 을 더블클릭해도 처음부터 끝까지 돌아간다.
set -e
cd "$(dirname "$0")/.."
OUT=share/makcha-web
rm -rf "$OUT" share/makcha-web.zip
mkdir -p "$OUT/css" "$OUT/js" "$OUT/img" "$OUT/fonts" "$OUT/intro-px"
cp index.html app.html "$OUT/"
cp css/style.css css/scroll.css "$OUT/css/"
cp js/*.js "$OUT/js/"
for f in city-ext city-hd head1 head2 room1 room2 sprite1 sprite2 sprite1-t sprite2-t platform lounge lasttrain dawn; do cp "img/$f.png" "$OUT/img/"; done
cp img/platform.mp4 img/lounge.mp4 img/lasttrain.mp4 img/dawn.mp4 "$OUT/img/"
cp fonts/Galmuri11-Bold.ttf fonts/OFL-Galmuri.txt "$OUT/fonts/"
# 영상판 지구 장면: 로컬 작업 폴더는 share/intro-px, 팀 저장소는 intro-px 에 바로 있음
if [ -f share/intro-px/film.mp4 ]; then cp share/intro-px/index.html share/intro-px/film.mp4 "$OUT/intro-px/"; else cp intro-px/index.html intro-px/film.mp4 "$OUT/intro-px/"; fi
(cd share && zip -qr makcha-web.zip makcha-web)
du -sh "$OUT" share/makcha-web.zip
