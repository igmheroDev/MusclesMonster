#!/usr/bin/env node
'use strict';
/**
 * 저장 → 축하 영상 → 근육 반짝 → 닫기 사이에 홈/앱 화면이 비치는 프레임이 있는지 확인 (수동 실행용)
 *   PW_PATH=<playwright> CHROME=/usr/bin/google-chrome OUT=<폴더> [GENDER=female|male] TAG=before|after node scripts/manual-no-home-flash-check.js [rootDir]
 * 방법
 *  1) 앱 화면 대신 "형광 초록" 판(#0f0)을 앱 위(z-index 9999, 운동완료요약 아래)에 깔아 둔다.
 *     화면에 초록이 한 픽셀이라도 비치면 앱 화면이 보인다는 뜻이다. (영상·반짝 화면에는 초록이 없다)
 *  2) CDP 스크린캐스트로 실제 그려진 프레임을 모두 받아서 초록 비율을 센다.
 *  3) 같은 시간에 requestAnimationFrame마다 오버레이 불투명도를 기록한다. (구간 사이 틈 확인)
 * 구간: 저장 탭 → 반짝 닫힘(운동 완료 요약이 뜨기 직전까지). 이후 요약 자체는 기존 화면이다.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/no-flash';
const TAG = process.env.TAG || 'run';
const GENDER = process.env.GENDER || '';
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');
const zlib = require('zlib');
fs.mkdirSync(OUT, { recursive: true });

function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function seed() {
  const ex = (name, w, r, n = 4) => ({ name, weight: w, reps: r, sets: n, setDetails: Array.from({ length: n }, () => ({ weight: w, reps: r, completed: true })) });
  const s = (d, list) => ({ date: daysAgo(d), startTime: '19:00', duration: 55, type: 'upper', fatigue: 3, exercises: list, createdAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString(), updatedAt: new Date(Date.now() - d * 864e5 - 3600e3).toISOString() });
  return [20, 13, 6].map((d) => s(d, [ex('벤치 프레스', 55 + (20 - d) / 6, 10), ex('바벨 컬', 25, 10, 3)]));
}
const TODAY = [
  { name: '벤치 프레스', weight: 60, reps: 10, sets: 3 },
  { name: '바벨 컬', weight: 25, reps: 12, sets: 2 },
  { name: '케이블 크런치', weight: 30, reps: 15, sets: 2 },
];
function startServer() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/plain', '.woff2': 'font/woff2' };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
      const fp = path.join(ROOT, p); if (!fp.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      fs.readFile(fp, (err, data) => {
        if (err) { res.writeHead(404); res.end('missing'); return; }
        const headers = { 'Content-Type': types[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
        const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (m) { const start = m[1] ? +m[1] : 0; const end = m[2] ? Math.min(+m[2], data.length - 1) : data.length - 1; res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': end - start + 1 }); res.end(data.subarray(start, end + 1)); return; }
        res.writeHead(200, { ...headers, 'Content-Length': data.length }); res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// PNG/JPEG 디코드 없이 브라우저 안에서 초록 비율을 센다
async function greenFraction(page, b64) {
  return page.evaluate(async (data) => {
    const img = new Image(); img.src = `data:image/jpeg;base64,${data}`; await img.decode();
    const w = 96, h = Math.round(96 * img.height / img.width);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data; let g = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 40 && d[i + 1] > 2.2 * Math.max(d[i], d[i + 2])) g++; // 초록 판이 비친 곳 (청록 칩·라임 글자는 제외)
    return g / (w * h);
  }, b64);
}

async function runOne(browser, base, dev, tag) {
  const ctx = await browser.newContext({ ...devices[dev.device], viewport: dev.viewport, hasTouch: true, isMobile: true, serviceWorkers: 'block', reducedMotion: 'no-preference', locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(({ data, gender }) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('recovr_workouts_v1', JSON.stringify(data)); if (gender) localStorage.setItem('recovr_settings_v1', JSON.stringify({ baseRecoveryHours: 48, profile: { gender } })); localStorage.setItem('__seeded', '1'); } }, { data: seed(), gender: GENDER });
  await page.goto(base + '/index.html', { waitUntil: 'load' });
  await sleep(1500);
  // 앱 위에 초록 판 (오버레이들보다 아래)
  await page.evaluate(() => {
    const m = document.createElement('div'); m.id = '__green';
    m.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0f0;pointer-events:none';
    document.body.appendChild(m);
    // rAF 로그
    window.__log = []; window.__t0 = 0; window.__stop = false;
    const op = (id) => { const e = document.getElementById(id); if (!e) return null; const cs = getComputedStyle(e); return cs.display === 'none' ? null : Number(cs.opacity); };
    const loop = (now) => {
      if (window.__stop) return;
      if (window.__t0) window.__log.push({ t: Math.round(now - window.__t0), wcv: op('wcvOverlay'), wsf: op('wsfOverlay'), wcm: !!document.querySelector('#wcmOverlay.show') });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.evaluate(() => openModalWithPrefill && 0);
  await page.evaluate((exs) => openModalWithPrefill({ type: 'upper', exercises: exs, title: '테스트' }), TODAY);
  await sleep(500);
  await page.evaluate(() => document.querySelectorAll('#exerciseRows .set-check').forEach((c) => c.classList.add('checked')));
  // 저장 버튼도 초록 판 위로 오게 잠깐 판 숨김 → 탭 → 판 복구 (탭 직전 한 번만)
  await page.evaluate(() => { document.getElementById('__green').style.display = 'none'; });
  await page.locator('#saveBtn').scrollIntoViewIfNeeded();
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let startWall = 0;
  cdp.on('Page.screencastFrame', async (f) => { frames.push({ wall: f.metadata.timestamp * 1000, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 55, maxWidth: 195, maxHeight: 420, everyNthFrame: 1 });
  await sleep(200);
  await page.evaluate(() => { document.getElementById('__green').style.display = 'block'; window.__t0 = performance.now(); });
  startWall = Date.now();
  // 탭 직전 모달이 초록 판에 가려지는 것은 정상 (저장 버튼은 이미 눌린 직후부터가 측정 구간)
  const box = await page.locator('#saveBtn').boundingBox();
  await page.evaluate(() => { document.getElementById('__green').style.display = 'none'; });
  await sleep(80);
  await page.evaluate(() => { window.__t0 = 0; document.getElementById('__green').style.display = 'block'; });
  await page.evaluate(() => { window.__clickWall = 0; document.addEventListener('click', (e) => { if (!window.__clickWall && e.target.closest && e.target.closest('#saveBtn')) { window.__clickWall = Date.now(); window.__log.length = 0; window.__t0 = performance.now(); } }, true); });
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  // 영상 끝까지 그냥 재생 → 반짝 → 결과까지 기다렸다가 탭으로 닫는다
  await page.waitForSelector('#wcvOverlay', { timeout: 4000 });
  await page.waitForSelector('#wsfOverlay', { timeout: 15000 });
  await sleep(1800);
  await page.evaluate(() => { const st = window.WorkoutSparkleFinale && WorkoutSparkleFinale.__state; if (st && st.tl) WorkoutSparkleFinale.skipToFinal && WorkoutSparkleFinale.skipToFinal(); });
  await sleep(2500);
  const closeAt = Date.now();
  const tapAt = await page.evaluate(() => window.__clickWall);
  await page.evaluate(() => { window.__closeT = performance.now() - window.__t0; });
  await page.touchscreen.tap(Math.round(dev.viewport.width * 0.25), Math.round(dev.viewport.height * 0.2)).catch(() => {});
  await page.waitForFunction(() => !document.getElementById('wsfOverlay'), null, { timeout: 5000 }).catch(() => {});
  await sleep(120);
  await cdp.send('Page.stopScreencast').catch(() => {});
  const log = await page.evaluate(() => { window.__stop = true; return { log: window.__log, closeT: window.__closeT }; });
  // 분석
  const rows = [];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    rows.push({ i, tMs: Math.round(f.wall - tapAt), green: await greenFraction(page, f.data) });
  }
  // 구간: 탭 이후 ~ 반짝 닫힘 직전. 운동 완료 요약(wcm)은 기존 화면이라 반짝이 닫힌 뒤는 제외
  const endMs = (log.closeT || (closeAt - tapAt)) - 0;
  // 탭 순간(+16ms = 60Hz 한 프레임)까지는 이미 화면에 나가 있던 프레임(작성 창)이라 제외
  const inRange = rows.filter((r) => r.tMs > 16 && r.tMs <= endMs);
  const leak = inRange.filter((r) => r.green > 0.002);
  // rAF 로그: 가려진 정도
  const cover = log.log.map((r) => {
    const a = r.wcv == null ? 0 : r.wcv; const b = r.wsf == null ? 0 : r.wsf;
    return { t: r.t, cover: 1 - (1 - a) * (1 - b), wcv: r.wcv, wsf: r.wsf };
  }).filter((r) => r.t >= 0 && r.t <= (log.closeT || 1e9));
  const gaps = [];
  let cur = null;
  cover.forEach((r) => {
    const open = r.cover < 0.999;
    if (open && !cur) cur = { from: r.t, to: r.t, minCover: r.cover };
    else if (open) { cur.to = r.t; cur.minCover = Math.min(cur.minCover, r.cover); }
    else if (cur) { gaps.push(cur); cur = null; }
  });
  if (cur) gaps.push(cur);
  const res = {
    dev: dev.name, tag, viewport: dev.viewport, screencastFrames: rows.length, framesInRange: inRange.length,
    leakFrames: leak.length, maxGreen: Math.max(0, ...inRange.map((r) => r.green)),
    leakTimes: leak.map((r) => `${r.tMs}ms (${(r.green * 100).toFixed(0)}%)`),
    rafFrames: cover.length, notFullyCoveredRaf: gaps.map((g) => `${g.from}-${g.to}ms min ${(g.minCover * 100).toFixed(0)}%`),
    errors: errors.slice(0, 5),
  };
  // 증거 시트: 새는 프레임 + 전환 부근 프레임
  const pick = new Set();
  leak.slice(0, 8).forEach((r) => pick.add(r.i));
  inRange.filter((r, k) => k % Math.max(1, Math.floor(inRange.length / 10)) === 0).forEach((r) => pick.add(r.i));
  const sel = [...pick].sort((a, b) => a - b).slice(0, 20);
  await page.evaluate(async ({ imgs }) => {
    const W = 195, H = 420, cols = 10; const rowsN = Math.ceil(imgs.length / cols);
    const c = document.createElement('canvas'); c.width = W * cols; c.height = (H + 18) * rowsN; const x = c.getContext('2d');
    x.fillStyle = '#222'; x.fillRect(0, 0, c.width, c.height); x.font = '12px sans-serif';
    for (let k = 0; k < imgs.length; k++) { const im = new Image(); im.src = `data:image/jpeg;base64,${imgs[k].data}`; await im.decode(); const cx = (k % cols) * W, cy = Math.floor(k / cols) * (H + 18); x.drawImage(im, cx, cy + 18, W, H); x.fillStyle = imgs[k].green > 0.002 ? '#f55' : '#fff'; x.fillText(`${imgs[k].label}`, cx + 4, cy + 13); }
    window.__sheet = c.toDataURL('image/jpeg', 0.8);
  }, { imgs: sel.map((i) => ({ data: frames[i].data, green: rows[i].green, label: `${rows[i].tMs}ms g${(rows[i].green * 100).toFixed(0)}%` })) });
  const sheet = await page.evaluate(() => window.__sheet);
  fs.writeFileSync(path.join(OUT, `${dev.name}-${tag}-frames.jpg`), Buffer.from(sheet.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(OUT, `${dev.name}-${tag}-rows.json`), JSON.stringify({ rows, cover }, null, 1));
  await ctx.close();
  return res;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const { server, base } = await startServer();
  const devs = [
    { name: 'iPhone13', device: 'iPhone 13', viewport: { width: 390, height: 844 } },
    { name: 'Pixel5', device: 'Pixel 5', viewport: { width: 412, height: 915 } },
  ];
  const report = [];
  try { for (const d of devs) report.push(await runOne(browser, base, d, TAG)); }
  finally {
    fs.writeFileSync(path.join(OUT, `report-${TAG}.json`), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    server.close(); await browser.close();
  }
  if (process.env.EXPECT_CLEAN && report.some((r) => r.leakFrames > 0 || r.notFullyCoveredRaf.length > 0)) process.exit(2);
})().catch((e) => { console.error(e); process.exit(1); });
