#!/usr/bin/env node
'use strict';
/* item 6: 늦게 불러오는 스크립트(lazyLoader.js) */
const fs = require('fs');
const path = require('path');
let failures = 0;
function ok(c, m) { if (c) console.log('PASS:', m); else { failures++; console.error('FAIL:', m); } }
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

function makeEnv(opts) {
  const appended = [];
  const failSrc = (opts && opts.fail) || new Set();
  const listeners = {};
  const document = {
    readyState: (opts && opts.readyState) || 'complete',
    head: { appendChild(el) { appended.push(el); setTimeout(() => (failSrc.has(el.src) ? el.onerror() : el.onload()), 0); } },
    createElement() { return { remove() {} }; },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { listeners[t] = (listeners[t] || []).filter((f) => f !== fn); },
  };
  const idle = [];
  const window = { requestIdleCallback: (fn) => { idle.push(fn); }, addEventListener(t, fn) { (listeners['w:' + t] = listeners['w:' + t] || []).push(fn); } };
  const L = new Function('document', 'window', 'setTimeout', 'console', read('lazyLoader.js') + '; return LazyScripts;')(document, window, setTimeout, { warn() {} });
  return { L, appended, idle, listeners };
}

(async () => {
  // 1) ensure: 순서대로 넣고(async=false), 중복 호출은 한 번만
  let e = makeEnv();
  const p1 = e.L.ensure('fx'); const p2 = e.L.ensure('fx');
  ok(p1 === p2, '같은 그룹을 동시에 요청해도 한 번만 불러옴');
  ok(await p1 === true && e.L.isLoaded('fx'), 'ensure 완료 후 isLoaded=true');
  ok(e.appended.map((s) => s.src).join() === e.L.GROUPS.fx.join(), '파일을 그룹에 적은 순서대로 추가');
  ok(e.appended.every((s) => s.async === false), '순서 보장을 위해 async=false');
  const n = e.appended.length;
  await e.L.ensure('fx');
  ok(e.appended.length === n, '이미 불러온 그룹은 다시 추가하지 않음');
  ok(await e.L.ensure('없는그룹') === false, '없는 그룹은 false');

  // 2) onLoaded 후처리
  e = makeEnv(); let hit = 0;
  e.L.onLoaded('quick', () => { hit++; });
  ok(hit === 0, '불러오기 전에는 후처리 실행 안 함');
  await e.L.ensure('quick');
  ok(hit === 1, '불러온 뒤 후처리 1회 실행');
  e.L.onLoaded('quick', () => { hit++; });
  ok(hit === 2, '이미 불러온 뒤 등록하면 바로 실행');

  // 3) 실패하면 다음에 다시 시도, 후처리는 실행 안 함
  e = makeEnv({ fail: new Set(['bodyMapLive.js']) }); let h2 = 0; e.L.onLoaded('live', () => { h2++; });
  ok(await e.L.ensure('live') === false && h2 === 0 && !e.L.isLoaded('live'), '불러오기 실패: false, 후처리 없음');
  e.appended.length = 0;
  const again = e.L.ensure('live');
  ok(e.appended.length === 1, '실패 뒤에는 다시 시도할 수 있음');
  await again;

  // 4) 한가할 때 로드 예약: load 후 idle → 모든 그룹, 또는 첫 터치
  e = makeEnv({ readyState: 'complete' });
  e.L.scheduleIdle();
  ok(e.idle.length === 1 && e.appended.length === 0, '한가해질 때까지 기다림(바로 받지 않음)');
  e.idle[0]();
  await new Promise((r) => setTimeout(r, 60));
  ok(e.L.IDLE_ORDER.every((g) => e.L.isLoaded(g)), '한가할 때 모든 그룹을 불러옴');
  e = makeEnv({ readyState: 'complete' });
  e.L.scheduleIdle();
  (e.listeners.pointerdown || []).forEach((fn) => fn());
  await new Promise((r) => setTimeout(r, 60));
  ok(e.L.IDLE_ORDER.every((g) => e.L.isLoaded(g)), '첫 터치가 먼저 오면 바로 불러옴');
  ok((e.listeners.pointerdown || []).length === 0, '첫 터치 후 감시 해제');

  // 5) 파일/등록 정합성
  const html = read('index.html'); const sw = read('sw.js');
  const files = Object.values(makeEnv().L.GROUPS).flat();
  ok(files.length === 13, '지연 로드 파일 13개 (근육 반짝 결과 포함)');
  ok(files.every((f) => fs.existsSync(path.join(__dirname, f))), '지연 로드 파일이 모두 존재');
  ok(files.every((f) => !html.includes(`<script src="${f}"`)), 'index.html에서는 더 이상 즉시 로드하지 않음');
  ok(files.every((f) => sw.includes(`'./${f}'`)), '모두 sw.js 미리받기(ASSETS)에 있음 → 오프라인 가능');
  ok(files.every((f) => sw.includes(`'/${f}'`)), '모두 sw.js 네트워크 우선 목록에 있음');
  ok(sw.includes("'./lazyLoader.js'") && sw.includes("'/lazyLoader.js'"), 'lazyLoader.js 자체도 sw.js에 등록');
  ok(html.includes('<script src="lazyLoader.js">') && html.indexOf('lazyLoader.js') < html.indexOf('<script src="app.js">'), 'lazyLoader.js는 app.js보다 먼저');
  ok(/LazyScripts\.scheduleIdle\(\)/.test(html) && /LazyScripts\.onLoaded\('backup'/.test(html) && /onLoaded\('fx', rewireBackStack\)/.test(html), '시작 스크립트에서 후처리·예약 연결');
  ok(/recovrBackStackModules\(\)/.test(html), '뒤로가기 모듈 연결은 나중에 다시 연결 가능');
  // 사용 지점에서 보장(ensure)
  const app = read('app.js');
  ok(/function switchView[\s\S]{0,1400}ensureLazy\('quick'\)[\s\S]{0,200}ensureLazy\('backup'\)/.test(app), '통계/기록/설정 탭에서 해당 그룹 보장');
  ok(/function openModal\(\) \{\s*ensureLazy\('fx'\);[^\n]*\n\s*ensureLazy\('live'\);/.test(app), '기록 창을 열 때 축하/실시간 바디맵 보장');
  ok(/async function linkBackupFile\(\) \{\s*await ensureLazy\('backup'\)/.test(app) && /async function syncBackupAfterWorkoutSave\(\) \{\s*await ensureLazy\('backup'\)/.test(app), '백업 연결/저장 시 backup 그룹 보장');
  // 백업 알림: 백업 모듈이 아직 없을 때도 '연결됨'이면 알림을 띄우지 않음
  const ls = { _d: { recovr_backup_linked: 'true' }, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem() {} };
  const BR = new Function('localStorage', 'document', 'loadWorkouts', 'LazyScripts', read('backupReminder.js') + '; return BackupReminder;')(
    ls, undefined, () => Array.from({ length: 9 }, () => ({})), {});
  ok(BR.evaluate().show === false, '백업 모듈 로드 전이어도 자동 백업 연결 상태면 알림 안 띄움');

  if (failures) { console.log(`=== 최종: ${failures} FAILED ✗ ===`); process.exit(1); }
  console.log('=== 최종: ALL PASSED ✓ ===');
})();
