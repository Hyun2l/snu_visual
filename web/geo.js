// 📍 현장 인증: 지금 위치가 고른 역에서 300m 안인지 브라우저 안에서만 계산한다.
// 좌표는 어디에도 보내거나 저장하지 않는다. 서버에는 "인증됨/아님"(true/false)만 간다.
// 위치는 브라우저가 알려 주는 값이라 마음먹으면 속일 수 있다 → "배지"로만 쓰고, 막는 데는 쓰지 않는다.

export const RADIUS_M = 300;

// 하버사인 공식: 지구를 공으로 보고 두 좌표 사이 거리(m)
export function meters(lat1, lon1, lat2, lon2) {
  const r = 6371000, rad = d => d * Math.PI / 180;
  const dp = rad(lat2 - lat1), dl = rad(lon2 - lon1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

export const geoAvailable = () => "geolocation" in navigator;

// 지금 위치 한 번 받기 → { lat, lon } 또는 { error }. 어디에도 저장하지 않는다.
export function here() {
  return new Promise(resolve => {
    if (!geoAvailable()) return resolve({ error: "unavailable" });
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      e => resolve({ error: e.code === 1 ? "denied" : "unavailable" }),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
  });
}

// → { near: true/false, dist: 미터 } 또는 { error: "denied" | "unavailable" | "timeout" }
export function checkNear(station) {
  return new Promise(resolve => {
    if (!geoAvailable()) return resolve({ error: "unavailable" });
    navigator.geolocation.getCurrentPosition(
      p => {
        const dist = Math.round(meters(p.coords.latitude, p.coords.longitude, station.lat, station.lon));
        resolve({ near: dist <= RADIUS_M, dist });
      },
      e => resolve({ error: e.code === 1 ? "denied" : e.code === 3 ? "timeout" : "unavailable" }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}
