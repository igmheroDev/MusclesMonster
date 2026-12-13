#!/usr/bin/env node
'use strict';
// 운동 기록 추가 창의 운동 종류(상체/하체/전신/유산소) 선택 회귀 테스트
const fs = require('fs');
const path = require('path');
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('FAIL:', msg); } }

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
const draft = fs.readFileSync(path.join(__dirname, 'workoutDraft.js'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');

const toggle = html.match(/<div class="type-toggle">([\s\S]*?유산소<\/div>)/);
assert(toggle, '운동 종류 type-toggle 존재');
const body = toggle ? toggle[1] : '';

for (const [type, label] of [['upper', '상체'], ['lower', '하체'], ['full', '전신'], ['cardio', '유산소']]) {
  const m = body.match(new RegExp('<div class="([^"]*)" data-type="' + type + '" onclick="selectType..' + type + '..">' + label + '</div>'));
  assert(m, type + '(' + label + ') 버튼 존재 및 onclick 연결');
  if (m) {
    const classes = m[1].split(/\s+/);
    assert(classes.includes('type-btn'), type + ' 버튼에 type-btn 클래스');
    // 선택 표시 CSS는 .type-btn.selected.<type> 이므로 종류 클래스가 반드시 있어야 한다 (전신 누락 버그)
    assert(classes.includes(type), type + '(' + label + ') 버튼에 "' + type + '" 클래스 (선택 시 강조 표시)');
    assert(html.includes('.type-btn.selected.' + type + ' {') || html.includes('.type-btn.selected.' + type + '{'), type + ' 선택 강조 CSS 존재');
  }
}
assert(/data-type="upper"/.test(body) && /class="type-btn selected upper" data-type="upper"/.test(body), '기본 선택은 상체');

assert(app.includes("document.querySelectorAll('.type-toggle .type-btn[data-type]')"), 'selectType은 운동 종류 버튼만 대상으로 함');
assert(draft.includes("document.querySelector('.type-toggle .type-btn.selected[data-type]')"), '초안 종류 읽기는 운동 종류 버튼만 대상으로 함');
assert(sw.includes('recovr-cache-v120'), 'SW cache v118');
const runSave = app.slice(app.indexOf('const runSave = () => {'), app.indexOf('const runSave = () => {') + 600);
assert(runSave.includes('if (!isModalOpen()) return;'), '예약된 자동 저장은 창이 닫힌 뒤 실행되지 않음 (저장 후 진행 중 기록 되살아남 방지)');
const saveFn = app.slice(app.indexOf('function saveWorkout() {'), app.indexOf('function saveWorkout() {') + 4000);
assert(saveFn.includes('clearTimeout(autoSaveTimer);'), '운동 저장 시 예약된 자동 저장 취소');

if (failures) { console.error(failures + ' failure(s)'); process.exit(1); }
console.log('test-workout-type-select: OK');
