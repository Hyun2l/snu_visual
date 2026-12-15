// 택시비: web/ 사이트의 서울시 요금표 계산(web/taxi.js)을 그대로 빌려 온다. 요금표가 바뀌면 web/taxi.js 한 곳만 고치면 된다.
// 못 불러오면(공유용 압축본 등) app.js 는 예전 어림값(4,900원 + km당 1,071원)을 그대로 쓴다.
import { fareAt } from '../../web/taxi.js?v=20261215225444';

// km = 길 거리(직선의 1.3배), t = 21:00 기준 분 → { won, label }
window.MAKCHA_FARE = (km, t) => fareAt(km * 1000, t + 1260);
window.dispatchEvent(new Event('makcha-live'));   // 화면 다시 그리기
