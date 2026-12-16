// 승강장 접근 띠 계산(js/strip.js) 확인. 실행: node makcha-web/tools/strip_check.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/data.js'), 'utf8') + ';globalThis.MAP=MAP;');
const SP = require(path.join(root, 'js/strip.js'));
const idx = (n) => MAP.st.findIndex((s) => s[0] === n);
const at = (n) => { const i = idx(n); assert(i >= 0, n + ' 역이 자료에 없음'); return i; };

// 2호선 홍대입구 → 합정 (외선순환 = 지도에서 반시계 방향)
const g2 = ['2', at('홍대입구'), 0, '성수', '', 0, 0, [at('홍대입구'), at('합정')]];
const s2 = SP.strip(MAP, g2, 4);
assert.deepStrictEqual(s2.sts.map((i) => MAP.st[i][0]).slice(-3), ['신촌', '홍대입구', '합정']);
assert.strictEqual(s2.cw, false, '홍대입구→합정은 반시계(외선)여야 함');
assert.strictEqual(SP.heading(MAP, s2, { st: '신촌', dir: '1', dest: '성수' }, idx), 1, '외선 열차는 내 쪽으로');
assert.strictEqual(SP.heading(MAP, s2, { st: '신촌', dir: '0', dest: '성수' }, idx), -1, '내선 열차는 반대쪽');

// 3호선처럼 끝이 있는 노선은 행선지로 판단 (순환선 아님)
const p3 = Object.values(MAP.plans).flatMap((p) => p.s || []).find((g) => g[0] === '3' && g[7].length > 2);
assert(p3, '3호선 구간이 있는 경로가 있어야 함');
const s3 = SP.strip(MAP, p3, 4);
assert.strictEqual(s3.cw, null);
const ahead = MAP.st[p3[7][p3[7].length - 1]][0], up = MAP.st[s3.sts[0]][0];
assert.strictEqual(SP.heading(MAP, s3, { st: up, dest: ahead }, idx), 1, '내 방향 끝역행이면 다가오는 열차');

// 자리: 도착이면 역 칸 그대로, 전역 출발이면 반 칸쯤 앞
assert.strictEqual(SP.pos(s2, { st: '신촌', status: '1' }, idx), s2.me - 1);
assert(SP.pos(s2, { st: '신촌', status: '3' }, idx) < s2.me - 1);
console.log('strip_check OK:', s2.sts.map((i) => MAP.st[i][0]).join(' → '), '/', s3.sts.map((i) => MAP.st[i][0]).join(' → '));
