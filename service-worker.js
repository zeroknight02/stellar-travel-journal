/* ============================================================================
   service-worker.js · 星轨绘卷 Service Worker
   说明书 23.4：新版本使用独立缓存名、正确清理旧缓存、避免新旧代码混用、
               不得因更新缓存而删除 IndexedDB 业务数据；更新时提示刷新而不是强制刷新。

   发版流程（三处一起 +1）：
     1) index.html 的 <meta name="app-build">
     2) js/database/schema.js 的 APP_BUILD
     3) 本文件的 CACHE 名称
   ============================================================================ */
const CACHE = 'stellar-travel-journal-v64';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/theme.css',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/pages.css',
  './css/responsive.css',
  './js/utils/util.js',
  './js/utils/icons.js',
  './js/database/schema.js',
  './js/database/db.js',
  './js/database/migrations.js',
  './js/database/repositories.js',
  './js/components/ui.js',
  './js/components/map.js',
  './js/components/form.js',
  './js/services/attachments.js',
  './js/services/currency.js',
  './js/services/validation.js',
  './js/services/search.js',
  './js/services/export.js',
  './js/services/backup.js',
  './js/modules/dashboard.js',
  './js/modules/trips.js',
  './js/modules/trip-detail.js',
  './js/modules/trip-summary.js',
  './js/modules/itinerary.js',
  './js/modules/places.js',
  './js/modules/routes.js',
  './js/modules/transport.js',
  './js/modules/accommodations.js',
  './js/modules/bookings.js',
  './js/modules/expenses.js',
  './js/modules/packing.js',
  './js/modules/todos.js',
  './js/modules/diary.js',
  './js/modules/media.js',
  './js/modules/destinations.js',
  './js/modules/guides.js',
  './js/modules/safety.js',
  './js/modules/templates.js',
  './js/modules/statistics.js',
  './js/modules/album.js',
  './js/modules/archive.js',
  './js/modules/search-page.js',
  './js/modules/recycle.js',
  './js/modules/settings.js',
  './js/modules/backup-page.js',
  './js/modules/library.js',
  './js/modules/me.js',
  './js/extras/inspiration.js',
  './js/extras/checkins.js',
  './js/extras/starmap.js',
  './js/extras/journalbook.js',
  './js/extras/memories.js',
  './js/extras/documents.js',
  './js/extras/phrasebook.js',
  './js/extras/ai.js',
  './js/extras/tools.js',
  './js/extras/demo.js',
  './js/router.js',
  './js/app.js',
  './assets/images/brand.jpg',
  './assets/images/earth-bg.jpg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon.ico'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 逐个缓存：单个文件失败不阻断安装，避免一次 404 让整个离线能力失效
    await Promise.all(SHELL.map(url => cache.add(url).catch(err => {
      console.warn('[SW] 预缓存失败：' + url, err);
    })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 跨域请求（汇率 API 等）一律直连，不进缓存
  if (url.origin !== location.origin) return;

  // 版本检查与强制刷新必须走网络
  if (req.cache === 'no-store' || /[?&](nc|v)=/.test(url.search)) {
    e.respondWith(fetch(req));
    return;
  }

  // 同源：缓存优先，回填网络结果；离线导航回退到首页
  e.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const resp = await fetch(req);
      if (resp && resp.status === 200 && resp.type === 'basic') {
        const copy = resp.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return resp;
    } catch (err) {
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      return new Response('离线状态下无法加载这个资源', {
        status: 503,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }
      });
    }
  })());
});
