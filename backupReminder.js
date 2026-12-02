// ============================================================
// RECOVR - 백업 파일 저장 알림 (독립 모듈)
// 자동 파일 백업이 없는 환경(iPhone Safari/홈 화면 앱, 연결 안 한 브라우저 등)에서
// 기록은 이 기기에만 저장돼요. 그래서 홈 화면 위쪽에 부드러운 안내 카드를 띄워
// 기존 [내보내기]로 백업 파일을 저장하도록 권해요.
//
// 언제 보이나: 운동 3회 이상 기록 + (마지막 백업 뒤 새 운동 5회 이상 또는 7일 이상 지남)
// 안 보이는 경우: 자동 파일 백업이 연결돼 있을 때 / 운동 작성 창이 열려 있을 때 / '나중에'를 누른 직후
// '나중에'는 3일 → 7일 → 14일 → 30일로 점점 길게 쉬어요.
// ============================================================

const BackupReminder = (() => {
  const STATE_KEY = 'recovr_backup_reminder_v1';
  const HOST_ID = 'backupReminderHost';
  const STYLE_ID = 'backup-reminder-styles';
  const MIN_WORKOUTS = 3;
  const COUNT_THRESHOLD = 5;
  const DAYS_THRESHOLD = 7;
  const SNOOZE_DAYS = [3, 7, 14, 30];
  const DAY_MS = 24 * 60 * 60 * 1000;

  function nowMs() { return Date.now(); }

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      const st = raw ? JSON.parse(raw) : null;
      return st && typeof st === 'object' ? st : {};
    } catch (_) { return {}; }
  }

  function saveState(st) {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(st)); } catch (_) { /* 알림 상태 저장 실패는 무시 */ }
  }

  function completedCount() {
    try {
      return (typeof loadWorkouts === 'function' ? loadWorkouts() : []).filter((w) => w && !w.inProgress).length;
    } catch (_) { return 0; }
  }

  /** 자동 파일 백업이 연결돼 있으면(예: Android Chrome) 알림이 필요 없다. */
  function autoBackupActive() {
    try {
      // 백업 모듈은 늦게 불러올 수 있다. 아직 없으면 '연결됨' 표시(localStorage)만 믿는다.
      if (typeof BackupWriter === 'undefined' && typeof LazyScripts !== 'undefined') {
        return localStorage.getItem('recovr_backup_linked') === 'true';
      }
      const supported = typeof BackupWriter !== 'undefined' && BackupWriter.supportsAutoFileBackup && BackupWriter.supportsAutoFileBackup();
      return !!supported && localStorage.getItem('recovr_backup_linked') === 'true';
    } catch (_) { return false; }
  }

  /** 지금 알림을 보여야 하는지 계산 (순수 계산 — 화면은 건드리지 않음) */
  function evaluate(at) {
    const t = at || nowMs();
    const st = loadState();
    const n = completedCount();
    const out = { show: false, count: n, newCount: 0, daysSince: null, state: st };
    if (autoBackupActive()) return out;
    if (n < MIN_WORKOUTS) return out;
    const sinceAt = st.lastExportAt || st.firstSeenAt || t;
    const sinceCount = st.lastExportAt ? (st.lastExportCount || 0) : 0;
    out.newCount = Math.max(0, n - sinceCount);
    out.daysSince = st.lastExportAt ? Math.floor((t - st.lastExportAt) / DAY_MS) : null;
    if (st.snoozeUntil && st.snoozeUntil > t) return out;
    if (out.newCount <= 0) return out;
    const days = (t - sinceAt) / DAY_MS;
    out.show = out.newCount >= COUNT_THRESHOLD || days >= DAYS_THRESHOLD;
    return out;
  }

  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${HOST_ID}:empty{display:none}
      #${HOST_ID} .br-card{margin:0 0 12px;padding:14px;border-radius:16px;background:var(--card,#1a1a24);border:1px solid rgba(0,229,255,.32)}
      #${HOST_ID} .br-title{font-size:14px;font-weight:800;color:var(--text,#e8e8f0);margin-bottom:4px}
      #${HOST_ID} .br-sub{font-size:12.5px;color:var(--cyan,#00e5ff);font-weight:600;margin-bottom:6px}
      #${HOST_ID} .br-hint{font-size:12px;line-height:1.5;color:#b4b4c8;margin-bottom:12px}
      #${HOST_ID} .br-actions{display:flex;gap:8px}
      #${HOST_ID} .br-btn{flex:1;min-height:44px;border-radius:12px;border:1px solid var(--border,#2a2a3a);background:transparent;color:var(--text,#e8e8f0);font-size:13.5px;font-weight:700;font-family:inherit}
      #${HOST_ID} .br-btn.primary{background:var(--cyan,#00e5ff);border-color:var(--cyan,#00e5ff);color:#04222a}
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function lastBackupText(info) {
    const st = info.state;
    if (!st.lastExportAt) return `아직 백업한 적이 없어요 · 운동 ${info.count}회 기록 중`;
    const d = info.daysSince;
    const when = d <= 0 ? '오늘' : `${d}일 전`;
    return `마지막 백업 ${when} · 그 뒤 운동 ${info.newCount}회 기록`;
  }

  function render() {
    if (typeof document === 'undefined') return false;
    const host = document.getElementById(HOST_ID);
    if (!host) return false;
    updateSettingsInfo();
    // 이미 떠 있으면 다시 그리지 않음(버튼 누르는 중 깜빡임 방지)
    let modalOpen = false;
    try { modalOpen = typeof isModalOpen === 'function' && !!isModalOpen(); } catch (_) { /* ignore */ }
    const info = evaluate();
    // 처음 평가한 시점을 기록(백업한 적 없는 사용자의 7일 기준점). 운동이 MIN_WORKOUTS 이상이 된 때부터 센다.
    if (!info.state.firstSeenAt && !info.state.lastExportAt && info.count >= MIN_WORKOUTS && !autoBackupActive()) {
      info.state = { ...info.state, firstSeenAt: nowMs() };
      saveState(info.state);
    }
    if (!info.show || modalOpen) {
      host.innerHTML = '';
      return false;
    }
    ensureStyles();
    host.innerHTML = `
      <div class="br-card" role="region" aria-label="백업 안내">
        <div class="br-title">💾 백업 파일을 저장해 둘까요?</div>
        <div class="br-sub">${lastBackupText(info)}</div>
        <div class="br-hint">기록은 이 폰에만 저장돼요. 파일로 내보내 두면 폰을 바꾸거나 앱이 지워져도 복구할 수 있어요.</div>
        <div class="br-actions">
          <button type="button" class="br-btn primary" data-br="export">지금 내보내기</button>
          <button type="button" class="br-btn" data-br="later">나중에</button>
        </div>
      </div>`;
    host.onclick = (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-br]') : null;
      if (!btn) return;
      if (btn.getAttribute('data-br') === 'later') dismiss();
      else exportNow();
    };
    return true;
  }

  function dismiss() {
    const st = loadState();
    const count = (st.dismissCount || 0) + 1;
    const days = SNOOZE_DAYS[Math.min(count - 1, SNOOZE_DAYS.length - 1)];
    saveState({ ...st, dismissCount: count, snoozeUntil: nowMs() + days * DAY_MS, firstSeenAt: st.firstSeenAt || nowMs() });
    const host = document.getElementById(HOST_ID);
    if (host) host.innerHTML = '';
  }

  async function exportNow() {
    let ok = false;
    try {
      ok = typeof exportData === 'function' ? await exportData() !== false : false;
    } catch (_) { ok = false; }
    if (ok) {
      const host = document.getElementById(HOST_ID);
      if (host) host.innerHTML = '';
    }
    return ok;
  }

  /** 내보내기가 끝났을 때 호출 — 기준점을 지금으로 옮기고 쉬는 기간을 초기화 */
  function markExported() {
    const st = loadState();
    saveState({ ...st, lastExportAt: nowMs(), lastExportCount: completedCount(), snoozeUntil: 0, dismissCount: 0, firstSeenAt: st.firstSeenAt || nowMs() });
    updateSettingsInfo();
  }

  function updateSettingsInfo() {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('lastBackupInfo');
    if (!el) return;
    const st = loadState();
    if (!st.lastExportAt) { el.textContent = 'JSON 파일로 백업 · 아직 내보낸 적 없음'; return; }
    const d = Math.floor((nowMs() - st.lastExportAt) / DAY_MS);
    el.textContent = `JSON 파일로 백업 · 마지막 ${d <= 0 ? '오늘' : d + '일 전'}`;
  }

  return {
    STATE_KEY, HOST_ID, MIN_WORKOUTS, COUNT_THRESHOLD, DAYS_THRESHOLD, SNOOZE_DAYS,
    evaluate, render, dismiss, exportNow, markExported, updateSettingsInfo, loadState,
  };
})();

if (typeof window !== 'undefined') window.BackupReminder = BackupReminder;
if (typeof module !== 'undefined' && module.exports) module.exports = BackupReminder;
