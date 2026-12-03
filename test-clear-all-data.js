#!/usr/bin/env node
'use strict';
/* item 10: "전체 데이터 삭제"가 초안·템플릿·성장 로그·미션까지 지움 */
const fs = require('fs');
const path = require('path');
let failures = 0;
function ok(c, m) { if (c) console.log('PASS:', m); else { failures++; console.error('FAIL:', m); } }
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

const app = read('app.js');
ok(/function collectAppDataKeys\(store\)/.test(app), 'collectAppDataKeys 도우미 있음');
ok(/function clearAllData\(\)/.test(app), 'clearAllData 있음');
ok(app.includes("k.startsWith('recovr_')") && app.includes("!k.startsWith('recovr_backup')"),
  'recovr_ 앱 데이터를 모으고 백업 연결 정보는 제외');
ok(/운동 기록, 작성 중 초안, 템플릿, 성장 로그, 미션, 설정/.test(app),
  '확인 문구가 삭제 범위(초안·템플릿·성장 로그·미션)를 설명');
ok(!/모든 운동 기록이 삭제됩니다/.test(app), '예전 "운동 기록만 삭제" 안내 문구를 제거');
ok(/WorkoutDraft\.clear/.test(app), '작성 중 초안 메모리도 함께 비움');
ok(!app.includes('전체 데이터보내기'), '오타 "전체 데이터보내기" 없음');
ok(!app.includes('수동보내기') && !read('backupWriter.js').includes('수동보내기'),
  '남은 오타 "수동보내기" 없음(수동 내보내기)');
ok((app + read('backupWriter.js')).includes('수동 내보내기 이용'), '안내문을 "수동 내보내기"로 맞춤');

const m = app.match(/function collectAppDataKeys\(store\) \{[\s\S]*?\n\}/);
ok(!!m, 'collectAppDataKeys 함수를 추출함');
const collectAppDataKeys = m ? new Function('store', m[0] + '\nreturn collectAppDataKeys(store);') : () => [];

function fakeStore(map) {
  const keys = Object.keys(map);
  return {
    length: keys.length,
    key(i) { return keys[i] || null; },
    getItem(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
    removeItem(k) { delete map[k]; this.length = Object.keys(map).length; },
  };
}

const data = {
  recovr_workouts_v1: '[]',
  recovr_settings_v1: '{}',
  recovr_templates_v1: '[]',
  recovr_workout_draft_v2: '{}',
  recovr_draft_v1: '{}',
  recovr_growth_log_v1: '[]',
  recovr_daily_missions_v1: '{}',
  recovr_ai_chat_v1: '[]',
  recovr_combo_best_v1: '{}',
  recovr_theme_v1: 'dark',
  recovr_backup_linked: 'true',
  recovr_backup_db_v1: '{}',
  unrelated_other: '1',
};
const store = fakeStore(data);
const keys = collectAppDataKeys(store);
ok(keys.includes('recovr_workouts_v1') && keys.includes('recovr_settings_v1'), '운동 기록·설정 포함');
ok(keys.includes('recovr_workout_draft_v2') && keys.includes('recovr_draft_v1'), '초안(현재·예전 키) 포함');
ok(keys.includes('recovr_templates_v1'), '템플릿 포함');
ok(keys.includes('recovr_growth_log_v1'), '성장 로그 포함');
ok(keys.includes('recovr_daily_missions_v1'), '미션 포함');
ok(!keys.includes('recovr_backup_linked') && !keys.includes('recovr_backup_db_v1'), '백업 연결 정보는 남김');
ok(!keys.includes('unrelated_other'), 'recovr_ 가 아닌 키는 건드리지 않음');

// clearAllData와 같이 모은 키만 지웠을 때 남는 것 확인
keys.forEach((k) => store.removeItem(k));
ok(!data.recovr_workouts_v1 && !data.recovr_workout_draft_v2 && !data.recovr_growth_log_v1
  && !data.recovr_daily_missions_v1 && !data.recovr_templates_v1,
  '대상 키를 지우면 초안·템플릿·성장 로그·미션이 남지 않음');
ok(data.recovr_backup_linked === 'true' && data.recovr_backup_db_v1 === '{}' && data.unrelated_other === '1',
  '백업 연결과 관계없는 키는 그대로');

const html = read('index.html');
ok(html.includes('onclick="clearAllData()"') && html.includes('전체 데이터 삭제'), '설정 화면에 전체 데이터 삭제 버튼');

if (failures) { console.log(`=== 최종: ${failures} FAILED ✗ ===`); process.exit(1); }
console.log('=== 최종: ALL PASSED ✓ ===');
