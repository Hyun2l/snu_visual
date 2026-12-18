// 도쿄 공공교통 오픈데이터(ODPT) 역 정보 읽기.
// 원본 JSON 은 <작업폴더>/odpt/station_<사업자>.json 에만 둔다 (ODPT 라이선스상 원본·가공 데이터를 공개 저장소에 올리면 안 됨).
// 지도에는 그림(타일)으로만 들어간다. 파일이 없으면 빈 목록 → OSM 이름만 쓴다.
const fs = require('fs');
const path = require('path');
const { WORK } = require('./work');

const DIR = path.join(WORK, 'odpt');

// ODPT 한국어 역명의 꺾쇠 덧말 정리:
//  "니주바시마에<마루노우치선>" → "니주바시마에" (어느 노선인지는 지도 선으로 보임)
//  "메이지진구마에<하라주쿠>"   → "메이지진구마에(하라주쿠)" (공식 부역명은 남김)
//  "오시아게<스가이트리>"       → "오시아게(스카이트리)" (원본 오타만 고침)
const koName = (k) => (k || '')
  .replace(/<[^>]*선>$/, '')
  .replace(/스가이트리/, '스카이트리')
  .replace(/<([^>]*)>$/, '($1)')
  .trim();

// [{ ja, en, ko, x, y }] : 좌표가 있는 역만
function stations(city) {
  if (city.id !== 'tokyo' || !fs.existsSync(DIR)) return [];
  const out = [];
  for (const f of fs.readdirSync(DIR).filter((f) => /^station_.+\.json$/.test(f))) {
    for (const s of JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))) {
      const t = s['odpt:stationTitle'] || {};
      if (s['geo:lat'] == null) continue;
      out.push({ ja: t.ja || s['dc:title'] || '', en: t.en || '', ko: koName(t.ko), x: city.px(s['geo:long']), y: city.py(s['geo:lat']) });
    }
  }
  return out;
}

module.exports = { stations, DIR };
