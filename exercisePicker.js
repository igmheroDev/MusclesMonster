// ============================================================
// ExercisePicker — 종목 목록에서 운동 선택
// app.js의 운동 사전·부위 매칭 함수를 참조 (직접 수정 없음)
// ============================================================

const ExercisePicker = (() => {
  // 상체가 가슴/등/어깨/팔로 세분화된 것과 동일한 수준으로, 하체도
  // "하체" 하나로 뭉치지 않고 부위별(대퇴사두/둔근·햄스트링/내전·외전근/종아리)로
  // 나눈다. 라벨은 app.js의 MUSCLE_LABELS를 그대로 재사용해 홈/통계 화면의
  // 부위 명칭과 항상 일치하도록 함(하드코딩 이중 관리 방지).
  function muscleLabel(key, fallback) {
    return (typeof MUSCLE_LABELS !== 'undefined' && MUSCLE_LABELS[key]) ? MUSCLE_LABELS[key].name : fallback;
  }

  const CATEGORY_CHIPS = [
    { id: 'all',        label: '전체' },
    { id: 'chest',      label: muscleLabel('chest', '가슴') },
    { id: 'back',       label: muscleLabel('back', '등') },
    { id: 'shoulder',   label: muscleLabel('shoulder', '어깨') },
    { id: 'quads',      label: muscleLabel('quads', '대퇴사두') },
    { id: 'hamstrings', label: muscleLabel('hamstrings', '둔근/햄스트링') },
    { id: 'adductors',  label: muscleLabel('adductors', '내전/외전근') },
    { id: 'calves',     label: muscleLabel('calves', '종아리') },
    { id: 'arms',       label: '팔' },
    { id: 'core',       label: muscleLabel('core', '코어') },
    { id: 'cardio',     label: '유산소' },
    { id: 'mobility',   label: '스트레칭' },
  ];

  const EQUIPMENT_OPTIONS = [
    { id: 'all',        label: '전체 도구' },
    { id: 'machine',    label: '머신' },
    { id: 'barbell',    label: '바벨' },
    { id: 'dumbbell',   label: '덤벨' },
    { id: 'cable',      label: '케이블' },
    { id: 'bodyweight', label: '맨몸' },
    { id: 'kettlebell', label: '케틀벨' },
    { id: 'band',       label: '밴드' },
    { id: 'ezbar',      label: '이지바' },
    { id: 'landmine',   label: '랜드마인' },
    { id: 'other',      label: '기타' },
  ];

  // 하체 부위는 상체(가슴/등/어깨)처럼 개별 칩으로 나누므로 우선순위만 정의.
  // (한 운동이 여러 하체 부위를 동시에 매칭하는 경우 이 순서로 대표 부위 결정)
  const LOWER_MUSCLE_PRIORITY = ['quads', 'hamstrings', 'adductors', 'calves'];
  const ARM_MUSCLES = new Set(['biceps', 'triceps', 'forearms']);

  const CHOSUNG = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

  let targetRow = null;
  let createNewRow = false;
  let activeCategory = 'all';
  let activeEquipment = 'all';
  let searchQuery = '';
  let lastPerformedMap = null;

  // ── 한글 초성 검색 ─────────────────────────────────────────
  function toChosung(str) {
    let result = '';
    for (const ch of str) {
      const code = ch.charCodeAt(0);
      if (code >= 0xAC00 && code <= 0xD7A3) {
        result += CHOSUNG[Math.floor((code - 0xAC00) / 588)];
      } else {
        result += ch.toLowerCase();
      }
    }
    return result;
  }

  function matchesSearch(name, query) {
    if (!query) return true;
    const q = query.trim().toLowerCase();
    const normalized = typeof normalizeExerciseName === 'function'
      ? normalizeExerciseName(name)
      : name.toLowerCase().replace(/\s+/g, '');
    const nq = q.replace(/\s+/g, '');
    if (name.toLowerCase().includes(q)) return true;
    if (normalized.includes(nq)) return true;
    if (toChosung(name).includes(q)) return true;
    if (nq && toChosung(name.replace(/\s+/g, '')).includes(nq)) return true; // 띄어쓰기 없이 친 초성(ㅅㅍㅎㅇㄹㅇ)
    // 브랜드('파나타')·영문 이름·별칭으로도 검색
    if (typeof ExerciseCatalog !== 'undefined' && ExerciseCatalog.matchesQuery && ExerciseCatalog.matchesQuery(name, q)) return true;
    return false;
  }

  // ── 부위·도구 분류 ─────────────────────────────────────────
  // 운동 사전(ExerciseCatalog)에 저장된 값이 있으면 그것을 그대로 쓰고,
  // 없는 이름(직접 입력)만 아래 이름 추측으로 넘어간다.
  function getPrimaryCategory(name) {
    const stored = (typeof ExerciseCatalog !== 'undefined') ? ExerciseCatalog.getPrimaryMuscle(name) : null;
    if (stored) return ARM_MUSCLES.has(stored) ? 'arms' : stored;

    const muscles = typeof getMusclesFromExerciseName === 'function'
      ? getMusclesFromExerciseName(name) : [];
    const activities = typeof getActivityTagsFromExerciseName === 'function'
      ? getActivityTagsFromExerciseName(name) : [];

    if (activities.includes('cardio')) return 'cardio';
    if (activities.includes('mobility')) return 'mobility';
    if (muscles.includes('chest')) return 'chest';
    if (muscles.includes('back')) return 'back';
    if (muscles.includes('shoulder')) return 'shoulder';
    const lowerMatch = LOWER_MUSCLE_PRIORITY.find(m => muscles.includes(m));
    if (lowerMatch) return lowerMatch;
    if (muscles.some(m => ARM_MUSCLES.has(m))) return 'arms';
    if (muscles.includes('core')) return 'core';
    return 'all';
  }

  function getEquipmentType(name) {
    const stored = (typeof ExerciseCatalog !== 'undefined') ? ExerciseCatalog.getEquipment(name) : null;
    if (stored) return stored;

    // 사전에 없는 이름(직접 입력)만 이름으로 추측
    const n = String(name || '').toLowerCase();
    if (/랜드마인/.test(n)) return 'landmine';
    if (/이지바|ez\s?바|ez-?bar/.test(n)) return 'ezbar';
    if (/밴드|튜브/.test(n)) return 'band';
    if (/머신|레그프레스|스미스/.test(n)) return 'machine';
    if (/케이블|로프|풀다운/.test(n)) return 'cable';
    if (/덤벨/.test(n)) return 'dumbbell';
    if (/케틀벨/.test(n)) return 'kettlebell';
    if (/바벨|백 스쿼트|데드리프트|밀리터리|벤치\s?프레스|오버헤드 프레스/.test(n)) return 'barbell';
    if (/맨몸|푸시업|풀업|턱걸이|플랭크|딥스|버피|줄넘기|걷기|러닝|달리기/.test(n)) return 'bodyweight';
    return 'other';
  }

  function getExerciseIcon(name) {
    const muscles = typeof getMusclesFromExerciseName === 'function'
      ? getMusclesFromExerciseName(name) : [];
    const activities = typeof getActivityTagsFromExerciseName === 'function'
      ? getActivityTagsFromExerciseName(name) : [];

    if (activities.includes('cardio') && typeof NON_MUSCLE_LABELS !== 'undefined') {
      return NON_MUSCLE_LABELS.cardio.icon;
    }
    if (activities.includes('mobility') && typeof NON_MUSCLE_LABELS !== 'undefined') {
      return NON_MUSCLE_LABELS.mobility.icon;
    }
    if (muscles.length > 0 && typeof MUSCLE_LABELS !== 'undefined') {
      return MUSCLE_LABELS[muscles[0]].icon;
    }
    return '🏋️';
  }

  function getCategoryLabel(name) {
    const cat = getPrimaryCategory(name);
    const chip = CATEGORY_CHIPS.find(c => c.id === cat);
    return chip ? chip.label : '';
  }

  // ── 최근 수행일 ───────────────────────────────────────────
  function buildLastPerformedMap() {
    const map = {};
    if (typeof loadWorkouts !== 'function') return map;

    const workouts = loadWorkouts()
      .filter(w => !w.inProgress)
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    workouts.forEach(w => {
      (w.exercises || []).forEach(ex => {
        if (!ex.name || map[ex.name]) return;
        map[ex.name] = w.date;
      });
    });
    return map;
  }

  function formatLastPerformed(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T12:00:00');
    const now = new Date();
    now.setHours(12, 0, 0, 0);
    const diffDays = Math.floor((now - d) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return '오늘';
    if (diffDays === 1) return '어제';
    if (diffDays < 30) return `${diffDays}일 전`;
    const months = Math.floor(diffDays / 30);
    return `${months}개월 전`;
  }

  // ── 종목 목록 빌드 ─────────────────────────────────────────
  function getCatalog() {
    const names = typeof getAllExerciseNames === 'function'
      ? getAllExerciseNames()
      : [];

    return names.map(name => ({
      name,
      category: getPrimaryCategory(name),
      equipment: getEquipmentType(name),
      icon: getExerciseIcon(name),
      categoryLabel: getCategoryLabel(name),
      brand: (typeof ExerciseCatalog !== 'undefined' && ExerciseCatalog.getBrand) ? ExerciseCatalog.getBrand(name) : null,
      lastDate: lastPerformedMap ? lastPerformedMap[name] : null,
    }));
  }

  function getFilteredList() {
    return getCatalog().filter(item => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (activeEquipment !== 'all' && item.equipment !== activeEquipment) return false;
      if (!matchesSearch(item.name, searchQuery)) return false;
      return true;
    }).sort((a, b) => {
      // 최근 수행 우선, 그 다음 이름순
      if (a.lastDate && !b.lastDate) return -1;
      if (!a.lastDate && b.lastDate) return 1;
      if (a.lastDate && b.lastDate) return b.lastDate.localeCompare(a.lastDate);
      return a.name.localeCompare(b.name, 'ko');
    });
  }

  // ── UI 렌더링 ─────────────────────────────────────────────
  function renderChips() {
    const el = document.getElementById('exPickerChips');
    if (!el) return;
    el.innerHTML = CATEGORY_CHIPS.map(chip => `
      <button type="button"
        class="ex-picker-chip${activeCategory === chip.id ? ' selected' : ''}"
        data-cat="${chip.id}"
        onclick="ExercisePicker.setCategory('${chip.id}')">${chip.label}</button>
    `).join('');
  }

  function renderList() {
    const el = document.getElementById('exPickerList');
    if (!el) return;

    const items = getFilteredList();

    if (items.length === 0) {
      el.innerHTML = `
        <div class="ex-picker-empty">
          <div class="ex-picker-empty-icon">🔍</div>
          <div>검색 결과가 없어요</div>
          <div style="font-size:11px;margin-top:4px;color:var(--muted)">다른 키워드나 필터를 시도해보세요</div>
        </div>`;
      return;
    }

    el.innerHTML = items.map(item => {
      const lastLabel = item.lastDate ? formatLastPerformed(item.lastDate) : '';
      const brandTokens = item.brand ? String(item.brand).split('·') : [];
      const brandLabel = brandTokens.length > 2 ? `${brandTokens.slice(0, 2).join('·')} 외 ${brandTokens.length - 2}` : brandTokens.join('·');
      const meta = [item.categoryLabel, brandLabel, lastLabel].filter(Boolean).join(' · ');
      const encodedName = encodeURIComponent(item.name);
      return `
        <button type="button" class="ex-picker-item" onclick="ExercisePicker.select(decodeURIComponent('${encodedName}'))">
          <div class="ex-picker-item-icon">${escapeHtml(item.icon)}</div>
          <div class="ex-picker-item-body">
            <div class="ex-picker-item-name">${escapeHtml(item.name)}</div>
            ${meta ? `<div class="ex-picker-item-meta">${escapeHtml(meta)}</div>` : ''}
          </div>
        </button>`;
    }).join('');
  }

  function render() {
    renderChips();
    renderList();
  }

  // ── 선택 적용 ─────────────────────────────────────────────
  function applyToRow(row, name) {
    if (!row) return;

    const nameInput = row.querySelector('.ex-name');
    if (nameInput) {
      nameInput.value = name;
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const suggestBox = row.querySelector('.ex-suggest');
    if (suggestBox) suggestBox.innerHTML = '';

    if (typeof autoDetectMode === 'function') {
      autoDetectMode(row, name);
    }
    if (typeof saveWorkoutProgress === 'function') {
      saveWorkoutProgress(true);
    }
  }

  function findReusableEmptyRow() {
    const rows = Array.from(document.querySelectorAll('#exerciseRows .exercise-row-wrap'));
    return rows.find(row => {
      const nameInput = row.querySelector('.ex-name');
      if (!nameInput || nameInput.value.trim()) return false;
      const hasCompletedSet = row.querySelector('.set-check.checked, .duration-check.checked');
      const hasDurationSeconds = Array.from(row.querySelectorAll('.duration-set-row'))
        .some(durationRow => Number(durationRow.dataset.seconds) > 0);
      const hasWeightOrReps = Array.from(row.querySelectorAll('.set-weight, .set-reps'))
        .some(input => Number(input.value) > 0);
      return !hasCompletedSet && !hasDurationSeconds && !hasWeightOrReps;
    }) || null;
  }

  function select(name) {
    let row = targetRow;

    if (createNewRow && typeof addExerciseRow === 'function') {
      row = findReusableEmptyRow();
      if (row) {
        applyToRow(row, name);
      } else {
        addExerciseRow({ name });
        if (typeof saveWorkoutProgress === 'function') saveWorkoutProgress(true);
      }
    } else if (row) {
      applyToRow(row, name);
    } else if (typeof addExerciseRow === 'function') {
      addExerciseRow({ name });
      if (typeof saveWorkoutProgress === 'function') saveWorkoutProgress(true);
    }

    close();
  }

  // ── 열기/닫기 ─────────────────────────────────────────────
  function open(rowOrOptions) {
    const overlay = document.getElementById('exPickerOverlay');
    if (!overlay) return;

    if (rowOrOptions && rowOrOptions.nodeType === 1) {
      targetRow = rowOrOptions;
      createNewRow = false;
    } else {
      targetRow = null;
      createNewRow = true;
    }

    activeCategory = 'all';
    activeEquipment = 'all';
    searchQuery = '';
    lastPerformedMap = buildLastPerformedMap();

    const searchEl = document.getElementById('exPickerSearch');
    const equipEl = document.getElementById('exPickerEquipment');
    if (searchEl) searchEl.value = '';
    if (equipEl) equipEl.value = 'all';

    render();
    overlay.classList.add('show');
    setTimeout(() => searchEl?.focus(), 200);
  }

  function close() {
    const overlay = document.getElementById('exPickerOverlay');
    if (overlay) overlay.classList.remove('show');
    targetRow = null;
    createNewRow = false;
  }

  function closeOnOverlay(e) {
    if (e.target.id === 'exPickerOverlay') close();
  }

  function setCategory(cat) {
    activeCategory = cat;
    render();
  }

  function setEquipment(val) {
    activeEquipment = val;
    render();
  }

  function onSearchInput(val) {
    searchQuery = val;
    renderList();
  }

  function init() {
    const searchEl = document.getElementById('exPickerSearch');
    const equipEl = document.getElementById('exPickerEquipment');
    if (searchEl) {
      searchEl.addEventListener('input', () => onSearchInput(searchEl.value));
    }
    if (equipEl) {
      equipEl.addEventListener('change', () => setEquipment(equipEl.value));
    }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  return {
    getPrimaryCategory,
    getEquipmentType,
    getCatalog,
    getFilteredList,
    matchesSearch,
    init,
    open,
    close,
    closeOnOverlay,
    setCategory,
    setEquipment,
    select,
  };
})();
