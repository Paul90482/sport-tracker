// Neue Dateien der App hier eintragen, sonst fehlen sie ohne Internet.
const DATEIEN = ['./', 'style.css', 'app.js', 'rechnen.js', 'plan.js', 'speicher.js', 'manifest.webmanifest', 'icon.png'].map(d => new URL(d, location).href);

addEventListener('install', ev => ev.waitUntil(caches.open('app').then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' }))))));

// Erst das Netz, damit neue Versionen sofort ankommen, sonst die Kopie.
// shortcut: jede Datei einzeln, bei wackligem Netz können sich alte und neue mischen, bei Problemen Cache pro Version.
addEventListener('fetch', ev => {
  const url = ev.request.url.split('#')[0];
  if (ev.request.method !== 'GET' || !DATEIEN.includes(url)) return;
  ev.respondWith((async () => {
    const cache = await caches.open('app');
    try {
      const antwort = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(3000) });
      if (!antwort.ok) throw new Error(`${url}: ${antwort.status}`);
      await cache.put(url, antwort.clone());
      return antwort;
    } catch (fehler) {
      return await cache.match(url) ?? Promise.reject(fehler);
    }
  })());
});
