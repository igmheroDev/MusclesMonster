// RECOVR Service Worker - 오프라인 캐싱
const CACHE_NAME = 'recovr-cache-v117';
// 축하 영상 URL 버전. 파일명이 같아도 예전 캐시를 쓰지 않게 한다.
const CELEBRATE_ASSET_VERSION = 'shoujo4';
const ASSETS = [
  './',
  './index.html',
  './storageGuard.js',
  './lazyLoader.js',
  './exerciseCatalog.js',
  './app.js',
  './userProfile.js',
  './workoutUtils.js',
  './durationTimer.js',
  './durationAutoSave.js',
  './restTimer.js',
  './wakeLock.js',
  './pullRefreshGuard.js',
  './appResume.js',
  './workoutDraft.js',
  './logList.js',
  './pwaUpdate.js',
  './workoutGoals.js',
  './muscleHeatmap.js',
  './exerciseMuscleMap.js',
  './exerciseStimHeatmap.js',
  './bodyMap3d.js',
  './bodyMapLive.js',
  './workoutCompleteMap.js',
  './vendor/three.module.min.js',
  './vendor/GLTFLoader.js',
  './vendor/BufferGeometryUtils.js',
  './vendor/three.LICENSE.txt',
  './vendor/MODEL_SOURCE.md',
  './vendor/anatomy/muscles-body.glb',
  './vendor/anatomy/KEY_TO_APP.json',
  './vendor/anatomy/ATTRIBUTION.txt',
  './body-map-front.png',
  './body-map-back.png',
  './body-map-front-dark.png',
  './body-map-back-dark.png',
  './body-mask-front.png',
  './body-mask-back.png',
  './cardioTracker.js',
  './cardioMetrics.js',
  './backupStorage.js',
  './backupWriter.js',
  './backupReconnect.js',
  './backupOnComplete.js',
  './backupReminder.js',
  './recommendation.js',
  './workoutAdvice.js',
  './homeStatusSummary.js',
  './homeCoachInsight.js',
  './aiCoachFallback.js',
  './aiCoach.js',
  './dailyMission.js',
  './exercisePicker.js',
  './microAnim.js',
  './celebrateFx.js',
  './comboFx.js',
  './hypeFx.js',
  './muscleGrowthTracker.js',
  './muscleGrowthDetail.js',
  './workoutCelebrateVideo.js',
  './workoutSparkleFinale.js',
  './youtubeSearchLink.js',
  './navTabHighlight.js',
  './heatmapModeTabs.js',
  './heatmap3dModes.js',
  './homeBodyMapDetail.js',
  './appBackStack.js',
  './prTrendDetail.js',
  './listQuickActions.js',
  './cardioListQuickActions.js',
  './trendChartQuickActions.js',
  // 근육 반짝 결과(WorkoutSparkleFinale) 그림·마스크: 작아서(약 380KB) 설치 때 미리 받는다.
  './assets/celebrate/sparkle/art.jpg?v=shoujo4',
  './assets/celebrate/sparkle/art-lit.jpg?v=shoujo4',
  './assets/celebrate/sparkle/aura.png?v=shoujo4',
  './assets/celebrate/sparkle/m_chest.png?v=shoujo4',
  './assets/celebrate/sparkle/e_chest.png?v=shoujo4',
  './assets/celebrate/sparkle/b_chest.png?v=shoujo4',
  './assets/celebrate/sparkle/m_shoulders.png?v=shoujo4',
  './assets/celebrate/sparkle/e_shoulders.png?v=shoujo4',
  './assets/celebrate/sparkle/b_shoulders.png?v=shoujo4',
  './assets/celebrate/sparkle/m_biceps.png?v=shoujo4',
  './assets/celebrate/sparkle/e_biceps.png?v=shoujo4',
  './assets/celebrate/sparkle/b_biceps.png?v=shoujo4',
  './assets/celebrate/sparkle/m_triceps.png?v=shoujo4',
  './assets/celebrate/sparkle/e_triceps.png?v=shoujo4',
  './assets/celebrate/sparkle/b_triceps.png?v=shoujo4',
  './assets/celebrate/sparkle/m_forearms.png?v=shoujo4',
  './assets/celebrate/sparkle/e_forearms.png?v=shoujo4',
  './assets/celebrate/sparkle/b_forearms.png?v=shoujo4',
  './assets/celebrate/sparkle/m_abs.png?v=shoujo4',
  './assets/celebrate/sparkle/e_abs.png?v=shoujo4',
  './assets/celebrate/sparkle/b_abs.png?v=shoujo4',
  './assets/celebrate/sparkle/m_obliques.png?v=shoujo4',
  './assets/celebrate/sparkle/e_obliques.png?v=shoujo4',
  './assets/celebrate/sparkle/b_obliques.png?v=shoujo4',
  './assets/celebrate/sparkle/m_quads.png?v=shoujo4',
  './assets/celebrate/sparkle/e_quads.png?v=shoujo4',
  './assets/celebrate/sparkle/b_quads.png?v=shoujo4',
  './assets/celebrate/sparkle/m_calves.png?v=shoujo4',
  './assets/celebrate/sparkle/e_calves.png?v=shoujo4',
  './assets/celebrate/sparkle/b_calves.png?v=shoujo4',
  './assets/celebrate/female/sparkle/art.jpg?v=shoujo4',
  './assets/celebrate/female/sparkle/art-lit.jpg?v=shoujo4',
  './assets/celebrate/female/sparkle/aura.png?v=shoujo4',
  './assets/celebrate/female/sparkle/m_chest.png?v=shoujo4',
  './assets/celebrate/female/sparkle/e_chest.png?v=shoujo4',
  './assets/celebrate/female/sparkle/b_chest.png?v=shoujo4',
  './assets/celebrate/female/sparkle/m_shoulders.png?v=shoujo4',
  './assets/celebrate/female/sparkle/e_shoulders.png?v=shoujo4',
  './assets/celebrate/female/sparkle/b_shoulders.png?v=shoujo4',
  './assets/celebrate/female/sparkle/m_biceps.png?v=shoujo4',
  './assets/celebrate/female/sparkle/e_biceps.png?v=shoujo4',
  './assets/celebrate/female/sparkle/b_biceps.png?v=shoujo4',
  './assets/celebrate/female/sparkle/m_triceps.png?v=shoujo4',
  './assets/celebrate/female/sparkle/e_triceps.png?v=shoujo4',
  './assets/celebrate/female/sparkle/b_triceps.png?v=shoujo4',
  './assets/celebrate/female/sparkle/m_forearms.png?v=shoujo4',
  './assets/celebrate/female/sparkle/e_forearms.png?v=shoujo4',
  './assets/celebrate/female/sparkle/b_forearms.png?v=shoujo4',
  './assets/celebrate/female/sparkle/m_abs.png?v=shoujo4',
  './assets/celebrate/female/sparkle/e_abs.png?v=shoujo4',
  './assets/celebrate/female/sparkle/b_abs.png?v=shoujo4',
  './assets/celebrate/female/sparkle/m_obliques.png?v=shoujo4',
  './assets/celebrate/female/sparkle/e_obliques.png?v=shoujo4',
  './assets/celebrate/female/sparkle/b_obliques.png?v=shoujo4',
  './assets/celebrate/female/sparkle/m_quads.png?v=shoujo4',
  './assets/celebrate/female/sparkle/e_quads.png?v=shoujo4',
  './assets/celebrate/female/sparkle/b_quads.png?v=shoujo4',
  './assets/celebrate/female/sparkle/m_calves.png?v=shoujo4',
  './assets/celebrate/female/sparkle/e_calves.png?v=shoujo4',
  './assets/celebrate/female/sparkle/b_calves.png?v=shoujo4',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
];

// 축하 영상(mp4)·포스터는 설치 때 미리 받지 않는다(약 12MB).
// 처음 재생할 때 handleCelebrateMedia(영상) / 기본 캐시 핸들러(포스터)가
// 런타임 캐시에 저장하고, 그 뒤로는 오프라인에서도 재생된다.

const NETWORK_FIRST_PATHS = [
  '/index.html',
  '/app.js',
  '/workoutUtils.js',
  '/durationTimer.js',
  '/durationAutoSave.js',
  '/appResume.js',
  '/workoutDraft.js',
  '/restTimer.js',
  '/wakeLock.js',
  '/logList.js',
  '/pwaUpdate.js',
  '/workoutGoals.js',
  '/muscleHeatmap.js',
  '/storageGuard.js',
  '/lazyLoader.js',
  '/exerciseCatalog.js',
  '/exerciseMuscleMap.js',
  '/exerciseStimHeatmap.js',
  '/bodyMap3d.js',
  '/bodyMapLive.js',
  '/workoutCompleteMap.js',
  '/vendor/three.module.min.js',
  '/vendor/GLTFLoader.js',
  '/vendor/BufferGeometryUtils.js',
  '/vendor/anatomy/muscles-body.glb',
  '/vendor/anatomy/KEY_TO_APP.json',
  '/body-map-front.png',
  '/body-map-back.png',
  '/body-map-front-dark.png',
  '/body-map-back-dark.png',
  '/body-mask-front.png',
  '/body-mask-back.png',
  '/cardioTracker.js',
  '/cardioMetrics.js',
  '/userProfile.js',
  '/backupStorage.js',
  '/backupWriter.js',
  '/backupReconnect.js',
  '/backupOnComplete.js',
  '/backupReminder.js',
  '/recommendation.js',
  '/workoutAdvice.js',
  '/homeStatusSummary.js',
  '/homeCoachInsight.js',
  '/aiCoachFallback.js',
  '/aiCoach.js',
  '/dailyMission.js',
  '/exercisePicker.js',
  '/microAnim.js',
  '/celebrateFx.js',
  '/comboFx.js',
  '/hypeFx.js',
  '/muscleGrowthTracker.js',
  '/muscleGrowthDetail.js',
  '/workoutCelebrateVideo.js',
  '/workoutSparkleFinale.js',
  '/youtubeSearchLink.js',
  '/navTabHighlight.js',
  '/heatmapModeTabs.js',
  '/heatmap3dModes.js',
  '/homeBodyMapDetail.js',
  '/appBackStack.js',
  '/prTrendDetail.js',
  '/listQuickActions.js',
  '/cardioListQuickActions.js',
  '/trendChartQuickActions.js',
  '/sw.js',
];

function isNetworkFirstRequest(url) {
  if (url.origin !== self.location.origin) return false;
  const path = url.pathname;
  return NETWORK_FIRST_PATHS.some((p) => path.endsWith(p) || path === p || path.endsWith(p.slice(1)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// 이전 버전 캐시에 이미 받아 둔 축하 영상·포스터는 새 캐시로 옮긴다.
// 단, 현재 CELEBRATE_ASSET_VERSION(?v=)과 맞는 항목만 옮긴다.
// 파일명이 같은 예전 영상(버전 쿼리 없음/다른 버전)은 버려서 업데이트 후 새 영상을 받게 한다.
const CELEBRATE_PATH_RE = /\/assets\/celebrate\/(?:female\/)?[^/]+\.(mp4|jpg)$/;

function isCurrentCelebrateAsset(url) {
  try {
    const u = typeof url === 'string' ? new URL(url) : new URL(url.url || url);
    return CELEBRATE_PATH_RE.test(u.pathname) && u.searchParams.get('v') === CELEBRATE_ASSET_VERSION;
  } catch (e) {
    return false;
  }
}

async function migrateCelebrateEntries(keys) {
  try {
    const next = await caches.open(CACHE_NAME);
    for (const key of keys) {
      if (key === CACHE_NAME) continue;
      const old = await caches.open(key);
      const reqs = await old.keys();
      for (const req of reqs) {
        if (!isCurrentCelebrateAsset(req.url)) continue;
        if (await next.match(req)) continue;
        const res = await old.match(req);
        if (res && res.status === 200) await next.put(req, res);
      }
    }
  } catch (e) { /* 옮기지 못해도 처음 재생 때 다시 받는다 */ }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      await migrateCelebrateEntries(keys);
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    })
  );
  self.clients.claim();
});

// 운동 완료 축하 영상: iOS Safari는 <video>에 Range 요청을 보내므로
// 캐시된 전체 파일에서 잘라 206으로 응답해야 오프라인에서도 재생된다.
function isCelebrateMedia(url) {
  return url.origin === self.location.origin && /\/assets\/celebrate\/(?:female\/)?[^/]+\.mp4$/.test(url.pathname);
}

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m) return null;
  let start;
  let end;
  if (m[1] === '' && m[2] === '') return null;
  if (m[1] === '') {
    const suffix = parseInt(m[2], 10);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = parseInt(m[1], 10);
    end = m[2] === '' ? size - 1 : Math.min(parseInt(m[2], 10), size - 1);
  }
  if (!(start >= 0) || start > end || start >= size) return null;
  return { start, end };
}

async function rangeResponseFrom(response, rangeHeader) {
  const buf = await response.arrayBuffer();
  const size = buf.byteLength;
  const type = response.headers.get('Content-Type') || 'video/mp4';
  if (!rangeHeader) {
    return new Response(buf, {
      status: 200,
      headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' },
    });
  }
  const r = parseRange(rangeHeader, size);
  if (!r) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const chunk = buf.slice(r.start, r.end + 1);
  return new Response(chunk, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': type,
      'Content-Length': String(chunk.byteLength),
      'Content-Range': `bytes ${r.start}-${r.end}/${size}`,
      'Accept-Ranges': 'bytes',
    },
  });
}

async function handleCelebrateMedia(request) {
  const range = request.headers.get('Range');
  const cache = await caches.open(CACHE_NAME);
  // 쿼리(?v=)까지 포함해 찾고, ignoreSearch는 쓰지 않는다.
  // 같은 파일명의 예전 캐시(버전 없음)를 새 URL에 붙여 주면 안 된다.
  const key = request.url.split('#')[0];
  let cached = await cache.match(key);
  if (!cached) {
    try {
      // Range 없이 전체 파일을 받아 캐시해 둔다 (206은 캐시 불가)
      const full = await fetch(key, { credentials: 'same-origin' });
      if (full && full.status === 200) {
        await cache.put(key, full.clone());
        cached = full;
      } else {
        return full;
      }
    } catch (e) {
      return new Response(null, { status: 504 });
    }
  }
  return rangeResponseFrom(cached, range);
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  if (isCelebrateMedia(url)) {
    event.respondWith(handleCelebrateMedia(event.request));
    return;
  }

  if (isNetworkFirstRequest(url)) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (event.request.url.startsWith(self.location.origin)) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => cached);
    })
  );
});
