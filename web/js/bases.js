// Onglet « Bases » : d'où partent les fusées, et ce qui tourne encore.
import { h, nombre, pluriel, dateLongue } from './outils.js';
import { meta, charger } from './donnees.js';
import { entete } from './feuille.js';
import { entree, tirsDeLaBase } from './decollages.js';

export function vueBases(app) {
  const ordre = app.bases.map((b, k) => [b, k]).filter(([b]) => b.tirs).sort((a, b) => b[0].tirs - a[0].tirs);
  return h('div', {},
    h('h1', {}, `${ordre.length} bases de lancement`),
    h('p', { class: 'sous' }, 'Touche un losange sur le globe, ou choisis dans la liste.'),
    entree(app),
    h('h2', {}, 'Du plus grand au plus petit nombre de tirs'),
    h('div', { class: 'groupe' }, ordre.map(([b, k]) => h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirBase(k) },
      h('span', { class: 'nom' }, b.nom, h('small', {}, b.mer ? 'En mer ou dans les airs' : b.pays)),
      h('span', { class: 'droite' }, pluriel(b.tirs, 'tir'), h('small', {}, `${nombre(b.en_orbite)} en orbite`))))),
    h('p', { class: 'note' }, 'Seuls les tirs orbitaux ou vers l’espace lointain comptent, réussis ou non. Les tirs suborbitaux n’y sont pas. « En orbite » compte les satellites, allumés ou éteints, sans les débris.'));
}

const parTir = new Map();
async function objetsParTir() {
  if (!parTir.size) (await charger('histoire-satellites')).tir.forEach((t, k) => { if (!parTir.has(t)) parTir.set(t, []); parTir.get(t).push(k); });
  return parTir;
}

const RES = ['', 'partiellement réussi', 'raté'];
export async function vueBase(app, k, fermer) {
  const b = app.bases[k], [t, hs, groupes] = await Promise.all([charger('lancements'), charger('histoire-satellites'), objetsParTir()]);
  const tirs = [];
  t.base.forEach((x, i) => { if (x === k && (t.genre[i] === 'O' || t.genre[i] === 'D')) tirs.push(i); });
  tirs.reverse();
  const fusees = new Map(), roles = new Array(9).fill(0);
  for (const i of tirs) {
    fusees.set(t.fusee[i], (fusees.get(t.fusee[i]) ?? 0) + 1);
    for (const s of groupes.get(i) ?? []) if (hs.fin[s] < 0) roles[hs.role[s]]++;
  }
  const liste = h('div', { class: 'groupe' });
  let vus = 0;
  const plus = h('button', { type: 'button', class: 'bouton', onclick: () => suite() }, 'Afficher plus de tirs');
  const detail = (i) => {
    const s = groupes.get(i) ?? [];
    if (!s.length) return h('p', { class: 'ligne sous' }, t.res[i] === 2 ? 'Aucun satellite n’a atteint l’orbite.' : 'Aucun satellite catalogué pour ce tir.');
    return h('div', {}, s.slice(0, 60).map((x) => h('button', { type: 'button', class: 'ligne va', onclick: () => app.ouvrirSat(hs.id[x]) }, h('span', { class: `point r${hs.role[x]}` }), h('span', { class: 'nom' }, hs.nom[x]), h('span', { class: 'val' }, hs.fin[x] < 0 ? 'en orbite' : 'plus en orbite'))),
      s.length > 60 && h('p', { class: 'ligne sous' }, `et ${s.length - 60} autres`));
  };
  const suite = () => {
    for (const i of tirs.slice(vus, vus + 40)) {
      const rang = h('button', { type: 'button', class: 'ligne', 'aria-expanded': 'false', onclick: (e) => {
        const ouvert = rang.getAttribute('aria-expanded') === 'true';
        rang.setAttribute('aria-expanded', String(!ouvert));
        if (ouvert) rang.nextSibling.remove(); else rang.after(detail(i));
        e.stopPropagation();
      } }, h('span', { class: 'nom' }, t.nom[i] || t.fusees[t.fusee[i]], h('small', {}, `${t.date[i]}, ${t.fusees[t.fusee[i]]}`)),
      h('span', { class: 'droite' }, t.res[i] ? RES[t.res[i]] : pluriel(t.sats[i], 'satellite'), t.res[i] !== 2 && t.sats[i] > 0 && h('small', {}, `${nombre(t.restent[i])} encore là`)));
      liste.append(rang);
    }
    vus += 40;
    plus.hidden = vus >= tirs.length;
  };
  suite();
  return h('div', {},
    entete(h('h1', {}, b.nom), h('p', { class: 'sous' }, `${b.mer ? 'Lancements mobiles' : b.pays}, de ${dateLongue(b.premier).slice(-4)} à ${dateLongue(b.dernier).slice(-4)}`), fermer),
    h('div', { class: 'mesures' },
      h('div', {}, h('span', {}, 'Tirs'), h('strong', {}, nombre(b.tirs)), h('span', {}, pluriel(b.rates, 'raté'))),
      h('div', {}, h('span', {}, 'Satellites en orbite'), h('strong', {}, nombre(b.en_orbite)), h('span', {}, pluriel(b.actifs, 'actif'))),
      h('div', {}, h('span', {}, 'Étages et débris'), h('strong', {}, nombre(b.debris)), h('span', {}, 'en orbite'))),
    h('p', { class: 'note' }, app.autres ? `Le globe ne montre que ce qui est parti de cette base et tourne encore : ${nombre(app.visiblesActifs + app.visiblesAutres)} objets avec une position connue.` : 'Chargement des satellites éteints et des débris…'),
    tirsDeLaBase(app, b),
    h('h2', {}, 'Ce qui tourne encore'),
    h('div', { class: 'groupe' }, [1, 2, 3, 4, 5, 6, 7, 8, 0].filter((r) => roles[r]).map((r) => h('div', { class: 'ligne' }, h('span', { class: `point r${r}` }), h('span', { class: 'nom' }, meta.roles[r]), h('span', { class: 'val' }, nombre(roles[r])))), !roles.some(Boolean) && h('p', { class: 'ligne sous' }, 'Plus aucun satellite en orbite.')),
    h('h2', {}, 'Ses fusées'),
    h('div', { class: 'groupe' }, [...fusees].sort((a, c) => c[1] - a[1]).slice(0, 8).map(([f, n]) => h('div', { class: 'ligne' }, h('span', { class: 'nom' }, t.fusees[f]), h('span', { class: 'val' }, pluriel(n, 'tir')))), fusees.size > 8 && h('p', { class: 'ligne sous' }, `et ${fusees.size - 8} autres modèles`)),
    h('h2', {}, 'Ses lancements'), liste, h('div', { class: 'boutons' }, plus),
    h('p', { class: 'note' }, `Source : GCAT (J. McDowell), CC-BY 4.0. Sites regroupés ici : ${Object.values(b.sites).join(' ; ')}.`));
}
