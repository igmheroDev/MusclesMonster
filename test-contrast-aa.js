#!/usr/bin/env node
'use strict';
/* item 7: 회색 글자 대비 WCAG AA, "전체 데이터 내보내기" 오타 수정 */
const fs = require('fs');
const path = require('path');
let failures = 0;
function ok(c, m) { if (c) console.log('PASS:', m); else { failures++; console.error('FAIL:', m); } }
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

function lum(hexc) {
  const h = hexc.replace('#', '');
  const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
function contrast(a, b) {
  const L = [lum(a), lum(b)].sort((x, y) => x - y);
  return (L[1] + 0.05) / (L[0] + 0.05);
}

const html = read('index.html');
const dark = html.slice(html.indexOf(':root {'), html.indexOf('body.light'));
const light = html.slice(html.indexOf('body.light {'), html.indexOf('body.light nav'));
function varOf(block, name) {
  const m = block.match(new RegExp('--' + name + ':\\s*(#[0-9a-fA-F]{6})'));
  return m && m[1];
}

const darkMuted = varOf(dark, 'muted');
const darkMuted2 = varOf(dark, 'muted2');
const lightMuted = varOf(light, 'muted');
const lightMuted2 = varOf(light, 'muted2');
ok(darkMuted === '#8a8aa4', '다크 --muted 는 #8a8aa4 (기존 #6b6b85보다 밝음)');
ok(darkMuted2 === '#8686a0', '다크 --muted2 는 #8686a0 (기존 #4a4a5e보다 밝음)');
ok(lightMuted === '#5c5c72', '라이트 --muted 는 #5c5c72 (기존 #8a8aa0보다 어두움)');
ok(lightMuted2 === '#626278', '라이트 --muted2 는 #626278 (기존 #b5b5c5보다 어두움)');

const darkBgs = { bg: varOf(dark, 'bg'), surface: varOf(dark, 'surface'), card: varOf(dark, 'card'), 'card-hover': varOf(dark, 'card-hover') };
const lightBgs = { bg: varOf(light, 'bg'), surface: varOf(light, 'surface'), card: varOf(light, 'card'), 'card-hover': varOf(light, 'card-hover') };
ok(Object.values(darkBgs).every(Boolean) && Object.values(lightBgs).every(Boolean), '배경 변수 읽음');

function report(label, fg, bgs) {
  const rows = Object.entries(bgs).map(([k, bg]) => [k, bg, contrast(fg, bg)]);
  const min = Math.min(...rows.map((r) => r[2]));
  ok(min >= 4.5, `${label} ${fg} 모든 배경에서 4.5:1 이상 (최저 ${min.toFixed(2)}:1 @ ${rows.sort((a,b)=>a[2]-b[2])[0][0]})`);
  return rows;
}
report('다크 muted', darkMuted, darkBgs);
report('다크 muted2', darkMuted2, darkBgs);
report('라이트 muted', lightMuted, lightBgs);
report('라이트 muted2', lightMuted2, lightBgs);

// 본문(#text)도 AA 유지
ok(contrast(varOf(dark, 'text'), darkBgs['card-hover']) >= 4.5, '다크 본문 글자도 card-hover 위에서 AA');
ok(contrast(varOf(light, 'text'), lightBgs['card-hover']) >= 4.5, '라이트 본문 글자도 card-hover 위에서 AA');

const files = ['app.js', 'backupWriter.js', 'index.html', 'sw.js', 'bodyMap3d.js', 'bodyMapLive.js', 'workoutCompleteMap.js', 'celebrateFx.js'];
const joined = files.map(read).join('\n');
ok(!joined.includes('전체 데이터보내기'), '오타 "전체 데이터보내기" 없음');
ok(!joined.includes('수동보내기'), '남은 오타 "수동보내기" 없음');
ok((read('backupWriter.js').match(/전체 데이터 내보내기/g) || []).length >= 4, 'backupWriter 안내문에 "전체 데이터 내보내기"');
ok(read('app.js').includes('전체 데이터 내보내기'), 'app.js 안내문에 "전체 데이터 내보내기"');
ok(html.includes('<div class="sr-label">전체 데이터 내보내기</div>'), '설정 화면 라벨은 그대로 "전체 데이터 내보내기"');

ok(!joined.includes('#6b6b85') && !html.includes('#4a4a5e'), '옛 다크 회색(#6b6b85/#4a4a5e)을 앱 코드에서 제거');
ok(!html.includes('#8a8aa0') && !html.includes('#b5b5c5'), '옛 라이트 회색을 CSS 변수에서 제거');
ok((read('bodyMap3d.js') + read('bodyMapLive.js') + read('workoutCompleteMap.js') + read('celebrateFx.js')).includes('var(--muted, #8a8aa4)'), '모듈 폴백 색도 새 다크 muted');

ok(/recovr-cache-v114/.test(read('sw.js')), 'SW 캐시 v109');

if (failures) { console.log(`=== 최종: ${failures} FAILED ✗ ===`); process.exit(1); }
console.log('=== 최종: ALL PASSED ✓ ===');
