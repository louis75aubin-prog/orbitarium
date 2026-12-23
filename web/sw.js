// Cache du site : il s'ouvre même sans connexion, avec les dernières orbites reçues.
const COQUE = 'orbitarium-coque-1', DONNEES = 'orbitarium-donnees-1';
const FICHIERS = ['./', 'style.css', 'manifest.webmanifest', 'js/main.js', 'js/globe.js', 'js/donnees.js', 'js/outils.js', 'js/horloge.js', 'js/feuille.js', 'js/direct.js', 'js/fiche.js', 'js/recherche.js', 'js/bases.js', 'js/temps.js', 'js/ciel.js', 'js/croisements.js', 'js/rappel.js', 'js/calcul.js',
  'vendor/three.js', 'vendor/satellite.js', 'images/terre-jour-petit.webp', 'images/terre-jour.webp', 'images/terre-nuit.webp', 'images/icone.svg'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(COQUE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((noms) => Promise.all(noms.filter((n) => n.startsWith('orbitarium-') && n !== COQUE && n !== DONNEES).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

async function reseauDabord(requete, nom) {
  const cache = await caches.open(nom);
  try {
    const r = await fetch(requete);
    if (r.ok) await cache.put(requete, r.clone());
    return r;
  } catch (erreur) {
    const r = await cache.match(requete, { ignoreSearch: requete.mode === 'navigate' }) ?? (requete.mode === 'navigate' ? await cache.match('./') : null);
    if (r) return r;
    throw erreur;
  }
}
// Un fichier de données porte la date de sa fabrication (?v=) : s'il est en cache, il est bon. L'ancienne version est jetée.
async function cacheDabord(requete) {
  const cache = await caches.open(DONNEES), deja = await cache.match(requete);
  if (deja) return deja;
  const r = await fetch(requete);
  if (r.ok) {
    await cache.delete(requete, { ignoreSearch: true });
    await cache.put(requete, r.clone());
  }
  return r;
}

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(u.pathname.includes('/donnees/') && u.search ? cacheDabord(e.request) : reseauDabord(e.request, u.pathname.includes('/donnees/') ? DONNEES : COQUE));
});
