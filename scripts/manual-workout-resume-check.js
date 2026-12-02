#!/usr/bin/env node
'use strict';
/**
 * 기록 중 나가기 → 이어하기 바 크로스체크
 *   PW_PATH=... CHROME=/usr/bin/google-chrome OUT=... node scripts/manual-workout-resume-check.js
 * iPhone 13 390px / Pixel 5 412px, touch on
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/workout-resume';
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
  await waitFor(page, async () => page.evaluate(() => {
    const el = document.getElementById('exPickerOverlay');
    return !(el && (el.classList.contains('show') || el.classList.contains('visible')));
  }));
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
  await sleep(500);
  await page.evaluate(() => {
    if (typeof flushWorkoutProgress === 'function') flushWorkoutProgress();
    if (typeof WorkoutDraft !== 'undefined' && typeof WorkoutDraft.flush === 'function') WorkoutDraft.flush();
  });
}

async function uiState(page) {
  return page.evaluate(() => {
    const modal = document.getElementById('modalOverlay');
    const bar = document.getElementById('workoutResumeBar');
    const badge = document.getElementById('workoutResumeFabBadge');
    const name = document.querySelector('#exerciseRows .ex-name');
    const weight = document.querySelector('#exerciseRows .set-weight');
    const reps = document.querySelector('#exerciseRows .set-reps');
    const title = document.getElementById('modalTitle');
    const saveBtn = document.getElementById('saveBtn');
    const view = (document.querySelector('.view.active') || {}).id || '';
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem('recovr_workout_draft_v2') || 'null'); } catch (e) { draft = null; }
    const saved = (() => {
      try { return (JSON.parse(localStorage.getItem('recovr_workouts_v1') || '[]') || []).filter((w) => !w.inProgress); }
      catch (e) { return []; }
    })();
    return {
      modal: !!(modal && modal.classList.contains('show')),
      bar: !!(bar && bar.classList.contains('show')),
      barText: bar ? (bar.innerText || '').replace(/\s+/g, ' ').trim() : '',
      badge: !!(badge && badge.classList.contains('show')),
      name: name ? name.value : '',
      weight: weight ? weight.value : '',
      reps: reps ? reps.value : '',
      title: title ? title.textContent : '',
      saveLabel: saveBtn ? saveBtn.textContent : '',
      view,
      hasDraft: !!(draft && Array.isArray(draft.exercises) && draft.exercises.some((ex) => ex && ex.name)),
      draftName: draft && draft.exercises && draft.exercises[0] ? draft.exercises[0].name : '',
      draftOpen: !!(draft && draft.modalOpen),
      savedCount: saved.length,
      firstSavedName: saved[0] && saved[0].exercises && saved[0].exercises[0] ? saved[0].exercises[0].name : '',
    };
  });
}

async function hideCelebrate(page) {
  await page.evaluate(() => {
    try { if (typeof WorkoutCelebrateVideo !== 'undefined') WorkoutCelebrateVideo.hide(); } catch (e) {}
    const wcv = document.getElementById('wcvOverlay');
    if (wcv) wcv.classList.remove('show', 'visible');
  });
  await sleep(150);
}

function makeComposite() {
  const py = `
from PIL import Image, ImageDraw, ImageFont
import os
OUT = ${JSON.stringify(OUT)}
devs = [('iPhone13', 'iPhone 13 · 390'), ('Pixel5', 'Pixel 5 · 412')]
cases = [
    ('back-closed', '뒤로가기 후 이어하기 바'),
    ('back-resumed', '바 탭으로 복원'),
    ('backdrop-closed', '배경 탭 후 이어하기 바'),
    ('fab-resumed', '+ 버튼으로 복원'),
    ('tab-log', '기록 탭에서도 바 유지'),
    ('edit-closed', '수정 중 나가기'),
    ('after-save', '저장 후 바 없음'),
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
draw.text((pad, 14), 'Workout resume bar  (iPhone 13 / Pixel 5, touch)', fill=(230,230,230), font=font)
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
outp = os.path.join(OUT, 'composite-workout-resume.png')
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

      // 1) fill + hardware back → banner, no auto leftover modal? back closes modal
      await openFreshModal(page);
      await fillPartialWorkout(page, '벤치프레스', 60, 8);
      await page.evaluate(() => { history.back(); });
      let st = await waitFor(page, async () => {
        const s = await uiState(page);
        return (!s.modal && s.bar && s.hasDraft) ? s : null;
      }) || await uiState(page);
      const backOk = !st.modal && st.hasDraft && st.bar && st.barText.includes('이어하기') && st.badge;
      r.checks.push({ name: 'back keeps draft and shows resume bar', ok: backOk, state: st });
      if (!backOk) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-back-closed.png`) });

      await page.locator('#workoutResumeBar').tap();
      st = await waitFor(page, async () => {
        const s = await uiState(page);
        return (s.modal && String(s.name).includes('벤치')) ? s : null;
      }) || await uiState(page);
      const barResume = st.modal && String(st.name).includes('벤치') && st.weight === '60' && !st.bar && st.saveLabel.includes('운동 저장');
      r.checks.push({ name: 'resume bar reopens exact draft', ok: barResume, state: st });
      if (!barResume) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-back-resumed.png`) });

      // 2) backdrop tap
      await page.evaluate(() => {
        const el = document.getElementById('modalOverlay');
        if (el && typeof closeModalOnOverlay === 'function') closeModalOnOverlay({ target: el });
      });
      st = await waitFor(page, async () => {
        const s = await uiState(page);
        return (!s.modal && s.bar && s.hasDraft) ? s : null;
      }) || await uiState(page);
      const backdropOk = !st.modal && st.bar && st.hasDraft && String(st.draftName).includes('벤치');
      r.checks.push({ name: 'backdrop keeps draft and shows resume bar', ok: backdropOk, state: st });
      if (!backdropOk) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-backdrop-closed.png`) });

      // + FAB reopens
      await page.locator('nav .nav-item.fab').tap();
      st = await waitFor(page, async () => {
        const s = await uiState(page);
        return (s.modal && String(s.name).includes('벤치')) ? s : null;
      }) || await uiState(page);
      await closePickerIfOpen(page);
      st = await uiState(page);
      const fabOk = st.modal && String(st.name).includes('벤치') && st.reps === '8';
      r.checks.push({ name: 'FAB reopens the same draft', ok: fabOk, state: st });
      if (!fabOk) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-fab-resumed.png`) });

      // 3) close then switch to log — banner persists
      await page.evaluate(() => { if (typeof closeModal === 'function') closeModal(); });
      await sleep(200);
      await page.evaluate(() => { if (typeof switchView === 'function') switchView('log'); });
      await sleep(300);
      st = await uiState(page);
      const tabOk = !st.modal && st.bar && st.view === 'view-log' && st.hasDraft;
      r.checks.push({ name: 'resume bar stays on log tab', ok: tabOk, state: st });
      if (!tabOk) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-tab-log.png`) });

      // 4) edit flow: discard current? we'll confirm and start edit, or resume then discard then edit.
      // First discard the in-progress new draft so we can edit the seeded workout cleanly,
      // then change a weight, close, resume, and confirm original saved workout is unchanged.
      await page.evaluate(() => { if (typeof switchView === 'function') switchView('home'); });
      await page.locator('#workoutResumeBar').tap();
      await page.waitForSelector('#modalOverlay.show', { timeout: 4000 });
      await page.locator('#cancelDraftBtn').tap();
      await page.waitForSelector('#workoutDraftConfirm.show', { timeout: 4000 });
      await page.locator('#workoutDraftConfirm .wd-confirm-drop').tap();
      await sleep(400);
      // 작성 취소는 빈 모달을 다시 열 수 있으므로, 초안만 지워졌는지 본 뒤 모달을 닫고 수정으로 간다.
      st = await uiState(page);
      r.checks.push({ name: 'explicit discard clears draft', ok: !st.hasDraft && !st.bar, state: st });
      if (st.hasDraft || st.bar) failed += 1;
      await closePickerIfOpen(page);
      await page.evaluate(() => {
        if (typeof closeModal === 'function') closeModal({ discard: true, skipFlush: true });
      });
      await sleep(200);

      const opened = await page.evaluate(() => {
        if (typeof switchView === 'function') switchView('log', { keepModal: true });
        const workouts = (typeof loadWorkouts === 'function') ? loadWorkouts() : [];
        const idx = workouts.findIndex((w) => w && !w.inProgress);
        if (typeof openEditModal === 'function' && idx >= 0) openEditModal(idx);
        const modal = document.getElementById('modalOverlay');
        return { idx, count: workouts.length, shown: !!(modal && modal.classList.contains('show')) };
      });
      r.editOpen = opened;
      st = await waitFor(page, async () => {
        const s = await uiState(page);
        return s.modal ? s : null;
      }, 6000) || await uiState(page);
      if (!st.modal) {
        await page.screenshot({ path: path.join(OUT, `${dev.name}-edit-open-fail.png`) });
        r.checks.push({ name: 'open edit modal', ok: false, state: st, opened });
        failed += 1;
        r.errors = errors.slice(0, 12);
        await ctx.close();
        continue;
      }
      await closePickerIfOpen(page);
      const weightInput = page.locator('#exerciseRows .set-weight').first();
      await weightInput.tap();
      await weightInput.fill('99');
      await sleep(500);
      await page.evaluate(() => {
        if (typeof WorkoutDraft !== 'undefined') WorkoutDraft.flush();
        if (typeof closeModal === 'function') closeModal();
      });
      st = await waitFor(page, async () => {
        const s = await uiState(page);
        return (!s.modal && s.bar && s.hasDraft) ? s : null;
      }) || await uiState(page);
      const editClosed = !st.modal && st.bar && st.barText.includes('수정 중') && st.firstSavedName.includes('벤치');
      r.checks.push({ name: 'edit close keeps draft, original saved row unchanged', ok: editClosed, state: st });
      if (!editClosed) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-edit-closed.png`) });

      await page.locator('#workoutResumeBar').tap();
      st = await waitFor(page, async () => {
        const s = await uiState(page);
        return (s.modal && s.weight === '99') ? s : null;
      }) || await uiState(page);
      const editResume = st.modal && st.weight === '99' && st.saveLabel.includes('수정 완료');
      r.checks.push({ name: 'resume bar restores in-progress edit', ok: editResume, state: st });
      if (!editResume) failed += 1;

      // 5) save (수정 완료) clears banner
      await page.locator('#saveBtn').tap();
      await sleep(400);
      await hideCelebrate(page);
      st = await uiState(page);
      const savedOk = !st.modal && !st.hasDraft && !st.bar;
      r.checks.push({ name: 'save/edit complete clears resume bar', ok: savedOk, state: st });
      if (!savedOk) failed += 1;
      await page.screenshot({ path: path.join(OUT, `${dev.name}-after-save.png`) });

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
