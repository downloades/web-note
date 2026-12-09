// Web Note minimal Service Worker for PWA & Web Share Target support
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Pass through all requests directly to network
  if (event.request.method === 'POST') {
    return;
  }
});
