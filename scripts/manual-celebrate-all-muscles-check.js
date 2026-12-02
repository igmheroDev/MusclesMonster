#!/usr/bin/env node
'use strict';
/**
 * 운동 완료 축하 영상 — 전체 부위 오버레이 크로스체크
 *   PW_PATH=<playwright 경로> CHROME=/usr/bin/google-chrome OUT=<폴더> node scripts/manual-celebrate-all-muscles-check.js [rootDir]
 * - iPhone 13(390) / Pixel 5(412), touch on
 * - 5가지 장면: 1부위, 4부위 혼합, 10+부위, 근력+유산소, 유산소만
 * - reduced-motion 포스터 경로
 * - 합성 이미지는 OUT/composite-celebrate-all-muscles.png
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/celebrate-all-muscles';
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');
fs.mkdirSync(OUT, { recursive: true });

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

const CASES = [
  {
    name: 'one',
    label: '1부위',
    pick: {
      scene: 'chest', label: '가슴', pct: 2.8, source: 'growth',
      workoutCount: 12,
      items: [{ scene: 'chest', label: '가슴', pct: 2.8, text: '가슴 +2.8%', color: '#b8ff3d', kind: 'growth' }],
      stats: { volume: 2560, sets: 8, durationMin: 42, cardioMinutes: 0, calories: 0, workoutCount: 12 },
    },
  },
  {
    name: 'four',
    label: '4부위 혼합',
    pick: {
      scene: 'chest', label: '가슴', pct: 2.8, source: 'growth',
      workoutCount: 12,
      items: [
        { scene: 'chest', label: '가슴', pct: 2.8, text: '가슴 +2.8%', color: '#b8ff3d', kind: 'growth' },
        { scene: 'biceps', label: '이두', pct: 1.2, text: '이두 +1.2%', color: '#1aa88a', kind: 'growth' },
        { scene: 'triceps', label: '삼두', text: '삼두 자극', color: '#1aa88a', kind: 'stimulus' },
        { scene: 'shoulder', label: '어깨', pct: 0.8, text: '어깨 +0.8%', color: '#1aa88a', kind: 'growth' },
      ],
      stats: { volume: 4120, sets: 16, durationMin: 50, cardioMinutes: 0, calories: 0, workoutCount: 12 },
    },
  },
  {
    name: 'many',
    label: '10+부위',
    pick: (() => {
      const labels = {
        chest: '가슴', shoulder: '어깨', biceps: '이두', triceps: '삼두', forearms: '전완',
        lats: '광배', traps: '승모근', lower_back: '기립근', abs: '복근', obliques: '복사근',
        quads: '대퇴사두', adductors: '내전근', glutes: '둔근', hamstrings: '햄스트링', calves: '종아리',
      };
      const order = Object.keys(labels);
      const items = order.map((scene, i) => (i === 0
        ? { scene, label: labels[scene], pct: 2.1, text: `${labels[scene]} +2.1%`, color: '#b8ff3d', kind: 'growth' }
        : { scene, label: labels[scene], text: `${labels[scene]} ${i === 1 ? '+1.2%' : '자극'}`, color: '#1aa88a', kind: i === 1 ? 'growth' : 'stimulus', pct: i === 1 ? 1.2 : null }));
      items.push({ scene: 'cardio', label: '유산소', minutes: 15, text: '유산소 15분', color: '#1aa88a', kind: 'cardio' });
      return {
        scene: 'chest', label: '가슴', pct: 2.1, source: 'growth', workoutCount: 93,
        items,
        stats: { volume: 7378, sets: 27, durationMin: 70, cardioMinutes: 15, calories: 0, workoutCount: 93 },
      };
    })(),
  },
  {
    name: 'mixed',
    label: '근력+유산소',
    pick: {
      scene: 'chest', label: '가슴', pct: 2.8, source: 'growth',
      workoutCount: 20,
      items: [
        { scene: 'chest', label: '가슴', pct: 2.8, text: '가슴 +2.8%', color: '#b8ff3d', kind: 'growth' },
        { scene: 'biceps', label: '이두', pct: 1.2, text: '이두 +1.2%', color: '#1aa88a', kind: 'growth' },
        { scene: 'triceps', label: '삼두', text: '삼두 자극', color: '#1aa88a', kind: 'stimulus' },
        { scene: 'cardio', label: '유산소', minutes: 30, text: '유산소 30분', color: '#1aa88a', kind: 'cardio' },
      ],
      stats: { volume: 5120, sets: 18, durationMin: 65, cardioMinutes: 30, calories: 337, workoutCount: 20 },
    },
  },
  {
    name: 'cardio',
    label: '유산소만',
    pick: {
      scene: 'cardio', label: '유산소', minutes: 30, pct: null, source: 'cardio',
      workoutCount: 8,
      items: [{ scene: 'cardio', label: '유산소', minutes: 30, text: '유산소 30분', color: '#1aa88a', kind: 'cardio' }],
      stats: { volume: 0, sets: 0, durationMin: 30, cardioMinutes: 30, calories: 220, workoutCount: 8 },
    },
  },
];

async function newPage(browser, base, dev, extra) {
  const ctx = await browser.newContext({
    ...devices[dev.device], ...(dev.viewport ? { viewport: dev.viewport } : {}), hasTouch: true, isMobile: true,
    serviceWorkers: 'block',
    reducedMotion: extra && extra.reduced ? 'reduce' : 'no-preference',
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark',
  });
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base + '/index.html', { waitUntil: 'load' });
  await sleep(800);
  return { ctx, page, errors };
}

async function state(page) {
  return page.evaluate(() => {
    const o = document.getElementById('wcvOverlay');
    if (!o) return { open: false };
    const v = o.querySelector('video');
    const t = o.querySelector('.wcv-text');
    const chips = [...o.querySelectorAll('.wcv-chip')].map((el) => el.textContent.trim());
    const stats = [...o.querySelectorAll('.wcv-stat')].map((el) => ({
      label: (el.querySelector('.wcv-stat-label span') || {}).textContent || '',
      value: (el.querySelector('.wcv-stat-val') || {}).textContent || '',
      unit: (el.querySelector('.wcv-stat-unit') || {}).textContent || '',
    }));
    const panel = o.querySelector('.wcv-panel');
    const chipsEl = o.querySelector('.wcv-chips');
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) };
    };
    return {
      open: true,
      scene: o.dataset.scene,
      currentTime: v ? v.currentTime : null,
      paused: v ? v.paused : null,
      videoHidden: v ? v.hidden : null,
      muted: v ? v.muted : null,
      textShown: !!(t && t.classList.contains('show')),
      headline: (o.querySelector('.wcv-headline') || {}).innerText || '',
      highlight: (o.querySelector('.wcv-highlight') || {}).textContent || '',
      chips,
      stats,
      more: chips.filter((c) => c.startsWith('+')).join(''),
      posterMode: o.classList.contains('wcv-poster-mode'),
      reduced: o.classList.contains('wcv-reduced'),
      okVisible: !o.querySelector('.wcv-ok').hidden,
      confetti: o.querySelectorAll('.wcv-confetti-piece').length,
      panel: box(panel),
      chipsBox: box(chipsEl),
      viewport: { w: window.innerWidth, h: window.innerHeight },
    };
  });
}

function checksFor(caseName, st, dev) {
  const out = [];
  const ok = (name, cond, detail) => out.push({ name, ok: !!cond, detail: detail || null });
  ok('open', st.open);
  ok('text shown', st.textShown, st.headline);
  ok('panel left', st.panel && st.panel.x <= 24, st.panel);
  ok('panel narrow', st.panel && st.panel.w <= Math.ceil(st.viewport.w * 0.6) + 2, st.panel);
  ok('panel not covering right third', st.panel && st.panel.right < st.viewport.w * 0.72, st.panel);
  if (st.chipsBox) {
    ok('chips left', st.chipsBox.x <= 24, st.chipsBox);
    ok('chips above bottom', st.chipsBox.bottom <= st.viewport.h - 8, st.chipsBox);
    ok('chips not covering face band', st.chipsBox.y > st.viewport.h * 0.62, st.chipsBox);
    ok('chips stay in width', st.chipsBox.right <= st.viewport.w - 8, st.chipsBox);
  }
  if (caseName === 'one') {
    ok('headline count', st.headline.includes('12번째') && st.headline.includes('완료했어요'));
    ok('highlight', st.highlight === '가슴 +2.8%');
    ok('no chips', st.chips.length === 0);
    ok('stats volume/sets/time', st.stats.map((s) => s.label).join(',') === '볼륨,세트,운동 시간');
  }
  if (caseName === 'four') {
    ok('chips 3 others', st.chips.join(',') === '이두 +1.2%,삼두 자극,어깨 +0.8%', st.chips);
    ok('no top dup', !st.chips.includes('가슴 +2.8%'));
  }
  if (caseName === 'many') {
    ok('headline 93', st.headline.includes('93번째'));
    ok('capped chips', st.chips.length === 12 && st.more, st.chips);
  }
  if (caseName === 'mixed') {
    ok('cardio chip', st.chips.includes('유산소 30분'), st.chips);
    ok('calories stat', st.stats.some((s) => s.label === '칼로리' && s.unit === 'kcal'), st.stats);
  }
  if (caseName === 'cardio') {
    ok('cardio highlight', st.highlight === '유산소 30분');
    ok('no muscle chips', st.chips.length === 0);
    ok('cardio stats', st.stats.some((s) => s.label === '유산소') && st.stats.some((s) => s.label === '칼로리'), st.stats);
  }
  if (caseName === 'reduced') {
    ok('poster mode', st.posterMode && st.videoHidden && st.okVisible);
    ok('reduced class', st.reduced);
    ok('no confetti', st.confetti === 0);
    ok('text visible', st.textShown && st.headline && st.highlight);
  }
  ok('viewport', dev.name === 'iPhone13' ? st.viewport.w === 390 : st.viewport.w === 412, st.viewport);
  return out;
}

function makeComposite() {
  const py = `
from PIL import Image, ImageDraw, ImageFont
import os
OUT = ${JSON.stringify(OUT)}
cases = ${JSON.stringify(CASES.map((c) => [c.name, c.label]).concat([['reduced', 'reduced-motion']]))}
devs = [('iPhone13', 'iPhone 13 · 390'), ('Pixel5', 'Pixel 5 · 412')]
cols, rows = 2, len(cases)
thumb_w, thumb_h = 280, 606
pad, header, gutter = 16, 48, 28
W = pad * 2 + cols * thumb_w + gutter
H = pad + header + rows * (thumb_h + 36) + 8
img = Image.new('RGB', (W, H), (12, 12, 16))
draw = ImageDraw.Draw(img)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/sand-box/google/Gothic A1/GothicA1-Bold.ttf', 16)
    small = ImageFont.truetype('/usr/share/fonts/truetype/sand-box/google/Gothic A1/GothicA1-Medium.ttf', 13)
except Exception:
    try:
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 16)
        small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
    except Exception:
        font = ImageFont.load_default()
        small = font
draw.text((pad, 14), 'Celebrate overlay — all muscles  (iPhone 13 / Pixel 5)', fill=(230,230,230), font=font)
for c, (name, label) in enumerate(cases):
    for r, (dev, dlabel) in enumerate(devs):
        fn = os.path.join(OUT, f'{dev}-{name}.png')
        x = pad + r * (thumb_w + gutter)
        y = header + c * (thumb_h + 36)
        draw.text((x, y - 20), f'{dlabel}  ·  {label}', fill=(180,180,190), font=small)
        if os.path.exists(fn):
            im = Image.open(fn).convert('RGB')
            im.thumbnail((thumb_w, thumb_h))
            # letterbox if needed
            canvas = Image.new('RGB', (thumb_w, thumb_h), (0,0,0))
            ox = (thumb_w - im.size[0]) // 2
            oy = (thumb_h - im.size[1]) // 2
            canvas.paste(im, (ox, oy))
            img.paste(canvas, (x, y))
        else:
            draw.rectangle([x, y, x+thumb_w, y+thumb_h], outline=(80,80,90))
            draw.text((x+12, y+12), 'missing', fill=(200,80,80), font=small)
outp = os.path.join(OUT, 'composite-celebrate-all-muscles.png')
img.save(outp, quality=90)
print(outp)
`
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
  const report = { root: ROOT, devices: {}, failed: 0 };
  const devs = [
    { name: 'iPhone13', device: 'iPhone 13' },
    { name: 'Pixel5', device: 'Pixel 5', viewport: { width: 412, height: 869 } },
  ];
  try {
    for (const dev of devs) {
      const r = (report.devices[dev.name] = { cases: {}, checks: [] });
      const { ctx, page, errors } = await newPage(browser, base, dev);
      r.viewport = page.viewportSize();

      for (const c of CASES) {
        await page.evaluate((pick) => WorkoutCelebrateVideo.show(pick, { force: true }), c.pick);
        await sleep(5500);
        const st = await state(page);
        const shot = path.join(OUT, `${dev.name}-${c.name}.png`);
        await page.screenshot({ path: shot });
        const checks = checksFor(c.name, st, dev);
        r.cases[c.name] = { state: st, shot, checks };
        r.checks.push(...checks.map((x) => ({ case: c.name, ...x })));
        await page.evaluate(() => WorkoutCelebrateVideo.hide());
        await sleep(200);
      }

      // reduced-motion: 4부위 혼합을 포스터로
      await ctx.close();
      const rm = await newPage(browser, base, dev, { reduced: true });
      await rm.page.evaluate((pick) => WorkoutCelebrateVideo.show(pick, { force: true, reducedMotion: true }), CASES[1].pick);
      await sleep(700);
      const st = await state(rm.page);
      const shot = path.join(OUT, `${dev.name}-reduced.png`);
      await rm.page.screenshot({ path: shot });
      const checks = checksFor('reduced', st, dev);
      r.cases.reduced = { state: st, shot, checks };
      r.checks.push(...checks.map((x) => ({ case: 'reduced', ...x })));
      r.errors = errors.concat(rm.errors).slice(0, 12);
      await rm.ctx.close();
    }
  } finally {
    report.composite = makeComposite();
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    const bad = Object.values(report.devices).flatMap((d) => d.checks || []).filter((c) => !c.ok);
    report.failed = bad.length;
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ out: OUT, failed: bad.length, composite: report.composite, bad }, null, 2));
    server.close();
    await browser.close();
    if (bad.length) process.exit(1);
  }
})().catch((e) => { console.error(e); process.exit(1); });
