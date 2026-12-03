// ============================================================
// RECOVR - 필요할 때 불러오는 스크립트 로더 (빌드 없이 동작)
// 처음 화면에 꼭 필요하지 않은 코드(축하 화면, 실시간 바디맵, 기록 상세, 백업)를
// 첫 화면이 그려진 뒤(한가할 때) 또는 처음 쓰려는 순간에 불러온다.
// 파일은 서비스워커가 미리 받아 두므로 오프라인에서도 똑같이 동작한다.
// ============================================================

const LazyScripts = (() => {
  // 같은 그룹 안에서는 적은 순서대로 실행된다. (async=false → 순서 보장)
  const GROUPS = {
    quick: ['prTrendDetail.js', 'listQuickActions.js', 'cardioListQuickActions.js', 'trendChartQuickActions.js'],
    fx: ['hypeFx.js', 'workoutCelebrateVideo.js', 'workoutSparkleFinale.js', 'workoutCompleteMap.js'],
    live: ['bodyMapLive.js'],
    backup: ['backupStorage.js', 'backupWriter.js', 'backupReconnect.js', 'backupOnComplete.js'],
  };
  const IDLE_ORDER = ['quick', 'fx', 'live', 'backup'];
  const IDLE_TIMEOUT_MS = 2500;
  const IDLE_FALLBACK_MS = 900;

  const pending = {};   // group -> Promise<boolean>
  const done = {};      // group -> true
  const hooks = {};     // group -> [fn]
  let idleScheduled = false;
  let idleStarted = false;

  function hasDom() {
    return typeof document !== 'undefined' && document.head && typeof document.createElement === 'function';
  }

  function loadScript(src) {
    return new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = false; // 동적 스크립트도 넣은 순서대로 실행
      s.onload = () => resolve(true);
      s.onerror = () => { try { s.remove(); } catch (_) { /* ignore */ } resolve(false); };
      document.head.appendChild(s);
    });
  }

  function runHooks(group) {
    (hooks[group] || []).slice().forEach((fn) => {
      try { fn(); } catch (e) { console.warn('[RECOVR] 지연 로드 후처리 실패:', group, e); }
    });
  }

  /** 그룹의 스크립트를 불러온다. 이미 불러왔거나 불러오는 중이면 같은 Promise를 돌려준다. */
  function ensure(group) {
    const files = GROUPS[group];
    if (!files || !hasDom()) return Promise.resolve(false);
    if (done[group]) return Promise.resolve(true);
    if (pending[group]) return pending[group];
    pending[group] = Promise.all(files.map(loadScript)).then((results) => {
      const ok = results.every(Boolean);
      if (ok) {
        done[group] = true;
        runHooks(group);
      }
      pending[group] = null; // 실패하면 다음에 다시 시도
      return ok;
    });
    return pending[group];
  }

  /** 그룹을 다 불러온 뒤 실행할 일을 등록한다. 이미 불러왔다면 바로 실행한다. */
  function onLoaded(group, fn) {
    (hooks[group] = hooks[group] || []).push(fn);
    if (done[group]) {
      try { fn(); } catch (e) { console.warn('[RECOVR] 지연 로드 후처리 실패:', group, e); }
    }
  }

  function isLoaded(group) { return !!done[group]; }

  /** 아직 안 불러온 그룹을 차례로 모두 불러온다. */
  function loadAll() {
    idleStarted = true;
    return IDLE_ORDER.reduce((chain, g) => chain.then(() => ensure(g)), Promise.resolve());
  }

  function whenIdle(fn) {
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(fn, { timeout: IDLE_TIMEOUT_MS });
    } else {
      setTimeout(fn, IDLE_FALLBACK_MS);
    }
  }

  /**
   * 첫 화면이 다 그려진(load) 뒤 한가할 때 불러온다.
   * 그 전에 사용자가 화면을 처음 건드리면(터치/키보드) 바로 시작한다.
   */
  function scheduleIdle() {
    if (idleScheduled || !hasDom()) return;
    idleScheduled = true;
    const start = () => { if (!idleStarted) loadAll(); };
    const onFirstInput = () => {
      ['pointerdown', 'keydown', 'touchstart'].forEach((t) => document.removeEventListener(t, onFirstInput, true));
      start();
    };
    ['pointerdown', 'keydown', 'touchstart'].forEach((t) => document.addEventListener(t, onFirstInput, { capture: true, passive: true }));
    const arm = () => whenIdle(start);
    if (document.readyState === 'complete') arm();
    else window.addEventListener('load', arm, { once: true });
  }

  return { GROUPS, IDLE_ORDER, ensure, onLoaded, isLoaded, loadAll, scheduleIdle };
})();

if (typeof window !== 'undefined') window.LazyScripts = LazyScripts;
if (typeof module !== 'undefined' && module.exports) module.exports = LazyScripts;
