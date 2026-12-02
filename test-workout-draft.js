#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error('FAIL:', msg); }
}

function makeLocalStorage() {
  const data = {};
  return {
    _data: data,
    getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k, v) { data[k] = String(v); },
    removeItem(k) { delete data[k]; },
  };
}

function loadModule(opts) {
  const listeners = { document: {}, window: {} };
  const localStorage = (opts && opts.localStorage) || makeLocalStorage();
  const persistCalls = { n: 0 };
  const timeouts = [];

  const document = {
    visibilityState: 'visible',
    body: { classList: { add() {}, remove() {}, contains() { return false; } }, appendChild() {} },
    head: { appendChild() {} },
    getElementById(id) {
      if (id === 'modalOverlay') {
        return { classList: { contains: () => !!(opts && opts.modalOpen) } };
      }
      return null;
    },
    querySelector() { return { id: 'view-home', dataset: {}, dataset: {}, classList: { add() {}, remove() {}, contains() { return false; } } }; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) {
      listeners.document[type] = listeners.document[type] || [];
      listeners.document[type].push(fn);
    },
    createElement() {
      return {
        id: '',
        classList: { add() {}, remove() {}, contains() { return false; } },
        innerHTML: '',
        querySelector() { return { addEventListener() {}, textContent: '' }; },
        style: {},
        textContent: '',
        setAttribute() {},
        appendChild() {},
        addEventListener() {},
      };
    },
  };

  const windowObj = {
    addEventListener(type, fn) {
      listeners.window[type] = listeners.window[type] || [];
      listeners.window[type].push(fn);
    },
  };

  const src = fs.readFileSync(path.join(__dirname, 'workoutDraft.js'), 'utf8');
  const WorkoutDraft = new Function(
    'localStorage', 'document', 'window', 'navigator', 'setTimeout', 'clearTimeout',
    src + '; return WorkoutDraft;'
  )(
    localStorage,
    document,
    windowObj,
    {
      storage: {
        persist() { persistCalls.n += 1; return Promise.resolve(true); },
      },
    },
    (fn, ms) => {
      const id = timeouts.length + 1;
      timeouts.push({ id, fn, ms, cleared: false });
      return id;
    },
    (id) => {
      const t = timeouts.find((x) => x.id === id);
      if (t) t.cleared = true;
    }
  );

  return { WorkoutDraft, localStorage, listeners, persistCalls, timeouts, document };
}

console.log('=== 1. storage write / load / clear ===');
{
  const { WorkoutDraft, localStorage } = loadModule();
  assert(WorkoutDraft.STORAGE_KEY === 'recovr_workout_draft_v2', 'storage key');
  assert(WorkoutDraft.TOAST_MSG === '작성 중이던 운동을 불러왔어요', 'toast copy');
  assert(WorkoutDraft.DEBOUNCE_MS === 400, 'debounce 400ms');
  assert(WorkoutDraft.hasContent(null) === false, 'empty hasContent');
  assert(WorkoutDraft.hasContent({ exercises: [{ name: '' }] }) === false, 'blank name is empty');
  assert(WorkoutDraft.hasContent({ exercises: [{ name: '벤치프레스' }] }) === true, 'named exercise is content');
  assert(WorkoutDraft.hasContent({ notes: '메모' }) === true, 'notes count as content');
  assert(WorkoutDraft.hasContent({ durationLive: { startedAt: 1 } }) === true, 'running timer is content');

  const saved = WorkoutDraft.write({
    exercises: [{ name: '스쿼트', setDetails: [{ weight: 60, reps: 8, completed: true }] }],
    type: 'lower',
    sessionId: 'sess_1',
    sessionStartedAt: 1000,
  });
  assert(!!saved && !!saved.savedAt, 'write returns snapshot');
  const loaded = WorkoutDraft.load();
  assert(loaded && loaded.exercises[0].name === '스쿼트', 'load roundtrip');
  assert(loaded.sessionId === 'sess_1', 'session id kept');
  WorkoutDraft.clear();
  assert(WorkoutDraft.load() === null, 'clear removes draft');
  assert(localStorage.getItem(WorkoutDraft.STORAGE_KEY) === null, 'key gone');
}

console.log('=== 2. elapsed time uses stored start timestamp ===');
{
  const { WorkoutDraft } = loadModule();
  const startedAt = 1_000_000;
  const later = startedAt + 90_000; // 90s later, e.g. after process kill
  assert(WorkoutDraft.elapsedSeconds(startedAt, 10, later) === 100, '10 base + 90s');
  assert(WorkoutDraft.elapsedWorkoutMinutes(startedAt, startedAt + 5 * 60 * 1000) === 5, '5 minutes elapsed');
  assert(WorkoutDraft.isFresh({ savedAt: new Date().toISOString() }) === true, 'fresh draft');
  assert(WorkoutDraft.isFresh({ savedAt: new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString() }) === false, 'stale after 6h');
}

console.log('=== 3. debounce, immediate flush, persist once ===');
{
  const { WorkoutDraft, localStorage, persistCalls, timeouts } = loadModule({ modalOpen: true });
  WorkoutDraft.requestPersist();
  WorkoutDraft.requestPersist();
  assert(persistCalls.n === 1, 'persist requested once');

  WorkoutDraft.markSessionStart(42);
  assert(WorkoutDraft.getSessionStartedAt() === 42, 'session start stored');

  // no extractExercisesFromForm in this sandbox, so flush/collect has no exercises.
  // Direct write path already tested; debounce timer is armed by save(false).
  WorkoutDraft.save(false);
  assert(timeouts.length === 1 && timeouts[0].ms === 400, 'debounced timer armed');
  WorkoutDraft.save(false);
  assert(timeouts[0].cleared === true, 'previous timer cleared');
  assert(timeouts.length === 2, 'new debounce timer');
}

console.log('=== 4. hide / pagehide / freeze flush listeners ===');
{
  const { WorkoutDraft, listeners } = loadModule({ modalOpen: true });
  WorkoutDraft.init();
  assert(!!listeners.document.visibilitychange, 'listens visibilitychange');
  assert(!!listeners.window.pagehide, 'listens pagehide');
  assert(!!listeners.document.freeze, 'listens freeze');
}

console.log('=== 5. loadAny falls back to legacy + inProgress ===');
{
  const localStorage = makeLocalStorage();
  const { WorkoutDraft } = loadModule({ localStorage });
  localStorage.setItem('recovr_draft_v1', JSON.stringify({
    exercises: [{ name: '데드리프트' }],
    savedAt: new Date().toISOString(),
  }));
  const legacy = WorkoutDraft.loadAny();
  assert(legacy && legacy.exercises[0].name === '데드리프트', 'legacy draft restored');
  assert(legacy.source === 'legacy', 'legacy source tag');
}

console.log('=== 6. source wiring ===');
{
  const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const resume = fs.readFileSync(path.join(__dirname, 'appResume.js'), 'utf8');
  const duration = fs.readFileSync(path.join(__dirname, 'durationTimer.js'), 'utf8');
  const back = fs.readFileSync(path.join(__dirname, 'appBackStack.js'), 'utf8');

  assert(indexHtml.includes('workoutDraft.js'), 'index loads module');
  assert(indexHtml.includes('cancelWorkoutDraft()'), 'cancel button wired');
  assert(indexHtml.includes('작성 취소'), 'cancel label');
  assert(sw.includes('workoutDraft.js'), 'sw caches module');
  assert(sw.includes("'/workoutDraft.js'"), 'sw network-first includes module');
  assert(sw.includes('recovr-cache-v106'), 'sw cache v102');
  assert(app.includes('WorkoutDraft.init()'), 'app inits module before resume');
  assert(app.includes('document.addEventListener(\'freeze\''), 'background save listens freeze');
  assert(app.includes('cancelWorkoutDraft'), 'cancel helper exists');
  assert(app.includes('editingIndex === null'), 'edit path does not overwrite completed workout');
  assert(app.includes('WorkoutDraft.flush()'), 'progress save writes draft');
  assert(app.includes('WorkoutDraft.openWithDraft'), 'openModal restores draft');
  assert(app.includes("closeModal({ saved: true })"), 'save closes without rewriting draft');
  assert(app.includes("closeModal({ discard: true })"), 'discard closes without rewriting draft');
  assert(app.includes('WorkoutDraft.markModalClosed'), 'close keeps draft and marks modal closed');
  assert(app.includes('opts.keepModal'), 'switchView can keep modal during resume');
  assert(app.includes("textContent = '운동 저장'"), 'new workout save label');
  assert(indexHtml.includes('운동 저장'), 'save button label');
  assert(indexHtml.includes('작성 취소'), 'explicit discard only');
  assert(!indexHtml.includes('class="modal-close"') && !indexHtml.includes('onclick="closeModal()"'), 'no close X on workout modal');
  assert(!app.includes('이어서 작성하시겠어요?'), 'no blocking confirm on open');
  assert(resume.includes('WorkoutDraft.restoreOnLaunch'), 'AppResume delegates to draft');
  assert(resume.includes('WorkoutDraft.flush()'), 'AppResume snapshot flushes draft');
  assert(duration.includes('function getResumeState'), 'duration timer snapshot');
  assert(duration.includes('function resumeFromState'), 'duration timer restore');
  assert(duration.includes('state.startedAt'), 'restore uses stored start timestamp');
  assert(back.includes('workoutDraftConfirm'), 'back stack tracks discard confirm');
}

console.log('=== 7. resume bar + launch policy ===');
{
  const { WorkoutDraft } = loadModule();
  const draft = {
    exercises: [{ name: '벤치프레스' }, { name: '스쿼트' }],
    sessionStartedAt: 1_000_000,
    savedAt: new Date().toISOString(),
    modalOpen: false,
  };
  const label = WorkoutDraft.resumeLabel(draft, 1_000_000 + 125_000);
  assert(label === '기록 중인 운동 이어하기 · 2개 운동 · 경과 2:05', 'resume label format: ' + label);
  const editLabel = WorkoutDraft.resumeLabel({ ...draft, editingIndex: 0 }, 1_000_000 + 5_000);
  assert(editLabel.indexOf('수정 중인 운동 이어하기') === 0, 'edit resume verb');
  assert(WorkoutDraft.formatElapsedClock(1_000_000, 1_000_000 + 75_000) === '1:15', 'elapsed clock');
  assert(WorkoutDraft.namedExerciseCount(draft) === 2, 'named count');
}

{
  const { WorkoutDraft, document } = loadModule();
  WorkoutDraft.write({
    exercises: [{ name: '벤치프레스' }],
    sessionStartedAt: Date.now() - 30000,
    modalOpen: true,
    savedAt: new Date().toISOString(),
  });
  WorkoutDraft.markModalClosed();
  const after = WorkoutDraft.load();
  assert(after && after.modalOpen === false, 'markModalClosed sets modalOpen false');
  assert(WorkoutDraft.hasContent(after) === true, 'draft content kept after close');
}

{
  const { WorkoutDraft } = loadModule();
  WorkoutDraft.write({
    exercises: [{ name: '데드리프트' }],
    sessionStartedAt: Date.now(),
    modalOpen: false,
    savedAt: new Date().toISOString(),
  });
  const opened = WorkoutDraft.restoreOnLaunch();
  assert(opened === false, 'user-closed draft does not auto-open modal');
}

{
  const { WorkoutDraft } = loadModule({ modalOpen: false });
  WorkoutDraft.write({
    exercises: [{ name: '데드리프트' }],
    sessionStartedAt: Date.now(),
    modalOpen: true,
    savedAt: new Date().toISOString(),
  });
  // restoreOnLaunch tries to open the modal via DOM helpers (absent here) and may return false,
  // but it must attempt auto-open only when modalOpen is true. Re-load module path:
  const decided = WorkoutDraft.loadAny();
  assert(decided && decided.modalOpen === true, 'killed mid-workout draft stays modalOpen');
}

{
  const { WorkoutDraft, localStorage } = loadModule();
  const saved = { workouts: [
    { inProgress: true, sessionId: 'old', exercises: [{ name: '벤치프레스' }] },
    { inProgress: false, exercises: [{ name: '벤치 프레스' }] },
  ] };
  global.loadWorkouts = () => saved.workouts;
  global.saveWorkouts = (w) => { saved.workouts = w; };
  global.findInProgressWorkout = () => saved.workouts.find((w) => w.inProgress) || null;
  WorkoutDraft.write({ exercises: [{ name: '벤치프레스' }], savedAt: new Date().toISOString(), modalOpen: false });
  WorkoutDraft.clear();
  assert(localStorage.getItem(WorkoutDraft.STORAGE_KEY) === null, 'draft key cleared');
  assert(saved.workouts.every((w) => !w.inProgress), 'inProgress backups cleared on discard');
  assert(WorkoutDraft.loadAny() === null, 'loadAny empty after clear');
  delete global.loadWorkouts;
  delete global.saveWorkouts;
  delete global.findInProgressWorkout;
}

{
  const src = fs.readFileSync(path.join(__dirname, 'workoutDraft.js'), 'utf8');
  assert(src.includes('RESUME_BAR_ID'), 'resume bar id');
  assert(src.includes('기록 중인 운동 이어하기'), 'resume copy');
  assert(src.includes('draft.modalOpen === true'), 'auto-open only after kill');
  assert(src.includes('function markModalClosed'), 'markModalClosed exists');
  assert(src.includes('function resumeNow'), 'resumeNow exists');
  assert(src.includes('function syncResumeUi'), 'syncResumeUi exists');
}

console.log(failures === 0 ? 'WorkoutDraft tests passed ✓' : failures + ' failed');
process.exit(failures === 0 ? 0 : 1);
