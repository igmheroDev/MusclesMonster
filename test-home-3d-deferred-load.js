/* 홈 3D 지연 로드 + 렌더 루프 일시정지 — 소스 배선 정적 검증
 * (실제 브라우저 동작은 scripts/manual-home3d-perf-check.js 로 확인) */
const fs = require('fs');
const body = fs.readFileSync(__dirname + '/bodyMap3d.js', 'utf8');
const modes = fs.readFileSync(__dirname + '/heatmap3dModes.js', 'utf8');
const sw = fs.readFileSync(__dirname + '/sw.js', 'utf8');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
let failed = 0;
function ok(cond, name) { if (cond) console.log('PASS:', name); else { failed++; console.log('FAIL:', name); } }

// 지연 로드
ok(/function waitForLoadWindow\(/.test(modes), '지연 로드 게이트 존재');
ok(/requestIdleCallback/.test(modes) && /IntersectionObserver/.test(modes), '유휴 + 화면 근처 조건 사용');
ok(/LOAD_FAR_FALLBACK_MS/.test(modes), '멀리 있어도 일정 시간 뒤 로드(폴백)');
ok(/BodyMap3D\.prepareHost/.test(modes), '기다리는 동안 자리표시(레이아웃 유지)');
ok(/deferredPending/.test(modes), '중복 마운트 방지');
const gateIdx = modes.indexOf('await waitForLoadWindow(shared)');
const mountIdx = modes.indexOf('BodyMap3D.mount(MOUNT_ID');
ok(gateIdx > 0 && mountIdx > gateIdx, '마운트(three.js 로드)는 게이트 뒤에서만 시작');
ok(!/<script[^>]*three\.module/.test(html), 'index.html 에서 three.js 직접 로드하지 않음');

// 일시정지
ok(/function syncLoop\(/.test(body) && /cancelAnimationFrame\(state\.raf\)/.test(body), '루프 정지/재개 함수');
ok(/pause\.offscreen/.test(body) && /visibilitychange/.test(body) && /pause\.scrolling/.test(body), '화면 밖 / 탭 숨김 / 스크롤 중 이유 3가지');
ok(/state\.dragging && state\.dragAxis === 'x'/.test(body), '가로 회전 중에는 스크롤이어도 멈추지 않음');
ok(/state\._lastFrameTs = 0/.test(body), '재개 시 FPS 품질 측정 초기화');
ok(/state\.io\.disconnect\(\)/.test(body), '정리 시 IntersectionObserver 해제');
ok(/getRenderStats/.test(body), '렌더 통계 노출(검증용)');

// 서비스워커
ok(/recovr-cache-v108/.test(sw), 'SW 캐시 v104');

if (failed) { console.log(`=== 최종: ${failed} FAILED ✗ ===`); process.exit(1); }
console.log('=== 최종: ALL PASSED ✓ ===');
