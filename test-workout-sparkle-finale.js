'use strict';
// 근육 반짝 결과(WorkoutSparkleFinale) — 순수 함수·연결 확인
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const F = require('./workoutSparkleFinale.js');
const V = require('./workoutCelebrateVideo.js');

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok  -', name); } catch (e) { failed++; console.error('FAIL-', name, '\n   ', e.message); }
}

const STIM = {
  '벤치 프레스': { chest: 3, triceps: 2, front_delts: 2 },
  '트라이셉스 푸시다운': { triceps: 3 },
  '숄더 프레스': { front_delts: 3, side_delts: 3, triceps: 2 },
  '케이블 크런치': { abs: 3 },
  '랫 풀다운': { lats: 3, biceps: 2 },
  '바벨 로우': { lats: 3, traps: 2, biceps: 2 },
  '루마니안 데드리프트': { hamstrings: 3, glutes: 3, lower_back: 2 },
  '러닝머신': {},
  '와이드 스쿼트': { adductors: 3, quads: 2, glutes: 2 },
};
const stimFn = (n) => STIM[n] || {};
const sets = (list) => list.map(([w, r, c = true]) => ({ weight: w, reps: r, completed: c }));
const ex = (name, list) => ({ name, weight: list[0][0], reps: list[0][1], sets: list.length, setDetails: sets(list) });

const prev = {
  date: '2026-11-28', createdAt: '2026-11-28T10:00:00Z', updatedAt: '2026-11-28T11:00:00Z', duration: 50,
  exercises: [ex('벤치 프레스', [[55, 10], [55, 10], [55, 10], [55, 10]]), ex('트라이셉스 푸시다운', [[25, 12], [25, 12], [25, 12]])],
};
const today = {
  date: '2026-12-03', createdAt: '2026-12-03T10:00:00Z', updatedAt: '2026-12-03T11:00:00Z', duration: 55,
  exercises: [
    ex('벤치 프레스', [[60, 10], [60, 10], [60, 9], [60, 8]]),
    ex('트라이셉스 푸시다운', [[25, 14], [25, 12], [25, 12]]),
    ex('숄더 프레스', [[20, 10], [20, 10], [20, 10], [20, 10, false]]),
    ex('케이블 크런치', [[30, 15], [30, 15]]),
  ],
};
const all = [prev, today];

test('운동 순서대로 단계, 완료 세트만 센다', () => {
  const m = F.buildSession(today, all, { stimFn });
  assert.deepStrictEqual(m.steps.map((s) => s.name), ['벤치 프레스', '트라이셉스 푸시다운', '숄더 프레스', '케이블 크런치']);
  assert.deepStrictEqual(m.steps.map((s) => s.sets), [4, 3, 3, 2]);
  assert.strictEqual(m.totalSets, 12);
});

test('부위 순서·세트(주동) / 보조 세트', () => {
  const m = F.buildSession(today, all, { stimFn });
  assert.deepStrictEqual(m.groups.map((g) => g.id), ['chest', 'triceps', 'shoulder', 'abs']);
  const g = Object.fromEntries(m.groups.map((x) => [x.id, x]));
  assert.strictEqual(g.chest.sets, 4);
  assert.strictEqual(g.triceps.sets, 3);
  assert.strictEqual(g.triceps.assistSets, 4 + 3);
  assert.strictEqual(g.shoulder.sets, 3);
  assert.strictEqual(g.shoulder.assistSets, 4);
  assert.strictEqual(g.abs.sets, 2);
  assert.strictEqual(m.backOnly, false);
});

test('운동별 무게×횟수 요약', () => {
  assert.strictEqual(F.exerciseSummary(ex('a', [[60, 10], [60, 10]])), '60kg × 10회 × 2세트');
  assert.strictEqual(F.exerciseSummary(ex('a', [[60, 10], [60, 8]])), '60kg × 8–10회 · 2세트');
  assert.strictEqual(F.exerciseSummary(ex('a', [[55, 10], [62.5, 8]])), '55–62.5kg × 8–10회 · 2세트');
  assert.strictEqual(F.exerciseSummary(ex('a', [[0, 12], [0, 12], [0, 12]])), '12회 × 3세트');
  assert.strictEqual(F.exerciseSummary({ name: 'p', mode: 'duration', durationSets: [{ seconds: 60, completed: true }, { seconds: 30, completed: true }, { seconds: 30, completed: false }] }), '2세트 · 1분 30초');
  assert.strictEqual(F.exerciseSummary({ name: 'r', mode: 'duration', durationMin: 20 }), '20분');
});

test('지난번 대비: 무게 → 같은 무게면 횟수 → 볼륨, 첫 기록', () => {
  const m = F.buildSession(today, all, { stimFn });
  const d = Object.fromEntries(m.rows.map((r) => [r.name, r.delta]));
  assert.deepStrictEqual(d['벤치 프레스'], { kind: 'up', text: '+5kg' });
  assert.deepStrictEqual(d['트라이셉스 푸시다운'], { kind: 'up', text: '+2회' });
  assert.strictEqual(d['숄더 프레스'].kind, 'new');
  assert.strictEqual(m.improvedCount, 2);
  const lower = F.exerciseDelta(ex('a', [[50, 10]]), ex('a', [[55, 10]]));
  assert.deepStrictEqual(lower, { kind: 'down', text: '−5kg' });
  const vol = F.exerciseDelta(ex('a', [[50, 10], [50, 10], [50, 10]]), ex('a', [[50, 10], [50, 10]]));
  assert.deepStrictEqual(vol, { kind: 'up', text: '볼륨 +50%' });
  const same = F.exerciseDelta(ex('a', [[50, 10]]), ex('a', [[50, 10]]));
  assert.strictEqual(same.kind, 'same');
});

test('세션 볼륨 비교 (같은 운동이 있던 최근 세션)', () => {
  const m = F.buildSession(today, all, { stimFn });
  assert.ok(m.sessionDelta);
  assert.strictEqual(m.sessionDelta.kind, 'up');
  assert.strictEqual(m.sessionDelta.prevDate, '2026-11-28');
  const first = F.buildSession(today, [today], { stimFn });
  assert.strictEqual(first.sessionDelta, null);
  assert.ok(first.rows.every((r) => r.delta.kind === 'new'));
});

test('결과 문구: 예전 축하 영상 오버레이와 같은 글·색·통계 + 자연스러운 덧붙임', () => {
  global.WorkoutCelebrateVideo = V; // 앱에서는 같은 fx 묶음으로 함께 로드된다
  const stats = { volume: 5400, sets: 12, durationMin: 55, cardioMinutes: 10, calories: 320, workoutCount: 37 };
  const pick = { scene: 'chest', label: '가슴', pct: 1.84, stats, items: [
    { scene: 'chest', label: '가슴', pct: 1.84 }, { scene: 'triceps', label: '삼두', pct: 0.7 }, { scene: 'abs', label: '복근', pct: null }] };
  const m = F.buildSession(today, all, { stimFn, stats, pick });
  const c = F.resultCopy(m);
  const video = V.overlayCopy(pick);
  assert.deepStrictEqual(c.headlineLines, ['37번째 운동을', '완료했어요']);
  assert.deepStrictEqual(c.headlineLines, video.headlineLines);
  assert.deepStrictEqual(c.highlight, video.highlight);
  assert.strictEqual(c.color, video.color);
  assert.deepStrictEqual(c.stats, video.stats);
  // 칩: 예전과 같은 목록·색, 세트 수만 덧붙임
  assert.deepStrictEqual(c.chips.map((x) => x.scene), video.chips.map((x) => x.scene));
  assert.deepStrictEqual(c.chips.map((x) => x.color), video.chips.map((x) => x.color));
  assert.strictEqual(c.chips[0].text, `${video.chips[0].text} · 3세트`);
  assert.strictEqual(c.chips[1].text, `${video.chips[1].text} · 2세트`);
  // 강조 줄 아래 작은 메모: 부위 세트 / 지난 세션 대비 / 기록 오른 운동
  assert.strictEqual(c.notes[0].text, '가슴 4세트');
  assert.ok(c.notes.some((n) => /지난 세션보다 볼륨 \+\d+%/.test(n.text) && n.kind === 'up'));
  assert.ok(c.notes.some((n) => n.text === '기록 오른 운동 2개'));
  // 위/아래로 나뉜 예전 결과 레이아웃(요약 카드·태그 열·시트)은 더 이상 없다
  ['highlights', 'tags', 'rows'].forEach((k) => assert.strictEqual(c[k], undefined, k));
});

test('pick 없이도(디버그 호출) 같은 모양의 문구가 나온다', () => {
  const m = F.buildSession(today, all, { stimFn });
  const c = F.resultCopy(m);
  assert.ok(Array.isArray(c.headlineLines) && c.headlineLines.length >= 1);
  assert.ok(c.highlight.text && c.highlight.color);
  assert.ok(c.stats.length >= 2);
});

test('뒤쪽 부위만 한 날 → backOnly (오라 + 칩)', () => {
  const back = { date: '2026-12-03', createdAt: '2026-12-03T10:00:00Z', exercises: [ex('랫 풀다운', [[50, 10], [50, 10]]), ex('루마니안 데드리프트', [[80, 8], [80, 8], [80, 8]])] };
  const m = F.buildSession(back, [back], { stimFn });
  const main = m.groups.filter((g) => g.sets > 0);
  assert.ok(main.every((g) => g.mask === null));
  assert.strictEqual(m.backOnly, true, '보조(이두)만 앞에 있어도 backOnly');
  const pure = { date: '2026-12-03', exercises: [ex('루마니안 데드리프트', [[80, 8]])] };
  const m2 = F.buildSession(pure, [pure], { stimFn });
  assert.strictEqual(m2.backOnly, true);
  const c = F.resultCopy(m2);
  assert.strictEqual(c.highlight.text, '햄스트링 완료!');
  assert.ok(c.chips.some((x) => x.text === '둔근 자극 · 1세트'));
});

test('내전근은 대퇴 마스크로 켜고 라벨은 내전근', () => {
  const d = { date: '2026-12-03', exercises: [ex('와이드 스쿼트', [[40, 12]])] };
  const m = F.buildSession(d, [d], { stimFn });
  assert.strictEqual(m.groups[0].id, 'adductors');
  assert.strictEqual(m.groups[0].label, '내전근');
  assert.strictEqual(m.groups[0].mask, 'quads');
});

test('유산소·완료 세트 0개는 단계에서 빠진다', () => {
  const d = { date: '2026-12-03', exercises: [{ name: '러닝머신', mode: 'duration', durationMin: 20 }, ex('벤치 프레스', [[60, 10, false]])] };
  const m = F.buildSession(d, [d], { stimFn });
  assert.strictEqual(m.steps.length, 0);
});

test('타임라인: 세트 순서, 결과 → 반짝 1번 → 끝', () => {
  const m = F.buildSession(today, all, { stimFn });
  const tl = F.buildTimeline(m);
  const ts = tl.steps.flatMap((s) => s.ts);
  assert.strictEqual(ts.length, 12);
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i] > ts[i - 1]);
  assert.ok(tl.FIN > ts[ts.length - 1] && tl.GLINT > tl.FIN && tl.END > tl.GLINT);
  assert.ok(tl.FIN < 9, `build too long ${tl.FIN}`);
  const big = { date: '2026-12-03', exercises: Array.from({ length: 10 }, (_, i) => ex('벤치 프레스', Array.from({ length: 5 }, () => [60, 10]))) };
  const tl2 = F.buildTimeline(F.buildSession(big, [big], { stimFn }));
  assert.ok(tl2.FIN < 11, `50세트도 11초 안: ${tl2.FIN}`);
});

test('글자 위치는 얼굴·주먹 금지 영역(떠오르는 길 포함)을 피한다', () => {
  const zones = F.POINTS._keepout;
  const hit = (pos, w, h, rise) => zones.some((z) => pos.x - w / 2 < z[2] && pos.x + w / 2 > z[0] && pos.y - h / 2 - rise < z[3] && pos.y + h / 2 > z[1]);
  F.MASK_IDS.forEach((m) => {
    const a = F.labelAnchor(m);
    [[0.3, 0.035], [0.1, 0.03]].forEach(([w, h]) => {
      const p = F.placeLabel(a, w, h, 0.04);
      assert.ok(!hit(p, w, h, 0.04), `${m} ${w}`);
      assert.ok(p.x - w / 2 >= 0.019 && p.x + w / 2 <= 0.981, `${m} inside`);
    });
  });
  // 얼굴 한가운데를 기준점으로 줘도 비켜 간다
  const p = F.placeLabel([0.62, 0.16], 0.3, 0.035, 0.04);
  assert.ok(!hit(p, 0.3, 0.035, 0.04));
});

test('POINTS = scripts/sparkle/points.json, 마스크 파일 모두 있음', () => {
  const pts = JSON.parse(fs.readFileSync(path.join(__dirname, 'scripts/sparkle/points.json'), 'utf8'));
  assert.deepStrictEqual(F.POINTS, pts);
  F.assetFiles().forEach((f) => assert.ok(fs.existsSync(path.join(__dirname, 'assets/celebrate/sparkle', f)), f));
  const total = F.assetFiles().reduce((s, f) => s + fs.statSync(path.join(__dirname, 'assets/celebrate/sparkle', f)).size, 0);
  assert.ok(total < 600 * 1024, `assets ${total}`);
});

test('POINTS_FEMALE = scripts/sparkle/points-female.json, 여자 마스크 파일·SW 미리받기·크기', () => {
  const pts = JSON.parse(fs.readFileSync(path.join(__dirname, 'scripts/sparkle/points-female.json'), 'utf8'));
  assert.deepStrictEqual(F.POINTS_FEMALE, pts);
  const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
  let total = 0;
  F.assetFiles().forEach((f) => {
    const fp = path.join(__dirname, 'assets/celebrate/female/sparkle', f);
    assert.ok(fs.existsSync(fp), f);
    total += fs.statSync(fp).size;
    assert.ok(sw.includes(`'./assets/celebrate/female/sparkle/${f}?v=${F.ASSET_VERSION}'`), `sw ${f}`);
  });
  assert.ok(total < 600 * 1024, `female assets ${total}`);
  F.MASK_IDS.forEach((m) => assert.ok(F.POINTS_FEMALE[m] && F.POINTS_FEMALE[m].p.length, `female points ${m}`));
});

test('성별에 따라 에셋 경로·점 좌표가 바뀐다 (프로필 female만 여자 버전)', () => {
  const mk = (g) => ({ getItem: () => JSON.stringify({ profile: g ? { gender: g } : {} }) });
  const prev = global.localStorage;
  global.localStorage = mk('female');
  assert.strictEqual(F.profileIsFemale(), true);
  global.localStorage = mk('male');
  assert.strictEqual(F.profileIsFemale(), false);
  global.localStorage = mk('other');
  assert.strictEqual(F.profileIsFemale(), false);
  if (prev === undefined) delete global.localStorage; else global.localStorage = prev;
  // 기본(남자) 경로
  assert.strictEqual(F.assetUrl('art.jpg'), `assets/celebrate/sparkle/art.jpg?v=${F.ASSET_VERSION}`);
  // 여자 얼굴 금지 영역이 남자와 다르고, 라벨 배치가 여자 금지 영역을 피한다는 건 show() 후 확인 (Playwright)
  assert.notDeepStrictEqual(F.POINTS_FEMALE._keepout, F.POINTS._keepout);
});

test('버전·서비스워커·lazyLoader 연결', () => {
  const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
  assert.strictEqual(F.ASSET_VERSION, V.CELEBRATE_ASSET_VERSION);
  assert.ok(sw.includes(`const CELEBRATE_ASSET_VERSION = '${V.CELEBRATE_ASSET_VERSION}'`));
  assert.ok(sw.includes("'./workoutSparkleFinale.js'"));
  assert.ok(sw.includes("'/workoutSparkleFinale.js'"));
  F.assetFiles().forEach((f) => assert.ok(sw.includes(`'./assets/celebrate/sparkle/${f}?v=${F.ASSET_VERSION}'`), f));
  assert.strictEqual(F.assetUrl('art.jpg'), `assets/celebrate/sparkle/art.jpg?v=${F.ASSET_VERSION}`);
  const lazy = fs.readFileSync(path.join(__dirname, 'lazyLoader.js'), 'utf8');
  assert.ok(/fx:\s*\[[^\]]*'workoutCelebrateVideo\.js',\s*'workoutSparkleFinale\.js'/.test(lazy));
  assert.strictEqual(V.CLOSE_EVENT, F.CLOSE_EVENT);
  assert.ok(F.Z_INDEX < 12200 && F.Z_INDEX > 12100);
});

test('모듈 CSS는 앱 글꼴(--font-sans)을 쓰고 Google Fonts를 불러오지 않는다', () => {
  const src = fs.readFileSync(path.join(__dirname, 'workoutSparkleFinale.js'), 'utf8');
  assert.ok(src.includes('var(--font-sans'));
  assert.ok(!/fonts\.googleapis|@font-face|Space Grotesk|'Inter'/.test(src));
});

test('축하 영상 hide 이벤트: 저장으로 뜬 영상만, replace 제외', () => {
  const src = fs.readFileSync(path.join(__dirname, 'workoutCelebrateVideo.js'), 'utf8');
  assert.ok(src.includes("show(pick, { source: found })"));
  assert.ok(src.includes("hide('replace')"));
  assert.ok(src.includes("hide('tap')") && src.includes("hide('ended')") && src.includes("hide('escape')"));
});

test('홈 화면이 비치지 않게: 영상 화면은 처음부터 불투명, 반짝 화면도 페이드 인 없음, 이어 붙이기', () => {
  const v = fs.readFileSync(path.join(__dirname, 'workoutCelebrateVideo.js'), 'utf8');
  const f = fs.readFileSync(path.join(__dirname, 'workoutSparkleFinale.js'), 'utf8');
  const vOverlayCss = v.slice(v.indexOf('#${OVERLAY_ID} {'), v.indexOf('#${OVERLAY_ID} .wcv-media'));
  assert.ok(/opacity:\s*1;/.test(vOverlayCss) && !/transition:\s*opacity/.test(vOverlayCss), '영상 화면 페이드 인 없음');
  assert.ok(/background:\s*#000/.test(vOverlayCss));
  const fOverlayCss = f.slice(f.indexOf('${R} { position: fixed;'), f.indexOf('${R} * {'));
  assert.ok(/opacity:\s*1;/.test(fOverlayCss) && !/transition:\s*opacity/.test(fOverlayCss) && /background:\s*linear-gradient/.test(fOverlayCss), '반짝 화면 불투명');
  assert.ok(!/classList\.add\('show'\)/.test(f), '반짝 화면은 show 클래스로 켜지 않는다');
  // 이벤트는 영상 화면을 걷어내기 전에 보내고, 반짝이 열렸으면 영상은 그 위에서 사라지게 한다
  const hide = v.slice(v.indexOf('function hide(reason)'), v.indexOf('function burstConfetti'));
  assert.ok(hide.indexOf('dispatchEvent') > -1 && hide.indexOf('dispatchEvent') < hide.indexOf('removeChild'));
  assert.ok(/WorkoutSparkleFinale\.isOpen/.test(hide) && /HANDOFF_FADE_MS/.test(hide));
  // 저장 클릭 직후(같은 클릭 안)에 바로 뜬다
  assert.ok(/new MutationObserver/.test(v) && /armImmediateShow\(\);/.test(v));
});

if (failed) { console.error(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
