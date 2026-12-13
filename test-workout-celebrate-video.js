#!/usr/bin/env node
'use strict';
// 운동 완료 축하 영상: 부위 → 장면 매핑 / 장면 선택 / 에셋·SW 연결 검사
const fs = require('fs');
const path = require('path');

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error('FAIL:', msg); }
}

const W = require('./workoutCelebrateVideo.js');

const EXPECTED_LABELS = [
  '가슴', '어깨', '이두', '삼두', '전완',
  '광배', '승모근', '기립근', '복근', '복사근',
  '대퇴사두', '내전근', '둔근', '햄스트링', '종아리', '유산소',
];

// 1) KO_LABELS 기준 매핑 (개별 근육 장면)
const expected = {
  chest: 'chest',
  shoulder: 'shoulder', front_delts: 'shoulder', side_delts: 'shoulder', rear_delts: 'shoulder',
  biceps: 'biceps', triceps: 'triceps', forearms: 'forearms',
  back: 'lats', lats: 'lats', traps: 'traps', lower_back: 'lower_back',
  core: 'abs', abs: 'abs', obliques: 'obliques',
  quads: 'quads', adductors: 'adductors',
  glutes: 'glutes', hamstrings: 'hamstrings', calves: 'calves',
};
Object.keys(expected).forEach((m) => {
  assert(W.sceneForMuscle(m) === expected[m], `${m} → ${expected[m]} (got ${W.sceneForMuscle(m)})`);
});
assert(W.sceneForMuscle('cardio') === null, 'cardio는 근육 장면 아님');
assert(W.sceneForMuscle('mobility') === null, 'mobility는 장면 없음');

// back 우산 키: 자극이 큰 세부 부위로
assert(W.sceneForMuscle('back', { traps: 5, lats: 1 }) === 'traps', 'back + 승모근 자극 → traps');
assert(W.sceneForMuscle('back', { lats: 0, lower_back: 2 }) === 'lower_back', 'back + 기립근 자극 → lower_back');

// bodyMap3d KO_LABELS의 모든 키가 장면을 가진다
const bm = fs.readFileSync(path.join(__dirname, 'bodyMap3d.js'), 'utf8');
const koBlock = /const KO_LABELS = \{([\s\S]*?)\};/.exec(bm);
assert(koBlock, 'bodyMap3d KO_LABELS 찾기');
if (koBlock) {
  const keys = [...koBlock[1].matchAll(/^\s*([a-z_]+):/gm)].map((m) => m[1]);
  assert(keys.length >= 15, 'KO_LABELS 키 개수');
  keys.forEach((k) => assert(W.sceneForMuscle(k), `KO_LABELS.${k} 장면 매핑 있음`));
}

const labels = W.SCENE_ORDER.map((s) => W.SCENES[s].label);
assert(JSON.stringify(labels) === JSON.stringify(EXPECTED_LABELS.concat(['스트레칭'])), `장면 이름 ${labels}`);
assert(W.SCENE_ORDER.includes('cardio'), 'SCENE_ORDER에 유산소');
assert(W.SCENE_ORDER.length === 17, '장면 17개 (근육 15 + 유산소 + 스트레칭)');
assert(W.SCENE_ORDER.includes('mobility') && W.SCENES.mobility.label === '스트레칭', 'SCENE_ORDER에 스트레칭');

// 2) 색 / 포맷 / 오버레이 문구
assert(W.colorForPct(1.5) === '#b8ff3d', '1.5% 이상 라임');
assert(W.colorForPct(2.4) === '#b8ff3d', '2.4% 라임');
assert(W.colorForPct(1.4) === '#1aa88a', '1.4% 청록');
assert(W.formatPct(1.84) === '+1.8%', 'formatPct 반올림');
assert(W.formatPct(0.2) === '+0.2%', 'formatPct 0.2');
assert(W.formatMinutes(30) === '30분', 'formatMinutes 30');
assert(W.formatMinutes(0) === '0분', 'formatMinutes 0');

let c = W.overlayCopy({ scene: 'chest', label: '가슴', pct: 1.8 });
assert(c && c.kicker === '오늘의 성장' && c.bigText === '가슴 +1.8%' && c.color === '#b8ff3d', `가슴 오버레이 ${JSON.stringify(c)}`);
c = W.overlayCopy({ scene: 'cardio', label: '유산소', minutes: 30 });
assert(c && c.kicker === '오늘의 운동' && c.bigText === '유산소 30분' && c.color === '#1aa88a', `유산소 오버레이 ${JSON.stringify(c)}`);
c = W.overlayCopy({ scene: 'biceps', label: '이두', pct: null });
assert(c && c.kicker === '오늘의 운동' && c.bigText === '이두 완료!', `성장 없는 근육 오버레이 ${JSON.stringify(c)}`);

// 3) pickScene — 개별 근육 성장률 우선
const wk = { date: '2026-11-27', exercises: [{ name: 'x' }] };
const growth = { chest: 0.8, triceps: 1.9, quads: 0.5 };
const growthFn = (_ws, m) => (growth[m] != null ? { growthPct: growth[m] } : null);
let p = W.pickScene(wk, [], { loads: { chest: 10, triceps: 3, quads: 5 }, growthFn });
assert(p && p.scene === 'triceps' && p.pct === 1.9 && p.source === 'growth', `최대 성장 부위(삼두) ${JSON.stringify(p)}`);
assert(p && p.label === '삼두', '삼두 라벨');

// 성장 없음(null/0) → 가장 많이 자극한 개별 부위
p = W.pickScene(wk, [], { loads: { chest: 2, hamstrings: 4, calves: 3 }, growthFn: () => ({ growthPct: 0 }) });
assert(p && p.scene === 'hamstrings' && p.pct === null && p.source === 'trained', `가장 많이 자극(햄스트링) ${JSON.stringify(p)}`);

// back 우산 부하를 세부 부위에 합산 (등 3 > 가슴 2.5)
p = W.pickScene(wk, [], { loads: { back: 2, lats: 1, chest: 2.5 }, growthFn: null });
assert(p && p.scene === 'lats', `등 우산 합산(광배 3 > 가슴 2.5) ${JSON.stringify(p)}`);

// 같은 성장률이면 자극량 큰 쪽
p = W.pickScene(wk, [], {
  loads: { biceps: 2, triceps: 5 },
  growthFn: (_ws, m) => ({ growthPct: 1.2 }),
});
assert(p && p.scene === 'triceps' && p.pct === 1.2, `동점 성장 → 자극량(삼두) ${JSON.stringify(p)}`);

// 아무것도 없음 → null
assert(W.pickScene(wk, [], { loads: {}, growthFn }) === null, '자극 없음 → null');
assert(W.pickScene(wk, [], { loads: { cardio: 5 }, growthFn }) === null, 'loads.cardio만으로는 장면 없음');
assert(W.pickScene(null, []) === null, 'workout 없음 → null');

// 유산소만 (분 있음) → cardio 장면
p = W.pickScene({ date: '2026-11-27', type: 'cardio', duration: 30, exercises: [] }, [], { loads: {}, growthFn: null });
assert(p && p.scene === 'cardio' && p.minutes === 30 && p.source === 'cardio' && p.pct === null, `유산소만 ${JSON.stringify(p)}`);
assert(p && p.label === '유산소', '유산소 라벨');
p = W.pickScene(wk, [], { loads: {}, growthFn: null, cardioMinutes: 20 });
assert(p && p.scene === 'cardio' && p.minutes === 20, `cardioMinutes 옵션 ${JSON.stringify(p)}`);

// 근력+유산소 혼합 → 근력 우선
p = W.pickScene({ date: '2026-11-27', type: 'cardio', duration: 30, exercises: [{ name: 'x' }] }, [], {
  loads: { chest: 4 }, growthFn: null, cardioMinutes: 30,
});
assert(p && p.scene === 'chest' && p.source === 'trained', `혼합 세션은 근력 우선 ${JSON.stringify(p)}`);

// growthFn 예외는 무시
p = W.pickScene(wk, [], { loads: { core: 1 }, growthFn: () => { throw new Error('x'); } });
assert(p && p.scene === 'abs', 'growthFn 예외 → 자극 폴백');

// 기본 경로(ExerciseMuscleMap 전역) 사용
global.ExerciseMuscleMap = { getStimulation: (n) => (n.includes('스쿼트') ? { quads: 3, glutes: 2 } : {}) };
global.getExerciseVolume = (ex) => (ex.weight || 0) * (ex.reps || 0) * (ex.sets || 0);
p = W.pickScene({ date: '2026-11-27', exercises: [{ name: '백 스쿼트', weight: 100, reps: 5, sets: 5 }] }, [], { growthFn: null });
assert(p && p.scene === 'quads', `스쿼트 → 대퇴사두 ${JSON.stringify(p)}`);
delete global.ExerciseMuscleMap;
delete global.getExerciseVolume;

// 4) 에셋 존재 + SW 캐시 + index.html
const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
W.SCENE_ORDER.forEach((s) => {
  ['.mp4', '-poster.jpg'].forEach((ext) => {
    const rel = `assets/celebrate/${s}${ext}`;
    assert(fs.existsSync(path.join(__dirname, rel)), `${rel} 존재`);
    assert(!sw.includes(`'./${rel}'`), `sw ASSETS(설치 시 미리받기)에 ${rel} 없음 — 처음 재생 때 런타임 캐시`);
  });
  const ver = W.CELEBRATE_ASSET_VERSION;
  assert(ver && typeof ver === 'string', 'CELEBRATE_ASSET_VERSION 노출');
  assert(W.videoUrl(s) === `assets/celebrate/${s}.mp4?v=${ver}`, 'videoUrl 버전 쿼리');
  assert(W.posterUrl(s) === `assets/celebrate/${s}-poster.jpg?v=${ver}`, 'posterUrl 버전 쿼리');
});
// 여자 버전: 파일 존재·크기·URL·SW 런타임 캐시(미리받기 안 함)·프로필 판별
W.SCENE_ORDER.forEach((s) => {
  ['.mp4', '-poster.jpg'].forEach((ext) => {
    const rel = `assets/celebrate/female/${s}${ext}`;
    assert(fs.existsSync(path.join(__dirname, rel)), `${rel} 존재`);
    assert(!sw.includes(`'./${rel}'`), `sw ASSETS에 ${rel} 없음 — 런타임 캐시`);
  });
  assert(fs.statSync(path.join(__dirname, `assets/celebrate/female/${s}.mp4`)).size < 1024 * 1024, `${s} 여자 영상 1MB 미만`);
  assert(W.videoUrl(s, true) === `assets/celebrate/female/${s}.mp4?v=${W.CELEBRATE_ASSET_VERSION}`, '여자 videoUrl');
  assert(W.posterUrl(s, true) === `assets/celebrate/female/${s}-poster.jpg?v=${W.CELEBRATE_ASSET_VERSION}`, '여자 posterUrl');
  assert(W.videoUrl(s, false) === `assets/celebrate/${s}.mp4?v=${W.CELEBRATE_ASSET_VERSION}`, '남자 videoUrl 그대로');
});
{
  const mk = (g) => ({ getItem: () => JSON.stringify({ baseRecoveryHours: 48, profile: g ? { gender: g } : {} }) });
  const prev = global.localStorage;
  global.localStorage = mk('female'); assert(W.profileIsFemale() === true, 'female 프로필 → 여자 버전');
  global.localStorage = mk('male'); assert(W.profileIsFemale() === false, 'male → 남자 버전');
  global.localStorage = mk('other'); assert(W.profileIsFemale() === false, 'other → 남자(기존) 버전');
  global.localStorage = mk(''); assert(W.profileIsFemale() === false, '성별 미입력 → 기존 버전');
  global.localStorage = { getItem: () => '{bad json' }; assert(W.profileIsFemale() === false, '깨진 설정 → 기존 버전');
  if (prev === undefined) delete global.localStorage; else global.localStorage = prev;
}
assert(sw.includes(`const CELEBRATE_ASSET_VERSION = '${W.CELEBRATE_ASSET_VERSION}'`), 'sw와 모듈의 영상 버전 문자열이 같다');
assert(sw.includes('isCurrentCelebrateAsset') && sw.includes("searchParams.get('v')"), 'sw 이전은 현재 버전 쿼리만 옮긴다');
assert(!/cache\.match\(\s*key\s*,\s*\{\s*ignoreSearch\s*:\s*true/.test(sw), '축하 영상 캐시 조회에 ignoreSearch 없음');
assert(/recovr-cache-v(\d+)/.test(sw) && Number(/recovr-cache-v(\d+)/.exec(sw)[1]) >= 112, 'sw 버전 v112+');
assert(!sw.includes("assets/celebrate/shoulders.mp4"), '旧 shoulders 에셋 제거');
assert(!sw.includes("assets/celebrate/arms.mp4"), '旧 arms 에셋 제거');
assert(!sw.includes("assets/celebrate/legs-front.mp4"), '旧 legs-front 에셋 제거');
assert(!sw.includes("assets/celebrate/legs-back.mp4"), '旧 legs-back 에셋 제거');
assert(sw.includes("'./workoutCelebrateVideo.js'"), 'sw에 모듈');
assert(/recovr-cache-v(\d+)/.test(sw) && Number(/recovr-cache-v(\d+)/.exec(sw)[1]) >= 100, 'sw 버전 v100+');
assert(sw.includes('206') && sw.includes('Content-Range'), 'sw Range(206) 처리');
assert(sw.includes('handleCelebrateMedia') && sw.includes('cache.put(key, full.clone())'), 'sw 영상 런타임 캐시(처음 재생 때 저장)');
assert(sw.includes('migrateCelebrateEntries'), 'sw 업데이트 시 기존 축하 영상 캐시 이전');
const wcvSrc = fs.readFileSync(path.join(__dirname, 'workoutCelebrateVideo.js'), 'utf8');
assert(wcvSrc.includes("posterImg.addEventListener('error'"), '포스터까지 못 받으면 깨진 이미지 숨김');
assert(fs.readFileSync(path.join(__dirname, 'lazyLoader.js'), 'utf8').includes("'workoutCelebrateVideo.js'") && html.includes('lazyLoader.js'), 'lazyLoader fx 그룹에 등록');
assert(html.includes('<script src="muscleGrowthTracker.js">'), '성장 모듈은 즉시 로드, 축하 영상은 그 뒤(나중에) 로드');

// 5) 영상 속성 (muted, playsinline, poster, 건너뛰기)
const src = fs.readFileSync(path.join(__dirname, 'workoutCelebrateVideo.js'), 'utf8');
assert(/<video[^>]*muted[^>]*playsinline/.test(src), 'video muted playsinline');
assert(src.includes('poster="${posterUrl(scene)}"'), 'video poster');
assert(src.includes('건너뛰기') && src.includes('확인'), '건너뛰기/확인 버튼');
assert(src.includes('prefers-reduced-motion'), 'reduced motion 처리');
assert(src.includes('오늘의 성장') && src.includes('오늘의 운동'), '오늘의 성장/운동 문구');
assert(src.includes('wcv-chips') && src.includes('wcv-headline') && src.includes('wcv-stat'), '왼쪽 칼럼·칩 마크업');
assert(src.includes('linear-gradient(90deg') && src.includes('wcv-fade'), '왼쪽 그라데이션·순차 페이드');
assert(src.includes('wcv-confetti') && src.includes('wcv-reduced'), '컨페티·reduced motion 클래스');
assert(src.includes("options.reveal") || src.includes('o.reveal'), 'reveal 옵션');

// 6) 세션 통계 / 전체 부위 칩
const statsWk = {
  date: '2026-12-02',
  duration: 55,
  type: 'upper',
  exercises: [
    { name: '벤치', weight: 80, reps: 8, sets: 4, setDetails: Array.from({ length: 4 }, () => ({ weight: 80, reps: 8, completed: true })) },
    { name: '러닝', mode: 'duration', durationMin: 20, cardioMetrics: { calories: 180 } },
  ],
};
const st = W.sessionStats(statsWk, [{ inProgress: false }, { inProgress: false }], { cardioMinutes: 20 });
assert(st.volume === 2560, `볼륨 80*8*4=${st.volume}`);
assert(st.sets === 4, `세트 ${st.sets}`);
assert(st.durationMin === 55 && st.cardioMinutes === 20, `시간/유산소 ${JSON.stringify(st)}`);
assert(st.calories === 180, `기록된 칼로리만 ${st.calories}`);
assert(st.workoutCount === 2, `운동 횟수 ${st.workoutCount}`);
const noCal = W.sessionStats({ duration: 40, exercises: [{ name: '벤치', weight: 60, reps: 8, sets: 3 }] }, [], { workoutCount: 1, cardioMinutes: 0 });
assert(noCal.calories === 0 && noCal.volume === 1440 && noCal.sets === 3, `추정 칼로리는 넣지 않음 ${JSON.stringify(noCal)}`);

// 성장+자극+유산소 혼합 — 정렬(성장↓, 자극, 유산소) / 칩은 대표 부위 제외
const mixedLoads = { chest: 8, biceps: 5, triceps: 4, shoulder: 3 };
const mixedGrowth = { chest: 2.8, biceps: 1.2 };
p = W.pickScene(wk, [{ inProgress: false }], {
  loads: mixedLoads,
  growthFn: (_ws, m) => (mixedGrowth[m] != null ? { growthPct: mixedGrowth[m] } : null),
  cardioMinutes: 30,
  workoutCount: 12,
  stats: undefined,
});
// 볼륨은 wk 운동(이름만 있는 x)이라 0일 수 있음 — items/scene 검증
assert(p && p.scene === 'chest' && p.pct === 2.8, `혼합 대표 가슴 ${JSON.stringify(p && { scene: p.scene, pct: p.pct })}`);
const itemText = (p.items || []).map((it) => it.text);
assert(itemText[0] === '가슴 +2.8%' && itemText[1] === '이두 +1.2%', `성장 우선 정렬 ${itemText}`);
assert(itemText.includes('삼두 자극') && itemText.includes('어깨 자극'), `자극 칩 ${itemText}`);
assert(itemText[itemText.length - 1] === '유산소 30분', `유산소 칩 맨 뒤 ${itemText}`);
let copy = W.overlayCopy(Object.assign({}, p, { workoutCount: 12, stats: { volume: 7378, sets: 27, durationMin: 55, cardioMinutes: 30, calories: 337, workoutCount: 12 } }));
assert(copy.headline === '12번째 운동을 완료했어요', `제목 ${copy.headline}`);
assert(JSON.stringify(copy.headlineLines) === JSON.stringify(['12번째 운동을', '완료했어요']), '제목 두 줄');
assert(copy.highlight.text === '가슴 +2.8%' && copy.highlight.color === '#b8ff3d', `하이라이트 ${JSON.stringify(copy.highlight)}`);
assert(copy.chips.every((c) => c.text !== '가슴 +2.8%'), '칩에서 대표 부위 제외');
assert(copy.chips.map((c) => c.text).join(',') === '이두 +1.2%,삼두 자극,어깨 자극,유산소 30분', `나머지 칩 ${copy.chips.map((c)=>c.text)}`);
assert(copy.chips[0].color === '#1aa88a' && copy.chips.find((c) => c.text === '삼두 자극').color === '#1aa88a', '1.2%/자극은 청록');
assert(copy.stats.map((s) => s.key).join(',') === 'volume,sets,duration,cardio,calories', `통계 키 ${copy.stats.map((s)=>s.key)}`);
assert(copy.stats[0].value === '7,378' && copy.stats[0].unit === 'kg', `볼륨 포맷 ${JSON.stringify(copy.stats[0])}`);
assert(copy.stats.find((s) => s.key === 'calories').unit === 'kcal', '칼로리 단위');

// 근육 1개 — 추가 칩 없음
copy = W.overlayCopy({ scene: 'chest', label: '가슴', pct: 1.8, items: [{ scene: 'chest', label: '가슴', pct: 1.8, text: '가슴 +1.8%', color: '#b8ff3d', kind: 'growth' }], stats: { volume: 1000, sets: 8, durationMin: 40 } });
assert(copy.headline === '오늘 운동 완료!', `횟수 없으면 기본 제목 ${copy.headline}`);
assert(copy.chips.length === 0 && copy.moreCount === 0, '한 부위는 칩 없음');
assert(copy.stats.length === 3 && !copy.stats.some((s) => s.key === 'calories' || s.key === 'cardio'), '기록 없는 칼로리/유산소 생략');

// 많이 단련한 날 — 12개 넘어가면 +N
const manyItems = W.SCENE_ORDER.filter((s) => s !== 'cardio').map((s, i) => ({
  scene: s, label: W.SCENES[s].label, pct: i === 0 ? 2.1 : null,
  text: i === 0 ? `${W.SCENES[s].label} +2.1%` : `${W.SCENES[s].label} 자극`,
  color: i === 0 ? '#b8ff3d' : '#1aa88a',
  kind: i === 0 ? 'growth' : 'stimulus',
}));
manyItems.push({ scene: 'cardio', label: '유산소', minutes: 15, text: '유산소 15분', color: '#1aa88a', kind: 'cardio' });
copy = W.overlayCopy({ scene: 'chest', label: '가슴', pct: 2.1, items: manyItems, workoutCount: 93 });
assert(copy.headline.startsWith('93번째'), '93번째 제목');
assert(copy.chips.length === W.CHIP_CAP - 1, `칩 상한 ${copy.chips.length}`);
assert(copy.moreCount === (manyItems.length - 1) - (W.CHIP_CAP - 1), `+N ${copy.moreCount}`);
assert(copy.moreCount >= 1, '넘치면 +N');

// 유산소만
p = W.pickScene({ date: '2026-12-02', type: 'cardio', duration: 30, exercises: [] }, [], { loads: {}, growthFn: null, workoutCount: 5 });
copy = W.overlayCopy(p);
assert(p.source === 'cardio' && copy.highlight.text === '유산소 30분', '유산소만 하이라이트');
assert(copy.chips.length === 0, '유산소만이면 추가 칩 없음');
assert(copy.headline === '5번째 운동을 완료했어요', `유산소 제목 ${copy.headline}`);
assert(copy.stats.some((s) => s.key === 'duration' && s.value === '30'), `유산소 운동 시간 ${JSON.stringify(copy.stats)}`);
assert(!copy.stats.some((s) => s.key === 'calories'), '기록 없는 칼로리 없음');

// 같은 장면(전/측/후면 삼각)은 칩 하나로
p = W.pickScene(wk, [], {
  loads: { front_delts: 2, side_delts: 3, rear_delts: 1, chest: 4 },
  growthFn: (_ws, m) => (m === 'side_delts' ? { growthPct: 1.6 } : (m === 'chest' ? { growthPct: 1.1 } : null)),
});
assert(p.scene === 'shoulder' && p.pct === 1.6, `어깨 성장이 대표 ${JSON.stringify({scene:p.scene,pct:p.pct})}`);
assert((p.items || []).filter((it) => it.scene === 'shoulder').length === 1, '어깨 칩 하나');
assert(p.items.find((it) => it.scene === 'shoulder').text === '어깨 +1.6%', '어깨 성장 문구');


// 7) 스트레칭/모빌리티 장면
{
  global.ExerciseCatalog = require('./exerciseCatalog.js');
  const mob = (names, extra) => Object.assign({ date: '2026-12-13', type: 'full', duration: 15, exercises: names.map((n) => ({ name: n, mode: 'duration', durationMin: 15, durationSets: [{ seconds: 900, completed: true }] })) }, extra || {});
  assert(W.hasMobilityWork(mob(['스트레칭'])) === true, '스트레칭 → 모빌리티 활동');
  assert(W.hasMobilityWork(mob(['햄스트링 스트레칭', '요가'])) === true, '햄스트링 스트레칭·요가 → 모빌리티 활동');
  assert(W.hasMobilityWork(mob(['벤치 프레스'])) === false, '벤치 프레스 → 모빌리티 아님');
  assert(W.hasMobilityWork(mob(['걷기'])) === false, '걷기(유산소) → 모빌리티 아님');
  assert(W.hasMobilityWork({ exercises: [] }) === false, '운동 없음 → 모빌리티 아님');

  // 스트레칭만 → mobility 장면
  let q = W.pickScene(mob(['스트레칭', '폼롤러']), [], { loads: {}, growthFn: null, workoutCount: 3 });
  assert(q && q.scene === 'mobility' && q.source === 'mobility' && q.label === '스트레칭', `스트레칭만 → mobility ${JSON.stringify(q && { scene: q.scene, source: q.source })}`);
  let cc = W.overlayCopy(q);
  assert(cc && cc.kicker === '오늘의 운동' && cc.bigText === '스트레칭 완료!' && cc.highlight.text === '스트레칭 완료!' && cc.color === '#1aa88a', `스트레칭 오버레이 ${JSON.stringify(cc)}`);
  assert(cc.chips.length === 0, '스트레칭만이면 추가 칩 없음');
  assert(cc.headline === '3번째 운동을 완료했어요', `스트레칭 제목 ${cc.headline}`);

  // 시간 0분으로 저장된 스트레칭(체크만)도 mobility
  q = W.pickScene({ date: '2026-12-13', type: 'upper', exercises: [{ name: '스트레칭', mode: 'duration', durationMin: 0 }] }, [], { loads: {}, growthFn: null });
  assert(q && q.scene === 'mobility', `0분 스트레칭도 mobility ${JSON.stringify(q)}`);

  // opts.mobility 로 직접 지정
  q = W.pickScene(wk, [], { loads: {}, growthFn: null, mobility: true });
  assert(q && q.scene === 'mobility', 'opts.mobility');
  assert(W.pickScene(wk, [], { loads: {}, growthFn: null, mobility: false }) === null, 'opts.mobility false → null');

  // 근력 + 스트레칭 → 근력 장면, 칩에 스트레칭
  q = W.pickScene(mob(['벤치 프레스', '스트레칭']), [], { loads: { chest: 4 }, growthFn: null });
  assert(q && q.scene === 'chest' && q.source === 'trained', `근력+스트레칭 → 근력 우선 ${JSON.stringify(q && { scene: q.scene, source: q.source })}`);
  assert((q.items || []).some((it) => it.scene === 'mobility' && it.text === '스트레칭 완료'), `근력+스트레칭 칩 ${JSON.stringify(q.items)}`);
  cc = W.overlayCopy(q);
  assert(cc.chips.some((ch) => ch.scene === 'mobility' && ch.text === '스트레칭 완료'), `근력 장면 칩에 스트레칭 ${JSON.stringify(cc.chips)}`);
  q = W.pickScene(mob(['벤치 프레스', '스트레칭']), [], { loads: { chest: 4 }, growthFn: () => ({ growthPct: 2.2 }) });
  assert(q && q.scene === 'chest' && q.source === 'growth', '성장 기준 근력+스트레칭 → 근력 우선');

  // 유산소 + 스트레칭 (근력 없음) → 유산소 장면 (근력 > 유산소 > 스트레칭)
  q = W.pickScene(mob(['걷기', '스트레칭'], { type: 'cardio' }), [], { loads: {}, growthFn: null, cardioMinutes: 20 });
  assert(q && q.scene === 'cardio', `유산소+스트레칭 → 유산소 ${JSON.stringify(q && q.scene)}`);

  // 남자/여자 URL
  assert(W.videoUrl('mobility', false) === `assets/celebrate/mobility.mp4?v=${W.CELEBRATE_ASSET_VERSION}`, '남자 스트레칭 영상 URL');
  assert(W.videoUrl('mobility', true) === `assets/celebrate/female/mobility.mp4?v=${W.CELEBRATE_ASSET_VERSION}`, '여자 스트레칭 영상 URL');
  assert(W.posterUrl('mobility', true) === `assets/celebrate/female/mobility-poster.jpg?v=${W.CELEBRATE_ASSET_VERSION}`, '여자 스트레칭 포스터 URL');
  delete global.ExerciseCatalog;
}

// 8) 스트레칭만 한 날: 근육 반짝 마무리는 유산소만 한 날처럼 건너뛴다 (오류 없이 false)
{
  const F = require('./workoutSparkleFinale.js');
  const model = F.buildSession({ date: '2026-12-13', exercises: [{ name: '스트레칭', mode: 'duration', durationSets: [{ seconds: 900, completed: true }] }] }, [], {});
  assert(model.rows.every((r) => !r.primary.length && !r.assist.length), '스트레칭은 반짝 근육 묶음 없음');
}

if (failures) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('test-workout-celebrate-video: all passed');
