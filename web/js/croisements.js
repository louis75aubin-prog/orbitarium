// Onglet « Croisements » : les passages rapprochés calculés chaque jour par outils/rapprochements.py, et la scène 3D de chacun.
import { h, nombre, pluriel, heure, jourRelatif, moinsDeMouvement } from './outils.js';
import { meta, charger, calculer } from './donnees.js';
import { entete } from './feuille.js';

const COURT = 20; // passages montrés avant « Voir les suivants »
const COLONNES = ['ep', 'n', 'e', 'i', 'raan', 'argp', 'm', 'bstar'];
let tri = 'proches', montres = COURT, liste = null, donnees = null;

export const direDistance = (km) => (km < 0.995 ? `${nombre(Math.max(10, Math.round(km * 100) * 10))} m` : `${nombre(km, km < 10 ? 1 : 0)} km`);
// « 2 j 4 h », « 5 h 07 min », « 12 min 08 s » : deux unités suffisent.
export function compte(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), j = Math.floor(s / 86400), hh = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60, deux = (x) => String(x).padStart(2, '0');
  if (j) return `${j} j ${hh} h`;
  if (hh) return `${hh} h ${deux(m)} min`;
  return m ? `${m} min ${deux(s % 60)} s` : `${s} s`;
}

async function lire() {
  const d = donnees = await charger('croisements');
  liste ??= d.t.map((t, k) => ({ k, ms: d.debut + t, km: d.km[k], vitesse: d.vitesse[k], alt: d.alt[k], a: d.a[k], b: d.b[k] }));
  return d;
}
const nomDe = (k) => donnees.sats.nom[k];
const aVenir = () => liste.filter((p) => p.ms > Date.now());
const ALERTE = 'Les orbites publiques peuvent se tromper de plusieurs kilomètres. La vraie distance peut donc être bien plus grande, ou plus petite, que celle affichée.';

function ligne(app, p) { // « Samedi » suffit, sans la date : la liste ne dépasse pas trois jours
  return h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirCroisement(p) },
    h('span', { class: 'nom' }, `${nomDe(p.a)} et ${nomDe(p.b)}`, h('small', {}, `${jourRelatif(p.ms).split(' ')[0]} à ${heure(p.ms)}, dans `, h('span', { 'data-ms': p.ms }, compte(p.ms - Date.now())))),
    h('span', { class: 'val' }, direDistance(p.km)));
}

export async function vueCroisements(app) {
  let d;
  try { d = await lire(); } catch { return h('div', {}, h('h1', {}, 'Passages rapprochés'), h('p', { class: 'note' }, 'La liste n’a pas pu être chargée. Vérifie ta connexion, puis réessaie.')); }
  const suite = aVenir(), age = (Date.now() - d.debut) / 3600000, fin = d.debut + d.heures * 3600000;
  if (!suite.length) return h('div', {}, h('h1', {}, 'Passages rapprochés'), h('p', { class: 'alerte' }, `Le dernier calcul date du ${new Date(d.debut).toLocaleDateString('fr-FR', { dateStyle: 'long' })} : tous ses passages sont finis. Le prochain calcul est automatique.`));
  const prochain = suite[0], rangee = tri === 'proches' ? [...suite].sort((x, y) => x.km - y.km) : suite;
  const choix = (nom, texte) => h('button', { type: 'button', 'aria-pressed': String(tri === nom), onclick: () => { tri = nom; montres = COURT; app.redessinerVue(true); } }, texte);
  return h('div', {},
    h('h1', {}, pluriel(suite.length, 'passage rapproché', 'passages rapprochés')),
    h('p', { class: 'sous' }, `Entre satellites actifs, à moins de ${nombre(d.seuil)} km l’un de l’autre, d’ici ${jourRelatif(fin).toLowerCase()} à ${heure(fin)}.`),
    h('p', { class: 'alerte' }, `Ce n’est pas une alerte. ${ALERTE}`),
    h('h2', {}, 'Le prochain'),
    h('p', { class: 'rebours', role: 'timer', 'data-ms': prochain.ms, 'data-prochain': '' }, compte(prochain.ms - Date.now())),
    h('p', { class: 'sous' }, `${nomDe(prochain.a)} et ${nomDe(prochain.b)}, ${direDistance(prochain.km)} au plus près, à ${heure(prochain.ms, true)}.`),
    h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton fort', onclick: () => app.ouvrirCroisement(prochain) }, 'Voir la scène en 3D')),
    h('h2', {}, 'Tous les passages'),
    h('div', { class: 'segments', role: 'group', 'aria-label': 'Ordre de la liste' }, choix('proches', 'Les plus proches'), choix('heure', 'Les prochains')),
    h('div', { class: 'groupe' }, rangee.slice(0, montres).map((p) => ligne(app, p))),
    rangee.length > montres && h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton', onclick: () => { montres += 50; app.redessinerVue(true); } }, `Voir ${pluriel(Math.min(50, rangee.length - montres), 'passage')} de plus`)),
    h('h2', {}, 'Ce qui n’est pas montré'),
    h('ul', { class: 'sources' },
      h('li', {}, `${pluriel(d.compte.starlink, 'passage')} entre deux Starlink : SpaceX les pilote ensemble et les écarte si besoin.`),
      h('li', {}, `${pluriel(d.compte.ensemble, 'paire')} de satellites qui voyagent ensemble : amarrés, comme les modules de la Station spatiale, en formation, ou qui se suivent de près sur la même orbite.`),
      h('li', {}, 'Les satellites éteints et les débris : la liste compare seulement les satellites actifs entre eux.')),
    h('h2', {}, 'Comment c’est calculé'),
    h('ul', { class: 'sources' },
      h('li', {}, `Un ordinateur de GitHub compare les ${nombre(d.compte.actifs)} satellites actifs une fois par jour. Dernier calcul il y a ${age < 1 ? 'moins d’une heure' : pluriel(Math.round(age), 'heure')}, en ${d.compte.duree < 90 ? pluriel(d.compte.duree, 'seconde') : pluriel(Math.round(d.compte.duree / 60), 'minute')}.`),
      h('li', {}, 'Orbites : ', h('a', { href: 'https://celestrak.org', target: '_blank', rel: 'noopener noreferrer' }, 'CelesTrak'), `, relevé du ${new Date(d.orbites * 1000).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}. Plus un passage est loin dans le temps, moins sa distance est sûre.`),
      h('li', {}, 'Un satellite peut changer de route entre-temps : ce calcul ne le sait pas.'),
      h('li', {}, 'Vérifié le 23 décembre 2026 avec ', h('a', { href: 'https://celestrak.org/SOCRATES/', target: '_blank', rel: 'noopener noreferrer' }, 'SOCRATES'), ', le service de CelesTrak : à partir des mêmes orbites, les 1 453 passages comparés sont tous retrouvés. Mais avec des orbites plus récentes de quelques heures, seuls 215 des 470 passages qu’il annonçait à moins de 1 km y étaient encore.')));
}

// Chaque seconde : les comptes à rebours. Quand le prochain passage a eu lieu, la liste avance.
export function rafraichirCroisements(app) {
  let fini = false;
  for (const e of document.querySelectorAll('#contenu [data-ms]')) {
    const reste = Number(e.dataset.ms) - Date.now();
    e.textContent = compte(reste);
    if (reste <= 0 && e.dataset.prochain !== undefined) fini = true;
  }
  if (fini && !app.croisement) app.redessinerVue(true);
}

// --- la scène ---
const PAUSE = 1.6, ALLER = 7, RETOUR = 5; // secondes de film : avant, au plus près, après
// Le curseur va de -1 à 1. Le temps se resserre au milieu, comme les instants calculés par calcul.js.
function instant(c, s) {
  const fin = Math.max(c.km / c.vitesse, 0.01) / 2, portee = c.t.at(-1);
  return Math.sign(s) * fin * ((portee / fin + 1) ** Math.abs(s) - 1);
}
export async function preparerCroisement(p) {
  await lire();
  const s = donnees.sats, orbite = (k) => ({ id: s.id[k], ...Object.fromEntries(COLONNES.map((c) => [c, s[c][k]])) });
  const c = await calculer('croisement', { a: orbite(p.a), b: orbite(p.b), epoque: Date.parse(donnees.epoque), ms: p.ms });
  if (!c) throw new Error('passage introuvable');
  return { ...c, p, ids: [s.id[p.a], s.id[p.b]], noms: [nomDe(p.a), nomDe(p.b)], s: moinsDeMouvement.matches ? 0 : -1, film: moinsDeMouvement.matches ? null : 0 };
}
// Avance le film. Renvoie l'heure que la scène doit montrer.
export function avancerScene(app, dt) {
  const c = app.croisement;
  if (c.film !== null) {
    c.film += dt;
    const f = c.film, doux = (x) => x * x * (3 - 2 * x);
    c.s = f < ALLER ? -1 + doux(f / ALLER) : f < ALLER + PAUSE ? 0 : Math.min(1, doux((f - ALLER - PAUSE) / RETOUR));
    if (f >= ALLER + PAUSE + RETOUR) { c.film = null; c.s = 1; }
    ecrireScene(c);
  }
  c.secondes = instant(c, c.s);
  app.globe.avancerScene(c.secondes);
  return c.ms + c.secondes * 1000;
}
function ecart(c) { // distance entre les deux satellites à l'instant montré
  let k = 0;
  while (k < c.t.length - 2 && c.t[k + 1] < c.secondes) k++;
  const f = Math.max(0, Math.min(1, (c.secondes - c.t[k]) / (c.t[k + 1] - c.t[k]))), o = (c.decalage + k) * 3;
  return Math.hypot(...[0, 1, 2].map((i) => { const d = (j) => c.b[o + j + i] - c.a[o + j + i]; return d(0) + (d(3) - d(0)) * f; }));
}
function ecrireScene(c) {
  const e = document.getElementById('s-ecart');
  if (!e) return;
  c.secondes = instant(c, c.s);
  const s = Math.abs(c.secondes), pres = c.s === 0;
  e.textContent = direDistance(pres ? c.km : ecart(c));
  document.getElementById('s-temps').textContent = pres ? 'au plus près' : `${nombre(s, s < 1 ? 2 : s < 20 ? 1 : 0)} s ${c.s < 0 ? 'avant' : 'après'}`;
  const curseur = document.getElementById('s-curseur');
  curseur.value = Math.round(c.s * 1000);
  curseur.setAttribute('aria-valuetext', `${document.getElementById('s-temps').textContent}, écart ${e.textContent}`);
  document.getElementById('s-lire').textContent = c.film === null ? 'Rejouer' : 'Pause';
}
export function vueCroisement(app, fermer) {
  const c = app.croisement, p = c.p, age = (k) => (p.ms - Date.parse(donnees.epoque)) / 86400000 - donnees.sats.ep[k];
  const vue = h('div', {},
    entete(h('h1', {}, `${c.noms[0]} et ${c.noms[1]}`), h('p', { class: 'sous' }, `${jourRelatif(p.ms)} à ${heure(p.ms, true)}`, p.ms > Date.now() ? [', dans ', h('span', { 'data-ms': p.ms }, compte(p.ms - Date.now()))] : ' : c’est passé'), fermer, 'Revenir à la liste'),
    h('div', { class: 'mesures' },
      h('div', {}, h('span', {}, 'Écart'), h('strong', { id: 's-ecart' }, '…')), h('div', {}, h('span', {}, 'Instant'), h('strong', { id: 's-temps' }, '…')),
      h('div', {}, h('span', {}, 'Vitesse relative'), h('strong', {}, `${nombre(p.vitesse, 1)} km/s`))),
    h('p', { class: 'estime' }, 'Estimation : l’erreur peut atteindre plusieurs kilomètres.'),
    h('div', { class: 'frise simple' }, h('input', { type: 'range', id: 's-curseur', min: -1000, max: 1000, step: 1, 'aria-label': 'Avancer ou reculer dans la scène', oninput: (e) => { c.film = null; c.s = Number(e.target.value) / 1000; ecrireScene(c); } })),
    h('div', { class: 'boutons' },
      h('button', { type: 'button', class: 'bouton fort', id: 's-lire', onclick: () => { if (c.film === null) { c.film = 0; c.s = -1; } else c.film = null; ecrireScene(c); } }, 'Rejouer'),
      h('button', { type: 'button', class: 'bouton', onclick: () => { c.film = null; c.s = 0; ecrireScene(c); } }, 'Au plus près')),
    h('p', { class: 'note' }, 'Distances et trajets à la bonne échelle, au ralenti près du croisement. Seuls les deux ronds sont grossis. Glisse sur l’image pour tourner autour.'),
    h('h2', {}, 'Les deux satellites'),
    h('div', { class: 'groupe' }, [0, 1].map((k) => h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirSat(c.ids[k], p) }, h('span', { class: `point ${k ? 'sat-b' : 'sat-a'}` }), h('span', { class: 'nom' }, c.noms[k], h('small', {}, `Orbite vieille de ${nombre(Math.max(0, age(k ? p.b : p.a)), 1)} jour${age(k ? p.b : p.a) >= 2 ? 's' : ''} au moment du passage`)), h('span', { class: 'val' }, 'Fiche')))),
    h('h2', {}, 'Le passage'),
    h('dl', { class: 'groupe faits' }, [['Distance au plus près', direDistance(p.km)], ['Altitude', `${nombre(p.alt)} km`], ['Vitesse relative', `${nombre(p.vitesse * 3600)} km/h`]].map(([n, v]) => h('div', {}, h('dt', {}, n), h('dd', {}, v)))));
  queueMicrotask(() => setTimeout(() => ecrireScene(c)));
  return vue;
}
