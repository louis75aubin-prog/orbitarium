// Cache du site : il s'ouvre même sans connexion, avec les dernières orbites reçues.
const COQUE = 'orbitarium-coque-4', DONNEES = 'orbitarium-donnees-1';
const FICHIERS = ['./', 'style.css', 'passage.css', 'manifest.webmanifest', 'js/passage.js', 'js/main.js', 'js/globe.js', 'js/donnees.js', 'js/outils.js', 'js/horloge.js', 'js/feuille.js', 'js/direct.js', 'js/fiche.js', 'js/recherche.js', 'js/bases.js', 'js/temps.js', 'js/ciel.js', 'js/croisements.js', 'js/tirs.js', 'js/decollages.js', 'js/rappel.js', 'js/modeciel.js', 'js/visee.js', 'js/magnetisme.js', 'js/astres.js', 'js/etoiles.js', 'js/scene.js', 'js/guide.js', 'js/camera.js', 'js/mesure.js', 'js/calcul.js',
  'vendor/three.js', 'vendor/satellite.js', 'images/terre-jour-petit.webp', 'images/terre-jour.webp', 'images/terre-nuit.webp', 'images/icone.svg'];
const FRAIS_MS = 9 * 60000, DATE = 'prepare-le'; // GitHub Pages dit lui-même de garder ses fichiers 10 minutes

self.addEventListener('install', (e) => { e.waitUntil(caches.open(COQUE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((noms) => Promise.all(noms.filter((n) => n.startsWith('orbitarium-') && n !== COQUE && n !== DONNEES).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

// --- Panoptès demande de préparer Orbitarium, pour passer de l'un à l'autre en moins d'une seconde ---
const prepareLe = async () => Number(await (await (await caches.open(COQUE)).match(DATE))?.text() ?? 0);
const estFrais = async () => Date.now() - await prepareLe() < FRAIS_MS;
async function preparer() {
  if (await estFrais()) return;
  const lire = async (url) => { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${url} : ${r.status}`); return [url, r]; };
  // Tout ou rien : des fichiers de deux versions différentes ne marcheraient pas ensemble.
  const [recus, infos] = await Promise.all([Promise.all(FICHIERS.map(lire)), lire('donnees/meta.json')]);
  const { version } = await infos[1].clone().json();
  await Promise.all(['actifs', 'bases'].map((nom) => cacheDabord(new Request(`donnees/${nom}.json?v=${version}`))));
  const coque = await caches.open(COQUE);
  await Promise.all([...recus.map(([url, r]) => coque.put(url, r)), (await caches.open(DONNEES)).put(...infos)]);
  await coque.put(DATE, new Response(String(Date.now())));
}
self.addEventListener('message', (e) => { if (e.data === 'preparer') e.waitUntil(preparer().catch(() => {})); });

async function reseauDabord(requete, nom) {
  const cache = await caches.open(nom);
  if (await estFrais()) { const r = await cache.match(requete, { ignoreSearch: requete.mode === 'navigate' }); if (r) return r; } // vient d'être vérifié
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
  // Seulement les fichiers d'Orbitarium : Panoptès, à la même adresse, a son propre cache.
  if (e.request.method !== 'GET' || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(u.pathname.includes('/donnees/') && u.search ? cacheDabord(e.request) : reseauDabord(e.request, u.pathname.includes('/donnees/') ? DONNEES : COQUE));
});
