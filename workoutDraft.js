// ============================================================
// RECOVR - 작성 중 운동 초안 자동 저장 (독립 모듈)
// 입력할 때마다(디바운스) · 앱이 백그라운드로 가거나(숨김/pagehide/freeze)
// 꺼질 때 localStorage에 저장해, 다음에 열면 모달을 그대로 복원합니다.
// ============================================================

const WorkoutDraft = (() => {
  const STORAGE_KEY = 'recovr_workout_draft_v2';
  const LEGACY_KEY = 'recovr_draft_v1';
  const DEBOUNCE_MS = 400;
  const AUTO_RESTORE_MS = 6 * 60 * 60 * 1000;
  const TOAST_MSG = '작성 중이던 운동을 불러왔어요';
  const STYLE_ID = 'workout-draft-styles';
  const BANNER_ID = 'workoutDraftBanner';
  const CONFIRM_ID = 'workoutDraftConfirm';
  const RESUME_BAR_ID = 'workoutResumeBar';
  const FAB_BADGE_ID = 'workoutResumeFabBadge';
  const BODY_CLASS = 'has-workout-resume';

  let initialized = false;
  let listenersAttached = false;
  let saveTimer = null;
  let persistRequested = false;
  let restoreDone = false;
  let sessionStartedAt = null;
  let suppressingSave = false;
  let resumeTickId = null;

  function now() {
    return Date.now();
  }

  function safeParse(raw) {
    try {
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function storage() {
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (_) { /* private mode */ }
    return null;
  }

  function requestPersist() {
    if (persistRequested) return persistRequested;
    persistRequested = true;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(() => {});
      }
    } catch (_) { /* ignore */ }
    return persistRequested;
  }

  function hasContent(draft) {
    if (!draft || typeof draft !== 'object') return false;
    const exercises = draft.exercises || [];
    if (exercises.some((ex) => ex && String(ex.name || '').trim())) return true;
    if (draft.notes && String(draft.notes).trim()) return true;
    if (draft.durationLive && draft.durationLive.startedAt) return true;
    return false;
  }

  function isFresh(draft, at) {
    if (!draft) return false;
    const ts = new Date(draft.savedAt || draft.updatedAt || draft.createdAt || 0).getTime();
    if (!Number.isFinite(ts) || ts <= 0) return false;
    return (at || now()) - ts <= AUTO_RESTORE_MS;
  }

  function elapsedSeconds(startedAt, baseSeconds, at) {
    const start = Number(startedAt) || 0;
    const base = Number(baseSeconds) || 0;
    if (!start) return Math.max(0, Math.floor(base));
    const t = at || now();
    return Math.max(0, Math.floor(base + (t - start) / 1000));
  }

  function elapsedWorkoutMinutes(startedAt, at) {
    const start = Number(startedAt) || 0;
    if (!start) return null;
    return Math.max(1, Math.round(((at || now()) - start) / 60000));
  }

  function formatElapsedClock(startedAt, at) {
    const sec = Math.max(0, elapsedSeconds(startedAt, 0, at));
    const mm = Math.floor(sec / 60);
    const ss = String(sec % 60).padStart(2, '0');
    return mm + ':' + ss;
  }

  function namedExerciseCount(draft) {
    return (draft && draft.exercises ? draft.exercises : []).filter((ex) => ex && String(ex.name || '').trim()).length;
  }

  function isEditDraft(draft) {
    if (!draft) return false;
    const idx = draft.editingIndex;
    return idx === 0 || (typeof idx === 'number' && idx > 0);
  }

  function resumeLabel(draft, at) {
    const n = namedExerciseCount(draft);
    const start = (draft && (draft.sessionStartedAt || new Date(draft.savedAt || 0).getTime())) || 0;
    const clock = formatElapsedClock(start, at);
    const verb = isEditDraft(draft) ? '수정 중인 운동 이어하기' : '기록 중인 운동 이어하기';
    return verb + ' · ' + n + '개 운동 · 경과 ' + clock;
  }

  function selectedTypeFromDom() {
    if (typeof document === 'undefined') return 'upper';
    const btn = document.querySelector('.type-toggle .type-btn.selected[data-type]');
    return (btn && btn.dataset && btn.dataset.type) || (typeof selectedType !== 'undefined' ? selectedType : 'upper');
  }

  function selectedFatigueFromDom() {
    if (typeof document === 'undefined') return 3;
    const btn = document.querySelector('.fatigue-btn.selected');
    const val = btn && btn.dataset ? parseInt(btn.dataset.val, 10) : NaN;
    if (Number.isFinite(val)) return val;
    return (typeof selectedFatigue !== 'undefined') ? selectedFatigue : 3;
  }

  function isModalOpen() {
    if (typeof document === 'undefined') return false;
    return !!document.getElementById('modalOverlay')?.classList.contains('show');
  }

  function isPickerOpen() {
    if (typeof document === 'undefined') return false;
    const el = document.getElementById('exPickerOverlay');
    if (!el) return false;
    return el.classList.contains('show') || el.classList.contains('visible') || el.style.display === 'flex';
  }

  function getActiveView() {
    if (typeof document === 'undefined') return 'home';
    const el = document.querySelector('.view.active');
    if (!el || !el.id) return 'home';
    return el.id.replace(/^view-/, '') || 'home';
  }

  function markSessionStart(ts) {
    sessionStartedAt = ts || now();
    return sessionStartedAt;
  }

  function getSessionStartedAt() {
    return sessionStartedAt;
  }

  function collect() {
    const draft = {
      v: 2,
      date: '',
      startTime: '',
      duration: 0,
      type: selectedTypeFromDom(),
      fatigue: selectedFatigueFromDom(),
      exercises: [],
      notes: '',
      sessionId: (typeof activeSessionId !== 'undefined') ? activeSessionId : null,
      editingIndex: (typeof editingIndex !== 'undefined') ? editingIndex : null,
      sessionStartedAt: sessionStartedAt,
      durationLive: null,
      rest: null,
      view: getActiveView(),
      modalOpen: isModalOpen(),
      pickerOpen: isPickerOpen(),
      modalScroll: 0,
      savedAt: new Date(now()).toISOString(),
    };

    if (typeof document !== 'undefined') {
      const modalEl = document.querySelector('#modalOverlay .modal');
      if (modalEl) draft.modalScroll = modalEl.scrollTop || 0;
      const dateEl = document.getElementById('workoutDate');
      const timeEl = document.getElementById('workoutTime');
      const durEl = document.getElementById('workoutDuration');
      const notesEl = document.getElementById('workoutNotes');
      if (dateEl) draft.date = dateEl.value || '';
      if (timeEl) draft.startTime = timeEl.value || '';
      if (durEl) draft.duration = parseInt(durEl.value, 10) || 0;
      if (notesEl) draft.notes = notesEl.value || '';
    }

    if (typeof extractExercisesFromForm === 'function') {
      try { draft.exercises = extractExercisesFromForm() || []; } catch (_) { draft.exercises = []; }
    }

    if (typeof DurationTimer !== 'undefined' && typeof DurationTimer.getResumeState === 'function') {
      try { draft.durationLive = DurationTimer.getResumeState(); } catch (_) { draft.durationLive = null; }
    }

    if (typeof RestTimer !== 'undefined' && typeof RestTimer.getResumeState === 'function') {
      try { draft.rest = RestTimer.getResumeState(); } catch (_) { draft.rest = null; }
    }

    if (!draft.sessionStartedAt) draft.sessionStartedAt = sessionStartedAt;
    return draft;
  }

  function write(draft) {
    const store = storage();
    if (!store) return null;
    const next = { ...(draft || {}), v: 2, savedAt: new Date(now()).toISOString() };
    try {
      const json = JSON.stringify(next);
      if (typeof StorageGuard !== 'undefined' && store === (typeof localStorage !== 'undefined' ? localStorage : null)) {
        // 저장 실패 시(공간 부족 등) 화면에 안내를 띄우고 null 반환
        if (!StorageGuard.setItem(STORAGE_KEY, json, { what: '작성 중인 운동' })) return null;
      } else {
        store.setItem(STORAGE_KEY, json);
      }
      try { store.removeItem(LEGACY_KEY); } catch (_) { /* ignore */ }
      requestPersist();
      return next;
    } catch (_) {
      return null;
    }
  }

  /**
   * 백업 파일의 draft(작성 중 운동)를 복원한다. 내보내기/가져오기에 포함되는 값.
   * - 이 기기에 더 최근의 작성 중 초안이 있으면 덮어쓰지 않는다.
   * - 가져온 직후 작성 창이 불쑥 열리지 않도록 modalOpen=false 로 저장해 하단 '이어하기' 바로만 보여 준다.
   * - 저장 시각은 가져온 시각으로 갱신(오래된 백업이어도 6시간 안에는 이어할 수 있게).
   * @returns {'restored'|'skipped-newer-local'|'empty'|'failed'}
   */
  function importFromBackup(raw, opts) {
    const imported = normalizeImported(raw, 'backup');
    if (!imported || !hasContent(imported)) return 'empty';
    const local = load();
    if (local && hasContent(local)) {
      const lt = new Date(local.savedAt || 0).getTime() || 0;
      const it = new Date(imported.savedAt || 0).getTime() || 0;
      if (lt > it) return 'skipped-newer-local';
    }
    const len = opts && Number.isFinite(opts.workoutsLength) ? opts.workoutsLength : null;
    if (imported.editingIndex != null && len != null && !(imported.editingIndex >= 0 && imported.editingIndex < len)) {
      imported.editingIndex = null;
    }
    imported.modalOpen = false;
    delete imported.source;
    const written = write(imported);
    if (!written) return 'failed';
    try { syncResumeUi(); } catch (_) { /* ignore */ }
    return 'restored';
  }

  function load() {
    const store = storage();
    if (!store) return null;
    return safeParse(store.getItem(STORAGE_KEY));
  }

  function loadLegacy() {
    const store = storage();
    if (!store) return null;
    return safeParse(store.getItem(LEGACY_KEY));
  }

  function normalizeImported(raw, source) {
    if (!raw || typeof raw !== 'object') return null;
    return {
      v: 2,
      date: raw.date || '',
      startTime: raw.startTime || '',
      duration: raw.duration || 0,
      type: raw.type || 'upper',
      fatigue: raw.fatigue || 3,
      exercises: raw.exercises || [],
      notes: raw.notes || '',
      sessionId: raw.sessionId || null,
      editingIndex: (raw.editingIndex === 0 || raw.editingIndex) ? raw.editingIndex : null,
      sessionStartedAt: raw.sessionStartedAt || null,
      durationLive: raw.durationLive || null,
      rest: raw.rest || null,
      view: raw.view || 'home',
      modalOpen: raw.modalOpen === true,
      pickerOpen: !!raw.pickerOpen,
      modalScroll: raw.modalScroll || 0,
      savedAt: raw.savedAt || raw.updatedAt || raw.createdAt || new Date(now()).toISOString(),
      source: source || raw.source || 'draft',
    };
  }

  function loadAny() {
    const draft = normalizeImported(load(), 'draft');
    if (draft && hasContent(draft) && isFresh(draft)) return draft;

    const legacy = normalizeImported(loadLegacy(), 'legacy');
    if (legacy && hasContent(legacy) && isFresh(legacy)) return legacy;

    if (typeof findInProgressWorkout === 'function') {
      try {
        const w = findInProgressWorkout();
        const imported = normalizeImported(w, 'inProgress');
        if (imported && hasContent(imported) && isFresh(imported)) {
          imported.modalOpen = true;
          return imported;
        }
      } catch (_) { /* ignore */ }
    }
    return null;
  }

  function clear() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    sessionStartedAt = null;
    const store = storage();
    if (store) {
      try { store.removeItem(STORAGE_KEY); } catch (_) { /* ignore */ }
      try { store.removeItem(LEGACY_KEY); } catch (_) { /* ignore */ }
    }
    // 초안 키와 진행 중 백업 기록을 함께 지운 뒤에만 이어하기 바를 갱신한다.
    clearInProgressRecord();
    hideBanner();
    hideConfirm();
    syncResumeUi();
  }

  function clearInProgressRecord(sessionId) {
    if (typeof loadWorkouts !== 'function' || typeof saveWorkouts !== 'function') return;
    try {
      const workouts = loadWorkouts();
      const next = workouts.filter((w) => !w || !w.inProgress);
      if (next.length !== workouts.length) saveWorkouts(next);
    } catch (_) { /* ignore */ }
  }

  function flush() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (suppressingSave) return null;
    if (!isModalOpen() && typeof document !== 'undefined') return load();
    const draft = collect();
    if (!hasContent(draft)) return null;
    if (typeof showDraftIndicator === 'function') {
      try { showDraftIndicator(); } catch (_) { /* ignore */ }
    }
    return write(draft);
  }

  function save(immediate) {
    if (suppressingSave) return;
    if (typeof document !== 'undefined' && !isModalOpen()) return;
    if (immediate) {
      flush();
      return;
    }
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flush();
    }, DEBOUNCE_MS);
  }

  function ensureStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${BANNER_ID}{display:none;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px;padding:10px 12px;border-radius:12px;background:rgba(26,168,138,.16);border:1px solid rgba(26,168,138,.4);color:var(--text,#e8f0ea);font-size:12.5px;line-height:1.4}
      #${BANNER_ID}.show{display:flex}
      #${BANNER_ID} .wd-banner-msg{flex:1;font-weight:600}
      #${BANNER_ID} .wd-banner-new{flex:0 0 auto;background:transparent;border:1px solid rgba(184,255,61,.55);color:#b8ff3d;border-radius:999px;padding:6px 10px;font-size:11.5px;font-weight:700;font-family:inherit}
      #${CONFIRM_ID}{display:none;position:fixed;inset:0;z-index:10100;background:rgba(0,0,0,.55);align-items:flex-end;justify-content:center;padding:18px}
      #${CONFIRM_ID}.show{display:flex}
      #${CONFIRM_ID} .wd-confirm-card{width:100%;max-width:420px;background:var(--card,#1a1f1d);color:var(--text,#e8f0ea);border-radius:18px 18px 12px 12px;padding:20px 16px 16px}
      #${CONFIRM_ID} .wd-confirm-title{font-size:16px;font-weight:800;margin-bottom:6px}
      #${CONFIRM_ID} .wd-confirm-sub{font-size:12.5px;color:var(--muted,#9aa59e);margin-bottom:16px;line-height:1.5}
      #${CONFIRM_ID} .wd-confirm-actions{display:flex;gap:8px}
      #${CONFIRM_ID} .wd-confirm-actions button{flex:1;border-radius:12px;padding:12px 8px;font-size:13.5px;font-weight:700;font-family:inherit;border:0}
      #${CONFIRM_ID} .wd-confirm-keep{background:var(--border,#2a3230);color:var(--text,#e8f0ea)}
      #${CONFIRM_ID} .wd-confirm-drop{background:#c4453c;color:#fff}
    `;
    document.head.appendChild(style);
  }

  function hideBanner() {
    const el = typeof document !== 'undefined' ? document.getElementById(BANNER_ID) : null;
    if (el) el.classList.remove('show');
  }

  function showRestoreBanner() {
    if (typeof document === 'undefined') return false;
    ensureStyles();
    const modal = document.querySelector('#modalOverlay .modal');
    if (!modal) return false;
    let el = document.getElementById(BANNER_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = BANNER_ID;
      el.innerHTML = `<div class="wd-banner-msg">${TOAST_MSG}</div><button type="button" class="wd-banner-new">새로 시작</button>`;
      el.querySelector('.wd-banner-new').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        confirmDiscardAndReset();
      });
      const titleRow = modal.querySelector('.modal-title')?.parentElement;
      if (titleRow && titleRow.nextSibling) modal.insertBefore(el, titleRow.nextSibling);
      else modal.insertBefore(el, modal.firstChild);
    }
    el.classList.add('show');
    if (typeof CelebrateFx !== 'undefined' && typeof CelebrateFx.showToast === 'function') {
      try { CelebrateFx.showToast(TOAST_MSG); } catch (_) { /* ignore */ }
    }
    return true;
  }

  function hideConfirm() {
    const el = typeof document !== 'undefined' ? document.getElementById(CONFIRM_ID) : null;
    if (el) el.classList.remove('show');
  }

  function showDiscardConfirm(onConfirm, onCancel) {
    if (typeof document === 'undefined') {
      if (typeof onConfirm === 'function') onConfirm();
      return true;
    }
    ensureStyles();
    let el = document.getElementById(CONFIRM_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = CONFIRM_ID;
      el.innerHTML = `
        <div class="wd-confirm-card" role="dialog" aria-labelledby="wdConfirmTitle">
          <div class="wd-confirm-title" id="wdConfirmTitle">작성 중인 운동을 지울까요?</div>
          <div class="wd-confirm-sub">저장하지 않은 세트와 기록이 삭제되고 빈 화면으로 새로 시작해요.</div>
          <div class="wd-confirm-actions">
            <button type="button" class="wd-confirm-keep">계속 작성</button>
            <button type="button" class="wd-confirm-drop">지우고 새로 시작</button>
          </div>
        </div>`;
      document.body.appendChild(el);
    }
    const keep = el.querySelector('.wd-confirm-keep');
    const drop = el.querySelector('.wd-confirm-drop');
    const finish = (fn) => {
      hideConfirm();
      if (typeof fn === 'function') fn();
    };
    keep.onclick = (e) => { e.preventDefault(); finish(onCancel); };
    drop.onclick = (e) => { e.preventDefault(); finish(onConfirm); };
    el.onclick = (e) => { if (e.target === el) finish(onCancel); };
    el.classList.add('show');
    return true;
  }

  function resetToFreshForm() {
    const sid = (typeof activeSessionId !== 'undefined') ? activeSessionId : null;
    clear();
    clearInProgressRecord(sid);
    if (typeof openModal === 'function') {
      // openModal will see empty draft and start fresh
      if (typeof closeModal === 'function') {
        try { closeModal({ discard: true, skipFlush: true }); } catch (_) { /* ignore */ }
      }
      // Direct fresh fill without re-entering restore
      startFreshInPlace();
    }
  }

  function startFreshInPlace() {
    if (typeof document === 'undefined') return;
    suppressingSave = true;
    try {
      if (typeof editingIndex !== 'undefined') editingIndex = null;
      if (typeof activeSessionId !== 'undefined') activeSessionId = (typeof generateSessionId === 'function') ? generateSessionId() : (`sess_${now()}`);
      markSessionStart();
      const title = document.getElementById('modalTitle');
      const saveBtn = document.getElementById('saveBtn');
      const overlay = document.getElementById('modalOverlay');
      if (title) title.textContent = '운동 기록 추가';
      if (saveBtn) saveBtn.textContent = isEditDraft({ editingIndex: (typeof editingIndex !== 'undefined') ? editingIndex : null }) ? '수정 완료' : '운동 저장';
      if (overlay) overlay.classList.add('show');
      const dateEl = document.getElementById('workoutDate');
      const timeEl = document.getElementById('workoutTime');
      const durEl = document.getElementById('workoutDuration');
      if (dateEl && typeof formatDate === 'function') dateEl.value = formatDate(new Date());
      if (timeEl) {
        const n = new Date();
        timeEl.value = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
      }
      if (durEl) durEl.value = 100;
      const rows = document.getElementById('exerciseRows');
      if (rows) rows.innerHTML = '';
      if (typeof addExerciseRowAndPick === 'function') addExerciseRowAndPick();
      else if (typeof addExerciseRow === 'function') addExerciseRow();
      if (typeof selectType === 'function') selectType('upper');
      if (typeof selectFatigue === 'function') selectFatigue(3);
      if (typeof CardioTracker !== 'undefined' && typeof CardioTracker.togglePresetArea === 'function') {
        CardioTracker.togglePresetArea(false);
      }
      if (typeof populateTemplateSelect === 'function') populateTemplateSelect();
      if (typeof attachDraftListeners === 'function') attachDraftListeners();
      if (typeof RestTimer !== 'undefined' && typeof RestTimer.onModalClose === 'function') {
        try { RestTimer.onModalClose(); } catch (_) { /* ignore */ }
      }
      hideBanner();
    } finally {
      suppressingSave = false;
    }
  }

  function confirmDiscardAndReset() {
    const draft = loadAny();
    if (!hasContent(draft)) {
      resetToFreshForm();
      return true;
    }
    showDiscardConfirm(() => resetToFreshForm());
    return true;
  }

  function confirmCancel(onDiscard, onKeep) {
    const draft = isModalOpen() ? collect() : loadAny();
    if (!hasContent(draft)) {
      if (typeof onDiscard === 'function') onDiscard();
      return false;
    }
    showDiscardConfirm(onDiscard, onKeep);
    return true;
  }

  function applyToForm(draft) {
    if (!draft) return false;
    suppressingSave = true;
    try {
      if (draft.sessionStartedAt) sessionStartedAt = draft.sessionStartedAt;
      else markSessionStart();

      if (typeof applyWorkoutToForm === 'function') {
        applyWorkoutToForm(draft);
      } else if (typeof resumeInProgressModal === 'function') {
        resumeInProgressModal(draft);
      }

      if (typeof editingIndex !== 'undefined') {
        const idx = draft.editingIndex;
        if (idx === 0 || (idx && idx > 0)) {
          if (typeof loadWorkouts === 'function') {
            const workouts = loadWorkouts();
            const current = workouts[idx];
            const same = current && (
              (draft.sessionId && current.sessionId === draft.sessionId) ||
              (draft.createdAt && current.createdAt === draft.createdAt) ||
              (draft.date && current.date === draft.date)
            );
            editingIndex = same ? idx : idx < workouts.length ? idx : null;
          } else {
            editingIndex = idx;
          }
        } else {
          editingIndex = null;
        }
      }

      if (draft.editingIndex === 0 || (draft.editingIndex && draft.editingIndex > 0)) {
        const title = document.getElementById('modalTitle');
        const saveBtn = document.getElementById('saveBtn');
        if (title) title.textContent = '운동 기록 수정';
        if (saveBtn) saveBtn.textContent = '수정 완료';
      }

      if (typeof DurationTimer !== 'undefined' && draft.durationLive && typeof DurationTimer.resumeFromState === 'function') {
        try { DurationTimer.resumeFromState(draft.durationLive); } catch (_) { /* ignore */ }
      }
      if (typeof RestTimer !== 'undefined' && draft.rest && typeof RestTimer.resumeFromState === 'function') {
        try { RestTimer.resumeFromState(draft.rest); } catch (_) { /* ignore */ }
      }
      return true;
    } catch (err) {
      console.warn('[WorkoutDraft] apply 실패:', err && err.message ? err.message : err);
      return false;
    } finally {
      suppressingSave = false;
    }
  }

  function openWithDraft(draft, opts) {
    if (!draft) return false;
    const showToast = !!(opts && opts.toast);
    try {
      if (draft.view && typeof switchView === 'function') {
        try { switchView(draft.view, { keepModal: true }); } catch (_) { /* ignore */ }
      }
      if (typeof editingIndex !== 'undefined') editingIndex = null;
      const title = document.getElementById('modalTitle');
      const saveBtn = document.getElementById('saveBtn');
      const overlay = document.getElementById('modalOverlay');
      if (title) title.textContent = isEditDraft(draft) ? '운동 기록 수정' : '운동 기록 추가';
      if (saveBtn) saveBtn.textContent = isEditDraft(draft) ? '수정 완료' : '운동 저장';
      if (overlay) overlay.classList.add('show');
      const ok = applyToForm(draft);
      if (typeof populateTemplateSelect === 'function') populateTemplateSelect();
      if (typeof attachDraftListeners === 'function') attachDraftListeners();
      if (typeof CardioTracker !== 'undefined' && typeof CardioTracker.togglePresetArea === 'function') {
        CardioTracker.togglePresetArea((draft.type || selectedTypeFromDom()) === 'cardio');
      }
      if (ok && draft.modalScroll && typeof document !== 'undefined') {
        const modalEl = document.querySelector('#modalOverlay .modal');
        if (modalEl) {
          const top = draft.modalScroll;
          setTimeout(() => { try { modalEl.scrollTop = top; } catch (_) { /* ignore */ } }, 0);
        }
      }
      if (ok && showToast) showRestoreBanner();
      else hideBanner();
      syncResumeUi();
      return ok;
    } catch (err) {
      console.warn('[WorkoutDraft] open 실패:', err && err.message ? err.message : err);
      return false;
    }
  }

  function ensureResumeStyles() {
    if (typeof document === 'undefined') return;
    ensureStyles();
    const style = document.getElementById(STYLE_ID);
    if (!style || style.dataset.resume === '1') return;
    style.dataset.resume = '1';
    style.textContent += `
      #${RESUME_BAR_ID}{display:none;position:fixed;left:8px;right:8px;bottom:calc(62px + env(safe-area-inset-bottom,0px));z-index:110;align-items:center;gap:10px;padding:11px 14px;border-radius:14px;background:rgba(16,28,24,.96);border:1px solid rgba(184,255,61,.45);box-shadow:0 8px 24px rgba(0,0,0,.35);color:var(--text,#e8f0ea);font-family:inherit;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}
      #${RESUME_BAR_ID}.show{display:flex}
      #${RESUME_BAR_ID} .wd-resume-icon{flex:0 0 auto;width:28px;height:28px;border-radius:50%;background:rgba(184,255,61,.18);color:#b8ff3d;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800}
      #${RESUME_BAR_ID} .wd-resume-copy{flex:1;min-width:0}
      #${RESUME_BAR_ID} .wd-resume-title{display:block;font-size:13px;font-weight:800;letter-spacing:-.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #${RESUME_BAR_ID} .wd-resume-sub{display:block;font-size:11px;color:var(--muted,#9aa59e);margin-top:2px;font-weight:600}
      body.light #${RESUME_BAR_ID}{background:rgba(255,255,255,.96);color:#122;box-shadow:0 8px 24px rgba(0,0,0,.08)}
      body.${BODY_CLASS}{padding-bottom:calc(156px + env(safe-area-inset-bottom,0px)) !important}
      .nav-item.fab{position:relative}
      #${FAB_BADGE_ID}{display:none;position:absolute;top:-2px;right:calc(50% - 26px);min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:#b8ff3d;color:#111;font-size:9px;font-weight:800;align-items:center;justify-content:center;box-shadow:0 0 0 2px var(--bg,#0a0a0f);z-index:2;pointer-events:none}
      #${FAB_BADGE_ID}.show{display:flex}
    `;
  }

  function stopResumeTick() {
    if (resumeTickId) {
      clearInterval(resumeTickId);
      resumeTickId = null;
    }
  }

  function startResumeTick() {
    stopResumeTick();
    if (typeof setInterval !== 'function') return;
    resumeTickId = setInterval(() => {
      const bar = typeof document !== 'undefined' ? document.getElementById(RESUME_BAR_ID) : null;
      if (!bar || !bar.classList.contains('show')) {
        stopResumeTick();
        return;
      }
      const draft = loadAny();
      const title = bar.querySelector('.wd-resume-title');
      const sub = bar.querySelector('.wd-resume-sub');
      if (title) title.textContent = isEditDraft(draft) ? '수정 중인 운동 이어하기' : '기록 중인 운동 이어하기';
      if (sub) {
        const n = namedExerciseCount(draft);
        const start = (draft && (draft.sessionStartedAt || new Date(draft.savedAt || 0).getTime())) || 0;
        sub.textContent = n + '개 운동 · 경과 ' + formatElapsedClock(start);
      }
    }, 1000);
  }

  function ensureResumeUi() {
    if (typeof document === 'undefined' || !document.body) return;
    ensureResumeStyles();
    let bar = document.getElementById(RESUME_BAR_ID);
    if (!bar) {
      bar = document.createElement('button');
      bar.type = 'button';
      bar.id = RESUME_BAR_ID;
      if (typeof bar.setAttribute === 'function') bar.setAttribute('aria-label', '기록 중인 운동 이어하기');
      bar.innerHTML = '<span class="wd-resume-icon">▶</span><span class="wd-resume-copy"><span class="wd-resume-title"></span><span class="wd-resume-sub"></span></span>';
      bar.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        resumeNow();
      });
      document.body.appendChild(bar);
    }
    const fab = document.querySelector('nav .nav-item.fab');
    if (fab && typeof fab.appendChild === 'function' && !document.getElementById(FAB_BADGE_ID)) {
      const badge = document.createElement('span');
      badge.id = FAB_BADGE_ID;
      badge.textContent = '●';
      if (typeof badge.setAttribute === 'function') badge.setAttribute('aria-hidden', 'true');
      fab.appendChild(badge);
    }
  }

  function hideResumeUi() {
    stopResumeTick();
    if (typeof document === 'undefined') return;
    const bar = document.getElementById(RESUME_BAR_ID);
    const badge = document.getElementById(FAB_BADGE_ID);
    if (bar) bar.classList.remove('show');
    if (badge) badge.classList.remove('show');
    if (document.body && document.body.classList && document.body.classList.remove) document.body.classList.remove(BODY_CLASS);
  }

  function shouldShowResumeBar(draft) {
    if (!draft || !hasContent(draft) || !isFresh(draft)) return false;
    if (typeof document !== 'undefined' && isModalOpen()) return false;
    return true;
  }

  function syncResumeUi() {
    if (typeof document === 'undefined') return false;
    const draft = loadAny();
    if (!shouldShowResumeBar(draft)) {
      hideResumeUi();
      return false;
    }
    ensureResumeUi();
    const bar = document.getElementById(RESUME_BAR_ID);
    const badge = document.getElementById(FAB_BADGE_ID);
    const title = bar && bar.querySelector('.wd-resume-title');
    const sub = bar && bar.querySelector('.wd-resume-sub');
    const n = namedExerciseCount(draft);
    const start = draft.sessionStartedAt || new Date(draft.savedAt || 0).getTime() || 0;
    if (title) title.textContent = isEditDraft(draft) ? '수정 중인 운동 이어하기' : '기록 중인 운동 이어하기';
    if (sub) sub.textContent = n + '개 운동 · 경과 ' + formatElapsedClock(start);
    if (bar) {
      bar.classList.add('show');
      bar.setAttribute('aria-label', resumeLabel(draft));
    }
    if (badge) {
      badge.classList.add('show');
      badge.textContent = String(Math.max(1, n));
    }
    if (document.body && document.body.classList && document.body.classList.add) document.body.classList.add(BODY_CLASS);
    startResumeTick();
    return true;
  }

  function markModalClosed() {
    const draft = load();
    if (draft && hasContent(draft)) {
      write({ ...draft, modalOpen: false });
    }
    syncResumeUi();
    return true;
  }

  function resumeNow() {
    const draft = loadAny();
    if (!draft || !hasContent(draft)) return false;
    return openWithDraft(draft, { toast: false });
  }

  function restoreOnLaunch() {
    if (restoreDone) return false;
    restoreDone = true;
    if (typeof document !== 'undefined' && isModalOpen()) return false;
    const draft = loadAny();
    if (!draft) {
      syncResumeUi();
      return false;
    }
    // 앱이 기록 도중에 강제 종료된 경우에만 모달을 바로 연다.
    // 사용자가 뒤로가기·배경을 눌러 나간 경우는 하단 이어하기 바만 보여 준다.
    if (draft.modalOpen === true) {
      return openWithDraft(draft, { toast: true });
    }
    syncResumeUi();
    return false;
  }

  function onHidden() {
    flush();
  }

  function attachListeners() {
    if (listenersAttached || typeof document === 'undefined') return;
    listenersAttached = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') onHidden();
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', onHidden);
    }
    document.addEventListener('freeze', onHidden);
  }

  function init() {
    if (initialized) return;
    initialized = true;
    attachListeners();
    requestPersist();
    if (typeof AppResume === 'undefined') {
      setTimeout(() => {
        try { restoreOnLaunch(); } catch (err) {
          console.warn('[WorkoutDraft] 복원 실패:', err && err.message ? err.message : err);
        }
      }, 0);
    } else {
      setTimeout(() => { try { syncResumeUi(); } catch (_) { /* ignore */ } }, 50);
    }
  }

  const api = {
    init,
    save,
    flush,
    write,
    load,
    loadAny,
    importFromBackup,
    clear,
    collect,
    hasContent,
    isFresh,
    elapsedSeconds,
    elapsedWorkoutMinutes,
    requestPersist,
    markSessionStart,
    getSessionStartedAt,
    restoreOnLaunch,
    openWithDraft,
    applyToForm,
    showRestoreBanner,
    confirmDiscardAndReset,
    confirmCancel,
    startFreshInPlace,
    showDiscardConfirm,
    hideConfirm,
    hideBanner,
    clearInProgressRecord,
    markModalClosed,
    syncResumeUi,
    resumeNow,
    resumeLabel,
    formatElapsedClock,
    namedExerciseCount,
    isEditDraft,
    shouldShowResumeBar,
    hideResumeUi,
    STORAGE_KEY,
    LEGACY_KEY,
    DEBOUNCE_MS,
    AUTO_RESTORE_MS,
    TOAST_MSG,
    BANNER_ID,
    CONFIRM_ID,
    RESUME_BAR_ID,
    FAB_BADGE_ID,
  };

  if (typeof window !== 'undefined') window.WorkoutDraft = api;
  return api;
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WorkoutDraft;
