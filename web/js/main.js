// Chef d'orchestre : charge les données, relie le globe, le panneau et les onglets.
import { creerGlobe } from './globe.js';
import { chargerMeta, meta, charger, preparerCalcul, calculer } from './donnees.js';
import { horloge } from './horloge.js';
import { poser, auMoins, remplir, surTaille, toutEnHaut } from './feuille.js';
import { filtres, trier, effacer, vueDirect } from './direct.js';
import { vueFiche, rafraichir } from './fiche.js';
import { brancherRecherche } from './recherche.js';
import { vueBases, vueBase } from './bases.js';
import { frise, vueTemps, montrerPasse, jouer, aller, avancer, preparerFrise } from './temps.js';
import { vueCiel, vuePassagesDe, rafraichirCiel, choisirIci, lieuGarde } from './ciel.js';
import { vueCroisements, vueCroisement, preparerCroisement, avancerScene, rafraichirCroisements } from './croisements.js';
import { relire, tourner, trouver, vueTir, vueDecollages, nouveaux, arreterFilm, avancerFilm, lacherFilm, brancherFilm } from './decollages.js';
import { h, nombre, recadreur } from './outils.js';

const $ = (id) => document.getElementById(id);
const dire = (texte) => { $('message').textContent = texte; };
const FIGE = Date.UTC(2026, 2, 20, 12); // heure fixe utilisée pour l'orientation du globe dans la frise
const app = { vue: 'direct', selection: null, croisement: null, decollages: null, base: -1, panneauHaut: toutEnHaut, actifs: null, autres: null, bases: [], lieu: lieuGarde(), visiblesActifs: 0, visiblesAutres: 0, choixLieu: false };

// --- couches en direct : une position clé par minute, calculée d'avance par le fil de calcul ---
async function cle(c, ms) {
  const tampon = c.libre;
  c.libre = null;
  const r = await calculer('cle', { nom: c.nom, ms, tampon }, tampon ? [tampon.buffer] : []);
  app.dureeCalcul = r.duree;
  return r;
}
async function recharger(c, ms, pas) {
  c.attente = true; c.prochaine = null;
  try {
    const t0 = Math.floor(ms / pas) * pas, a = await cle(c, t0), b = await cle(c, t0 + pas);
    app.globe.poserCle(c, 0, a.ms, a.t); app.globe.poserCle(c, 1, b.ms, b.t);
    c.libre = b.t;
  } catch { c.panne = true; dire('Le calcul des positions a échoué. Recharge la page.'); }
  c.attente = false;
}
function entretenir(c, ms) {
  if (c.panne || c.attente) return;
  const pas = horloge.vitesse > 60 ? 180000 : 60000, [a, b] = c.temps, tot = Math.min(a, b), tard = Math.max(a, b);
  if (!(ms >= tot && ms <= tard)) {
    if (c.prochaine && ms > tard && c.prochaine.ms >= ms) { // la minute est finie : la suivante est déjà prête
      app.globe.poserCle(c, a < b ? 0 : 1, c.prochaine.ms, c.prochaine.t);
      c.libre = c.prochaine.t; c.prochaine = null;
    } else recharger(c, ms, pas);
    return;
  }
  if (c.prochaine) return;
  c.attente = true;
  cle(c, tard + pas).then((r) => { c.prochaine = { ms: r.ms, t: r.t }; }).catch(() => { c.panne = true; }).finally(() => { c.attente = false; });
}

app.filtrer = () => {
  const g = app.globe, s = app.selection, base = app.base >= 0;
  for (const nom of ['actifs', 'autres']) {
    const c = g.couches[nom];
    if (!c) continue;
    const oui = nom === 'actifs' || filtres.autres || base;
    const n = oui ? trier(app[nom], c.vis.array) : (c.vis.array.fill(0), 0);
    app[nom === 'actifs' ? 'visiblesActifs' : 'visiblesAutres'] = n;
    if (nom === 'actifs') for (const id of nouveaux(app)) { const k = c.rang.get(id); if (c.vis.array[k]) c.vis.array[k] = 2; } // entourés d'un cercle
    if (s?.couche === nom) c.vis.array[s.k] ||= 1; // le satellite choisi reste toujours visible
    c.vis.needsUpdate = true;
    c.dessin.visible = app.vue !== 'temps' && !app.croisement && (oui || s?.couche === nom);
  }
  g.redessiner();
  if ((filtres.autres || base) && !app.autres) chargerAutres().then(() => { app.filtrer(); app.redessinerVue(true); }).catch(() => dire('Les satellites éteints n’ont pas pu être chargés.'));
};
let promesseAutres = null;
function chargerAutres() {
  promesseAutres ??= preparerCalcul('autres').then((d) => { app.globe.ajouterCouche('autres', d); app.globe.couches.autres.dessin.visible = false; app.autres = d; });
  promesseAutres.catch(() => { promesseAutres = null; });
  return promesseAutres;
}

// --- navigation ---
let version = 0; // évite qu'un panneau lent remplace un panneau plus récent
app.redessinerVue = async (garder) => {
  const v = ++version, s = app.selection ?? app.sansPosition;
  let n;
  try {
    if (s?.passages) n = await vuePassagesDe(app, s.id, s.nom, () => { s.passages = false; app.redessinerVue(); });
    else if (s) n = await vueFiche(app, s.id, fermerSat);
    else if (app.croisement) n = vueCroisement(app, fermerCroisement);
    else if (app.decollages === 'liste') n = vueDecollages(app, fermerDecollages);
    else if (app.decollages) n = vueTir(app, app.decollages, fermerDecollages, app.depuisListe && 'Retour à la liste');
    else if (app.vue === 'croisements') n = await vueCroisements(app);
    else if (app.vue === 'direct') n = vueDirect(app);
    else if (app.vue === 'bases') n = app.base >= 0 ? await vueBase(app, app.base, fermerBase) : vueBases(app);
    else if (app.vue === 'temps') n = await vueTemps(app);
    else n = vueCiel(app);
  } catch (e) { console.error(e); n = h('p', { class: 'note' }, 'Cette partie n’a pas pu être chargée. Vérifie ta connexion, puis réessaie.'); }
  if (v !== version) return;
  remplir(n, garder);
  if (s && !s.passages) rafraichir(s.id);
};

function adresse() {
  const s = app.selection ?? app.sansPosition;
  const h2 = s ? `sat=${s.id}` : app.decollages === 'liste' ? 'decollages' : app.decollages ? `decollage=${app.decollages}` : app.base >= 0 ? `base=${app.bases[app.base].id}` : app.vue !== 'direct' ? `vue=${app.vue}` : '';
  history.replaceState(null, '', h2 ? `#${h2}` : location.pathname + location.search);
}

function lacherSat() {
  app.selection = app.sansPosition = null;
  app.globe.tracer(null); app.globe.lacher();
  app.globe.u.attenue.value = 1;
  $('etiquette').hidden = true;
}
// --- décollages : la liste, ou la fiche d'un tir ---
app.ouvrirDecollages = () => montrerDecollages('liste');
app.ouvrirTir = (id, depuis) => montrerDecollages(id, depuis === 'liste');
async function montrerDecollages(quoi, depuisListe = false) {
  arreterFilm(app);
  if (!['direct', 'bases'].includes(app.vue)) await changerVue('direct');
  if (app.selection || app.sansPosition) { lacherSat(); app.filtrer(); }
  app.decollages = quoi; app.depuisListe = depuisListe;
  const t = quoi === 'liste' ? null : trouver(quoi);
  app.globe.montrerLieu(t?.lat === undefined ? null : t); // un anneau bleu sur la base
  if (t?.lat !== undefined) app.globe.voler(t.lat, t.lon, app.globe.distancePour(1.12));
  auMoins('milieu'); adresse();
  await app.redessinerVue();
}
function fermerDecollages() {
  if (app.depuisListe) return app.ouvrirDecollages();
  arreterFilm(app); app.decollages = null; app.globe.montrerLieu(null); adresse(); app.redessinerVue();
}
// --- scène d'un passage rapproché : le globe laisse la place à deux satellites ---
app.ouvrirCroisement = async (p, auPlusPres) => {
  let c;
  try { c = await preparerCroisement(p); } catch (e) { console.error(e); return dire('La scène n’a pas pu être préparée.'); }
  if (app.vue !== 'croisements') return;
  if (auPlusPres) { c.film = null; c.s = 0; }
  app.croisement = c;
  app.globe.croiser(c);
  $('heure').hidden = true; $('instant').hidden = false;
  poser('milieu'); // même s'il était tout en haut : sinon le panneau cacherait la scène
  app.filtrer();
  await app.redessinerVue();
};
function quitterScene() {
  if (!app.croisement) return;
  app.croisement = null;
  app.globe.croiser(null);
  $('heure').hidden = false; $('instant').hidden = $('etiquette').hidden = $('etiquette-b').hidden = true;
}
function fermerCroisement() { quitterScene(); app.filtrer(); app.redessinerVue(); }
function fermerSat() {
  const p = app.depuis; // la fiche a été ouverte depuis une scène : on y revient
  lacherSat(); app.filtrer(); adresse();
  if (p) app.ouvrirCroisement(p, true); else app.redessinerVue();
}
function marquerBase(k) { const c = app.globe.bases.geo.attributes.choisi; c.array.fill(0); if (k >= 0) c.array[k] = 1; c.needsUpdate = true; }
function fermerBase() { app.base = filtres.base = -1; marquerBase(-1); app.filtrer(); adresse(); app.redessinerVue(); }

async function changerVue(nom) {
  const avant = app.vue;
  app.depuis = null;
  if (app.selection || app.sansPosition) lacherSat();
  quitterScene(); arreterFilm(app); app.decollages = null;
  if (app.base >= 0) { app.base = filtres.base = -1; marquerBase(-1); }
  app.vue = nom; if (app.choixLieu) choisirLieu(false); dire('');
  for (const b of document.querySelectorAll('.onglets button')) { if (b.dataset.vue === nom) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  const g = app.globe, passe = nom === 'temps';
  if (avant === 'temps' && !passe) { jouer(app, false); montrerPasse(app, false); g.bases.geo.attributes.eclat.array.fill(0); g.bases.geo.attributes.eclat.needsUpdate = true; }
  $('heure').hidden = passe; $('approx').hidden = !passe;
  g.u.plein.value = passe ? 1 : 0;
  g.bases.dessin.visible = passe || nom === 'bases';
  g.montrerLieu(nom === 'ciel' ? app.lieu : null);
  if (nom !== 'direct') g.voler(g.oeil.lat, g.oeil.lon, g.distancePour(1.12));
  if (nom === 'ciel' && app.lieu) g.voler(app.lieu.lat, app.lieu.lon, g.distancePour(1.12));
  if (passe) { dire('Chargement de l’histoire…'); try { await preparerFrise(app); dire(''); } catch { dire('L’histoire n’a pas pu être chargée.'); return; } if (app.vue !== 'temps') return; montrerPasse(app, true); aller(app, frise.jour); }
  app.filtrer(); adresse();
}
app.allerVue = async (nom) => { auMoins('milieu'); await changerVue(nom); await app.redessinerVue(); };

app.ouvrirBase = async (k) => {
  if (app.vue !== 'bases') await changerVue('bases');
  else if (app.selection || app.sansPosition) lacherSat();
  arreterFilm(app); app.decollages = null; app.globe.montrerLieu(null);
  effacer(); // une base se regarde sans autre filtre
  app.base = filtres.base = k; marquerBase(k);
  app.filtrer(); adresse();
  auMoins('milieu');
  const b = app.bases[k];
  app.globe.voler(b.lat, b.lon, app.globe.distancePour(1.12));
  await app.redessinerVue();
};

app.ouvrirSat = async (id, depuis = null) => {
  const g = app.globe;
  quitterScene(); arreterFilm(app);
  app.depuis = depuis;
  auMoins('milieu');
  if (g.suit) g.lacher(); // on arrête de suivre l'ancien satellite, sans couper un vol vers une base
  g.tracer(null); app.selection = app.sansPosition = null;
  if (app.vue === 'temps') {
    for (const nom of ['satellites', 'debris']) { const c = g.passe[nom]; if (c?.rang.has(id)) app.selection = { id, passe: nom, k: c.rang.get(id) }; }
    if (app.selection) { const c = g.passe[app.selection.passe]; if (c.vis[app.selection.k]) g.tracer(g.orbitePasse(c, app.selection.k), c.d.type[app.selection.k] ? 9 : c.d.role[app.selection.k]); app.selection.nom = c.d.nom[app.selection.k]; } else await changerVue('direct');
  }
  if (!app.selection) {
    let nom = 'actifs', k = g.couches.actifs.rang.get(id);
    if (k === undefined) { try { await chargerAutres(); nom = 'autres'; k = g.couches.autres.rang.get(id); } catch { /* fiche sans position */ } }
    if (k === undefined) app.sansPosition = { id };
    else {
      const d = app[nom], a = Math.cbrt(398600.4418 / (d.n[k] * 2 * Math.PI / 86400) ** 2) / 6378.137;
      app.selection = { id, couche: nom, k, nom: d.nom[k] };
      calculer('orbite', { id, ms: horloge.maintenant() }).then((r) => { if (app.selection?.id === id && r.t) g.tracer(r.t, d.type[k] ? 9 : d.role[k]); });
      calculer('etat', { id, ms: horloge.maintenant() }).then((e) => { if (app.selection?.id === id && e) g.voler(e.lat, e.lon, Math.min(30, g.distancePour(a * (1 + d.e[k]) + 0.05)), true); app.majSuivre(); });
    }
  }
  g.u.attenue.value = app.selection ? 0.55 : 1;
  $('etiquette').textContent = app.selection?.nom ?? '';
  app.filtrer(); adresse();
  await app.redessinerVue();
};
app.majSuivre = () => $('suivre')?.setAttribute('aria-pressed', String(app.globe.suit));
app.suivre = (oui) => { if (oui) app.globe.voler(app.globe.oeil.lat, app.globe.oeil.lon, app.globe.oeil.dist, true); else app.globe.lacher(); };
app.voirEnDirect = async (id) => { await changerVue('direct'); await app.ouvrirSat(id); };
app.voirDansLeTemps = async (id) => {
  await changerVue('temps');
  const hs = await charger('histoire-satellites');
  let nom = 'satellites', k = hs.id.indexOf(id), d = hs;
  if (k < 0) { d = await charger('histoire-debris'); nom = 'debris'; k = d.id.indexOf(id); if (k >= 0) { if (!app.globe.passe.debris) app.globe.ajouterPasse('debris', d); frise.debris = true; montrerPasse(app, true); } }
  if (k >= 0) aller(app, Math.max(d.debut[k], 0), nom === 'satellites' && d.tir[k] >= 0 ? d.tir[k] : undefined);
  await app.ouvrirSat(id);
};
app.passagesDe = async (id, nom) => {
  if (!app.lieu) { await app.allerVue('ciel'); return; }
  Object.assign(app.selection, { passages: true, nom });
  await app.redessinerVue(); auMoins('milieu');
};
// Les satellites s'effacent presque, pour laisser voir les continents, et la consigne monte pour ne rien cacher.
app.attendreLieu = () => { choisirLieu(true); poser('bas'); dire('Touche ton lieu sur le globe'); };
function choisirLieu(oui) { app.choixLieu = oui; $('message').classList.toggle('haut', oui); app.globe.u.attenue.value = oui ? 0.12 : 1; app.globe.redessiner(); }

// --- étiquette, vitesse du temps, boucle ---
function etiqueter(r) {
  const e = $('etiquette'), visible = r && !r.cache;
  e.hidden = !visible;
  if (visible) e.style.transform = `translate(${Math.round(Math.min(r.x + 17, innerWidth - e.offsetWidth - 8))}px, ${Math.round(r.y - 13)}px)`;
}
// Les noms des deux satellites d'une scène : le plus haut au point de croisement a son nom au-dessus, l'autre en dessous.
function etiqueterDuo([a, b]) {
  const c = app.croisement;
  if (c.s === 0 || c.aDessus === undefined) c.aDessus = a.y <= b.y;
  [[a, $('etiquette'), c.aDessus, 0], [b, $('etiquette-b'), !c.aDessus, 1]].forEach(([r, e, dessus, k]) => {
    e.hidden = !r.devant;
    if (e.textContent !== c.noms[k]) e.textContent = c.noms[k];
    const x = Math.max(8, Math.min(innerWidth - e.offsetWidth - 8, r.x - e.offsetWidth / 2)), y = dessus ? r.y - 16 - e.offsetHeight : r.y + 16;
    e.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  });
}
function ecrireHeure() {
  const v = horloge.vitesse, d = new Date(horloge.maintenant());
  $('heure').classList.toggle('accelere', v > 1);
  $('heure-texte').textContent = v === 1 ? `En direct, ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : `×${v}, ${d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
  $('heure').setAttribute('aria-label', v === 1 ? 'En direct. Toucher pour accélérer le temps 60 fois' : v === 60 ? 'Temps accéléré 60 fois. Toucher pour 300 fois' : 'Temps accéléré 300 fois. Toucher pour revenir au direct');
}
let avantImage = performance.now(), seconde = 0, tours = 0, debutTours = 0, travail = 0;
const pauses = []; // [moment, durée] des 5 dernières secondes, seulement avec ?mesure
let taille = `${innerWidth} ${innerHeight}`; // celle que la page connaît
function image(t) {
  requestAnimationFrame(image);
  if (app.modeCiel) { avantImage = debutTours = t; tours = 0; return; } // le Mode ciel couvre tout : inutile de dessiner le globe
  const dt = Math.min(0.1, Math.max(0, (t - avantImage) / 1000)), ms = horloge.maintenant(), passe = app.vue === 'temps' && frise.pret;
  if (app.mesure) { pauses.push([t, t - avantImage]); while (t - pauses[0][0] > 5000) pauses.shift(); }
  avantImage = t;
  if (!passe) for (const c of Object.values(app.globe.couches)) if (c.dessin.visible) entretenir(c, ms);
  const scene = app.croisement && avancerScene(app, dt), film = avancerFilm(app), anime = passe ? avancer(app, dt) : scene ? app.croisement.film !== null : film || horloge.vitesse > 1;
  const t0 = performance.now(), r = app.globe.dessiner(passe ? FIGE : scene || ms, anime, app.selection);
  tours++; travail = Math.max(travail * 0.98, performance.now() - t0);
  if (r?.duo && app.croisement) { etiqueterDuo(r.duo); $('instant').textContent = new Date(scene).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }); } else if (r) etiqueter(r.repere);
  if (t - seconde > (horloge.vitesse > 1 ? 300 : 1000)) {
    seconde = t;
    if (!passe) ecrireHeure();
    tourner(app);
    if (`${innerWidth} ${innerHeight}` !== taille) dispatchEvent(new Event('resize')); // iOS annonce parfois la rotation avant d'avoir changé la taille
    if (app.selection?.couche && !app.selection.passages) rafraichir(app.selection.id);
    else if (app.vue === 'ciel' && !app.selection) rafraichirCiel(app);
    else if (app.vue === 'croisements' && !app.selection) rafraichirCroisements(app);
    if (app.mesure) app.mesure.textContent = `${app.globe.mesure.ips} images/s (écran ${nombre(tours / (t - debutTours) * 1000)}) · ${nombre(app.globe.mesure.points)} points · dessin ${nombre(travail, 1)} ms · calcul ${nombre(app.dureeCalcul ?? 0, 1)} ms · pause ${nombre(Math.max(...pauses.map((p) => p[1])))} ms · finesse ${app.globe.mesure.ratio}. ${app.ouverture}`;
    tours = 0; debutTours = t;
  }
}

async function demarrer() {
  const etapes = [], note = (nom) => etapes.push(`${nom} ${nombre(performance.now())}`); // lues avec ?mesure
  note('code');
  let globe;
  try { globe = app.globe = creerGlobe($('globe')); } catch { return dire('Ce navigateur ne sait pas afficher la 3D (WebGL). Essaie avec un navigateur plus récent.'); }
  const { passage } = globalThis, arrive = passage.arrivee && !passage.arrivee.sansZoom; // on vient de Panoptès : même cadrage que lui
  globe.oeil.lon = -new Date().getTimezoneOffset() / 4; // devine le bon côté de la Terre avec le fuseau horaire, sans demander la position
  surTaille((m) => globe.marges(m));
  poser('bas');
  globe.oeil.dist = globe.distancePour(1.12);
  if (arrive) globe.placer(passage.cadre());
  if (passage.arrivee) globe.terrePrete.catch(() => {}).then(() => { globe.dessiner(horloge.maintenant()); passage.montrer(); }); // la Terre suffit, les satellites arrivent ensuite
  try {
    await chargerMeta(); note('infos');
    const [d, b] = await Promise.all([preparerCalcul('actifs'), charger('bases')]);
    app.actifs = d; app.bases = b; note('données');
    globe.ajouterCouche('actifs', d); globe.ajouterBases(b);
    await globe.preparer(); note('carte graphique');
  } catch (e) { console.error(e); return dire('Les données n’ont pas pu être chargées. Vérifie ta connexion, puis recharge la page.'); }
  dire('');
  if (new URLSearchParams(location.search).has('mesure')) { app.mesure = h('p', { class: 'mesure' }); document.querySelector('.pastilles').append(app.mesure); window.orbitarium = app; }

  const debout = () => innerHeight >= innerWidth, recadrer = recadreur(debout());
  addEventListener('resize', () => { taille = `${innerWidth} ${innerHeight}`; });
  addEventListener('resize', () => { const d = recadrer(debout(), globe.oeil.dist, globe.distancePour(1.12)); if (d !== null) { globe.lacher(); globe.oeil.dist = d; globe.redessiner(); } }); // téléphone tourné ou plié : le globe est recadré

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => app.redessinerVue(true)); // les dessins du panneau reprennent les couleurs du nouveau mode
  for (const b of document.querySelectorAll('.onglets button')) b.addEventListener('click', () => app.allerVue(b.dataset.vue));
  $('heure').addEventListener('click', () => { horloge.regler({ 1: 60, 60: 300, 300: 1 }[horloge.vitesse]); ecrireHeure(); globe.redessiner(); });
  brancherRecherche((id) => app.ouvrirSat(id));
  brancherFilm(app);
  globe.surPrise(() => { app.majSuivre(); lacherFilm(); });
  globe.surTap((x, y, rayon) => {
    if (app.croisement) return;
    if (app.choixLieu) { const l = globe.sousDoigt(x, y); if (l) { choisirLieu(false); dire(''); choisirIci(app, l); auMoins('milieu'); } return; }
    const r = globe.toucher(x, y, rayon);
    if (!r) { if (app.selection || app.sansPosition) fermerSat(); return; }
    if (r.base !== undefined) return app.ouvrirBase(r.base);
    app.ouvrirSat(r.couche ? app[r.couche].id[r.k] : globe.passe[r.passe].d.id[r.k]);
  });

  const q = new URLSearchParams(location.hash.slice(1));
  await changerVue(['bases', 'temps', 'croisements', 'ciel'].includes(q.get('vue')) ? q.get('vue') : 'direct');
  globe.lacher();
  if (!arrive) globe.oeil.dist = globe.distancePour(1.12);
  if (app.lieu && !arrive) { globe.oeil.lat = app.lieu.lat; globe.oeil.lon = app.lieu.lon; } // le globe s'ouvre chez l'utilisateur s'il a déjà choisi son lieu
  ecrireHeure();
  avantImage = performance.now(); requestAnimationFrame(image); note('image');
  app.ouverture = `Ouverture (ms) : ${etapes.join(', ')}`;
  if (arrive) { await passage.fin; globe.liberer(); globe.voler(globe.oeil.lat, globe.oeil.lon, globe.distancePour(1.12)); } // puis on recule : l'inverse du départ
  const liste = relire(app); // sans attendre : la ligne « Prochain décollage » arrive quand elle est prête
  if (q.get('sat')) await app.ouvrirSat(Number(q.get('sat')));
  else if (q.get('base') && app.bases.some((b) => b.id === q.get('base'))) await app.ouvrirBase(app.bases.findIndex((b) => b.id === q.get('base')));
  else if (q.get('decollage') || q.has('decollages')) { await liste; if (q.get('decollage')) await app.ouvrirTir(q.get('decollage')); else await app.ouvrirDecollages(); }
  else { if (app.vue !== 'direct') auMoins('milieu'); await app.redessinerVue(); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); // sans lui, le site marche quand même, mais pas hors connexion
  passage.brancher({
    viser: (cadre, duree) => { quitterScene(); arreterFilm(app); dire(''); return globe.viser(cadre, duree); },
    photo: globe.photo,
    revenir: () => { globe.liberer(); globe.u.attenue.value = app.selection ? 0.55 : 1; globe.voler(globe.oeil.lat, globe.oeil.lon, globe.distancePour(1.12)); app.redessinerVue(true); },
  });
}
demarrer();
