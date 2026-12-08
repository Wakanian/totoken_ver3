// ととけんクイズ ver.3 - Service Worker
// 完全オフライン（機内モードなど）でも動かすためのキャッシュ管理
//
// 【更新のしかた】index.html を更新したらGitHubに上げるだけでOKです。
//   アプリを開くと裏で新しい版を取得し、次に開いたときに反映されます（版数の書き換え不要）。
//   キャッシュ名の接頭辞は版ごとに分けてあり、他の版（ver.1/2/3…）のキャッシュは消しません。

const PREFIX = 'tokoken-v3-';
const VERSION = PREFIX + '1';
const CORE_CACHE = VERSION + '-core';
const RUNTIME_CACHE = VERSION + '-runtime';

// 起動時に必ずキャッシュしておく「アプリの骨格」
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-72.png',
  './icons/icon-96.png',
  './icons/icon-128.png',
  './icons/icon-144.png',
  './icons/icon-152.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  // 外部CDN（Tailwind／Googleフォント）も初回に保存し、オフラインでもデザインが崩れないようにする
  'https://cdn.tailwindcss.com',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+JP:wght@400;500;700&display=swap',
];

// インストール時：骨格を事前キャッシュ（個別の失敗では全体を止めない）
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CORE_CACHE).then((cache) =>
      Promise.all(
        CORE_ASSETS.map((url) =>
          fetch(url, { mode: url.startsWith('http') ? 'no-cors' : 'same-origin', cache: 'reload' })
            .then((res) => cache.put(url, res))
            .catch(() => {})
        )
      )
    )
  );
});

// 有効化時：この版の古いキャッシュだけ削除（他の版のキャッシュには触れない）
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(PREFIX) && k !== CORE_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// 自分のサイト内のファイル：キャッシュを即表示しつつ、裏で最新版を取得して次回に反映
async function staleWhileRevalidate(event) {
  const req = event.request;
  const cache = await caches.open(CORE_CACHE);
  const cached = await cache.match(req, { ignoreSearch: true });
  const network = fetch(req.url, { cache: 'no-cache' })
    .then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const res = await network;
  if (res) return res;
  if (req.mode === 'navigate') {
    const fallback = await cache.match('./index.html');
    if (fallback) return fallback;
  }
  return Response.error();
}

// 外部CDN（Tailwind／フォント）：キャッシュ優先、なければ取得して保存
async function cacheFirst(event) {
  const req = event.request;
  const cached = await caches.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    const copy = res.clone();
    caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy)).catch(() => {});
    return res;
  } catch (e) {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const sameOrigin = new URL(req.url).origin === self.location.origin;
  event.respondWith(sameOrigin ? staleWhileRevalidate(event) : cacheFirst(event));
});
