// Chargement des données. Le site ne lit que ses propres fichiers : jamais CelesTrak ni GCAT en direct.
export let meta = null;
const gardes = new Map();

async function lire(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} : ${r.status}`);
  return r.json();
}

export async function chargerMeta() {
  meta = await lire('donnees/meta.json');
  meta.epoqueMs = Date.parse(meta.epoque);
  return meta;
}

// Chaque fichier n'est demandé qu'une fois. ?v= change à chaque mise à jour, ce qui permet de tout garder en cache.
export function charger(nom) {
  if (!gardes.has(nom)) {
    const p = lire(`donnees/${nom}.json?v=${meta.construit}`);
    p.catch(() => gardes.delete(nom));
    gardes.set(nom, p);
  }
  return gardes.get(nom);
}

export async function fiche(id) {
  return (await charger(`fiches/${Math.floor(id / meta.par_fichier)}`))[id] ?? null;
}

// --- fil de calcul ---
const ouvrier = new Worker(new URL('./calcul.js', import.meta.url), { type: 'module' });
const attentes = new Map();
let numero = 0;
ouvrier.onmessage = ({ data }) => {
  const a = attentes.get(data.n);
  attentes.delete(data.n);
  if (data.erreur) a.non(new Error(data.erreur)); else a.oui(data.reponse);
};
ouvrier.onerror = (e) => { for (const a of attentes.values()) a.non(new Error(e.message || 'calcul impossible')); attentes.clear(); };

export function calculer(quoi, infos = {}, transferts = []) {
  return new Promise((oui, non) => {
    attentes.set(++numero, { oui, non });
    ouvrier.postMessage({ n: numero, quoi, ...infos }, transferts);
  });
}

const COLONNES = ['id', 'ep', 'n', 'e', 'i', 'raan', 'argp', 'm', 'bstar'];
const prets = new Map();
export function preparerCalcul(nom) {
  if (!prets.has(nom)) {
    prets.set(nom, charger(nom).then(async (d) => {
      await calculer('charger', { nom, d: Object.fromEntries(COLONNES.map((c) => [c, d[c]])), epoque: meta.epoqueMs });
      return d;
    }));
    prets.get(nom).catch(() => prets.delete(nom));
  }
  return prets.get(nom);
}

// Type d'orbite, d'après le nombre de tours par jour et l'excentricité.
export const ORBITES = ['basse (moins de 2 000 km)', 'moyenne', 'géostationnaire ou voisine', 'très allongée'];
export function typeOrbite(n, e) {
  const a = Math.cbrt(398600.4418 / (n * 2 * Math.PI / 86400) ** 2);
  if (e > 0.25) return 3;
  if (a * (1 + e) - 6378 < 2000) return 0;
  return n > 0.9 && n < 1.1 ? 2 : 1;
}
