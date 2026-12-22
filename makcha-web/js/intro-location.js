// 현재 위치 핀 📍 (Mona12 컬러 이모지의 픽셀): [색, 모양]. 핀 끝이 (0,0), 한 칸이 1. 도입부와 앱 지도가 같은 그림을 쓴다
const MAKCHA_PIN = [
  ['#82AEC0', 'M-1-1H0V0H1V-5H-1z'],
  ['#2F7889', 'M-2-5H-1V-4H1V-5H2V-6H-2z'],
  ['#F44336', 'M-3-6H-2V-5H2V-6H3V-10H2V-11H-2V-10H-3z'],
  ['#FF7555', 'M-2-7H-1V-8H0V-9H1V-10H-1V-9H-2z'],
];

// 위치는 한 번만 읽고, 좌표 전송이나 저장 없이 지도 좌표로 바꾼다. 도입부(index.html)와 앱(app.html)이 같이 쓴다.
// 가까운 역을 찾으면 {name, approx, point} 를 돌려주고 이 탭에 역 이름만 적어 둔다. 못 찾으면 {error}
function nearestStation({latitude: lat, longitude: lon, accuracy}) {
  if (accuracy > 3000) return {error:'위치 오차가 커요'};
  const point = MAP.proj(lat, lon);
  const [[a,b],[c,d]] = GEO.M;
  const det = a*d - b*c;
  let best = Infinity, name = '';
  for (const [n,x,y] of MAP.st) {
    const dx = x - point[0], dy = y - point[1];
    const east = (d*dx - b*dy) / det * Math.cos(lat*Math.PI/180);
    const north = (a*dy - c*dx) / det;
    const distance = Math.hypot(east, north) * 111200;
    if (distance < best) { best = distance; name = n; }
  }
  if (!name || best > 5000) return {error:'가까운 수도권 역 없음'};
  const approx = accuracy > 500;
  try {
    sessionStorage.setItem('makcha-nearest', JSON.stringify({name, approx, at:Date.now()}));
  } catch {}
  return {name, approx, point};
}

function introLocation() {
  // 새 위치 확인에 실패했을 때 지난번 역을 현재 위치로 표시하지 않는다.
  try { sessionStorage.removeItem('makcha-nearest'); } catch {}
  const status = document.getElementById('locStatus');
  const sign = document.getElementById('place');
  const tag = document.getElementById('placeTag');
  const title = document.getElementById('placeName');
  const target = { point: Rails.points[MAP.orig], ready: false };
  const stationName = name => name.endsWith('역') ? name : name + '역';

  function finish(point, label, caption, message, example) {
    if (target.ready) return;
    clearTimeout(deadline);
    target.point = point;
    target.ready = true;
    title.textContent = label;
    tag.textContent = caption;
    status.textContent = message;
    // 역 이름 팻말(#place)은 스크린리더에서 숨겼으니, 찾은 역 이름은 이 안내 한 곳에서만 읽힌다
    if (!example) { const sr = document.createElement('span'); sr.className = 'sr-only'; sr.textContent = ' · ' + caption + ' ' + label; status.append(sr); }
    status.dataset.state = example ? 'example' : 'found';
    sign.style.setProperty('--letters', Math.max(4, label.length));
  }

  function example(reason) {
    finish(target.point, stationName(MAP.st[MAP.orig][0]), '예시 위치',
      reason + ' · 낙성대역 예시로 볼게요', true);
  }

  function locate({coords}) {
    if (target.ready) return;
    // 역 이름은 가까운 역에서 가져오되, 빛은 기기에서 받은 지점에 켠다.
    const {error, name, approx, point} = nearestStation(coords);
    if (error) return example(error);
    finish(point, stationName(name), (approx ? '대략적인 위치' : '내 위치') + ' · 가장 가까운 역',
      approx ? '대략적인 위치를 찾았어요' : '내 위치를 찾았어요', false);
  }

  // 권한 창을 그대로 두어도 도입부가 멈추지 않는다.
  const deadline = setTimeout(() => example('위치 확인이 늦어져요'), 8500);
  if (!navigator.geolocation || !isSecureContext) example('위치를 사용할 수 없어요');
  else {
    try {
      navigator.geolocation.getCurrentPosition(locate,
        error => example(error.code === 1 ? '위치 권한이 꺼져 있어요' : '위치를 찾지 못했어요'),
        {enableHighAccuracy:true, maximumAge:0, timeout:8000});
    } catch { example('위치를 사용할 수 없어요'); }
  }
  return target;
}
