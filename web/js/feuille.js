// Le panneau du bas, à trois hauteurs. Sur grand écran, c'est une colonne fixe à gauche ; téléphone couché, à droite.
import { h, croix, chevron } from './outils.js';

const feuille = document.getElementById('feuille'), contenu = document.getElementById('contenu'), poignee = document.getElementById('poignee');
const large = matchMedia('(min-width: 900px)');
const couche = matchMedia('(max-height: 480px) and (max-width: 899px)'), fixe = () => large.matches || couche.matches;
const NIVEAUX = ['bas', 'milieu', 'haut'];
let niveau = 'bas', prevenir = () => {};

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
  prevenir(large.matches ? { haut: 0, bas: 0, gauche: 420 } : couche.matches ? { haut: 0, bas: dessous(), gauche: -innerWidth / 2 } : { haut: 96, bas: px + dessous(), gauche: 0 });
}
export const auMoins = (n) => { if (NIVEAUX.indexOf(n) > NIVEAUX.indexOf(niveau)) poser(n); };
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
