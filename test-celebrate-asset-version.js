'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; throw new Error(msg); } };

const ORIGIN = 'http://127.0.0.1:9';
const STALE = 'STALE-OLD-CHEST-VIDEO';
const FRESH = 'FRESH-SHOJO-CHEST-VIDEO-CONTENT';

function stripHash(u) { return String(u).split('#')[0]; }

class FakeCache {
  constructor() { this.map = new Map(); }
  async put(req, res) {
    const url = stripHash(typeof req === 'string' ? req : req.url);
    this.map.set(url, res.clone());
  }
  async match(req, opts) {
    const url = stripHash(typeof req === 'string' ? req : req.url);
    if (this.map.has(url)) return this.map.get(url).clone();
    if (opts && opts.ignoreSearch) {
      const pathName = new URL(url).pathname;
      for (const [k, v] of this.map) {
        if (new URL(k).pathname === pathName) return v.clone();
      }
    }
    return undefined;
  }
  async keys() { return [...this.map.keys()].map((u) => new Request(u)); }
}

function makeCaches() {
  const store = new Map();
  return {
    store,
    async open(name) {
      if (!store.has(name)) store.set(name, new FakeCache());
      return store.get(name);
    },
    async keys() { return [...store.keys()]; },
    async delete(name) { return store.delete(name); },
  };
}

function loadSw(caches, fetchFn) {
  const code = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8');
  const self = {
    location: { origin: ORIGIN, href: ORIGIN + '/sw.js' },
    addEventListener() {},
    clients: { claim() {} },
  };
  const sandbox = {
    self,
    caches,
    fetch: fetchFn,
    Request,
    Response,
    URL,
    URLSearchParams,
    console,
  };
  sandbox.self = self;
  vm.createContext(sandbox);
  vm.runInContext(code + `
    self.__test = {
      migrateCelebrateEntries,
      handleCelebrateMedia,
      isCurrentCelebrateAsset,
      isCelebrateMedia,
      CACHE_NAME,
      CELEBRATE_ASSET_VERSION,
    };
  `, sandbox);
  return sandbox.self.__test;
}

(async () => {
  const W = require('./workoutCelebrateVideo.js');
  const ver = W.CELEBRATE_ASSET_VERSION;
  assert(ver === 'shoujo4', `모듈 버전 ${ver}`);
  assert(W.videoUrl('chest') === `assets/celebrate/chest.mp4?v=${ver}`, 'videoUrl');
  assert(W.posterUrl('chest') === `assets/celebrate/chest-poster.jpg?v=${ver}`, 'posterUrl');

  // pathname 정규식은 쿼리가 있어도 축하 경로로 본다
  const caches0 = makeCaches();
  const sw0 = loadSw(caches0, async () => new Response('x'));
  assert(sw0.CELEBRATE_ASSET_VERSION === ver, 'sw 버전 동기화');
  assert(sw0.CACHE_NAME === 'recovr-cache-v117', `캐시 이름 ${sw0.CACHE_NAME}`);
  const versioned = new URL(`/assets/celebrate/chest.mp4?v=${ver}`, ORIGIN);
  const plain = new URL('/assets/celebrate/chest.mp4', ORIGIN);
  const oldVer = new URL('/assets/celebrate/chest.mp4?v=old0', ORIGIN);
  const posterV = new URL(`/assets/celebrate/chest-poster.jpg?v=${ver}`, ORIGIN);
  assert(sw0.isCelebrateMedia(versioned) && sw0.isCelebrateMedia(plain), 'mp4 경로(+쿼리)는 축하 영상 라우트');
  assert(sw0.isCurrentCelebrateAsset(versioned.href) && sw0.isCurrentCelebrateAsset(posterV.href), '현재 버전만 current');
  // 여자 버전 경로(female/)도 같은 라우트·같은 버전 규칙
  const fVer = new URL(`/assets/celebrate/female/chest.mp4?v=${ver}`, ORIGIN);
  const fPoster = new URL(`/assets/celebrate/female/chest-poster.jpg?v=${ver}`, ORIGIN);
  const fOld = new URL('/assets/celebrate/female/chest.mp4?v=old0', ORIGIN);
  assert(sw0.isCelebrateMedia(fVer), 'female mp4 는 축하 영상 라우트(Range 206)');
  assert(sw0.isCurrentCelebrateAsset(fVer.href) && sw0.isCurrentCelebrateAsset(fPoster.href), 'female 현재 버전 current');
  assert(!sw0.isCurrentCelebrateAsset(fOld.href), 'female 구버전은 current 아님');
  assert(W.videoUrl('chest', true) === `assets/celebrate/female/chest.mp4?v=${ver}`, 'female videoUrl');
  assert(!sw0.isCurrentCelebrateAsset(plain.href) && !sw0.isCurrentCelebrateAsset(oldVer.href), '구버전·무버전은 current 아님');

  // 1) 업데이트: 예전 캐시의 무버전 chest.mp4 는 새 캐시로 안 넘어가고, 새 URL은 네트워크에서 받는다
  const caches = makeCaches();
  let fetched = [];
  const sw = loadSw(caches, async (url) => {
    fetched.push(String(url));
    return new Response(FRESH, { status: 200, headers: { 'Content-Type': 'video/mp4' } });
  });
  const oldCache = await caches.open('recovr-cache-v110');
  await oldCache.put(plain.href, new Response(STALE, { status: 200, headers: { 'Content-Type': 'video/mp4' } }));
  await oldCache.put(oldVer.href, new Response(STALE, { status: 200, headers: { 'Content-Type': 'video/mp4' } }));
  const keys = await caches.keys();
  await sw.migrateCelebrateEntries(keys);
  await Promise.all(keys.filter((k) => k !== sw.CACHE_NAME).map((k) => caches.delete(k)));
  const next = await caches.open(sw.CACHE_NAME);
  assert(!(await next.match(plain.href)), '무버전 chest.mp4 는 새 캐시에 없음');
  assert(!(await next.match(oldVer.href)), '옛 ?v= 항목도 새 캐시에 없음');
  const res = await sw.handleCelebrateMedia(new Request(versioned.href));
  const body = await res.text();
  assert(body === FRESH, `업그레이드 후 새 영상이어야 함 (받은 값: ${body.slice(0, 40)})`);
  assert(fetched.some((u) => u.includes(`chest.mp4?v=${ver}`)), '현재 버전 URL을 네트워크에서 요청');
  assert(!fetched.some((u) => u.endsWith('chest.mp4') && !u.includes('?v=')), '무버전 URL을 다시 요청하지 않음');

  // 2) 같은 새 캐시에 무버전 구영상이 심어져 있어도 ignoreSearch 없이 새 URL은 구영상을 쓰지 않는다
  fetched = [];
  const caches2 = makeCaches();
  const sw2 = loadSw(caches2, async (url) => {
    fetched.push(String(url));
    return new Response(FRESH, { status: 200, headers: { 'Content-Type': 'video/mp4' } });
  });
  const cur = await caches2.open(sw2.CACHE_NAME);
  await cur.put(plain.href, new Response(STALE, { status: 200, headers: { 'Content-Type': 'video/mp4' } }));
  const res2 = await sw2.handleCelebrateMedia(new Request(versioned.href));
  const body2 = await res2.text();
  assert(body2 === FRESH, `같은 캐시의 구버전 chest.mp4 를 그대로 주면 안 됨 (받은 값: ${body2.slice(0, 40)})`);
  assert(fetched.length === 1, '캐시 미스 후 한 번 받음');

  // 3) 이미 현재 버전으로 캐시된 항목은 이전·조회 모두 유지 (오프라인 첫 재생 이후)
  const caches3 = makeCaches();
  let net = 0;
  const sw3 = loadSw(caches3, async () => { net += 1; return new Response(FRESH, { status: 200 }); });
  const prev = await caches3.open('recovr-cache-v110');
  await prev.put(versioned.href, new Response(FRESH, { status: 200, headers: { 'Content-Type': 'video/mp4' } }));
  const ks = await caches3.keys();
  await sw3.migrateCelebrateEntries(ks);
  await Promise.all(ks.filter((k) => k !== sw3.CACHE_NAME).map((k) => caches3.delete(k)));
  const res3 = await sw3.handleCelebrateMedia(new Request(versioned.href, { headers: { Range: 'bytes=0-4' } }));
  assert(res3.status === 206, `이전된 현재 버전은 Range 206 (status ${res3.status})`);
  assert(await res3.text() === FRESH.slice(0, 5), '이전된 본문');
  assert(net === 0, '현재 버전 캐시가 있으면 네트워크를 안 탄다');

  // 4) female/ 영상도 Range 206 으로 응답
  const caches4 = makeCaches();
  const sw4 = loadSw(caches4, async () => new Response(FRESH, { status: 200, headers: { 'Content-Type': 'video/mp4' } }));
  await sw4.handleCelebrateMedia(new Request(fVer.href));
  const res4 = await sw4.handleCelebrateMedia(new Request(fVer.href, { headers: { Range: 'bytes=0-4' } }));
  assert(res4.status === 206 && (await res4.text()) === FRESH.slice(0, 5), 'female 캐시 영상 Range 206');

  console.log('test-celebrate-asset-version.js: ok');
})().catch((e) => { console.error(e); process.exit(1); });
