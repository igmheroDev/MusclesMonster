#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error('FAIL:', msg); }
}

const store = {};
global.localStorage = {
  getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem(k, v) { store[k] = String(v); },
  removeItem(k) { delete store[k]; },
};

const styleStore = {};
function makeEl(tag) {
  return {
    tagName: String(tag).toUpperCase(),
    id: '',
    style: {},
    children: [],
    innerHTML: '',
    textContent: '',
    className: '',
    disabled: false,
    appendChild(child) { this.children.push(child); return child; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    addEventListener() {},
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); },
      toggle(c, force) {
        if (force === true) this._s.add(c);
        else if (force === false) this._s.delete(c);
        else if (this._s.has(c)) this._s.delete(c);
        else this._s.add(c);
      },
    },
  };
}

global.document = {
  readyState: 'loading',
  body: makeEl('body'),
  head: { appendChild(el) { styleStore[el.id] = el; return el; } },
  getElementById(id) { return styleStore[id] || null; },
  createElement(tag) { return makeEl(tag); },
  addEventListener() {},
};

global.window = {
  matchMedia() {
    return {
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    };
  },
  devicePixelRatio: 2,
};

const BodyMap3D = new Function(
  fs.readFileSync(path.join(__dirname, 'bodyMap3d.js'), 'utf8') + '; return BodyMap3D;'
)();

assert(typeof BodyMap3D.getPreferredMode === 'function', 'getPreferredMode');
assert(typeof BodyMap3D.setPreferredMode === 'function', 'setPreferredMode');
assert(typeof BodyMap3D.buildModeToggle === 'function', 'buildModeToggle');
assert(typeof BodyMap3D.mount === 'function', 'mount');
assert(typeof BodyMap3D.unmount === 'function', 'unmount');
assert(BodyMap3D.CORAL === '#ff3b5c', 'coral');
assert(BodyMap3D.MINT === '#3ee6b0', 'mint');
assert(BodyMap3D.AMBER === '#f5a524', 'amber');

assert(BodyMap3D.getPreferredMode() === '2d', 'default mode is 2d');
assert(BodyMap3D.setPreferredMode('3d') === '3d', 'set 3d');
assert(BodyMap3D.getPreferredMode() === '3d', 'persist 3d');
assert(BodyMap3D.setPreferredMode('2d') === '2d', 'set 2d');

const required = ['chest', 'back', 'shoulder', 'biceps', 'triceps', 'quads', 'hamstrings', 'adductors', 'calves', 'core', 'forearms'];
required.forEach((id) => {
  assert(BodyMap3D.MUSCLE_IDS.includes(id), `muscle id ${id}`);
  assert(!!BodyMap3D.KO_LABELS[id], `korean label ${id}`);
  assert(/[\uac00-\ud7a3]/.test(BodyMap3D.KO_LABELS[id]), `korean chars ${id}`);
  assert(!/[A-Za-z]/.test(BodyMap3D.KO_LABELS[id]), `no latin in label ${id}`);
});

assert(BodyMap3D.KO_LABELS.chest === '가슴', '가슴 label');
assert(BodyMap3D.KO_LABELS.core === '복근', '복근 label');
assert(BodyMap3D.KO_LABELS.front_delts === '어깨(전면)', '어깨(전면)');
assert(BodyMap3D.KO_LABELS.side_delts === '어깨(측면)', '어깨(측면)');
assert(BodyMap3D.KO_LABELS.rear_delts === '어깨(후면)', '어깨(후면)');
assert(BodyMap3D.KO_LABELS.lats === '광배', '광배');
assert(BodyMap3D.KO_LABELS.traps === '승모근', '승모근');
assert(BodyMap3D.KO_LABELS.lower_back === '기립근', '기립근');
assert(BodyMap3D.KO_LABELS.obliques === '복사근', '복사근');
assert(BodyMap3D.KO_LABELS.glutes === '둔근', '둔근');
assert(typeof BodyMap3D.auditTappableLabels === 'function', 'auditTappableLabels');
assert(typeof BodyMap3D.labelForMuscle === 'function', 'labelForMuscle');
assert(BodyMap3D.labelForMuscle('chest') === '가슴', 'labelForMuscle chest');
assert(BodyMap3D.labelForMuscle('pectoralis_major_clavicular') === '근육'
  || BodyMap3D.labelForMuscle('unknown_xyz') === '근육', 'unknown → 근육 fallback not English');

const html = BodyMap3D.buildModeToggle('2d', { scope: 'test' });
assert(html.includes('data-bm3-mode="2d"'), '2d button');
assert(html.includes('data-bm3-mode="3d"'), '3d button');
assert(html.includes('>2D<'), '2D text');
assert(html.includes('>3D<'), '3D text');
assert(html.includes('selected'), 'selected class');

assert(BodyMap3D.intensityFromLoad(0) === 0, 'zero intensity');
assert(BodyMap3D.intensityFromLoad(1) > 0.2, 'positive intensity');
assert(BodyMap3D.intensityFromLoad(20) <= 0.55, 'intensity capped moderate');

assert(BodyMap3D.recoveryVisual(20, true).color === BodyMap3D.CORAL, 'fatigued coral');
assert(BodyMap3D.recoveryVisual(60, true).color === BodyMap3D.AMBER, 'recovering amber');
assert(BodyMap3D.recoveryVisual(98, true).color === BodyMap3D.MINT, 'ready mint');
assert(BodyMap3D.recoveryVisual(20, true).albedoMix > 0, 'recovery uses coral albedo mix');
assert(typeof BodyMap3D.growthVisual === 'function', 'growthVisual');
assert(typeof BodyMap3D.lossVisual === 'function', 'lossVisual');
assert(typeof BodyMap3D.transitionUpdate === 'function', 'transitionUpdate');
assert(BodyMap3D.growthVisual(3, true).intensity > 0.2, 'growth intensity');
assert(BodyMap3D.lossVisual(6, true).albedoMix > 0.4, 'loss albedo');
assert(BodyMap3D.GROWTH === '#b8ff3d', 'strong growth lime');
assert(BodyMap3D.growthVisual(2.8, true).tier === 'strong', 'strong tier');
assert(typeof BodyMap3D.getQualityStats === 'function', 'quality stats API');

const src = fs.readFileSync(path.join(__dirname, 'bodyMap3d.js'), 'utf8');
assert(src.includes('밀어 돌리기'), 'Korean drag hint');
assert(src.includes('word-break: keep-all') || src.includes('word-break:keep-all'), 'hint keep-all');
assert(src.includes('피로') || src.includes('Fatigued'), 'recovery tip status');
assert(src.includes('vendor/three.module.min.js'), 'vendors three');
assert(src.includes('muscles-body.glb') || src.includes('MODEL_URL'), 'loads anatomy glb');
assert(src.includes('GLTFLoader'), 'uses GLTFLoader');
assert(fs.existsSync(path.join(__dirname, 'vendor/anatomy/muscles-body.glb')), 'anatomy glb exists');
assert(fs.statSync(path.join(__dirname, 'vendor/anatomy/muscles-body.glb')).size < 3 * 1024 * 1024, 'glb under 3MB');
assert(fs.existsSync(path.join(__dirname, 'vendor/anatomy/KEY_TO_APP.json')), 'key map exists');
assert(fs.existsSync(path.join(__dirname, 'vendor/GLTFLoader.js')), 'GLTFLoader vendored');
assert(BodyMap3D.KO_LABELS.traps === '승모근', 'fine id traps');
assert(BodyMap3D.KO_LABELS.lats === '광배', 'fine id lats');
assert(BodyMap3D.KO_LABELS.front_delts === '어깨(전면)', 'fine id front delts');
assert(BodyMap3D.KO_LABELS.glutes === '둔근', 'fine id glutes');
assert(src.includes('MAX_PIXEL_RATIO = 2') || src.includes('MAX_PIXEL_RATIO=2'), 'pixel ratio cap');
assert(src.includes('dispose'), 'dispose path');
assert(src.includes('WEBGL_lose_context') || src.includes('loseContext'), 'lose context on dispose');
assert(src.includes('showPedestal'), 'complete pedestal support');
// KEY_TO_APP: upper-body session must not light leg atlas keys
const keyMap = JSON.parse(fs.readFileSync(path.join(__dirname, 'vendor/anatomy/KEY_TO_APP.json'), 'utf8'));
const upperLoads = { chest: 1, shoulder: 1, triceps: 1, core: 1 };
const litKeys = Object.keys(keyMap).filter((k) => (keyMap[k] || []).some((id) => upperLoads[id] > 0));
['rectus_femoris', 'vastus_lateralis', 'gastrocnemius_medial', 'gluteus_maximus', 'biceps_femoris_long', 'psoas_major'].forEach((leg) => {
  assert(!litKeys.includes(leg), `upper-body load must not light ${leg}`);
});
assert(litKeys.includes('pectoralis_major_sternocostal'), 'chest lights pecs');
assert(litKeys.includes('rectus_abdominis'), 'core lights abs');
assert(!((keyMap.psoas_major || []).includes('core')), 'psoas not aliased to core');
assert((keyMap.gluteus_maximus || []).includes('glutes') && !(keyMap.gluteus_maximus || []).includes('hamstrings'), 'glutes not aliased as hamstrings mesh id');
assert(src.includes('uFresnel') || src.includes('fresnel') || src.includes('Fresnel'), 'fresnel rim on glow');
assert(src.includes('makeMuscleMat'), 'per-mesh materials');


assert(fs.existsSync(path.join(__dirname, 'vendor/three.module.min.js')), 'three vendor file');
assert(fs.existsSync(path.join(__dirname, 'vendor/MODEL_SOURCE.md')), 'model source doc');
assert(fs.existsSync(path.join(__dirname, 'vendor/three.LICENSE.txt')), 'three license');

const sw = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
assert(sw.includes('recovr-cache-v113'), 'sw cache v90');
assert(sw.includes('bodyMap3d.js'), 'sw caches bodyMap3d');
assert(sw.includes('vendor/three.module.min.js'), 'sw caches three');
assert(sw.includes('vendor/anatomy/muscles-body.glb'), 'sw caches anatomy glb');

const index = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
assert(index.includes('bodyMap3d.js'), 'index loads bodyMap3d');
assert(fs.readFileSync(path.join(__dirname, 'lazyLoader.js'), 'utf8').includes("'bodyMapLive.js'") && index.includes('<script src="bodyMap3d.js"'), 'bodyMap3d eager; live lazy-loaded after it');

const live = fs.readFileSync(path.join(__dirname, 'bodyMapLive.js'), 'utf8');
assert(live.includes('BodyMap3D'), 'live wires BodyMap3D');
assert(live.includes('bm3-mode') || live.includes('buildModeToggle'), 'live has mode toggle');

const heat = fs.readFileSync(path.join(__dirname, 'muscleHeatmap.js'), 'utf8');
assert(heat.includes('BodyMap3D'), 'heatmap wires BodyMap3D');
assert(heat.includes('mh3dHost'), 'heatmap 3d host');

const wcm = fs.readFileSync(path.join(__dirname, 'workoutCompleteMap.js'), 'utf8');
assert(wcm.includes('BodyMap3D'), 'complete wires BodyMap3D');
assert(wcm.includes('showPedestal: true') || wcm.includes('showPedestal:true'), 'complete pedestal');

console.log(failures === 0 ? 'BodyMap3D tests passed ✓' : failures + ' failed');
process.exit(failures === 0 ? 0 : 1);
