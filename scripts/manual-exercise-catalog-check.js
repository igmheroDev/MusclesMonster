/**
 * 운동 도구/부위 필터 + 종목 선택 화면 + 예전 기록 호환 크로스체크 (수동 실행용)
 *   PW_PATH=<playwright-core 경로> TAG=before|after OUT=<폴더> node scripts/manual-exercise-catalog-check.js [rootDir]
 * iPhone 13 / Pixel 5, 터치 켬. 필터별 목록·개수와 콘솔 에러를 report-<TAG>.json 에 저장하고 스크린샷을 남긴다.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');

const ROOT = path.resolve(process.argv[2] || process.cwd());
const TAG = process.env.TAG || 'run';
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/item3-exercise-catalog';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
// 예전에 저장된 기록(이름만 저장됨) — 오분류 대상 + 직접 입력 이름 포함
function seed() {
  const ex = (name, w, r, n = 3) => ({ name, weight: w, reps: r, sets: n, setDetails: Array.from({ length: n }, () => ({ weight: w, reps: r, completed: true })) });
  const dur = (name, min) => ({ name, mode: 'duration', durationMin: min, durationSets: [{ seconds: min * 60, completed: true }] });
  const s = (d, list, type = 'upper') => ({ date: daysAgo(d), startTime: '19:00', duration: 60, type, fatigue: 3, exercises: list,
    createdAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString(), updatedAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString() });
  return [
    s(1, [ex('인클라인 덤벨 컬', 14, 10), ex('벤치 프레스', 60, 8)]),
    s(2, [ex('워킹 런지', 20, 12), ex('스쿼트', 80, 8), dur('일립티컬', 20)], 'lower'),
    s(4, [ex('굿모닝', 40, 10), ex('케틀벨 클린', 16, 8), ex('내가 만든 운동', 10, 10)], 'full'),
  ];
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
      await page.addInitScript((data) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('recovr_workouts_v1', JSON.stringify(data)); localStorage.setItem('__seeded', '1'); } }, seed());
      await page.goto(base + '/index.html', { waitUntil: 'load' });
      await sleep(1500);

      // 예전 기록 호환: 이름 그대로 부위가 계산되는지 + 기록 목록에 보이는지
      r.oldRecords = await page.evaluate(() => {
        const names = ['인클라인 덤벨 컬', '워킹 런지', '일립티컬', '벤치 프레스', '스쿼트', '굿모닝', '케틀벨 클린', '내가 만든 운동'];
        const byName = {}; names.forEach((n) => { byName[n] = { muscles: getMusclesFromExerciseName(n), activities: getActivityTagsFromExerciseName(n) }; });
        const rec = calcMuscleRecovery(loadWorkouts(), loadSettings());
        const vol = {}; Object.keys(rec).forEach((m) => { vol[m] = Math.round(rec[m].volume); });
        return { byName, volumeByMuscle: vol, savedExerciseNames: loadWorkouts().flatMap((w) => w.exercises.map((e) => e.name)) };
      });
      await page.tap('.nav-item[data-view="log"]'); await sleep(600);
      // 접힌 기록 카드를 터치로 모두 펼쳐서 운동 이름이 보이는지 확인
      const icons = await page.$$('.wi-expand-icon');
      for (const ic of icons) { await ic.tap(); await sleep(150); }
      await sleep(300);
      r.logText = await page.evaluate(() => document.body.innerText);
      r.logShowsAllNames = ['인클라인 덤벨 컬', '워킹 런지', '일립티컬', '굿모닝', '케틀벨 클린', '내가 만든 운동'].every((n) => r.logText.includes(n));
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-oldrecords-log.png`) });
      await page.tap('.nav-item[data-view="home"]'); await sleep(400);

      // 종목 선택 화면
      await page.tap('.nav-item.fab'); await sleep(900);
      // 새 운동 추가 화면은 빈 칸을 만들며 종목 선택을 자동으로 연다. 안 열려 있으면 버튼으로 연다.
      if (!(await page.$('#exPickerOverlay.show'))) { await page.tap('.pick-exercise-top-btn'); await sleep(700); }
      const listNames = () => page.evaluate(() => [...document.querySelectorAll('#exPickerList .ex-picker-item-name')].map((e) => e.textContent.trim()));
      const shot = (n) => page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-picker-${n}.png`) });
      r.picker = {};
      r.picker.all = (await listNames()).length;
      await shot('all');

      const setEquip = async (v) => { await page.selectOption('#exPickerEquipment', v); await sleep(250); };
      const setChip = async (id) => { await page.tap(`.ex-picker-chip[data-cat="${id}"]`); await sleep(250); };

      r.equipment = {};
      for (const eq of ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'other']) {
        await setEquip(eq); const l = await listNames(); r.equipment[eq] = { count: l.length, names: l };
        if (eq === 'barbell' || eq === 'other') await shot(`equip-${eq}`);
      }
      await setEquip('all');

      r.muscle = {};
      for (const cat of ['chest', 'back', 'shoulder', 'quads', 'hamstrings', 'arms', 'core', 'cardio', 'mobility']) {
        await setChip(cat); const l = await listNames(); r.muscle[cat] = { count: l.length, names: l };
        if (['chest', 'arms', 'quads', 'cardio'].includes(cat)) await shot(`muscle-${cat}`);
      }
      // 조합: 바벨 + 가슴
      await setChip('chest'); await setEquip('barbell'); r.combo_chest_barbell = await listNames(); await shot('combo-chest-barbell');
      await setEquip('all'); await setChip('all');

      // 선택이 실제로 입력칸에 들어가는지 (인클라인 덤벨 컬)
      await page.fill('#exPickerSearch', '인클라인 덤벨 컬'); await sleep(250);
      await page.tap('.ex-picker-item'); await sleep(500);
      r.pickedFillsRow = await page.evaluate(() => { const i = document.querySelector('#exerciseRows .ex-name'); return i ? i.value : null; });
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-picker-selected.png`) });
      r.errors = errors;
      await ctx.close();
    }
  } finally {
    fs.writeFileSync(path.join(OUT, `report-${TAG}.json`), JSON.stringify(report, null, 2));
    await browser.close(); server.close();
  }
  console.log('done', path.join(OUT, `report-${TAG}.json`));
})().catch((e) => { console.error(e); process.exit(1); });
