#!/usr/bin/env node
'use strict';
/**
 * 홈 3D 지연 로드 + 화면 밖/스크롤/탭 숨김 일시정지 크로스체크 (수동 실행용)
 *   PW_PATH=<playwright 경로> TAG=before|after OUT=<폴더> node scripts/manual-home3d-perf-check.js [rootDir]
 * - iPhone 13(390) / Pixel 5(412), touch on, 서비스워커 차단
 * - FCP/LCP, 3D 요청 시작 시각, 3D 캔버스 등장 시각, 스크롤 fps(3D 표시 중)
 * - 3D 기능: 터치 회전, 근육 탭 툴팁, 모드(성장) 전환
 * - (after) 화면 밖/스크롤/탭 숨김 때 렌더 프레임 수
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/item2-defer-3d';
const TAG = process.env.TAG || 'after';
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function seed() {
  const ex = (name, w, r, n = 4) => ({ name, weight: w, reps: r, sets: n, setDetails: Array.from({ length: n }, () => ({ weight: w, reps: r, completed: true })) });
  const s = (d, list) => ({ date: daysAgo(d), startTime: '19:00', duration: 60, type: 'upper', fatigue: 3, exercises: list,
    createdAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString(), updatedAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString() });
  const out = [];
  [26, 23, 20, 17].forEach((d) => out.push(s(d, [ex('벤치 프레스', 60, 8), ex('랫 풀다운', 50, 10, 3)])));
  [12, 9, 6, 3].forEach((d) => out.push(s(d, [ex('벤치 프레스', 75, 8), ex('스쿼트', 80, 8, 3)])));
  return out;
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

async function touchSwipe(client, x1, y1, x2, y2, steps = 8) {
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] });
  for (let i = 1; i <= steps; i++) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps }] });
    await sleep(16);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function scrollFps(page, ms = 3000) {
  return page.evaluate(async (dur) => {
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    window.scrollTo(0, 0); await new Promise((r) => setTimeout(r, 200));
    const deltas = []; let last = performance.now(); const t0 = last;
    await new Promise((resolve) => {
      function tick(ts) {
        deltas.push(ts - last); last = ts;
        const p = Math.min(1, (ts - t0) / dur);
        // 아래로 갔다가 위로: 3D가 보이는 구간과 안 보이는 구간 모두 지난다
        window.scrollTo(0, max * (p < 0.5 ? p * 2 : 2 - p * 2));
        if (p >= 1) resolve(); else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    deltas.shift();
    const sorted = deltas.slice().sort((a, b) => a - b);
    const total = deltas.reduce((a, b) => a + b, 0);
    return { frames: deltas.length, fps: Math.round((deltas.length / (total / 1000)) * 10) / 10, p95FrameMs: Math.round(sorted[Math.floor(sorted.length * 0.95)] || 0),
      maxFrameMs: Math.round(sorted[sorted.length - 1] || 0), over33ms: deltas.filter((d) => d > 33).length, scrollMax: max };
  }, ms);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
  const { server, base } = await startServer();
  const report = { root: ROOT, tag: TAG, devices: {} };
  const devs = [{ name: 'iPhone13', device: 'iPhone 13' }, { name: 'Pixel5', device: 'Pixel 5', viewport: { width: 412, height: 869 } }];
  try {
    for (const dev of devs) {
      const r = (report.devices[dev.name] = {});
      const ctx = await browser.newContext({ ...devices[dev.device], ...(dev.viewport ? { viewport: dev.viewport } : {}), hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark' });
      const page = await ctx.newPage();
      const errors = []; const warns = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'warning') warns.push(m.text()); });
      await page.addInitScript((data) => {
        if (!localStorage.getItem('__seeded')) { localStorage.setItem('recovr_workouts_v1', JSON.stringify(data)); localStorage.setItem('__seeded', '1'); }
        window.__lt = 0; window.__lcp = 0;
        try { new PerformanceObserver((l) => { l.getEntries().forEach((e) => { window.__lt += e.duration; }); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
        try { new PerformanceObserver((l) => { const es = l.getEntries(); window.__lcp = es[es.length - 1].startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
      }, seed());
      r.viewport = page.viewportSize();
      const t0 = Date.now();
      await page.goto(base + '/index.html', { waitUntil: 'load' });
      // 로드 직후 3초 창: 이 동안 메인스레드가 얼마나 바쁜지(긴 작업), 3D가 이미 떴는지
      await sleep(3000);
      r.first3s = await page.evaluate(() => ({ longTaskMs: Math.round(window.__lt), lcp: Math.round(window.__lcp), canvasPresent: !!document.querySelector('#h3dSharedHost canvas'), placeholder: !!document.querySelector('#h3dSharedHost .bm3-loading'),
        threeRequested: performance.getEntriesByType('resource').some((x) => x.name.includes('three.module.min.js')) }));
      await page.waitForSelector('#h3dSharedHost canvas', { timeout: 60000 });
      r.canvasAfterGotoMs = Date.now() - t0;
      await sleep(1500);
      r.load = await page.evaluate(() => {
        const paint = performance.getEntriesByType('paint').reduce((o, p) => { o[p.name] = Math.round(p.startTime); return o; }, {});
        const res = performance.getEntriesByType('resource');
        const find = (s) => res.find((x) => x.name.includes(s));
        const three = find('three.module.min.js'); const glb = find('muscles-body.glb');
        const nav = performance.getEntriesByType('navigation')[0];
        return { fcp: paint['first-contentful-paint'], lcp: Math.round(window.__lcp), load: Math.round(nav.loadEventEnd), dcl: Math.round(nav.domContentLoadedEventEnd),
          threeStart: three ? Math.round(three.startTime) : null, glbStart: glb ? Math.round(glb.startTime) : null, glbEnd: glb ? Math.round(glb.responseEnd) : null,
          longTaskMsSoFar: Math.round(window.__lt) };
      });
      r.host = await page.evaluate(() => { const h = document.getElementById('h3dSharedHost'); const rc = h.getBoundingClientRect(); return { top: Math.round(rc.top + scrollY), height: Math.round(rc.height), scrollHeight: document.documentElement.scrollHeight }; });

      // 3D가 보이게 스크롤 후 스크린샷
      await page.evaluate(() => document.getElementById('h3dSharedHost').scrollIntoView({ block: 'center' }));
      await sleep(1200);
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-home3d.png`) });

      // 스크롤 fps (3D 로드 완료 후)
      r.scroll1 = await scrollFps(page, 3000);
      r.scroll2 = await scrollFps(page, 3000);
      r.scrollMedianFps = [r.scroll1.fps, r.scroll2.fps].sort((a, b) => a - b)[0];

      // 기능: 터치 회전 / 탭 / 모드 전환
      await page.evaluate(() => document.getElementById('h3dSharedHost').scrollIntoView({ block: 'center' }));
      await sleep(900);
      const client = await ctx.newCDPSession(page);
      const box = await page.evaluate(() => { const c = document.querySelector('#h3dSharedHost canvas').getBoundingClientRect(); return { x: c.left, y: c.top, w: c.width, h: c.height }; });
      r.canvasBox = box;
      const yaw0 = await page.evaluate(() => BodyMap3D.getYaw(Heatmap3dModes.MOUNT_ID));
      await touchSwipe(client, box.x + box.w * 0.3, box.y + box.h * 0.5, box.x + box.w * 0.75, box.y + box.h * 0.5);
      await sleep(600);
      const yaw1 = await page.evaluate(() => BodyMap3D.getYaw(Heatmap3dModes.MOUNT_ID));
      r.rotate = { yaw0: Math.round(yaw0 * 100) / 100, yaw1: Math.round(yaw1 * 100) / 100, changed: Math.abs(yaw1 - yaw0) > 0.1 };
      // 몸통 중앙 탭 → 툴팁(근육 이름)
      await page.evaluate(() => { const t = document.querySelector('#h3dSharedHost .bm3-tip'); if (t) t.textContent = ''; });
      let tapped = null;
      for (const [fx, fy] of [[0.5, 0.33], [0.5, 0.4], [0.42, 0.36], [0.58, 0.36], [0.5, 0.5]]) {
        await page.touchscreen.tap(box.x + box.w * fx, box.y + box.h * fy);
        await sleep(300);
        tapped = await page.evaluate(() => { const t = document.querySelector('#h3dSharedHost .bm3-tip'); return t ? (t.textContent || '').trim().slice(0, 40) : null; });
        if (tapped) break;
      }
      r.tap = { tooltip: tapped };
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-home3d-tap.png`) });
      // 성장 탭
      await page.locator('#hmtTabGrowth').tap();
      await sleep(900);
      r.growthMode = await page.evaluate(() => ({ state: Heatmap3dModes.getState().mode, canvas: !!document.querySelector('#h3dSharedHost canvas') }));
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-home3d-growth.png`) });

      // 일시정지 확인 (after 전용 API가 있을 때)
      const hasStats = await page.evaluate(() => typeof BodyMap3D.getRenderStats === 'function');
      if (hasStats) {
        const stats = () => page.evaluate(() => BodyMap3D.getRenderStats(Heatmap3dModes.MOUNT_ID));
        await page.evaluate(() => document.getElementById('h3dSharedHost').scrollIntoView({ block: 'center' }));
        await sleep(800);
        const a = await stats(); await sleep(1000); const b = await stats();
        r.pause = { visibleFramesPerSec: b.frames - a.frames, visibleState: b };
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(700);
        const c = await stats(); await sleep(1000); const d = await stats();
        r.pause.offscreenFramesPerSec = d.frames - c.frames; r.pause.offscreenState = d;
        await page.evaluate(() => document.getElementById('h3dSharedHost').scrollIntoView({ block: 'center' })); await sleep(900);
        const e1 = await stats();
        // 스크롤 중: 연속 스크롤 동안 프레임 증가량
        const during = await page.evaluate(async () => {
          const id = Heatmap3dModes.MOUNT_ID; const s0 = BodyMap3D.getRenderStats(id).frames; let paused = false;
          const t0 = performance.now(); let y = scrollY;
          await new Promise((res) => { function tick(ts) { y += 4; window.scrollBy(0, (Math.floor(y / 4) % 2) ? 3 : -3); if (BodyMap3D.getRenderStats(id).paused) paused = true; if (ts - t0 > 800) res(); else requestAnimationFrame(tick); } requestAnimationFrame(tick); });
          return { frames: BodyMap3D.getRenderStats(id).frames - s0, sawPaused: paused };
        });
        r.pause.duringScroll = during;
        await sleep(600); const after = await stats();
        r.pause.resumedAfterScroll = !after.paused;
        // 탭 숨김
        await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
        await sleep(300); const h1 = await stats(); await sleep(800); const h2 = await stats();
        r.pause.hiddenTabFrames = h2.frames - h1.frames; r.pause.hiddenState = h2;
        await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
        await sleep(600); const v1 = await stats(); await sleep(500); const v2 = await stats();
        r.pause.afterTabVisibleFramesPerHalfSec = v2.frames - v1.frames; r.pause.afterTabVisibleState = v2;
      }
      r.errors = errors.slice(0, 10);
      r.warnings = warns.slice(0, 5);
      await ctx.close();
    }
  } finally {
    fs.writeFileSync(path.join(OUT, `report-${TAG}.json`), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    server.close(); await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
