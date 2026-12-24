// La fiche d'un objet : ce que disent les sources, où il est maintenant, et ce qui manque.
import { h, nombre, coord } from './outils.js';
import { meta, fiche, calculer } from './donnees.js';
import { entete } from './feuille.js';
import { horloge } from './horloge.js';

const TYPES = ['Satellite', 'Étage de fusée', 'Débris', 'Objet mal identifié'];
const RESULTAT = { reussi: 'réussi', partiel: 'partiellement réussi', rate: 'raté' };
const maj = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// « Communications, communications » ne dit rien de plus : on ne répète pas la famille quand le détail la contient déjà.
function direRole(famille, detail) {
  if (!detail || famille.toLowerCase().startsWith(detail) || detail === 'essais techniques') return famille;
  return famille.slice(0, 3).toLowerCase() === detail.slice(0, 3) ? maj(detail) : `${famille} : ${detail}`;
}
const SENTINEL_1D = 66315; // le satellite des deux images radar que Panoptès montre, prises le 24 novembre 2026
const mesure = (nom, id) => h('div', {}, h('span', {}, nom), h('strong', { id }, '…'));

export async function vueFiche(app, id, fermer) {
  const f = await fiche(id);
  if (!f) return h('div', {}, entete(h('h1', {}, `Objet ${id}`), h('p', { class: 'sous' }, 'Pas de fiche pour ce numéro.'), fermer));
  const passe = app.vue === 'temps', enDirect = app.selection?.couche;
  const role = f.type === 0 || f.type === undefined ? h('span', { class: 'role' }, h('span', { class: `point r${f.role ?? 0}` }), f.role ? direRole(meta.roles[f.role], f.detail) + (f.doute ? ' (incertain)' : '') : 'Rôle inconnu')
    : h('span', { class: 'role' }, h('span', { class: 'point debris' }), TYPES[f.type]);
  const l = f.lancement ?? {}, base = l.base >= 0 ? app.bases[l.base] : null;
  const faits = [
    ['État', f.etat && maj(f.etat)], ['Propriétaire', f.proprio], ['Pays', f.pays], ['Usage', f.classe && maj(f.classe)], ['Programme', f.programme], ['Constructeur', f.constructeur], ['Modèle', f.modele],
    ['Masse', f.masse !== undefined && `${nombre(f.masse)} kg${f.masse_doute ? ' (estimée)' : ''}`], ['Masse avec carburant', f.masse_tot !== undefined && f.masse_tot !== f.masse && `${nombre(f.masse_tot)} kg`],
    ['Taille', f.taille?.some(Boolean) && f.taille.map((x, k) => x && `${nombre(x, 1)} m${['', '', ' déployé'][k]}`).filter(Boolean).join(' × ')], ['Forme', f.forme],
    ['Orbite', f.orbite && maj(f.orbite)], ['Altitude', f.perigee !== undefined && f.apogee !== undefined && `${nombre(f.perigee)} à ${nombre(f.apogee)} km`], ['Inclinaison', f.inclinaison !== undefined && `${nombre(f.inclinaison, 1)}°`],
    ['Durée d’un tour', f.periode && (f.periode < 180 ? `${nombre(f.periode)} min` : `${nombre(f.periode / 60, 1)} h`)], ['Dernier signe de vie', f.dernier_signe], ['Fin de mission', f.fin_mission], ['Inscription à l’ONU', f.onu],
    ['Autres noms', f.autres?.join(', ')], ['Désignation internationale', f.cospar], ['Numéro de catalogue', String(id)],
  ].filter(([, v]) => v);
  const manque = f.type ? [] : [['rôle', f.role], ['propriétaire', f.proprio], ['constructeur', f.constructeur], ['modèle', f.modele], ['masse', f.masse !== undefined], ['taille', f.taille?.some(Boolean)], ['pays', f.pays], ['inscription à l’ONU', f.onu]].filter(([, v]) => !v).map(([n]) => n);
  const recit = [];
  if (l.date) recit.push([l.date, `Décolle${base ? ` de ${base.nom}` : ''}${l.fusee ? ` sur une fusée ${l.fusee.replace(/-(?=\w{1,2}$)/, '\u2011')}` : ''}`]);
  if (f.separation) recit.push([f.separation, 'Commence son vol seul']);
  recit.push(...(f.histoire ?? []).map(([d, t]) => [d, maj(t)]));
  if (f.fin_mission) recit.push([f.fin_mission, 'Fin de mission']);
  if (f.retombe) recit.push([f.retombe, maj(f.fin || 'retombe') + (f.lieu_fin ? `, ${f.lieu_fin}` : '')]);
  const bouton = (texte, onclick, plus = {}) => h('button', { type: 'button', class: 'bouton', onclick, ...plus }, texte);

  return h('div', {},
    entete(h('h1', {}, f.nom), [f.autres?.[0] && h('p', { class: 'sous' }, f.autres[0]), role], fermer),
    enDirect && h('div', { class: 'mesures' }, mesure('Altitude', 'm-alt'), mesure('Vitesse', 'm-vit'), mesure('Au-dessus de', 'm-lieu')),
    !enDirect && !passe && h('p', { class: 'alerte' }, f.retombe ? `N’est plus en orbite : ${f.fin || 'retombé'} (${f.retombe}).` : f.perdu ? 'Suivi perdu : personne ne publie plus sa position.' : 'Pas de position publiée dans les listes utilisées, donc pas de point sur le globe.'),
    passe && h('p', { class: 'alerte' }, 'Ici, sa place sur l’orbite est tirée au sort. Son altitude et son inclinaison viennent de GCAT.'),
    f.secret && h('p', { class: 'alerte' }, 'Orbite tenue secrète : ces informations viennent d’observateurs amateurs ou d’estimations.'),
    f.id_doute && h('p', { class: 'alerte' }, 'Identification incertaine : les catalogues ne sont pas sûrs que cet objet soit bien celui-là.'),
    h('div', { class: 'boutons' },
      enDirect && bouton('Suivre', (e) => { const oui = !app.globe.suit; app.suivre(oui); e.target.setAttribute('aria-pressed', String(oui)); }, { 'aria-pressed': String(app.globe.suit), id: 'suivre' }),
      id === SENTINEL_1D && h('a', { class: 'bouton', href: '../panoptes/#image', 'data-passage': 'mer' }, 'Voir ce qu’il a repéré'),
      enDirect && bouton('Le voir passer', () => app.passagesDe(id, f.nom)),
      l.date && !passe && bouton('Voir son lancement', () => app.voirDansLeTemps(id)),
      passe && bouton('Voir aujourd’hui', () => app.voirEnDirect(id))),
    recit.length > 0 && [h('h2', {}, 'Son histoire'), h('ol', { class: 'recit' }, recit.map(([d, t]) => h('li', {}, d && h('time', {}, d), t)))],
    h('h2', {}, 'Carte d’identité'),
    h('dl', { class: 'groupe faits' }, faits.map(([n, v]) => h('div', {}, h('dt', {}, n), h('dd', {}, v)))),
    manque.length > 0 && h('p', { class: 'note' }, `Absent des deux sources : ${manque.join(', ')}.`),
    l.date && [h('h2', {}, 'Lancement'), h('div', { class: 'groupe' },
      base && h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirBase(l.base) }, h('span', { class: 'nom' }, base.nom, h('small', {}, l.site ?? base.pays)), h('span', { class: 'val' }, 'Voir la base')),
      h('dl', { class: 'faits' }, [['Date', l.date], ['Fusée', l.fusee && l.fusee + (l.vol ? ` (vol ${l.vol})` : '')], ['Pas de tir', l.pas], ['Depuis', l.avion_bateau], ['Organisé par', l.agence], ['Résultat', RESULTAT[l.resultat]], ['Site', l.site_doute && 'incertain'], ['Code', l.code]].filter(([, v]) => v).map(([n, v]) => h('div', {}, h('dt', {}, n), h('dd', {}, v)))))],
    f.desaccords?.length > 0 && [h('h2', {}, 'Les sources ne sont pas d’accord'), h('ul', { class: 'sources' }, f.desaccords.map((t) => h('li', {}, t)))],
    h('h2', {}, 'Sources'),
    h('ul', { class: 'sources' },
      h('li', {}, 'État et orbite : ', h('a', { href: `https://celestrak.org/satcat/table-satcat.php?CATNR=${id}`, target: '_blank', rel: 'noopener noreferrer' }, `CelesTrak, objet ${id}`), '.'),
      h('li', {}, 'Rôle, fusée, base, propriétaire et histoire : ', h('a', { href: 'https://planet4589.org/space/gcat', target: '_blank', rel: 'noopener noreferrer' }, 'GCAT, J. McDowell'), `, objet S${String(id).padStart(5, '0')}, CC-BY 4.0.`)));
}

// Altitude, vitesse et lieu survolé, chaque seconde.
export async function rafraichir(id) {
  const alt = document.getElementById('m-alt');
  if (!alt) return;
  const e = await calculer('etat', { id, ms: horloge.maintenant() });
  if (!alt.isConnected) return;
  alt.textContent = e ? `${nombre(e.alt)} km` : 'inconnue';
  document.getElementById('m-vit').textContent = e ? `${nombre(e.vitesse * 3600)} km/h` : 'inconnue';
  document.getElementById('m-lieu').textContent = e ? coord(e.lat, e.lon) : 'inconnu';
}
