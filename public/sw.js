// Web Note Service Worker (PWA Web Share Target + Web Push Notifications)
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method === 'POST') {
    return;
  }
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let data = {
    title: 'Web Note',
    body: '새 쪽지가 도착했습니다.',
    url: '/notes',
  };

  try {
    const parsed = event.data.json();
    data = {
      title: parsed.title || 'Web Note',
      body: parsed.body || '새 쪽지가 도착했습니다.',
      url: parsed.url || '/notes',
    };
  } catch {
    const text = event.data.text();
    if (text) data.body = text;
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icons/icon.svg',
      badge: '/icons/icon.svg',
      tag: data.url || 'web-note-push',
      renotify: true,
      vibrate: [150, 50, 150],
      data: { url: data.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || '/notes';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.navigate(targetUrl);
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
