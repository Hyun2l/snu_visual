// 레이어 번호 → 그리는 함수
const base = require('./base');
module.exports = {
  '01': ({ city, F }) => base.render(city, F),
  '02': (ctx) => require('./transit').lines(ctx),
  '03': (ctx) => require('./landmarks').sprites(ctx),
  '04': (ctx) => require('./labels').places(ctx),
  '05': (ctx) => require('./transit').names(ctx),
  '06': (ctx) => require('./landmarks').names(ctx),
  '07': (ctx) => require('./landmarks').marks(ctx),
  '08': (ctx) => require('./bus').layer(ctx), // 도쿄만 (ODPT 심야 버스)
  '09': (ctx) => require('./bus').all(ctx), // 도쿄만 (ODPT 버스 노선 전체)
};
