// La recherche : par nom (CelesTrak ou GCAT), par numéro, ou par désignation internationale.
import { h, sansAccent } from './outils.js';
import { charger } from './donnees.js';

const champ = document.getElementById('chercher'), liste = document.getElementById('resultats');
const ALIAS = { spoutnik: 'sputnik', hubble: 'hst', 'station spatiale': 'iss', 'station chinoise': 'css', saliout: 'salyut', soyouz: 'soyuz', kosmos: 'cosmos', tiangong: 'css', progres: 'progress' };
const simplifier = (t) => sansAccent(t).replace(/[^a-z0-9]+/g, ' ').trim(); // « STARLINK-1007 » et « starlink 1007 » : pareil
let index = null, choisi = -1, trouves = [];

async function preparer() {
  if (index) return index;
  const [a, o, hs, t] = await Promise.all([charger('actifs'), charger('autres'), charger('histoire-satellites'), charger('lancements')]);
  const vus = new Map();
  const ajouter = (d, rang) => d.id.forEach((id, k) => {
    if (vus.has(id)) return;
    vus.set(id, { id, nom: d.nom[k], nom2: d.nom2[k], type: d.type[k], role: d.role[k], tir: d.tir[k], rang, etat: rang === 0 ? 'actif' : rang === 2 ? 'éteint' : d.fin[k] >= 0 ? 'plus en orbite' : 'sans position', debut: simplifier(d.nom[k]), texte: ` ${simplifier(`${d.nom[k]} ${d.nom2[k]}`)} ` });
  });
  ajouter(a, 0); ajouter(o, 2); ajouter(hs, 1);
  index = { tout: [...vus.values()], codes: t.code };
  return index;
}

export function chercher({ tout, codes }, saisie) {
  let q = sansAccent(saisie.trim());
  if (!q) return [];
  if (/^\d+$/.test(q)) { const n = Number(q); return tout.filter((s) => String(s.id).startsWith(q) || s.texte.includes(q)).sort((a, b) => (b.id === n) - (a.id === n) || a.rang - b.rang || a.id - b.id).slice(0, 30); }
  const code = q.match(/^(\d{4}-\d{3})[a-z]*$/);
  if (code) { const k = codes.indexOf(code[1]); return tout.filter((s) => s.tir === k && k >= 0).sort((a, b) => a.type - b.type || a.id - b.id).slice(0, 30); }
  q = simplifier(q);
  if (!q) return [];
  const essais = [q, ...Object.entries(ALIAS).filter(([de]) => q.startsWith(de)).map(([de, vers]) => q.replace(de, vers))];
  const notes = [];
  for (const s of tout) {
    let note = 0;
    for (const e of essais) {
      if (!e.split(/\s+/).every((m) => s.texte.includes(m))) continue;
note = Math.max(note, s.debut === e ? 5 : s.texte.startsWith(` ${e} `) ? 4 : s.debut.startsWith(e) ? 3 : s.texte.includes(` ${e}`) ? 2 : 1);
    }
    if (note) notes.push([note * 10 - s.rang * 2 - (s.type ? 12 : 0) - s.nom.length / 40, s]);
  }
  return notes.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id).slice(0, 30).map((n) => n[1]);
}

const TYPES = ['', 'étage de fusée', 'débris', 'objet mal identifié'];
export function brancherRecherche(ouvrir) {
  const fermer = () => { liste.hidden = true; champ.setAttribute('aria-expanded', 'false'); champ.removeAttribute('aria-activedescendant'); choisi = -1; };
  const prendre = (s) => { champ.value = ''; champ.blur(); fermer(); ouvrir(s.id); };
  const montrer = () => {
    liste.hidden = false; champ.setAttribute('aria-expanded', 'true');
    liste.replaceChildren(...(trouves.length ? trouves.map((s, k) => h('li', { role: 'option', id: `r${k}`, 'aria-selected': String(k === choisi), onclick: () => prendre(s) },
      h('span', { class: `point ${s.type ? 'debris' : `r${s.role}`}` }), h('span', {}, s.nom, s.nom2 && sansAccent(s.nom2) !== sansAccent(s.nom) && h('small', {}, ` ${s.nom2}`)), h('small', {}, s.type ? TYPES[s.type] : s.etat)))
      : [h('li', { class: 'vide' }, 'Aucun objet trouvé. Essaie un nom anglais, comme Sputnik ou Hubble.')]));
    if (choisi >= 0) { champ.setAttribute('aria-activedescendant', `r${choisi}`); document.getElementById(`r${choisi}`)?.scrollIntoView({ block: 'nearest' }); }
  };
  champ.addEventListener('focus', () => preparer().catch(() => {}));
  champ.addEventListener('input', async () => {
    const q = champ.value;
    if (!q.trim()) return fermer();
    try {
      const i = await preparer();
      if (champ.value !== q) return;
      trouves = chercher(i, q); choisi = -1; montrer();
    } catch { liste.hidden = false; liste.replaceChildren(h('li', { class: 'vide' }, 'La liste n’a pas pu être chargée. Vérifie ta connexion.')); }
  });
  champ.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { champ.value = ''; fermer(); } else if (e.key === 'Enter' && trouves.length && !liste.hidden) prendre(trouves[Math.max(0, choisi)]);
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && trouves.length) { choisi = (choisi + (e.key === 'ArrowDown' ? 1 : -1) + trouves.length) % trouves.length; montrer(); e.preventDefault(); }
  });
  document.getElementById('globe').addEventListener('pointerdown', () => { fermer(); champ.blur(); });
}
export { preparer };
