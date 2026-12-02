// ============================================================
// RECOVR - 저장 실패 알림 (독립 모듈)
// localStorage 저장이 실패하면(저장 공간 가득 참 / 사생활 보호 모드 등)
// 기록이 조용히 사라지지 않도록 화면 위쪽에 빨간 안내를 띄웁니다.
//   - 안내에는 [백업 내보내기] 버튼이 있어 바로 파일로 저장할 수 있어요.
//   - [닫기]를 누르면 60초 동안은 같은 안내를 다시 띄우지 않아요(자동 저장이 계속 실패해도 시끄럽지 않게).
//   - 다시 저장에 성공하면 안내는 저절로 사라져요.
// ============================================================

const StorageGuard = (() => {
  const BANNER_ID = 'storageFailBanner';
  const STYLE_ID = 'storage-guard-styles';
  const REPEAT_QUIET_MS = 60 * 1000;

  let failing = false;
  let failureCount = 0;
  let dismissedAt = 0;
  let lastKind = null;

  function classify(err) {
    const name = err && err.name ? String(err.name) : '';
    const code = err && err.code;
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014) return 'quota';
    if (name === 'SecurityError' || code === 18) return 'blocked';
    return 'unknown';
  }

  function messageFor(kind, what) {
    const subject = what || '방금 기록';
    let reason;
    if (kind === 'quota') reason = '기기 저장 공간이 가득 차서';
    else if (kind === 'blocked') reason = '이 브라우저에서 저장이 막혀 있어서(사생활 보호 모드일 수 있어요)';
    else reason = '저장 중 문제가 생겨서';
    return `⚠️ ${reason} ${subject}을(를) 저장하지 못했어요. 지금 [백업 내보내기]로 파일을 저장해 두세요.`;
  }

  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${BANNER_ID}{position:fixed;left:10px;right:10px;top:calc(env(safe-area-inset-top, 0px) + 8px);z-index:10300;display:none;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 14px;border-radius:14px;background:rgba(60,12,24,.97);border:1px solid rgba(255,59,92,.7);color:#ffe9ee;font-size:13px;line-height:1.45;box-shadow:0 8px 28px rgba(0,0,0,.5)}
      #${BANNER_ID}.show{display:flex}
      #${BANNER_ID} .sg-msg{flex:1 1 100%;font-weight:600}
      #${BANNER_ID} .sg-btn{flex:1 1 auto;min-height:40px;border-radius:10px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff;font-size:13px;font-weight:700;font-family:inherit;padding:8px 12px}
      #${BANNER_ID} .sg-btn.primary{background:#ff3b5c;border-color:#ff3b5c}
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function ensureBanner() {
    if (typeof document === 'undefined' || !document.body) return null;
    let el = document.getElementById(BANNER_ID);
    if (el) return el;
    ensureStyles();
    el = document.createElement('div');
    el.id = BANNER_ID;
    el.setAttribute('role', 'alert');
    el.setAttribute('aria-live', 'assertive');
    el.innerHTML = '<div class="sg-msg"></div>'
      + '<button type="button" class="sg-btn primary" data-sg="export">백업 내보내기</button>'
      + '<button type="button" class="sg-btn" data-sg="close">닫기</button>';
    el.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-sg]') : null;
      if (!btn) return;
      if (btn.getAttribute('data-sg') === 'close') {
        dismissedAt = Date.now();
        hide();
      } else if (typeof exportData === 'function') {
        try { exportData(); } catch (_) { /* ignore */ }
      }
    });
    document.body.appendChild(el);
    return el;
  }

  function hide() {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(BANNER_ID);
    if (el) el.classList.remove('show');
  }

  function show(message) {
    const el = ensureBanner();
    if (!el) return false;
    const msg = el.querySelector('.sg-msg');
    if (msg) msg.textContent = message;
    el.classList.add('show');
    return true;
  }

  /** 저장 실패를 알린다. 닫기 직후 60초 안의 반복 실패는 조용히 넘긴다. */
  function reportFailure(err, opts) {
    failing = true;
    failureCount += 1;
    lastKind = classify(err);
    try { console.warn('[RECOVR] 저장 실패:', lastKind, err && err.message ? err.message : err); } catch (_) { /* ignore */ }
    if (dismissedAt && Date.now() - dismissedAt < REPEAT_QUIET_MS) return;
    show(messageFor(lastKind, opts && opts.what));
  }

  /** localStorage.setItem 대신 쓴다. 성공하면 true, 실패하면 안내를 띄우고 false. */
  function setItem(key, value, opts) {
    try {
      localStorage.setItem(key, value);
    } catch (err) {
      reportFailure(err, opts);
      return false;
    }
    if (failing) {
      failing = false;
      hide();
    }
    return true;
  }

  return {
    BANNER_ID,
    REPEAT_QUIET_MS,
    setItem,
    reportFailure,
    classify,
    messageFor,
    hide,
    isFailing: () => failing,
    getFailureCount: () => failureCount,
    getLastKind: () => lastKind,
  };
})();

if (typeof window !== 'undefined') window.StorageGuard = StorageGuard;
if (typeof module !== 'undefined' && module.exports) module.exports = StorageGuard;
