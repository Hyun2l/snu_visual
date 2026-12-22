// 이야기 인트로(story.html)에서 ?ride 로 넘어왔을 때만: 호박마차가 우주에 떠 있다가 지구로 날아가고, 내려가는 동안 막지노선을 소개한다.
// 지구 자료를 받는 동안에는 마차가 제자리에 떠 있어 기다리는 화면이 되기도 한다.
(() => {
  if (!/[?&]ride\b/.test(location.search)) return;
  const LINES = [[0, '막지노선', '막차를 놓치지 않게 돕는 서울 밤 지도'], [4.6, '지금 나가면 집에 갈 수 있을까요?', '노선이 꺼지는 순서대로 보여 줍니다'], [9.2, '내 막차는 몇 시인지', '놓쳤다면 N버스·택시·첫차까지 알려 줍니다']];
  const stage = document.querySelector('.stage'), bar = document.getElementById('loadBar');
  const cv = document.createElement('canvas'), g = cv.getContext('2d'), box = document.createElement('div');
  cv.className = 'ride'; cv.setAttribute('aria-hidden', 'true'); box.className = 'ride-say'; box.setAttribute('role', 'status'); stage.append(cv, box);
  const rider = new Image(); rider.src = 'img/story/character_sheet.png';
  for (const n of ['9']) document.fonts.load(n + 'px Galmuri9', '막').catch(() => {});
  const S = () => Math.max(2, Math.round(Math.min(innerWidth, innerHeight * 1.6) / 300));   // 도트 하나의 크기
  let s = 0, t0 = performance.now(), go = null, said = -1; const rang = {};
  function frame(now) {
    const t = (now - t0) / 1000; if (go == null && bar.hidden) go = t;
    const u = go == null ? 0 : Math.max(0, Math.min(1, (t - go - .5) / 4.6)), k = S();
    if (k !== s || cv.width !== Math.ceil(innerWidth / k) || cv.height !== Math.ceil(innerHeight / k)) { s = k; cv.width = Math.ceil(innerWidth / k); cv.height = Math.ceil(innerHeight / k); g.imageSmoothingEnabled = false; }
    const W = cv.width, H = cv.height;
    const at = (q) => { const v = go == null ? 0 : Math.max(0, Math.min(1, (q - go - .5) / 4.6)), e = v * v * (3 - 2 * v); return { x: W * (.26 + .24 * e) + Math.sin(e * Math.PI) * W * .1, y: H * (.66 - .16 * e) - Math.sin(e * Math.PI) * H * .14 + Math.sin(q * 2.4) * 3 * (1 - e) }; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    if (typeof StorySound !== 'undefined') {   // 효과음: 떠 있을 때 반짝, 지구로 날아갈 때 바람
      if (!rang.up && t > .4) { rang.up = 1; StorySound.wake(); setTimeout(() => StorySound.play('twinkle'), 150); }
      if (!rang.go && go != null && t > go + .5) { rang.go = 1; StorySound.play('fall', 4.6); StorySound.play('twinkle'); }
    }
    if (u < 1) {
      const p = at(t), z = Math.pow(1 - u, 1.5) * .96 + .04; cv.style.opacity = u > .86 ? (1 - u) / .14 : Math.min(1, t * 2);
      g.translate(p.x, p.y); g.scale(z, z); g.translate(-p.x, -p.y);
      Carriage.trail(g, at, t);
      Carriage.draw(g, p.x, p.y, { t, roll: t * 6, rider: rider.complete && rider.naturalWidth ? rider : null, row: 2 });
    }
    if (go != null) { let i = -1; LINES.forEach((l, n) => { if (t - go >= l[0]) i = n; }); if (i !== said) { said = i; box.innerHTML = '<div><strong>' + LINES[i][1] + '</strong><span>' + LINES[i][2] + '</span></div>'; } }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
