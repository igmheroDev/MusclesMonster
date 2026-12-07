#!/usr/bin/env node
'use strict';
/**
 * 근육 반짝 결과(WorkoutSparkleFinale) 크로스체크 (수동 실행용)
 *   PW_PATH=<playwright 경로> CHROME=/usr/bin/google-chrome OUT=<폴더> [GENDER=female|male] [VIDEO=1] node scripts/manual-sparkle-finale-check.js [rootDir]
 * - iPhone 13(390x844) / Pixel 5(412x915), touch on
 * - 실제 저장 버튼 탭 → 축하 영상 → 탭으로 닫기 → 근육 반짝 → 탭(건너뛰기) → 결과 → 확인 → 운동 완료 요약
 * - 진행 중 라벨이 얼굴·주먹 금지 영역과 겹치는지 프레임마다 확인
 * - reduced-motion → 결과만, 이펙트 없음
 * - 뒤쪽 부위만 한 날 → 몸 전체 오라 + 태그
 * - lite(약한 GPU) 화면
 * - VIDEO=1: 앱 안 흐름(영상 마지막 1.5초 → 반짝 → 결과)을 프레임 단위로 찍어 mp4로
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/sparkle-finale';
const GENDER = process.env.GENDER || ''; // female 이면 프로필 성별을 여자로 심어 여자 영상·반짝 에셋을 쓴다
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');
fs.mkdirSync(OUT, { recursive: true });

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function seed() {
  const ex = (name, w, r, n = 4) => ({
    name, weight: w, reps: r, sets: n,
    setDetails: Array.from({ length: n }, () => ({ weight: w, reps: r, completed: true })),
  });
  const s = (d, list) => ({
    date: daysAgo(d), startTime: '19:00', duration: 55, type: 'upper', fatigue: 3,
    exercises: list, createdAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString(),
    updatedAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString(),
  });
  const out = [];
  [20, 13].forEach((d) => out.push(s(d, [ex('벤치 프레스', 55, 10), ex('바벨 컬', 25, 10, 3)])));
  out.push(s(6, [ex('벤치 프레스', 57.5, 10), ex('케이블 크런치', 30, 12, 2), ex('바벨 컬', 25, 10, 3)]));
  return out;
}

const TODAY = [
  { name: '벤치 프레스', weight: 60, reps: 10, sets: 4 },
  { name: '바벨 컬', weight: 25, reps: 12, sets: 3 },
  { name: '케이블 크런치', weight: 30, reps: 15, sets: 2 },
  { name: '스쿼트', weight: 80, reps: 8, sets: 3 },
];
const BACK_DAY = [
  { name: '랫 풀다운', weight: 50, reps: 10, sets: 3 },
  { name: '루마니안 데드리프트', weight: 80, reps: 8, sets: 3 },
];

function startServer() {
  const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
    '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary',
    '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/plain', '.woff2': 'font/woff2',
  };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || '/').split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT, p);
      if (!fp.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      fs.readFile(fp, (err, data) => {
        if (err) { res.writeHead(404); res.end('missing'); return; }
        const headers = { 'Content-Type': types[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
        const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (m) {
          const start = m[1] ? +m[1] : 0;
          const end = m[2] ? Math.min(+m[2], data.length - 1) : data.length - 1;
          res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': end - start + 1 });
          res.end(data.subarray(start, end + 1));
          return;
        }
        res.writeHead(200, { ...headers, 'Content-Length': data.length });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newPage(browser, base, dev, extra) {
  const ctx = await browser.newContext({
    ...devices[dev.device], viewport: dev.viewport, hasTouch: true, isMobile: true,
    serviceWorkers: 'block',
    reducedMotion: extra && extra.reduced ? 'reduce' : 'no-preference',
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark',
  });
  const errors = [];
  const page = await ctx.newPage();
  const requests = [];
  page.on('request', (rq) => { const u = rq.url(); if (u.includes('/assets/celebrate/')) requests.push(u.replace(/^https?:\/\/[^/]+/, '')); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(({ data, gender }) => {
    if (!localStorage.getItem('__seeded')) {
      localStorage.setItem('recovr_workouts_v1', JSON.stringify(data));
      if (gender) localStorage.setItem('recovr_settings_v1', JSON.stringify({ baseRecoveryHours: 48, profile: { gender } }));
      localStorage.setItem('__seeded', '1');
    }
  }, { data: seed(), gender: GENDER });
  await page.goto(base + '/index.html', { waitUntil: 'load' });
  await sleep(1200);
  return { ctx, page, errors, requests };
}

async function saveWorkout(page, exercises) {
  await page.evaluate((exs) => openModalWithPrefill({ type: 'upper', exercises: exs, title: '테스트' }), exercises);
  await sleep(500);
  await page.evaluate(() => document.querySelectorAll('#exerciseRows .set-check').forEach((c) => c.classList.add('checked')));
  await page.locator('#saveBtn').scrollIntoViewIfNeeded();
  await page.locator('#saveBtn').tap();
  await page.waitForSelector('#wcvOverlay', { timeout: 4000 });
}

// 화면 상태 + 라벨·금지 영역 겹침 검사
async function sparkleState(page) {
  return page.evaluate((gender) => {
    const o = document.getElementById('wsfOverlay');
    if (!o) return { open: false };
    const st = window.WorkoutSparkleFinale && WorkoutSparkleFinale.__state;
    const stage = o.querySelector('.wsf-stage').getBoundingClientRect();
    const zones = (gender === 'female' ? WorkoutSparkleFinale.POINTS_FEMALE : WorkoutSparkleFinale.POINTS)._keepout.map((z) => ({
      left: stage.left + z[0] * stage.width, top: stage.top + z[1] * stage.height,
      right: stage.left + z[2] * stage.width, bottom: stage.top + z[3] * stage.height,
    }));
    const hits = [];
    o.querySelectorAll('.wsf-pop').forEach((el) => {
      if (el.style.visibility !== 'visible' || Number(el.style.opacity) < 0.2) return;
      const r = el.getBoundingClientRect();
      zones.forEach((z, i) => {
        const ix = Math.min(r.right, z.right) - Math.max(r.left, z.left);
        const iy = Math.min(r.bottom, z.bottom) - Math.max(r.top, z.top);
        if (ix > 2 && iy > 2) hits.push({ text: el.textContent, zone: ['face', 'fistL', 'fistR'][i], ix: Math.round(ix), iy: Math.round(iy) });
      });
    });
    const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
    const panel = rect(o.querySelector('.wsf-o-panel'));
    const chipsBox = rect(o.querySelector('.wsf-o-chips'));
    const okBox = rect(o.querySelector('.wsf-ok'));
    const hit = (a, c) => !!(a && c && a.l < c.r && a.r > c.l && a.t < c.b && a.b > c.t);
    const fin = o.classList.contains('wsf-final');
    return {
      open: true,
      t: st ? Math.round(st.t * 100) / 100 : null,
      fin: st ? Math.round(st.tl.FIN * 100) / 100 : null,
      end: st ? Math.round(st.tl.END * 100) / 100 : null,
      final: fin,
      lite: o.classList.contains('wsf-lite'),
      reduced: o.classList.contains('wsf-reduced'),
      backOnly: o.classList.contains('wsf-backonly'),
      rafRunning: st ? !!st.raf : null,
      overlayOpacity: getComputedStyle(o).opacity,
      headline: o.querySelector('.wsf-o-headline').textContent,
      highlight: o.querySelector('.wsf-o-highlight').textContent,
      notes: [...o.querySelectorAll('.wsf-o-note')].map((e) => e.textContent),
      stats: [...o.querySelectorAll('.wsf-o-stats > div')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      chips: [...o.querySelectorAll('.wsf-o-chip')].map((e) => e.textContent),
      lit: [...o.querySelectorAll('.wsf-mg')].map((e) => `${e.dataset.mask}:${e.style.getPropertyValue('--lv')}`),
      aura: o.querySelector('.wsf-aura').style.opacity,
      labelHits: hits,
      layout: {
        stage: [Math.round(stage.left), Math.round(stage.top), Math.round(stage.width), Math.round(stage.height)],
        panel, chipsBox, okBox,
        panelChipsOverlap: fin && hit(panel, chipsBox),
        chipsOkOverlap: fin && hit(chipsBox, okBox),
        panelInViewport: !panel || (panel.l >= 0 && panel.r <= window.innerWidth && panel.b <= window.innerHeight),
        chipsInViewport: !chipsBox || (chipsBox.l >= 0 && chipsBox.r <= window.innerWidth && chipsBox.t >= 0),
        panelOverFace: fin && panel && hit(panel, { l: zones[0].left, t: zones[0].top, r: zones[0].right, b: zones[0].bottom }),
        sheetOrCardAtFinal: fin ? [...o.querySelectorAll('.wsf-card,.wsf-live,.wsf-sheet,.wsf-sum,.wsf-tagcol')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0.05).length : 0,
      },
      fontFamily: getComputedStyle(o).fontFamily,
      artSrc: (o.querySelector('.wsf-art') || {}).src || null,
    };
  }, GENDER);
}

async function tapCenterLeft(page) {
  const vp = page.viewportSize();
  await page.touchscreen.tap(Math.round(vp.width * 0.25), Math.round(vp.height * 0.55));
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const { server, base } = await startServer();
  const report = { root: ROOT, devices: {} };
  const devs = [
    { name: 'iPhone13', device: 'iPhone 13', viewport: { width: 390, height: 844 } },
    { name: 'Pixel5', device: 'Pixel 5', viewport: { width: 412, height: 915 } },
  ];
  try {
    for (const dev of devs) {
      const r = (report.devices[dev.name] = {});
      // 1) 실제 저장 → 영상 → 탭으로 닫기 → 반짝
      const { ctx, page, errors, requests } = await newPage(browser, base, dev);
      await saveWorkout(page, TODAY);
      await sleep(1500);
      r.videoSrc = await page.evaluate(() => { const v = document.querySelector('#wcvOverlay video'); return v ? v.currentSrc || v.src : null; });
      await page.screenshot({ path: path.join(OUT, `${dev.name}-0-video.png`) });
      await tapCenterLeft(page); // 영상 닫기
      await page.waitForSelector('#wsfOverlay', { timeout: 3000 });
      await sleep(450); // 영상 화면은 반짝 위에서 0.3초 동안 사라진다
      r.afterVideoTap = { videoGone: await page.evaluate(() => !document.getElementById('wcvOverlay')) };
      await sleep(1250);
      r.live = await sparkleState(page);
      await page.screenshot({ path: path.join(OUT, `${dev.name}-1-live.png`) });
      // 진행 중 프레임을 고정해서 단계별로 찍고 라벨 겹침 검사
      const tl = await page.evaluate(() => {
        const st = WorkoutSparkleFinale.__state;
        return { steps: st.tl.steps.map((s) => ({ name: s.row.name, tEnd: s.tEnd, ts: s.ts })), FIN: st.tl.FIN, END: st.tl.END };
      });
      r.timeline = tl;
      const hits = [];
      for (let t = 0; t <= tl.FIN + 0.1; t += 0.1) {
        await page.evaluate((x) => WorkoutSparkleFinale.seek(x), t);
        const s = await sparkleState(page);
        s.labelHits.forEach((h) => hits.push({ t: Math.round(t * 10) / 10, ...h }));
      }
      r.labelHitsDuringBuild = hits;
      for (let i = 0; i < tl.steps.length; i++) {
        await page.evaluate((x) => WorkoutSparkleFinale.seek(x), tl.steps[i].tEnd + 0.45);
        await page.screenshot({ path: path.join(OUT, `${dev.name}-2-step${i + 1}.png`) });
      }
      // 실제 재생으로 돌아가: 탭 → 결과로 건너뛰기
      await page.evaluate(() => { const st = WorkoutSparkleFinale.__state; st.offset = 1.0; st.start = 0; st.lastNow = 0; });
      await page.evaluate(() => { const st = WorkoutSparkleFinale.__state; st.raf = requestAnimationFrame(() => {}); cancelAnimationFrame(st.raf); st.raf = 0; });
      await page.evaluate(() => WorkoutSparkleFinale.seek(1.6));
      await tapCenterLeft(page); // 건너뛰기
      await sleep(80);
      await tapCenterLeft(page); // 바로 이어진 더블탭은 무시 (0.45초)
      await sleep(100);
      r.guardIgnoresQuickTap = await page.evaluate(() => !!document.getElementById('wsfOverlay'));
      await sleep(900);
      r.afterSkipTap = await sparkleState(page);
      await page.screenshot({ path: path.join(OUT, `${dev.name}-3-final.png`) });
      await sleep(2600);
      r.afterEnd = { rafRunning: (await sparkleState(page)).rafRunning };
      r.listTapKeepsOpen = true; // (예전 시트 목록은 없어짐)
      // 확인 → 닫힘 → 운동 완료 요약
      await page.locator('#wsfOverlay .wsf-ok').tap();
      await sleep(400);
      r.afterOk = await page.evaluate(() => ({
        gone: !document.getElementById('wsfOverlay'),
        isOpen: WorkoutSparkleFinale.isOpen(),
        wcmShown: !!document.querySelector('#wcmOverlay.show'),
      }));
      await page.screenshot({ path: path.join(OUT, `${dev.name}-4-after-ok-wcm.png`) });
      r.errors = errors.slice(0, 10);
      r.celebrateRequests = [...new Set(requests)].filter((u) => !u.includes('/sparkle/') || u.includes('art.jpg') || u.includes('aura.png'));
      await ctx.close();

      // 2) reduced motion
      const rm = await newPage(browser, base, dev, { reduced: true });
      await saveWorkout(rm.page, TODAY);
      await sleep(600);
      await rm.page.locator('#wcvOverlay .wcv-ok').tap();
      await rm.page.waitForSelector('#wsfOverlay', { timeout: 3000 });
      await sleep(500);
      r.reduced = await sparkleState(rm.page);
      r.reduced.fxHidden = await rm.page.evaluate(() => getComputedStyle(document.querySelector('#wsfOverlay .wsf-fx')).display === 'none');
      await rm.page.screenshot({ path: path.join(OUT, `${dev.name}-5-reduced.png`) });
      await rm.page.keyboard.press('Escape');
      await sleep(200);
      r.reduced.escCloses = await rm.page.evaluate(() => !document.getElementById('wsfOverlay'));
      await rm.ctx.close();

      // 3) 뒤쪽 부위만
      const bk = await newPage(browser, base, dev);
      await saveWorkout(bk.page, BACK_DAY);
      await sleep(800);
      await tapCenterLeft(bk.page);
      await bk.page.waitForSelector('#wsfOverlay', { timeout: 3000 });
      await sleep(300);
      const bt = await bk.page.evaluate(() => WorkoutSparkleFinale.__state.tl.steps[0].ts[1]);
      await bk.page.evaluate((x) => WorkoutSparkleFinale.seek(x), bt + 0.05);
      r.backLive = await sparkleState(bk.page);
      await bk.page.screenshot({ path: path.join(OUT, `${dev.name}-6-backonly-live.png`) });
      await bk.page.evaluate(() => WorkoutSparkleFinale.seek(WorkoutSparkleFinale.__state.tl.FIN + 1.2));
      r.backFinal = await sparkleState(bk.page);
      await bk.page.screenshot({ path: path.join(OUT, `${dev.name}-7-backonly-final.png`) });
      r.backErrors = bk.errors.slice(0, 10);
      await bk.ctx.close();

      // 4) lite (약한 GPU) — 같은 세션을 다시 띄워 진행 중 화면
      const lt = await newPage(browser, base, dev);
      await lt.page.evaluate(() => {
        const ws = loadWorkouts();
        const w = ws[ws.length - 1];
        WorkoutSparkleFinale.show(w, ws, { lite: true, autoplay: false });
      });
      await sleep(600);
      const lt1 = await lt.page.evaluate(() => WorkoutSparkleFinale.__state.tl.steps[0].tEnd + 0.4);
      await lt.page.evaluate((x) => WorkoutSparkleFinale.seek(x), lt1);
      r.lite = await sparkleState(lt.page);
      await lt.page.screenshot({ path: path.join(OUT, `${dev.name}-8-lite.png`) });
      await lt.ctx.close();

      // 5) 앱 안 흐름 mp4 (프레임 단위)
      if (process.env.VIDEO && dev.name === 'iPhone13') {
        const fr = path.join(OUT, 'frames');
        fs.rmSync(fr, { recursive: true, force: true });
        fs.mkdirSync(fr, { recursive: true });
        const vp = await newPage(browser, base, dev);
        await saveWorkout(vp.page, TODAY);
        await sleep(1200);
        // 영상 일시정지 후 2.5s → 4.0s 를 20fps로
        await vp.page.evaluate(() => { const v = document.querySelector('#wcvOverlay video'); v.pause(); });
        let k = 0;
        const FPS = 20;
        for (let t = 2.5; t <= 4.0; t += 1 / FPS) {
          await vp.page.evaluate((x) => new Promise((res) => {
            const v = document.querySelector('#wcvOverlay video');
            v.addEventListener('seeked', () => res(), { once: true });
            v.currentTime = x;
            setTimeout(res, 800);
          }), t);
          if (t >= 3.3) await vp.page.evaluate(() => { const x = document.querySelector('#wcvOverlay .wcv-text'); if (x) x.classList.add('show'); });
          await vp.page.screenshot({ path: path.join(fr, `f${String(k++).padStart(4, '0')}.png`) });
        }
        await vp.page.evaluate(() => WorkoutCelebrateVideo.hide('tap'));
        await vp.page.waitForSelector('#wsfOverlay');
        await sleep(400);
        await vp.page.evaluate(() => { const o = document.getElementById('wsfOverlay'); o.style.transition = 'none'; o.classList.add('show'); });
        const end = await vp.page.evaluate(() => WorkoutSparkleFinale.__state.tl.END);
        for (let t = 0; t <= end + 0.5; t += 1 / FPS) {
          await vp.page.evaluate((x) => WorkoutSparkleFinale.seek(x), t);
          await vp.page.screenshot({ path: path.join(fr, `f${String(k++).padStart(4, '0')}.png`) });
        }
        await vp.ctx.close();
        const mp4 = path.join(OUT, 'in-app-flow-iphone13.mp4');
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(fr, 'f%04d.png'),
          '-vf', 'scale=390:844,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-movflags', '+faststart', mp4]);
        report.video = { mp4, frames: k, seconds: k / FPS };
        fs.rmSync(fr, { recursive: true, force: true });
      }
    }
  } finally {
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    server.close();
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
