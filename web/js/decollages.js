// Les décollages : la ligne posée sur le globe, la fiche d'un tir, la liste, et l'animation de 10 secondes.
// Le navigateur ne lit que donnees/decollages.json, fabriqué par GitHub. Il ne contacte jamais Launch Library 2.
import { h, nombre, pluriel, heure, compte, coord, plusLoin, capVers, moinsDeMouvement } from './outils.js';
import { entete, baisser } from './feuille.js';
import { donner, fabriquer } from './rappel.js';
import { horloge } from './horloge.js';
import { etat, aVenir, recents, prochain, direLigne, direDate, dateDe, direReport, heureConnue, cEstLHeure, seMontre, capDe, rendezVous } from './tirs.js';

const $ = (id) => document.getElementById(id);
const MINUTE = 60000, HEURE = 3600000, JOUR = 86400000;
const COURT = 6; // tirs montrés avant « Voir les suivants »
let liste = null, relu = 0, enCours = false, montres = COURT;
const tirs = () => liste?.tirs ?? [];
export const trouver = (id) => tirs().find((t) => t.id === id);
const nomDe = (t) => t.modele ?? t.fusee ?? 'Fusée inconnue';
const baseDe = (app, t) => app.bases.findIndex((b) => b.id === t.base);
const maj = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Relit la liste. Le site la demande à son propre serveur, plus souvent quand un tir est proche. */
export async function relire(app) {
  if (enCours) return;
  enCours = true; relu = Date.now();
  try {
    const r = await fetch('donnees/decollages.json');
    if (!r.ok) throw new Error(`decollages.json : ${r.status}`);
    const lue = await r.json(), change = JSON.stringify(lue) !== JSON.stringify(liste);
    liste = lue;
    if (change) { app.filtrer(); if (app.decollages || app.vue === 'bases') app.redessinerVue(true); }
  } catch (e) { console.warn(e); } // sans connexion : la dernière liste reste, avec son heure
  enCours = false;
  tourner(app);
}

/** Les satellites arrivés dans CelesTrak depuis moins de 24 heures, d'après nos relevés. */
export const estNouveau = (id) => Date.now() - (liste?.nouveaux?.[id] ?? 0) * 1000 < JOUR;
export const nouveaux = (app) => Object.keys(liste?.nouveaux ?? {}).map(Number).filter((id) => estNouveau(id) && app.globe.couches.actifs.rang.has(id));

// --- phrases et morceaux de page ---
const lien = (adresse, texte) => h('a', { href: adresse, target: '_blank', rel: 'noopener noreferrer' }, texte);
export const source = () => ['Launch Library 2, de ', lien('https://thespacedevs.com', 'The Space Devs')];
const mention = () => h('p', { class: 'note' }, 'Source : ', source(), `. Liste relevée ${direDate(liste.releve, 1)}, par un ordinateur de GitHub. Elle peut contenir des erreurs.`);
const vieille = () => Date.now() / 1000 - liste.releve > 6 * 3600 && h('p', { class: 'alerte' }, `Cette liste a plus de ${nombre(Math.floor((Date.now() / 1000 - liste.releve) / 3600))} heures : un report récent peut manquer.`);
const statut = (e) => h('span', { class: `statut ${e.ton}` }, e.mot);
function ligne(app, t, depuis) {
  const e = etat(t, Date.now()), b = app.bases[baseDe(app, t)];
  return h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirTir(t.id, depuis) },
    h('span', { class: 'nom' }, nomDe(t), h('small', {}, t.mission ?? 'Mission inconnue'), h('small', {}, `${maj(dateDe(t).replace(/^le /, ''))}, ${b?.nom ?? t.lieu ?? 'lieu inconnu'}${direReport(t) ? ' (reporté)' : ''}`)), statut(e));
}
const phrase = (t, e) => ({
  prevu: `Décollage prévu ${dateDe(t)}.`, arret: `Décollage prévu ${dateDe(t)}.`, attente: `Le décollage était prévu ${dateDe(t)}.`,
  retire: `Le décollage était prévu ${dateDe(t)}.`, vol: `Décollage ${dateDe(t)}.`, fini: e.ton === 'rouge' ? `Tentative ${dateDe(t)}.` : `Décollage ${dateDe(t)}.`,
}[e.phase]);

/** La fiche d'un tir : fusée, mission, base, statut, calendrier. */
export function vueTir(app, id, fermer, retour) {
  const t = trouver(id);
  if (!t) return h('div', {}, entete(h('h1', {}, 'Décollage introuvable'), h('p', { class: 'sous' }, 'Ce tir n’est plus dans la liste.'), fermer, retour));
  const ms = Date.now(), e = etat(t, ms), k = baseDe(app, t), b = app.bases[k], report = direReport(t), rdv = rendezVous(t, ms, liste.releve);
  const faits = [['Fusée', nomDe(t)], ['Mission', t.mission ?? 'Inconnue'], ['Type', t.genre], ['Orbite visée', t.orbite && maj(t.orbite)], ['Organisé par', t.agence], ['Pas de tir', t.pas], ['Désignation internationale', t.cospar]].filter(([, v]) => v);
  return h('div', { 'data-tir': t.id, 'data-phase': e.phase },
    entete(h('h1', {}, nomDe(t)), h('p', { class: 'sous' }, t.mission ?? 'Mission inconnue'), fermer, retour),
    e.rebours && h('p', { class: 'rebours', role: 'timer', id: 'tir-rebours' }, compte(t.net * 1000 - ms)),
    h('p', { class: 'sous' }, phrase(t, e), heureConnue(t) && t.statut !== 2 ? t.precision === 2 ? ' C’est à une heure près.' : '' : e.phase === 'prevu' ? ' L’heure exacte n’est pas connue.' : ''),
    h('p', { class: 'etat-tir' }, statut(e), h('span', {}, e.texte)),
    report && h('p', { class: 'alerte' }, report),
    vieille(),
    h('div', { class: 'boutons' },
      rdv && h('button', { type: 'button', class: 'bouton fort', onclick: () => donner(fabriquer(rdv, Date.now()), 'decollage.ics') }, 'Ajouter au calendrier'),
      seMontre(t) && h('button', { type: 'button', class: 'bouton', onclick: () => lancerFilm(app, t) }, 'Voir l’animation')),
    rdv && h('p', { class: 'note' }, 'Si le tir est reporté, ton calendrier ne changera pas tout seul.'),
    h('h2', {}, 'Base de lancement'),
    b ? h('div', { class: 'groupe' }, h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirBase(k) }, h('span', { class: 'nom' }, b.nom, h('small', {}, b.mer ? 'En mer ou dans les airs' : b.pays)), h('span', { class: 'val' }, 'Voir la base')))
      : h('p', { class: 'alerte' }, `Base inconnue d’Orbitarium. La source indique : ${t.lieu ?? 'aucun lieu'}${t.lat === undefined ? '' : ` (${coord(t.lat, t.lon)})`}.`),
    h('h2', {}, 'Ce qu’on sait'),
    h('dl', { class: 'groupe faits' }, faits.map(([n, v]) => h('div', {}, h('dt', {}, n), h('dd', {}, v)))),
    !retour && h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton', onclick: () => app.ouvrirDecollages() }, 'Tous les décollages')),
    mention());
}

/** La liste : à venir, dernières 48 heures, satellites arrivés depuis 24 heures. */
export function vueDecollages(app, fermer) {
  const titre = (sous) => entete(h('h1', {}, 'Décollages'), h('p', { class: 'sous' }, sous), fermer);
  if (!liste?.releve) return h('div', {}, titre('La liste n’a pas pu être chargée. Vérifie ta connexion, puis réessaie.'));
  const ms = Date.now(), suite = aVenir(tirs(), ms), faits = recents(tirs(), ms), neufs = nouveaux(app);
  return h('div', {},
    titre('Les prochains tirs, et ce qui est parti depuis 48 heures.'), vieille(),
    h('h2', {}, 'À venir'),
    suite.length ? h('div', { class: 'groupe' }, suite.slice(0, montres).map((t) => ligne(app, t, 'liste'))) : h('p', { class: 'note' }, 'Aucun tir annoncé dans la liste.'),
    suite.length > montres && h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton', onclick: () => { montres = 99; app.redessinerVue(true); } }, `Voir les ${suite.length - montres} suivants`)),
    h('p', { class: 'note' }, 'Un tir est souvent reporté. « Confirmé » veut dire que la source confirme la date, pas que la fusée partira à coup sûr.'),
    h('h2', {}, 'Ces dernières 48 heures'),
    faits.length ? h('div', { class: 'groupe' }, faits.map((t) => ligne(app, t, 'liste'))) : h('p', { class: 'note' }, 'Aucun tir dans la liste.'),
    h('h2', {}, 'Nouveaux satellites'),
    neufs.length ? h('div', { class: 'groupe' }, neufs.slice(0, 60).map((id) => {
      const c = app.actifs, i = app.globe.couches.actifs.rang.get(id);
      return h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirSat(id) }, h('span', { class: `point r${c.role[i]}` }), h('span', { class: 'nom' }, c.nom[i]));
    }), neufs.length > 60 && h('p', { class: 'ligne sous' }, `et ${neufs.length - 60} autres`)) : null,
    h('p', { class: 'note' }, neufs.length ? `${pluriel(neufs.length, 'satellite est arrivé', 'satellites sont arrivés')} dans CelesTrak depuis moins de 24 heures. Sur le globe, ils sont entourés d’un cercle blanc.`
      : `Aucun satellite n’est arrivé dans CelesTrak depuis 24 heures.${liste.suivi ? ` Orbitarium les surveille depuis le ${new Date(liste.suivi * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.` : ''} Il faut souvent plusieurs jours après un tir.`),
    mention());
}

/** Dans la fiche d'une base : ses prochains tirs. */
export function tirsDeLaBase(app, b) {
  const suite = aVenir(tirs(), Date.now()).filter((t) => t.base === b.id);
  return suite.length > 0 && [h('h2', {}, 'Ses prochains décollages'), h('div', { class: 'groupe' }, suite.slice(0, 5).map((t) => ligne(app, t, 'base'))), mention()];
}
/** Dans les onglets : une ligne qui mène à la liste. */
export const entree = (app) => liste?.releve > 0 && h('div', { class: 'groupe entree' }, h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirDecollages() },
  h('span', { class: 'nom' }, 'Décollages', h('small', {}, 'À venir et des dernières 48 heures')), nouveaux(app).length > 0 && h('span', { class: 'val' }, pluriel(nouveaux(app).length, 'nouveau satellite', 'nouveaux satellites'))));

// --- la ligne sur le globe, chaque seconde ---
const vues = new Set(); // les tirs dont l'heure est déjà passée devant l'utilisateur
// L'animation ne part toute seule que si personne ne lit, ne cherche ou ne touche quelque chose.
const libre = (app) => ['direct', 'bases'].includes(app.vue) && !app.selection && !app.sansPosition && !app.decollages && app.base < 0 && !app.modeCiel && horloge.vitesse === 1
  && document.visibilityState === 'visible' && document.activeElement !== $('chercher') && $('resultats').hidden && !app.globe.touche && !app.panneauHaut() && !moinsDeMouvement.matches;

export function tourner(app) {
  const ms = Date.now(), t = liste && prochain(tirs(), ms), proche = tirs().some((x) => Math.abs(x.net * 1000 - ms) < HEURE);
  if (ms - relu > (proche ? 5 : 20) * MINUTE && document.visibilityState === 'visible') relire(app);
  const lance = tirs().find((x) => cEstLHeure(x, ms) && !vues.has(x.id));
  if (lance) { vues.add(lance.id); if (libre(app) && seMontre(lance)) lancerFilm(app, lance, true); }
  $('prochain').hidden = !t || !!film || !['direct', 'bases'].includes(app.vue) || horloge.vitesse > 1;
  if (t) {
    const texte = direLigne(t, ms);
    if ($('prochain-texte').textContent !== texte) $('prochain-texte').textContent = texte;
    $('prochain').dataset.tir = t.id;
  }
  const page = document.querySelector('#contenu [data-tir]'), ouvert = page && tirs().find((x) => x.id === page.dataset.tir);
  if (!ouvert) return;
  if (etat(ouvert, ms).phase !== page.dataset.phase) app.redessinerVue(true);
  else if ($('tir-rebours')) $('tir-rebours').textContent = compte(ouvert.net * 1000 - ms);
}

// --- l'animation ---
const DUREE = 10; // secondes : 2 pour aller à la base, 1 pour l'allumer, 6 de montée, 1 pour s'effacer
let film = null, dernierFilm = null, attente = 0;
// Des deux côtés de la trajectoire, la caméra prend celui qui est le plus près de l'équateur : le globe y reste droit.
const versEquateur = (lat, lon, cap) => [cap + 90, cap - 90].sort((a, b) => Math.abs(plusLoin(lat, lon, a, 70)[0]) - Math.abs(plusLoin(lat, lon, b, 70)[0]))[0];
const doux = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

export function lancerFilm(app, t, seul = false) {
  const g = app.globe;
  arreterFilm(app);
  clearTimeout(attente);
  const { lat, lon, dist } = g.oeil;
  film = { t, seul, debut: performance.now(), avant: { lat, lon, dist, debout: innerHeight >= innerWidth }, cap: capDe(t), tenu: true };
  dernierFilm = t;
  g.decoller({ lat: t.lat, lon: t.lon, cap: film.cap });
  g.u.attenue.value = 0.22; // les satellites s'effacent pour laisser voir la traînée
  const e = etat(t, Date.now()), futur = ['prevu', 'arret', 'attente'].includes(e.phase);
  $('film-titre').textContent = `${futur ? 'Décollage prévu' : 'Décollage'} : ${nomDe(t)}`;
  $('film-note').textContent = `Illustration, pas la vraie trajectoire.${seul ? ' On ne sait pas encore si la fusée est partie.' : ''}`;
  $('film-bouton').textContent = 'Passer';
  $('film').hidden = false; $('prochain').hidden = true;
  document.body.classList.add('film');
  film.relever = baisser();
  film.loin = Math.max(1.6, g.distancePour(1.16) / 1.8); // plus près que d'habitude, dans la place qui reste
  film.vers = versEquateur(t.lat, t.lon, film.cap);
  film.cote = (Math.acos(1 / film.loin) * 180) / Math.PI - 8; // juste avant l'horizon : de profil, on voit la fusée monter
}
export function arreterFilm(app, revoir = false) {
  if (!film) { if (!revoir) { $('film').hidden = true; clearTimeout(attente); } return; }
  const { t, avant, tenu, seul, relever } = film, g = app.globe;
  film = null;
  document.body.classList.remove('film');
  g.versLeBord(0, 0);
  relever();
  g.decoller(null);
  g.u.attenue.value = app.selection ? 0.55 : 1;
  if (tenu && revoir) { // le globe revient où l'utilisateur l'avait laissé, ou sur la base si sa fiche est ouverte
    if (seul || !app.decollages) g.voler(avant.lat, avant.lon, avant.debout === innerHeight >= innerWidth ? avant.dist : g.distancePour(1.12)); else g.voler(t.lat, t.lon, g.distancePour(1.12));
  }
  $('film').hidden = !revoir;
  if (!revoir) return;
  $('film-bouton').textContent = 'Revoir';
  attente = setTimeout(() => { $('film').hidden = true; tourner(app); }, 12000);
}
export const lacherFilm = () => { if (film) film.tenu = false; }; // l'utilisateur tourne le globe : on ne le lui reprend pas
/** À chaque image. Renvoie vrai tant que l'animation dure. */
export function avancerFilm(app) {
  if (!film) return false;
  const s = (performance.now() - film.debut) / 1000, { t, cap, loin, cote } = film;
  if (s >= DUREE) { arreterFilm(app, true); return false; }
  const fige = moinsDeMouvement.matches, k = fige ? 1 : Math.max(0, Math.min(1, (s - 3) / 6)) ** 1.25;
  app.globe.avancerEnvol(fige ? 1 : doux((s - 1.6) / 1.2) * (1 - 0.45 * doux((s - 4) / 3)), k, 1 - doux((s - 9) / 1));
  if (film.tenu) { // la caméra va à la base, puis passe sur le côté : de profil, on voit la fusée monter
    const part = fige ? 1 : doux((s - 1.2) / 2.6), [la, lo] = plusLoin(t.lat, t.lon, cap, fige ? 28 : 30 * doux((s - 3) / 5));
    const [lat, lon] = plusLoin(la, lo, film.vers, cote * part);
    app.globe.voler(lat, lon, loin);
    app.globe.versLeBord(capVers(lat, lon, la, lo), 0.65 * part);
  } else app.globe.versLeBord(0, 0);
  return true;
}
export function brancherFilm(app) {
  $('prochain').addEventListener('click', () => app.ouvrirTir($('prochain').dataset.tir));
  $('film-bouton').addEventListener('click', () => { if (film) { arreterFilm(app, true); } else if (dernierFilm) lancerFilm(app, dernierFilm); });
}
