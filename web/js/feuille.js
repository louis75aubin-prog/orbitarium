// Le panneau du bas, à trois hauteurs. Sur grand écran, c'est une colonne fixe à gauche ; téléphone couché, à droite.
import { h, croix, chevron } from './outils.js';

const feuille = document.getElementById('feuille'), contenu = document.getElementById('contenu'), poignee = document.getElementById('poignee');
// Mêmes limites que dans style.css. Pas de matchMedia ici : quand on tourne l'iPhone, sa réponse peut arriver après « resize ».
const couche = () => innerHeight <= 480, large = () => innerWidth >= 900 && !couche(), fixe = () => large() || couche();
const NIVEAUX = ['bas', 'milieu', 'haut'];
let niveau = 'bas', film = false, prevenir = () => {};

const dessous = () => document.querySelector('.onglets').offsetHeight;
function hauteurs() {
  const libre = innerHeight - dessous();
  return { bas: Math.min(168, libre * 0.36), milieu: Math.round(libre * 0.5), haut: Math.max(200, libre - document.querySelector('.outils').getBoundingClientRect().top - 52) };
}
function appliquer(px) {
  feuille.style.setProperty('--haut', `${px}px`);
}
export function poser(n) {
  niveau = n;
  feuille.classList.toggle('bas', n === 'bas' && !fixe());
  if (n === 'bas') contenu.scrollTop = 0;
  poignee.setAttribute('aria-expanded', String(n !== 'bas'));
  const px = hauteurs()[n];
  appliquer(px);
  // La place laissée au globe. Pendant l'animation d'un décollage, téléphone couché, il passe à droite : style.css y cache le panneau.
  prevenir(large() ? { haut: film ? 120 : 0, bas: 0, gauche: 420 } : couche() ? { haut: 0, bas: dessous(), gauche: (film ? 1 : -1) * innerWidth / 2 }
    : { haut: film ? document.getElementById('film').getBoundingClientRect().bottom : 140, bas: px + dessous(), gauche: 0 });
}
export const auMoins = (n) => { if (NIVEAUX.indexOf(n) > NIVEAUX.indexOf(niveau)) poser(n); };
/** Abaisse le panneau le temps de l'animation. Renvoie de quoi le remettre, sauf si l'utilisateur l'a relevé lui-même. */
export function baisser() {
  const avant = niveau;
  film = true;
  poser('bas');
  return () => { film = false; poser(niveau === 'bas' ? avant : niveau); };
}
export const toutEnHaut = () => niveau === 'haut' && !fixe();
export const surTaille = (f) => { prevenir = f; };

export function remplir(noeud, garderDefilement) {
  const y = contenu.scrollTop;
  contenu.replaceChildren(noeud);
  contenu.scrollTop = garderDefilement ? y : 0;
}
// Une croix à droite ferme la fiche ; un chevron à gauche (« retour ») revient à l'écran d'avant.
export const entete = (titre, sous, fermer, retour) => h('div', { class: 'titre-ligne' },
  retour && h('button', { type: 'button', class: 'fermer retour', 'aria-label': retour, onclick: fermer }, chevron()), h('div', {}, titre, sous),
  fermer && !retour && h('button', { type: 'button', class: 'fermer', 'aria-label': 'Fermer', onclick: fermer }, croix()));

// Tirer la poignée, ou le contenu quand le panneau est en bas.
let prise = null;
function debut(e) {
  if (fixe() || (e.currentTarget === contenu && (niveau !== 'bas' || e.target.closest('input, select')))) return;
  prise = { y: e.clientY, px: feuille.offsetHeight, t: performance.now(), bouge: false, cible: e.currentTarget, id: e.pointerId };
}
function suite(e) {
  if (!prise || e.pointerId !== prise.id) return;
  const d = prise.y - e.clientY;
  if (!prise.bouge && Math.abs(d) < 6) return;
  if (!prise.bouge) { prise.bouge = true; prise.cible.setPointerCapture(prise.id); feuille.classList.add('tire'); }
  const H = hauteurs();
  prise.dernier = Math.max(70, Math.min(H.haut, prise.px + d));
  appliquer(prise.dernier);
}
function fin(e) {
  if (!prise || e.pointerId !== prise.id) return;
  const p = prise;
  prise = null;
  feuille.classList.remove('tire');
  if (!p.bouge) return;
  const avaler = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; // glisser n'est pas toucher
  addEventListener('click', avaler, true);
  setTimeout(() => removeEventListener('click', avaler, true), 60);
  const H = hauteurs(), v = (p.dernier - p.px) / (performance.now() - p.t), vise = p.dernier + v * 180;
  poser(NIVEAUX.reduce((a, b) => (Math.abs(H[b] - vise) < Math.abs(H[a] - vise) ? b : a)));
}
for (const z of [poignee, contenu]) { z.addEventListener('pointerdown', debut); z.addEventListener('pointermove', suite); z.addEventListener('pointerup', fin); z.addEventListener('pointercancel', fin); }
poignee.addEventListener('click', () => { if (!fixe()) poser(niveau === 'bas' ? 'milieu' : niveau === 'milieu' ? 'haut' : 'bas'); });
addEventListener('resize', () => poser(niveau));
