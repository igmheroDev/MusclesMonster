/**
 * item 9·10 크로스체크 — 시스템/Pretendard 글꼴, 구글 폰트 요청 없음, 전체 삭제 범위
 *   PW_PATH=<playwright> OUT=<폴더> node scripts/manual-font-clear-check.js [rootDir]
 * iPhone 13(390) / Pixel 5(412), 터치 켬.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');

const ROOT = path.resolve(process.argv[2] || process.cwd());
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/item910-font-clear';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer() {
  const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.glb': 'model/gltf-binary', '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/plain',
    '.woff2': 'font/woff2', '.woff': 'font/woff',
  };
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

const SEED_KEYS = {
  recovr_workouts_v1: JSON.stringify([{ date: '2026-12-01', type: 'upper', duration: 40, exercises: [{ name: '벤치 프레스', weight: 60, reps: 8, sets: 3 }] }]),
  recovr_settings_v1: JSON.stringify({ restTimerEnabled: true }),
  recovr_templates_v1: JSON.stringify([{ name: '상체', exercises: [] }]),
  recovr_workout_draft_v2: JSON.stringify({ v: 2, date: '2026-12-03', exercises: [{ name: '스쿼트' }] }),
  recovr_draft_v1: JSON.stringify({ date: '2026-11-01' }),
  recovr_growth_log_v1: JSON.stringify([{ date: '2026-12-01', kcal: 200 }]),
  recovr_daily_missions_v1: JSON.stringify({ date: '2026-12-03', items: [] }),
  recovr_ai_chat_v1: JSON.stringify([{ role: 'user', text: 'hi' }]),
  recovr_backup_linked: 'true',
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const { server, base } = await startServer();
  const report = { root: ROOT, devices: {} };
  const devs = [
    { name: 'iPhone13', device: 'iPhone 13' },
    { name: 'Pixel5', device: 'Pixel 5', viewport: { width: 412, height: 869 } },
  ];
  try {
    for (const dev of devs) {
      const r = (report.devices[dev.name] = { checks: [], errors: [], dialogs: [], fontRequests: [] });
      const ctx = await browser.newContext({
        ...devices[dev.device],
        ...(dev.viewport ? { viewport: dev.viewport } : {}),
        hasTouch: true, isMobile: true, serviceWorkers: 'block',
        locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark',
      });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => r.errors.push('pageerror: ' + String(e)));
      page.on('console', (m) => { if (m.type() === 'error') r.errors.push(m.text()); });
      page.on('dialog', async (d) => { r.dialogs.push(d.message()); await d.accept(); });
      page.on('request', (req) => {
        const u = req.url();
        if (/fonts\.(googleapis|gstatic)/.test(u)) r.fontRequests.push(u);
      });
      await page.addInitScript((seed) => {
        Object.entries(seed).forEach(([k, v]) => localStorage.setItem(k, v));
      }, SEED_KEYS);

      await page.goto(base + '/index.html', { waitUntil: 'load' });
      await sleep(1200);

      const vp = page.viewportSize();
      r.viewport = vp;
      r.checks.push({ name: 'viewport', ok: dev.name === 'iPhone13' ? vp.width === 390 : vp.width === 412, vp });

      const fontInfo = await page.evaluate(() => {
        const body = getComputedStyle(document.body);
        const logo = document.querySelector('.logo');
        const root = getComputedStyle(document.documentElement);
        return {
          body: body.fontFamily,
          logo: logo ? getComputedStyle(logo).fontFamily : null,
          fontSans: root.getPropertyValue('--font-sans').trim(),
        };
      });
      r.fontInfo = fontInfo;
      const noGoogleFace = !/Inter|Space Grotesk/i.test(fontInfo.body + ' ' + (fontInfo.logo || '') + ' ' + fontInfo.fontSans);
      r.checks.push({ name: 'computed-font-no-google', ok: noGoogleFace, fontInfo });
      r.checks.push({ name: 'css-var-pretendard', ok: /Pretendard/.test(fontInfo.fontSans), fontSans: fontInfo.fontSans });
      await page.screenshot({ path: path.join(OUT, `${dev.name}-home.png`) });

      await page.evaluate(() => switchView('settings'));
      await sleep(600);
      await page.screenshot({ path: path.join(OUT, `${dev.name}-settings.png`) });

      const typo = await page.evaluate(() => ({
        typoLeft: document.body.innerText.includes('전체 데이터보내기') || document.body.innerText.includes('수동보내기'),
        typoFixed: document.body.innerText.includes('전체 데이터 내보내기'),
        manualExport: document.body.innerText.includes('수동 내보내기') || document.body.innerText.includes('전체 데이터 내보내기'),
        deleteBtn: !!(document.querySelector('.danger-btn') && document.querySelector('.danger-btn').textContent.includes('전체 데이터 삭제')),
      }));
      r.typo = typo;
      r.checks.push({ name: 'no-leftover-typo', ok: typo.typoLeft === false && typo.typoFixed === true && typo.manualExport === true, typo });
      r.checks.push({ name: 'delete-button', ok: typo.deleteBtn === true });

      const before = await page.evaluate(() => Object.keys(localStorage).sort());
      r.keysBefore = before;
      await page.tap('.danger-btn');
      await sleep(400);
      const after = await page.evaluate(() => {
        const keys = Object.keys(localStorage).sort();
        return {
          keys,
          leftoverUser: keys.filter((k) => k.startsWith('recovr_') && !k.startsWith('recovr_backup')),
          backupKept: keys.filter((k) => k.startsWith('recovr_backup')),
        };
      });
      r.keysAfter = after;
      r.dialogsSeen = r.dialogs.slice();
      r.checks.push({
        name: 'delete-clears-user-data',
        ok: after.leftoverUser.length === 0,
        leftoverUser: after.leftoverUser,
      });
      r.checks.push({
        name: 'delete-keeps-backup-link',
        ok: after.backupKept.includes('recovr_backup_linked'),
        backupKept: after.backupKept,
      });
      r.checks.push({
        name: 'confirm-copy-mentions-scope',
        ok: r.dialogs.some((m) => /초안/.test(m) && /템플릿/.test(m) && /성장 로그/.test(m) && /미션/.test(m)),
        dialogs: r.dialogs,
      });
      await page.screenshot({ path: path.join(OUT, `${dev.name}-settings-after-delete.png`) });

      r.checks.push({ name: 'no-google-font-requests', ok: r.fontRequests.length === 0, fontRequests: r.fontRequests });
      const noise = /fonts\.(googleapis|gstatic)|ERR_INTERNET_DISCONNECTED|Failed to load resource: net::ERR_FAILED|404/;
      r.errorsFiltered = r.errors.filter((e) => !noise.test(e));
      r.checks.push({ name: 'no-console-errors', ok: r.errorsFiltered.length === 0, errors: r.errorsFiltered });

      await ctx.close();
    }
  } finally {
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    await browser.close();
    server.close();
  }

  let failed = 0;
  for (const [dev, d] of Object.entries(report.devices)) {
    console.log('==', dev, 'viewport', d.viewport, 'errors', (d.errorsFiltered || d.errors || []).length);
    for (const c of d.checks) {
      console.log(`  ${c.ok ? 'PASS' : 'FAIL'}: ${c.name}`);
      if (!c.ok) failed += 1;
    }
  }
  console.log('wrote', path.join(OUT, 'report.json'));
  if (failed) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
