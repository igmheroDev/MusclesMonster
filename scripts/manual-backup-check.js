/**
 * item 5 크로스체크 — 백업 알림 / 내보내기·가져오기에 초안 포함 / 저장 실패 안내 / Android 자동 백업 경로 (수동 실행용)
 *   PW_PATH=<playwright-core 경로> OUT=<폴더> node scripts/manual-backup-check.js [rootDir]
 * iPhone 13 / Pixel 5, 터치 켬.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');

const ROOT = path.resolve(process.argv[2] || process.cwd());
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/item5-backup';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function seedWorkouts() {
  const ex = (name, w, r, n = 3) => ({ name, weight: w, reps: r, sets: n, setDetails: Array.from({ length: n }, () => ({ weight: w, reps: r, completed: true })) });
  return [20, 17, 14, 11, 8, 5].map((d, i) => ({ date: daysAgo(d), startTime: '19:00', duration: 60, type: 'upper', fatigue: 3,
    exercises: [ex(i % 2 ? '벤치 프레스' : '랫 풀다운', 50 + i, 8)], createdAt: new Date(Date.now() - d * 864e5).toISOString(), updatedAt: new Date(Date.now() - d * 864e5).toISOString() }));
}
function seedDraft() {
  return { v: 2, date: daysAgo(0), startTime: '', duration: 0, type: 'lower', fatigue: 3, notes: '', sessionId: 'sess_test_1', editingIndex: null,
    exercises: [{ name: '스쿼트', weight: 80, reps: 5, sets: 2, setDetails: [{ weight: 80, reps: 5, completed: true }, { weight: 80, reps: 5, completed: false }] }],
    modalOpen: false, view: 'home', savedAt: new Date().toISOString() };
}
function startServer() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/plain' };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
      fs.readFile(path.join(ROOT, p), (err, data) => {
        if (err) { res.writeHead(404); res.end('missing'); return; }
        res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': data.length });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const { server, base } = await startServer();
  const report = { root: ROOT, devices: {} };
  const devs = [{ name: 'iPhone13', device: 'iPhone 13' }, { name: 'Pixel5', device: 'Pixel 5', viewport: { width: 412, height: 869 } }];
  try {
    for (const dev of devs) {
      const r = (report.devices[dev.name] = {});
      const ctx = await browser.newContext({ ...devices[dev.device], ...(dev.viewport ? { viewport: dev.viewport } : {}), hasTouch: true, isMobile: true, acceptDownloads: true, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark' });
      const page = await ctx.newPage();
      const errors = []; const dialogs = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('dialog', async (d) => { dialogs.push(d.message()); await d.accept(); });
      await page.addInitScript(({ w, d }) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('recovr_workouts_v1', JSON.stringify(w)); localStorage.setItem('recovr_workout_draft_v2', JSON.stringify(d)); localStorage.setItem('__seeded', '1'); } }, { w: seedWorkouts(), d: seedDraft() });
      const shot = (n) => page.screenshot({ path: path.join(OUT, `${dev.name}-${n}.png`) });
      const reminderVisible = () => page.evaluate(() => { const c = document.querySelector('#backupReminderHost .br-card'); return !!c && c.offsetParent !== null; });
      const goHome = async () => { await page.goto(base + '/index.html', { waitUntil: 'load' }); await sleep(1600); };

      // 1) 알림 표시
      await goHome();
      r.reminderShows = await reminderVisible();
      r.reminderText = await page.evaluate(() => (document.querySelector('#backupReminderHost .br-card') || {}).innerText || '');
      await shot('1-reminder-shows');
      // 2) 나중에 → 사라짐, 새로고침해도 쉼
      await page.tap('#backupReminderHost [data-br="later"]'); await sleep(400);
      r.dismissedHidden = !(await reminderVisible());
      await shot('2-reminder-dismissed');
      await goHome();
      r.stillHiddenAfterReload = !(await reminderVisible());
      r.snoozeDays = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('recovr_backup_reminder_v1') || '{}'); return s.snoozeUntil ? Math.round((s.snoozeUntil - Date.now()) / 864e5) : null; });
      // 3) 내보내기에 초안 포함 (알림의 [지금 내보내기])
      await page.evaluate(() => localStorage.removeItem('recovr_backup_reminder_v1'));
      await goHome();
      r.reminderBackAfterReset = await reminderVisible();
      const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#backupReminderHost [data-br="export"]')]);
      const file = path.join(OUT, `${dev.name}-exported-backup.json`);
      await download.saveAs(file);
      const exported = JSON.parse(fs.readFileSync(file, 'utf8'));
      r.export = { filename: download.suggestedFilename(), workouts: (exported.workouts || []).length, hasDraft: !!exported.draft, draftExercises: exported.draft ? exported.draft.exercises.map((e) => e.name) : null, keys: Object.keys(exported) };
      await sleep(400);
      r.reminderGoneAfterExport = !(await reminderVisible());
      r.settingsInfo = await page.evaluate(() => document.getElementById('lastBackupInfo').textContent);
      await shot('3-after-export');
      // 4) 가져오기로 초안 복원: 초안·기록 지우고 파일 가져오기
      await page.evaluate(() => { localStorage.removeItem('recovr_workout_draft_v2'); localStorage.removeItem('recovr_workouts_v1'); });
      await goHome();
      r.beforeImport = await page.evaluate(() => ({ draft: !!localStorage.getItem('recovr_workout_draft_v2'), workouts: loadWorkouts().length }));
      dialogs.length = 0;
      await page.setInputFiles('#importFile', file); await sleep(1200);
      r.import = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('recovr_workout_draft_v2') || 'null'); return { draftRestored: !!d, draftNames: d ? d.exercises.map((e) => e.name) : null, modalOpenFlag: d ? d.modalOpen : null, workouts: loadWorkouts().length, resumeBarShown: !!document.querySelector('#workoutResumeBar.show') }; });
      r.importAlert = dialogs.slice();
      await shot('4-after-import-resume-bar');
      // 5) 저장 실패 알림 (+ Android 자동 백업 경로 확인용 모의 파일 핸들)
      await page.evaluate(() => { localStorage.removeItem('recovr_workout_draft_v2'); });
      await goHome();
      await page.evaluate(() => {
        window.__writes = [];
        backupRootHandle = { kind: 'file', name: 'recovr_backup.json', queryPermission: async () => 'granted', requestPermission: async () => 'granted',
          createWritable: async () => ({ write: async (d) => { window.__writes.push(String(d)); }, close: async () => {}, abort: async () => {} }), getFile: async () => ({ size: 0, text: async () => '' }) };
        window.__origSet = Storage.prototype.setItem; window.__failing = true;
        Storage.prototype.setItem = function (k, v) { if (window.__failing && k === 'recovr_workouts_v1') { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; e.code = 22; throw e; } return window.__origSet.call(this, k, v); };
      });
      await page.tap('.nav-item.fab'); await sleep(900);
      if (!(await page.$('#exPickerOverlay.show'))) { await page.tap('.pick-exercise-top-btn'); await sleep(600); }
      await page.fill('#exPickerSearch', '친업'); await sleep(250);
      await page.tap('.ex-picker-item'); await sleep(500);
      const sets = await page.$$('#exerciseRows .exercise-row-wrap:last-child .set-row');
      let set0 = sets[0];
      if (!set0) { await (await page.$('#exerciseRows .exercise-row-wrap:last-child .add-set-btn')).tap(); await sleep(200); set0 = (await page.$$('#exerciseRows .exercise-row-wrap:last-child .set-row'))[0]; }
      await (await set0.$('.set-weight')).fill('0'); await (await set0.$('.set-reps')).fill('8'); await (await set0.$('.set-check')).tap(); await sleep(500);
      dialogs.length = 0;
      await page.tap('#saveBtn'); await sleep(900);
      r.failure = await page.evaluate(() => { const b = document.getElementById('storageFailBanner'); return { bannerShown: !!b && b.classList.contains('show'), bannerText: b ? b.querySelector('.sg-msg').textContent : null, modalStillOpen: document.getElementById('modalOverlay').classList.contains('show'), nameStillThere: [...document.querySelectorAll('#exerciseRows .ex-name')].map((i) => i.value), savedCount: JSON.parse(localStorage.getItem('recovr_workouts_v1') || '[]').filter((w) => !w.inProgress).length }; });
      r.failureAlert = dialogs.slice();
      await shot('5-save-failure-banner');
      await page.tap('#storageFailBanner [data-sg="close"]'); await sleep(300);
      r.bannerClosable = await page.evaluate(() => !document.getElementById('storageFailBanner').classList.contains('show'));
      // 복구 후 다시 저장 → 성공 + (Android) 자동 백업 파일 쓰기
      await page.evaluate(() => { window.__failing = false; });
      await page.tap('#saveBtn'); await sleep(1500);
      if (await page.$('#wcmOverlay.show')) { await shot('6-complete-screen'); await page.tap('#wcmOverlay .wcm-primary'); await sleep(500); }
      r.afterRecover = await page.evaluate(() => ({ modalClosed: !document.getElementById('modalOverlay').classList.contains('show'), savedCount: loadWorkouts().filter((w) => !w.inProgress).length, bannerHidden: !document.getElementById('storageFailBanner').classList.contains('show'), autoBackupSupported: BackupWriter.supportsAutoFileBackup(), autoBackupWrites: window.__writes.length, autoBackupHasNewWorkout: window.__writes.some((t) => t.includes('친업')) }));
      r.errors = errors;
      await ctx.close();
    }
  } finally {
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    await browser.close(); server.close();
  }
  console.log('done', path.join(OUT, 'report.json'));
})().catch((e) => { console.error(e); process.exit(1); });
