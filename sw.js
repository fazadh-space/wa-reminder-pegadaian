/* Service Worker - Pegadaian WA Reminder & Konverter PDF */
const CACHE_NAME = 'pegadaian-wa-pwa-v6';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './assets/css/app.css?v=6',
  './assets/fonts/inter-latin-400-normal.woff2',
  './assets/fonts/inter-latin-500-normal.woff2',
  './assets/fonts/inter-latin-600-normal.woff2',
  './assets/fonts/inter-latin-700-normal.woff2',
  './assets/vendor/pdf.min.js',
  './assets/vendor/pdf.worker.min.js',
  './assets/vendor/xlsx.full.min.js'
];
// Semua library sudah lokal. Satu-satunya CDN tersisa adalah cadangan SheetJS,
// dipakai hanya jika assets/vendor/xlsx.full.min.js belum diunggah.
const TRUSTED_CDN_HOSTS = [
  'cdn.sheetjs.com'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // Simpan aset satu per satu: satu aset gagal tidak membatalkan yang lain,
      // tetapi kegagalannya tetap tercatat di console.
      return Promise.all(
        CORE_ASSETS.map((url) =>
          cache.add(url).catch((err) => console.warn('[SW] Gagal cache:', url, err))
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const reqUrl = new URL(event.request.url);
  if (reqUrl.protocol !== 'http:' && reqUrl.protocol !== 'https:') return;

  // Navigasi halaman HTML: Network-first dengan fallback cache offline
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResp) => {
          // Hanya simpan respons sukses dari halaman aplikasi sendiri, agar halaman 404,
          // error server, atau halaman login Wi-Fi publik tidak menimpa cache offline.
          const isAppPage = reqUrl.origin === self.location.origin &&
            (reqUrl.pathname.endsWith('/') || reqUrl.pathname.endsWith('/index.html'));
          if (networkResp.ok && !networkResp.redirected && isAppPage) {
            const copy = networkResp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return networkResp;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Aset statis & library CDN: Cache-first dengan pembaruan latar belakang
  event.respondWith(
    caches.match(event.request).then((cachedResp) => {
      const fetchPromise = fetch(event.request)
        .then((networkResp) => {
          // Respons opaque (tanpa CORS) tidak bisa diperiksa statusnya, jadi hanya disimpan
          // bila berasal dari CDN library yang memang dipakai aplikasi (agar tetap jalan offline).
          const isTrustedCdn = TRUSTED_CDN_HOSTS.includes(reqUrl.hostname);
          const isOkResp = networkResp && networkResp.status === 200;
          const isTrustedOpaque = networkResp && networkResp.type === 'opaque' && isTrustedCdn;
          if (isOkResp || isTrustedOpaque) {
            const copy = networkResp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return networkResp;
        })
        .catch(() => cachedResp);

      return cachedResp || fetchPromise;
    })
  );
});
