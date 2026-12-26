// Ce que le site a le droit de dire d'un lancement, d'après la source et l'heure qu'il est.
// Aucun dessin ici : les tests vérifient ces phrases une par une.
import { compte, heure, jourRelatif, JOUR } from './outils.js';

const MINUTE = 60000, HEURE = 3600000;
// Codes de Launch Library 2 : le statut, puis la précision de la date (0 à la seconde, 1 à la minute, 2 à l'heure, 5 au jour, 7 au mois...).
const CONFIRME = 1, PROVISOIRE = 2, REUSSI = 3, RATE = 4, ARRET = 5, EN_VOL = 6, PARTIEL = 7, A_CONFIRMER = 8, LARGUE = 9;
const MATIN = 3, APRES_MIDI = 4, AU_JOUR = 5, SEMAINE = 6, MOIS = 7;

const quand = (t) => t.net * 1000;
const precision = (t) => t.precision ?? AU_JOUR; // rien d'indiqué : on ne montre pas d'heure
export const heureExacte = (t) => precision(t) <= 1;
export const heureConnue = (t) => precision(t) <= 2;

// Le moment à partir duquel la fusée aurait dû partir.
function limite(t) {
  const p = precision(t), ms = quand(t);
  if (p <= 1) return ms;
  if (p === 2) return ms + HEURE;
  const fin = Math.floor(ms / JOUR) * JOUR + JOUR; // la source compte en jours UTC
  return p === SEMAINE ? fin + 7 * JOUR : fin + (p <= AU_JOUR ? JOUR / 2 : 0); // une demi-journée de marge : le jour finit plus tard dans d'autres pays
}

const ETATS = {
  [REUSSI]: ['fini', 'vert', 'Réussi', 'La source annonce un lancement réussi.'],
  [RATE]: ['fini', 'rouge', 'Raté', 'La source annonce un échec.'],
  [PARTIEL]: ['fini', 'orange', 'En partie raté', 'La source annonce un échec partiel : par exemple, un satellite laissé sur une mauvaise orbite.'],
  [EN_VOL]: ['vol', 'vert', 'En vol', 'La source confirme que la fusée a décollé. Le résultat n’est pas encore connu.'],
  [LARGUE]: ['vol', 'vert', 'Satellite largué', 'La source confirme que la fusée a déposé son chargement. Le résultat final n’est pas encore connu.'],
};
/** Où en est ce tir : { phase, ton, mot, texte, rebours }. phase vaut prevu, arret, attente, vol, fini ou retire. */
export function etat(t, ms) {
  const dire = (phase, ton, mot, texte, rebours = false) => ({ phase, ton, mot, texte, rebours });
  if (t.retire) return dire('retire', 'gris', 'Plus annoncé', 'La source n’annonce plus ce tir. Il est peut-être annulé, ou repoussé sans date : elle ne le dit pas.');
  if (ETATS[t.statut]) return dire(...ETATS[t.statut]);
  if (ms >= limite(t)) return dire('attente', 'gris', 'En attente', 'L’heure prévue est passée, et la source ne dit pas encore si la fusée a décollé.');
  if (t.statut === ARRET) return dire('arret', 'orange', 'Compte à rebours arrêté', 'La source annonce une pause. Le tir peut reprendre, ou être reporté.');
  if (t.statut === CONFIRME) return dire('prevu', 'vert', 'Confirmé', 'La source dit que cette date est confirmée. Un report reste possible jusqu’au dernier moment.', heureExacte(t));
  if (t.statut === A_CONFIRMER) return dire('prevu', 'orange', 'À confirmer', 'La date est annoncée, mais la source attend encore une confirmation.', heureExacte(t));
  if (t.statut === PROVISOIRE) return dire('prevu', 'gris', 'Date provisoire', 'La source ne connaît la date qu’à peu près.');
  return dire('prevu', 'gris', 'Statut inconnu', 'La source ne donne pas de statut clair.');
}

const utc = (ms, options) => new Date(ms).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...options }).replace(/^1 /, '1er ');
const petit = (s) => s.charAt(0).toLowerCase() + s.slice(1);
/** La date, jamais plus précise que ce que dit la source : « demain à 22:14 », « le 12 janvier », « en février 2027 ». */
export function direDate(net, p = AU_JOUR, statut) {
  const ms = net * 1000, d = new Date(ms), an = d.getUTCFullYear();
  if (p <= 2 && statut !== PROVISOIRE) {
    const jour = petit(jourRelatif(ms));
    return `${/\d/.test(jour) ? `le ${jour}` : jour} ${p === 2 ? 'vers' : 'à'} ${heure(ms)}`; // heure de l'appareil
  }
  if (p <= SEMAINE) {
    const jour = `le ${utc(ms, { day: 'numeric', month: 'long', ...(ms - Date.now() > 300 * JOUR && { year: 'numeric' }) })}`;
    return p === MATIN ? `${jour} au matin, heure de la base` : p === APRES_MIDI ? `${jour} dans l’après-midi, heure de la base` : p === SEMAINE ? `vers ${jour}, à une semaine près` : jour;
  }
  if (p === MOIS) return `en ${utc(ms, { month: 'long', year: 'numeric' })}`;
  if (p <= 11) return `au ${['1er', '2e', '3e', '4e'][p - 8]} trimestre ${an}`;
  if (p <= 13) return `au ${p === 12 ? '1er' : '2e'} semestre ${an}`;
  return p <= 15 ? `en ${an}` : 'dans les années à venir';
}
export const dateDe = (t) => direDate(t.net, precision(t), t.statut);
/** « Reporté » seulement quand la source a changé une date qu'on avait notée avant. */
export const direReport = (t) => (t.avant ? `${t.avant[0] < t.net ? 'Reporté' : 'Avancé'} : il était prévu ${direDate(...t.avant)}.` : null);

const trop = 2 * JOUR; // la page parle des dernières 48 heures
const JUSTE_APRES = 30 * MINUTE;
/** Les tirs à venir, du plus proche au plus lointain. Un tir que la source n'annonce plus y reste deux jours, avec cette mention. */
export const aVenir = (tirs, ms) => tirs.filter((t) => ['prevu', 'arret', 'retire'].includes(etat(t, ms).phase)).sort((a, b) => a.net - b.net);
/** Les tirs des dernières 48 heures, le plus récent d'abord, y compris ceux dont on attend des nouvelles. */
export const recents = (tirs, ms) => tirs.filter((t) => ['attente', 'vol', 'fini'].includes(etat(t, ms).phase) && ms - quand(t) < trop).sort((a, b) => b.net - a.net);
/** Le tir de la ligne posée sur le globe : celui dont l'heure vient de passer, sinon le premier à venir. */
export function prochain(tirs, ms) {
  const attendu = tirs.find((t) => heureExacte(t) && ms - quand(t) < JUSTE_APRES && etat(t, ms).phase === 'attente');
  return attendu ?? aVenir(tirs, ms).find((t) => !t.retire) ?? null;
}
/** La ligne posée sur le globe. */
export function direLigne(t, ms) {
  const e = etat(t, ms);
  if (e.phase === 'attente') return `Décollage prévu à ${heure(quand(t))} : en attente de nouvelles`;
  if (e.phase === 'arret') return 'Prochain décollage : compte à rebours arrêté';
  return `Prochain décollage prévu ${e.rebours ? `dans ${compte(quand(t) - ms)}` : dateDe(t)}`;
}

/** Vrai pendant la minute qui suit l'heure prévue d'un tir confirmé ou à confirmer : le moment de l'animation. */
export const cEstLHeure = (t, ms) => heureExacte(t) && [CONFIRME, A_CONFIRMER].includes(t.statut) && !t.retire && ms >= quand(t) && ms - quand(t) < MINUTE;
/** L'animation montre une montée réussie : on ne la propose pas pour un tir raté, retiré, ou sans lieu connu. */
export const seMontre = (t) => t.lat !== undefined && t.statut !== RATE && !t.retire;

// Vers où part la traînée. Les vraies routes ne sont pas publiées : on part vers l'est, ou vers un pôle si l'orbite y passe,
// sauf pour les bases qui évitent des régions habitées.
const CAPS = { vandenberg: 150, plessetsk: 45, baikonour: 62, palmachim: 285 };
const parLeNord = (t) => t.base === 'kourou' || t.lat > 55; // la mer est de ce côté
export const capDe = (t) => (t.pole ? (parLeNord(t) ? 350 : 190) : CAPS[t.base] ?? 80);

/** L'événement de calendrier d'un tir. null si la date n'est pas connue au jour près. */
export function rendezVous(t, ms, releve) {
  const e = etat(t, ms), p = precision(t), nom = [t.modele ?? t.fusee ?? 'Fusée', t.mission].filter(Boolean).join(', ');
  if (e.phase !== 'prevu' || p > AU_JOUR) return null;
  const jour = p > 2 || t.statut === PROVISOIRE;
  return {
    uid: `lancement-${t.id}`, jour, debut: quand(t), fin: quand(t) + (p === 2 ? HEURE : 15 * MINUTE), alerte: jour ? null : 10,
    titre: `Décollage prévu : ${nom}`,
    texte: [`${e.mot}. ${e.texte}`, p === 2 && 'Heure donnée à une heure près.', jour && 'L’heure n’est pas connue.', t.lieu && `Lieu : ${t.lieu}.`,
      `Un tir est souvent reporté, et ton calendrier ne le saura pas : vérifie la veille sur Orbitarium. Date relevée ${direDate(releve, 1)}. Source : Launch Library 2, The Space Devs.`].filter(Boolean).join('\n'),
  };
}
