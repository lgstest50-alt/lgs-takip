/* ==========================================================================
   LGS Gelişim Takip — service worker (PWA)
   Strateji:
     - HTML (navigation): network-first, çevrimdışıysa önbellek
     - config.js        : network-first (kurulum sırasında güncel kalmalı)
     - diğer aynı-köken : stale-while-revalidate
     - Supabase / CDN   : dokunulmaz (tarayıcı kendi kurallarıyla yönetir)
   ========================================================================== */

var CACHE = 'lgs-takip-v3';

var SHELL = [
  './',
  './index.html',
  './panel.html',
  './student-detail.html',
  './rapor.html',
  './karsilastirma.html',
  './sifre-yenile.html',
  './manifest.json',
  './assets/style.css',
  './assets/core.js',
  './assets/charts.js',
  './assets/login.js',
  './assets/panel.js',
  './assets/student.js',
  './assets/report.js',
  './assets/karsilastirma.js',
  './assets/sifre-yenile.js',
  './assets/pdf.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) {
        return Promise.all(SHELL.map(function (url) {
          return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return null; });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) {
          return key === CACHE ? null : caches.delete(key);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase / CDN

  // HTML ve JS: her zaman ağdan (çevrimdışıysa önbellek) → güncellemeler anında görünür
  if (request.mode === 'navigate' || url.pathname.endsWith('.html') ||
      url.pathname === '/' || url.pathname.endsWith('.js')) {
    event.respondWith(networkFirst(request, url.pathname.endsWith('.js') ? null : './index.html'));
    return;
  }

  if (url.pathname.endsWith('/assets/config.js')) {
    event.respondWith(networkFirst(request, null));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});

function networkFirst(request, fallbackUrl) {
  return fetch(request)
    .then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
      }
      return response;
    })
    .catch(function () {
      return caches.match(request).then(function (cached) {
        if (cached) return cached;
        if (fallbackUrl) return caches.match(fallbackUrl);
        return Response.error();
      });
    });
}

function staleWhileRevalidate(request) {
  return caches.match(request).then(function (cached) {
    var network = fetch(request).then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
      }
      return response;
    }).catch(function () { return cached; });

    return cached || network;
  });
}
