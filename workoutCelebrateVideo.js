// ============================================================
// RECOVR - 운동 완료 축하 영상 (독립 모듈)
// 저장(#saveBtn) 직후, 이번 세션에서 가장 많이 성장한 개별 부위의
// 보디빌더 포즈 영상(5초)을 전체 화면으로 한 번 보여준다.
// - 성장 데이터: MuscleGrowthTracker.computeMuscleGrowth (읽기 전용)
// - 성장 데이터 없으면: 이번 세션에서 가장 많이 자극한 개별 부위
// - 근력 부위가 없고 유산소 분이 있으면: 유산소 장면
// - 근력 부위·유산소가 없고 스트레칭/모빌리티(muscle: 'mobility')를 했으면: 스트레칭 장면
//   (우선순위: 근력 부위 > 유산소 > 스트레칭)
// - 아무것도 없으면: 건너뜀
// 오버레이: 왼쪽 칼럼에 완료 횟수 제목, 세션 통계, 최고 성장 한 줄,
// 하단 왼쪽에 오늘 운동한 모든 부위의 성장/자극 칩.
// 기존 운동 완료 요약(WorkoutCompleteMap)은 그대로 아래에 뜨고,
// 이 영상 오버레이가 닫히면 그대로 보인다. 다른 모듈은 수정하지 않는다.
// 저장으로 뜬 영상이 닫히면 'workout-celebrate:closed' 이벤트(detail: pick, workout,
// workouts, reason)를 보낸다 → WorkoutSparkleFinale(근육 반짝 결과)가 이어서 뜬다.
// ============================================================

const WorkoutCelebrateVideo = (() => {
  const STYLE_ID = 'workout-celebrate-video-styles';
  const OVERLAY_ID = 'wcvOverlay';
  const ASSET_DIR = 'assets/celebrate/';
  const FEMALE_ASSET_DIR = 'assets/celebrate/female/'; // 프로필 성별이 female 이면 여자 버전 영상·포스터
  const SETTINGS_KEY = 'recovr_settings_v1';
  // 파일명은 그대로 두고 쿼리만 올려서, 예전 서비스워커 캐시를 쓰지 않게 한다.
  const CELEBRATE_ASSET_VERSION = 'shoujo4';
  const LIME = '#b8ff3d';
  const TEAL = '#1aa88a';
  const LIME_THRESHOLD = 1.5;
  const TEXT_AT_SEC = 3.3;
  const AUTO_CLOSE_AFTER_END_MS = 1500;
  const COOLDOWN_MS = 1800;
  const SAVE_DELAY_MS = 120;
  const RECENT_SAVE_MS = 15000;
  const CHIP_CAP = 12;
  const CLOSE_EVENT = 'workout-celebrate:closed';
  const HANDOFF_FADE_MS = 300;

  // 장면(영상) → 부위 키 (bodyMap3d KO_LABELS 키 + app.js MUSCLE_ORDER 키)
  // 고유 근육 15개 + 유산소 + 스트레칭/모빌리티. 어깨 세부(전/측/후면)와 core/abs는 같은 장면으로 묶는다.
  // 우산 키 `back`(등)은 sceneForMuscle에서 광배/승모근/기립근 중 자극이 큰 쪽으로 보낸다.
  const SCENES = {
    chest:        { label: '가슴',     muscles: ['chest'] },
    shoulder:     { label: '어깨',     muscles: ['shoulder', 'front_delts', 'side_delts', 'rear_delts'] },
    biceps:       { label: '이두',     muscles: ['biceps'] },
    triceps:      { label: '삼두',     muscles: ['triceps'] },
    forearms:     { label: '전완',     muscles: ['forearms'] },
    lats:         { label: '광배',     muscles: ['lats'] },
    traps:        { label: '승모근',   muscles: ['traps'] },
    lower_back:   { label: '기립근',   muscles: ['lower_back'] },
    abs:          { label: '복근',     muscles: ['core', 'abs'] },
    obliques:     { label: '복사근',   muscles: ['obliques'] },
    quads:        { label: '대퇴사두', muscles: ['quads'] },
    adductors:    { label: '내전근',   muscles: ['adductors'] },
    glutes:       { label: '둔근',     muscles: ['glutes'] },
    hamstrings:   { label: '햄스트링', muscles: ['hamstrings'] },
    calves:       { label: '종아리',   muscles: ['calves'] },
    cardio:       { label: '유산소',   muscles: [] },
    mobility:     { label: '스트레칭', muscles: [] }, // 근력 부위가 아닌 활동 태그 — hasMobilityWork 로만 고른다
  };
  const SCENE_ORDER = [
    'chest', 'shoulder', 'biceps', 'triceps', 'forearms',
    'lats', 'traps', 'lower_back', 'abs', 'obliques',
    'quads', 'adductors', 'glutes', 'hamstrings', 'calves', 'cardio', 'mobility',
  ];
  const BACK_SCENES = ['lats', 'traps', 'lower_back'];

  const MUSCLE_TO_SCENE = {};
  SCENE_ORDER.forEach((scene) => {
    (SCENES[scene].muscles || []).forEach((m) => { MUSCLE_TO_SCENE[m] = scene; });
  });

  const STAT_ICONS = {
    volume: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M1.5 6h2v4h-2V6zm11 0h2v4h-2V6zM4.5 4.5h7v7h-7v-7z"/></svg>',
    sets: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M2 3h12v2H2V3zm0 4h12v2H2V7zm0 4h12v2H2v-2z"/></svg>',
    duration: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8 1.5A6.5 6.5 0 1 0 14.5 8 6.51 6.51 0 0 0 8 1.5zm0 11A4.5 4.5 0 1 1 12.5 8 4.5 4.5 0 0 1 8 12.5zM8.75 4h-1.5v4.2l2.8 1.7.8-1.3-2.1-1.25z"/></svg>',
    cardio: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M11.5 2.4c-1.2 0-2.2.7-2.7 1.7h-.6C7.7 3.1 6.7 2.4 5.5 2.4 3.6 2.4 2 3.9 2 5.9c0 3.6 5.1 6.9 6 7.4.9-.5 6-3.8 6-7.4 0-2-1.6-3.5-3.5-3.5z"/></svg>',
    calories: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M8.2 1.4s3.6 3.2 3.6 6.6A3.8 3.8 0 0 1 8 11.8 3.8 3.8 0 0 1 4.2 8c0-1.4.8-2.9 1.6-4.1C6.5 5.7 7 7 8 7c0-2 0-4.4.2-5.6z"/></svg>',
  };

  let initialized = false;
  let lastShownAt = 0;
  let active = null; // { overlay, video, timers, onKey }

  function sceneForMuscle(muscle, loads) {
    if (muscle === 'back') {
      const map = loads || {};
      const best = BACK_SCENES.reduce((acc, m) => ((map[m] || 0) > (map[acc] || 0) ? m : acc), 'lats');
      return best;
    }
    return MUSCLE_TO_SCENE[muscle] || null;
  }

  // 저장된 프로필의 gender 가 'female' 인지 (읽기 실패·없음 → 기존 남자 버전)
  function profileIsFemale() {
    try {
      if (typeof localStorage === 'undefined') return false;
      const raw = localStorage.getItem(SETTINGS_KEY);
      const st = raw ? JSON.parse(raw) : null;
      return !!(st && st.profile && st.profile.gender === 'female');
    } catch (e) { return false; }
  }
  // show() 가 시작할 때 한 번 정해서, 영상·포스터가 같은 버전을 쓰게 한다
  let variantFemale = false;
  function assetDir(female) { return (female == null ? variantFemale : female) ? FEMALE_ASSET_DIR : ASSET_DIR; }
  function videoUrl(scene, female) { return `${assetDir(female)}${scene}.mp4?v=${CELEBRATE_ASSET_VERSION}`; }
  function posterUrl(scene, female) { return `${assetDir(female)}${scene}-poster.jpg?v=${CELEBRATE_ASSET_VERSION}`; }

  function colorForPct(pct) {
    return (Number(pct) >= LIME_THRESHOLD) ? LIME : TEAL;
  }

  function formatPct(pct) {
    const n = Math.round((Number(pct) || 0) * 10) / 10;
    return `+${n.toFixed(1)}%`;
  }

  function formatMinutes(min) {
    const n = Math.max(0, Math.round(Number(min) || 0));
    return `${n}분`;
  }

  function formatVolume(n) {
    return Math.round(Number(n) || 0).toLocaleString('ko-KR');
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function itemText(item) {
    if (!item) return '';
    if (item.kind === 'mobility' || item.scene === 'mobility') {
      return `${item.label || '스트레칭'} 완료`;
    }
    if (item.kind === 'cardio' || item.scene === 'cardio') {
      return `${item.label || '유산소'} ${formatMinutes(item.minutes)}`;
    }
    if (item.pct != null && Number.isFinite(Number(item.pct))) {
      return `${item.label} ${formatPct(item.pct)}`;
    }
    return `${item.label} 자극`;
  }

  function itemColor(item) {
    if (!item) return TEAL;
    if (item.pct != null && Number.isFinite(Number(item.pct))) return colorForPct(item.pct);
    return TEAL;
  }

  function countCompletedWorkouts(workouts, opts) {
    const o = opts || {};
    if (o.workoutCount != null) return Math.max(0, Math.round(Number(o.workoutCount) || 0));
    try {
      if (typeof getCompletedWorkouts === 'function') return getCompletedWorkouts().length;
    } catch (e) { /* ignore */ }
    return (workouts || []).filter((w) => w && !w.inProgress).length;
  }

  function recordedCalories(workout) {
    return ((workout && workout.exercises) || []).reduce((sum, ex) => {
      const c = ex && ex.cardioMetrics ? Number(ex.cardioMetrics.calories) : 0;
      return sum + (Number.isFinite(c) && c > 0 ? c : 0);
    }, 0);
  }

  function exerciseKgVolume(ex) {
    if (!ex || ex.mode === 'duration') return 0;
    try {
      if (typeof getExerciseVolume === 'function') return getExerciseVolume(ex) || 0;
    } catch (e) { /* ignore */ }
    if (ex.setDetails && ex.setDetails.length) {
      return ex.setDetails.reduce((sum, s) => (
        s && s.completed ? sum + (s.weight || 0) * (s.reps || 0) : sum
      ), 0);
    }
    return (ex.weight || 0) * (ex.reps || 0) * (ex.sets || 0);
  }

  function exerciseSetCount(ex) {
    if (!ex) return 0;
    if (ex.mode === 'duration') {
      if (ex.durationSets && ex.durationSets.length) {
        return ex.durationSets.filter((s) => s && s.completed).length;
      }
      return 0;
    }
    if (ex.setDetails && ex.setDetails.length) {
      const n = ex.setDetails.filter((s) => s && s.completed).length;
      return n;
    }
    return Math.max(0, parseInt(ex.sets, 10) || 0);
  }

  function sessionStats(workout, workouts, opts) {
    const o = opts || {};
    if (o.stats) return o.stats;
    const exercises = (workout && workout.exercises) || [];
    let volume = 0;
    let sets = 0;
    exercises.forEach((ex) => {
      volume += exerciseKgVolume(ex);
      sets += exerciseSetCount(ex);
    });
    return {
      volume,
      sets,
      durationMin: Math.max(0, parseInt(workout && workout.duration, 10) || 0),
      cardioMinutes: getCardioMinutes(workout, o),
      calories: recordedCalories(workout),
      workoutCount: countCompletedWorkouts(workouts, o),
    };
  }

  // 오버레이 문구 (순수 함수 — 테스트 대상)
  function overlayCopy(pick) {
    if (!pick || !SCENES[pick.scene]) return null;
    const label = pick.label || SCENES[pick.scene].label;
    let kicker;
    let bigText;
    let color;
    if (pick.scene === 'cardio') {
      kicker = '오늘의 운동';
      bigText = `${label} ${formatMinutes(pick.minutes)}`;
      color = TEAL;
    } else if (pick.scene === 'mobility') {
      kicker = '오늘의 운동';
      bigText = `${label} 완료!`;
      color = TEAL;
    } else {
      const hasPct = pick.pct != null && Number.isFinite(Number(pick.pct));
      if (hasPct) {
        kicker = '오늘의 성장';
        bigText = `${label} ${formatPct(pick.pct)}`;
        color = colorForPct(pick.pct);
      } else {
        kicker = '오늘의 운동';
        bigText = `${label} 완료!`;
        color = TEAL;
      }
    }

    const statsIn = pick.stats || {};
    const count = pick.workoutCount != null ? pick.workoutCount : statsIn.workoutCount;
    const n = Math.max(0, Math.round(Number(count) || 0));
    const headline = n > 0 ? `${n}번째 운동을 완료했어요` : '오늘 운동 완료!';
    const headlineLines = n > 0 ? [`${n}번째 운동을`, '완료했어요'] : ['오늘 운동 완료!'];

    const stats = [];
    if ((statsIn.volume || 0) > 0) {
      stats.push({ key: 'volume', label: '볼륨', value: formatVolume(statsIn.volume), unit: 'kg' });
    }
    if ((statsIn.sets || 0) > 0) {
      stats.push({ key: 'sets', label: '세트', value: String(Math.round(statsIn.sets)), unit: '' });
    }
    if ((statsIn.durationMin || 0) > 0) {
      stats.push({ key: 'duration', label: '운동 시간', value: String(Math.round(statsIn.durationMin)), unit: '분' });
    }
    if ((statsIn.cardioMinutes || 0) > 0) {
      stats.push({ key: 'cardio', label: '유산소', value: String(Math.round(statsIn.cardioMinutes)), unit: '분' });
    }
    if ((statsIn.calories || 0) > 0) {
      stats.push({ key: 'calories', label: '칼로리', value: formatVolume(statsIn.calories), unit: 'kcal' });
    }

    const others = ((pick.items) || []).filter((it) => it && it.scene && it.scene !== pick.scene);
    let chips = others.map((it) => ({
      scene: it.scene,
      text: it.text || itemText(it),
      color: it.color || itemColor(it),
      kind: it.kind,
    }));
    let moreCount = 0;
    if (chips.length > CHIP_CAP) {
      moreCount = chips.length - (CHIP_CAP - 1);
      chips = chips.slice(0, CHIP_CAP - 1);
    }

    return {
      kicker,
      bigText,
      color,
      headline,
      headlineLines,
      highlight: { text: bigText, color },
      stats,
      chips,
      moreCount,
    };
  }

  function getCardioMinutes(workout, opts) {
    const o = opts || {};
    if (o.cardioMinutes != null) return Math.max(0, Number(o.cardioMinutes) || 0);
    try {
      if (typeof CardioTracker !== 'undefined' && CardioTracker.getWorkoutCardioMinutes) {
        return Math.max(0, CardioTracker.getWorkoutCardioMinutes(workout) || 0);
      }
    } catch (e) { /* ignore */ }
    if (workout && workout.type === 'cardio') {
      const fromEx = ((workout.exercises) || []).reduce((sum, ex) => {
        const m = ex && (parseInt(ex.durationMin, 10) || parseInt(ex.duration, 10) || 0);
        return sum + (m || 0);
      }, 0);
      if (fromEx > 0) return fromEx;
      return Math.max(0, parseInt(workout.duration, 10) || 0);
    }
    return 0;
  }

  // 스트레칭/모빌리티 운동이 하나라도 있는지 (활동 태그 'mobility')
  // 태그: app.js getActivityTagsFromExerciseName → 없으면 ExerciseCatalog.getActivityTags
  // opts.mobility (true/false) 로 테스트에서 직접 지정 가능
  function activityTags(name) {
    try {
      if (typeof getActivityTagsFromExerciseName === 'function') return getActivityTagsFromExerciseName(name) || [];
    } catch (e) { /* ignore */ }
    try {
      if (typeof ExerciseCatalog !== 'undefined' && ExerciseCatalog.getActivityTags) return ExerciseCatalog.getActivityTags(name) || [];
    } catch (e) { /* ignore */ }
    return [];
  }

  function hasMobilityWork(workout, opts) {
    const o = opts || {};
    if (o.mobility != null) return !!o.mobility;
    return ((workout && workout.exercises) || []).some((ex) => {
      if (!ex || !ex.name) return false;
      const tags = activityTags(ex.name);
      return Array.isArray(tags) && tags.indexOf('mobility') !== -1;
    });
  }

  function mergeBackLoad(loads) {
    const out = Object.assign({}, loads);
    if (!(out.back > 0)) return out;
    const best = BACK_SCENES.reduce((acc, m) => ((out[m] || 0) > (out[acc] || 0) ? m : acc), 'lats');
    out[best] = (out[best] || 0) + out.back;
    delete out.back;
    return out;
  }

  // ------------------------------------------------------------
  // 이번 세션 부위 자극량 (ExerciseMuscleMap 우선, 없으면 이름 키워드)
  // ------------------------------------------------------------
  function exerciseVolume(ex) {
    try {
      if (ex.mode === 'duration') {
        return (typeof getDurationLoad === 'function') ? (getDurationLoad(ex) || 1) : 1;
      }
      if (typeof getExerciseVolume === 'function') return getExerciseVolume(ex) || 1;
    } catch (e) { /* ignore */ }
    return 1;
  }

  function musclesForExercise(name) {
    const stim = (typeof ExerciseMuscleMap !== 'undefined' && ExerciseMuscleMap.getStimulation)
      ? (ExerciseMuscleMap.getStimulation(name) || {})
      : {};
    if (Object.keys(stim).length) return stim;
    const list = (typeof getMusclesFromExerciseName === 'function') ? getMusclesFromExerciseName(name) : [];
    const out = {};
    (list || []).forEach((m) => { out[m] = 2; });
    return out;
  }

  function sessionLoads(workout) {
    const loads = {};
    ((workout && workout.exercises) || []).forEach((ex) => {
      if (!ex || !ex.name) return;
      const stim = musclesForExercise(ex.name);
      const vol = exerciseVolume(ex);
      Object.keys(stim).forEach((m) => {
        loads[m] = (loads[m] || 0) + vol * ((stim[m] || 2) / 3);
      });
    });
    return loads;
  }

  function toMidday(dateStr) {
    return new Date(`${dateStr}T12:00:00`);
  }

  function collectGrowth(trained, workouts, growthFn, now) {
    const growthByMuscle = {};
    if (!growthFn) return growthByMuscle;
    trained.forEach((m) => {
      let g = null;
      try { g = growthFn(workouts || [], m, now); } catch (e) { g = null; }
      const pct = g && Number.isFinite(g.growthPct) ? g.growthPct : null;
      if (pct != null && pct > 0) growthByMuscle[m] = pct;
    });
    return growthByMuscle;
  }

  function itemsFromLoads(loads, growthByMuscle, minutes, workout, opts) {
    const byScene = {};
    Object.keys(loads).forEach((m) => {
      if (!(loads[m] > 0)) return;
      const scene = sceneForMuscle(m, loads);
      if (!scene || scene === 'cardio') return;
      if (!byScene[scene]) {
        byScene[scene] = { scene, label: SCENES[scene].label, pct: null, load: 0 };
      }
      byScene[scene].load += loads[m] || 0;
      const pct = growthByMuscle[m];
      if (pct != null && (byScene[scene].pct == null || pct > byScene[scene].pct)) {
        byScene[scene].pct = pct;
      }
    });
    const items = Object.keys(byScene).map((scene) => {
      const it = byScene[scene];
      it.kind = it.pct != null ? 'growth' : 'stimulus';
      it.color = itemColor(it);
      it.text = itemText(it);
      return it;
    });
    items.sort((a, b) => {
      const ag = a.pct != null ? 1 : 0;
      const bg = b.pct != null ? 1 : 0;
      if (ag !== bg) return bg - ag;
      if (a.pct != null && b.pct != null && a.pct !== b.pct) return b.pct - a.pct;
      if (a.load !== b.load) return b.load - a.load;
      return SCENE_ORDER.indexOf(a.scene) - SCENE_ORDER.indexOf(b.scene);
    });
    const mobilityDone = hasMobilityWork(workout, opts);
    if (mobilityDone) {
      const mob = {
        scene: 'mobility',
        label: SCENES.mobility.label,
        pct: null,
        load: 0,
        kind: 'mobility',
      };
      mob.color = TEAL;
      mob.text = itemText(mob);
      items.push(mob);
    }
    if (minutes > 0) {
      const cardio = {
        scene: 'cardio',
        label: SCENES.cardio.label,
        pct: null,
        minutes,
        load: 0,
        kind: 'cardio',
      };
      cardio.color = TEAL;
      cardio.text = itemText(cardio);
      items.push(cardio);
    }
    return items;
  }

  // ------------------------------------------------------------
  // 장면 고르기 (순수 함수 — 테스트 대상)
  // opts.growthFn(workouts, muscleKey, now) → { growthPct } | null
  // 반환: { scene, label, pct|null, minutes?, source, items, stats } | null
  // ------------------------------------------------------------
  function pickScene(workout, workouts, opts) {
    if (!workout) return null;
    const o = opts || {};
    const loads = mergeBackLoad(o.loads || sessionLoads(workout));
    const trained = Object.keys(loads).filter((m) => loads[m] > 0 && sceneForMuscle(m, loads));

    const growthFn = o.growthFn !== undefined ? o.growthFn
      : ((typeof MuscleGrowthTracker !== 'undefined' && MuscleGrowthTracker.computeMuscleGrowth)
        ? MuscleGrowthTracker.computeMuscleGrowth : null);
    const now = o.now || (workout.date ? toMidday(workout.date) : new Date());
    const minutes = getCardioMinutes(workout, o);
    const stats = sessionStats(workout, workouts, o);
    const byOrder = (a, b) => SCENE_ORDER.indexOf(a) - SCENE_ORDER.indexOf(b);

    const growthByMuscle = collectGrowth(trained, workouts, growthFn, now);
    const items = itemsFromLoads(loads, growthByMuscle, minutes, workout, o);

    if (trained.length) {
      // 1) 개별 근육 성장률 최대, 동점이면 자극량
      const growthMuscles = Object.keys(growthByMuscle).sort(byOrder);
      if (growthMuscles.length) {
        const best = growthMuscles.reduce((acc, m) => (
          growthByMuscle[m] > growthByMuscle[acc]
          || (growthByMuscle[m] === growthByMuscle[acc] && (loads[m] || 0) > (loads[acc] || 0)) ? m : acc
        ));
        const scene = sceneForMuscle(best, loads);
        return {
          scene,
          label: SCENES[scene].label,
          pct: growthByMuscle[best],
          source: 'growth',
          items,
          stats,
        };
      }

      // 2) 성장 데이터 없음 → 가장 많이 자극한 개별 부위
      const loadMuscles = trained.slice().sort(byOrder);
      const top = loadMuscles.reduce((acc, m) => (loads[m] > loads[acc] ? m : acc));
      const scene = sceneForMuscle(top, loads);
      return { scene, label: SCENES[scene].label, pct: null, source: 'trained', items, stats };
    }

    // 3) 근력 장면 없음 → 유산소 분이 있으면 유산소 장면
    if (minutes > 0) {
      return {
        scene: 'cardio',
        label: SCENES.cardio.label,
        pct: null,
        minutes,
        source: 'cardio',
        items,
        stats,
      };
    }

    // 4) 근력·유산소 없음 → 스트레칭/모빌리티를 했으면 스트레칭 장면
    if (hasMobilityWork(workout, o)) {
      return {
        scene: 'mobility',
        label: SCENES.mobility.label,
        pct: null,
        source: 'mobility',
        items,
        stats,
      };
    }
    return null;
  }

  // ------------------------------------------------------------
  // UI
  // ------------------------------------------------------------
  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${OVERLAY_ID} {
        position: fixed; inset: 0; z-index: 12200;
        background: #000;
        display: flex; align-items: center; justify-content: center;
        /* 처음부터 불투명: 페이드 인 중에 홈 화면이 비치지 않게 한다 */
        opacity: 1;
        -webkit-tap-highlight-color: transparent;
        touch-action: manipulation;
        overscroll-behavior: contain;
      }
      #${OVERLAY_ID} .wcv-media {
        position: absolute; inset: 0; width: 100%; height: 100%;
        object-fit: cover; background: #000;
      }
      #${OVERLAY_ID} .wcv-shade {
        position: absolute; inset: 0; pointer-events: none;
        background:
          linear-gradient(90deg, rgba(0,0,0,.78) 0%, rgba(0,0,0,.55) 34%, rgba(0,0,0,.18) 54%, rgba(0,0,0,0) 70%),
          linear-gradient(180deg, rgba(0,0,0,.4) 0%, rgba(0,0,0,0) 22%),
          linear-gradient(0deg, rgba(0,0,0,.5) 0%, rgba(0,0,0,0) 32%);
      }
      #${OVERLAY_ID} .wcv-text {
        position: absolute; inset: 0; pointer-events: none;
      }
      #${OVERLAY_ID} .wcv-panel {
        position: absolute;
        left: calc(env(safe-area-inset-left, 0px) + 16px);
        top: calc(env(safe-area-inset-top, 0px) + 52px);
        width: min(220px, 56vw);
        text-align: left;
      }
      #${OVERLAY_ID} .wcv-headline-row {
        display: flex; align-items: stretch; gap: 8px;
      }
      #${OVERLAY_ID} .wcv-accent {
        width: 3px; border-radius: 2px; flex-shrink: 0;
        background: var(--wcv-color, ${TEAL});
        box-shadow: 0 0 10px var(--wcv-color, ${TEAL});
      }
      #${OVERLAY_ID} .wcv-headline {
        font-size: clamp(18px, 5.5vw, 24px); font-weight: 900;
        color: #fff; line-height: 1.25; letter-spacing: -.02em;
        text-shadow: 0 2px 12px rgba(0,0,0,.75);
        word-break: keep-all;
      }
      #${OVERLAY_ID} .wcv-highlight {
        margin-top: 10px;
        font-size: clamp(16px, 5vw, 22px); font-weight: 900; line-height: 1.15;
        color: var(--wcv-color, ${TEAL});
        text-shadow: 0 0 14px var(--wcv-color, ${TEAL}), 0 2px 8px rgba(0,0,0,.7);
        word-break: keep-all;
      }
      #${OVERLAY_ID} .wcv-stats { margin-top: 14px; display: flex; flex-direction: column; gap: 10px; }
      #${OVERLAY_ID} .wcv-stat-label {
        display: flex; align-items: center; gap: 5px;
        font-size: 11px; font-weight: 700; letter-spacing: .02em;
        color: rgba(255,255,255,.55);
      }
      #${OVERLAY_ID} .wcv-stat-label svg { flex-shrink: 0; opacity: .85; }
      #${OVERLAY_ID} .wcv-stat-row { display: flex; align-items: baseline; gap: 4px; margin-top: 1px; }
      #${OVERLAY_ID} .wcv-stat-val {
        font-size: clamp(18px, 5.2vw, 24px); font-weight: 800; color: #fff; line-height: 1.1;
        text-shadow: 0 2px 8px rgba(0,0,0,.65);
      }
      #${OVERLAY_ID} .wcv-stat-unit {
        font-size: 12px; font-weight: 700; color: rgba(255,255,255,.7);
      }
      #${OVERLAY_ID} .wcv-chips {
        position: absolute;
        left: calc(env(safe-area-inset-left, 0px) + 16px);
        right: calc(env(safe-area-inset-right, 0px) + 16px);
        bottom: calc(env(safe-area-inset-bottom, 0px) + 22px);
        display: flex; flex-wrap: wrap; gap: 6px;
        max-width: calc(100% - 32px);
        align-content: flex-end;
      }
      #${OVERLAY_ID}.wcv-poster-mode .wcv-chips {
        bottom: calc(env(safe-area-inset-bottom, 0px) + 84px);
      }
      #${OVERLAY_ID} .wcv-chip {
        display: inline-flex; align-items: center;
        padding: 4px 9px; border-radius: 999px;
        font-size: 11px; font-weight: 700; line-height: 1.2;
        color: var(--wcv-chip, ${TEAL});
        background: rgba(0,0,0,.78);
        border: 1px solid color-mix(in srgb, var(--wcv-chip, ${TEAL}) 80%, #fff 10%);
        text-shadow: 0 1px 4px rgba(0,0,0,.7);
        word-break: keep-all;
      }
      #${OVERLAY_ID} .wcv-chips--dense .wcv-chip { font-size: 10px; padding: 3px 7px; }
      #${OVERLAY_ID} .wcv-chip-more {
        color: rgba(255,255,255,.85);
        border-color: rgba(255,255,255,.35);
      }
      #${OVERLAY_ID} .wcv-fade {
        opacity: 0; transform: translateY(8px);
        transition: opacity .4s ease, transform .4s ease;
        transition-delay: var(--wcv-delay, 0ms);
      }
      #${OVERLAY_ID} .wcv-text.show .wcv-fade { opacity: 1; transform: none; }
      #${OVERLAY_ID} .wcv-confetti { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
      #${OVERLAY_ID} .wcv-confetti-piece {
        position: absolute; top: 18%; left: 22%;
        width: 6px; height: 10px; border-radius: 1px;
        opacity: .95;
        animation: wcv-confetti 1.15s ease-out forwards;
      }
      @keyframes wcv-confetti {
        to { transform: translate(var(--dx), var(--dy)) rotate(var(--rot)); opacity: 0; }
      }
      #${OVERLAY_ID} .wcv-skip {
        position: absolute; right: 14px;
        top: calc(env(safe-area-inset-top, 0px) + 14px);
        min-height: 40px; padding: 8px 16px; border-radius: 999px;
        border: 1px solid rgba(255,255,255,.35);
        background: rgba(0,0,0,.45); color: #fff;
        font-size: 14px; font-weight: 700;
        pointer-events: auto;
      }
      #${OVERLAY_ID} .wcv-ok {
        position: absolute; left: 50%; transform: translateX(-50%);
        bottom: calc(env(safe-area-inset-bottom, 0px) + 28px);
        min-width: 160px; min-height: 48px; padding: 12px 28px; border-radius: 999px;
        border: 0; background: var(--wcv-color, ${TEAL}); color: #0b0b10;
        font-size: 16px; font-weight: 800;
        pointer-events: auto;
      }
      #${OVERLAY_ID} .wcv-ok[hidden], #${OVERLAY_ID} .wcv-media[hidden] { display: none; }
      #${OVERLAY_ID}.wcv-reduced .wcv-fade,
      #${OVERLAY_ID}.wcv-reduced .wcv-text {
        transition: none; opacity: 1; transform: none;
      }
      @media (prefers-reduced-motion: reduce) {
        #${OVERLAY_ID} .wcv-text, #${OVERLAY_ID} .wcv-fade { transition: none; }
        #${OVERLAY_ID} .wcv-confetti-piece { animation: none; display: none; }
      }
    `;
    document.head.appendChild(style);
  }

  function clearTimers() {
    if (!active) return;
    active.timers.forEach((t) => window.clearTimeout(t));
    active.timers = [];
  }


  function stopVideo(video) {
    if (!video) return;
    try { video.pause(); } catch (e) { /* ignore */ }
    video.removeAttribute('src');
    try { video.load(); } catch (e) { /* ignore */ }
  }

  // reason: 'tap' | 'escape' | 'ended' | 'replace' | 'api'
  // 이어서 근육 반짝 화면이 뜨는 경우: 반짝 화면을 먼저 깔고(아래층, 불투명), 영상 화면은 그 위에서
  // 잠깐 사라지게 한다 → 두 화면 사이에 홈 화면이 한 프레임도 비치지 않는다.
  function hide(reason) {
    if (!active) return false;
    const { overlay, video, onKey, pick, source } = active;
    clearTimers();
    document.removeEventListener('keydown', onKey, true);
    active = null;
    const why = typeof reason === 'string' ? reason : 'api';
    let handoff = false;
    if (source && source.workout && why !== 'replace') {
      try {
        document.dispatchEvent(new CustomEvent(CLOSE_EVENT, {
          detail: { pick, workout: source.workout, workouts: source.workouts, reason: why },
        }));
      } catch (e) { /* ignore */ }
      try {
        handoff = typeof WorkoutSparkleFinale !== 'undefined' && !!WorkoutSparkleFinale.isOpen && WorkoutSparkleFinale.isOpen();
      } catch (e) { handoff = false; }
    }
    const cleanup = () => {
      stopVideo(video);
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    };
    if (handoff && overlay && overlay.parentNode) {
      overlay.style.pointerEvents = 'none';
      overlay.style.transition = `opacity ${HANDOFF_FADE_MS}ms ease`;
      window.requestAnimationFrame(() => { overlay.style.opacity = '0'; });
      window.setTimeout(cleanup, HANDOFF_FADE_MS + 60);
    } else {
      cleanup();
    }
    return true;
  }

  function burstConfetti(overlay) {
    const layer = overlay && overlay.querySelector('.wcv-confetti');
    if (!layer || overlay.classList.contains('wcv-reduced')) return;
    const colors = [LIME, TEAL, '#fff', '#ffd56a', '#ff6b6b'];
    let html = '';
    for (let i = 0; i < 16; i++) {
      const dx = Math.round((Math.random() - 0.15) * 220);
      const dy = Math.round(60 + Math.random() * 220);
      const rot = Math.round((Math.random() * 280) - 80);
      const x = Math.round(8 + Math.random() * 40);
      const y = Math.round(8 + Math.random() * 28);
      const c = colors[i % colors.length];
      html += `<span class="wcv-confetti-piece" style="left:${x}%;top:${y}%;background:${c};--dx:${dx}px;--dy:${dy}px;--rot:${rot}deg;animation-delay:${(i * 18)}ms"></span>`;
    }
    layer.innerHTML = html;
  }

  function showText() {
    if (!active || active.textShown) return;
    active.textShown = true;
    const t = active.overlay.querySelector('.wcv-text');
    if (t) t.classList.add('show');
    if (!active.posterMode) burstConfetti(active.overlay);
  }

  function showPosterMode() {
    if (!active) return;
    const { overlay, video } = active;
    active.posterMode = true;
    overlay.classList.add('wcv-poster-mode');
    if (video) {
      try { video.pause(); } catch (e) { /* ignore */ }
      video.hidden = true;
    }
    const img = overlay.querySelector('.wcv-poster');
    if (img) img.hidden = false;
    const ok = overlay.querySelector('.wcv-ok');
    if (ok) ok.hidden = false;
    showText();
  }

  function renderPanel(copy) {
    const delayStat = 120;
    const headline = (copy.headlineLines || [copy.headline]).map((line) => escapeHtml(line)).join('<br>');
    const statsHtml = (copy.stats || []).map((st, i) => `
        <div class="wcv-stat wcv-fade" style="--wcv-delay:${delayStat + i * 50}ms">
          <div class="wcv-stat-label">${STAT_ICONS[st.key] || ''}<span>${escapeHtml(st.label)}</span></div>
          <div class="wcv-stat-row">
            <span class="wcv-stat-val">${escapeHtml(st.value)}</span>${st.unit ? `<span class="wcv-stat-unit">${escapeHtml(st.unit)}</span>` : ''}
          </div>
        </div>`).join('');
    const chipStart = delayStat + ((copy.stats || []).length * 50) + 40;
    const chips = copy.chips || [];
    const chipsHtml = chips.map((ch, i) => (
      `<span class="wcv-chip wcv-fade" style="--wcv-chip:${escapeHtml(ch.color)};--wcv-delay:${chipStart + i * 35}ms">${escapeHtml(ch.text)}</span>`
    )).join('') + (copy.moreCount > 0
      ? `<span class="wcv-chip wcv-chip-more wcv-fade" style="--wcv-delay:${chipStart + chips.length * 35}ms">+${copy.moreCount}</span>`
      : '');
    const dense = (chips.length + (copy.moreCount > 0 ? 1 : 0)) >= 7 ? ' wcv-chips--dense' : '';
    return `
      <div class="wcv-shade"></div>
      <div class="wcv-confetti" aria-hidden="true"></div>
      <div class="wcv-text">
        <div class="wcv-panel">
          <div class="wcv-headline-row wcv-fade" style="--wcv-delay:0ms">
            <div class="wcv-accent"></div>
            <div class="wcv-headline">${headline}</div>
          </div>
          <div class="wcv-highlight wcv-fade" style="--wcv-delay:80ms">${escapeHtml(copy.highlight.text)}</div>
          ${statsHtml ? `<div class="wcv-stats">${statsHtml}</div>` : ''}
        </div>
        ${chipsHtml ? `<div class="wcv-chips${dense}">${chipsHtml}</div>` : ''}
      </div>`;
  }

  // pick: { scene, label, pct, items?, stats? } — 디버그/수동 호출도 가능
  function show(pick, options) {
    if (typeof document === 'undefined' || !pick || !SCENES[pick.scene]) return false;
    const o = options || {};
    const now = Date.now();
    if (!o.force && now - lastShownAt < COOLDOWN_MS) return false;
    lastShownAt = now;
    variantFemale = o.gender != null ? o.gender === 'female' : profileIsFemale();
    hide('replace');
    ensureStyles();

    const scene = pick.scene;
    const copy = overlayCopy(pick);
    const color = copy.color;
    const bigText = copy.bigText;
    const kicker = copy.kicker;
    const reduced = o.reducedMotion != null ? !!o.reducedMotion : prefersReducedMotion();

    const overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `${copy.headline} ${copy.highlight.text}`);
    overlay.dataset.scene = scene;
    overlay.style.setProperty('--wcv-color', color);
    if (reduced) overlay.classList.add('wcv-reduced');
    overlay.innerHTML = `
      <img class="wcv-media wcv-poster" src="${posterUrl(scene)}" alt="" hidden>
      <video class="wcv-media wcv-video" muted playsinline webkit-playsinline preload="auto"
        poster="${posterUrl(scene)}" disablepictureinpicture></video>
      ${renderPanel(copy)}
      <button type="button" class="wcv-skip" data-wcv-close>건너뛰기</button>
      <button type="button" class="wcv-ok" data-wcv-close hidden>확인</button>`;

    const video = overlay.querySelector('video');
    // 오프라인 등으로 포스터도 못 받으면 깨진 이미지 아이콘 대신 어두운 배경+문구만 보인다
    const posterImg = overlay.querySelector('.wcv-poster');
    if (posterImg) posterImg.addEventListener('error', () => { posterImg.style.display = 'none'; });
    const onKey = (e) => { if (e.key === 'Escape') hide('escape'); };
    active = { overlay, video, timers: [], onKey, textShown: false, posterMode: false, scene, pick, source: o.source || null };

    // 아무 곳이나 탭하면 닫기 (버튼 포함)
    overlay.addEventListener('click', (e) => {
      e.stopPropagation();
      hide('tap');
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    // 다음 프레임에 페이드인
    window.requestAnimationFrame(() => { if (active && active.overlay === overlay) overlay.classList.add('show'); });

    if (reduced) {
      showPosterMode();
      return true;
    }

    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.addEventListener('timeupdate', () => {
      if (video.currentTime >= TEXT_AT_SEC) showText();
    });
    video.addEventListener('ended', () => {
      showText();
      if (!active || active.video !== video) return;
      active.timers.push(window.setTimeout(() => hide('ended'), AUTO_CLOSE_AFTER_END_MS));
    });
    video.addEventListener('error', () => { if (active && active.video === video) showPosterMode(); });
    video.src = videoUrl(scene);

    let started = false;
    video.addEventListener('playing', () => {
      if (started || !active || active.video !== video) return;
      started = true;
      // timeupdate가 드문 환경 대비 보조 타이머
      if (o.reveal) showText();
      else active.timers.push(window.setTimeout(showText, TEXT_AT_SEC * 1000 + 150));
    });

    try {
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => { if (active && active.video === video) showPosterMode(); });
      }
    } catch (e) {
      showPosterMode();
    }
    if (o.reveal) {
      showText();
    }
    // 4초 안에 재생 시작 못 하면 포스터+텍스트로
    active.timers.push(window.setTimeout(() => {
      if (active && active.video === video && !started) showPosterMode();
    }, 4000));
    return true;
  }

  function isOpen() { return !!active; }

  // ------------------------------------------------------------
  // 저장 감지 (WorkoutCompleteMap과 같은 캡처 단계 방식)
  // ------------------------------------------------------------
  function latestJustSaved() {
    let workouts = [];
    try {
      workouts = (typeof loadWorkouts === 'function') ? loadWorkouts() : [];
    } catch (e) {
      return null;
    }
    const completed = (workouts || []).filter((w) => w && !w.inProgress && w.date);
    if (!completed.length) return null;
    const ts = (w) => new Date(w.updatedAt || w.createdAt || 0).getTime() || 0;
    const latest = completed.reduce((acc, w) => (ts(w) >= ts(acc) ? w : acc));
    if (Date.now() - ts(latest) > RECENT_SAVE_MS) return null;
    return { workout: latest, workouts };
  }

  function handleSaved() {
    const found = latestJustSaved();
    if (!found) return false;
    let pick = null;
    try { pick = pickScene(found.workout, found.workouts); } catch (e) { pick = null; }
    if (!pick) return false;
    return show(pick, { source: found });
  }

  function savedAndClosed() {
    const modal = document.getElementById('modalOverlay');
    return !modal || !modal.classList.contains('show'); // 열려 있으면 검증 실패 등으로 저장되지 않음
  }

  // 저장 버튼 핸들러(저장 → 작성 창 닫기 → 홈 다시 그리기)는 같은 클릭 안에서 끝난다.
  // 작성 창이 닫히는 순간을 MutationObserver(마이크로태스크, 다음 화면이 그려지기 전)로 잡아서 바로
  // 영상 화면을 깐다 → 작성 창이 닫힌 뒤 홈 화면이 한두 프레임 비치는 일이 없다.
  function armImmediateShow() {
    const modal = document.getElementById('modalOverlay');
    if (!modal || !modal.classList.contains('show') || typeof MutationObserver === 'undefined') return;
    const mo = new MutationObserver(() => {
      if (modal.classList.contains('show')) return;
      mo.disconnect();
      handleSaved();
    });
    mo.observe(modal, { attributes: true, attributeFilter: ['class'] });
    window.setTimeout(() => mo.disconnect(), SAVE_DELAY_MS + 500);
  }

  // 위 경로가 못 잡은 경우를 위한 예전 방식 (쿨다운 덕분에 두 번 뜨지 않는다)
  function onClickCapture(e) {
    const saveBtn = e.target && e.target.closest && e.target.closest('#saveBtn');
    if (!saveBtn || saveBtn.disabled) return;
    armImmediateShow();
    window.setTimeout(() => {
      if (!savedAndClosed()) return;
      handleSaved();
    }, SAVE_DELAY_MS);
  }

  function init() {
    if (initialized || typeof document === 'undefined') return false;
    initialized = true;
    document.addEventListener('click', onClickCapture, true);
    return true;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  const api = {
    init,
    show,
    hide,
    isOpen,
    pickScene,
    sceneForMuscle,
    colorForPct,
    formatPct,
    formatMinutes,
    formatVolume,
    overlayCopy,
    sessionStats,
    getCardioMinutes,
    hasMobilityWork,
    handleSaved,
    SCENES,
    SCENE_ORDER,
    MUSCLE_TO_SCENE,
    CHIP_CAP,
    LIME,
    TEAL,
    CELEBRATE_ASSET_VERSION,
    CLOSE_EVENT,
    videoUrl,
    posterUrl,
    profileIsFemale,
    FEMALE_ASSET_DIR,
  };
  if (typeof window !== 'undefined') window.WorkoutCelebrateVideo = api;
  return api;
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WorkoutCelebrateVideo;
