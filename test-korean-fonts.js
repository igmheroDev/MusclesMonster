#!/usr/bin/env node
'use strict';
/* item 9: 한글 글꼴을 시스템/Pretendard로. 구글 폰트 의존 제거 */
const fs = require('fs');
const path = require('path');
let failures = 0;
function ok(c, m) { if (c) console.log('PASS:', m); else { failures++; console.error('FAIL:', m); } }
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

const html = read('index.html');
ok(!/fonts\.googleapis|fonts\.gstatic/.test(html), 'index.html에 구글 폰트 요청 없음');
ok(/--font-sans:\s*"Pretendard"/.test(html), ':root에 --font-sans (Pretendard 우선)');
ok(/Apple SD Gothic Neo/.test(html) && /Noto Sans KR/.test(html) && /Malgun Gothic/.test(html),
  '시스템 한글 글꼴 대체(Apple SD Gothic Neo, Noto Sans KR, 맑은 고딕)');
ok(/font-family:\s*var\(--font-sans\)/.test(html), '본문 글꼴이 var(--font-sans)를 씀');
ok(!/font-family:\s*'Inter'/.test(html) && !/font-family:'Inter'/.test(html), 'Inter 글꼴 지정 없음');
ok(!/Space Grotesk/.test(html), 'Space Grotesk 글꼴 지정 없음');

const appFiles = [
  'bodyMap3d.js', 'bodyMapLive.js', 'celebrateFx.js', 'comboFx.js',
  'hypeFx.js', 'workoutCompleteMap.js',
];
const joined = appFiles.map(read).join('\n');
ok(!/fonts\.googleapis|Space Grotesk|font-family:\s*'Inter'/.test(joined),
  '앱 모듈에도 구글/Inter/Space Grotesk 글꼴 없음');
ok(appFiles.every((f) => read(f).includes('var(--font-sans)')), '앱 모듈도 var(--font-sans) 사용');

['demo-body-map-3d.html', 'demo-body-map-modes.html'].forEach((f) => {
  const t = read(f);
  ok(!/fonts\.googleapis/.test(t), `${f} 구글 폰트 링크 없음`);
  ok(!/Space Grotesk/.test(t) && /Pretendard/.test(t), `${f} 시스템/Pretendard 스택`);
});

if (failures) { console.log(`=== 최종: ${failures} FAILED ✗ ===`); process.exit(1); }
console.log('=== 최종: ALL PASSED ✓ ===');
