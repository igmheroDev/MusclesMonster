// ============================================================
// RECOVR - 운동 완료 "근육 반짝" 마무리 (독립 모듈)
// 축하 영상(WorkoutCelebrateVideo)이 닫히면 이어서, 오늘 운동한 근육이
// 실제 운동 순서대로 한 세트씩 분홍-금빛으로 차오르고(+1, 마지막에 "+N세트"),
// 마지막에 오늘의 결과(통계·부위별 세트·운동별 무게×횟수·지난번 대비)를 보여준다.
// - 데이터: 저장된 실제 세션 (순서 = 운동 순서, 세트 = 완료 세트)
// - 앞모습 일러스트만 있다: 등·둔근·햄스트링만 한 날은 몸 전체 오라 + 부위 태그
// - 화면 상태는 render(t) 하나로 결정 → 탭하면 바로 결과로 건너뛰기, 움직임 줄이기면 결과만
// - 약한 GPU: 처음 프레임이 느리면 lite (blend·blur·그림자 끔, 파티클 절반)
// - 강한 하얀 섬광 없음, 마지막에 은은한 반짝 1번
// 다른 모듈은 고치지 않는다. 축하 영상이 보내는 'workout-celebrate:closed' 이벤트만 듣는다.
// ============================================================

const WorkoutSparkleFinale = (() => {
  const STYLE_ID = 'workout-sparkle-finale-styles';
  const OVERLAY_ID = 'wsfOverlay';
  const ASSET_DIR = 'assets/celebrate/sparkle/';
  const FEMALE_ASSET_DIR = 'assets/celebrate/female/sparkle/'; // 프로필 성별 female → 여자 일러스트·마스크
  const SETTINGS_KEY = 'recovr_settings_v1';
  // 축하 영상과 같은 버전 문자열 (서비스워커 목록의 ?v= 와 맞춘다)
  const ASSET_VERSION = 'shoujo4';
  const CLOSE_EVENT = 'workout-celebrate:closed';
  const Z_INDEX = 12150; // 영상(12200) 아래, 운동 완료 요약(12100) 위

  const MASK_IDS = ['chest', 'shoulders', 'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'quads', 'calves'];
  const DARK_MASKS = { quads: true, calves: true }; // 타이츠(어두운 면) 위

  // 부위 묶음 → 라벨 / 앞모습 마스크 (null = 앞모습에 안 보이는 뒤쪽 부위)
  const GROUPS = {
    chest:      { label: '가슴',     mask: 'chest' },
    shoulder:   { label: '어깨',     mask: 'shoulders' },
    biceps:     { label: '이두',     mask: 'biceps' },
    triceps:    { label: '삼두',     mask: 'triceps' },
    forearms:   { label: '전완',     mask: 'forearms' },
    abs:        { label: '복근',     mask: 'abs' },
    obliques:   { label: '복사근',   mask: 'obliques' },
    quads:      { label: '대퇴사두', mask: 'quads' },
    adductors:  { label: '내전근',   mask: 'quads' },
    calves:     { label: '종아리',   mask: 'calves' },
    lats:       { label: '광배',     mask: null },
    traps:      { label: '승모근',   mask: null },
    lower_back: { label: '기립근',   mask: null },
    back:       { label: '등',       mask: null },
    glutes:     { label: '둔근',     mask: null },
    hamstrings: { label: '햄스트링', mask: null },
  };
  const MUSCLE_TO_GROUP = {
    chest: 'chest',
    shoulder: 'shoulder', front_delts: 'shoulder', side_delts: 'shoulder', rear_delts: 'shoulder',
    biceps: 'biceps', triceps: 'triceps', forearms: 'forearms',
    core: 'abs', abs: 'abs', obliques: 'obliques',
    quads: 'quads', adductors: 'adductors', calves: 'calves',
    lats: 'lats', traps: 'traps', lower_back: 'lower_back', back: 'back',
    glutes: 'glutes', hamstrings: 'hamstrings',
  };

  // scripts/sparkle/build_sparkle_assets.py 가 만든 points.json 과 같아야 한다 (테스트가 확인).
  // 좌표는 일러스트(9:16) 기준 0~1. _keepout: 얼굴·왼주먹·오른주먹 (글자 금지 영역)
  const POINTS = {"_keepout":[[0.5208,0.0859,0.7326,0.2422],[0.3403,0.1465,0.5104,0.209],[0.7743,0.1465,0.9201,0.209]],"_size":[576,1024],"chest":{"c":[0.63,0.3009],"bbox":[0.4861,0.2625,0.775,0.3391],"p":[[0.5597,0.332],[0.5722,0.3062],[0.6944,0.3008],[0.7333,0.3289],[0.5181,0.2703],[0.5444,0.2828],[0.6708,0.2641],[0.5222,0.3195],[0.5528,0.3227],[0.6194,0.2867],[0.5917,0.3281],[0.7083,0.2875],[0.5806,0.3234],[0.5556,0.3094],[0.525,0.3266],[0.5569,0.3133]]},"shoulders":{"c":[0.6506,0.2663],"bbox":[0.4167,0.2406,0.8653,0.2953],"p":[[0.4431,0.2516],[0.4625,0.2828],[0.4583,0.2836],[0.5167,0.2641],[0.4847,0.2938],[0.4903,0.2805],[0.4458,0.275],[0.4986,0.293],[0.8319,0.2586],[0.4792,0.2797],[0.4653,0.2539],[0.7972,0.2703],[0.8097,0.2656],[0.4875,0.2492],[0.4806,0.2711],[0.4736,0.268]]},"biceps":{"c":[0.5903,0.2647],"bbox":[0.2958,0.2398,0.9778,0.2852],"p":[[0.9514,0.2766],[0.3722,0.2828],[0.3417,0.2695],[0.3542,0.2609],[0.3819,0.2648],[0.3792,0.2789],[0.9361,0.2531],[0.3653,0.2406],[0.3611,0.2492],[0.9139,0.2555],[0.3861,0.2539],[0.9153,0.2602],[0.375,0.2422],[0.4194,0.2719],[0.3681,0.2844],[0.9389,0.2727]]},"triceps":{"c":[0.6183,0.2875],"bbox":[0.2931,0.2703,0.9833,0.3055],"p":[[0.3347,0.2773],[0.3806,0.2844],[0.9417,0.2812],[0.3569,0.2898],[0.3958,0.2969],[0.9778,0.2773],[0.3375,0.2914],[0.9319,0.2914],[0.3611,0.2898],[0.3236,0.2852],[0.3694,0.2758],[0.4458,0.2906],[0.4333,0.2875],[0.425,0.2883],[0.3611,0.293],[0.8722,0.2898]]},"forearms":{"c":[0.5847,0.2337],"bbox":[0.2917,0.1977,0.95,0.2742],"p":[[0.9361,0.225],[0.3708,0.2281],[0.3153,0.2664],[0.9472,0.243],[0.3917,0.218],[0.3986,0.2039],[0.9319,0.2656],[0.3444,0.2367],[0.3833,0.2078],[0.3181,0.268],[0.3361,0.2281],[0.9208,0.2297],[0.8972,0.2117],[0.3861,0.2164],[0.9333,0.2531],[0.3375,0.2359]]},"abs":{"c":[0.6238,0.3916],"bbox":[0.5514,0.3367,0.6972,0.4547],"p":[[0.5819,0.3977],[0.5986,0.3969],[0.65,0.3781],[0.5694,0.3688],[0.6125,0.3594],[0.6708,0.3578],[0.6222,0.3648],[0.6736,0.4328],[0.6111,0.4453],[0.675,0.3438],[0.65,0.4469],[0.5722,0.3547],[0.6069,0.4359],[0.5708,0.4172],[0.5889,0.4398],[0.6944,0.3953]]},"obliques":{"c":[0.6092,0.3914],"bbox":[0.4875,0.3344,0.7528,0.457],"p":[[0.5306,0.4172],[0.525,0.3695],[0.5097,0.3797],[0.5278,0.4484],[0.7014,0.343],[0.4944,0.3406],[0.5139,0.3867],[0.7333,0.3492],[0.5083,0.3398],[0.6958,0.3828],[0.6972,0.4383],[0.5056,0.4219],[0.6931,0.4203],[0.4986,0.4266],[0.7514,0.3742],[0.7014,0.3953]]},"quads":{"c":[0.5958,0.5723],"bbox":[0.4375,0.4695,0.7556,0.6922],"p":[[0.6806,0.6906],[0.5194,0.5836],[0.6708,0.6234],[0.4958,0.6188],[0.4431,0.5727],[0.7222,0.5742],[0.5208,0.6609],[0.5708,0.5422],[0.6708,0.668],[0.5472,0.5031],[0.4611,0.6211],[0.7222,0.6289],[0.4875,0.5336],[0.4889,0.6594],[0.6639,0.5523],[0.7042,0.4719]]},"calves":{"c":[0.6204,0.766],"bbox":[0.4528,0.6961,0.7903,0.8508],"p":[[0.525,0.8195],[0.7,0.7133],[0.7264,0.7453],[0.5375,0.7391],[0.7167,0.7227],[0.5333,0.7109],[0.4875,0.8289],[0.4556,0.7438],[0.7486,0.7242],[0.7569,0.7289],[0.7264,0.7492],[0.4903,0.8375],[0.4847,0.7289],[0.7278,0.7938],[0.7278,0.725],[0.5514,0.7719]]}};
  // scripts/sparkle/points-female.json 과 같아야 한다 (test-workout-sparkle-finale.js 가 확인)
  const POINTS_FEMALE = {"_keepout":[[0.5156,0.0898,0.75,0.2344],[0.4028,0.1543,0.5035,0.2051],[0.7726,0.1514,0.8767,0.2021]],"_size":[576,1024],"chest":{"c":[0.6333,0.2883],"bbox":[0.5208,0.2562,0.7458,0.3195],"p":[[0.6694,0.3141],[0.5736,0.293],[0.6694,0.2883],[0.7014,0.3117],[0.6819,0.2617],[0.7153,0.2727],[0.6819,0.257],[0.6069,0.3039],[0.6889,0.3062],[0.6014,0.2766],[0.6361,0.3109],[0.6222,0.2773],[0.6597,0.307],[0.6486,0.2953],[0.6708,0.3094],[0.7,0.2984]]},"shoulders":{"c":[0.6302,0.272],"bbox":[0.4667,0.2484,0.8,0.2977],"p":[[0.5,0.2586],[0.5292,0.2859],[0.5014,0.2867],[0.5542,0.2703],[0.5375,0.2961],[0.4847,0.2844],[0.5111,0.2797],[0.5292,0.2953],[0.5181,0.2656],[0.5069,0.2836],[0.4708,0.2609],[0.7639,0.2758],[0.7319,0.2719],[0.7597,0.2562],[0.5125,0.2766],[0.7625,0.2734]]},"biceps":{"c":[0.655,0.2643],"bbox":[0.3153,0.2477,0.9681,0.2781],"p":[[0.4722,0.2727],[0.8222,0.2766],[0.8264,0.2672],[0.3278,0.2617],[0.8,0.2641],[0.3819,0.2742],[0.9292,0.2562],[0.9125,0.2484],[0.8139,0.2539],[0.8764,0.2578],[0.3944,0.257],[0.8681,0.2609],[0.9,0.25],[0.95,0.2688],[0.8764,0.2773],[0.9278,0.2695]]},"triceps":{"c":[0.6434,0.2888],"bbox":[0.3111,0.2781,0.9708,0.3016],"p":[[0.8944,0.2805],[0.45,0.2859],[0.8236,0.2836],[0.3861,0.2906],[0.8792,0.2961],[0.3903,0.2812],[0.8778,0.2914],[0.4861,0.2922],[0.3917,0.2906],[0.3167,0.2867],[0.9167,0.2797],[0.4431,0.2914],[0.9236,0.2883],[0.8569,0.2891],[0.8042,0.293],[0.7944,0.2906]]},"forearms":{"c":[0.6089,0.2357],"bbox":[0.3,0.1992,0.9806,0.2742],"p":[[0.3278,0.2281],[0.9,0.2305],[0.975,0.2664],[0.9569,0.2453],[0.3667,0.2203],[0.3542,0.2055],[0.9458,0.2664],[0.9167,0.2391],[0.3667,0.2094],[0.9667,0.268],[0.3639,0.2305],[0.3292,0.2328],[0.3444,0.2141],[0.3528,0.2188],[0.9319,0.2555],[0.9097,0.2383]]},"abs":{"c":[0.6196,0.4081],"bbox":[0.5722,0.3812,0.6667,0.4352],"p":[[0.6639,0.4109],[0.625,0.4109],[0.6514,0.4016],[0.6236,0.3969],[0.6375,0.3922],[0.6569,0.3914],[0.5944,0.3953],[0.6153,0.4281],[0.5931,0.4328],[0.6361,0.3844],[0.5944,0.4336],[0.6194,0.3898],[0.6361,0.4289],[0.6514,0.4203],[0.6333,0.4305],[0.6597,0.4102]]},"obliques":{"c":[0.6224,0.41],"bbox":[0.525,0.3836,0.7208,0.4367],"p":[[0.6722,0.4219],[0.6931,0.4],[0.5722,0.4055],[0.6736,0.4344],[0.5653,0.3867],[0.6917,0.3852],[0.6986,0.4086],[0.6875,0.3898],[0.5597,0.3852],[0.6806,0.407],[0.5792,0.4312],[0.5417,0.4242],[0.6681,0.4234],[0.7069,0.4258],[0.5556,0.4031],[0.7042,0.4125]]},"quads":{"c":[0.6256,0.5943],"bbox":[0.4611,0.5031,0.7931,0.7039],"p":[[0.7806,0.7023],[0.6597,0.6031],[0.7694,0.6406],[0.7194,0.6359],[0.675,0.593],[0.525,0.5953],[0.7458,0.6766],[0.6611,0.5656],[0.5361,0.6836],[0.7222,0.5312],[0.5819,0.6383],[0.7681,0.6461],[0.5931,0.5578],[0.7375,0.675],[0.6986,0.575],[0.7056,0.5055]]},"calves":{"c":[0.6545,0.7775],"bbox":[0.4806,0.7094,0.8292,0.8594],"p":[[0.5097,0.8312],[0.8083,0.7242],[0.5417,0.757],[0.8167,0.75],[0.5014,0.7344],[0.7792,0.7219],[0.5208,0.8398],[0.7528,0.7547],[0.5361,0.7359],[0.55,0.7406],[0.5472,0.7609],[0.7903,0.8477],[0.7583,0.7398],[0.5347,0.8062],[0.5194,0.7367],[0.7931,0.7836]]}};
  let variantFemale = false;
  function curPoints() { return variantFemale ? POINTS_FEMALE : POINTS; }
  function profileIsFemale() {
    try {
      if (typeof localStorage === 'undefined') return false;
      const raw = localStorage.getItem(SETTINGS_KEY);
      const st = raw ? JSON.parse(raw) : null;
      return !!(st && st.profile && st.profile.gender === 'female');
    } catch (e) { return false; }
  }

  // ------------------------------------------------------------
  // 데이터 (순수 함수 — 테스트 대상)
  // ------------------------------------------------------------
  function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
  function round1(n) { return Math.round(n * 10) / 10; }
  function fmtKg(n) { const r = round1(num(n)); return Number.isInteger(r) ? String(r) : r.toFixed(1); }
  function fmtNum(n) { return Math.round(num(n)).toLocaleString('ko-KR'); }
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function isDuration(ex) { return !!ex && ex.mode === 'duration'; }

  // 완료 세트 [{weight, reps}] (근력) — setDetails 없으면 weight/reps/sets 로
  function strengthSets(ex) {
    if (!ex || isDuration(ex)) return [];
    if (Array.isArray(ex.setDetails) && ex.setDetails.length) {
      return ex.setDetails.filter((s) => s && s.completed)
        .map((s) => ({ weight: num(s.weight), reps: Math.max(0, Math.round(num(s.reps))) }));
    }
    const n = Math.max(0, parseInt(ex.sets, 10) || 0);
    return Array.from({ length: n }, () => ({ weight: num(ex.weight), reps: Math.max(0, Math.round(num(ex.reps))) }));
  }

  function durationSetList(ex) {
    if (!isDuration(ex)) return [];
    if (Array.isArray(ex.durationSets) && ex.durationSets.length) {
      return ex.durationSets.filter((s) => s && s.completed).map((s) => ({ seconds: Math.max(0, num(s.seconds)) }));
    }
    return [];
  }

  function setCount(ex) {
    return isDuration(ex) ? durationSetList(ex).length : strengthSets(ex).length;
  }

  function volumeOf(ex) {
    return strengthSets(ex).reduce((s, x) => s + x.weight * x.reps, 0);
  }

  function fmtSeconds(sec) {
    const s = Math.round(num(sec));
    if (s <= 0) return '';
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m && r) return `${m}분 ${r}초`;
    if (m) return `${m}분`;
    return `${r}초`;
  }

  function range(list, fmt) {
    const lo = Math.min(...list);
    const hi = Math.max(...list);
    return lo === hi ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`;
  }

  // 운동 한 줄 요약: "60kg × 10회 × 4세트", "55–60kg × 8–10회 · 4세트", "맨몸 12회 × 3세트", "3세트 · 1분 30초"
  function exerciseSummary(ex) {
    if (isDuration(ex)) {
      const ds = durationSetList(ex);
      const total = ds.reduce((s, x) => s + x.seconds, 0);
      if (ds.length) {
        const t = fmtSeconds(total);
        return t ? `${ds.length}세트 · ${t}` : `${ds.length}세트`;
      }
      const min = Math.round(num(ex.durationMin) || num(ex.duration));
      return min > 0 ? `${min}분` : '';
    }
    const sets = strengthSets(ex);
    if (!sets.length) return '';
    const ws = sets.map((s) => s.weight);
    const rs = sets.map((s) => s.reps);
    const allSame = Math.min(...ws) === Math.max(...ws) && Math.min(...rs) === Math.max(...rs);
    const n = sets.length;
    const noWeight = Math.max(...ws) <= 0;
    const wPart = noWeight ? '맨몸' : `${range(ws, fmtKg)}kg`;
    const rPart = `${range(rs, String)}회`;
    if (allSame) return noWeight ? `${rPart} × ${n}세트` : `${wPart} × ${rPart} × ${n}세트`;
    return noWeight ? `${rPart} · ${n}세트` : `${wPart} × ${rPart} · ${n}세트`;
  }

  // 세트별 무게×횟수 (진행 카드용)
  function setLine(set) {
    if (!set) return '';
    if (set.seconds != null) return fmtSeconds(set.seconds);
    return set.weight > 0 ? `${fmtKg(set.weight)}kg × ${set.reps}회` : `${set.reps}회`;
  }

  function bestSet(sets) {
    return sets.reduce((acc, s) => {
      if (!acc) return s;
      if (s.weight > acc.weight) return s;
      if (s.weight === acc.weight && s.reps > acc.reps) return s;
      return acc;
    }, null);
  }

  // 지난번 같은 운동과 비교: 최고 무게 → 같은 무게면 횟수 → 볼륨
  // { kind: 'up'|'down'|'same'|'new', text }
  function exerciseDelta(ex, prevEx) {
    if (!ex) return null;
    if (!prevEx) return { kind: 'new', text: '첫 기록' };
    if (isDuration(ex)) {
      const a = durationSetList(ex).reduce((s, x) => s + x.seconds, 0) || num(ex.durationMin) * 60;
      const b = durationSetList(prevEx).reduce((s, x) => s + x.seconds, 0) || num(prevEx.durationMin) * 60;
      if (!a || !b) return null;
      if (a > b) return { kind: 'up', text: `+${fmtSeconds(a - b)}` };
      if (a < b) return { kind: 'down', text: `−${fmtSeconds(b - a)}` };
      return { kind: 'same', text: '지난번과 같음' };
    }
    const cur = strengthSets(ex);
    const prev = strengthSets(prevEx);
    if (!cur.length || !prev.length) return null;
    const bc = bestSet(cur);
    const bp = bestSet(prev);
    if (bc.weight > 0 || bp.weight > 0) {
      if (bc.weight > bp.weight) return { kind: 'up', text: `+${fmtKg(bc.weight - bp.weight)}kg` };
      if (bc.weight < bp.weight) return { kind: 'down', text: `−${fmtKg(bp.weight - bc.weight)}kg` };
      if (bc.reps > bp.reps) return { kind: 'up', text: `+${bc.reps - bp.reps}회` };
    } else if (bc.reps !== bp.reps) {
      return bc.reps > bp.reps
        ? { kind: 'up', text: `+${bc.reps - bp.reps}회` }
        : { kind: 'down', text: `−${bp.reps - bc.reps}회` };
    }
    const va = cur.reduce((s, x) => s + Math.max(x.weight, 1) * x.reps, 0);
    const vb = prev.reduce((s, x) => s + Math.max(x.weight, 1) * x.reps, 0);
    if (vb > 0) {
      const pct = Math.round(((va - vb) / vb) * 100);
      if (pct > 0) return { kind: 'up', text: `볼륨 +${pct}%` };
      if (pct < 0) return { kind: 'down', text: `볼륨 −${Math.abs(pct)}%` };
    }
    return { kind: 'same', text: '지난번과 같음' };
  }

  function stimulationFor(name, opts) {
    const o = opts || {};
    if (typeof o.stimFn === 'function') return o.stimFn(name) || {};
    try {
      if (typeof ExerciseMuscleMap !== 'undefined' && ExerciseMuscleMap.getStimulation) {
        const s = ExerciseMuscleMap.getStimulation(name) || {};
        if (Object.keys(s).length) return s;
      }
    } catch (e) { /* ignore */ }
    try {
      if (typeof getMusclesFromExerciseName === 'function') {
        const out = {};
        (getMusclesFromExerciseName(name) || []).forEach((m) => { out[m] = 2; });
        return out;
      }
    } catch (e) { /* ignore */ }
    return {};
  }

  // 운동 하나의 주동/보조 부위 묶음
  function exerciseGroups(name, opts) {
    const stim = stimulationFor(name, opts);
    const levels = {};
    Object.keys(stim).forEach((m) => {
      const g = MUSCLE_TO_GROUP[m];
      if (!g) return;
      levels[g] = Math.max(levels[g] || 0, num(stim[m]) || 2);
    });
    const keys = Object.keys(levels);
    if (!keys.length) return { primary: [], assist: [] };
    const top = Math.max(...keys.map((k) => levels[k]));
    const order = (a, b) => levels[b] - levels[a];
    return {
      primary: keys.filter((k) => levels[k] === top).sort(order),
      assist: keys.filter((k) => levels[k] < top && levels[k] >= 2).sort(order),
    };
  }

  function workoutTime(w) {
    const t = new Date(w && (w.updatedAt || w.createdAt || (w.date ? `${w.date}T12:00:00` : 0))).getTime();
    return Number.isFinite(t) ? t : 0;
  }
  function sortKey(w) { return `${(w && w.date) || ''}|${String(workoutTime(w)).padStart(15, '0')}`; }

  function normName(n) { return String(n || '').replace(/\s+/g, '').toLowerCase(); }

  // 이 세션보다 앞선 완료 운동들 (최근 → 과거)
  function previousWorkouts(workout, workouts) {
    const me = sortKey(workout);
    return (workouts || [])
      .filter((w) => w && w !== workout && !w.inProgress && w.date
        && !(w.createdAt && workout && w.createdAt === workout.createdAt)
        && sortKey(w) < me)
      .sort((a, b) => (sortKey(a) < sortKey(b) ? 1 : -1));
  }

  function findPrevExercise(name, prevList) {
    const key = normName(name);
    for (let i = 0; i < prevList.length; i++) {
      const ex = (prevList[i].exercises || []).find((e) => e && normName(e.name) === key && setCount(e) > 0);
      if (ex) return ex;
    }
    return null;
  }

  function fallbackStats(workout, workouts) {
    const exercises = (workout && workout.exercises) || [];
    let volume = 0;
    let sets = 0;
    exercises.forEach((ex) => { volume += volumeOf(ex); sets += setCount(ex); });
    return {
      volume,
      sets,
      durationMin: Math.max(0, parseInt(workout && workout.duration, 10) || 0),
      cardioMinutes: 0,
      calories: 0,
      workoutCount: (workouts || []).filter((w) => w && !w.inProgress).length,
    };
  }

  // 세션 전체 정리 → 타임라인·결과 화면이 쓰는 모델
  // opts: { stimFn, stats, pick }
  function buildSession(workout, workouts, opts) {
    const o = opts || {};
    const prevList = previousWorkouts(workout, workouts);
    const groupMap = {};
    const groupOrder = [];
    const steps = [];
    const rows = [];
    ((workout && workout.exercises) || []).forEach((ex) => {
      if (!ex || !ex.name) return;
      const n = setCount(ex);
      if (n <= 0) return;
      const { primary, assist } = exerciseGroups(ex.name, o);
      const touch = (g, kind) => {
        if (!groupMap[g]) {
          groupMap[g] = { id: g, label: GROUPS[g].label, mask: GROUPS[g].mask, sets: 0, assistSets: 0, exercises: [] };
          groupOrder.push(g);
        }
        if (kind === 'primary') groupMap[g].sets += n; else groupMap[g].assistSets += n;
        if (groupMap[g].exercises.indexOf(ex.name) < 0) groupMap[g].exercises.push(ex.name);
      };
      primary.forEach((g) => touch(g, 'primary'));
      assist.forEach((g) => touch(g, 'assist'));
      const prevEx = findPrevExercise(ex.name, prevList);
      const setList = isDuration(ex) ? durationSetList(ex) : strengthSets(ex);
      const row = {
        name: ex.name,
        sets: n,
        summary: exerciseSummary(ex),
        volume: volumeOf(ex),
        delta: exerciseDelta(ex, prevEx),
        primary,
        assist,
        setLines: (setList.length ? setList : Array.from({ length: n }, () => null)).map(setLine),
      };
      rows.push(row);
      steps.push(row);
    });
    const groups = groupOrder.map((g) => groupMap[g]);
    const main = groups.filter((g) => g.sets > 0);
    const frontLit = groups.filter((g) => g.mask && g.sets > 0);
    const backOnly = groups.length > 0 && frontLit.length === 0;
    const stats = o.stats || fallbackStats(workout, workouts);

    // 세션 볼륨: 같은 운동이 하나라도 있었던 가장 최근 세션과 비교
    let sessionDelta = null;
    const names = rows.map((r) => normName(r.name));
    const prevSession = prevList.find((w) => (w.exercises || []).some((e) => e && names.indexOf(normName(e.name)) >= 0));
    if (prevSession) {
      const pv = (prevSession.exercises || []).reduce((s, e) => s + volumeOf(e), 0);
      const cv = rows.reduce((s, r) => s + r.volume, 0);
      if (pv > 0 && cv > 0) {
        const pct = Math.round(((cv - pv) / pv) * 100);
        sessionDelta = {
          kind: pct > 0 ? 'up' : (pct < 0 ? 'down' : 'same'),
          pct,
          text: pct > 0 ? `지난 세션보다 볼륨 +${pct}%` : (pct < 0 ? `지난 세션보다 볼륨 −${Math.abs(pct)}%` : '지난 세션과 같은 볼륨'),
          prevDate: prevSession.date,
        };
      }
    }
    const ups = rows.filter((r) => r.delta && r.delta.kind === 'up').length;
    return {
      steps, rows, groups, mainGroups: main, backOnly, stats, sessionDelta,
      improvedCount: ups,
      totalSets: steps.reduce((s, r) => s + r.sets, 0),
      pick: o.pick || null,
    };
  }

  // 결과 화면 문구: 예전 축하 영상 오버레이(WorkoutCelebrateVideo.overlayCopy)와 같은 글·색·칩을 쓴다.
  // 거기에 자연스럽게 들어가는 것만 덧붙인다: 칩에 세트 수, 강조 줄 아래 작은 메모(부위 세트·지난 세션 대비).
  // 운동별 무게×횟수·지난번 대비는 반짝이 진행되는 동안 위 카드에 운동마다 나온다.
  const TEAL = '#1aa88a';
  const LIME = '#b8ff3d';

  function celebrateApi() {
    try {
      if (typeof WorkoutCelebrateVideo !== 'undefined' && WorkoutCelebrateVideo) return WorkoutCelebrateVideo;
    } catch (e) { /* ignore */ }
    return (typeof window !== 'undefined' && window.WorkoutCelebrateVideo) || null;
  }

  function fallbackCopy(model) {
    const st = model.stats || {};
    const n = Math.max(0, Math.round(num(st.workoutCount)));
    const top = model.mainGroups[0] || model.groups[0] || null;
    const stats = [];
    if (num(st.volume) > 0) stats.push({ key: 'volume', label: '볼륨', value: fmtNum(st.volume), unit: 'kg' });
    if (num(st.sets) > 0) stats.push({ key: 'sets', label: '세트', value: String(Math.round(num(st.sets))), unit: '' });
    if (num(st.durationMin) > 0) stats.push({ key: 'duration', label: '운동 시간', value: String(Math.round(num(st.durationMin))), unit: '분' });
    if (num(st.cardioMinutes) > 0) stats.push({ key: 'cardio', label: '유산소', value: String(Math.round(num(st.cardioMinutes))), unit: '분' });
    if (num(st.calories) > 0) stats.push({ key: 'calories', label: '칼로리', value: fmtNum(st.calories), unit: 'kcal' });
    return {
      kicker: '오늘의 운동',
      bigText: `${top ? top.label : '운동'} 완료!`,
      color: TEAL,
      headline: n > 0 ? `${n}번째 운동을 완료했어요` : '오늘 운동 완료!',
      headlineLines: n > 0 ? [`${n}번째 운동을`, '완료했어요'] : ['오늘 운동 완료!'],
      highlight: { text: `${top ? top.label : '운동'} 완료!`, color: TEAL },
      stats,
      chips: model.groups.filter((g) => g !== top).slice(0, 11).map((g) => ({ scene: g.id, text: `${g.label} 자극`, color: TEAL })),
      moreCount: 0,
    };
  }

  function resultCopy(model) {
    const pick = model.pick;
    const V = celebrateApi();
    let base = null;
    if (V && V.overlayCopy && pick && pick.scene) {
      try { base = V.overlayCopy({ ...pick, stats: model.stats }); } catch (e) { base = null; }
    }
    if (!base) base = fallbackCopy(model);
    const byId = {};
    model.groups.forEach((g) => { byId[g.id] = g; });
    const chips = (base.chips || []).map((c) => {
      const g = byId[c.scene];
      return { scene: c.scene, color: c.color, text: g && g.sets > 0 ? `${c.text} · ${g.sets}세트` : c.text };
    });
    const notes = [];
    const hlGroup = (pick && byId[pick.scene]) || model.mainGroups[0] || null;
    if (hlGroup && hlGroup.sets > 0) notes.push({ kind: 'plain', text: `${hlGroup.label} ${hlGroup.sets}세트` });
    if (model.sessionDelta) notes.push({ kind: model.sessionDelta.kind, text: model.sessionDelta.text });
    if (model.improvedCount > 0) notes.push({ kind: 'up', text: `기록 오른 운동 ${model.improvedCount}개` });
    return {
      kicker: base.kicker,
      headline: base.headline,
      headlineLines: base.headlineLines,
      highlight: base.highlight,
      color: base.color,
      stats: base.stats,
      notes,
      chips,
      moreCount: base.moreCount || 0,
    };
  }

  // ------------------------------------------------------------
  // 타임라인 (순수 함수)
  // ------------------------------------------------------------
  function buildTimeline(model) {
    const total = Math.max(1, model.totalSets);
    const stepCount = Math.max(1, model.steps.length);
    const interval = Math.min(0.40, Math.max(0.11, 5.0 / total));
    const gap = Math.min(0.22, 1.4 / stepCount);
    const T0 = 0.75;
    let cur = T0;
    const steps = model.steps.map((row) => {
      const ts = [];
      for (let i = 0; i < row.sets; i++) ts.push(cur + 0.12 + i * interval);
      const step = { row, t0: cur, ts, tEnd: ts[ts.length - 1] };
      cur = step.tEnd + interval + gap;
      return step;
    });
    const FIN = cur + 0.1;
    const GLINT = FIN + 1.6;
    const END = GLINT + 0.8;
    return { T0, steps, interval, FIN, GLINT, END };
  }

  // ------------------------------------------------------------
  // 글자 위치: 얼굴·주먹 금지 영역(떠오르는 경로 전체)과 겹치지 않게
  // rect·영역은 0~1 무대 좌표. rise = 위로 떠오르는 거리(0~1)
  // ------------------------------------------------------------
  function overlaps(a, b) { return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; }

  function placeLabel(anchor, w, h, rise, keepout) {
    const zones = keepout || curPoints()._keepout || [];
    const offs = [[0, 0], [0, 0.05], [-0.16, 0], [0.16, 0], [-0.16, 0.05], [0.16, 0.05], [0, 0.1], [-0.24, 0.02], [0.24, 0.02], [0, -0.05], [-0.3, 0.08]];
    for (let i = 0; i < offs.length; i++) {
      let cx = anchor[0] + offs[i][0];
      const cy = anchor[1] + offs[i][1];
      cx = Math.min(0.98 - w / 2, Math.max(0.02 + w / 2, cx));
      const rect = [cx - w / 2, cy - h / 2 - rise, cx + w / 2, cy + h / 2];
      if (rect[1] < 0.02 || rect[3] > 0.98) continue;
      if (!zones.some((z) => overlaps(rect, z))) return { x: cx, y: cy, moved: i > 0 };
    }
    return { x: Math.max(0.02 + w / 2, 0.24), y: Math.min(0.9, anchor[1] + 0.12), moved: true };
  }

  // 근육 글자 기준점: 양팔처럼 흩어진 근육은 화면 왼쪽(구부린 팔) 무리의 중심
  function labelAnchor(mask) {
    const p = curPoints()[mask];
    if (!p) return [0.3, 0.45];
    const bw = p.bbox[2] - p.bbox[0];
    if (bw < 0.3) return p.c.slice();
    const mid = (p.bbox[0] + p.bbox[2]) / 2;
    const left = p.p.filter((q) => q[0] < mid);
    if (!left.length) return p.c.slice();
    return [left.reduce((s, q) => s + q[0], 0) / left.length, left.reduce((s, q) => s + q[1], 0) / left.length];
  }

  // ------------------------------------------------------------
  // 화면
  // ------------------------------------------------------------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const eo3 = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const eoBack = (x) => { const v = clamp(x); const c = 1.7; return 1 + (c + 1) * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2); };
  const smooth = (x) => { const v = clamp(x); return v * v * (3 - 2 * v); };
  const seeded = (seed) => {
    let s = seed | 0;
    return () => {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function assetUrl(file) { return `${variantFemale ? FEMALE_ASSET_DIR : ASSET_DIR}${file}?v=${ASSET_VERSION}`; }
  function assetFiles() {
    const out = ['art.jpg', 'art-lit.jpg', 'aura.png'];
    MASK_IDS.forEach((m) => { out.push(`m_${m}.png`, `e_${m}.png`, `b_${m}.png`); });
    return out;
  }

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  }

  function guessLite() {
    try {
      const nav = window.navigator || {};
      const cores = num(nav.hardwareConcurrency);
      const mem = num(nav.deviceMemory);
      return (cores > 0 && cores <= 2) || (mem > 0 && mem <= 2) || (cores > 0 && cores <= 4 && mem > 0 && mem <= 4);
    } catch (e) { return false; }
  }

  const ICONS = {
    volume: '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path fill="currentColor" d="M1.5 6h2v4h-2V6zm11 0h2v4h-2V6zM4.5 4.5h7v7h-7v-7z"/></svg>',
    sets: '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path fill="currentColor" d="M2 3h12v2H2V3zm0 4h12v2H2V7zm0 4h12v2H2v-2z"/></svg>',
    duration: '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path fill="currentColor" d="M8 1.5A6.5 6.5 0 1 0 14.5 8 6.51 6.51 0 0 0 8 1.5zm0 11A4.5 4.5 0 1 1 12.5 8 4.5 4.5 0 0 1 8 12.5zM8.75 4h-1.5v4.2l2.8 1.7.8-1.3-2.1-1.25z"/></svg>',
    cardio: '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path fill="currentColor" d="M11.5 2.4c-1.2 0-2.2.7-2.7 1.7h-.6C7.7 3.1 6.7 2.4 5.5 2.4 3.6 2.4 2 3.9 2 5.9c0 3.6 5.1 6.9 6 7.4.9-.5 6-3.8 6-7.4 0-2-1.6-3.5-3.5-3.5z"/></svg>',
    calories: '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path fill="currentColor" d="M8.2 1.4s3.6 3.2 3.6 6.6A3.8 3.8 0 0 1 8 11.8 3.8 3.8 0 0 1 4.2 8c0-1.4.8-2.9 1.6-4.1C6.5 5.7 7 7 8 7c0-2 0-4.4.2-5.6z"/></svg>',
  };

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    const R = `#${OVERLAY_ID}`;
    style.textContent = `
      ${R} { position: fixed; inset: 0; z-index: ${Z_INDEX}; overflow: hidden; color: #3a1a4a;
        font-family: var(--font-sans, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', system-ui, sans-serif);
        background: linear-gradient(100deg, #fddada 0%, #ecd3e4 45%, #c9c3e8 100%);
        opacity: 1; -webkit-tap-highlight-color: transparent;
        user-select: none; -webkit-user-select: none; touch-action: manipulation; }
      ${R} .wsf-num { font-variant-numeric: tabular-nums; }
      ${R} * { box-sizing: border-box; }
      ${R} .wsf-stage { position: absolute; right: 0; bottom: 0; overflow: hidden; transform-origin: 70% 60%;
        -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 56px); mask-image: linear-gradient(to bottom, transparent 0, #000 56px); }
      ${R} .wsf-art, ${R} .wsf-layers, ${R} .wsf-fx, ${R} .wsf-glint, ${R} .wsf-aura { position: absolute; inset: 0; pointer-events: none; }
      ${R} .wsf-art { width: 100%; height: 100%; display: block; }
      ${R} .wsf-mg { position: absolute; inset: 0; --lv: 0; --sw: 0; }
      ${R} .wsf-mg i { position: absolute; inset: 0; display: block;
        -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; -webkit-mask-size: 100% 100%; mask-size: 100% 100%; }
      ${R} .wsf-mg .bloom { background: radial-gradient(closest-side at 50% 50%, #ff7fbf 0%, #ffb067 100%);
        mix-blend-mode: screen; opacity: calc(var(--lv) * .5 + var(--sw) * .32); }
      ${R} .wsf-mg .fill { background-size: 100% 100%; background-repeat: no-repeat; opacity: calc(var(--lv) * .92); }
      ${R} .wsf-mg .tint { background: linear-gradient(160deg, #ff8cc0 0%, #ffcf7a 100%); mix-blend-mode: soft-light; opacity: calc(var(--lv) * .55); }
      ${R} .wsf-mg.dark .fill { opacity: calc(var(--lv) * .5); }
      ${R} .wsf-mg.dark .tint { mix-blend-mode: screen; opacity: calc(var(--lv) * .2); }
      ${R} .wsf-mg .rim { background: linear-gradient(180deg, #ffe39a, #ffb15c); mix-blend-mode: screen; opacity: calc(var(--lv) * .62); }
      ${R} .wsf-aura { background: radial-gradient(60% 50% at 62% 40%, #ff86c0 0%, #ffb56a 70%, #ffc98a 100%); -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; -webkit-mask-size: 100% 100%; mask-size: 100% 100%; opacity: 0; mix-blend-mode: screen; }
      ${R} .wsf-fx > * { position: absolute; left: 0; top: 0; visibility: hidden; will-change: transform, opacity; }
      ${R} .wsf-spk { width: 14px; height: 14px; margin: -7px 0 0 -7px;
        background: radial-gradient(circle, #fff3d0 0%, #ffcf73 45%, #ff86bb 100%);
        clip-path: polygon(50% 0, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0 50%, 39% 39%);
        filter: drop-shadow(0 0 3px rgba(255,170,110,.85)); }
      ${R} .wsf-ptl { width: 9px; height: 7px; margin: -4px 0 0 -5px; background: linear-gradient(135deg, #ffd3e3, #ff9fc4);
        border-radius: 100% 0 100% 0; box-shadow: 0 0 4px rgba(255,150,190,.5); }
      ${R} .wsf-pop { white-space: nowrap; line-height: 1; font-weight: 900; letter-spacing: -.02em; color: #fff;
        -webkit-text-stroke: 4px #e0407f; paint-order: stroke fill;
        text-shadow: 0 2px 0 rgba(160,30,90,.5), 0 0 10px rgba(255,190,120,.85); transform-origin: 50% 70%; }
      ${R} .wsf-pop.sm { font-size: 18px; font-family: inherit; }
      ${R} .wsf-pop.lg { font-size: 23px; -webkit-text-stroke-width: 5px; }
      ${R} .wsf-pop.lg small { font-size: .74em; }
      ${R} .wsf-glint { width: 100%; background: linear-gradient(108deg, transparent 0%, transparent 40%, rgba(255,214,170,.30) 50%, transparent 60%, transparent 100%);
        mix-blend-mode: screen; opacity: 0; transform: translateX(-120%); }

      ${R} .wsf-card { position: absolute; z-index: 5; left: 12px; right: 12px; top: calc(env(safe-area-inset-top, 0px) + 12px);
        padding: 10px 14px 11px; border-radius: 18px; color: #3a1a4a;
        background: linear-gradient(135deg, rgba(255,255,255,.9), rgba(255,236,246,.84));
        border: 1.5px solid rgba(255,255,255,.95); box-shadow: 0 6px 22px rgba(224,64,127,.18);
        -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); opacity: 0; }
      ${R} .wsf-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
      ${R} .wsf-row2 { margin-top: 7px; justify-content: space-between; }
      ${R} .wsf-mchips { display: flex; gap: 4px; flex: 0 0 auto; }
      ${R} .wsf-mchip { font-size: 12px; font-weight: 800; color: #fff; padding: 3px 9px; border-radius: 999px;
        background: linear-gradient(135deg, #ff6fae, #ff9a5c); }
      ${R} .wsf-mchip.back { background: linear-gradient(135deg, #a26bd6, #ff8fb6); }
      ${R} .wsf-ex { font-size: 17px; font-weight: 900; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; letter-spacing: -.02em; }
      ${R} .wsf-step { font-weight: 700; font-size: 12px; font-variant-numeric: tabular-nums; color: #b0708f; flex: 0 0 auto; }
      ${R} .wsf-dots { display: flex; gap: 5px; flex-wrap: wrap; max-width: 60%; }
      ${R} .wsf-dots i { width: 13px; height: 13px; border-radius: 50%; background: rgba(224,64,127,.12); border: 1.5px solid rgba(224,64,127,.42); display: block; }
      ${R} .wsf-dots i.on { background: radial-gradient(circle at 35% 30%, #fff1c0, #ffb35c 60%, #ff6fae); border-color: #ff8fb6; box-shadow: 0 0 7px rgba(255,170,100,.75); }
      ${R} .wsf-setw { font-weight: 700; font-size: 13px; font-variant-numeric: tabular-nums; color: #7a3a60; white-space: nowrap; }
      ${R} .wsf-cdelta { margin-left: 6px; }

      ${R} .wsf-live { position: absolute; z-index: 4; left: 12px; width: 132px; padding: 10px 12px; border-radius: 18px;
        background: linear-gradient(160deg, rgba(255,255,255,.86), rgba(255,233,245,.76)); border: 1.5px solid rgba(255,255,255,.95);
        box-shadow: 0 8px 22px rgba(224,64,127,.18); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); opacity: 0; }
      ${R} .wsf-live label { display: block; font-size: 11px; font-weight: 700; color: #a8618a; }
      ${R} .wsf-live b { display: block; font-weight: 700; font-size: 24px; line-height: 1.1; font-variant-numeric: tabular-nums; color: #3a1a4a; }
      ${R} .wsf-live b u { text-decoration: none; font-size: 12px; color: #b0708f; margin-left: 3px; }
      ${R} .wsf-bar { height: 6px; border-radius: 99px; background: rgba(224,64,127,.16); overflow: hidden; margin: 6px 0 8px; }
      ${R} .wsf-bar i { display: block; height: 100%; transform-origin: 0 50%; transform: scaleX(0); border-radius: 99px; background: linear-gradient(90deg, #ff6fae, #ffc861); }
      ${R} .wsf-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
      ${R} .wsf-tag { font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 999px; color: #fff; white-space: nowrap;
        background: linear-gradient(135deg, #ff6fae, #ffa65a); box-shadow: 0 2px 6px rgba(224,64,127,.26); }
      ${R} .wsf-tag.assist { background: rgba(255,255,255,.75); color: #b0477a; box-shadow: inset 0 0 0 1px rgba(224,64,127,.35); }
      ${R} .wsf-tag.back { background: linear-gradient(135deg, #a26bd6, #ff8fb6); }

      ${R} .wsf-delta { flex: 0 0 auto; font-size: 12px; font-weight: 800; padding: 3px 8px; border-radius: 999px; white-space: nowrap; }
      ${R} .wsf-delta.up { color: #fff; background: linear-gradient(135deg, #ff6fae, #ffa65a); }
      ${R} .wsf-delta.new { color: #c2336f; background: rgba(255,111,174,.14); }
      ${R} .wsf-delta.same, ${R} .wsf-delta.down { color: #8a7090; background: rgba(120,100,140,.10); }

      /* ---- 마지막 결과: 예전 축하 영상 오버레이(#wcvOverlay)와 같은 모양·자리 ---- */
      ${R} .wsf-fin { position: absolute; inset: 0; z-index: 6; pointer-events: none; visibility: hidden; }
      ${R}.wsf-final .wsf-fin { visibility: visible; }
      ${R} .wsf-shade { position: absolute; inset: 0; opacity: 0;
        background:
          linear-gradient(90deg, rgba(0,0,0,.78) 0%, rgba(0,0,0,.55) 34%, rgba(0,0,0,.18) 54%, rgba(0,0,0,0) 70%),
          linear-gradient(180deg, rgba(0,0,0,.4) 0%, rgba(0,0,0,0) 22%),
          linear-gradient(0deg, rgba(0,0,0,.5) 0%, rgba(0,0,0,0) 32%); }
      ${R} .wsf-o-panel { position: absolute; left: calc(env(safe-area-inset-left, 0px) + 16px); top: calc(env(safe-area-inset-top, 0px) + 52px);
        width: min(220px, 56vw); text-align: left; }
      ${R} .wsf-o-headrow { display: flex; align-items: stretch; gap: 8px; }
      ${R} .wsf-o-accent { width: 3px; border-radius: 2px; flex-shrink: 0; background: var(--wsf-color, ${TEAL}); box-shadow: 0 0 10px var(--wsf-color, ${TEAL}); }
      ${R} .wsf-o-headline { font-size: clamp(18px, 5.5vw, 24px); font-weight: 900; color: #fff; line-height: 1.25; letter-spacing: -.02em;
        text-shadow: 0 2px 12px rgba(0,0,0,.75); word-break: keep-all; }
      ${R} .wsf-o-highlight { margin-top: 10px; font-size: clamp(16px, 5vw, 22px); font-weight: 900; line-height: 1.15; color: var(--wsf-color, ${TEAL});
        text-shadow: 0 0 14px var(--wsf-color, ${TEAL}), 0 2px 8px rgba(0,0,0,.7); word-break: keep-all; }
      ${R} .wsf-o-notes { margin-top: 6px; display: flex; flex-direction: column; gap: 2px; }
      ${R} .wsf-o-note { font-size: 11px; font-weight: 700; line-height: 1.3; color: rgba(255,255,255,.72); text-shadow: 0 1px 6px rgba(0,0,0,.7); word-break: keep-all; }
      ${R} .wsf-o-note.up { color: var(--wsf-color, ${TEAL}); }
      ${R} .wsf-o-stats { margin-top: 14px; display: flex; flex-direction: column; gap: 10px; }
      ${R} .wsf-o-stat-label { display: flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; letter-spacing: .02em; color: rgba(255,255,255,.55); }
      ${R} .wsf-o-stat-label svg { flex-shrink: 0; opacity: .85; }
      ${R} .wsf-o-stat-row { display: flex; align-items: baseline; gap: 4px; margin-top: 1px; }
      ${R} .wsf-o-stat-val { font-size: clamp(18px, 5.2vw, 24px); font-weight: 800; color: #fff; line-height: 1.1; text-shadow: 0 2px 8px rgba(0,0,0,.65); }
      ${R} .wsf-o-stat-unit { font-size: 12px; font-weight: 700; color: rgba(255,255,255,.7); }
      ${R} .wsf-o-chips { position: absolute; left: calc(env(safe-area-inset-left, 0px) + 16px); right: calc(env(safe-area-inset-right, 0px) + 16px);
        bottom: calc(env(safe-area-inset-bottom, 0px) + 84px); display: flex; flex-wrap: wrap; gap: 6px; max-width: calc(100% - 32px); align-content: flex-end; }
      ${R} .wsf-o-chip { display: inline-flex; align-items: center; padding: 4px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; line-height: 1.2;
        color: var(--wsf-chip, ${TEAL}); background: rgba(0,0,0,.78); border: 1px solid color-mix(in srgb, var(--wsf-chip, ${TEAL}) 80%, #fff 10%);
        text-shadow: 0 1px 4px rgba(0,0,0,.7); word-break: keep-all; }
      ${R} .wsf-o-chips--dense .wsf-o-chip { font-size: 10px; padding: 3px 7px; }
      ${R} .wsf-o-chip-more { color: rgba(255,255,255,.85); border-color: rgba(255,255,255,.35); }
      ${R} .wsf-fade { opacity: 0; }
      ${R} .wsf-ok { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(env(safe-area-inset-bottom, 0px) + 28px);
        min-width: 160px; min-height: 48px; padding: 12px 28px; border-radius: 999px; border: 0; background: var(--wsf-color, ${TEAL}); color: #0b0b10;
        font-size: 16px; font-weight: 800; pointer-events: none; opacity: 0; }
      ${R} .wsf-skip { position: absolute; z-index: 8; right: 12px; bottom: calc(env(safe-area-inset-bottom, 0px) + 14px);
        min-height: 36px; padding: 0 14px; border: 0; border-radius: 999px; font-size: 13px; font-weight: 700; color: #7a3a60;
        background: rgba(255,255,255,.72); }
      ${R}.wsf-final .wsf-skip { display: none; }
      ${R}.wsf-final .wsf-ok { pointer-events: auto; }

      ${R}.wsf-lite .wsf-mg .bloom, ${R}.wsf-lite .wsf-mg .rim, ${R}.wsf-lite .wsf-glint, ${R}.wsf-lite .wsf-mg .tint { mix-blend-mode: normal; }
      ${R}.wsf-lite .wsf-mg .bloom { opacity: calc(var(--lv) * .22 + var(--sw) * .16); }
      ${R}.wsf-lite .wsf-mg .tint { display: none; }
      ${R}.wsf-lite .wsf-spk { filter: none; }
      ${R}.wsf-lite .wsf-card, ${R}.wsf-lite .wsf-live { -webkit-backdrop-filter: none; backdrop-filter: none; background: rgba(255,246,250,.95); }
      ${R}.wsf-lite .wsf-pop { text-shadow: 0 2px 0 rgba(160,30,90,.5); }
      ${R}.wsf-lite .wsf-fx > .wsf-thin { display: none; }
      ${R}.wsf-noart .wsf-stage { display: none; }
    `;
    document.head.appendChild(style);
  }

  let active = null;
  let initialized = false;

  function deltaHtml(d, cls) {
    if (!d) return '';
    return `<span class="${cls || 'wsf-delta'} ${escapeHtml(d.kind)}">${d.kind === 'up' ? '▲ ' : ''}${escapeHtml(d.text)}</span>`;
  }

  function buildDom(model, copy) {
    const overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `${copy.headline} ${copy.highlight.text}`);
    const masks = [];
    model.groups.forEach((g) => { if (g.mask && masks.indexOf(g.mask) < 0) masks.push(g.mask); });
    const delay0 = 120;
    const fadeAttr = (i) => `class="wsf-fade" data-delay="${delay0 + i * 50}"`;
    const statsHtml = copy.stats.map((st, i) => `
        <div ${fadeAttr(i + 2)}>
          <div class="wsf-o-stat-label">${ICONS[st.key] || ''}<span>${escapeHtml(st.label)}</span></div>
          <div class="wsf-o-stat-row"><span class="wsf-o-stat-val">${escapeHtml(st.value)}</span>${st.unit ? `<span class="wsf-o-stat-unit">${escapeHtml(st.unit)}</span>` : ''}</div>
        </div>`).join('');
    const notesHtml = copy.notes.map((n) => `<div class="wsf-o-note ${n.kind === 'up' ? 'up' : ''}">${n.kind === 'up' ? '▲ ' : ''}${escapeHtml(n.text)}</div>`).join('');
    const chipStart = delay0 + (copy.stats.length + 2) * 50 + 40;
    const chipsHtml = copy.chips.map((c, i) =>
      `<span class="wsf-o-chip wsf-fade" data-delay="${chipStart + i * 35}" style="--wsf-chip:${escapeHtml(c.color)}">${escapeHtml(c.text)}</span>`).join('')
      + (copy.moreCount > 0 ? `<span class="wsf-o-chip wsf-o-chip-more wsf-fade" data-delay="${chipStart + copy.chips.length * 35}">+${copy.moreCount}</span>` : '');
    const dense = (copy.chips.length + (copy.moreCount > 0 ? 1 : 0)) >= 7 ? ' wsf-o-chips--dense' : '';
    overlay.style.setProperty('--wsf-color', copy.color);
    const tagHtml = (cls) => model.groups.map((g) => `<span class="wsf-tag${g.sets === 0 ? ' assist' : ''}${g.mask ? '' : ' back'} ${cls}" data-g="${escapeHtml(g.id)}">${escapeHtml(g.sets > 0 ? `${g.label} +${g.sets}` : `${g.label} 보조 ${g.assistSets}`)}</span>`).join('');
    overlay.innerHTML = `
      <div class="wsf-stage">
        <img class="wsf-art" alt="" draggable="false" src="${assetUrl('art.jpg')}">
        <div class="wsf-aura" style="-webkit-mask-image:url(${assetUrl('aura.png')});mask-image:url(${assetUrl('aura.png')})"></div>
        <div class="wsf-layers">${masks.map((m) => `<div class="wsf-mg${DARK_MASKS[m] ? ' dark' : ''}" data-mask="${m}"><i class="bloom"></i><i class="fill"></i><i class="tint"></i><i class="rim"></i></div>`).join('')}</div>
        <div class="wsf-fx"></div>
        <div class="wsf-glint"></div>
      </div>
      <div class="wsf-card" aria-hidden="true">
        <div class="wsf-row"><span class="wsf-mchips"></span><span class="wsf-ex"></span><span class="wsf-step"></span></div>
        <div class="wsf-row wsf-row2"><span class="wsf-dots"></span><span class="wsf-setw"></span></div>
      </div>
      <div class="wsf-live" aria-hidden="true">
        <label>볼륨</label><b><span class="wsf-vol">0</span><u>kg</u></b>
        <div class="wsf-bar"><i></i></div>
        <label>세트</label><b><span class="wsf-sets">0</span><u>/ ${model.totalSets}</u></b>
        <div class="wsf-tags">${tagHtml('wsf-livetag')}</div>
      </div>
      <div class="wsf-fin">
        <div class="wsf-shade"></div>
        <div class="wsf-o-panel">
          <div class="wsf-o-headrow wsf-fade" data-delay="0"><div class="wsf-o-accent"></div><div class="wsf-o-headline">${copy.headlineLines.map((l) => escapeHtml(l)).join('<br>')}</div></div>
          <div class="wsf-o-highlight wsf-fade" data-delay="80">${escapeHtml(copy.highlight.text)}</div>
          ${notesHtml ? `<div class="wsf-o-notes wsf-fade" data-delay="110">${notesHtml}</div>` : ''}
          ${statsHtml ? `<div class="wsf-o-stats">${statsHtml}</div>` : ''}
        </div>
        ${chipsHtml ? `<div class="wsf-o-chips${dense}">${chipsHtml}</div>` : ''}
        <button type="button" class="wsf-ok" data-wsf-close>확인</button>
      </div>
      <button type="button" class="wsf-skip" data-wsf-skip>건너뛰기</button>`;
    masks.forEach((m) => {
      const g = overlay.querySelector(`.wsf-mg[data-mask="${m}"]`);
      const set = (cls, prefix) => {
        const u = `url(${assetUrl(`${prefix}_${m}.png`)})`;
        const el = g.querySelector(`.${cls}`);
        el.style.webkitMaskImage = u;
        el.style.maskImage = u;
      };
      set('bloom', 'b'); set('fill', 'm'); set('tint', 'm'); set('rim', 'e');
      g.querySelector('.fill').style.backgroundImage = `url(${assetUrl('art-lit.jpg')})`;
    });
    return overlay;
  }

  // 무대 크기: 9:16, 오른쪽 아래 정렬. 짧은 화면이면 위쪽 카드 자리만큼 줄인다.
  function layout(st) {
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    const reserve = 132;
    const h = Math.round(Math.min(vw * 16 / 9, Math.max(vh * 0.62, vh - reserve + 70), vh));
    const w = Math.round(h * 9 / 16);
    st.vw = vw; st.vh = vh; st.SW = w; st.SH = h;
    st.stage.style.width = `${w}px`;
    st.stage.style.height = `${h}px`;
    const top = vh - h;
    st.stageTop = top;
    // 진행 중 왼쪽 패널: 가슴 높이쯤, 팔꿈치 아래
    st.live.style.top = `${Math.round(Math.max(top + h * 0.34, 150))}px`;
  }

  function buildEvents(st) {
    const { model, tl, fx } = st;
    const rnd = seeded(20261203);
    const lite = () => st.lite;
    const add = (cls, html, t0, d, upd, thin) => {
      const el = document.createElement('div');
      el.className = cls + (thin ? ' wsf-thin' : '');
      if (html) el.innerHTML = html;
      fx.appendChild(el);
      st.evs.push({ el, t0, d, upd, on: false });
    };
    const ptsFor = (masks, n) => {
      const list = [];
      masks.forEach((m) => { if (curPoints()[m]) list.push(...curPoints()[m].p); });
      if (!list.length) {
        // 뒤쪽 부위: 몸 둘레(오라) 위에서
        return Array.from({ length: n }, () => [0.45 + rnd() * 0.35, 0.25 + rnd() * 0.45]);
      }
      return Array.from({ length: n }, () => list[Math.floor(rnd() * list.length)]);
    };
    // 미리 라벨 크기 재기 (글꼴 반영). 0~1 무대 비율
    const measure = (cls, html) => {
      const el = document.createElement('div');
      el.className = cls;
      el.innerHTML = html;
      el.style.visibility = 'hidden';
      fx.appendChild(el);
      const r = { w: (el.offsetWidth || 90) / st.SW, h: (el.offsetHeight || 26) / st.SH };
      fx.removeChild(el);
      return r;
    };
    tl.steps.forEach((step, si) => {
      const row = step.row;
      const masks = [];
      row.primary.forEach((g) => { const m = GROUPS[g].mask; if (m && masks.indexOf(m) < 0) masks.push(m); });
      const mainGroup = row.primary[0];
      const anchor0 = masks.length ? labelAnchor(masks[0]) : [0.3, 0.46];
      const label = mainGroup ? GROUPS[mainGroup].label : row.name;
      const lgHtml = `${escapeHtml(label)} +${row.sets}<small>세트</small>`;
      const lgSize = measure('wsf-pop lg', lgHtml);
      const smSize = measure('wsf-pop sm', '+1');
      const zones = (curPoints()._keepout || []).concat(st.extraKeepout || []);
      const lgPos = placeLabel(anchor0, lgSize.w, lgSize.h, 30 / st.SH + 0.01, zones);
      const smPos = placeLabel(anchor0, smSize.w + 0.04, smSize.h + 0.01, 34 / st.SH, zones);
      step.labelPos = lgPos;
      step.ts.forEach((t, i) => {
        const last = i === step.ts.length - 1;
        const jx = (rnd() - 0.5) * 16;
        const jy = (rnd() - 0.5) * 6;
        if (!last) add('wsf-pop sm', '+1', t + 0.02, 0.8, (el, p) => {
          const x = smPos.x * st.SW + jx;
          const y = smPos.y * st.SH + jy;
          const s = eoBack(p * 3) * (1 - smooth((p - 0.72) / 0.28) * 0.15);
          el.style.transform = `translate(${x}px, ${y - 34 * eo3(p)}px) translate(-50%,-50%) scale(${s}) rotate(${i % 2 ? 4 : -4}deg)`;
          el.style.opacity = String(clamp(p / 0.12) * (1 - smooth((p - 0.65) / 0.35)));
        });
        const n = last ? 10 : 4;
        ptsFor(masks, n).forEach(([nx, ny], k) => {
          const d = 0.55 + rnd() * 0.4;
          const dl = rnd() * 0.22;
          const sz = (last ? 0.9 : 0.65) + rnd() * 0.7;
          const rot = (rnd() - 0.5) * 140;
          add('wsf-spk', '', t + dl, d, (el, p) => {
            const s = sz * Math.sin(Math.PI * clamp(p)) * (1 + 0.15 * Math.sin(p * 18));
            el.style.transform = `translate(${nx * st.SW}px, ${ny * st.SH - 14 * p}px) rotate(${rot * p}deg) scale(${s})`;
            el.style.opacity = String(clamp(Math.sin(Math.PI * clamp(p)) * 1.4));
          }, k % 2 === 1);
        });
        const pn = last ? 5 : 1;
        ptsFor(masks, pn).forEach(([nx, ny], k) => {
          const d = 1.3 + rnd() * 0.7;
          const dl = rnd() * 0.3;
          const dx = (rnd() - 0.5) * 90;
          const dy = 40 + rnd() * 60;
          const rot = 200 + rnd() * 240;
          const swa = 8 + rnd() * 10;
          const ph = rnd() * 6;
          add('wsf-ptl', '', t + dl, d, (el, p) => {
            el.style.transform = `translate(${nx * st.SW + dx * p + Math.sin(p * 7 + ph) * swa}px, ${ny * st.SH - 14 + dy * p * p}px) rotate(${rot * p}deg)`;
            el.style.opacity = String(Math.sin(Math.PI * clamp(p)) * 0.9);
          }, k % 2 === 1);
        });
        if (last) {
          add('wsf-pop lg', lgHtml, t + 0.12, 1.1, (el, p) => {
            const s = eoBack(p * 2.6) * (1 - smooth((p - 0.8) / 0.2) * 0.12);
            el.style.transform = `translate(${lgPos.x * st.SW}px, ${lgPos.y * st.SH - 26 * eo3(p)}px) translate(-50%,-50%) scale(${s}) rotate(-3deg)`;
            el.style.opacity = String(clamp(p / 0.1) * (1 - smooth((p - 0.72) / 0.28)));
          });
        }
      });
      step.masks = masks;
      step.assistMasks = [];
      row.assist.forEach((g) => { const m = GROUPS[g].mask; if (m && masks.indexOf(m) < 0 && step.assistMasks.indexOf(m) < 0) step.assistMasks.push(m); });
      step.back = row.primary.some((g) => !GROUPS[g].mask) || !row.primary.length;
      step.index = si;
    });
    // 결과 화면의 잔잔한 꽃잎·잔 스파클 (적게)
    for (let k = 0; k < 10; k++) {
      const t0 = tl.FIN + 0.1 + rnd() * 2.0;
      const d = 2.6 + rnd() * 1.5;
      const x0 = 0.15 + rnd() * 0.8;
      const dx = (rnd() - 0.5) * 70;
      const swa = 8 + rnd() * 12;
      const ph = rnd() * 6;
      const rot = 160 + rnd() * 300;
      add('wsf-ptl', '', t0, d, (el, p) => {
        el.style.transform = `translate(${x0 * st.SW + dx * p + Math.sin(p * 6 + ph) * swa}px, ${(0.1 + p * 0.5) * st.SH}px) rotate(${rot * p}deg) scale(1.1)`;
        el.style.opacity = String(Math.sin(Math.PI * clamp(p)) * 0.75);
      }, k % 2 === 1);
    }
    if (lite()) st.overlay.classList.add('wsf-lite');
  }

  // 진행 중 왼쪽 패널도 글자 금지 영역 (무대 0~1 좌표)
  function panelKeepout(st) {
    const top = parseFloat(st.live.style.top) || 0;
    const h = st.live.offsetHeight || 220;
    const w = (st.live.offsetWidth || 132) + 12 + 8;
    const left = st.vw - st.SW;
    return [[0, (top - st.stageTop - 6) / st.SH, (w - left) / st.SW, (top + h - st.stageTop + 6) / st.SH]];
  }

  const PULSE = (dt) => (dt < 0 ? 0 : dt < 0.12 ? smooth(dt / 0.12) : Math.exp(-(dt - 0.12) / 0.26));

  // 마스크 하나의 밝기: 그 마스크를 쓰는 모든 운동의 세트를 합쳐서
  function maskLevel(st, mask, t) {
    let lv = 0;
    let swell = 0;
    let total = 0;
    let prog = 0;
    let pulse = 0;
    let started = false;
    let primary = false;
    st.tl.steps.forEach((step) => {
      const main = step.masks.indexOf(mask) >= 0;
      // 보조 부위는 절반 세기로 함께 은은히
      const k = main ? 1 : (step.assistMasks && step.assistMasks.indexOf(mask) >= 0 ? 0.5 : 0);
      if (!k) return;
      if (main) primary = true;
      total += step.ts.length * k;
      step.ts.forEach((ts) => {
        if (t >= ts) started = true;
        prog += smooth((t - ts) / 0.3) * k;
        pulse += PULSE(t - ts) * k;
      });
      if (main && t > step.tEnd) swell = Math.max(swell, Math.exp(-(t - step.tEnd - 0.1) / 0.55) * smooth((t - step.tEnd) / 0.12) * 0.9);
    });
    if (!started || !total) return { lv: 0, sw: 0 };
    if (!primary) {
      const a = clamp(0.2 + 0.12 * (prog / total) + Math.min(1, pulse) * 0.2, 0, 0.42);
      return { lv: a, sw: 0 };
    }
    // 여러 근육이 함께 켜져도 하얗게 뜨지 않도록 상한을 낮게(0.86)
    let rest = 0.36 + 0.22 * (prog / total);
    if (t > st.tl.FIN) rest += 0.08 * smooth((t - st.tl.FIN) / 0.8) + 0.035 * Math.sin((t - st.tl.FIN) * 2.6);
    lv = clamp(rest + Math.min(1, pulse) * 0.36, 0, 0.86);
    return { lv, sw: swell };
  }

  function setCard(st, idx, t) {
    if (st.cardIdx !== idx) {
      st.cardIdx = idx;
      const step = st.tl.steps[idx];
      const row = step.row;
      st.cardChips.innerHTML = row.primary.slice(0, 2).map((g) => `<span class="wsf-mchip${GROUPS[g].mask ? '' : ' back'}">${escapeHtml(GROUPS[g].label)}</span>`).join('');
      st.cardEx.textContent = row.name;
      st.cardStep.textContent = `${idx + 1}/${st.tl.steps.length}`;
      st.dots.innerHTML = step.ts.slice(0, 12).map(() => '<i></i>').join('');
      st.dotEls = Array.prototype.slice.call(st.dots.children);
      st.cardSetIdx = -2;
    }
    const step = st.tl.steps[idx];
    let done = 0;
    step.ts.forEach((ts) => { if (t >= ts) done++; });
    st.dotEls.forEach((d, i) => d.classList.toggle('on', i < done));
    const si = Math.max(0, done - 1);
    const key = done >= step.ts.length && t > step.tEnd + 0.25 ? -1 : si;
    if (st.cardSetIdx !== key) {
      st.cardSetIdx = key;
      if (key === -1) {
        st.cardW.innerHTML = `${escapeHtml(step.row.summary)}${step.row.delta && step.row.delta.kind === 'up' ? deltaHtml(step.row.delta, 'wsf-delta wsf-cdelta') : ''}`;
      } else {
        st.cardW.textContent = `${si + 1}세트 · ${step.row.setLines[si] || ''}`;
      }
    }
  }

  function render(st, tIn) {
    const t = Math.max(0, tIn);
    const { tl } = st;
    st.t = t;
    const intro = smooth(t / 0.6);
    st.stage.style.opacity = String(intro);
    st.stage.style.transform = `scale(${1.025 - 0.025 * eo3(t / 1.0)})`;
    const fin = smooth((t - tl.FIN) / 0.35);
    // 진행 카드
    let idx = 0;
    tl.steps.forEach((s, i) => { if (t >= s.t0 - 0.05) idx = i; });
    if (tl.steps.length) setCard(st, idx, t);
    const inC = eo3((t - 0.2) / 0.45);
    st.card.style.opacity = String(inC * (1 - fin));
    st.card.style.transform = `translateY(${-16 * (1 - inC) - 26 * fin}px)`;
    st.card.style.visibility = fin >= 1 ? 'hidden' : 'visible';
    // 진행 패널 (볼륨·세트·태그)
    const lpo = smooth((t - 0.4) / 0.5) * (1 - fin);
    st.live.style.opacity = String(lpo);
    st.live.style.transform = `translateX(${(1 - smooth((t - 0.4) / 0.5)) * -18}px)`;
    st.live.style.visibility = fin >= 1 ? 'hidden' : 'visible';
    let vol = 0;
    let sets = 0;
    tl.steps.forEach((s) => {
      const per = s.row.volume / Math.max(1, s.ts.length);
      s.ts.forEach((ts) => { vol += smooth((t - ts) / 0.3) * per; if (t >= ts) sets++; });
    });
    st.volEl.textContent = fmtNum(vol);
    st.setsEl.textContent = String(sets);
    st.bar.style.transform = `scaleX(${clamp(sets / Math.max(1, st.model.totalSets))})`;
    st.liveTags.forEach((el) => {
      const g = el.getAttribute('data-g');
      const end = st.groupEnd[g];
      const k = end != null ? eoBack((t - (end + 0.25)) / 0.4) : 0;
      el.style.opacity = String(clamp(k * 1.4));
      el.style.transform = `scale(${0.6 + 0.4 * k})`;
    });
    // 근육 글로우
    st.maskEls.forEach(({ mask, el }) => {
      const { lv, sw } = maskLevel(st, mask, t);
      el.style.setProperty('--lv', lv.toFixed(3));
      el.style.setProperty('--sw', sw.toFixed(3));
    });
    // 뒤쪽 부위(앞모습에 없음): 몸 전체 오라가 세트마다 숨쉬듯
    let aura = 0;
    tl.steps.forEach((s) => {
      if (!s.back) return;
      s.ts.forEach((ts) => { if (t >= ts - 0.12) aura = Math.max(aura, 0.6 + PULSE(t - ts) * 0.4); });
    });
    if (st.model.backOnly && t > tl.FIN) aura = Math.max(aura, 0.8 + 0.1 * Math.sin((t - tl.FIN) * 2.6));
    st.aura.style.opacity = aura.toFixed(3);
    // 이펙트
    st.evs.forEach((e) => {
      const p = (t - e.t0) / e.d;
      if (p >= 0 && p <= 1) {
        if (!e.on) { e.el.style.visibility = 'visible'; e.on = true; }
        e.upd(e.el, p);
      } else if (e.on) { e.el.style.visibility = 'hidden'; e.on = false; }
    });
    // 결과 (예전 오버레이처럼: 왼쪽이 어두워지고 글이 하나씩 떠오름)
    st.shade.style.opacity = String(smooth((t - tl.FIN) / 0.5));
    st.fades.forEach((f) => {
      const k = smooth((t - tl.FIN - 0.1 - f.delay / 1000) / 0.4);
      f.el.style.opacity = String(k);
      f.el.style.transform = `translateY(${8 * (1 - k)}px)`;
    });
    st.okBtn.style.opacity = String(smooth((t - tl.FIN - 0.5) / 0.3));
    if (fin > 0.5 && !st.finalShown) {
      st.finalShown = true;
      st.overlay.classList.add('wsf-final');
    }
    // 마지막 은은한 반짝 1번
    const g = (t - tl.GLINT) / 0.75;
    st.glint.style.opacity = String(g > 0 && g < 1 ? Math.sin(Math.PI * g) * 0.75 : 0);
    st.glint.style.transform = `translateX(${-100 + 200 * smooth(g)}%)`;
  }

  function stopLoop(st) {
    if (st.raf) window.cancelAnimationFrame(st.raf);
    st.raf = 0;
  }

  function loop(st) {
    const tick = (now) => {
      if (active !== st) return;
      if (!st.start) st.start = now;
      if (st.lastNow) {
        const dt = now - st.lastNow;
        st.frames += 1;
        st.frameMs += dt;
        // 처음 20프레임 평균이 30ms 넘으면(≈33fps 미만) 가벼운 모드
        if (!st.lite && st.frames === 20 && st.frameMs / st.frames > 30) {
          st.lite = true;
          st.overlay.classList.add('wsf-lite');
        }
      }
      st.lastNow = now;
      const t = st.offset + (now - st.start) / 1000;
      render(st, Math.min(t, st.tl.END));
      if (t < st.tl.END) st.raf = window.requestAnimationFrame(tick);
      else st.raf = 0; // 끝나면 정지 (배터리)
    };
    st.raf = window.requestAnimationFrame(tick);
  }

  function skipToFinal(st) {
    if (!st || st.t >= st.tl.FIN) return false;
    // 결과 시작 시점으로 점프 → 왼쪽 글이 곧바로 떠오른다 (스파클이 터지는 구간은 생략)
    st.offset = st.tl.FIN;
    st.start = 0;
    st.lastNow = 0;
    if (!st.raf) loop(st);
    return true;
  }

  function hide() {
    if (!active) return false;
    const st = active;
    active = null;
    stopLoop(st);
    st.timers.forEach((x) => window.clearTimeout(x));
    document.removeEventListener('keydown', st.onKey, true);
    window.removeEventListener('resize', st.onResize);
    if (st.overlay.parentNode) st.overlay.parentNode.removeChild(st.overlay);
    return true;
  }

  function preload(files, timeoutMs) {
    return Promise.race([
      Promise.all(files.map((f) => new Promise((resolve) => {
        const im = new Image();
        im.onload = () => resolve(true);
        im.onerror = () => resolve(false);
        im.src = assetUrl(f);
      }))),
      new Promise((resolve) => window.setTimeout(() => resolve(null), timeoutMs)),
    ]);
  }

  // workout: 저장된 세션, workouts: 전체 기록
  // options: { pick, stats, reducedMotion, lite, autoplay(false면 __seek 용), stimFn }
  function show(workout, workouts, options) {
    if (typeof document === 'undefined' || !workout) return false;
    const o = options || {};
    variantFemale = o.gender != null ? o.gender === 'female' : profileIsFemale();
    const model = buildSession(workout, workouts, { stats: o.stats, pick: o.pick, stimFn: o.stimFn });
    if (!model.steps.length) return false;
    const strength = model.rows.some((r) => r.primary.length || r.assist.length);
    if (!strength && !o.force) return false; // 유산소만 한 날은 건너뜀
    hide();
    ensureStyles();
    const copy = resultCopy(model);
    const overlay = buildDom(model, copy);
    const reduced = o.reducedMotion != null ? !!o.reducedMotion : prefersReducedMotion();
    const lite = o.lite != null ? !!o.lite : guessLite();
    if (reduced) overlay.classList.add('wsf-reduced');
    if (model.backOnly) overlay.classList.add('wsf-backonly');
    const q = (s) => overlay.querySelector(s);
    const st = {
      overlay, model, copy, reduced, lite,
      tl: buildTimeline(model),
      stage: q('.wsf-stage'), fx: q('.wsf-fx'), glint: q('.wsf-glint'), aura: q('.wsf-aura'),
      card: q('.wsf-card'), cardChips: q('.wsf-mchips'), cardEx: q('.wsf-ex'), cardStep: q('.wsf-step'),
      dots: q('.wsf-dots'), cardW: q('.wsf-setw'), dotEls: [],
      live: q('.wsf-live'), volEl: q('.wsf-vol'), setsEl: q('.wsf-sets'), bar: q('.wsf-bar i'),
      liveTags: Array.prototype.slice.call(overlay.querySelectorAll('.wsf-livetag')),
      shade: q('.wsf-shade'), okBtn: q('.wsf-ok'),
      fades: Array.prototype.slice.call(overlay.querySelectorAll('.wsf-fade')).map((el) => ({ el, delay: Number(el.getAttribute('data-delay')) || 0 })),
      maskEls: Array.prototype.slice.call(overlay.querySelectorAll('.wsf-mg')).map((el) => ({ mask: el.getAttribute('data-mask'), el })),
      evs: [], timers: [], raf: 0, start: 0, offset: 0, lastNow: 0, frames: 0, frameMs: 0,
      t: 0, cardIdx: -1, finalShown: false, groupEnd: {}, guardUntil: 0,
    };
    st.tl.steps.forEach((s) => {
      s.row.primary.concat(s.row.assist).forEach((g) => { st.groupEnd[g] = s.tEnd; });
    });
    st.onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); hide(); } };
    st.onResize = () => { layout(st); if (!st.raf) render(st, st.t); };
    // 예전 오버레이처럼: 반짝 중 탭 → 결과로 건너뛰기, 결과에서 아무 데나 탭(또는 확인) → 닫기
    overlay.addEventListener('click', (e) => {
      e.stopPropagation();
      if (Date.now() < st.guardUntil) return; // 건너뛰기 직후 더블탭으로 바로 닫히지 않게
      const t = e.target;
      const wantsClose = t && t.closest && t.closest('[data-wsf-close]');
      if (st.finalShown || wantsClose) { hide(); return; }
      if (skipToFinal(st)) { st.guardUntil = Date.now() + 450; return; }
      hide();
    });
    // 결과 아래에 있는 운동 완료 요약으로 터치가 새지 않게
    overlay.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });
    document.addEventListener('keydown', st.onKey, true);
    window.addEventListener('resize', st.onResize);
    document.body.appendChild(overlay);
    active = st;
    layout(st);
    const artImg = q('.wsf-art');
    artImg.addEventListener('error', () => overlay.classList.add('wsf-noart'));
    st.extraKeepout = panelKeepout(st);
    buildEvents(st);
    if (lite) overlay.classList.add('wsf-lite');

    api.__state = st;
    if (reduced) {
      // 움직임 줄이기: 결과(근육은 은은히 켜진 상태)만, 파티클·반짝 없음
      st.fx.style.display = 'none';
      st.glint.style.display = 'none';
      render(st, st.tl.FIN + 1.2);
      return true;
    }
    if (o.autoplay === false) { render(st, 0); return true; }
    // 이미지가 준비되면 시작 (최대 1.2초 대기, 캐시에 있으면 즉시)
    const files = ['art.jpg', 'art-lit.jpg'];
    preload(files, 1200).then(() => { if (active === st) loop(st); });
    return true;
  }

  function isOpen() { return !!active; }

  // 수동 확인·녹화용: 특정 시점 화면 고정
  function seek(t) {
    if (!active) return false;
    stopLoop(active);
    render(active, t);
    return true;
  }

  function onCelebrateClosed(e) {
    const d = (e && e.detail) || {};
    if (!d.workout || d.reason === 'replace') return;
    try {
      show(d.workout, d.workouts || [], { pick: d.pick, stats: d.pick && d.pick.stats });
    } catch (err) { /* 축하가 실패해도 저장 흐름에는 영향 없음 */ }
  }

  function init() {
    if (initialized || typeof document === 'undefined') return false;
    initialized = true;
    document.addEventListener(CLOSE_EVENT, onCelebrateClosed);
    return true;
  }

  if (typeof document !== 'undefined') init();

  const api = {
    init,
    show,
    hide,
    seek,
    isOpen,
    skipToFinal: () => skipToFinal(active),
    buildSession,
    resultCopy,
    buildTimeline,
    exerciseSummary,
    exerciseDelta,
    exerciseGroups,
    placeLabel,
    labelAnchor,
    assetFiles,
    assetUrl,
    POINTS,
    POINTS_FEMALE,
    FEMALE_ASSET_DIR,
    profileIsFemale,
    GROUPS,
    MUSCLE_TO_GROUP,
    MASK_IDS,
    ASSET_VERSION,
    CLOSE_EVENT,
    Z_INDEX,
  };
  if (typeof window !== 'undefined') window.WorkoutSparkleFinale = api;
  return api;
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WorkoutSparkleFinale;
