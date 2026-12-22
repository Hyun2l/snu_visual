// 이야기 영상 효과음 (story.html 1막 막차를 놓친 밤, 4막 막지노선 + index.html?ride 우주 장면).
// 소리 파일 없이 Web Audio 로 그 자리에서 만든다 (저작권 걱정 없음, 도트 그림에 맞는 8비트 느낌).
// 브라우저는 사람이 한 번 누르기 전에는 소리를 막는다 → 첫 클릭·키 입력 때 켜진다. 끔/켬은 이 창에서만 기억한다.
const StorySound = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, out = null, bus = null, noiseBuf = null, muted = false, onchange = () => {};
  try { muted = sessionStorage.getItem('makcha-mute') === '1'; } catch (e) {}

  // ---- 소리 재료 ---- (c: 오디오, o: 나가는 곳, w: 시작 시각)
  const env = (c, o, w, vol, a, d) => { const g = c.createGain(); g.gain.setValueAtTime(.0001, w); g.gain.linearRampToValueAtTime(vol, w + a); g.gain.exponentialRampToValueAtTime(.0001, w + a + d); g.connect(o); return g; };
  function tone(c, o, w, type, f0, f1, dur, vol, a = .005) {
    const s = c.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, w); if (f1 !== f0) s.frequency.exponentialRampToValueAtTime(f1, w + dur);
    s.connect(env(c, o, w, vol, a, dur)); s.start(w); s.stop(w + a + dur + .05);
  }
  function noise(c, o, w, dur, vol, type, f0, f1 = f0, q = .8, a = .01) {
    if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) { noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = noiseBuf.getChannelData(0); let r = 7; for (let i = 0; i < d.length; i++) { r = (r * 16807) % 2147483647; d[i] = r / 1073741823.5 - 1; } }
    const s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, w); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, w + dur);
    s.connect(f); f.connect(env(c, o, w, vol, a, dur)); s.start(w); s.stop(w + a + dur + .05);
  }
  const FX = {
    night: (c, o, w, d) => noise(c, o, w, d, .05, 'lowpass', 420, 300, .5, .8),                                        // 밤거리 공기
    step: (c, o, w) => { noise(c, o, w, .05, .30, 'bandpass', 900, 500, 1.2, .002); tone(c, o, w, 'sine', 150, 70, .06, .30, .002); },
    stair: (c, o, w) => { noise(c, o, w, .05, .30, 'bandpass', 1700, 900, 1.6, .002); noise(c, o, w + .11, .06, .09, 'bandpass', 1500, 800, 1.6, .002); tone(c, o, w, 'sine', 190, 90, .05, .25, .002); },
    gasp: (c, o, w) => { tone(c, o, w, 'square', 660, 660, .07, .13); tone(c, o, w + .09, 'square', 990, 990, .20, .13); },   // 느낌표!
    chime: (c, o, w) => [880, 698, 880, 698].forEach((f, i) => tone(c, o, w + i * .28, 'triangle', f, f, .30, .20)),     // 문 닫힘 알림 (직접 지은 두 음)
    door: (c, o, w) => { noise(c, o, w - .35 > 0 ? w - .35 : w, .32, .12, 'highpass', 2600, 1500, .7, .05); noise(c, o, w, .12, .45, 'lowpass', 420, 140, .8, .003); tone(c, o, w, 'sine', 110, 50, .16, .45, .003); },
    train: (c, o, w) => { noise(c, o, w, 3.9, .42, 'lowpass', 160, 900, .9, 1.0); tone(c, o, w, 'sawtooth', 70, 330, 3.3, .07, .6); noise(c, o, w + .4, 3.0, .12, 'bandpass', 700, 2600, 2, 1.2);
      [.9, 1.05, 1.6, 1.72, 2.1, 2.2, 2.52, 2.6, 2.88, 2.95].forEach((x) => { noise(c, o, w + x, .05, .28, 'bandpass', 420, 260, 1.5, .002); }); },
    sad: (c, o, w) => [392, 370, 349, 330].forEach((f, i) => tone(c, o, w + i * .34, 'triangle', f, i === 3 ? 262 : f, i === 3 ? .9 : .28, .24, .02)),
    sob: (c, o, w) => { tone(c, o, w, 'triangle', 620, 430, .16, .12, .02); tone(c, o, w + .24, 'triangle', 560, 360, .22, .12, .02); },
    pop: (c, o, w) => tone(c, o, w, 'sine', 380, 860, .10, .28, .004),
    hum: (c, o, w) => { tone(c, o, w, 'triangle', 494, 494, .12, .10); tone(c, o, w + .16, 'triangle', 587, 622, .22, .10); },   // 갸웃?
    magic: (c, o, w) => { [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => { tone(c, o, w + i * .11, 'triangle', f, f, .55, .13); tone(c, o, w + i * .11 + .05, 'sine', f * 2, f * 2, .35, .05); }); },
    twinkle: (c, o, w) => [2093, 2637, 1760, 3136].forEach((f, i) => tone(c, o, w + i * .17, 'sine', f, f, .32, .05)),
    swoop: (c, o, w, d = 2.6) => noise(c, o, w, d, .22, 'bandpass', 380, 1700, 1.1, d * .45),
    fall: (c, o, w, d = 4.6) => { noise(c, o, w, d, .30, 'bandpass', 1500, 260, .9, d * .55); tone(c, o, w, 'sine', 520, 130, d, .10, .6); },
    land: (c, o, w) => { tone(c, o, w, 'sine', 170, 48, .26, .55, .003); noise(c, o, w, .20, .28, 'lowpass', 700, 200, .8, .003); tone(c, o, w + .10, 'triangle', 1568, 1568, .30, .08); },
    hop: (c, o, w) => tone(c, o, w, 'square', 300, 720, .14, .10),
    title: (c, o, w) => { [262, 330, 392, 523].forEach((f) => { tone(c, o, w, 'triangle', f, f, 3.0, .11, .03); tone(c, o, w, 'sawtooth', f * 2, f * 2, 1.6, .018, .06); }); [784, 1047, 1319, 1568].forEach((f, i) => tone(c, o, w + .12 + i * .13, 'triangle', f, f, 1.1, .11)); },
  };
  // ---- 언제 울릴지 (초). story.js 의 그림 시간표와 같은 값 ----
  const steps = (a, b, every, fx) => { const r = []; for (let t = a; t < b; t += every) r.push([+t.toFixed(3), fx]); return r; };
  const every = (a, b, gap, fx) => steps(a, b, gap, fx);
  const CUES = {
    0: [[0, 'night', 8.6], [6.2, 'gasp'], ...steps(.6, 6.2, .182, 'step'), ...steps(7.5, 9.3, .167, 'step'), ...steps(9.6, 14.8, .167, 'stair'),
      ...steps(15.2, 17.4, .167, 'stair'), [16.1, 'chime'], [17.4, 'door'], [17.62, 'gasp'], [17.9, 'train'], [19.9, 'sad'], [22.2, 'night', 9.5], ...every(22.7, 26, .8, 'sob'), [26.4, 'hum'], [27, 'pop'], [29, 'pop'], [31, 'pop']],
    3: [[0, 'night', 3], ...every(1.3, 2.5, .8, 'sob'), [2, 'magic'], [2, 'swoop', 2.6], [2.7, 'gasp'], [3.3, 'twinkle'], [4.6, 'land'], ...steps(5.65, 6.6, .167, 'step'), [6.6, 'hop'], [7.4, 'twinkle'], [8.8, 'title'], [8.9, 'swoop', 5], [10.6, 'twinkle'], [12, 'twinkle']],
  };
  Object.values(CUES).forEach((l) => l.sort((a, b) => a[0] - b[0]));

  function open() {
    if (ctx || !AC) return ctx;
    ctx = new AC(); out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.connect(ctx.destination);
    ctx.onstatechange = () => onchange(); newBus(); return ctx;
  }
  function newBus() { if (!ctx) return; const b = bus; if (b) { b.gain.setTargetAtTime(0, ctx.currentTime, .06); setTimeout(() => b.disconnect(), 500); } bus = ctx.createGain(); bus.gain.value = 1.8; bus.connect(out); }
  let running = true, act = -1, last = 0;
  const live = () => !!ctx && ctx.state === 'running' && !muted;
  const on = () => !!ctx && !muted && (ctx.state === 'running' || !running);   // 버튼 글자용: 영상을 멈춘 동안에도 '켜짐'
  function sync() { if (!ctx) return; if (running && !muted && !document.hidden) ctx.resume().catch(() => {}); else ctx.suspend().catch(() => {}); }
  const play = (fx, d) => { if (live()) FX[fx](ctx, bus, ctx.currentTime + .02, d); };
  document.addEventListener('visibilitychange', sync);
  // 첫 클릭·키 입력에서 소리를 연다
  const wake = (e) => { if (muted || (e && e.target.closest && e.target.closest('#snd'))) return;   // 소리 버튼은 toggle 이 맡는다
    open(); sync(); };
  ['pointerdown', 'keydown'].forEach((n) => addEventListener(n, wake, true));

  return {
    FX, CUES, play, wake, live, on,
    // 막을 바꾸거나 처음으로 돌아가면 울리던 소리를 끊는다
    scene(n, t = 0) { act = n; last = t - .001; newBus(); },
    // 그림 시각 t 까지 지나온 소리를 울린다. 화면이 늦어 한참 밀린 소리는 건너뛴다
    at(t) { const l = CUES[act]; if (l) for (const [c, fx, d] of l) if (c > last && c <= t && t - c < .25) play(fx, d); last = t; },
    run(on) { running = on; sync(); },
    end() { if (bus && ctx) bus.gain.setTargetAtTime(0, ctx.currentTime, .12); },
    toggle() { if (on()) muted = true; else { muted = false; open(); } try { sessionStorage.setItem('makcha-mute', muted ? '1' : '0'); } catch (e) {} sync(); onchange(); },
    set onchange(f) { onchange = f; },
  };
})();
