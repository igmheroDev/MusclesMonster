/**
 * 추가 운동(item 4) 크로스체크 — 종목 선택/필터, 새 운동으로 기록 추가·저장, 회복도 변화 (수동 실행용)
 *   PW_PATH=<playwright-core 경로> TAG=before|after OUT=<폴더> node scripts/manual-new-exercises-check.js [rootDir]
 * iPhone 13 / Pixel 5, 터치 켬. report-<TAG>.json + 스크린샷 저장.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');

const ROOT = path.resolve(process.argv[2] || process.cwd());
const TAG = process.env.TAG || 'run';
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/item4-new-exercises';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
// 예전 기록(이두·전완·햄스트링은 건드리지 않음 → 새 운동 저장 후 회복도 변화가 보임)
function seed() {
  const ex = (name, w, r, n = 3) => ({ name, weight: w, reps: r, sets: n, setDetails: Array.from({ length: n }, () => ({ weight: w, reps: r, completed: true })) });
  const s = (d, list, type = 'upper') => ({ date: daysAgo(d), startTime: '19:00', duration: 60, type, fatigue: 3, exercises: list,
    createdAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString(), updatedAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString() });
  return [s(8, [ex('벤치 프레스', 60, 8), ex('랫 풀다운', 50, 10)]), s(10, [ex('스쿼트', 80, 8), ex('인클라인 덤벨 컬', 12, 10)], 'lower')];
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
  const report = { root: ROOT, tag: TAG, devices: {} };
  const devs = [{ name: 'iPhone13', device: 'iPhone 13' }, { name: 'Pixel5', device: 'Pixel 5', viewport: { width: 412, height: 869 } }];
  try {
    for (const dev of devs) {
      const r = (report.devices[dev.name] = {});
      const ctx = await browser.newContext({ ...devices[dev.device], ...(dev.viewport ? { viewport: dev.viewport } : {}), hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark' });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('dialog', (d) => { errors.push('dialog: ' + d.message()); d.dismiss(); });
      await page.addInitScript((data) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('recovr_workouts_v1', JSON.stringify(data)); localStorage.setItem('__seeded', '1'); } }, seed());
      await page.goto(base + '/index.html', { waitUntil: 'load' });
      await sleep(1500);
      const shot = (n) => page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-${n}.png`) });
      const recovery = () => page.evaluate(() => { const rec = calcMuscleRecovery(loadWorkouts(), loadSettings()); const o = {}; ['biceps', 'forearms', 'hamstrings', 'back', 'shoulder', 'quads', 'core', 'chest'].forEach((m) => { o[m] = { pct: Math.round(rec[m].recoveryPct), volume: Math.round(rec[m].volume) }; }); return o; });
      r.recoveryBefore = await recovery();

      await page.tap('.nav-item.fab'); await sleep(900);
      if (!(await page.$('#exPickerOverlay.show'))) { await page.tap('.pick-exercise-top-btn'); await sleep(700); }
      const listNames = () => page.evaluate(() => [...document.querySelectorAll('#exPickerList .ex-picker-item-name')].map((e) => e.textContent.trim()));
      r.equipmentOptions = await page.evaluate(() => [...document.querySelectorAll('#exPickerEquipment option')].map((o) => `${o.value}:${o.textContent.trim()}`));
      r.totalInPicker = (await listNames()).length;
      r.equipment = {};
      for (const o of r.equipmentOptions.map((x) => x.split(':')[0]).filter((v) => v !== 'all')) {
        await page.selectOption('#exPickerEquipment', o); await sleep(200);
        const l = await listNames(); r.equipment[o] = { count: l.length, names: l };
        if (['band', 'ezbar', 'landmine', 'other'].includes(o)) await shot(`picker-equip-${o}`);
      }
      await page.selectOption('#exPickerEquipment', 'all'); await sleep(200);
      r.muscle = {};
      const chips = await page.evaluate(() => [...document.querySelectorAll('.ex-picker-chip')].map((c) => c.getAttribute('data-cat')));
      for (const cat of chips) {
        await page.tap(`.ex-picker-chip[data-cat="${cat}"]`); await sleep(200);
        const l = await listNames(); r.muscle[cat] = { count: l.length, names: l };
        if (['arms', 'calves', 'adductors', 'mobility'].includes(cat)) await shot(`picker-muscle-${cat}`);
      }
      await page.tap('.ex-picker-chip[data-cat="all"]'); await sleep(200);
      // 조합 필터: 팔 + 밴드
      if (r.equipmentOptions.some((x) => x.startsWith('band:'))) {
        await page.tap('.ex-picker-chip[data-cat="arms"]'); await page.selectOption('#exPickerEquipment', 'band'); await sleep(250);
        r.combo_arms_band = await listNames(); await shot('picker-combo-arms-band');
      }
      await page.selectOption('#exPickerEquipment', 'all'); await page.tap('.ex-picker-chip[data-cat="all"]'); await sleep(200);

      r.hasNewCatalog = await page.evaluate(() => typeof ExerciseCatalog !== 'undefined' && !!ExerciseCatalog.get('조트만 컬'));
      if (r.hasNewCatalog) {
        // 새 운동 1: 조트만 컬 (검색 → 선택 → 세트 입력)
        await page.fill('#exPickerSearch', '조트만'); await sleep(250); await shot('picker-search-new');
        await page.tap('.ex-picker-item'); await sleep(500);
        const fillSet = async (rowIdx, w, rp) => {
          const row = (await page.$$('#exerciseRows .exercise-row-wrap'))[rowIdx];
          let sets = await row.$$('.set-row');
          if (!sets.length) { await (await row.$('.add-set-btn')).tap(); await sleep(200); sets = await row.$$('.set-row'); }
          await (await sets[0].$('.set-weight')).fill(String(w));
          await (await sets[0].$('.set-reps')).fill(String(rp));
          await (await sets[0].$('.set-check')).tap(); await sleep(150);
        };
        await fillSet(0, 14, 10);
        // 새 운동 2: 파워 클린
        await page.tap('.add-exercise-btn'); await sleep(900);
        await page.fill('#exPickerSearch', '파워 클린'); await sleep(250);
        await page.tap('.ex-picker-item'); await sleep(500);
        await fillSet(1, 50, 5);
        r.formNames = await page.evaluate(() => [...document.querySelectorAll('#exerciseRows .ex-name')].map((i) => i.value));
        await shot('workout-form-new-exercises');
        await page.tap('#saveBtn'); await sleep(1200);
        r.saved = await page.evaluate(() => { const w = loadWorkouts(); const last = w[w.length - 1]; return { count: w.length, names: last.exercises.map((e) => e.name), sets: last.exercises.map((e) => (e.setDetails || []).length), inProgress: !!last.inProgress }; });
        r.recoveryAfter = await recovery();
        // 운동 완료 화면(부위 지도)이 뜨면 스크린샷 후 닫는다
        if (await page.$('#wcmOverlay.show')) { await shot('workout-complete'); await page.tap('#wcmOverlay .wcm-primary'); await sleep(600); }
        await shot('home-after-save');
        // 기록 목록에서 새 운동 이름 확인
        await page.tap('.nav-item[data-view="log"]'); await sleep(600);
        for (const ic of await page.$$('.wi-expand-icon')) { await ic.tap(); await sleep(120); }
        r.logShowsNew = await page.evaluate(() => { const t = document.body.innerText; return ['조트만 컬', '파워 클린'].every((n) => t.includes(n)); });
        await shot('log-after-save');
      }
      r.errors = errors;
      await ctx.close();
    }
  } finally {
    fs.writeFileSync(path.join(OUT, `report-${TAG}.json`), JSON.stringify(report, null, 2));
    await browser.close(); server.close();
  }
  console.log('done', path.join(OUT, `report-${TAG}.json`));
})().catch((e) => { console.error(e); process.exit(1); });
