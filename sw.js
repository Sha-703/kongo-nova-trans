/* Kongo Nova Trans — Service Worker
   Le réseau d'abord pour avoir toujours la dernière version de l'application ;
   le cache prend le relais quand l'appareil est hors-ligne.
   Les appels à Supabase ne sont jamais mis en cache (données sensibles/temps réel). */

const VERSION = 'kongo-nova-trans-v12';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './vendor/supabase.js',
  './js/app.js',
  './js/config.js',
  './js/db.js',
  './js/ui.js',
  './js/auth.js',
  './js/owner.js',
  './js/depositor.js',
  './js/superadmin.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request, fallbackKey) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetch(request);
    if (response && response.status === 200 && response.type === 'basic') {
      cache.put(fallbackKey || request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(fallbackKey || request);
    if (cached) return cached;
    if (fallbackKey && fallbackKey !== './index.html') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations : réseau d'abord, index.html en secours.
  if (request.mode === 'navigate') {
    event.respondWith(
      networkFirst(request, './index.html').catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Assets : réseau d'abord (mise à jour immédiate), cache en secours.
  event.respondWith(networkFirst(request));
});
