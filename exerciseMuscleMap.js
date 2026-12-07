// ============================================================
// RECOVR - 운동 ↔ 근육 자극 매핑 (독립 모듈)
// 기존 getMusclesFromExerciseName 을 참조만 하고 수정하지 않음
// intensity: 3=주자극, 2=보조, 1=협응
// ============================================================

const ExerciseMuscleMap = (() => {
  const LEVEL = { primary: 3, secondary: 2, assist: 1 };
  const LEVEL_LABELS = {
    3: '주자극',
    2: '보조',
    1: '협응',
  };

  // 자주 쓰는 운동의 명시적 자극 프로필 (이름 정규화 전 원문 키)
  const STIM_PROFILES = {
    // 가슴
    '벤치 프레스': { chest: 3, triceps: 2, shoulder: 2 },
    '인클라인 벤치 프레스': { chest: 3, shoulder: 2, triceps: 2 },
    '디클라인 벤치 프레스': { chest: 3, triceps: 2, shoulder: 1 },
    '덤벨 벤치 프레스': { chest: 3, triceps: 2, shoulder: 2 },
    '덤벨 인클라인 프레스': { chest: 3, shoulder: 2, triceps: 2 },
    '체스트 프레스 머신': { chest: 3, triceps: 2, shoulder: 1 },
    '펙덱 플라이': { chest: 3, shoulder: 1 },
    '케이블 플라이': { chest: 3, shoulder: 1 },
    '케이블 크로스오버': { chest: 3, shoulder: 1 },
    '케이블 체스트 플라이': { chest: 3, shoulder: 1 },
    '스미스 머신 벤치 프레스': { chest: 3, triceps: 2, shoulder: 2 },
    '딥스': { chest: 3, triceps: 3, shoulder: 2 },
    '맨몸 딥스': { chest: 3, triceps: 3, shoulder: 2 },
    '링 딥스': { chest: 3, triceps: 3, shoulder: 2, core: 1 },
    '체스트 딥스': { chest: 3, triceps: 2, shoulder: 2 },
    '푸시업': { chest: 3, triceps: 2, shoulder: 2, core: 1 },
    '와이드 푸시업': { chest: 3, shoulder: 2, triceps: 1, core: 1 },

    // 등
    '랫 풀다운': { back: 3, biceps: 2, forearms: 1 },
    '풀업': { back: 3, biceps: 2, forearms: 2, core: 1 },
    '맨몸 턱걸이': { back: 3, biceps: 2, forearms: 2 },
    '어시스트 풀업': { back: 3, biceps: 2, forearms: 1 },
    '시티드 케이블 로우': { back: 3, biceps: 2, forearms: 1 },
    '벤트오버 바벨로우': { back: 3, biceps: 2, core: 1, hamstrings: 1 },
    '원암 덤벨 로우': { back: 3, biceps: 2, core: 1 },
    '데드리프트': { back: 3, hamstrings: 3, quads: 2, core: 2, forearms: 2 },
    '루마니안 데드리프트': { hamstrings: 3, back: 2, core: 2, forearms: 1 },
    '헥스 바 데드리프트': { back: 3, quads: 3, hamstrings: 2, core: 2, forearms: 1 },
    '백 익스텐션': { back: 3, hamstrings: 2, core: 1 },
    'T바 로우': { back: 3, biceps: 2, core: 1 },
    '티바 로우': { back: 3, biceps: 2, core: 1 },
    '머신 로우': { back: 3, biceps: 2 },
    '체스트 서포티드 로우': { back: 3, biceps: 2 },
    '풀오버': { back: 3, chest: 2, core: 1 },
    '인버티드 로우': { back: 3, biceps: 2, core: 1 },
    '하이로우 머신': { back: 3, biceps: 2 },
    '스트레이트 암 풀다운': { back: 3, core: 1 },

    // 어깨
    '숄더 프레스 머신': { shoulder: 3, triceps: 2 },
    '덤벨 숄더 프레스': { shoulder: 3, triceps: 2, core: 1 },
    '오버헤드 프레스': { shoulder: 3, triceps: 2, core: 2 },
    '바벨 밀리터리 프레스': { shoulder: 3, triceps: 2, core: 2 },
    '아놀드 프레스': { shoulder: 3, triceps: 2 },
    '덤벨 사이드 레터럴 레이즈': { shoulder: 3 },
    '케이블 레터럴 레이즈': { shoulder: 3 },
    '프론트 레이즈': { shoulder: 3 },
    '리어 델트 플라이': { shoulder: 3, back: 1 },
    '리어 델트 머신': { shoulder: 3 },
    '페이스 풀': { shoulder: 3, back: 2 },
    '케이블 페이스 풀': { shoulder: 3, back: 2 },
    '업라이트 로우': { shoulder: 3, biceps: 1 },
    'W레이즈': { shoulder: 3, back: 1 },

    // 이두
    '바벨 컬': { biceps: 3, forearms: 2 },
    '덤벨 컬': { biceps: 3, forearms: 1 },
    '해머 컬': { biceps: 3, forearms: 2 },
    '케이블 컬': { biceps: 3, forearms: 1 },
    '프리처 컬': { biceps: 3 },
    '인클라인 덤벨 컬': { biceps: 3 },
    '컨센트레이션 컬': { biceps: 3 },
    '크로스바디 해머컬': { biceps: 3, forearms: 2 },
    '스파이더 컬': { biceps: 3 },

    // 삼두
    '로프 트라이셉스 푸시다운': { triceps: 3 },
    '오버헤드 트라이셉스 익스텐션': { triceps: 3 },
    '스컬크러셔': { triceps: 3 },
    '클로즈그립 벤치프레스': { triceps: 3, chest: 2, shoulder: 1 },
    '딥 머신': { triceps: 3, chest: 2 },
    '로프 암 풀다운': { triceps: 3 },
    '케이블 오버헤드 익스텐션': { triceps: 3 },

    // 하체
    '스쿼트': { quads: 3, hamstrings: 2, core: 2, calves: 1 },
    '바벨 백 스쿼트': { quads: 3, hamstrings: 2, core: 2, calves: 1 },
    '프론트 스쿼트': { quads: 3, core: 3, hamstrings: 1 },
    '스미스 머신 스쿼트': { quads: 3, hamstrings: 2, core: 1 },
    '핵 스쿼트': { quads: 3, hamstrings: 1 },
    '레그프레스': { quads: 3, hamstrings: 2 },
    '레그 익스텐션': { quads: 3 },
    '런지': { quads: 3, hamstrings: 2, core: 1 },
    '덤벨 런지': { quads: 3, hamstrings: 2, core: 1 },
    '불가리안 스플릿 스쿼트': { quads: 3, hamstrings: 2, core: 1 },
    '고블릿 스쿼트': { quads: 3, core: 2, hamstrings: 1 },
    '점프 스쿼트': { quads: 3, calves: 2, hamstrings: 1 },
    '박스 점프': { quads: 3, calves: 2, hamstrings: 1 },
    '월싯': { quads: 3, core: 1 },
    '스텝업': { quads: 3, hamstrings: 2 },
    '워킹 런지': { quads: 3, hamstrings: 2, core: 1 },
    '리버스 런지': { quads: 3, hamstrings: 2 },
    '시저 런지': { quads: 3, hamstrings: 2 },

    '레그컬': { hamstrings: 3 },
    '시티드 레그컬': { hamstrings: 3 },
    '라잉 레그컬': { hamstrings: 3 },
    '힙 쓰러스트': { hamstrings: 3, core: 1 },
    '바벨 힙 쓰러스트': { hamstrings: 3, core: 1 },
    '힙 쓰러스트 머신': { hamstrings: 3 },
    '글루트 브릿지': { hamstrings: 3, core: 1 },
    '케틀벨 스윙': { hamstrings: 3, core: 2, back: 1, shoulder: 1 },
    '굿모닝': { hamstrings: 3, back: 2, core: 2 },
    '백 런지': { quads: 2, hamstrings: 3 },
    'RDL': { hamstrings: 3, back: 2, core: 2 },
    '싱글 레그 데드리프트': { hamstrings: 3, core: 2 },
    '케이블 킥백': { hamstrings: 3 },
    '글루트 킥백 머신': { hamstrings: 3 },
    '노르딕 컬': { hamstrings: 3 },

    '힙 어덕션 머신': { adductors: 3 },
    '힙 어브덕션 머신': { adductors: 3 },
    '이너 타이': { adductors: 3 },
    '아웃 타이': { adductors: 3 },
    '코펜하겐 플랭크': { adductors: 3, core: 2 },

    '스탠딩 카프레이즈': { calves: 3 },
    '시티드 카프레이즈': { calves: 3 },
    '레그프레스 카프레이즈': { calves: 3 },
    '동키 카프레이즈': { calves: 3 },
    '싱글 레그 카프레이즈': { calves: 3 },

    // 코어
    '플랭크': { core: 3, shoulder: 1 },
    '사이드 플랭크': { core: 3, shoulder: 1 },
    '크런치': { core: 3 },
    '레그레이즈': { core: 3 },
    '행잉 레그레이즈': { core: 3, forearms: 1 },
    '러시안 트위스트': { core: 3 },
    '싯업': { core: 3 },
    '케이블 크런치': { core: 3 },
    '에이비 휠': { core: 3, shoulder: 1 },
    'TRX 파이크': { core: 3, shoulder: 2 },
    '드래곤 플래그': { core: 3 },
    '케이블 우드찹': { core: 3, shoulder: 1 },
    '토 투 바': { core: 3, forearms: 1 },
    'V싯업': { core: 3 },
    '행잉 니 레이즈': { core: 3, forearms: 1 },
    '마운틴 클라이머': { core: 3, shoulder: 1 },
    '데드버그': { core: 3 },

    // 전완
    '리스트 컬': { forearms: 3 },
    '파머스 워크': { forearms: 3, core: 2, shoulder: 1 },
    '리버스 리스트 컬': { forearms: 3 },
    '바 행잉': { forearms: 3, back: 1 },

    // 기능성 / 전신 (주 부위를 명시: 이전에는 자극 데이터가 없었음)
    '슬레드 푸시': { quads: 3, hamstrings: 2, calves: 2, core: 1 },
    '슬레드 풀': { hamstrings: 3, back: 2, forearms: 1, core: 1 },
    '메디신볼 슬램': { core: 3, shoulder: 2, back: 1 },
    '케틀벨 클린': { hamstrings: 3, back: 2, shoulder: 2, core: 1, forearms: 2 },
    '케틀벨 스내치': { hamstrings: 3, shoulder: 2, back: 2, core: 1, forearms: 2 },
    '터키시 겟업': { core: 3, shoulder: 2, forearms: 1 },
    // ── 추가 운동 (item 4) ──

    // 전완
    '플레이트 핀치': { forearms: 3, back: 1 },
    '리스트 롤러': { forearms: 3, shoulder: 1 },
    '케이블 리스트 컬': { forearms: 3 },
    '그립 트레이너': { forearms: 3 },

    // 이두
    '이지바 컬': { biceps: 3, forearms: 1 },
    '머신 컬': { biceps: 3, forearms: 1 },
    '리버스 컬': { biceps: 3, forearms: 3 },
    '드래그 컬': { biceps: 3, forearms: 1 },
    '21컬': { biceps: 3, forearms: 1 },
    '케이블 해머 컬': { biceps: 3, forearms: 2 },
    '밴드 컬': { biceps: 3, forearms: 1 },
    '조트만 컬': { biceps: 3, forearms: 3 },

    // 삼두
    '덤벨 킥백': { triceps: 3, shoulder: 1 },
    '바 푸시다운': { triceps: 3, forearms: 1 },
    '원암 푸시다운': { triceps: 3 },
    '벤치 딥스': { triceps: 3, chest: 2, shoulder: 1 },
    '다이아몬드 푸시업': { triceps: 3, chest: 2, shoulder: 2, core: 1 },
    'JM 프레스': { triceps: 3, chest: 2, shoulder: 1 },
    '밴드 푸시다운': { triceps: 3 },
    '머신 트라이셉스 익스텐션': { triceps: 3 },

    // 종아리
    '스미스 카프레이즈': { calves: 3 },
    '덤벨 카프레이즈': { calves: 3 },
    '티비얼 레이즈': { calves: 3 },
    '토 워크': { calves: 3, core: 1 },

    // 내전/외전
    '케이블 어브덕션': { adductors: 3, hamstrings: 1 },
    '케이블 어덕션': { adductors: 3 },
    '사이드 레그레이즈': { adductors: 3, core: 1 },
    '밴드 사이드 스텝': { adductors: 3, quads: 1 },
    '클램쉘': { adductors: 3, hamstrings: 2 },
    '파이어하이드런트': { adductors: 3, hamstrings: 2, core: 1 },

    // 스트레칭

    // 기능성
    '파워 클린': { hamstrings: 3, back: 2, shoulder: 2, quads: 2, core: 1, forearms: 1 },
    '행 클린': { hamstrings: 3, back: 2, shoulder: 2, quads: 2, core: 1, forearms: 1 },
    '바벨 스내치': { hamstrings: 3, shoulder: 2, back: 2, quads: 2, core: 1, forearms: 1 },
    '푸시 프레스': { shoulder: 3, triceps: 2, quads: 2, core: 1 },
    '쓰러스터': { quads: 3, shoulder: 2, hamstrings: 2, core: 1 },
    '월볼': { quads: 3, shoulder: 2, core: 2, hamstrings: 1 },
    '케틀벨 프레스': { shoulder: 3, triceps: 2, core: 1 },
    '베어 크롤': { core: 3, shoulder: 2, quads: 1 },

    // 가슴
    '덤벨 플라이': { chest: 3, shoulder: 1 },
    '인클라인 덤벨 플라이': { chest: 3, shoulder: 2 },
    '덤벨 디클라인 프레스': { chest: 3, triceps: 2, shoulder: 1 },
    '디클라인 푸시업': { chest: 3, shoulder: 2, triceps: 2, core: 1 },
    '케이블 인클라인 플라이': { chest: 3, shoulder: 2 },

    // 등
    '바벨 슈러그': { back: 3, forearms: 2, shoulder: 1 },
    '덤벨 슈러그': { back: 3, forearms: 2, shoulder: 1 },
    '친업': { back: 3, biceps: 3, forearms: 2, core: 1 },
    '펜들레이 로우': { back: 3, biceps: 2, hamstrings: 1, core: 2 },
    '랙 풀': { back: 3, hamstrings: 2, core: 2, forearms: 2 },
    '슈퍼맨': { back: 3, hamstrings: 1 },
    '랜드마인 로우': { back: 3, biceps: 2, core: 1 },
    '이지바 로우': { back: 3, biceps: 2, core: 1 },

    // 어깨
    '머신 레터럴 레이즈': { shoulder: 3 },
    '벤트오버 레터럴 레이즈': { shoulder: 3, back: 2 },
    '케이블 리어 델트 플라이': { shoulder: 3, back: 1 },
    'Y레이즈': { shoulder: 3, back: 2 },
    '랜드마인 프레스': { shoulder: 3, chest: 2, triceps: 2, core: 1 },
    '밴드 페이스 풀': { shoulder: 3, back: 2 },
    '어깨 외회전': { shoulder: 3 },

    // 대퇴사두
    '피스톨 스쿼트': { quads: 3, hamstrings: 2, core: 2 },
    '박스 스쿼트': { quads: 3, hamstrings: 2, core: 2 },
    '스미스 런지': { quads: 3, hamstrings: 2 },
    '스모 스쿼트': { quads: 3, adductors: 2, hamstrings: 2 },

    // 둔근/햄스트링
    '스모 데드리프트': { hamstrings: 3, back: 2, quads: 2, adductors: 2, core: 2, forearms: 2 },
    '스티프 레그 데드리프트': { hamstrings: 3, back: 2, core: 1, forearms: 1 },
    '케이블 풀스루': { hamstrings: 3, core: 1 },
    '45도 하이퍼익스텐션': { hamstrings: 3, back: 2, core: 1 },

    // 코어
    '팔로프 프레스': { core: 3, shoulder: 1 },
    '할로우 홀드': { core: 3 },
    '플랭크 숄더탭': { core: 3, shoulder: 2 },
    '버드독': { core: 3, hamstrings: 1, back: 1 },
    '랜드마인 로테이션': { core: 3, shoulder: 1 },

    // ── 파나타(Panatta) 머신 ──

    // 파나타 · 등
    '슈퍼 하이로우': { back: 3, biceps: 2, shoulder: 1 },
    '슈퍼 파워 로우': { back: 3, biceps: 2 },
    '슈퍼 로우 로우': { back: 3, biceps: 2 },
    '슈퍼 로잉 머신': { back: 3, biceps: 2 },
    '슈퍼 랫 풀다운 컨버전트': { back: 3, biceps: 2, forearms: 1 },
    '슈퍼 랫 풀다운 서큘러': { back: 3, biceps: 2, forearms: 1 },
    '슈퍼 도르시 바': { back: 3, shoulder: 2, biceps: 1 },
    '슈퍼 슈러그 머신': { back: 3, shoulder: 1 },
    '슈퍼 풀오버 머신': { back: 3, chest: 2, core: 1 },
    '토탈 백': { back: 3, biceps: 2, shoulder: 1 },
    '로어 백 머신': { back: 3, hamstrings: 1 },
    '랫 풀다운 서큘러': { back: 3, biceps: 2, forearms: 1 },
    '랫 풀다운 컨버전트': { back: 3, biceps: 2, forearms: 1 },
    '하이로우 컨버전트': { back: 3, biceps: 2 },
    '로잉 머신 서큘러': { back: 3, biceps: 2 },

    // 파나타 · 가슴
    '슈퍼 인클라인 벤치 프레스': { chest: 3, shoulder: 2, triceps: 2 },
    '슈퍼 호리즌탈 벤치 프레스': { chest: 3, triceps: 2, shoulder: 2 },
    '슈퍼 인클라인 체스트 프레스': { chest: 3, shoulder: 2, triceps: 2 },
    '슈퍼 버티컬 체스트 프레스': { chest: 3, triceps: 2, shoulder: 1 },
    '슈퍼 디클라인 체스트 프레스': { chest: 3, triceps: 2, shoulder: 1 },
    '슈퍼 미들 체스트 플라이 머신': { chest: 3, shoulder: 1 },
    '슈퍼 어퍼 체스트 플라이 머신': { chest: 3, shoulder: 2 },
    '슈퍼 로어 체스트 플라이 머신': { chest: 3, shoulder: 1 },
    '토탈 프레스': { chest: 3, shoulder: 2, triceps: 2 },

    // 파나타 · 어깨
    '슈퍼 델토이드 프레스': { shoulder: 3, triceps: 2, chest: 1 },
    '슈퍼 펙 백': { shoulder: 3, chest: 2, back: 1 },
    '바이킹 프레스': { shoulder: 3, triceps: 2, chest: 1, core: 1 },

    // 파나타 · 삼두
    '슈퍼 프렌치 프레스 머신': { triceps: 3, shoulder: 1 },

    // 파나타 · 대퇴사두
    '슈퍼 레그 프레스 45°': { quads: 3, hamstrings: 2 },
    '슈퍼 버티컬 레그 프레스': { quads: 3, hamstrings: 2 },
    '슈퍼 레그 프레스 브릿지': { quads: 3, hamstrings: 2 },
    '슈퍼 펜듈럼 스쿼트': { quads: 3, hamstrings: 2, core: 1 },
    '벨트 스쿼트': { quads: 3, hamstrings: 2, core: 1 },
    '슈퍼 스쿼트 머신': { quads: 3, hamstrings: 2, core: 1 },
    '슈퍼 파워 스쿼트': { quads: 3, hamstrings: 2, core: 1 },
    '슈퍼 핵 스쿼트': { quads: 3, hamstrings: 2 },
    '파워 러너': { quads: 3, hamstrings: 2, calves: 2, core: 1 },

    // 파나타 · 둔근/햄스트링
    '마스터 글루트 머신': { hamstrings: 3 },
    '멀티 힙 머신': { hamstrings: 3, adductors: 2 },
    '리버스 하이퍼익스텐션': { hamstrings: 3, back: 2, core: 1 },
    '니링 레그 컬': { hamstrings: 3 },
    '스탠딩 레그 컬 머신': { hamstrings: 3 },

    // 파나타 · 내전/외전근
    '스탠딩 어브덕터 머신': { adductors: 3, hamstrings: 2 },

    // 파나타 · 종아리
    '슈퍼 카프 핵': { calves: 3 },
    '바이킹 카프레이즈': { calves: 3 },

    // 파나타 · 코어
    '어브도미널 크런치 머신': { core: 3 },
    '토션 머신': { core: 3 },


    // ── 다른 브랜드 머신 ──
    '인클라인 체스트 프레스 머신': { chest: 3, shoulder: 2, triceps: 2 },
    '디클라인 체스트 프레스 머신': { chest: 3, triceps: 2, shoulder: 1 },
    '체스트 백 콤보 머신': { chest: 3, back: 2, biceps: 1, triceps: 1 },
    'D.Y. 로우': { back: 3, biceps: 2, shoulder: 1 },
    '티바 로우 머신': { back: 3, biceps: 2, core: 1 },
    '스탠딩 래터럴 레이즈 머신': { shoulder: 3 },
    '브이 스쿼트 머신': { quads: 3, hamstrings: 2, core: 1 },
    '스쿼트 프레스 머신': { quads: 3, hamstrings: 2, core: 1 },
    '스쿼트 런지 머신': { quads: 3, hamstrings: 2, core: 1 },

    // 유산소(러닝·사이클 등)·스트레칭/모빌리티·배틀로프(유산소)는
    // 근육 회복 계산에서 제외하는 활동이라 의도적으로 자극 프로필을 두지 않음.
  };

  function normalizeKey(name) {
    if (typeof normalizeExerciseName === 'function') {
      return normalizeExerciseName(name);
    }
    return String(name || '').toLowerCase().replace(/\s+/g, '');
  }

  // 정규화 키 → 프로필 룩업 테이블
  const PROFILE_BY_NORM = {};
  Object.keys(STIM_PROFILES).forEach((name) => {
    PROFILE_BY_NORM[normalizeKey(name)] = STIM_PROFILES[name];
  });

  function cleanProfile(profile) {
    const out = {};
    Object.keys(profile || {}).forEach((muscle) => {
      const level = Number(profile[muscle]);
      if (level > 0 && level <= 3) out[muscle] = level;
    });
    return out;
  }

  function fallbackFromKeywords(name) {
    const muscles = typeof getMusclesFromExerciseName === 'function'
      ? getMusclesFromExerciseName(name)
      : [];
    if (!muscles.length) return {};
    const out = {};
    muscles.forEach((m, idx) => {
      out[m] = idx === 0 ? LEVEL.primary : LEVEL.secondary;
    });
    return out;
  }

  /** @returns {Record<string, number>} muscle → intensity 1~3 */
  function getStimulation(name) {
    if (!name) return {};
    const direct = STIM_PROFILES[name];
    if (direct) return cleanProfile(direct);
    const byNorm = PROFILE_BY_NORM[normalizeKey(name)];
    if (byNorm) return cleanProfile(byNorm);
    return fallbackFromKeywords(name);
  }

  function getStimulationEntries(name) {
    const stim = getStimulation(name);
    return Object.keys(stim)
      .map((muscle) => ({
        muscle,
        level: stim[muscle],
        levelLabel: LEVEL_LABELS[stim[muscle]] || '',
        label: (typeof MUSCLE_LABELS !== 'undefined' && MUSCLE_LABELS[muscle])
          ? MUSCLE_LABELS[muscle].name
          : muscle,
        icon: (typeof MUSCLE_LABELS !== 'undefined' && MUSCLE_LABELS[muscle])
          ? MUSCLE_LABELS[muscle].icon
          : '🎯',
      }))
      .sort((a, b) => b.level - a.level || a.label.localeCompare(b.label, 'ko'));
  }

  function getCatalogNames() {
    if (typeof getAllExerciseNames === 'function') return getAllExerciseNames();
    if (typeof COMMON_EXERCISES !== 'undefined') return [...COMMON_EXERCISES];
    return Object.keys(STIM_PROFILES);
  }

  /**
   * 특정 근육을 자극하는 운동 목록
   * @returns {{ name: string, level: number, levelLabel: string, stim: Record<string,number> }[]}
   */
  function getExercisesForMuscle(muscleKey, options = {}) {
    if (!muscleKey) return [];
    const minLevel = options.minLevel || 1;
    const limit = options.limit || 40;
    const names = getCatalogNames();
    const results = [];

    // 같은 자극 단계끼리는 가나다순이 아니라 목록 순서(최근 한 운동 → 대표 운동 → 나중에 추가된 운동)를 따른다.
    // 운동이 늘어나도 벤치 프레스·스쿼트 같은 대표 운동이 추천 위쪽에 남도록 하기 위함.
    const orderIndex = new Map();
    names.forEach((name, i) => { if (!orderIndex.has(name)) orderIndex.set(name, i); });

    names.forEach((name) => {
      const stim = getStimulation(name);
      const level = stim[muscleKey];
      if (!level || level < minLevel) return;
      // 유산소/모빌리티만 매칭되면 스킵 (근력 자극 탐색용)
      const activities = typeof getActivityTagsFromExerciseName === 'function'
        ? getActivityTagsFromExerciseName(name)
        : [];
      const hasMuscle = Object.keys(stim).length > 0;
      if (!hasMuscle && activities.length) return;

      results.push({
        name,
        level,
        levelLabel: LEVEL_LABELS[level] || '',
        stim,
      });
    });

    results.sort((a, b) => {
      if (b.level !== a.level) return b.level - a.level;
      return orderIndex.get(a.name) - orderIndex.get(b.name);
    });

    // 동일 정규화명 중복 제거
    const seen = new Set();
    const unique = [];
    for (const item of results) {
      const key = normalizeKey(item.name);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(item);
      if (unique.length >= limit) break;
    }
    return unique;
  }

  function getLevelColor(level) {
    if (level >= 3) return 'var(--red)';
    if (level >= 2) return 'var(--orange)';
    if (level >= 1) return 'var(--yellow)';
    return 'transparent';
  }

  function getLevelOpacity(level) {
    if (level >= 3) return 0.72;
    if (level >= 2) return 0.48;
    if (level >= 1) return 0.28;
    return 0;
  }

  return {
    LEVEL,
    LEVEL_LABELS,
    STIM_PROFILES,
    getStimulation,
    getStimulationEntries,
    getExercisesForMuscle,
    getLevelColor,
    getLevelOpacity,
    getCatalogNames,
  };
})();
