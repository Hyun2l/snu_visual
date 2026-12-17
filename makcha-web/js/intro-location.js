// 위치는 도입부에서 한 번만 읽고, 좌표 전송이나 저장 없이 지도 좌표로 바꾼다.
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
    const {latitude: lat, longitude: lon, accuracy} = coords;
    if (accuracy > 3000) return example('위치 오차가 커요');

    // 역 이름은 가까운 역에서 가져오되, 빛은 기기에서 받은 지점에 켠다.
    const point = MAP.proj(lat, lon);
    const [[a,b],[c,d]] = GEO.M;
    const det = a*d - b*c;
    let best = Infinity, nearest = '';
    for (const [name,x,y] of MAP.st) {
      const dx = x - point[0], dy = y - point[1];
      const east = (d*dx - b*dy) / det * Math.cos(lat*Math.PI/180);
      const north = (a*dy - c*dx) / det;
      const distance = Math.hypot(east, north) * 111200;
      if (distance < best) { best = distance; nearest = name; }
    }
    if (!nearest || best > 5000) return example("가까운 수도권 역을 찾지 못했어요");
    const approx = accuracy > 500;
    try {
      sessionStorage.setItem('makcha-nearest', JSON.stringify({name:nearest, approx, at:Date.now()}));
    } catch {}
    finish(point, stationName(nearest), (approx ? '대략적인 위치' : '내 위치') + ' · 가장 가까운 역',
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
