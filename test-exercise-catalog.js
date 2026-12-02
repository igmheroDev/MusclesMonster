/* 운동 사전(ExerciseCatalog) 검사
 * - 모든 운동에 도구(equipment)와 주 부위(muscle) 데이터가 있어야 함
 * - 오분류 수정(인클라인 덤벨 컬, 워킹 런지, 일립티컬 …) 유지
 * - 기존 이름(저장된 기록과 연결되는 키)은 하나도 바뀌지 않음
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let failed = 0;
function ok(cond, name) { if (cond) console.log('PASS:', name); else { failed++; console.log('FAIL:', name); } }
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

const noop = () => {};
function makeSandbox(withCatalog) {
  const sb = {
    console, addEventListener: noop, setTimeout: noop, requestAnimationFrame: noop,
    localStorage: { getItem() { return null; }, setItem: noop },
    document: { addEventListener: noop, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } },
    navigator: {}, matchMedia: () => ({ matches: false, addEventListener: noop }),
  };
  sb.window = sb;
  vm.createContext(sb);
  if (withCatalog) vm.runInContext(read('exerciseCatalog.js') + '\n;this.__CAT=ExerciseCatalog;', sb, { filename: 'exerciseCatalog.js' });
  const appSrc = read('app.js').replace(/\n\/\/ Returns: \{ chest[\s\S]*$/, '');
  vm.runInContext(appSrc + '\n;this.__APP={COMMON_EXERCISES,getMusclesFromExerciseName,getActivityTagsFromExerciseName,MUSCLE_ORDER,MUSCLE_LABELS,NON_MUSCLE_LABELS};', sb, { filename: 'app.js' });
  vm.runInContext(read('exerciseMuscleMap.js') + '\n;this.__EM=ExerciseMuscleMap;', sb, { filename: 'exerciseMuscleMap.js' });
  vm.runInContext(read('exercisePicker.js') + '\n;this.__EP=ExercisePicker;', sb, { filename: 'exercisePicker.js' });
  return sb;
}

const sb = makeSandbox(true);
const { COMMON_EXERCISES, getMusclesFromExerciseName: muscles, getActivityTagsFromExerciseName: acts } = sb.__APP;
const Catalog = sb.__CAT;
const EP = sb.__EP;
const STIM = sb.__EM.STIM_PROFILES;
const legacy = JSON.parse(read('test-data-legacy-exercise-names.json'));

// 1. 모든 운동에 도구 + 주 부위 데이터
const badEquip = COMMON_EXERCISES.filter((n) => { const e = Catalog.get(n); return !e || Catalog.EQUIPMENT_KEYS.indexOf(e.equipment) === -1; });
ok(badEquip.length === 0, `모든 운동에 도구(equipment) 데이터 있음 (없는 것: ${badEquip.join(', ') || '없음'})`);
const validMuscle = Catalog.STRENGTH_MUSCLE_KEYS.concat(Catalog.ACTIVITY_KEYS);
const badMuscle = COMMON_EXERCISES.filter((n) => { const e = Catalog.get(n); return !e || validMuscle.indexOf(e.muscle) === -1; });
ok(badMuscle.length === 0, `모든 운동에 주 부위(muscle) 데이터 있음 (없는 것: ${badMuscle.join(', ') || '없음'})`);
ok(Catalog.names().length === COMMON_EXERCISES.length && Catalog.names().every((n) => COMMON_EXERCISES.indexOf(n) !== -1),
  '운동 사전과 운동 이름 목록이 서로 같은 이름 집합');

// 2. 기존 이름 유지(저장된 기록과 연결)
ok(legacy.length === 164, '기존 운동 164개 목록 고정');
ok(legacy.every((n) => COMMON_EXERCISES.indexOf(n) !== -1), '기존 운동 이름이 하나도 사라지거나 바뀌지 않음');
ok(Catalog.get('벤치프레스') === Catalog.get('벤치 프레스') && Catalog.get('벤치프레스') !== null, '띄어쓰기가 달라도 같은 운동으로 연결');

// 3. 자극(stim) 데이터와 일치
const strength = COMMON_EXERCISES.filter((n) => Catalog.ACTIVITY_KEYS.indexOf(Catalog.get(n).muscle) === -1);
const noStim = strength.filter((n) => !STIM[n]);
ok(noStim.length === 0, `근력 운동은 전부 자극(stim) 프로필이 있음 (없는 것: ${noStim.join(', ') || '없음'})`);
const primaryMismatch = strength.filter((n) => STIM[n] && STIM[n][Catalog.get(n).muscle] !== 3);
ok(primaryMismatch.length === 0, `사전의 주 부위는 자극 프로필에서도 주자극(3) (불일치: ${primaryMismatch.join(', ') || '없음'})`);
const alsoMismatch = strength.filter((n) => (Catalog.get(n).also || []).some((m) => !STIM[n] || !STIM[n][m]));
ok(alsoMismatch.length === 0, `보조 부위(also)는 자극 프로필에도 있음 (불일치: ${alsoMismatch.join(', ') || '없음'})`);
const activityWithStim = COMMON_EXERCISES.filter((n) => Catalog.ACTIVITY_KEYS.indexOf(Catalog.get(n).muscle) !== -1 && STIM[n]);
ok(activityWithStim.length === 0, '유산소/스트레칭은 의도적으로 자극 프로필 없음(회복 계산 제외)');

// 4. 도구 필터
const byEquip = {};
EP.getCatalog().forEach((it) => { (byEquip[it.equipment] = byEquip[it.equipment] || []).push(it.name); });
['벤치 프레스', '인클라인 벤치 프레스', '스쿼트', '바벨 백 스쿼트', '데드리프트', '오버헤드 프레스', '굿모닝', 'RDL'].forEach((n) => {
  ok((byEquip.barbell || []).indexOf(n) !== -1, `바벨 필터에 '${n}' 있음`);
});
ok((byEquip.other || []).length <= 16, `'기타'는 진짜 기타만 (${(byEquip.other || []).length}개: ${(byEquip.other || []).join(', ')})`);
ok((byEquip.machine || []).indexOf('랫 풀다운') !== -1 && (byEquip.cable || []).indexOf('스트레이트 암 풀다운') !== -1, '랫 풀다운=머신, 스트레이트 암 풀다운=케이블');

// 5. 오분류 수정
function cat(n) { return EP.getPrimaryCategory(n); }
ok(muscles('인클라인 덤벨 컬')[0] === 'biceps' && !muscles('인클라인 덤벨 컬').includes('chest') && cat('인클라인 덤벨 컬') === 'arms', '인클라인 덤벨 컬 = 이두(팔), 가슴 아님');
ok(cat('워킹 런지') === 'quads' && muscles('워킹 런지')[0] === 'quads' && acts('워킹 런지').length === 0, '워킹 런지 = 대퇴사두, 유산소 아님');
['일립티컬', '로잉머신', '인클라인 워킹'].forEach((n) => {
  ok(cat(n) === 'cardio' && muscles(n).length === 0 && acts(n).includes('cardio'), `${n} = 유산소만 (근육 0개)`);
});
ok(cat('굿모닝') === 'hamstrings' && muscles('굿모닝').includes('back'), '굿모닝 = 둔근/햄스트링 주, 등 보조');
ok(muscles('데드리프트').join() === 'back,hamstrings', '데드리프트 부위는 기존과 동일(등, 햄스트링)');
ok(cat('배틀로프') === 'cardio' && muscles('배틀로프').length === 0, '배틀로프 = 유산소');
['슬레드 푸시', '슬레드 풀', '메디신볼 슬램', '케틀벨 클린', '케틀벨 스내치', '터키시 겟업'].forEach((n) => {
  ok(cat(n) !== 'all' && muscles(n).length > 0 && Object.keys(sb.__EM.getStimulation(n)).length > 0, `${n} = 주 부위와 자극 데이터 있음 (이전: 분류 없음)`);
});
ok(EP.getCatalog().filter((it) => it.category === 'all' && Catalog.get(it.name)).length === 0, "고르는 화면에서 '분류 없음'으로 떨어지는 운동 0개");

// 6. 사전에 없는 직접 입력 이름은 키워드 추측(개선됨)
ok(muscles('인클라인 해머 컬')[0] === 'biceps', '직접 입력 "인클라인 해머 컬" → 이두');
ok(muscles('인클라인 덤벨 프레스 변형').includes('chest'), '직접 입력 "인클라인 … 프레스" → 가슴(인클라인만 있어도 가슴)');
ok(muscles('일립티컬 머신').length === 0 && acts('일립티컬 머신').includes('cardio'), '직접 입력 "일립티컬 머신" → 유산소만');
ok(muscles('덤벨 워킹 런지').includes('quads') && acts('덤벨 워킹 런지').length === 0, '직접 입력 "덤벨 워킹 런지" → 대퇴사두');
ok(EP.getEquipmentType('내 맘대로 덤벨 데드리프트') === 'dumbbell', '직접 입력 "덤벨 데드리프트" → 덤벨');

// 6b. item 4: 추가 운동 검사
const added = COMMON_EXERCISES.filter((n) => legacy.indexOf(n) === -1);
ok(added.length >= 50 && added.length <= 80, `추가 운동 50~80개 (실제 ${added.length}개)`);
const normName = (n) => String(n).toLowerCase().replace(/\s+/g, '');
ok(new Set(COMMON_EXERCISES.map(normName)).size === COMMON_EXERCISES.length, '이름 중복 없음(띄어쓰기·대소문자 무시)');
const legacySnap = JSON.parse(read('test-data-legacy-catalog.json'));
ok(Object.keys(legacySnap).every((n) => JSON.stringify(Catalog.get(n)) === JSON.stringify(legacySnap[n])), '기존 164개의 도구·부위 데이터는 하나도 바뀌지 않음');
const stimLevels = (n) => sb.__EM.getStimulation(n);
ok(added.every((n) => {
  const e = Catalog.get(n); if (!e) return false;
  if (Catalog.ACTIVITY_KEYS.indexOf(e.muscle) !== -1) return Object.keys(stimLevels(n)).length === 0;
  const st = STIM[n]; return !!st && st[e.muscle] === 3 && Object.keys(st).length >= 1 && (e.also || []).every((m) => !!st[m]);
}), '추가 운동 전부: 도구 + 주 부위 + 보조 부위 + 자극 데이터(스트레칭은 의도적으로 없음)');
const addedByGroup = {};
added.forEach((n) => { const m = Catalog.get(n).muscle; addedByGroup[m] = (addedByGroup[m] || 0) + 1; });
['forearms', 'triceps', 'biceps', 'calves', 'adductors', 'mobility'].forEach((m) => ok((addedByGroup[m] || 0) >= 4, `얇은 그룹 보강: ${m} +${addedByGroup[m] || 0}개`));
ok(added.filter((n) => ['hamstrings', 'quads', 'shoulder', 'core'].indexOf(Catalog.get(n).muscle) !== -1 && ['bodyweight', 'barbell', 'dumbbell', 'kettlebell', 'other'].indexOf(Catalog.get(n).equipment) !== -1).length > 0, '기능성(클린·스내치 등) 추가됨');
['band', 'ezbar', 'landmine'].forEach((eq) => ok((byEquip[eq] || []).length >= 3, `${eq} 필터에 3개 이상 (${(byEquip[eq] || []).length}개: ${(byEquip[eq] || []).join(', ')})`));
ok(Catalog.EQUIPMENT_KEYS.every((k) => read('index.html').indexOf(`<option value="${k}">`) !== -1), 'index.html 도구 선택 목록에 모든 도구 키가 있음');
ok(/id: 'band'/.test(read('exercisePicker.js')) && /id: 'ezbar'/.test(read('exercisePicker.js')) && /id: 'landmine'/.test(read('exercisePicker.js')), '피커 도구 목록에 밴드/이지바/랜드마인');
ok(EP.getEquipmentType('내 밴드 운동') === 'band' && EP.getEquipmentType('이지바 프레스') === 'ezbar' && EP.getEquipmentType('랜드마인 스쿼트') === 'landmine', '직접 입력 이름도 밴드/이지바/랜드마인 추측');
// 새 운동도 회복 계산에 쓰이는 부위가 나옴 (유산소/스트레칭 제외)
ok(muscles('조트만 컬')[0] === 'biceps' && muscles('조트만 컬').includes('forearms'), '조트만 컬 → 이두 + 전완');
ok(muscles('파워 클린').join() === 'hamstrings,back,shoulder,quads', '파워 클린 → 둔근/햄스트링 + 등·어깨·대퇴사두');
ok(muscles('흉추 회전').length === 0 && acts('흉추 회전').includes('mobility'), '흉추 회전 → 스트레칭(회복 계산 제외)');
// 대표 운동이 추천 위쪽에 남음(가나다순 아님)
const chestTop = sb.__EM.getExercisesForMuscle('chest', { minLevel: 3, limit: 3 }).map((x) => x.name);
ok(chestTop[0] === '벤치 프레스', `가슴 추천 맨 위는 대표 운동(벤치 프레스) (실제 ${chestTop.join(', ')})`);

// 7. 사전을 못 불러와도(구버전 캐시 등) 앱이 깨지지 않음
const sb2 = makeSandbox(false);
ok(sb2.__APP.getMusclesFromExerciseName('벤치 프레스')[0] === 'chest', '사전 없이도 키워드 추측으로 동작');

// 8. index.html / sw.js 연결
const html = read('index.html');
ok(html.indexOf('exerciseCatalog.js') !== -1 && html.indexOf('exerciseCatalog.js') < html.indexOf('src="app.js"'), 'index.html에서 app.js보다 먼저 불러옴');
ok(read('sw.js').split('exerciseCatalog.js').length - 1 >= 2, 'sw.js 미리 받기 + 네트워크 우선 목록에 포함');

if (failed) { console.log(`=== 최종: ${failed} FAILED ✗ ===`); process.exit(1); }
console.log('=== 최종: ALL PASSED ✓ ===');
