/**
 * item 6 시작 성능 측정 — JS 바이트(로드 전/후), LCP, 긴 작업(long task), CLS
 *   PW_PATH=<playwright-core> node scripts/manual-startup-perf.js [rootDir] [runs]
 * Pixel 5 / iPhone 13, 터치, CPU 4배 느리게(CDP), SW 차단, 시드 데이터 포함.
 */
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');
const ROOT = path.resolve(process.argv[2] || process.cwd());
const RUNS = Number(process.argv[3] || 5);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const seed = [20, 17, 14, 11, 8, 5, 2].map((d, i) => ({ date: daysAgo(d), startTime: '19:00', duration: 60, type: 'upper', fatigue: 3, exercises: [{ name: i % 2 ? '벤치 프레스' : '랫 풀다운', weight: 50, reps: 8, sets: 3, setDetails: [1, 2, 3].map(() => ({ weight: 50, reps: 8, completed: true })) }], createdAt: new Date(Date.now() - d * 864e5).toISOString() }));
function startServer() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4' };
  return new Promise((resolve) => { const s = http.createServer((req, res) => { let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, data) => { if (e) { res.writeHead(404); res.end('x'); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(data); }); });
    s.listen(0, '127.0.0.1', () => resolve({ s, base: `http://127.0.0.1:${s.address().port}` })); });
}
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const { s, base } = await startServer();
  const out = {};
  for (const dev of [{ n: 'Pixel5', d: 'Pixel 5' }, { n: 'iPhone13', d: 'iPhone 13' }]) {
    const rows = [];
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext({ ...devices[dev.d], hasTouch: true, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
      await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const jsReqs = []; let t0 = 0;
      page.on('response', async (r) => { if (/\.js(\?|$)/.test(r.url()) && !/vendor\//.test(r.url())) { try { const b = await r.body(); jsReqs.push({ url: r.url().split('/').pop(), bytes: b.length, t: Date.now() }); } catch (_) {} } });
      await page.addInitScript((w) => { if (!localStorage.getItem('__s')) { localStorage.setItem('recovr_workouts_v1', JSON.stringify(w)); localStorage.setItem('recovr_backup_reminder_v1', JSON.stringify({ firstSeenAt: Date.now(), snoozeUntil: Date.now() + 30 * 864e5 })); localStorage.setItem('__s', '1'); }
        window.__lt = []; window.__cls = 0; window.__lcp = null;
        try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(e.duration))).observe({ type: 'longtask', buffered: true }); } catch (_) {}
        try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__cls += e.value; })).observe({ type: 'layout-shift', buffered: true }); } catch (_) {}
        try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__lcp = { t: e.startTime, el: e.element ? (e.element.id || e.element.className || e.element.tagName) : '' }; })).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (_) {} }, seed);
      t0 = Date.now();
      await page.goto(base + '/index.html', { waitUntil: 'load' });
      const atLoad = jsReqs.reduce((a, r) => a + r.bytes, 0); const nAtLoad = jsReqs.length;
      await sleep(5000);
      const m = await page.evaluate(() => { const nav = performance.getEntriesByType('navigation')[0]; const fcp = (performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint') || {}).startTime;
        const scripts = performance.getEntriesByType('resource').filter((r) => /\.js(\?|$)/.test(r.name) && !/vendor\//.test(r.name));
        return { fcp, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, lcp: window.__lcp, cls: window.__cls, lt: window.__lt, ltTotal: window.__lt.reduce((a, b) => a + b, 0), ltCount: window.__lt.length, ltMax: Math.max(0, ...window.__lt), scriptsBeforeLoad: scripts.filter((r) => r.responseEnd <= nav.loadEventEnd).length }; });
      const total = jsReqs.reduce((a, r) => a + r.bytes, 0);
      rows.push({ ...m, bytesAtLoad: atLoad, reqAtLoad: nAtLoad, bytesAfter5s: total, reqAfter5s: jsReqs.length });
      await ctx.close();
    }
    const agg = {}; for (const k of ['fcp', 'dcl', 'load', 'cls', 'ltTotal', 'ltCount', 'ltMax', 'bytesAtLoad', 'reqAtLoad', 'bytesAfter5s', 'reqAfter5s']) agg[k] = Math.round(median(rows.map((r) => r[k] || 0)) * 1000) / 1000;
    agg.lcp = Math.round(median(rows.map((r) => (r.lcp ? r.lcp.t : 0)))); agg.lcpEl = rows[0].lcp && rows[0].lcp.el;
    out[dev.n] = agg;
  }
  console.log(JSON.stringify(out, null, 2)); s.close(); await browser.close();
})();
