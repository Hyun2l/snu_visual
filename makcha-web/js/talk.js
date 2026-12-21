// 발표 화면 두 개: 데이터(story.html?talk 4번째)와 결론(6번째). 숫자는 js/talk-data.js (전체 역 기준)
window.Talk = (() => {
  const C = window.TALK_CITIES, $ = (id) => document.getElementById(id);
  const T0 = 1260, A = 1320, B = 1620;                      // 자료 시작 21:00, 그리는 범위 22:00~03:00
  const hm = (m) => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const mins = (s) => { const [h, m] = s.split(':').map(Number); return (h < 12 ? h + 24 : h) * 60 + m; };
  const W = 300, H = 120, X = (m) => (m - A) / (B - A) * W, Y = (v) => 4 + (100 - v) / 100 * (H - 8);
  const line = (c) => c.map((v, i) => [T0 + i * 5, v]).filter(([m]) => m >= A && m <= B).map(([m, v], i) => (i ? 'L' : 'M') + X(m).toFixed(1) + ' ' + Y(v).toFixed(1)).join('');
  let day = 'wd';
  const state = (d) => d.half ? '<b>' + d.half + '</b> 절반 끊김' : '<b>' + d.night + '%</b> 밤새 운행';

  function charts() {
    const se = C[0][day];
    $('panels').innerHTML = C.map((c) => {
      const d = c[day], own = c.id === 'seoul', p = line(d.curve);
      return '<figure class="' + (own ? 'own' : '') + '"><figcaption><strong>' + c.name + '</strong><span>' + state(d) + '</span></figcaption>' +
        '<div class="plot"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + c.name + ' ' + (d.half ? d.half + '에 막차 절반이 끊김' : d.night + '%가 밤새 운행') + '">' +
        [1380, 1440, 1500, 1560].map((m) => '<path class="grid" d="M' + X(m) + ' 0V' + H + '"/>').join('') + '<path class="grid half" d="M0 ' + Y(50) + 'H' + W + '"/>' +
        '<path class="fill" d="' + p + 'L' + W + ' ' + Y(0) + 'L0 ' + Y(0) + 'Z"/>' + (own ? '' : '<path class="seoul-line" d="' + line(se.curve) + '"/>') + '<path class="city" d="' + p + '"/></svg><i class="cross" hidden></i></div>' +
        '<div class="ax"><span>22시</span><span>0시</span><span>3시</span></div></figure>';
    }).join('');
    document.querySelectorAll('#days button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.day === day));
    $('readout').textContent = $('readout').dataset.idle;
  }
  // 한 칸에 대면 여섯 칸 모두 같은 시각을 가리킨다
  function hover(e) {
    const plot = e.target.closest && e.target.closest('.plot'); if (!plot) return leave();
    const r = plot.getBoundingClientRect(), m = Math.round((A + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (B - A)) / 5) * 5, i = (m - T0) / 5;
    document.querySelectorAll('.cross').forEach((x) => { x.hidden = false; x.style.left = X(m) / W * 100 + '%'; });
    $('readout').innerHTML = '<b>' + hm(m) + '</b> 막차가 남은 비율 · ' + C.map((c) => c.name + ' ' + Math.round(c[day].curve[i]) + '%').join(' · ');
  }
  function leave() { document.querySelectorAll('.cross').forEach((x) => { x.hidden = true; }); $('readout').textContent = $('readout').dataset.idle; }

  function shifts() {
    const P = (s) => (mins(s) - 1380) / 180 * 100;           // 23:00~02:00
    $('shift').innerHTML = C.map((c) => {
      const w = c.wd.half, s = c.sat.half, own = c.id === 'seoul';
      if (!w) return '<li><strong>' + c.name + '</strong><div class="rail"><em>밤새 다님</em></div><span>끊기지 않음</span></li>';
      const a = P(w), b = P(s), d = mins(s) - mins(w);
      return '<li class="' + (own ? 'own' : '') + '" title="평일 ' + w + ', 토요일 ' + s + '"><strong>' + c.name + '</strong><div class="rail"><i class="bar2" style="left:' + Math.min(a, b) + '%;width:' + Math.abs(a - b) + '%"></i><i class="wd" style="left:' + a + '%"></i><i class="sat" style="left:' + b + '%"></i></div><span>' + (d ? Math.abs(d) + '분 ' + (d < 0 ? '일찍' : '늦게') : '같음') + '</span></li>';
    }).join('');
  }
  if ($('panels')) {   // 그래프 칸이 있을 때만
    $('days').onclick = (e) => { const b = e.target.closest('button'); if (b) { day = b.dataset.day; charts(); } };
    $('panels').addEventListener('pointermove', hover); $('panels').addEventListener('pointerdown', hover); $('panels').addEventListener('pointerleave', leave);
    charts();
  }
  shifts();
})();
