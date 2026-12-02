#!/usr/bin/env node
'use strict';
/**
 * 축하 영상 "처음 재생할 때 캐시" 크로스체크 (수동 실행용)
 *   PW_PATH=<playwright 경로> CHROME=/usr/bin/google-chrome OUT=<폴더> TAG=after node scripts/manual-celebrate-lazy-cache-check.js [rootDir]
 * - iPhone 13(390) / Pixel 5(412), touch on, 서비스워커 허용
 * - 설치 직후 캐시 크기(전체/축하 파일) + 서버가 받은 mp4 요청 수
 * - 저장 버튼 탭 → 영상 재생 → 그 장면만 캐시에 들어감
 * - 두 번째 로드 / 오프라인: 본 장면은 재생, 안 본 장면은 포스터·문구 폴백
 * - MIGRATE=<이전버전 rootDir>: 이전(무버전 URL) 설치 후 같은 origin에서 새 버전으로 교체
 *   → 구버전 축하 캐시는 새 캐시로 안 넘어감, 오프라인에서 구영상 재생 안 됨
 * - 항상: 현재 캐시에 무버전 chest.mp4(구영상)를 심어 둔 뒤 ?v= 요청이 구영상을 주지 않는지 확인
 */
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const OLD_ROOT = process.env.MIGRATE ? path.resolve(process.env.MIGRATE) : null;
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/item1-lazy-celebrate';
const TAG = process.env.TAG || 'after';
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function daysAgo(n) {
  const d = new Date(); d.setDate(d.getDate() - n);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function seed() {
  const ex = (name, w, r, n = 4) => ({ name, weight: w, reps: r, sets: n, setDetails: Array.from({ length: n }, () => ({ weight: w, reps: r, completed: true })) });
  const s = (d, list) => ({ date: daysAgo(d), startTime: '19:00', duration: 60, type: 'upper', fatigue: 3, exercises: list,
    createdAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString(), updatedAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString() });
  const out = [];
  [26, 23, 20, 17].forEach((d) => out.push(s(d, [ex('벤치 프레스', 60, 8), ex('랫 풀다운', 50, 10, 3)])));
  [12, 9, 6, 3].forEach((d) => out.push(s(d, [ex('벤치 프레스', 75, 8), ex('스쿼트', 80, 8, 3)])));
  return out;
}

let currentRoot = ROOT;
const hits = { mp4: 0, poster: 0, mp4Urls: [] };
function startServer() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/plain' };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || '/').split('?')[0]);
      if (p === '/') p = '/index.html';
      if (/\/assets\/celebrate\/[^/]+\.mp4$/.test(p)) { hits.mp4 += 1; hits.mp4Urls.push(path.basename(p)); }
      if (/\/assets\/celebrate\/[^/]+\.jpg$/.test(p)) hits.poster += 1;
      const fp = path.join(currentRoot, p);
      fs.readFile(fp, (err, data) => {
        if (err) { res.writeHead(404); res.end('missing'); return; }
        const headers = { 'Content-Type': types[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
        const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (m) {
          const start = m[1] ? +m[1] : 0; const end = m[2] ? Math.min(+m[2], data.length - 1) : data.length - 1;
          res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': end - start + 1 });
          res.end(data.subarray(start, end + 1)); return;
        }
        res.writeHead(200, { ...headers, 'Content-Length': data.length }); res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

async function cacheInfo(page) {
  return page.evaluate(async () => {
    const keys = await caches.keys();
    const out = { keys, entries: 0, totalBytes: 0, celebrateBytes: 0, celebrate: [] };
    for (const k of keys) {
      const c = await caches.open(k);
      for (const req of await c.keys()) {
        const res = await c.match(req);
        const size = (await res.clone().blob()).size;
        out.entries += 1; out.totalBytes += size;
        const u = new URL(req.url);
        if (u.pathname.includes('/assets/celebrate/')) {
          out.celebrateBytes += size;
          out.celebrate.push(u.pathname.split('/').pop() + u.search);
        }
      }
    }
    return out;
  });
}

async function swReady(page) {
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
  });
  await page.reload({ waitUntil: 'load' });
  await sleep(2500);
}

async function state(page) {
  return page.evaluate(() => {
    const o = document.getElementById('wcvOverlay');
    if (!o) return { open: false };
    const v = o.querySelector('video'); const t = o.querySelector('.wcv-text');
    return { open: true, scene: o.dataset.scene, currentTime: v ? Math.round(v.currentTime * 100) / 100 : null, paused: v ? v.paused : null,
      videoHidden: v ? v.hidden : null, readyState: v ? v.readyState : null, posterMode: o.classList.contains('wcv-poster-mode'),
      textShown: t.classList.contains('show'), okVisible: !o.querySelector('.wcv-ok').hidden, headline: (o.querySelector('.wcv-headline')||{}).textContent, highlight: (o.querySelector('.wcv-highlight')||{}).textContent };
  });
}

async function completeWorkout(page, exercises) {
  await page.evaluate((exs) => openModalWithPrefill({ type: 'upper', exercises: exs, title: '테스트' }), exercises);
  await sleep(500);
  await page.evaluate(() => document.querySelectorAll('#exerciseRows .set-check').forEach((c) => c.classList.add('checked')));
  await page.locator('#saveBtn').scrollIntoViewIfNeeded();
  await page.locator('#saveBtn').tap();
  await page.waitForSelector('#wcvOverlay', { timeout: 3000 });
}

async function closeOverlays(page) {
  await page.evaluate(() => { try { WorkoutCelebrateVideo.hide(); } catch (e) {} const w = document.querySelector('#wcmOverlay.show .wcm-primary'); if (w) w.click(); });
  await sleep(500);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const { server, base } = await startServer();
  const report = { root: ROOT, tag: TAG, devices: {} };
  const devs = [{ name: 'iPhone13', device: 'iPhone 13' }, { name: 'Pixel5', device: 'Pixel 5', viewport: { width: 412, height: 869 } }];
  try {
    for (const dev of devs) {
      const r = (report.devices[dev.name] = {});
      hits.mp4 = 0; hits.poster = 0; hits.mp4Urls = [];
      const ctx = await browser.newContext({ ...devices[dev.device], ...(dev.viewport ? { viewport: dev.viewport } : {}), hasTouch: true, isMobile: true,
        serviceWorkers: 'allow', locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark' });
      let phase = 'install';
      const errors = {};
      const page = await ctx.newPage();
      const note = (m) => { (errors[phase] = errors[phase] || []).push(m); };
      page.on('pageerror', (e) => note('pageerror: ' + String(e)));
      page.on('console', (m) => { if (m.type() === 'error') note(m.text()); });
      await page.addInitScript((data) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('recovr_workouts_v1', JSON.stringify(data)); localStorage.setItem('__seeded', '1'); } }, seed());
      r.viewport = page.viewportSize();
      await page.goto(base + '/index.html', { waitUntil: 'load' });
      await sleep(1500);
      await swReady(page);
      r.afterInstall = { ...(await cacheInfo(page)), mp4RequestsToServer: hits.mp4, posterRequestsToServer: hits.poster };
      r.afterInstall.controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);

      // 1) 첫 완료 → 영상 재생
      phase = 'firstPlay';
      await completeWorkout(page, [{ name: '벤치 프레스', weight: 80, reps: 8, sets: 4 }]);
      await sleep(1000); r.first1s = await state(page);
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-first-1s.png`) });
      await sleep(3000); r.first4s = await state(page);
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-first-4s.png`) });
      const playedScene = r.first4s.scene;
      await closeOverlays(page);
      await sleep(800);
      r.afterFirstPlay = { ...(await cacheInfo(page)), mp4RequestsToServer: hits.mp4, mp4Urls: hits.mp4Urls.slice() };

      // 2) 두 번째 로드 → 서버에 다시 요청 없이 캐시에서 재생
      phase = 'secondLoad';
      const before = hits.mp4;
      await page.reload({ waitUntil: 'load' }); await sleep(2000);
      await page.evaluate((s) => WorkoutCelebrateVideo.show({ scene: s, pct: 1.8 }, { force: true }), playedScene);
      await sleep(2000); r.second2s = await state(page);
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-second-load-2s.png`) });
      r.secondLoadServerMp4Requests = hits.mp4 - before;
      await closeOverlays(page);

      // 3) 오프라인: 본 장면 재생 / 안 본 장면 폴백
      phase = 'offline';
      await ctx.setOffline(true);
      await page.reload({ waitUntil: 'load' }).catch(() => {}); await sleep(2000);
      await page.evaluate((s) => WorkoutCelebrateVideo.show({ scene: s, pct: 1.8 }, { force: true }), playedScene);
      await sleep(2000); r.offlineSeen2s = await state(page);
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-offline-seen-2s.png`) });
      await closeOverlays(page);
      const unseen = playedScene === 'lats' ? 'quads' : 'lats';
      await page.evaluate((s) => WorkoutCelebrateVideo.show({ scene: s, pct: 0.9 }, { force: true }), unseen);
      await sleep(1500); r.offlineUnseen1_5s = await state(page);
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-offline-unseen-1_5s.png`) });
      await sleep(3200); r.offlineUnseen4_7s = await state(page);
      await page.screenshot({ path: path.join(OUT, `${TAG}-${dev.name}-offline-unseen-4_7s.png`) });
      r.offlineUnseenScene = unseen;
      await closeOverlays(page);
      // 앱 정상 동작
      r.offlineAppOk = await page.evaluate(() => { openModal(); const ok = document.getElementById('modalOverlay').classList.contains('show'); closeModal(); return ok; });
      await ctx.setOffline(false);
      r.errors = errors;
      await ctx.close();
    }

    // 구버전 캐시(무버전 chest.mp4)가 남아 있어도 새 ?v= URL은 구영상을 주지 않는다
    {
      const dev = devs[0];
      hits.mp4 = 0; hits.poster = 0; hits.mp4Urls = [];
      const ctx = await browser.newContext({ ...devices[dev.device], hasTouch: true, isMobile: true,
        serviceWorkers: 'allow', locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark' });
      const page = await ctx.newPage();
      const errs = []; page.on('pageerror', (e) => errs.push('pageerror: ' + String(e)));
      await page.goto(base + '/index.html', { waitUntil: 'load' });
      await sleep(1500);
      await swReady(page);
      const STALE = 'STALE-OLD-CHEST-VIDEO';
      await page.evaluate(async (stale) => {
        const oldUrl = location.origin + '/assets/celebrate/chest.mp4';
        const body = new Response(stale, { status: 200, headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(stale.length) } });
        await (await caches.open('recovr-cache-v110')).put(oldUrl, body.clone());
        const keys = await caches.keys();
        const current = keys.find((k) => k !== 'recovr-cache-v110') || keys[0];
        await (await caches.open(current)).put(oldUrl, body.clone());
      }, STALE);
      const before = hits.mp4;
      const info = await page.evaluate(async (stale) => {
        const ver = (window.WorkoutCelebrateVideo && WorkoutCelebrateVideo.CELEBRATE_ASSET_VERSION) || 'shoujo1';
        const url = WorkoutCelebrateVideo.videoUrl('chest');
        const res = await fetch(url);
        const buf = new Uint8Array(await res.arrayBuffer());
        const head = new TextDecoder().decode(buf.slice(0, stale.length));
        const keys = await caches.keys();
        const celebrate = [];
        for (const k of keys) {
          const c = await caches.open(k);
          for (const req of await c.keys()) {
            const u = new URL(req.url);
            if (u.pathname.endsWith('/chest.mp4')) celebrate.push({ cache: k, search: u.search, url: req.url });
          }
        }
        return { status: res.status, size: buf.length, head, url, ver, celebrate, cacheNames: keys };
      }, STALE);
      report.staleUpgrade = {
        device: dev.name,
        videoUrl: info.url,
        status: info.status,
        size: info.size,
        servedStale: info.head === STALE,
        fetchedFromNetwork: hits.mp4 > before,
        cacheNames: info.cacheNames,
        chestEntries: info.celebrate,
        errors: errs,
        ok: info.status === 200 && info.head !== STALE && info.size > STALE.length && info.url.includes('?v='),
      };
      await ctx.close();
    }

    if (OLD_ROOT) {
      // 이전 버전(영상 전부 미리받기)으로 설치 → 새 버전으로 교체 → 영상 캐시 이전 확인
      const dev = devs[0];
      currentRoot = OLD_ROOT;
      const ctx = await browser.newContext({ ...devices[dev.device], hasTouch: true, isMobile: true, serviceWorkers: 'allow', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
      const page = await ctx.newPage();
      const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
      await page.addInitScript((data) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('recovr_workouts_v1', JSON.stringify(data)); localStorage.setItem('__seeded', '1'); } }, seed());
      await page.goto(base + '/index.html', { waitUntil: 'load' }); await sleep(1500);
      await swReady(page);
      // 구버전에서 가슴 영상을 한 번 재생해 무버전 URL로 캐시에 남긴다
      await page.evaluate(() => WorkoutCelebrateVideo.show({ scene: 'chest', pct: 2.8 }, { force: true }));
      await sleep(2500);
      await closeOverlays(page);
      const old = await cacheInfo(page);
      currentRoot = ROOT; // 같은 origin에서 새 버전 배포
      await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg.update(); });
      await sleep(1500);
      await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' }); });
      await sleep(3000);
      const info = await cacheInfo(page);
      await ctx.setOffline(true);
      await page.reload({ waitUntil: 'load' }).catch(() => {}); await sleep(2000);
      await page.evaluate(() => WorkoutCelebrateVideo.show({ scene: 'lats', pct: 0.9 }, { force: true }));
      await sleep(2000);
      const st = await state(page);
      await page.screenshot({ path: path.join(OUT, `${TAG}-migrate-offline-lats-2s.png`) });
      const leftoverOld = (info.celebrate || []).filter((n) => !String(n).includes('?v='));
      report.migrate = { oldRoot: OLD_ROOT, old: { keys: old.keys, totalBytes: old.totalBytes, celebrateCount: old.celebrate.length, celebrate: old.celebrate },
        afterUpdate: { keys: info.keys, totalBytes: info.totalBytes, celebrateCount: info.celebrate.length, celebrateBytes: info.celebrateBytes, celebrate: info.celebrate, leftoverUnversioned: leftoverOld },
        offlinePlay: st, unversionedNotMigrated: leftoverOld.length === 0, errors: errs };
      await ctx.close();
    }
  } finally {
    fs.writeFileSync(path.join(OUT, `report-${TAG}.json`), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    server.close(); await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
