#!/usr/bin/env node
'use strict';
// 하이라이트 릴레이: 선택(2/3/4/5+ 부위, 최대 4, 유산소·스트레칭 제외, 1부위는 단일 영상) / 구간 표 / 경로 / 코드 계약 검사
const fs = require('fs');
const path = require('path');

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error('FAIL:', msg); }
}

const W = require('./workoutCelebrateVideo.js');
const src = fs.readFileSync(path.join(__dirname, 'workoutCelebrateVideo.js'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');

const STRENGTH = ['chest', 'shoulder', 'biceps', 'triceps', 'forearms', 'lats', 'traps', 'lower_back',
  'abs', 'obliques', 'quads', 'adductors', 'glutes', 'hamstrings', 'calves'];

// 1) 상수
assert(W.RELAY_MAX === 4, '릴레이 최대 4부위');
assert(W.RELAY_SEG_MS === 1000, '부위당 1초');
assert(W.RELAY_END_MS === 1200, '"오늘 N부위 완료!" 카드 1.2초');
assert(W.RELAY_STALL_MS === 1500, '준비 지연 1.5초 넘으면 건너뜀');
assert(W.RELAY_FPS === 24, '24fps');
assert(JSON.stringify(W.RELAY_SCENES) === JSON.stringify(STRENGTH), '릴레이 장면 = 근력 15개 (유산소·스트레칭 제외)');

// 2) 구간 표: 모든 근육 장면에 남자·여자 시작 위치가 있다
['male', 'female'].forEach((g) => {
  const tbl = W.RELAY_START_FRAMES[g];
  assert(tbl && JSON.stringify(Object.keys(tbl).sort()) === JSON.stringify(STRENGTH.slice().sort()), g + ' 표가 근력 15개를 정확히 가진다');
  STRENGTH.forEach((sc) => {
    const f = tbl[sc];
    assert(Number.isInteger(f) && f >= 6, g + '.' + sc + ' 시작 프레임(정수, 맨 앞 제외)');
    // 1초(24프레임)가 끝의 겹침 전환(56프레임쯤~) 앞에서 끝난다
    assert(f + W.RELAY_FPS <= 60, g + '.' + sc + ' 구간이 전환 전에 끝남 (' + f + '+24)');
    const sec = W.relayStartSec(sc, g === 'female');
    assert(Math.abs(sec - f / 24) < 1e-9, g + '.' + sc + ' relayStartSec');
  });
});
assert(W.relayStartSec('cardio', false) === null && W.relayStartSec('mobility', true) === null, '유산소·스트레칭은 구간 없음');
// 미리보기에서 확인한 구간
assert(W.RELAY_START_FRAMES.male.chest === 31 && W.RELAY_START_FRAMES.male.lats === 24
  && W.RELAY_START_FRAMES.male.quads === 27 && W.RELAY_START_FRAMES.male.calves === 15, '남자 가슴·광배·대퇴사두·종아리 구간');
assert(W.RELAY_START_FRAMES.female.chest === 27 && W.RELAY_START_FRAMES.female.lats === 24
  && W.RELAY_START_FRAMES.female.quads === 27 && W.RELAY_START_FRAMES.female.calves === 24, '여자 가슴·광배·대퇴사두·종아리 구간');

// 3) 영상 파일이 실제로 있고(남/여), 구간이 영상 길이 안에 있다
STRENGTH.forEach((sc) => {
  assert(fs.existsSync(path.join(__dirname, 'assets/celebrate', sc + '.mp4')), '남자 ' + sc + '.mp4');
  assert(fs.existsSync(path.join(__dirname, 'assets/celebrate/female', sc + '.mp4')), '여자 ' + sc + '.mp4');
});
assert(W.videoUrl('chest', false).indexOf('assets/celebrate/chest.mp4') === 0, '남자 경로');
assert(W.videoUrl('chest', true).indexOf('assets/celebrate/female/chest.mp4') === 0, '여자 경로');
assert(W.videoUrl('calves', true).indexOf('?v=' + W.CELEBRATE_ASSET_VERSION) > 0, '영상 경로에 버전 쿼리');
assert(W.posterUrl('calves', true).indexOf('assets/celebrate/female/calves-poster.jpg') === 0, '여자 포스터 경로');

// 4) 선택: pick(+items) → 릴레이 계획
function item(scene, extra) { return Object.assign({ scene, label: W.SCENES[scene].label, kind: 'stimulus' }, extra || {}); }
function mk(scenes, extraItems) {
  const items = scenes.map((s) => item(s)).concat(extraItems || []);
  return { scene: scenes[0] || (extraItems && extraItems[0].scene), label: '', pct: null, items, stats: {} };
}
const cardio = { scene: 'cardio', label: '유산소', kind: 'cardio', minutes: 20 };
const mobility = { scene: 'mobility', label: '스트레칭', kind: 'mobility' };

assert(W.relayPlan(null) === null, 'pick 없음 → null');
assert(W.relayPlan(mk(['chest'])) === null, '1부위 → 단일 영상(null)');
assert(W.relayPlan(mk(['chest'], [cardio, mobility])) === null, '1부위 + 유산소 + 스트레칭 → 단일 영상');
assert(W.relayPlan({ scene: 'cardio', items: [cardio] }) === null, '유산소만 → null');
assert(W.relayPlan({ scene: 'mobility', items: [mobility] }) === null, '스트레칭만 → null');
assert(W.relayPlan({ scene: 'chest' }) === null, 'items 없이 1부위 → null');

const p2 = W.relayPlan(mk(['chest', 'lats']));
assert(p2 && p2.scenes.length === 2 && p2.total === 2, '2부위');
assert(p2.scenes.map((x) => x.scene).join() === 'chest,lats', '2부위 순서');
assert(p2.scenes[0].label === '가슴' && p2.scenes[1].label === '광배', '라벨은 앱 이름(가슴·광배)');

const p3 = W.relayPlan(mk(['quads', 'chest', 'calves']));
assert(p3 && p3.scenes.length === 3 && p3.total === 3, '3부위');
assert(p3.scenes.map((x) => x.scene).join() === 'quads,chest,calves', '3부위: items 순서(상위 먼저) 유지');

const p4 = W.relayPlan(mk(['chest', 'lats', 'quads', 'calves']));
assert(p4 && p4.scenes.length === 4 && p4.total === 4, '4부위');
assert(p4.scenes.map((x) => x.label).join() === '가슴,광배,대퇴사두,종아리', '4부위 라벨');

const p5 = W.relayPlan(mk(['chest', 'lats', 'quads', 'calves', 'biceps']));
assert(p5 && p5.scenes.length === 4 && p5.total === 5, '5부위 → 4개로 자름, 전체 5');
assert(p5.scenes.map((x) => x.scene).join() === 'chest,lats,quads,calves', '5부위: 상위 4개');
const p6 = W.relayPlan(mk(['chest', 'lats', 'quads', 'calves', 'biceps', 'abs']));
assert(p6 && p6.scenes.length === 4 && p6.total === 6, '6부위 → 4개, 전체 6');
const p9 = W.relayPlan(mk(STRENGTH));
assert(p9 && p9.scenes.length === 4 && p9.total === 15, '15부위 → 4개, 전체 15');

// 유산소·스트레칭은 릴레이에 끼지 않는다 (칩으로만)
const pm = W.relayPlan(mk(['chest', 'lats'], [mobility, cardio]));
assert(pm && pm.scenes.length === 2 && pm.total === 2, '2부위 + 스트레칭 + 유산소 → 근력 2부위만');
assert(pm.scenes.every((x) => x.scene !== 'cardio' && x.scene !== 'mobility'), '유산소·스트레칭 제외');
const pc = W.relayPlan({ scene: 'chest', items: [item('chest'), cardio, mobility, item('abs')] });
assert(pc && pc.scenes.map((x) => x.scene).join() === 'chest,abs', '중간에 유산소·스트레칭이 있어도 건너뜀');

// 대표 장면이 먼저, 중복 제거
const pd = W.relayPlan({ scene: 'lats', items: [item('chest'), item('lats'), item('chest'), item('quads')] });
assert(pd.scenes.map((x) => x.scene).join() === 'lats,chest,quads', '대표 장면 먼저 + 중복 제거');
// 알 수 없는 장면 무시
assert(W.relayPlan({ scene: 'chest', items: [item('chest'), { scene: 'nope' }, null] }) === null, '알 수 없는 장면 무시 → 1부위');
// max 옵션
assert(W.relayPlan(mk(STRENGTH), { max: 3 }).scenes.length === 3, 'max 3');
assert(W.relayPlan(mk(STRENGTH), { max: 9 }).scenes.length === 4, 'max 는 4를 넘지 못함');

// 5) pickScene 과 이어서: 자극량 순서 (성장 데이터 없음)
const loads = { chest: 9, lats: 7, quads: 5, calves: 3, biceps: 1 };
const pick = W.pickScene({ exercises: [], date: '2026-12-14' }, [], { loads, growthFn: null, cardioMinutes: 0, mobility: false });
assert(pick && pick.scene === 'chest', 'pickScene 대표 = 자극 최대');
const rp = W.relayPlan(pick);
assert(rp && rp.scenes.map((x) => x.scene).join() === 'chest,lats,quads,calves' && rp.total === 5, 'pickScene → 릴레이 상위 4개 / 전체 5');
// 성장률이 있으면 성장률 높은 순
const growth = { chest: 1, lats: 3.5, quads: 2 };
const pickG = W.pickScene({ exercises: [], date: '2026-12-14' }, [], {
  loads: { chest: 9, lats: 2, quads: 5 },
  growthFn: (ws, m) => (growth[m] ? { growthPct: growth[m] } : null),
  cardioMinutes: 0, mobility: false,
});
const rg = W.relayPlan(pickG);
assert(pickG.scene === 'lats' && rg.scenes.map((x) => x.scene).join() === 'lats,quads,chest', '성장률 순서가 그대로 릴레이 순서');
// 유산소 + 스트레칭 + 근력 1개: pickScene 결과도 단일
const pickOne = W.pickScene({ exercises: [], date: '2026-12-14' }, [], { loads: { chest: 4 }, growthFn: null, cardioMinutes: 20, mobility: true });
assert(W.relayPlan(pickOne) === null, '근력 1 + 유산소 + 스트레칭 → 단일');
const pickCardio = W.pickScene({ exercises: [], date: '2026-12-14' }, [], { loads: {}, growthFn: null, cardioMinutes: 20, mobility: true });
assert(pickCardio.scene === 'cardio' && W.relayPlan(pickCardio) === null, '유산소만 → 단일');
const pickMob = W.pickScene({ exercises: [], date: '2026-12-14' }, [], { loads: {}, growthFn: null, cardioMinutes: 0, mobility: true });
assert(pickMob.scene === 'mobility' && W.relayPlan(pickMob) === null, '스트레칭만 → 단일');

// 6) 코드 계약 (iOS 안전·접근성)
assert((src.match(/class="wcv-media wcv-video wcv-relay-video"/g) || []).length === 2, '<video> 2개 (더블 버퍼)');
assert(/wcv-relay-video[^>]*muted playsinline webkit-playsinline preload="auto"/.test(src), '릴레이 영상: muted·playsinline·preload');
assert(src.includes('const plan = (!reduced && o.relay !== false) ? relayPlan(pick) : null;'), '움직임 줄이기에서는 릴레이 없음(기존 포스터)');
assert(src.includes('el.currentTime = slot.start'), '시작 위치로 미리 이동');
assert(src.includes('relayPrepare(R, ns, i + 1)'), '다음 부위를 미리 준비');
assert(src.includes('RELAY_STALL_MS') && src.includes('relayFallback'), '지연 건너뛰기 + 단일 영상으로 되돌리기');
assert(src.includes("'오늘 ' + R.total + '부위 완료!'"), '"오늘 N부위 완료!" 문구');
assert(/scale\(\$\{RELAY_ZOOM\}\)/.test(src) && W.RELAY_START_FRAMES && src.includes('const RELAY_ZOOM = 1.12'), '줌 1.12');
assert(src.includes('const RELAY_POP_OPACITY = 0.22'), '하얀 팝 최대 0.22');
assert(/prefers-reduced-motion: reduce\)[\s\S]*wcv-relay-zoom \{ animation: none/.test(src), '움직임 줄이기: 줌·팝 애니메이션 없음');
assert(src.includes("hide('ended')") && src.includes("hide('replace')"), '끝나면 닫고 근육 반짝으로 이어짐');
assert(/data-wcv-close>건너뛰기/.test(src) && src.includes("hide('tap')"), '건너뛰기·탭 닫기 유지');

// 7) SW 버전
assert(sw.includes("recovr-cache-v120"), 'sw 캐시 v120');

if (failures) { console.error(failures + ' failure(s)'); process.exit(1); }
console.log('test-workout-celebrate-relay: all passed');
