// Onglet « Mon ciel » : ce qui passe au-dessus de l'utilisateur. Sa position ne quitte jamais l'appareil.
import { h, nombre, pluriel, heure, jourCourt, jourRelatif, direction, coord, cloche } from './outils.js';
import { calculer, preparerCalcul } from './donnees.js';
import { horloge } from './horloge.js';
import { entete } from './feuille.js';
import { AVANCE, tropTard, ajouterAuCalendrier } from './rappel.js';
import { ouvrirModeCiel } from './modeciel.js';

const CLE = 'orbitarium.lieu';
const COURT = 8; // passages montrés avant « Voir les suivants »
const STATIONS = { 25544: 'Station spatiale internationale', 48274: 'Station chinoise Tiangong' };
const garder = (l) => { try { if (l) localStorage.setItem(CLE, JSON.stringify(l)); else localStorage.removeItem(CLE); } catch { /* navigation privée : on garde juste en mémoire */ } };
export function lieuGarde() { try { const l = JSON.parse(localStorage.getItem(CLE)); return Number.isFinite(l?.lat) && Number.isFinite(l?.lon) ? l : null; } catch { return null; } }

let brillants = null, vusCiel = [], resultat = null, bas = false, tout = false;
const fixer = (app, l) => { app.lieu = l; garder(l); resultat = null; app.globe.montrerLieu(l); if (l) app.globe.voler(l.lat, l.lon, app.globe.distancePour(1.12)); app.redessinerVue(); };

export function choisirIci(app, l) { fixer(app, { lat: Math.round(l.lat * 100) / 100, lon: Math.round(l.lon * 100) / 100, main: true }); }

function demander(app, e) {
  const b = e.currentTarget, avant = b.textContent, dire = (m) => { b.disabled = false; b.textContent = avant; document.getElementById('c-erreur').textContent = m; };
  if (!navigator.geolocation) return dire('Ce navigateur ne donne pas la position. Touche plutôt ton lieu sur le globe.');
  b.disabled = true; b.textContent = 'Recherche…';
  navigator.geolocation.getCurrentPosition(
    ({ coords: c }) => fixer(app, { lat: Math.round(c.latitude * 1000) / 1000, lon: Math.round(c.longitude * 1000) / 1000 }),
    (err) => dire(err.code === 1 ? 'Tu as refusé la position, aucun souci. Touche plutôt ton lieu sur le globe.' : 'Position introuvable pour le moment. Réessaie, ou touche ton lieu sur le globe.'),
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
}

// Les deux façons de dire où l'on est : la position du téléphone, ou le doigt sur le globe.
const choix = (app, texte, fort) => [
  h('div', { class: 'boutons' }, h('button', { type: 'button', class: `bouton${fort ? ' fort' : ''}`, onclick: (e) => demander(app, e) }, texte), h('button', { type: 'button', class: 'bouton', onclick: () => app.attendreLieu() }, 'Toucher le globe')),
  h('p', { class: 'note', id: 'c-erreur', role: 'status' })];

export function vueCiel(app) {
  if (!app.lieu) return h('div', {},
    h('h1', {}, 'Qu’y a-t-il au-dessus de toi ?'),
    h('p', { class: 'sous' }, 'Ta position reste dans ton appareil : le calcul se fait ici, rien n’est envoyé.'),
    choix(app, 'Utiliser ma position', true));
  const dome = h('canvas', { class: 'dome', id: 'c-dome', role: 'img', 'aria-label': 'Carte du ciel, le nord en haut', onclick: (e) => { const s = sousClic(e); if (s) app.ouvrirSat(app.actifs.id[s[0]]); } });
  const vue = h('div', {},
    h('h1', { id: 'c-titre' }, 'Calcul du ciel…'), h('p', { class: 'sous', id: 'c-sous' }, app.lieu.main ? `Lieu choisi : ${coord(app.lieu.lat, app.lieu.lon)}` : `Ta position : ${coord(app.lieu.lat, app.lieu.lon)}`),
    choix(app, 'Ma position', false),
    h('h2', {}, 'Mode ciel'), h('p', { class: 'note' }, 'Lève ton téléphone : les satellites, les étoiles et les planètes s’affichent dans leur direction. Il faut autoriser les capteurs de mouvement. Rien n’est envoyé.'),
    h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton fort', onclick: () => ouvrirModeCiel(app, direMode, { passages: async () => (await chercherPassages(app)).liste, nomDe, stations: STATIONS }) }, 'Ouvrir le Mode ciel')), h('p', { class: 'alerte', id: 'c-mode', role: 'status', hidden: true }),
    h('h2', {}, 'Prochain passage de la Station'), h('div', { id: 'c-station' }, carteStation('Recherche du prochain passage visible de la Station spatiale internationale…')),
    h('h2', {}, 'La carte du ciel'), dome, h('p', { class: 'note' }, 'Le ciel vu en levant la tête : le centre est juste au-dessus de toi, le bord est l’horizon, l’est est à gauche. Touche un point pour voir sa fiche.'),
    h('h2', {}, 'Les plus hauts maintenant'), h('div', { class: 'groupe', id: 'c-hauts' }),
    h('h2', {}, 'Prochains passages visibles'), h('div', { id: 'c-passages' }, h('p', { class: 'note' }, 'Calcul des passages…')),
    h('h2', {}, 'Ton lieu'), h('p', { class: 'note' }, 'Il est gardé seulement dans ce navigateur, sur cet appareil. Le site n’a pas de serveur qui pourrait le recevoir.'),
    h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton danger', onclick: () => fixer(app, null) }, 'Effacer mon lieu')));
  setTimeout(() => { rafraichirCiel(app); listerPassages(app); }, 0);
  return vue;
}

function direMode(m) {
  const p = document.getElementById('c-mode');
  if (!p) return;
  p.textContent = m; p.hidden = !m;
  if (m) p.scrollIntoView({ block: 'nearest' });
}

let occupe = false;
export async function rafraichirCiel(app) {
  if (occupe || !app.lieu || !document.getElementById('c-dome')) return;
  occupe = true;
  try {
    const { liste, soleil } = await calculer('ciel', { nom: 'actifs', lieu: app.lieu, ms: horloge.maintenant(), mini: 0 });
    if (!document.getElementById('c-dome')) return;
    vusCiel = liste;
    const hauts = liste.filter((s) => s[1] >= 10);
    document.getElementById('c-titre').textContent = `${pluriel(hauts.length, 'satellite actif', 'satellites actifs')} au-dessus de toi`;
    const nuit = soleil < -6 ? `Il fait nuit : ${nombre(hauts.filter((s) => s[4]).length)} sont encore au soleil.` : soleil < 0 ? 'Le Soleil vient de se coucher ou va se lever.' : 'Il fait jour : on ne les voit pas à l’œil nu.';
    document.getElementById('c-sous').textContent = `${app.lieu.main ? 'Lieu choisi' : 'Ta position'} : ${coord(app.lieu.lat, app.lieu.lon)}. On compte ceux à plus de 10° de l’horizon. ${nuit}`;
    const d = app.actifs;
    document.getElementById('c-hauts').replaceChildren(...hauts.slice(0, 6).map(([k, haut, az, dist]) => h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirSat(d.id[k]) }, h('span', { class: `point r${d.role[k]}` }), h('span', { class: 'nom' }, d.nom[k], h('small', {}, `${direction(az)}, à ${nombre(dist)} km`)), h('span', { class: 'val' }, `${nombre(haut)}°`))));
    dessinerDome(app);
  } finally { occupe = false; }
}

const surDome = (haut, az, R) => { const r = (90 - haut) / 90 * R; return [-r * Math.sin(az * Math.PI / 180), -r * Math.cos(az * Math.PI / 180)]; };
function dessinerDome(app) {
  const c = document.getElementById('c-dome'), r = Math.min(2, devicePixelRatio || 1), L = c.clientWidth;
  if (!L) return;
  if (c.width !== Math.round(L * r)) c.width = c.height = Math.round(L * r);
  const g = c.getContext('2d'), R = L / 2 - 20, s = getComputedStyle(document.documentElement);
  g.setTransform(r, 0, 0, r, L / 2 * r, L / 2 * r); g.clearRect(-L / 2, -L / 2, L, L);
  g.fillStyle = '#0b1220'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
  g.strokeStyle = '#3d4b63'; g.lineWidth = 1;
  for (const haut of [0, 30, 60]) { g.beginPath(); g.arc(0, 0, (90 - haut) / 90 * R, 0, 7); g.stroke(); }
  g.font = '600 13px -apple-system, sans-serif'; g.fillStyle = s.getPropertyValue('--texte-2'); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [n, x, y] of [['N', 0, -1], ['S', 0, 1], ['E', -1, 0], ['O', 1, 0]]) g.fillText(n, x * (R + 11), y * (R + 11));
  g.font = '11px -apple-system, sans-serif'; g.fillStyle = '#97a3b8'; g.fillText('30°', 0, R * 2 / 3 - 8); g.fillText('60°', 0, R / 3 - 8);
  const teintes = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => s.getPropertyValue(`--r${k}`));
  for (const [k, haut, az] of vusCiel) { const [x, y] = surDome(haut, az, R); g.fillStyle = teintes[app.actifs.role[k]]; g.globalAlpha = haut < 10 ? 0.45 : 1; g.beginPath(); g.arc(x, y, app.actifs.role[k] === 7 ? 4.5 : 2.4, 0, 7); g.fill(); }
  g.globalAlpha = 1;
}
function sousClic(e) {
  const b = e.currentTarget.getBoundingClientRect(), R = b.width / 2 - 20, x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2;
  let mieux = null, d = 22 ** 2;
  for (const s of vusCiel) { const [a, c] = surDome(s[1], s[2], R), q = (a - x) ** 2 + (c - y) ** 2; if (q < d) { d = q; mieux = s; } }
  return mieux;
}

const duree = (p) => { const s = Math.round((p.fin.t - p.debut.t) / 1000); return s < 90 ? `${s} s` : `${Math.round(s / 60)} min`; };
const phrase = (p) => { const etage = brillants?.type[brillants.id.indexOf(p.id)] === 1; return `${etage ? 'Étage de fusée. ' : ''}${duree(p)}, monte à ${nombre(p.haut.haut)}° ${direction(p.haut.az)}. Apparaît ${direction(p.debut.az)}, disparaît ${direction(p.fin.az)}.`; };
const TARD = `Trop tard pour un rappel : il commence dans moins de ${AVANCE} minutes, ou il est déjà passé.`;
function rappeler(bouton, p, nom, siTard) {
  if (tropTard(p, Date.now())) return siTard();
  bouton.disabled = true; setTimeout(() => { bouton.disabled = false; }, 4000); // la fiche du calendrier met un instant à s'ouvrir : pas de double toucher
  ajouterAuCalendrier(p, `Passage : ${nom}`,
    `${phrase(p)}\nHeure calculée le ${jourCourt(Date.now())}, l’orbite change un peu : revérifie le jour même sur ${location.origin}${location.pathname}#vue=ciel`);
}
// Une ligne de passage visible, avec sa cloche. Pas de cloche s'il est trop tard pour être prévenu.
function ligneRappel(app, p, nom) {
  const l = ligne(app, p, nom);
  if (tropTard(p, Date.now())) return l;
  const b = h('button', { type: 'button', class: 'cloche', 'aria-label': `Me rappeler ce passage : ${nom}, ${jourRelatif(p.debut.t)} à ${heure(p.debut.t)}`, onclick: () => rappeler(b, p, nom, () => { l.querySelector('small').textContent = TARD; b.remove(); }) }, cloche());
  return h('div', { class: 'rang' }, l, b);
}
// Même forme pendant la recherche (bouton éteint) et après : la page ne saute pas sous le doigt.
const carteStation = (phrase, onclick) => [h('p', {}, phrase),
  h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton fort', disabled: !onclick, onclick }, 'Me rappeler ce passage')),
  h('p', { class: 'note', role: 'status' }, `Ton calendrier te prévient ${AVANCE} minutes avant. Ton lieu n’est pas écrit dans l’événement.`)];
function prochaineStation(liste) {
  const p = liste.find((x) => x.id === 25544 && !tropTard(x, Date.now())), zone = document.getElementById('c-station');
  if (!p) return zone.replaceChildren(h('p', { class: 'note' }, 'Pas de passage visible à noter dans les 48 heures. Reviens dans un jour ou deux : ses passages visibles reviennent par périodes.'));
  zone.replaceChildren(...carteStation(`La Station spatiale internationale sera visible ${jourRelatif(p.debut.t).toLowerCase()} à ${heure(p.debut.t)}, si le ciel est dégagé.`,
    (e) => rappeler(e.currentTarget, p, STATIONS[25544], () => zone.replaceChildren(h('p', { class: 'note', role: 'status' }, TARD)))));
}
const ligne = (app, p, nom) => h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirSat(p.id) }, h('span', { class: 'nom' }, nom, h('small', {}, phrase(p))), h('span', { class: 'val' }, heure(p.debut.t)));
function parJour(liste, faire) {
  const jours = new Map();
  for (const p of liste) { const j = jourRelatif(p.debut.t); if (!jours.has(j)) jours.set(j, []); jours.get(j).push(p); }
  return [...jours].map(([j, l]) => [h('h3', {}, j), h('div', { class: 'groupe' }, l.map(faire))]);
}

const nomDe = (id) => STATIONS[id] ?? brillants?.nom[brillants.id.indexOf(id)];
// Les passages visibles des 48 prochaines heures, calculés une fois tous les quarts d'heure.
async function chercherPassages(app) {
  brillants ??= await preparerCalcul('brillants');
  if (!resultat || Date.now() - resultat.fait > 900000) resultat = { fait: Date.now(), liste: (await calculer('passages', { ids: brillants.id, lieu: app.lieu, ms: Date.now(), heures: 48 })).liste };
  return resultat;
}
async function listerPassages(app) {
  const zone = document.getElementById('c-passages');
  try {
    const ici = app.lieu, { liste } = await chercherPassages(app);
    if (!zone.isConnected || app.lieu !== ici) return;
    const nom = nomDe;
    const stations = liste.filter((p) => STATIONS[p.id]), autres = liste.filter((p) => !STATIONS[p.id] && (bas || p.haut.haut >= 50));
    prochaineStation(stations);
    zone.replaceChildren(
      ...(stations.length ? parJour(stations, (p) => ligneRappel(app, p, nom(p.id))).flat() : [h('p', { class: 'note' }, 'Aucune station spatiale habitée visible dans les 48 heures.')]),
      h('h2', {}, `Autres objets brillants${bas ? '' : ', à plus de 50°'}`),
      ...parJour(tout ? autres : autres.slice(0, COURT), (p) => ligneRappel(app, p, nom(p.id))).flat(),
      h('div', { class: 'boutons' }, !tout && autres.length > COURT && h('button', { type: 'button', class: 'bouton', onclick: () => { tout = true; listerPassages(app); } }, `Voir les ${autres.length - COURT} suivants`), h('button', { type: 'button', class: 'bouton', onclick: () => { bas = !bas; listerPassages(app); } }, bas ? 'Seulement les plus hauts' : 'Voir aussi les plus bas')),
      h('p', { class: 'note' }, 'Heures de ton appareil, calculées pour 48 heures avec les objets que CelesTrak classe comme les plus brillants. « Visible » veut dire : nuit chez toi, objet encore au soleil, à plus de 10° de l’horizon. La météo et les immeubles ne sont pas pris en compte.'));
  } catch { if (!zone.isConnected) return; document.getElementById('c-station').replaceChildren(h('p', { class: 'note' }, 'Calcul impossible pour le moment.')); zone.replaceChildren(h('p', { class: 'note' }, 'Les passages n’ont pas pu être calculés. Vérifie ta connexion et réessaie.')); }
}

// Passages d'un satellite précis, depuis sa fiche.
export async function vuePassagesDe(app, id, nom, fermer) {
  const demande = { ids: [id], lieu: app.lieu, ms: Date.now(), heures: 72 };
  const { liste: visibles } = await calculer('passages', demande), { liste: tous } = await calculer('passages', { ...demande, toutes: true });
  return h('div', {}, entete(h('h1', {}, `${STATIONS[id] ?? nom} chez toi`), h('p', { class: 'sous' }, 'Passages des 72 prochaines heures'), fermer, 'Revenir à la fiche'),
    h('h2', {}, 'Visibles à l’œil nu, si l’objet est assez brillant'), visibles.length ? parJour(visibles, (p) => ligneRappel(app, p, STATIONS[id] ?? nom)) : h('p', { class: 'note' }, 'Aucun : il passe de jour, dans l’ombre de la Terre, ou trop bas.'),
    h('h2', {}, 'Tous les passages à plus de 10°'), tous.length ? parJour(tous, (p) => ligne(app, p, STATIONS[id] ?? nom)) : h('p', { class: 'note' }, 'Aucun passage. Son orbite ne survole pas ton lieu, ou il semble presque immobile dans le ciel (satellite très haut).'),
    h('p', { class: 'note' }, 'Les sources utilisées ne donnent pas la luminosité de ce satellite, sauf pour ceux de la liste des plus brillants de CelesTrak.'));
}
