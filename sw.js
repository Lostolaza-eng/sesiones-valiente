// Guarda la app en el celular para que abra sin conexión.
// Al publicar cambios hay que subir el número de VERSION para que lleguen a los celulares.
const VERSION = 'sesiones-8';
const ARCHIVOS = ['./', 'index.html', 'estilos.css', 'app.js', 'logica.js', 'exportar.js', 'config.js',
  'manifest.webmanifest', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png',
  'fuentes/Manrope-Medium.ttf', 'fuentes/Manrope-Bold.ttf', 'fuentes/Fraunces-SemiBold.ttf'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((claves) => Promise.all(claves.filter((k) => k.startsWith('sesiones-') && k !== VERSION)
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: VERSION }).then((r) => r || fetch(e.request)));
});

// Recordatorio de los viernes (lo envía servidor/Codigo.gs).
self.addEventListener('push', (e) => {
  e.waitUntil(self.registration.showNotification('Sesiones de la semana', {
    body: 'Recordatorio: enviar a la fundación las sesiones de esta semana.',
    icon: 'iconos/icono-192.png',
    tag: 'recordatorio',
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((ventanas) => {
    if (!ventanas.length) return self.clients.openWindow('./#sesiones');
    ventanas[0].postMessage('sesiones');
    return ventanas[0].focus();
  }));
});
