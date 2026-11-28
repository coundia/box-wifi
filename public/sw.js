// Service worker minimal : rend l'application installable (fenêtre dédiée).
// Il ne met rien en cache : les données viennent toujours de la box en direct.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
