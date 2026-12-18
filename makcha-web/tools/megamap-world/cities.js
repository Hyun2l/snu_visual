// 도시별 지도 범위. 서울 메가맵과 같은 축척: 1px ≈ 2.5m, 위도·경도를 그대로 늘린 등장방형 투영.
// lon0/lat0 = 왼쪽 위 모서리, span = 덮는 경도·위도 폭.
const M_PER_PX = 2.5;
const C = {
  tokyo: {
    name: '도쿄', pbf: 'kanto.osm.pbf', lon0: 139.53, lon_span: 0.425, lat0: 35.83, lat_span: 0.288,
    trains: { name: /山手線|Yamanote|ゆりかもめ|りんかい|東京モノレール|Tokyo Monorail/ },
  },
  newyork: {
    name: '뉴욕', pbf: ['new-york.osm.pbf', 'new-jersey.osm.pbf'] /* 뉴저지(저지시티·호보컨) 포함 */, lon0: -74.17, lon_span: 0.45, lat0: 40.90, lat_span: 0.33,
    trains: { network: /^PATH$/ },
  },
  london: {
    name: '런던', pbf: 'greater-london.osm.pbf', lon0: -0.40, lon_span: 0.55, lat0: 51.65, lat_span: 0.29,
    trains: { name: /Elizabeth line|Overground|Mildmay|Windrush|Suffragette|Weaver|Lioness|Liberty/, network: /London Overground|Elizabeth line/ },
  },
  paris: {
    name: '파리', pbf: 'ile-de-france.osm.pbf', lon0: 2.10, lon_span: 0.50, lat0: 49.00, lat_span: 0.28,
    trains: { name: /^RER [A-E]\b/, ref: /^[A-E]$/, network: /^RER$/ },
  },
};
for (const k in C) {
  const c = C[k];
  c.id = k;
  const latc = c.lat0 - c.lat_span / 2;
  c.width = Math.round(c.lon_span * 111320 * Math.cos(latc * Math.PI / 180) / M_PER_PX);
  c.height = Math.round(c.lat_span * 111320 / M_PER_PX);
  c.px = (lon) => (lon - c.lon0) / c.lon_span * c.width;
  c.py = (lat) => (c.lat0 - lat) / c.lat_span * c.height;
}
module.exports = C;
module.exports.M_PER_PX = M_PER_PX;
