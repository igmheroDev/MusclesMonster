/**
 * item 6 크로스체크 — 나중에 불러오는 스크립트(lazyLoader) 동작 / 주요 흐름 / 오프라인 / 콘솔 오류 (수동 실행용)
 *   PW_PATH=<playwright-core> OUT=<폴더> node scripts/manual-lazy-check.js [rootDir]
 */
const fs = require('fs'); const path = require('path'); const http = require('http');
const { chromium, devices } = require(process.env.PW_PATH || 'playwright');
const ROOT = path.resolve(process.argv[2] || process.cwd());
const OUT = process.env.OUT || '/workspace/mm-crosscheck-shots/item6-lazy';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LAZY_FILES = ['prTrendDetail.js', 'listQuickActions.js', 'cardioListQuickActions.js', 'trendChartQuickActions.js', 'hypeFx.js', 'workoutCelebrateVideo.js', 'workoutCompleteMap.js', 'bodyMapLive.js', 'backupStorage.js', 'backupWriter.js', 'backupReconnect.js', 'backupOnComplete.js'];
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const seed = [20, 17, 14, 11, 8, 5, 2].map((d, i) => ({ date: daysAgo(d), startTime: '19:00', duration: 60, type: 'upper', fatigue: 3, exercises: [{ name: i % 2 ? '벤치 프레스' : '랫 풀다운', weight: 50 + i, reps: 8, sets: 3, setDetails: [1, 2, 3].map(() => ({ weight: 50 + i, reps: 8, completed: true })) }], createdAt: new Date(Date.now() - d * 864e5).toISOString() }));
function startServer() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/plain' };
  return new Promise((resolve) => { const s = http.createServer((req, res) => { let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, data) => { if (e) { res.writeHead(404); res.end('x'); return; } res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(data); }); });
    s.listen(0, '127.0.0.1', () => resolve({ s, base: `http://127.0.0.1:${s.address().port}` })); });
}
const NOISE = /fonts\.(googleapis|gstatic)|ERR_INTERNET_DISCONNECTED|Failed to load resource: net::ERR_FAILED/;

async function recordSave(page, name) {
  await page.tap('.nav-item.fab'); await sleep(900);
  if (!(await page.$('#exPickerOverlay.show'))) { await page.tap('.pick-exercise-top-btn'); await sleep(600); }
  await page.fill('#exPickerSearch', name); await sleep(250);
  await page.tap('.ex-picker-item'); await sleep(500);
  let set0 = (await page.$$('#exerciseRows .exercise-row-wrap:last-child .set-row'))[0];
  if (!set0) { await (await page.$('#exerciseRows .exercise-row-wrap:last-child .add-set-btn')).tap(); await sleep(200); set0 = (await page.$$('#exerciseRows .exercise-row-wrap:last-child .set-row'))[0]; }
  await (await set0.$('.set-weight')).fill('60'); await (await set0.$('.set-reps')).fill('8'); await (await set0.$('.set-check')).tap(); await sleep(400);
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const { s, base } = await startServer();
  const report = {};
  const devs = [{ n: 'iPhone13', d: 'iPhone 13' }, { n: 'Pixel5', d: 'Pixel 5', vp: { width: 412, height: 869 } }];
  const results = [];
  const check = (dev, name, ok, extra) => { results.push({ dev, name, ok: !!ok, extra }); if (!ok) console.error('FAIL', dev, name, extra || ''); };
  try {
    for (const dev of devs) {
      const mk = async (opts = {}) => {
        const ctx = await browser.newContext({ ...devices[dev.d], ...(dev.vp ? { viewport: dev.vp } : {}), hasTouch: true, isMobile: true, acceptDownloads: true, serviceWorkers: opts.sw ? 'allow' : 'block', locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark' });
        const page = await ctx.newPage(); const errors = []; const reqs = []; const dialogs = [];
        page.on('pageerror', (e) => errors.push('pageerror: ' + e)); page.on('console', (m) => { if (m.type() === 'error' && !NOISE.test(m.text()) && !/status of 504/.test(m.text())) errors.push(m.text()); });
        page.on('request', (r) => reqs.push({ f: r.url().split('/').pop().split('?')[0], t: Date.now() })); page.on('response', (r) => { if (r.status() === 504) errors.push('504 ' + r.url() + (/fonts\.(googleapis|gstatic)|\.mp4/.test(r.url()) ? ' (구글 폰트·미리받지 않은 영상: 오프라인 정상)' : '')); }); page.on('dialog', async (d) => { dialogs.push(d.message()); await d.accept(); });
        await page.addInitScript((w) => { if (!localStorage.getItem('__s')) { localStorage.setItem('recovr_workouts_v1', JSON.stringify(w)); localStorage.setItem('__s', '1'); } if (window.__noIdle) { window.requestIdleCallback = () => 0; } }, seed);
        return { ctx, page, errors, reqs, dialogs };
      };
      const shot = (page, n) => page.screenshot({ path: path.join(OUT, `${dev.n}-${n}.png`) });
      const loaded = (page) => page.evaluate(() => Object.fromEntries(Object.keys(LazyScripts.GROUPS).map((g) => [g, LazyScripts.isLoaded(g)])));

      // A. 시작 시 / 한가할 때 로드
      {
        const { ctx, page, errors, reqs, dialogs } = await mk();
        let loadAt = 0; page.on('load', () => { loadAt = Date.now(); });
        await page.goto(base + '/index.html', { waitUntil: 'load' });
        const lazyAtLoad = LAZY_FILES.filter((f) => reqs.some((r) => r.f === f && r.t <= loadAt + 5));
        await sleep(300);
        const early = await loaded(page);
        await sleep(5000);
        const late = await loaded(page);
        check(dev.n, 'A1 시작 때는 나중 로드 파일을 받지 않음(load 이전 요청 0개)', lazyAtLoad.length === 0, lazyAtLoad.join(','));
        check(dev.n, 'A2 한가할 때 4개 그룹 모두 로드', Object.values(late).every(Boolean), JSON.stringify({ early, late }));
        // B. 홈
        const home = await page.evaluate(() => ({ pct: document.getElementById('overallPct').textContent, hbmd: !!document.querySelector('.hbmd-open-btn'), canvasOrPoster: !!document.querySelector('#view-home canvas, #view-home img') }));
        check(dev.n, 'B1 홈 렌더(회복도, 3D/포스터, 자세히 보기)', /%/.test(home.pct) && home.hbmd && home.canvasOrPoster, JSON.stringify(home));
        await shot(page, '1-home');
        // C. 운동 기록 → 저장 → 축하 화면 (+Android 자동 백업 모의 쓰기)
        await page.evaluate(() => { window.__writes = []; backupRootHandle = { kind: 'file', name: 'recovr_backup.json', queryPermission: async () => 'granted', requestPermission: async () => 'granted', createWritable: async () => ({ write: async (d) => { window.__writes.push(String(d)); }, close: async () => {}, abort: async () => {} }), getFile: async () => ({ size: 0, text: async () => '' }) }; });
        await recordSave(page, '친업');
        const live = await page.evaluate(() => !!document.getElementById('bodyMapLiveHost'));
        check(dev.n, 'C1 기록 중 실시간 바디맵(늦게 로드된 bodyMapLive) 표시', live);
        await shot(page, '2-record-live-map');
        await page.tap('#saveBtn'); await sleep(1800);
        const celeb = await page.evaluate(() => ({ wcm: !!document.querySelector('#wcmOverlay.show'), wcv: !!document.querySelector('#wcvOverlay.show'), saved: loadWorkouts().filter((w) => !w.inProgress).length }));
        check(dev.n, 'C2 저장 후 축하 화면(운동 완료 맵/영상) 표시 + 기록 +1', (celeb.wcm || celeb.wcv) && celeb.saved === 8, JSON.stringify(celeb));
        await shot(page, '3-celebrate');
        const back = await page.evaluate(() => (window.__writes || []).length);
        check(dev.n, dev.n === 'Pixel5' ? 'C3 Android 자동 백업 파일 쓰기 동작' : 'C3 iPhone은 자동 백업 쓰기 없음(정상)', dev.n === 'Pixel5' ? back > 0 : back === 0, 'writes=' + back);
        // 축하 화면 닫기
        for (const sel of ['#wcmOverlay .wcm-primary', '#wcvOverlay .wcv-close', '#wcvOverlay']) { const el = await page.$(sel); if (el && await el.isVisible()) { await el.tap().catch(() => {}); await sleep(500); } }
        await page.evaluate(() => { try { WorkoutCompleteMap.hide(); } catch (_) {} try { WorkoutCelebrateVideo.hide(); } catch (_) {} });
        // E. 기록/통계 + 빠른 보기
        await page.tap('.nav-item[data-view="log"]'); await sleep(900);
        const log = await page.evaluate(() => ({ items: document.querySelectorAll('#view-log .log-item, #view-log .workout-item, #logList > *').length }));
        check(dev.n, 'E1 기록 탭 목록 표시', log.items > 0, JSON.stringify(log));
        await shot(page, '5-log');
        await page.tap('.nav-item[data-view="stats"]'); await sleep(1200);
        const pr = await page.evaluate(() => ({ cards: document.querySelectorAll('#prList .muscle-card[role="button"]').length }));
        check(dev.n, 'E2 통계 PR 카드가 눌러볼 수 있게 강화됨(listQuickActions)', pr.cards > 0, JSON.stringify(pr));
        if (pr.cards) { await page.tap('#prList .muscle-card[role="button"]'); await sleep(900); }
        const prOpen = await page.evaluate(() => !!document.querySelector('#prTrendOverlay.show'));
        check(dev.n, 'E3 PR 카드 탭 → 추이 상세 열림(prTrendDetail)', prOpen);
        await shot(page, '6-pr-trend');
        await page.evaluate(() => { try { PrTrendDetail.close(); } catch (_) {} });
        // F. 설정 + 내보내기
        await page.tap('.nav-item[data-view="settings"]'); await sleep(900);
        const st = await page.evaluate(() => document.getElementById('backupStatus').textContent);
        check(dev.n, 'F1 설정: 백업 상태 문구 표시', st && st.length > 0, st);
        await shot(page, '7-settings');
        const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => exportData())]);
        const exported = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
        check(dev.n, 'F2 내보내기 파일에 운동 기록 포함', (exported.workouts || []).length >= 7, 'workouts=' + (exported.workouts || []).length);
        // D. 이어하기
        await recordSave(page, '스쿼트');
        await page.evaluate(() => switchView('home')); await sleep(900);
        const resume = await page.evaluate(() => !!document.querySelector('#workoutResumeBar.show'));
        check(dev.n, 'D1 작성 중 → 홈: 이어하기 바 표시', resume);
        await shot(page, '4-resume-bar');
        await page.tap('#workoutResumeBar'); await sleep(900);
        const resumed = await page.evaluate(() => ({ open: document.getElementById('modalOverlay').classList.contains('show'), names: [...document.querySelectorAll('#exerciseRows .ex-name')].map((i) => i.value) }));
        check(dev.n, 'D2 이어하기 탭 → 작성 창에 스쿼트 복원', resumed.open && resumed.names.some((n) => n.includes('스쿼트')), JSON.stringify(resumed));
        check(dev.n, 'Z 콘솔 오류 없음 (A~F)', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }
      // G. 한가할 때 로드가 없어도(첫 터치 전) 필요한 순간에 불러오는지
      {
        const { ctx, page, errors } = await mk();
        await page.addInitScript(() => { window.__noIdle = true; window.requestIdleCallback = () => 0; });
        await page.goto(base + '/index.html', { waitUntil: 'load' }); await sleep(2500);
        const before = await loaded(page);
        await page.evaluate(() => switchView('settings')); await sleep(1500);
        const afterSettings = await loaded(page);
        const status = await page.evaluate(() => document.getElementById('backupStatus').textContent);
        await page.evaluate(() => switchView('stats')); await sleep(1500);
        const afterStats = await loaded(page);
        await page.evaluate(() => switchView('home')); await page.evaluate(() => openModal()); await sleep(1500);
        const afterModal = await loaded(page);
        check(dev.n, 'G1 아무것도 안 눌렀을 땐 그룹이 안 불러와짐(기준)', Object.values(before).every((v) => !v), JSON.stringify(before));
        check(dev.n, 'G2 설정 탭 열면 backup 그룹 로드 + 상태 갱신', afterSettings.backup && /연결|지원|미지원/.test(status), JSON.stringify(afterSettings) + status);
        check(dev.n, 'G3 통계 탭 열면 quick 그룹 로드', afterStats.quick, JSON.stringify(afterStats));
        check(dev.n, 'G4 기록 창을 열면 fx·live 그룹 로드', afterModal.fx && afterModal.live, JSON.stringify(afterModal));
        check(dev.n, 'Z 콘솔 오류 없음 (G)', errors.length === 0, errors.join(' | '));
        await ctx.close();
      }
      // H. 오프라인 (서비스워커 켬)
      {
        const { ctx, page, errors, reqs } = await mk({ sw: true });
        await page.goto(base + '/index.html', { waitUntil: 'load' });
        await page.evaluate(() => navigator.serviceWorker.ready).catch(() => {}); await sleep(1500);
        let cached = false;
        for (let i = 0; i < 60 && !cached; i++) { cached = await page.evaluate(async () => { const keys = await caches.keys(); for (const k of keys) { const c = await caches.open(k); if ((await c.match('./lazyLoader.js')) && (await c.match('./bodyMapLive.js')) && (await c.match('./backupWriter.js')) && (await c.match('./workoutCelebrateVideo.js'))) return true; } return false; }).catch(() => false); if (!cached) await sleep(500); }
        check(dev.n, 'H1 서비스워커가 지연 로드 파일을 미리 저장함', cached);
        await sleep(2000);
        await ctx.setOffline(true);
        await page.reload({ waitUntil: 'load' }); await sleep(5000);
        const off = await loaded(page);
        check(dev.n, 'H2 오프라인 새로고침 후 4개 그룹 모두 로드', Object.values(off).every(Boolean), JSON.stringify(off));
        await recordSave(page, '풀업'); 
        const liveOff = await page.evaluate(() => !!document.getElementById('bodyMapLiveHost'));
        await page.tap('#saveBtn'); await sleep(1800);
        const offCeleb = await page.evaluate(() => ({ celeb: !!document.querySelector('#wcmOverlay.show, #wcvOverlay.show'), saved: loadWorkouts().filter((w) => !w.inProgress).length }));
        check(dev.n, 'H3 오프라인: 기록 저장 + 실시간 바디맵 + 축하 화면', liveOff && offCeleb.celeb && offCeleb.saved === 8, JSON.stringify({ liveOff, offCeleb }));
        await shot(page, '8-offline-celebrate');
        await page.evaluate(() => { try { WorkoutCompleteMap.hide(); } catch (_) {} try { WorkoutCelebrateVideo.hide(); } catch (_) {} });
        await page.evaluate(() => switchView('settings')); await sleep(600);
        const [dl2] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => exportData())]);
        check(dev.n, 'H4 오프라인: 설정 > 내보내기 동작', !!(await dl2.path()));
        const realErr = errors.filter((e) => !/\(구글 폰트/.test(e));
        check(dev.n, 'Z 콘솔 오류 없음 (H 오프라인, 구글 폰트 504 제외)', realErr.length === 0, realErr.join(' | '));
        report[dev.n + '_offline_504'] = errors.filter((e) => /\(구글 폰트/.test(e)).length;
        await ctx.close();
      }
    }
  } finally {
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
    await browser.close(); s.close();
  }
  const bad = results.filter((r) => !r.ok);
  console.log(`${results.length - bad.length}/${results.length} passed`); bad.forEach((b) => console.log('FAIL', b.dev, b.name, b.extra || ''));
  process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
