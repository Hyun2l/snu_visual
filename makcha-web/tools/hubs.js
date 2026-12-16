// 밤늦게 사람이 많은 주요 역 → js/hubs.js
// 원본: 팀 저장소 data/out/ridership.json (서울 열린데이터광장, 역·시간대별 승차 인원, 한 달 합계)
// 밤 11시대(on_23) + 자정대(on_0) 승차를 역 이름별로 더해 많은 순 40곳. '꺼지는 내 지도'의 '곧 못 가게 되는 곳' 목록에 쓴다
// 실행: makcha-web 폴더에서 node tools/hubs.js
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const R = JSON.parse(fs.readFileSync(path.join(ROOT, '../data/out/ridership.json'), 'utf8'));
const sum = {};
R.rows.forEach((r) => { sum[r.station] = (sum[r.station] || 0) + (r.on_23 || 0) + (r.on_0 || 0); });
const top = Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([n, v]) => [n, Math.round(v / R.days)]);
fs.writeFileSync(path.join(ROOT, 'js/hubs.js'),
  '// 밤늦게 사람이 많은 주요 역 40곳: 밤 11시~새벽 1시 하루 평균 승차 인원 (' + R.month.slice(0, 4) + '-' + R.month.slice(4) + ', 서울 열린데이터광장, 팀 data/out/ridership.json)\n' +
  '// [역 이름, 하루 평균 승차]. 만들기: node tools/hubs.js\n' +
  'window.HUBS = ' + JSON.stringify(top) + ';\n');
console.log(top.slice(0, 12).map((x) => x.join(' ')).join(', '));
