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
cat > "$OUT/먼저 읽어 주세요.txt" <<'TXT'
막차 대합실 (시각화 2조) 공유본

1. 이 폴더에서 index.html 을 더블클릭하세요. 크롬에서 여는 걸 추천해요.
2. 우주 → 지구 → 서울 장면이 끝나면 앱 화면으로 넘어가요.
   바로 앱을 보려면 app.html 을 여세요.
3. 화면 하나로 바로 가는 법: 주소 끝에 #result(내 막차), #first(첫차 기다리기), #room(대합실)을 붙이세요.
4. 인터넷 없이도 열려요. 폴더 안 파일 위치는 바꾸지 마세요.

발표용 시연본이에요. 채팅·알림은 예시예요.
TXT
rm -f share/makcha-web.zip
(cd share && zip -qr makcha-web.zip makcha-web)
du -sh "$OUT" share/makcha-web.zip
