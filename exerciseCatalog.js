// ============================================================
// RECOVR - 운동 사전 (도구 + 주 부위를 이름 추측이 아니라 '데이터'로 저장)
//
// 운동 이름(기존 기록에 저장된 그대로) → { equipment, muscle, also? }
//   equipment : 도구  barbell | dumbbell | machine | cable | bodyweight | kettlebell | band(밴드) | ezbar(이지바) | landmine(랜드마인) | other
//   muscle    : 주 부위. 근력은 MUSCLE_ORDER 키(chest, back, shoulder, biceps, triceps,
//               quads, hamstrings, adductors, calves, core, forearms),
//               유산소는 'cardio', 스트레칭은 'mobility' (회복 계산에서 제외)
//   also      : (선택) 회복·성장 계산에 같이 잡을 보조 부위 (주 부위가 맨 앞)
//
// - 운동 ID/이름은 바꾸지 않습니다. 저장된 운동 기록은 이름으로 그대로 이 표에 연결됩니다.
// - 표에 없는 이름(사용자가 직접 입력)은 예전처럼 app.js의 키워드 규칙으로 추측합니다.
// - 새 운동을 넣을 때는 반드시 여기에 한 줄을 같이 추가하세요 (test-exercise-catalog.js 가 검사).
// ============================================================

const ExerciseCatalog = (() => {
  const EQUIPMENT_KEYS = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'band', 'ezbar', 'landmine', 'other'];
  const STRENGTH_MUSCLE_KEYS = ['chest', 'back', 'shoulder', 'biceps', 'triceps', 'quads', 'hamstrings', 'adductors', 'calves', 'core', 'forearms'];
  const ACTIVITY_KEYS = ['cardio', 'mobility'];

  const EXERCISES = {
    // 가슴
    '벤치 프레스': { equipment: 'barbell', muscle: 'chest' },
    '인클라인 벤치 프레스': { equipment: 'barbell', muscle: 'chest' },
    '디클라인 벤치 프레스': { equipment: 'barbell', muscle: 'chest' },
    '덤벨 벤치 프레스': { equipment: 'dumbbell', muscle: 'chest' },
    '덤벨 인클라인 프레스': { equipment: 'dumbbell', muscle: 'chest' },
    '체스트 프레스 머신': { equipment: 'machine', muscle: 'chest' },
    '펙덱 플라이': { equipment: 'machine', muscle: 'chest' },
    '케이블 플라이': { equipment: 'cable', muscle: 'chest' },
    '딥스': { equipment: 'bodyweight', muscle: 'chest' },
    '맨몸 딥스': { equipment: 'bodyweight', muscle: 'chest' },
    '링 딥스': { equipment: 'bodyweight', muscle: 'chest' },
    '체스트 딥스': { equipment: 'bodyweight', muscle: 'chest' },
    '푸시업': { equipment: 'bodyweight', muscle: 'chest' },
    '와이드 푸시업': { equipment: 'bodyweight', muscle: 'chest' },
    '케이블 크로스오버': { equipment: 'cable', muscle: 'chest' },
    '케이블 체스트 플라이': { equipment: 'cable', muscle: 'chest' },
    '스미스 머신 벤치 프레스': { equipment: 'machine', muscle: 'chest' },

    // 등
    '랫 풀다운': { equipment: 'machine', muscle: 'back' },
    '풀업': { equipment: 'bodyweight', muscle: 'back' },
    '맨몸 턱걸이': { equipment: 'bodyweight', muscle: 'back' },
    '어시스트 풀업': { equipment: 'machine', muscle: 'back' },
    '시티드 케이블 로우': { equipment: 'cable', muscle: 'back' },
    '벤트오버 바벨로우': { equipment: 'barbell', muscle: 'back' },
    '원암 덤벨 로우': { equipment: 'dumbbell', muscle: 'back' },
    '데드리프트': { equipment: 'barbell', muscle: 'back', also: ['hamstrings'] },
    '루마니안 데드리프트': { equipment: 'barbell', muscle: 'hamstrings' },
    '헥스 바 데드리프트': { equipment: 'barbell', muscle: 'back', also: ['hamstrings', 'quads'] },
    '백 익스텐션': { equipment: 'bodyweight', muscle: 'back' },
    'T바 로우': { equipment: 'barbell', muscle: 'back' },
    '티바 로우': { equipment: 'barbell', muscle: 'back' },
    '머신 로우': { equipment: 'machine', muscle: 'back' },
    '체스트 서포티드 로우': { equipment: 'machine', muscle: 'back' },
    '풀오버': { equipment: 'dumbbell', muscle: 'back' },
    '인버티드 로우': { equipment: 'bodyweight', muscle: 'back' },
    '하이로우 머신': { equipment: 'machine', muscle: 'back' },
    '스트레이트 암 풀다운': { equipment: 'cable', muscle: 'back' },

    // 어깨
    '숄더 프레스 머신': { equipment: 'machine', muscle: 'shoulder' },
    '덤벨 숄더 프레스': { equipment: 'dumbbell', muscle: 'shoulder' },
    '오버헤드 프레스': { equipment: 'barbell', muscle: 'shoulder' },
    '바벨 밀리터리 프레스': { equipment: 'barbell', muscle: 'shoulder' },
    '아놀드 프레스': { equipment: 'dumbbell', muscle: 'shoulder' },
    '덤벨 사이드 레터럴 레이즈': { equipment: 'dumbbell', muscle: 'shoulder' },
    '케이블 레터럴 레이즈': { equipment: 'cable', muscle: 'shoulder' },
    '프론트 레이즈': { equipment: 'dumbbell', muscle: 'shoulder' },
    '리어 델트 플라이': { equipment: 'dumbbell', muscle: 'shoulder' },
    '리어 델트 머신': { equipment: 'machine', muscle: 'shoulder' },
    '페이스 풀': { equipment: 'cable', muscle: 'shoulder' },
    '케이블 페이스 풀': { equipment: 'cable', muscle: 'shoulder' },
    '업라이트 로우': { equipment: 'barbell', muscle: 'shoulder' },
    'W레이즈': { equipment: 'dumbbell', muscle: 'shoulder' },

    // 이두
    '바벨 컬': { equipment: 'barbell', muscle: 'biceps' },
    '덤벨 컬': { equipment: 'dumbbell', muscle: 'biceps' },
    '해머 컬': { equipment: 'dumbbell', muscle: 'biceps' },
    '케이블 컬': { equipment: 'cable', muscle: 'biceps' },
    '프리처 컬': { equipment: 'barbell', muscle: 'biceps' },
    '인클라인 덤벨 컬': { equipment: 'dumbbell', muscle: 'biceps' },
    '컨센트레이션 컬': { equipment: 'dumbbell', muscle: 'biceps' },
    '크로스바디 해머컬': { equipment: 'dumbbell', muscle: 'biceps' },
    '스파이더 컬': { equipment: 'dumbbell', muscle: 'biceps' },

    // 삼두
    '로프 트라이셉스 푸시다운': { equipment: 'cable', muscle: 'triceps' },
    '오버헤드 트라이셉스 익스텐션': { equipment: 'dumbbell', muscle: 'triceps' },
    '스컬크러셔': { equipment: 'barbell', muscle: 'triceps' },
    '클로즈그립 벤치프레스': { equipment: 'barbell', muscle: 'triceps' },
    '딥 머신': { equipment: 'machine', muscle: 'triceps' },
    '로프 암 풀다운': { equipment: 'cable', muscle: 'triceps' },
    '케이블 오버헤드 익스텐션': { equipment: 'cable', muscle: 'triceps' },

    // 대퇴사두
    '스쿼트': { equipment: 'barbell', muscle: 'quads' },
    '바벨 백 스쿼트': { equipment: 'barbell', muscle: 'quads' },
    '프론트 스쿼트': { equipment: 'barbell', muscle: 'quads' },
    '스미스 머신 스쿼트': { equipment: 'machine', muscle: 'quads' },
    '핵 스쿼트': { equipment: 'machine', muscle: 'quads' },
    '레그프레스': { equipment: 'machine', muscle: 'quads' },
    '레그 익스텐션': { equipment: 'machine', muscle: 'quads' },
    '런지': { equipment: 'bodyweight', muscle: 'quads' },
    '덤벨 런지': { equipment: 'dumbbell', muscle: 'quads' },
    '불가리안 스플릿 스쿼트': { equipment: 'dumbbell', muscle: 'quads' },
    '고블릿 스쿼트': { equipment: 'dumbbell', muscle: 'quads' },
    '점프 스쿼트': { equipment: 'bodyweight', muscle: 'quads' },
    '박스 점프': { equipment: 'bodyweight', muscle: 'quads' },
    '월싯': { equipment: 'bodyweight', muscle: 'quads' },
    '스텝업': { equipment: 'bodyweight', muscle: 'quads' },
    '워킹 런지': { equipment: 'bodyweight', muscle: 'quads' },
    '리버스 런지': { equipment: 'bodyweight', muscle: 'quads' },
    '시저 런지': { equipment: 'bodyweight', muscle: 'quads' },

    // 둔근/햄스트링
    '레그컬': { equipment: 'machine', muscle: 'hamstrings' },
    '시티드 레그컬': { equipment: 'machine', muscle: 'hamstrings' },
    '라잉 레그컬': { equipment: 'machine', muscle: 'hamstrings' },
    '힙 쓰러스트': { equipment: 'barbell', muscle: 'hamstrings' },
    '바벨 힙 쓰러스트': { equipment: 'barbell', muscle: 'hamstrings' },
    '힙 쓰러스트 머신': { equipment: 'machine', muscle: 'hamstrings' },
    '글루트 브릿지': { equipment: 'bodyweight', muscle: 'hamstrings' },
    '케틀벨 스윙': { equipment: 'kettlebell', muscle: 'hamstrings' },
    '굿모닝': { equipment: 'barbell', muscle: 'hamstrings', also: ['back'] },
    '백 런지': { equipment: 'bodyweight', muscle: 'hamstrings' },
    'RDL': { equipment: 'barbell', muscle: 'hamstrings' },
    '싱글 레그 데드리프트': { equipment: 'dumbbell', muscle: 'hamstrings' },
    '케이블 킥백': { equipment: 'cable', muscle: 'hamstrings' },
    '글루트 킥백 머신': { equipment: 'machine', muscle: 'hamstrings' },
    '노르딕 컬': { equipment: 'bodyweight', muscle: 'hamstrings' },

    // 내전/외전근
    '힙 어덕션 머신': { equipment: 'machine', muscle: 'adductors' },
    '힙 어브덕션 머신': { equipment: 'machine', muscle: 'adductors' },
    '이너 타이': { equipment: 'machine', muscle: 'adductors' },
    '아웃 타이': { equipment: 'machine', muscle: 'adductors' },
    '코펜하겐 플랭크': { equipment: 'bodyweight', muscle: 'adductors' },

    // 종아리
    '스탠딩 카프레이즈': { equipment: 'machine', muscle: 'calves' },
    '시티드 카프레이즈': { equipment: 'machine', muscle: 'calves' },
    '레그프레스 카프레이즈': { equipment: 'machine', muscle: 'calves' },
    '동키 카프레이즈': { equipment: 'machine', muscle: 'calves' },
    '싱글 레그 카프레이즈': { equipment: 'bodyweight', muscle: 'calves' },

    // 코어
    '플랭크': { equipment: 'bodyweight', muscle: 'core' },
    '사이드 플랭크': { equipment: 'bodyweight', muscle: 'core' },
    '크런치': { equipment: 'bodyweight', muscle: 'core' },
    '레그레이즈': { equipment: 'bodyweight', muscle: 'core' },
    '행잉 레그레이즈': { equipment: 'bodyweight', muscle: 'core' },
    '러시안 트위스트': { equipment: 'bodyweight', muscle: 'core' },
    '싯업': { equipment: 'bodyweight', muscle: 'core' },
    '케이블 크런치': { equipment: 'cable', muscle: 'core' },
    '에이비 휠': { equipment: 'other', muscle: 'core' },
    'TRX 파이크': { equipment: 'other', muscle: 'core' },
    '드래곤 플래그': { equipment: 'bodyweight', muscle: 'core' },
    '케이블 우드찹': { equipment: 'cable', muscle: 'core' },
    '토 투 바': { equipment: 'bodyweight', muscle: 'core' },
    'V싯업': { equipment: 'bodyweight', muscle: 'core' },
    '행잉 니 레이즈': { equipment: 'bodyweight', muscle: 'core' },
    '마운틴 클라이머': { equipment: 'bodyweight', muscle: 'core' },
    '데드버그': { equipment: 'bodyweight', muscle: 'core' },

    // 전완
    '리스트 컬': { equipment: 'dumbbell', muscle: 'forearms' },
    '파머스 워크': { equipment: 'dumbbell', muscle: 'forearms' },
    '리버스 리스트 컬': { equipment: 'dumbbell', muscle: 'forearms' },
    '바 행잉': { equipment: 'bodyweight', muscle: 'forearms' },

    // 기능성 / 전신
    '배틀로프': { equipment: 'other', muscle: 'cardio' },
    '슬레드 푸시': { equipment: 'other', muscle: 'quads', also: ['hamstrings', 'calves'] },
    '슬레드 풀': { equipment: 'other', muscle: 'hamstrings', also: ['back'] },
    '메디신볼 슬램': { equipment: 'other', muscle: 'core', also: ['shoulder'] },
    '케틀벨 클린': { equipment: 'kettlebell', muscle: 'hamstrings', also: ['back', 'shoulder'] },
    '케틀벨 스내치': { equipment: 'kettlebell', muscle: 'hamstrings', also: ['shoulder', 'back'] },
    '터키시 겟업': { equipment: 'kettlebell', muscle: 'core', also: ['shoulder'] },

    // 유산소
    '러닝': { equipment: 'bodyweight', muscle: 'cardio' },
    '트레드밀 러닝': { equipment: 'machine', muscle: 'cardio' },
    '사이클': { equipment: 'machine', muscle: 'cardio' },
    '실내자전거': { equipment: 'machine', muscle: 'cardio' },
    '로잉머신': { equipment: 'machine', muscle: 'cardio' },
    '천국의 계단': { equipment: 'machine', muscle: 'cardio' },
    '스텝퍼': { equipment: 'machine', muscle: 'cardio' },
    '일립티컬': { equipment: 'machine', muscle: 'cardio' },
    '크로스트레이너': { equipment: 'machine', muscle: 'cardio' },
    '줄넘기': { equipment: 'other', muscle: 'cardio' },
    '수영': { equipment: 'other', muscle: 'cardio' },
    '계단 오르기': { equipment: 'bodyweight', muscle: 'cardio' },
    '걷기': { equipment: 'bodyweight', muscle: 'cardio' },
    '버피': { equipment: 'bodyweight', muscle: 'cardio' },
    '인터벌 러닝': { equipment: 'bodyweight', muscle: 'cardio' },
    '어설트 바이크': { equipment: 'machine', muscle: 'cardio' },
    '스핀': { equipment: 'machine', muscle: 'cardio' },
    '인클라인 워킹': { equipment: 'machine', muscle: 'cardio' },

    // 모빌리티
    '스트레칭': { equipment: 'bodyweight', muscle: 'mobility' },
    '모빌리티': { equipment: 'bodyweight', muscle: 'mobility' },
    '동적 스트레칭': { equipment: 'bodyweight', muscle: 'mobility' },
    '정적 스트레칭': { equipment: 'bodyweight', muscle: 'mobility' },
    '폼롤러': { equipment: 'other', muscle: 'mobility' },
    '요가': { equipment: 'bodyweight', muscle: 'mobility' },
    '필라테스': { equipment: 'bodyweight', muscle: 'mobility' },
    '워밍업': { equipment: 'bodyweight', muscle: 'mobility' },
    '쿨다운': { equipment: 'bodyweight', muscle: 'mobility' },
    // ── 추가 운동 (item 4) ──

    // 전완
    '플레이트 핀치': { equipment: 'other', muscle: 'forearms' },
    '리스트 롤러': { equipment: 'other', muscle: 'forearms' },
    '케이블 리스트 컬': { equipment: 'cable', muscle: 'forearms' },
    '그립 트레이너': { equipment: 'other', muscle: 'forearms' },

    // 이두
    '이지바 컬': { equipment: 'ezbar', muscle: 'biceps' },
    '머신 컬': { equipment: 'machine', muscle: 'biceps' },
    '리버스 컬': { equipment: 'ezbar', muscle: 'biceps', also: ['forearms'] },
    '드래그 컬': { equipment: 'barbell', muscle: 'biceps' },
    '21컬': { equipment: 'barbell', muscle: 'biceps' },
    '케이블 해머 컬': { equipment: 'cable', muscle: 'biceps' },
    '밴드 컬': { equipment: 'band', muscle: 'biceps' },
    '조트만 컬': { equipment: 'dumbbell', muscle: 'biceps', also: ['forearms'] },

    // 삼두
    '덤벨 킥백': { equipment: 'dumbbell', muscle: 'triceps' },
    '바 푸시다운': { equipment: 'cable', muscle: 'triceps' },
    '원암 푸시다운': { equipment: 'cable', muscle: 'triceps' },
    '벤치 딥스': { equipment: 'bodyweight', muscle: 'triceps', also: ['chest'] },
    '다이아몬드 푸시업': { equipment: 'bodyweight', muscle: 'triceps', also: ['chest'] },
    'JM 프레스': { equipment: 'barbell', muscle: 'triceps', also: ['chest'] },
    '밴드 푸시다운': { equipment: 'band', muscle: 'triceps' },
    '머신 트라이셉스 익스텐션': { equipment: 'machine', muscle: 'triceps' },

    // 종아리
    '스미스 카프레이즈': { equipment: 'machine', muscle: 'calves' },
    '덤벨 카프레이즈': { equipment: 'dumbbell', muscle: 'calves' },
    '티비얼 레이즈': { equipment: 'bodyweight', muscle: 'calves' },
    '토 워크': { equipment: 'bodyweight', muscle: 'calves' },

    // 내전/외전
    '케이블 어브덕션': { equipment: 'cable', muscle: 'adductors' },
    '케이블 어덕션': { equipment: 'cable', muscle: 'adductors' },
    '사이드 레그레이즈': { equipment: 'bodyweight', muscle: 'adductors' },
    '밴드 사이드 스텝': { equipment: 'band', muscle: 'adductors' },
    '클램쉘': { equipment: 'band', muscle: 'adductors', also: ['hamstrings'] },
    '파이어하이드런트': { equipment: 'bodyweight', muscle: 'adductors', also: ['hamstrings'] },

    // 스트레칭
    '햄스트링 스트레칭': { equipment: 'bodyweight', muscle: 'mobility' },
    '대퇴사두 스트레칭': { equipment: 'bodyweight', muscle: 'mobility' },
    '힙 플렉서 스트레칭': { equipment: 'bodyweight', muscle: 'mobility' },
    '가슴 스트레칭': { equipment: 'bodyweight', muscle: 'mobility' },
    '어깨 스트레칭': { equipment: 'bodyweight', muscle: 'mobility' },
    '고양이 낙타 자세': { equipment: 'bodyweight', muscle: 'mobility' },
    '비둘기 자세': { equipment: 'bodyweight', muscle: 'mobility' },
    '흉추 회전': { equipment: 'bodyweight', muscle: 'mobility' },

    // 기능성
    '파워 클린': { equipment: 'barbell', muscle: 'hamstrings', also: ['back', 'shoulder', 'quads'] },
    '행 클린': { equipment: 'barbell', muscle: 'hamstrings', also: ['back', 'shoulder', 'quads'] },
    '바벨 스내치': { equipment: 'barbell', muscle: 'hamstrings', also: ['shoulder', 'back', 'quads'] },
    '푸시 프레스': { equipment: 'barbell', muscle: 'shoulder', also: ['triceps', 'quads'] },
    '쓰러스터': { equipment: 'barbell', muscle: 'quads', also: ['shoulder'] },
    '월볼': { equipment: 'other', muscle: 'quads', also: ['shoulder', 'core'] },
    '케틀벨 프레스': { equipment: 'kettlebell', muscle: 'shoulder', also: ['triceps'] },
    '베어 크롤': { equipment: 'bodyweight', muscle: 'core', also: ['shoulder'] },

    // 가슴
    '덤벨 플라이': { equipment: 'dumbbell', muscle: 'chest' },
    '인클라인 덤벨 플라이': { equipment: 'dumbbell', muscle: 'chest' },
    '덤벨 디클라인 프레스': { equipment: 'dumbbell', muscle: 'chest' },
    '디클라인 푸시업': { equipment: 'bodyweight', muscle: 'chest' },
    '케이블 인클라인 플라이': { equipment: 'cable', muscle: 'chest' },

    // 등
    '바벨 슈러그': { equipment: 'barbell', muscle: 'back' },
    '덤벨 슈러그': { equipment: 'dumbbell', muscle: 'back' },
    '친업': { equipment: 'bodyweight', muscle: 'back' },
    '펜들레이 로우': { equipment: 'barbell', muscle: 'back' },
    '랙 풀': { equipment: 'barbell', muscle: 'back', also: ['hamstrings'] },
    '슈퍼맨': { equipment: 'bodyweight', muscle: 'back' },
    '랜드마인 로우': { equipment: 'landmine', muscle: 'back', also: ['biceps'] },
    '이지바 로우': { equipment: 'ezbar', muscle: 'back', also: ['biceps'] },

    // 어깨
    '머신 레터럴 레이즈': { equipment: 'machine', muscle: 'shoulder' },
    '벤트오버 레터럴 레이즈': { equipment: 'dumbbell', muscle: 'shoulder' },
    '케이블 리어 델트 플라이': { equipment: 'cable', muscle: 'shoulder' },
    'Y레이즈': { equipment: 'dumbbell', muscle: 'shoulder' },
    '랜드마인 프레스': { equipment: 'landmine', muscle: 'shoulder', also: ['chest', 'triceps'] },
    '밴드 페이스 풀': { equipment: 'band', muscle: 'shoulder' },
    '어깨 외회전': { equipment: 'band', muscle: 'shoulder' },

    // 대퇴사두
    '피스톨 스쿼트': { equipment: 'bodyweight', muscle: 'quads' },
    '박스 스쿼트': { equipment: 'barbell', muscle: 'quads' },
    '스미스 런지': { equipment: 'machine', muscle: 'quads' },
    '스모 스쿼트': { equipment: 'dumbbell', muscle: 'quads', also: ['adductors'] },

    // 둔근/햄스트링
    '스모 데드리프트': { equipment: 'barbell', muscle: 'hamstrings', also: ['back', 'quads'] },
    '스티프 레그 데드리프트': { equipment: 'barbell', muscle: 'hamstrings' },
    '케이블 풀스루': { equipment: 'cable', muscle: 'hamstrings' },
    '45도 하이퍼익스텐션': { equipment: 'machine', muscle: 'hamstrings', also: ['back'] },

    // 코어
    '팔로프 프레스': { equipment: 'cable', muscle: 'core' },
    '할로우 홀드': { equipment: 'bodyweight', muscle: 'core' },
    '플랭크 숄더탭': { equipment: 'bodyweight', muscle: 'core' },
    '버드독': { equipment: 'bodyweight', muscle: 'core' },
    '랜드마인 로테이션': { equipment: 'landmine', muscle: 'core' },
  };

  function norm(name) {
    return String(name == null ? '' : name).toLowerCase().replace(/\s+/g, '');
  }

  const BY_NORM = {};
  Object.keys(EXERCISES).forEach((name) => { BY_NORM[norm(name)] = EXERCISES[name]; });

  /** @returns {{equipment:string, muscle:string, also?:string[]}|null} */
  function get(name) {
    if (!name) return null;
    return EXERCISES[name] || BY_NORM[norm(name)] || null;
  }

  function getEquipment(name) {
    const e = get(name);
    return e ? e.equipment : null;
  }

  /** 주 부위 키 (근력/cardio/mobility). 표에 없으면 null */
  function getPrimaryMuscle(name) {
    const e = get(name);
    return e ? e.muscle : null;
  }

  /** 회복 계산용 근력 부위 목록 (주 부위가 맨 앞). 유산소/모빌리티는 []. 표에 없으면 null */
  function getMuscles(name) {
    const e = get(name);
    if (!e) return null;
    if (ACTIVITY_KEYS.indexOf(e.muscle) !== -1) return [];
    return [e.muscle].concat(e.also || []);
  }

  /** 'cardio' / 'mobility' 활동 태그 목록. 표에 없으면 null */
  function getActivityTags(name) {
    const e = get(name);
    if (!e) return null;
    return ACTIVITY_KEYS.indexOf(e.muscle) !== -1 ? [e.muscle] : [];
  }

  function names() {
    return Object.keys(EXERCISES);
  }

  return {
    EXERCISES,
    EQUIPMENT_KEYS,
    STRENGTH_MUSCLE_KEYS,
    ACTIVITY_KEYS,
    get,
    getEquipment,
    getPrimaryMuscle,
    getMuscles,
    getActivityTags,
    names,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ExerciseCatalog;
