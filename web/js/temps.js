// Onglet « Histoire » : la frise de 1957 à aujourd'hui.
import { h, nombre, pluriel, dateLongue, dateDuJour, versJour, moinsDeMouvement } from './outils.js';
import { charger } from './donnees.js';

const REPERES = [['1957 : Spoutnik 1', '1957 ALP'], ['1961 : Gagarine', '1961 MU'], ['1965 : Astérix, France', '1965-096'], ['1978 : premier GPS', '1978-020'], ['1998 : la Station spatiale', '1998-067'], ['2019 : Starlink', '2019-029']];
const ALLURES = [[365, '1 an par seconde'], [91, '3 mois par seconde'], [30, '1 mois par seconde']];
export const frise = { pret: false, jour: 0, fin: 0, lecture: false, allure: 0, debris: false };
let t = null, sommes = null, annees = [], pointe = 0, texteA = 0, dessinA = 0;

export async function preparerFrise(app) {
  if (frise.pret) return;
  const [l, hs] = await Promise.all([charger('lancements'), charger('histoire-satellites')]);
  t = l;
  frise.fin = Math.floor(versJour(Date.now()));
  frise.jour = frise.jour || frise.fin;
  app.globe.ajouterPasse('satellites', hs);
  await app.globe.preparer();
  sommes = { satellites: cumuler(hs) };
  annees = [];
  t.jour.forEach((j, k) => { const a = dateDuJour(j).getUTCFullYear() - 1957; (annees[a] ??= [0, 0])[0]++; if (t.res[k] === 2) annees[a][1]++; });
  frise.pret = true;
}
async function chargerDebris(app) {
  if (app.globe.passe.debris) return;
  const d = await charger('histoire-debris');
  if (!app.globe.passe.debris) { app.globe.ajouterPasse('debris', d); sommes.debris = cumuler(d); }
}
// Nombre d'objets en orbite chaque jour : +1 au départ, -1 à la fin, puis on additionne.
function cumuler(d) {
  const s = new Int32Array(frise.fin + 2);
  d.debut.forEach((a, k) => { if (a > frise.fin) return; s[Math.max(0, a)]++; if (d.fin[k] >= 0 && d.fin[k] <= frise.fin) s[Math.max(a, d.fin[k])]--; });
  for (let k = 1; k < s.length; k++) s[k] += s[k - 1];
  return s;
}

const dernierTir = (jour) => { let a = 0, b = t.jour.length; while (a < b) { const m = (a + b) >> 1; if (t.jour[m] <= jour) a = m + 1; else b = m; } return a; };

export async function vueTemps(app) {
  await preparerFrise(app);
  const lire = h('button', { type: 'button', class: 'lire', id: 'lire', onclick: () => jouer(app, !frise.lecture) });
  const curseur = h('input', { type: 'range', min: 0, max: frise.fin, step: 1, id: 'curseur', 'aria-label': 'Date', oninput: (e) => { jouer(app, false); aller(app, Number(e.target.value)); } });
  curseur.value = frise.jour;
  const vue = h('div', {},
    h('div', { class: 'date-frise' }, lire, h('div', {}, h('h1', { id: 'f-date' }), h('p', { class: 'sous', id: 'f-compte' }))),
    h('div', { class: 'frise' }, h('canvas', { id: 'f-barres', 'aria-hidden': 'true' }), curseur),
    h('p', { class: 'dernier', id: 'f-tir' }),
    h('div', { class: 'reperes', role: 'group', 'aria-label': 'Grandes dates' }, REPERES.map(([nom, code]) => h('button', { type: 'button', onclick: () => { const k = t.code.indexOf(code); if (k >= 0) { jouer(app, false); aller(app, t.jour[k], k); } } }, nom))),
    h('h2', {}, 'Réglages'),
    h('div', { class: 'groupe' },
      h('label', { class: 'choix' }, 'Allure', (() => { const s = h('select', { onchange: (e) => { frise.allure = Number(e.target.value); } }, ALLURES.map(([, nom], k) => h('option', { value: k }, nom))); s.value = String(frise.allure); return s; })()),
      h('label', { class: 'choix' }, 'Étages de fusée et débris', h('input', { type: 'checkbox', role: 'switch', class: 'inter', checked: frise.debris, onchange: async (e) => { frise.debris = e.target.checked; if (frise.debris) await chargerDebris(app); montrerPasse(app, true); ecrire(app); } }))),
    h('h2', {}, 'Ce qui est vrai, ce qui est approximatif'),
    h('p', { class: 'note' }, 'Vrai, d’après GCAT : les dates de départ et de retombée, les bases, l’altitude et l’inclinaison de chaque orbite. Approximatif : la place du satellite sur son orbite et l’orientation de celle-ci, tirées au sort, car les positions d’époque ne sont pas dans les fichiers utilisés. Chaque objet garde la même orbite toute sa vie, alors qu’en vrai elle change.'),
    h('p', { class: 'note' }, 'Les losanges sont les bases : jaune pour un tir réussi, rouge pour un tir raté.'));
  requestAnimationFrame(() => { icone(); ecrire(app, true); });
  return vue;
}

export function montrerPasse(app, oui) {
  const { satellites, debris } = app.globe.passe;
  if (satellites) satellites.dessin.visible = oui;
  if (debris) debris.dessin.visible = oui && frise.debris;
  app.globe.redessiner();
}

const TRACES = { lire: 'M6 3.5v17l14-8.5z', pause: 'M5 4h5v16H5zM14 4h5v16h-5z' };
function icone() {
  const b = document.getElementById('lire');
  if (!b) return;
  b.setAttribute('aria-label', frise.lecture ? 'Mettre en pause' : 'Lire la frise');
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', TRACES[frise.lecture ? 'pause' : 'lire']); s.append(p); b.replaceChildren(s);
}
export function jouer(app, oui) {
  if (oui && frise.jour >= frise.fin) aller(app, 0);
  if (oui) pointe = dernierTir(frise.jour);
  frise.lecture = oui;
  icone();
}
// Sauter à une date : les bases qui ont tiré dans les 30 jours d'avant restent allumées.
export function aller(app, jour, tir) {
  frise.jour = Math.max(0, Math.min(frise.fin, jour));
  const { eclat, rate } = app.globe.bases.geo.attributes;
  eclat.array.fill(0);
  pointe = dernierTir(frise.jour);
  for (let k = pointe - 1; k >= 0 && t.jour[k] > frise.jour - 30; k--) if (t.base[k] >= 0) { const e = Math.exp(-(frise.jour - t.jour[k]) / 12); if (e > eclat.array[t.base[k]]) { eclat.array[t.base[k]] = e; rate.array[t.base[k]] = t.res[k] === 2 ? 1 : 0; } }
  finir(app);
  if (tir !== undefined && t.base[tir] >= 0) { const b = app.bases[t.base[tir]]; app.globe.voler(b.lat * 0.7, b.lon, app.globe.distancePour(1.12)); }
  ecrire(app, true, tir);
}
function finir(app) {
  const { eclat, rate } = app.globe.bases.geo.attributes;
  app.bases.forEach((b, k) => { if (b.premier === null || b.premier > frise.jour) eclat.array[k] = -1; else if (eclat.array[k] < 0) eclat.array[k] = 0; });
  eclat.needsUpdate = rate.needsUpdate = true;
  app.globe.u.jour.value = frise.jour;
  app.globe.redessiner();
}
// Une image de la frise. Renvoie vrai si quelque chose bouge.
export function avancer(app, dt) {
  if (!moinsDeMouvement.matches) app.globe.u.phase.value += dt * 240;
  if (frise.lecture) {
    frise.jour = Math.min(frise.fin, frise.jour + dt * ALLURES[frise.allure][0]);
    const { eclat, rate } = app.globe.bases.geo.attributes, f = Math.exp(-dt / 0.35);
    for (let k = 0; k < eclat.array.length; k++) if (eclat.array[k] > 0) eclat.array[k] *= f;
    for (; pointe < t.jour.length && t.jour[pointe] <= frise.jour; pointe++) { const b = t.base[pointe]; if (b >= 0) { eclat.array[b] = 1; rate.array[b] = t.res[pointe] === 2 ? 1 : 0; } }
    finir(app);
    if (frise.jour >= frise.fin) jouer(app, false);
    ecrire(app);
  }
  return !moinsDeMouvement.matches || frise.lecture;
}

function ecrire(app, force, tir) {
  const date = document.getElementById('f-date'), m = performance.now();
  if (!date) { document.getElementById('approx').textContent = `${dateLongue(Math.floor(frise.jour))}, positions approximatives`; return; } // une fiche cache la frise : la date passe en haut
  document.getElementById('curseur').value = frise.jour;
  if (!force && frise.lecture && m - texteA < 110) return;
  texteA = m;
  const j = Math.floor(frise.jour), a = dateDuJour(j).getUTCFullYear(), k = tir ?? dernierTir(frise.jour) - 1;
  document.getElementById('approx').textContent = 'Positions approximatives';
  date.textContent = dateLongue(j);
  document.getElementById('curseur').setAttribute('aria-valuetext', dateLongue(j));
  document.getElementById('f-compte').textContent = `${pluriel(sommes.satellites[j], 'satellite')} en orbite${frise.debris && sommes.debris ? `, ${pluriel(sommes.debris[j], 'étage ou débris', 'étages et débris')}` : ''}`;
  if (k >= 0) {
    const base = t.base[k] >= 0 ? app.bases[t.base[k]].nom : 'lieu inconnu';
    document.getElementById('f-tir').replaceChildren(`${a} : ${pluriel(annees[a - 1957]?.[0] ?? 0, 'lancement')}, ${pluriel(annees[a - 1957]?.[1] ?? 0, 'raté')}. Dernier tir : `, h('b', {}, t.nom[k] || t.fusees[t.fusee[k]]), `, ${t.fusees[t.fusee[k]]}, ${base}${t.res[k] === 2 ? ' (raté)' : ''}.`);
  }
  if (force || m - dessinA > 200) { dessinA = m; barres(); }
}

// Une barre par année : tirs réussis en bleu, ratés en rouge au-dessus.
function barres() {
  const c = document.getElementById('f-barres'), r = Math.min(2, devicePixelRatio || 1), L = c.clientWidth, H = c.clientHeight;
  if (!L) return;
  if (c.width !== Math.round(L * r)) { c.width = Math.round(L * r); c.height = Math.round(H * r); }
  const g = c.getContext('2d'), max = Math.max(...annees.map((a) => a?.[0] ?? 0)), courant = dateDuJour(frise.jour).getUTCFullYear() - 1957;
  const s = getComputedStyle(c), teinte = (nom) => s.getPropertyValue(`--barre${nom}`), [ici, avant, apres, rate, rateApres] = ['-ici', '', '-suite', '-ratee', '-ratee-suite'].map(teinte);
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, L, H);
  annees.forEach((a, k) => {
    if (!a) return;
    const x0 = Math.max(0, versJour(Date.UTC(1957 + k, 0, 1))) / frise.fin * L, x1 = Math.min(frise.fin, versJour(Date.UTC(1958 + k, 0, 1))) / frise.fin * L;
    const e = Math.max(1, x1 - x0 - 1.2), hb = (a[0] - a[1]) / max * (H - 6), hr = a[1] / max * (H - 6);
    g.fillStyle = k === courant ? ici : k < courant ? avant : apres; g.fillRect(x0, H - hb, e, hb);
    g.fillStyle = k <= courant ? rate : rateApres; g.fillRect(x0, H - hb - hr, e, hr);
  });
}
