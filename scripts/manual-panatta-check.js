/**
 * 파나타(Panatta) 머신 크로스체크 — '하이로우'·'파나타' 검색, 머신 필터, 기록 추가·저장, 부위 매핑·회복도 (수동 실행용)
 *   PW_PATH=<playwright-core 경로> TAG=before|after OUT=<폴더> node scripts/manual-new-exercises-check.js [rootDir]
 * iPhone 13 / Pixel 5, 터치 켬. report-<TAG>.json + 스크린샷 저장.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');

const ROOT = path.resolve(process.argv[2] || process.cwd());
const TAG = process.env.TAG || 'run';
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/panatta-machines';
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
      const recovery = () => page.evaluate(() => { const rec = calcMuscleRecovery(loadWorkouts(), loadSettings()); const o = {}; ['biceps', 'triceps', 'forearms', 'hamstrings', 'back', 'shoulder', 'quads', 'core', 'chest'].forEach((m) => { o[m] = { pct: Math.round(rec[m].recoveryPct), volume: Math.round(rec[m].volume) }; }); return o; });
      r.recoveryBefore = await recovery();

      await page.tap('.nav-item.fab'); await sleep(900);
      if (!(await page.$('#exPickerOverlay.show'))) { await page.tap('.pick-exercise-top-btn'); await sleep(700); }
      const listNames = () => page.evaluate(() => [...document.querySelectorAll('#exPickerList .ex-picker-item-name')].map((e) => e.textContent.trim()));
      const listMeta = () => page.evaluate(() => [...document.querySelectorAll('#exPickerList .ex-picker-item')].map((e) => (e.querySelector('.ex-picker-item-name') || {}).textContent + ' | ' + ((e.querySelector('.ex-picker-item-meta') || {}).textContent || '')));
      r.totalInPicker = (await listNames()).length;
      r.search = {};
      for (const [key, q] of [['하이로우', '하이로우'], ['슈퍼하이로우', '슈퍼하이로우'], ['파나타', '파나타'], ['english', 'super high row'], ['panatta', 'panatta'], ['초성', 'ㅅㅍㅎㅇㄹㅇ'], ['해머스트렝스', '해머스트렝스'], ['technogym', 'technogym'], ['iso-lateral row', 'iso-lateral row'], ['뉴텍', '뉴텍']]) {
        await page.fill('#exPickerSearch', q); await sleep(300);
        r.search[key] = await listMeta();
        if (['하이로우', '파나타', '해머스트렝스'].includes(key)) await shot(`picker-search-${{ '하이로우': 'highrow', '파나타': 'panatta', '해머스트렝스': 'hammer' }[key]}`);
      }
      // 머신 필터 + 파나타 검색
      await page.fill('#exPickerSearch', ''); await sleep(200);
      await page.selectOption('#exPickerEquipment', 'machine'); await sleep(250);
      r.machineFilterCount = (await listNames()).length;
      await page.fill('#exPickerSearch', '파나타'); await sleep(250);
      r.machinePanattaCount = (await listNames()).length;
      await page.selectOption('#exPickerEquipment', 'all'); await page.fill('#exPickerSearch', ''); await sleep(200);
      // 등 칩에서 슈퍼 하이로우 확인
      await page.tap('.ex-picker-chip[data-cat="back"]'); await sleep(250);
      r.backChipHasSuperHighRow = (await listNames()).includes('슈퍼 하이로우');
      await page.tap('.ex-picker-chip[data-cat="all"]'); await sleep(200);

      // 1) 슈퍼 하이로우 선택
      await page.fill('#exPickerSearch', '하이로우'); await sleep(250);
      await page.evaluate(() => { const it = [...document.querySelectorAll('#exPickerList .ex-picker-item')].find((e) => e.textContent.includes('슈퍼 하이로우')); it.click(); });
      await sleep(500);
      const fillSet = async (rowIdx, w, rp) => {
        const row = (await page.$$('#exerciseRows .exercise-row-wrap'))[rowIdx];
        let sets = await row.$$('.set-row');
        if (!sets.length) { await (await row.$('.add-set-btn')).tap(); await sleep(200); sets = await row.$$('.set-row'); }
        await (await sets[0].$('.set-weight')).fill(String(w));
        await (await sets[0].$('.set-reps')).fill(String(rp));
        await (await sets[0].$('.set-check')).tap(); await sleep(150);
      };
      await fillSet(0, 60, 10);
      // 2) 슈퍼 인클라인 체스트 프레스 (앞모습에서 가슴이 빛나는지 보려고)
      await page.tap('.add-exercise-btn'); await sleep(900);
      await page.fill('#exPickerSearch', '파나타 슈퍼'); await sleep(200);
      await page.fill('#exPickerSearch', 'super inclined chest'); await sleep(250);
      await page.evaluate(() => { const it = [...document.querySelectorAll('#exPickerList .ex-picker-item')].find((e) => e.textContent.includes('슈퍼 인클라인 체스트 프레스')); it.click(); });
      await sleep(500);
      await fillSet(1, 40, 10);
      r.formNames = await page.evaluate(() => [...document.querySelectorAll('#exerciseRows .ex-name')].map((i) => i.value));
      await shot('workout-form-panatta');
      await page.tap('#saveBtn'); await sleep(1200);
      r.saved = await page.evaluate(() => { const w = loadWorkouts(); const last = w[w.length - 1]; return { count: w.length, names: last.exercises.map((e) => e.name), sets: last.exercises.map((e) => (e.setDetails || []).length), inProgress: !!last.inProgress }; });
      r.mapping = await page.evaluate(() => {
        const out = {};
        ['슈퍼 하이로우', '슈퍼 인클라인 체스트 프레스'].forEach((n) => { out[n] = { muscles: getMusclesFromExerciseName(n), stim: ExerciseMuscleMap.getStimulation(n) }; });
        const last = loadWorkouts().slice(-1)[0];
        const sess = typeof WorkoutSparkleFinale !== 'undefined' && WorkoutSparkleFinale.buildSession ? WorkoutSparkleFinale.buildSession(last, loadWorkouts()) : null;
        out.sparkleGroups = sess ? sess.groups.map((g) => ({ id: g.id, label: g.label, sets: g.sets, assistSets: g.assistSets, hasFrontMask: !!g.mask })) : null;
        out.sparkleBackOnly = sess ? sess.backOnly : null;
        return out;
      });
      r.recoveryAfter = await recovery();
      // 축하 영상 → (탭) → 근육 반짝 → (탭 건너뛰기) → 결과 → 확인 → 운동 완료 요약
      r.flow = [];
      let shots = 0;
      for (let i = 0; i < 40; i += 1) {
        await sleep(700);
        const st = await page.evaluate(() => ({ wsf: !!document.querySelector('#wsfOverlay'), final: !!document.querySelector('#wsfOverlay.wsf-final'), wcm: !!document.querySelector('#wcmOverlay.show'), wcv: !!document.querySelector('#wcvOverlay.show') }));
        if (st.wcv && !st.wsf) { if (!r.flow.includes('video')) { await shot('celebrate-video'); r.flow.push('video'); } await page.touchscreen.tap(60, 400).catch(() => {}); await sleep(400); continue; }
        if (st.final) {
          await shot('sparkle-result'); r.flow.push('sparkle-result');
          r.sparkleLabel = await page.evaluate(() => document.querySelector('#wsfOverlay').getAttribute('aria-label'));
          await page.locator('#wsfOverlay .wsf-ok').tap(); await sleep(700);
          continue;
        }
        if (st.wsf && shots < 2) { await shot(`sparkle-playing-${++shots}`); r.flow.push('sparkle-playing'); }
        if (st.wcm && !st.wsf && !st.wcv) { await shot('workout-complete'); r.flow.push('wcm'); await page.tap('#wcmOverlay .wcm-primary'); await sleep(600); break; }
      }
      await shot('home-after-save');
      await page.tap('.nav-item[data-view="log"]'); await sleep(600);
      for (const ic of await page.$$('.wi-expand-icon')) { await ic.tap(); await sleep(120); }
      r.logShowsNew = await page.evaluate(() => { const t = document.body.innerText; return ['슈퍼 하이로우', '슈퍼 인클라인 체스트 프레스'].every((n) => t.includes(n)); });
      await shot('log-after-save');
      r.errors = errors;
      await ctx.close();
    }
  } finally {
    fs.writeFileSync(path.join(OUT, `report-${TAG}.json`), JSON.stringify(report, null, 2));
    await browser.close(); server.close();
  }
  console.log('done', path.join(OUT, `report-${TAG}.json`));
})().catch((e) => { console.error(e); process.exit(1); });
