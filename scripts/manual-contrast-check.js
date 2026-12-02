/**
 * item 7 크로스체크 — 회색 글자 대비(WCAG AA) / 화면 스크린샷 / axe / 콘솔 오류 (수동 실행용)
 *   PW_PATH=<playwright-core> OUT=<폴더> LABEL=before|after node scripts/manual-contrast-check.js [rootDir]
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');

const ROOT = path.resolve(process.argv[2] || process.cwd());
const LABEL = process.env.LABEL || 'after';
const OUT = process.env.OUT || `/workspace/mm-crosscheck-shots/item7-contrast/${LABEL}`;
fs.mkdirSync(OUT, { recursive: true });
const AXE = '/tmp/axe-pkg/node_modules/axe-core/axe.min.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const seed = [20, 17, 14, 11, 8, 5, 2].map((d, i) => ({ date: daysAgo(d), startTime: '19:00', duration: 60, type: 'upper', fatigue: 3, exercises: [{ name: i % 2 ? '벤치 프레스' : '랫 풀다운', weight: 50 + i, reps: 8, sets: 3, setDetails: [1, 2, 3].map(() => ({ weight: 50 + i, reps: 8, completed: true })) }], createdAt: new Date(Date.now() - d * 864e5).toISOString() }));
const NOISE = /fonts\.(googleapis|gstatic)|ERR_INTERNET_DISCONNECTED|Failed to load resource: net::ERR_FAILED/;

function startServer() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/plain' };
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
      fs.readFile(path.join(ROOT, p), (e, data) => {
        if (e) { res.writeHead(404); res.end('x'); return; }
        res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(data);
      });
    });
    s.listen(0, '127.0.0.1', () => resolve({ s, base: `http://127.0.0.1:${s.address().port}` }));
  });
}

const SCAN_JS = () => {
  function parseColor(str) {
    if (!str || str === 'transparent' || str === 'rgba(0, 0, 0, 0)') return null;
    const m = str.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([0-9.]+))?/);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : Number(m[4]);
    if (a <= 0) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }
  function blend(fg, bg) {
    if (!fg) return bg;
    if (fg.a >= 1 || !bg) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
    const a = fg.a;
    return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
  }
  function lum(c) {
    const f = (v) => { v = v / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function contrast(a, b) {
    const L1 = lum(a), L2 = lum(b);
    const hi = Math.max(L1, L2), lo = Math.min(L1, L2);
    return (hi + 0.05) / (lo + 0.05);
  }
  function effectiveBg(el) {
    let cur = el;
    let acc = null;
    while (cur && cur !== document.documentElement) {
      const cs = getComputedStyle(cur);
      const bg = parseColor(cs.backgroundColor);
      if (bg) acc = acc ? blend(acc, { r: bg.r, g: bg.g, b: bg.b, a: 1 }) : { r: bg.r, g: bg.g, b: bg.b, a: bg.a };
      if (acc && acc.a >= 0.99) return acc;
      cur = cur.parentElement;
    }
    const bodyBg = parseColor(getComputedStyle(document.body).backgroundColor) || { r: 10, g: 10, b: 15, a: 1 };
    return acc ? blend(acc, bodyBg) : bodyBg;
  }
  function isLarge(cs) {
    const px = parseFloat(cs.fontSize) || 0;
    const bold = parseInt(cs.fontWeight, 10) >= 700;
    return px >= 24 || (bold && px >= 18.66);
  }
  const spots = [];
  const all = document.querySelectorAll('body *');
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    // only elements that directly contain visible text
    let text = '';
    for (const n of el.childNodes) {
      if (n.nodeType === 3) text += n.textContent;
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const color = parseColor(cs.color);
    if (!color) continue;
    const bg = effectiveBg(el);
    const fg = color.a < 1 ? blend(color, bg) : color;
    const ratio = contrast(fg, bg);
    const large = isLarge(cs);
    const need = large ? 3 : 4.5;
    if (ratio + 1e-6 < need) {
      spots.push({
        text: text.slice(0, 40),
        selector: (el.id ? '#' + el.id : el.className ? '.' + String(el.className).toString().trim().split(/\s+/)[0] : el.tagName.toLowerCase()),
        tag: el.tagName.toLowerCase(),
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        color: cs.color,
        bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
        ratio: Math.round(ratio * 100) / 100,
        need,
        large,
      });
    }
  }
  const vars = {};
  const rs = getComputedStyle(document.body);
  for (const k of ['--bg', '--surface', '--card', '--card-hover', '--text', '--muted', '--muted2']) vars[k] = rs.getPropertyValue(k).trim();
  return { spots, vars, typoLeft: document.body.innerText.includes('전체 데이터보내기'), typoFixed: document.body.innerText.includes('전체 데이터 내보내기') };
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const { s, base } = await startServer();
  const axeSrc = fs.readFileSync(AXE, 'utf8');
  const report = { label: LABEL, root: ROOT, devices: {} };
  const devs = [{ n: 'iPhone13', d: 'iPhone 13' }, { n: 'Pixel5', d: 'Pixel 5', vp: { width: 412, height: 869 } }];
  try {
    for (const dev of devs) {
      const ctx = await browser.newContext({ ...devices[dev.d], ...(dev.vp ? { viewport: dev.vp } : {}), hasTouch: true, isMobile: true, acceptDownloads: true, serviceWorkers: 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark' });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e));
      page.on('console', (m) => { if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text()); });
      await page.addInitScript((w) => {
        if (!localStorage.getItem('__s')) {
          localStorage.setItem('recovr_workouts_v1', JSON.stringify(w));
          localStorage.setItem('recovr_backup_reminder_v1', JSON.stringify({ firstSeenAt: Date.now(), snoozeUntil: Date.now() + 30 * 864e5 }));
          localStorage.setItem('__s', '1');
        }
      }, seed);
      await page.goto(base + '/index.html', { waitUntil: 'load' });
      await sleep(2000);
      await page.addScriptTag({ content: axeSrc });

      const runAxe = async () => page.evaluate(async () => {
        const res = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
        const contrast = res.violations.filter((v) => v.id === 'color-contrast' || v.id === 'color-contrast-enhanced');
        const other = res.violations.filter((v) => v.id !== 'color-contrast' && v.id !== 'color-contrast-enhanced');
        const pack = (vs) => vs.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, samples: v.nodes.slice(0, 8).map((n) => ({ html: n.html.slice(0, 120), fail: (n.failureSummary || '').slice(0, 180) })) }));
        const contrastNodes = contrast.reduce((a, v) => a + v.nodes.length, 0);
        return { contrastNodes, contrast: pack(contrast), otherNodes: other.reduce((a, v) => a + v.nodes.length, 0), other: pack(other) };
      });

      const views = {};
      const go = async (name, fn) => {
        await fn();
        await sleep(700);
        await page.screenshot({ path: path.join(OUT, `${dev.n}-${name}.png`) });
        const scan = await page.evaluate(SCAN_JS);
        const axe = await runAxe();
        views[name] = { spots: scan.spots.length, axeContrast: axe.contrastNodes, axeOther: axe.otherNodes, vars: scan.vars, typoLeft: scan.typoLeft, typoFixed: scan.typoFixed, axe, samples: scan.spots.slice(0, 25) };
      };

      await go('home', async () => {});
      await go('record', async () => {
        await page.tap('.nav-item.fab');
        await sleep(900);
        if (!(await page.$('#exPickerOverlay.show'))) {
          const btn = await page.$('.pick-exercise-top-btn');
          if (btn) { await btn.tap(); await sleep(500); }
        }
      });
      // close picker if open so the record form is visible
      await page.evaluate(() => { const o = document.getElementById('exPickerOverlay'); if (o) o.classList.remove('show'); });
      await page.screenshot({ path: path.join(OUT, `${dev.n}-record.png`) });
      await go('log', async () => {
        await page.evaluate(() => { try { closeModal({ force: true }); } catch (_) {} try { switchView('log'); } catch (_) {} });
      });
      await go('stats', async () => { await page.evaluate(() => switchView('stats')); });
      await go('settings', async () => { await page.evaluate(() => switchView('settings')); });

      // light theme home + settings (대비가 더 낮았음)
      await page.evaluate(() => { document.body.classList.add('light'); });
      await page.evaluate(() => switchView('home'));
      await sleep(800);
      await page.screenshot({ path: path.join(OUT, `${dev.n}-home-light.png`) });
      const lightHome = await page.evaluate(SCAN_JS);
      const lightHomeAxe = await runAxe();
      await page.evaluate(() => switchView('settings'));
      await sleep(600);
      await page.screenshot({ path: path.join(OUT, `${dev.n}-settings-light.png`) });
      const lightSettings = await page.evaluate(SCAN_JS);
      const lightSettingsAxe = await runAxe();
      views['home-light'] = { spots: lightHome.spots.length, axeContrast: lightHomeAxe.contrastNodes, axeOther: lightHomeAxe.otherNodes, vars: lightHome.vars, samples: lightHome.spots.slice(0, 15), axe: lightHomeAxe };
      views['settings-light'] = { spots: lightSettings.spots.length, axeContrast: lightSettingsAxe.contrastNodes, axeOther: lightSettingsAxe.otherNodes, vars: lightSettings.vars, typoFixed: lightSettings.typoFixed, typoLeft: lightSettings.typoLeft, samples: lightSettings.spots.slice(0, 15), axe: lightSettingsAxe };

      report.devices[dev.n] = { errors, views };
      await ctx.close();
    }
  } finally {
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    await browser.close(); s.close();
  }
  // summary
  for (const [dev, d] of Object.entries(report.devices)) {
    console.log('==', LABEL, dev, 'errors', d.errors.length, d.errors[0] || '');
    for (const [vn, v] of Object.entries(d.views)) {
      console.log(`  ${vn}: spots=${v.spots} axeContrast=${v.axeContrast} axeOther=${v.axeOther} muted=${v.vars && v.vars['--muted']}`);
    }
  }
  console.log('wrote', path.join(OUT, 'report.json'));
})().catch((e) => { console.error(e); process.exit(1); });
