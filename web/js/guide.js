// « Guide-moi » : quel passage aller voir, où regarder, et de combien tourner. Que du calcul, testé dans tests/modeciel.test.mjs.
import { difference } from './visee.js';

const HAUT = 30; // degrés : plus bas, un immeuble ou un arbre cache souvent le passage

// Le prochain passage qui vaut le coup : une station, ou un objet qui monte assez haut. Sinon, le premier venu.
export function choisirPassage(liste, ms, { saufs = [], stations = {} } = {}) {
  const reste = liste.filter((p) => p.fin.t > ms + 15000 && !saufs.includes(p));
  return reste.find((p) => stations[p.id] || p.haut.haut >= HAUT) ?? reste[0] ?? null;
}
// Où est-il sur son chemin ? Avant le passage : là où il va apparaître. Après : là où il a disparu.
export function surTrajet(trajet, ms) {
  if (ms <= trajet[0].t) return trajet[0];
  const k = trajet.findIndex((p) => p.t >= ms);
  if (k < 0) return trajet.at(-1);
  const a = trajet[k - 1], b = trajet[k], part = (ms - a.t) / (b.t - a.t);
  return { t: ms, haut: a.haut + (b.haut - a.haut) * part, az: a.az + difference(b.az, a.az) * part };
}
// Le geste à faire, en mots. Sous 5°, on n'en parle plus.
export function geste(etat, cible) {
  const t = etat.az === null ? 0 : difference(cible.az, etat.az), h = cible.haut - etat.haut, arrondi = (x) => Math.max(5, Math.round(Math.abs(x) / 5) * 5);
  const mots = [Math.abs(t) > 5 && `tourne de ${arrondi(t)}° à ${t > 0 ? 'droite' : 'gauche'}`, Math.abs(h) > 5 && `${h > 0 ? 'lève' : 'baisse'} de ${arrondi(h)}°`].filter(Boolean).join(', puis ');
  return mots ? mots[0].toUpperCase() + mots.slice(1) : '';
}
