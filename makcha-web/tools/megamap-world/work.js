// 작업 폴더: OSM 원본(.osm.pbf), 추출 결과, 레이어 원본 PNG, 미리보기. 저장소 밖에 둔다 (용량 큼).
// 환경변수 MEGA_WORK 로 바꿀 수 있다. 기본값: 저장소 옆 폴더 ../megamap-world-work
const path = require('path');
const WORK = process.env.MEGA_WORK || path.resolve(__dirname, '..', '..', '..', '..', 'megamap-world-work');
module.exports = { WORK, OSM: path.join(WORK, 'osm'), OUT: path.join(WORK, 'out'), TILES: path.resolve(__dirname, '..', '..', 'megamap-world', 'tiles') };
