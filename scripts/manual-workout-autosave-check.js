#!/usr/bin/env node
'use strict';
/**
 * 작성 중 운동 초안 자동 저장 크로스체크
 *   PW_PATH=... CHROME=/usr/bin/google-chrome OUT=... node scripts/manual-workout-autosave-check.js
 * iPhone 13 390px / Pixel 5 412px, touch on
 * 부분 입력 → reload(강제 종료 흉내) → 초안 복원, 저장 시 초안 삭제, 새로 시작 시 초안 삭제
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/workout-autosave';
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');
fs.mkdirSync(OUT, { recursive: true });

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function seed() {
  const sets = (w, r, n = 3) => Array.from({ length: n }, () => ({ weight: w, reps: r, completed: true }));
  const ex = (name, w, r, n = 3) => ({
    name, mode: 'reps', sets: n, weight: w, reps: r, setDetails: sets(w, r, n),
  });
  return [
    {
      id: 'seed-yesterday',
      date: daysAgo(1),
      type: 'upper',
      duration: 50,
      inProgress: false,
      exercises: [ex('벤치 프레스', 70, 8)],
      createdAt: `${daysAgo(1)}T10:00:00.000Z`,
      updatedAt: `${daysAgo(1)}T11:00:00.000Z`,
    },
  ];
}

function startServer() {
  const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
    '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary',
    '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/plain',
  };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || '/').split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT, p);
      if (!fp.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      fs.readFile(fp, (err, data) => {
        if (err) { res.writeHead(404); res.end('missing'); return; }
        const headers = { 'Content-Type': types[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
        res.writeHead(200, { ...headers, 'Content-Length': data.length });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(page, fn, timeout = 5000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    last = await fn();
    if (last) return last;
    await sleep(80);
  }
  return last;
}

async function newPage(browser, base, dev) {
  const ctx = await browser.newContext({
    ...devices[dev.device],
    ...(dev.viewport ? { viewport: dev.viewport } : {}),
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    colorScheme: 'dark',
  });
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((data) => {
    localStorage.setItem('recovr_workouts_v1', JSON.stringify(data));
    localStorage.setItem('recovr_bodymap_view_mode', '2d');
    localStorage.setItem('recovr_theme_v1', 'dark');
  }, seed());
  await page.goto(base + '/index.html', { waitUntil: 'load' });
  await sleep(600);
  return { ctx, page, errors };
}

async function closePickerIfOpen(page) {
  const open = await page.evaluate(() => {
    const el = document.getElementById('exPickerOverlay');
    return !!(el && (el.classList.contains('show') || el.classList.contains('visible')));
  });
  if (!open) return;
  await page.evaluate(() => {
    if (typeof ExercisePicker !== 'undefined' && typeof ExercisePicker.close === 'function') ExercisePicker.close();
  });
  await waitFor(page, async () => {
    return page.evaluate(() => {
      const el = document.getElementById('exPickerOverlay');
      return !(el && (el.classList.contains('show') || el.classList.contains('visible')));
    });
  });
}

async function openFreshModal(page) {
  await page.evaluate(() => { if (typeof openModal === 'function') openModal(); });
  await page.waitForSelector('#modalOverlay.show', { timeout: 5000 });
  await sleep(200);
  await closePickerIfOpen(page);
}

async function fillPartialWorkout(page, name, weight, reps) {
  await closePickerIfOpen(page);
  const nameInput = page.locator('#exerciseRows .ex-name').first();
  await nameInput.tap();
  await nameInput.fill(name);
  const w = page.locator('#exerciseRows .set-weight').first();
  await w.tap();
  await w.fill(String(weight));
  const r = page.locator('#exerciseRows .set-reps').first();
  await r.tap();
  await r.fill(String(reps));
  await page.locator('#exerciseRows .set-check').first().tap();
  await sleep(500);
  await page.evaluate(() => {
    if (typeof flushWorkoutProgress === 'function') flushWorkoutProgress();
    if (typeof WorkoutDraft !== 'undefined' && typeof WorkoutDraft.flush === 'function') WorkoutDraft.flush();
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    document.dispatchEvent(new Event('freeze'));
  });
}

async function draftState(page) {
  return page.evaluate(() => {
    const modal = document.getElementById('modalOverlay');
    const banner = document.getElementById('workoutDraftBanner');
    const confirm = document.getElementById('workoutDraftConfirm');
    const name = document.querySelector('#exerciseRows .ex-name');
    const weight = document.querySelector('#exerciseRows .set-weight');
    const reps = document.querySelector('#exerciseRows .set-reps');
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem('recovr_workout_draft_v2') || 'null'); } catch (e) { draft = null; }
    const inProgress = (() => {
      try {
        return (JSON.parse(localStorage.getItem('recovr_workouts_v1') || '[]') || []).filter((w) => w.inProgress);
      } catch (e) { return []; }
    })();
    return {
      modal: !!(modal && modal.classList.contains('show')),
      banner: !!(banner && banner.classList.contains('show')),
      bannerText: banner ? (banner.innerText || '').replace(/\s+/g, ' ').trim() : '',
      confirm: !!(confirm && confirm.classList.contains('show')),
      name: name ? name.value : '',
      weight: weight ? weight.value : '',
      reps: reps ? reps.value : '',
      hasDraft: !!(draft && Array.isArray(draft.exercises) && draft.exercises.some((ex) => ex && ex.name)),
      draftName: draft && draft.exercises && draft.exercises[0] ? draft.exercises[0].name : '',
      inProgressCount: inProgress.length,
      draftKey: 'recovr_workout_draft_v2',
    };
  });
}

async function hideCelebrate(page) {
  await page.evaluate(() => {
    try { if (typeof WorkoutCelebrateVideo !== 'undefined') WorkoutCelebrateVideo.hide(); } catch (e) {}
    try { if (typeof CelebrateFx !== 'undefined' && CelebrateFx.hideMissionClear) CelebrateFx.hideMissionClear(); } catch (e) {}
    const wcv = document.getElementById('wcvOverlay');
    if (wcv) wcv.classList.remove('show', 'visible');
  });
  await sleep(200);
}

function makeComposite() {
  const py = `
from PIL import Image, ImageDraw, ImageFont
import os
OUT = ${JSON.stringify(OUT)}
devs = [('iPhone13', 'iPhone 13 · 390'), ('Pixel5', 'Pixel 5 · 412')]
cases = [
    ('partial', '입력 중'),
    ('restored', '새로고침 후 복원'),
    ('after-save-celebrate', '복원 초안 저장 후 축하 영상'),
    ('after-save-reload', '저장 후 초안 없음'),
    ('discard-restored', '다시 입력 후 복원'),
    ('after-discard', '새로 시작'),
    ('after-discard-reload', '새로 시작 후 재실행'),
]
thumb_w, thumb_h = 260, 520
pad, gutter, header = 16, 16, 52
cols, rows = 2, len(cases)
img = Image.new('RGB', (pad * 2 + cols * thumb_w + gutter, header + rows * (thumb_h + 36) + pad), (12, 14, 16))
draw = ImageDraw.Draw(img)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/sand-box/google/Gothic A1/GothicA1-Bold.ttf', 18)
    small = ImageFont.truetype('/usr/share/fonts/truetype/sand-box/google/Gothic A1/GothicA1-Medium.ttf', 13)
except Exception:
    try:
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 16)
        small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
    except Exception:
        font = ImageFont.load_default()
        small = font
draw.text((pad, 14), 'Workout autosave  (iPhone 13 / Pixel 5, touch)', fill=(230,230,230), font=font)
for c, (name, label) in enumerate(cases):
    for r, (dev, dlabel) in enumerate(devs):
        fn = os.path.join(OUT, f'{dev}-{name}.png')
        x = pad + r * (thumb_w + gutter)
        y = header + c * (thumb_h + 36)
        draw.text((x, y - 20), f'{dlabel}  ·  {label}', fill=(180,180,190), font=small)
        if os.path.exists(fn):
            im = Image.open(fn).convert('RGB')
            im.thumbnail((thumb_w, thumb_h))
            canvas = Image.new('RGB', (thumb_w, thumb_h), (0,0,0))
            ox = (thumb_w - im.size[0]) // 2
            oy = (thumb_h - im.size[1]) // 2
            canvas.paste(im, (ox, oy))
            img.paste(canvas, (x, y))
        else:
            draw.rectangle([x, y, x+thumb_w, y+thumb_h], outline=(80,80,90))
            draw.text((x+12, y+12), 'missing', fill=(200,80,80), font=small)
outp = os.path.join(OUT, 'composite-workout-autosave.png')
img.save(outp, quality=90)
print(outp)
`;
  const res = spawnSync('python3', ['-c', py], { encoding: 'utf8' });
  if (res.status !== 0) {
    console.error(res.stdout, res.stderr);
    throw new Error('composite failed');
  }
  return (res.stdout || '').trim();
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const { server, base } = await startServer();
  const report = { root: ROOT, out: OUT, devices: {} };
  const devs = [
    { name: 'iPhone13', device: 'iPhone 13' },
    { name: 'Pixel5', device: 'Pixel 5', viewport: { width: 412, height: 869 } },
  ];
  let failed = 0;
  try {
    for (const dev of devs) {
      const r = (report.devices[dev.name] = { checks: [] });
      const { ctx, page, errors } = await newPage(browser, base, dev);
      r.viewport = page.viewportSize();
      r.touch = true;

      await openFreshModal(page);
      await fillPartialWorkout(page, '벤치프레스', 60, 8);
      let st = await draftState(page);
      r.checks.push({ name: 'partial input saved to draft', ok: st.modal && st.hasDraft && st.draftName.includes('벤치'), state: st });
      if (!(st.modal && st.hasDraft)) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-partial.png`) });

      // Simulate OS kill: full reload, storage persists (localStorage), JS memory does not
      await page.reload({ waitUntil: 'load' });
      await sleep(700);
      st = await waitFor(page, async () => {
        const s = await draftState(page);
        return (s.modal && s.name.includes('벤치')) ? s : null;
      }) || await draftState(page);
      const restoredOk = st.modal && String(st.name).includes('벤치') && st.banner && st.bannerText.includes('작성 중이던 운동을 불러왔어요');
      r.checks.push({ name: 'reload restores draft + toast', ok: restoredOk, state: st });
      if (!restoredOk) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-restored.png`) });

      await page.locator('#saveBtn').tap();
      const wcv = await waitFor(page, async () => {
        return page.evaluate(() => {
          const el = document.getElementById('wcvOverlay');
          if (!(el && el.classList.contains('show'))) return null;
          return {
            show: true,
            scene: el.dataset.scene || '',
            headline: (el.querySelector('.wcv-headline') || {}).textContent || '',
            highlight: (el.querySelector('.wcv-highlight') || {}).textContent || '',
            stats: el.querySelectorAll('.wcv-stat-val').length,
            chips: el.querySelectorAll('.wcv-chip').length,
            text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 240),
          };
        });
      }, 4000);
      const celebrateOk = !!(wcv && wcv.show);
      r.checks.push({ name: 'celebrate overlay shows after saving restored draft', ok: celebrateOk, state: wcv });
      if (!celebrateOk) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-after-save-celebrate.png`) });
      await hideCelebrate(page);
      st = await draftState(page);
      const savedOk = !st.modal && !st.hasDraft;
      r.checks.push({ name: 'save clears draft and closes modal', ok: savedOk, state: st });
      if (!savedOk) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-after-save.png`) });

      await page.reload({ waitUntil: 'load' });
      await sleep(700);
      st = await draftState(page);
      const noRestoreAfterSave = !st.modal && !st.hasDraft;
      r.checks.push({ name: 'reload after save does not restore', ok: noRestoreAfterSave, state: st });
      if (!noRestoreAfterSave) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-after-save-reload.png`) });

      await openFreshModal(page);
      await fillPartialWorkout(page, '스쿼트', 80, 5);
      await page.reload({ waitUntil: 'load' });
      await sleep(700);
      st = await waitFor(page, async () => {
        const s = await draftState(page);
        return (s.modal && s.name.includes('스쿼트') && s.banner) ? s : null;
      }) || await draftState(page);
      const squatRestored = st.modal && String(st.name).includes('스쿼트') && st.banner;
      r.checks.push({ name: 'second draft restored after reload', ok: squatRestored, state: st });
      if (!squatRestored) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-discard-restored.png`) });

      await page.locator('#workoutDraftBanner .wd-banner-new').tap();
      await page.waitForSelector('#workoutDraftConfirm.show', { timeout: 4000 });
      await sleep(200);
      await page.screenshot({ path: path.join(OUT, `${dev.name}-discard-confirm.png`) });
      await page.locator('#workoutDraftConfirm .wd-confirm-drop').tap();
      await sleep(400);
      st = await draftState(page);
      const discarded = !st.hasDraft && (!st.name || st.name === '') && !st.banner;
      r.checks.push({ name: 'discard confirm clears draft', ok: discarded, state: st });
      if (!discarded) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-after-discard.png`) });

      await page.reload({ waitUntil: 'load' });
      await sleep(700);
      st = await draftState(page);
      const noRestoreAfterDiscard = !st.modal && !st.hasDraft;
      r.checks.push({ name: 'reload after discard does not restore', ok: noRestoreAfterDiscard, state: st });
      if (!noRestoreAfterDiscard) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-after-discard-reload.png`) });

      r.errors = errors.slice(0, 12);
      if (errors.length) r.checks.push({ name: 'no page errors', ok: false, errors: r.errors });
      await ctx.close();
    }
  } finally {
    server.close();
    await browser.close();
  }

  report.composite = makeComposite();
  const reportFile = path.join(OUT, 'report.json');
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
  const all = Object.values(report.devices).flatMap((d) => d.checks || []);
  const bad = all.filter((c) => !c.ok);
  console.log(JSON.stringify({ out: OUT, failed: bad.length, composite: report.composite, checks: all.map((c) => [c.name, c.ok]) }, null, 2));
  if (bad.length) {
    console.error('FAILED checks', JSON.stringify(bad, null, 2));
    process.exit(1);
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
