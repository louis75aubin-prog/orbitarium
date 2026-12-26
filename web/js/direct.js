// Onglet « En direct » : combien de satellites, à quoi ils servent, et les filtres.
import { h, nombre, pluriel } from './outils.js';
import { meta, typeOrbite, ORBITES } from './donnees.js';
import { entree, source } from './decollages.js';

export const filtres = { roles: new Set(), constel: -1, pays: -1, orbite: -1, base: -1, autres: false };
export const sansFiltre = () => !filtres.roles.size && filtres.constel < 0 && filtres.pays < 0 && filtres.orbite < 0 && filtres.base < 0;
export function effacer() { filtres.roles.clear(); filtres.constel = filtres.pays = filtres.orbite = filtres.base = -1; }

const orbites = new Map();
function orbitesDe(d) {
  if (!orbites.has(d)) orbites.set(d, Uint8Array.from(d.n, (n, k) => typeOrbite(n, d.e[k])));
  return orbites.get(d);
}
// Renvoie 1 pour chaque objet à montrer. Les débris n'ont pas de rôle : un filtre de rôle les cache.
export function trier(d, sortie, sansRole) {
  const o = orbitesDe(d), { roles, constel, pays, orbite, base } = filtres;
  let n = 0;
  for (let k = 0; k < d.id.length; k++) {
    const ok = (constel < 0 || d.constel[k] === constel) && (pays < 0 || d.pays[k] === pays) && (orbite < 0 || o[k] === orbite) && (base < 0 || d.base[k] === base)
      && (sansRole || !roles.size || (d.type[k] === 0 && roles.has(d.role[k])));
    if (sortie) sortie[k] = ok ? 1 : 0;
    n += ok;
  }
  return n;
}

function choix(titre, valeur, options, changer) {
  const s = h('select', { onchange: (e) => changer(Number(e.target.value)) }, h('option', { value: -1 }, titre.startsWith('Pays') ? 'Tous' : 'Toutes'), options.map(([v, nom, n]) => h('option', { value: v }, n === undefined ? nom : `${nom} (${nombre(n)})`)));
  s.value = String(valeur);
  return h('label', { class: 'choix' }, titre, s);
}
const compter = (col, noms, vide) => {
  const c = new Map();
  for (const v of col) if (v >= 0 && (vide || v)) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1]).map(([v, n]) => [v, noms[v], n]);
};

let listes = null;
export function vueDirect(app) {
  const d = app.actifs, change = () => { app.filtrer(); app.redessinerVue(true); };
  listes ??= { constel: compter(d.constel, meta.constellations), pays: compter(d.pays, meta.pays, true), orbite: compter(orbitesDe(d), ORBITES, true) };
  const vis = new Uint8Array(d.id.length), n = trier(d, vis), parRole = new Array(9).fill(0), vus = new Uint8Array(d.id.length);
  trier(d, vus, true);
  vus.forEach((v, k) => { if (v) parRole[d.role[k]]++; });
  const tout = sansFiltre(), age = (Date.now() / 1000 - meta.pris['celestrak/gp-active.csv']) / 3600;
  const releve = age < 1.5 ? 'il y a moins d’une heure et demie' : age < 48 ? `il y a ${Math.round(age)} heures` : `il y a ${Math.round(age / 24)} jours`;
  const roles = [1, 2, 3, 4, 5, 6, 7, 8, 0].map((r) => h('button', { type: 'button', class: 'ligne', 'aria-pressed': String(filtres.roles.has(r)), onclick: () => { if (!filtres.roles.delete(r)) filtres.roles.add(r); change(); } },
    h('span', { class: `point r${r}` }), h('span', { class: 'nom' }, meta.roles[r]), h('span', { class: 'val' }, nombre(parRole[r]))));
  return h('div', {},
    h('h1', {}, tout ? `${nombre(n)} satellites actifs` : `${nombre(n)} sur ${nombre(d.id.length)} satellites actifs`),
    h('p', { class: 'sous' }, `Orbites relevées ${releve}, positions calculées sur ton appareil.`),
    age > 72 && h('p', { class: 'alerte' }, 'Les orbites datent de plus de trois jours : les positions des satellites bas peuvent être décalées de plusieurs dizaines de kilomètres, parfois plus.'),
    !tout && h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton', onclick: () => { effacer(); change(); } }, 'Tout remontrer')),
    entree(app),
    h('h2', {}, 'À quoi ils servent'),
    h('div', { class: `groupe roles${filtres.roles.size ? ' actif' : ''}` }, roles),
    h('p', { class: 'note' }, 'Touche un rôle pour ne voir que lui. « Inconnu » : ni CelesTrak ni GCAT ne disent à quoi sert le satellite.'),
    h('h2', {}, 'Filtres'),
    h('div', { class: 'groupe' },
      choix('Constellation', filtres.constel, listes.constel, (v) => { filtres.constel = v; change(); }),
      choix('Pays', filtres.pays, listes.pays, (v) => { filtres.pays = v; change(); }),
      choix('Orbite', filtres.orbite, listes.orbite, (v) => { filtres.orbite = v; change(); }),
      h('label', { class: 'choix' }, 'Satellites morts et débris', h('input', { type: 'checkbox', role: 'switch', class: 'inter', checked: filtres.autres, onchange: (e) => { filtres.autres = e.target.checked; app.filtrer(); app.redessinerVue(true); } }))),
    filtres.autres && h('p', { class: 'note' }, app.autres ? `${pluriel(trier(app.autres), 'objet affiché', 'objets affichés')} en plus : satellites éteints dans la couleur de leur rôle, étages de fusée et débris en gris.` : 'Chargement…'),
    h('h2', {}, 'D’où viennent ces données'),
    h('ul', { class: 'sources' },
      h('li', {}, 'Orbites, dates et état des satellites : ', h('a', { href: 'https://celestrak.org', target: '_blank', rel: 'noopener noreferrer' }, 'CelesTrak'), ', relevé du ', new Date(meta.pris['celestrak/gp-active.csv'] * 1000).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }), '.'),
      h('li', {}, 'Fusées, bases, missions et histoire : data from ', h('a', { href: 'https://planet4589.org/space/gcat', target: '_blank', rel: 'noopener noreferrer' }, 'GCAT (J. McDowell, planet4589.org/space/gcat)'), ', licence CC-BY 4.0, traduit et regroupé ici, version du ', meta.maj_gcat, '.'),
      h('li', {}, 'Prochains décollages et derniers tirs : ', source(), '. Données libres d’usage, sans garantie d’exactitude.'),
      h('li', {}, `Sur ${nombre(meta.compte.en_orbite)} objets recensés autour de la Terre, ${nombre(meta.compte.en_orbite_sans_position)} n’ont pas de position dans les listes utilisées : ils ne sont pas sur le globe.`),
      h('li', {}, 'Images de la Terre : NASA Blue Marble (juin 2004) et Black Marble (2016).')));
}
