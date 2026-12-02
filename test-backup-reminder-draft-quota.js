#!/usr/bin/env node
'use strict';
/* item 5: 백업 알림 / 백업에 작성 중 초안 포함 / 저장 실패 안내 */
const fs = require('fs');
const path = require('path');

let failures = 0;
function ok(cond, msg) { if (cond) console.log('PASS:', msg); else { failures++; console.error('FAIL:', msg); } }
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

function makeLocalStorage(opts) {
  const data = {};
  return {
    _data: data, failWrites: !!(opts && opts.failWrites),
    getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k, v) {
      if (this.failWrites) { const e = new Error('quota'); e.name = 'QuotaExceededError'; e.code = 22; throw e; }
      data[k] = String(v);
    },
    removeItem(k) { delete data[k]; },
  };
}

// ── 1. StorageGuard ─────────────────────────────────────────
{
  const ls = makeLocalStorage();
  const doc = { body: null, getElementById() { return null; } };
  const SG = new Function('localStorage', 'document', 'window', 'console', read('storageGuard.js') + '; return StorageGuard;')(ls, doc, {}, { warn() {} });
  ok(SG.setItem('a', '1', { what: '운동 기록' }) === true && ls._data.a === '1', '저장 성공 시 true');
  ls.failWrites = true;
  ok(SG.setItem('a', '2', { what: '운동 기록' }) === false, '용량 초과(QuotaExceededError)면 false 반환');
  ok(SG.isFailing() && SG.getLastKind() === 'quota' && SG.getFailureCount() === 1, '실패 상태·종류(quota)·횟수 기록');
  ls.failWrites = false;
  ok(SG.setItem('a', '3') === true && !SG.isFailing(), '다시 저장되면 실패 상태 해제');
  ok(SG.classify({ name: 'SecurityError' }) === 'blocked' && SG.classify({ name: 'Other' }) === 'unknown', '오류 종류 분류(막힘/기타)');
  const m = SG.messageFor('quota', '운동 기록');
  ok(/저장 공간이 가득/.test(m) && /백업 내보내기/.test(m), '용량 초과 안내문(한국어 + 내보내기 안내)');
  ok(/사생활 보호 모드/.test(SG.messageFor('blocked', '운동 기록')), '사생활 보호 모드 안내문');
}

// ── 2. BackupReminder.evaluate ─────────────────────────────
{
  const DAY = 24 * 60 * 60 * 1000;
  function make(workoutsCount, extra) {
    const ls = makeLocalStorage();
    if (extra && extra.linked) ls._data.recovr_backup_linked = 'true';
    const ctx = { n: workoutsCount };
    const BackupWriter = { supportsAutoFileBackup: () => !!(extra && extra.autoSupported) };
    const BR = new Function('localStorage', 'document', 'loadWorkouts', 'BackupWriter', read('backupReminder.js') + '; return BackupReminder;')(
      ls, undefined, () => Array.from({ length: ctx.n }, (_, i) => ({ date: '2026-01-01', exercises: [], id: i })).concat([{ inProgress: true }]), BackupWriter);
    return { BR, ls, ctx };
  }
  let t = make(2);
  ok(t.BR.evaluate().show === false, '운동 3회 미만이면 안 보임');
  t = make(5);
  ok(t.BR.evaluate().show === true, '백업한 적 없고 운동 5회 이상이면 보임(진행 중 기록은 제외)');
  t = make(4);
  ok(t.BR.evaluate().show === false, '운동 4회·방금 시작이면 아직 안 보임');
  t.ls._data[t.BR.STATE_KEY] = JSON.stringify({ firstSeenAt: Date.now() - 8 * DAY });
  ok(t.BR.evaluate().show === true, '첫 기준점에서 7일이 지나면 보임');
  t.BR.markExported();
  ok(t.BR.evaluate().show === false, '내보낸 직후에는 안 보임');
  t.ctx.n = 8;
  ok(t.BR.evaluate().show === false, '내보낸 뒤 새 운동 4회는 아직 안 보임');
  t.ctx.n = 9;
  ok(t.BR.evaluate().show === true, '내보낸 뒤 새 운동 5회면 보임');
  t.ctx.n = 5;
  t.ls._data[t.BR.STATE_KEY] = JSON.stringify({ lastExportAt: Date.now() - 8 * DAY, lastExportCount: 4 });
  ok(t.BR.evaluate().show === true, '마지막 백업 7일 지났고 새 운동 1회라도 있으면 보임');
  t.ls._data[t.BR.STATE_KEY] = JSON.stringify({ lastExportAt: Date.now() - 8 * DAY, lastExportCount: 5 });
  ok(t.BR.evaluate().show === false, '새 운동이 0회면 7일이 지나도 안 보임');
  // 나중에: 점점 길게 쉼
  t = make(10);
  ok(JSON.stringify(t.BR.SNOOZE_DAYS) === '[3,7,14,30]', '"나중에" 쉬는 기간 3→7→14→30일');
  t.ls._data[t.BR.STATE_KEY] = JSON.stringify({ firstSeenAt: Date.now() - 20 * DAY, snoozeUntil: Date.now() + 2 * DAY, dismissCount: 1 });
  ok(t.BR.evaluate().show === false, '"나중에" 누른 뒤 쉬는 동안은 안 보임');
  t.ls._data[t.BR.STATE_KEY] = JSON.stringify({ firstSeenAt: Date.now() - 20 * DAY, snoozeUntil: Date.now() - 1000, dismissCount: 1 });
  ok(t.BR.evaluate().show === true, '쉬는 기간이 끝나면 다시 보임');
  // 자동 백업이 연결되어 있으면 안 보임
  t = make(10, { autoSupported: true, linked: true });
  ok(t.BR.evaluate().show === false, 'Android 자동 파일 백업이 연결돼 있으면 안 보임');
  t = make(10, { autoSupported: true, linked: false });
  ok(t.BR.evaluate().show === true, '자동 백업 지원 브라우저라도 연결 안 했으면 보임');
  t = make(10, { autoSupported: false, linked: true });
  ok(t.BR.evaluate().show === true, 'iPhone(자동 백업 미지원)은 항상 보임 대상');
}

// ── 3. 초안 내보내기/가져오기 (WorkoutDraft.importFromBackup) ──
{
  const ls = makeLocalStorage();
  const doc = { visibilityState: 'visible', body: { classList: { add() {}, remove() {}, contains() { return false; } }, appendChild() {} }, head: { appendChild() {} },
    getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {}, createElement() { return { classList: { add() {}, remove() {} }, style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelector() { return null; } }; } };
  const WD = new Function('localStorage', 'document', 'window', 'navigator', 'setTimeout', 'clearTimeout',
    read('workoutDraft.js') + '; return WorkoutDraft;')(ls, doc, { addEventListener() {} }, {}, () => 0, () => {});
  const draft = { v: 2, date: '2026-12-01', exercises: [{ name: '벤치 프레스', sets: 3 }], savedAt: new Date(Date.now() - 20 * 3600e3).toISOString(), modalOpen: true, editingIndex: 7 };
  ok(WD.importFromBackup({ exercises: [] }) === 'empty', '내용 없는 초안은 복원하지 않음');
  ok(WD.importFromBackup(draft, { workoutsLength: 3 }) === 'restored', '초안 복원 성공');
  const saved = JSON.parse(ls._data[WD.STORAGE_KEY]);
  ok(saved.exercises[0].name === '벤치 프레스', '복원된 초안이 recovr_workout_draft_v2 에 저장됨');
  ok(saved.modalOpen === false, '가져온 직후 작성 창이 불쑥 열리지 않음(modalOpen=false)');
  ok(saved.editingIndex === null, '기록 수에 맞지 않는 수정 위치는 해제');
  ok(Date.now() - new Date(saved.savedAt).getTime() < 5000 && WD.isFresh(saved), '저장 시각이 가져온 시각으로 갱신돼 이어하기 가능(6시간 규칙)');
  const newer = { ...draft, exercises: [{ name: '스쿼트' }], savedAt: new Date(Date.now() - 30 * 3600e3).toISOString() };
  ok(WD.importFromBackup(newer, { workoutsLength: 3 }) === 'skipped-newer-local', '이 기기에 더 최근 초안이 있으면 덮어쓰지 않음');
  // 저장 실패 시
  ls.failWrites = true;
  ls._data[WD.STORAGE_KEY] = undefined; delete ls._data[WD.STORAGE_KEY];
  ok(WD.importFromBackup(draft, { workoutsLength: 3 }) === 'failed', '저장 공간 부족이면 failed 반환(조용히 성공 처리하지 않음)');
}

// ── 4. 소스 배선 ─────────────────────────────────────────────
const app = read('app.js');
ok(/payload\.draft = draft/.test(app) && /WorkoutDraft\.hasContent\(draft\)/.test(app), '백업 내용(buildBackupPayload)에 작성 중 초안 포함');
ok(/WorkoutDraft\.importFromBackup\(data\.draft/.test(app), '가져오기에서 초안 복원 호출');
ok(/function saveWorkouts[\s\S]{0,400}persistToStorage\(STORAGE_KEY/.test(app), 'saveWorkouts가 저장 실패를 감지(StorageGuard)');
const sw = app.slice(app.indexOf('function saveWorkout()'));
ok(/if \(saveWorkouts\(workouts\) === false\)[\s\S]{0,400}return;[\s\S]{0,200}clearDraft\(\)/.test(sw), '운동 저장 실패 시 작성 창·초안을 지우지 않고 중단');
ok(/운동을 저장하지 못했어요/.test(app), '저장 실패 알림 문구(한국어)');
ok(/BackupReminder\.render\(\)/.test(app) && /BackupReminder\.markExported\(\)/.test(app), '홈 렌더 시 알림 표시, 내보내기 시 기록');
const html = read('index.html');
ok(html.indexOf('storageGuard.js') < html.indexOf('src="app.js"'), 'storageGuard.js는 app.js보다 먼저 로드');
ok(html.includes('id="backupReminderHost"') && html.includes('backupReminder.js') && html.includes('id="lastBackupInfo"'), 'index.html에 알림 자리/스크립트/설정 표시 연결');
const swjs = read('sw.js');
ok(swjs.split('storageGuard.js').length - 1 >= 2 && swjs.split('backupReminder.js').length - 1 >= 2, 'sw.js 미리받기 + 네트워크 우선 목록에 신규 파일 포함');
ok(/recovr-cache-v108/.test(swjs), 'SW 캐시 v107');
// Android 자동 백업 경로는 그대로
ok(/async function writeBackupFile\(\)[\s\S]{0,300}buildBackupPayload\(\)/.test(app), 'Android 자동 백업은 같은 payload 사용(초안 포함)');

if (failures) { console.log(`=== 최종: ${failures} FAILED ✗ ===`); process.exit(1); }
console.log('=== 최종: ALL PASSED ✓ ===');
