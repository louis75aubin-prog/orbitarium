// « Mode ciel », étape 1 : un écran d'essai qui montre où vise le dos du téléphone, et avec quelle erreur.
// Les capteurs s'allument après un appui sur le bouton et s'éteignent dès qu'on quitte l'écran.
import { h, nombre, pluriel, direction, croix } from './outils.js';
import { calculer } from './donnees.js';
import { creerVisee, moyenne, erreur, tour } from './visee.js';
import { declinaison, annee, FIN } from './magnetisme.js';

const CLE = 'orbitarium.reperes';
const BONNE = 10, MOYENNE = 20; // degrés : limites choisies ici pour dire « bonne », « moyenne » ou « mauvaise »
const lireReperes = () => { try { const l = JSON.parse(localStorage.getItem(CLE)); return Array.isArray(l) ? l : []; } catch { return []; } };
const garderReperes = (l) => { try { if (l.length) localStorage.setItem(CLE, JSON.stringify(l)); else localStorage.removeItem(CLE); } catch { /* navigation privée */ } };

const REFUS = 'Tu as refusé l’accès aux capteurs, aucun souci : la carte du ciel marche sans. Si tu changes d’avis, ferme complètement le navigateur (ou l’appli Orbitarium), rouvre-le, puis touche à nouveau le bouton.';
const ABSENT = 'Cet appareil ne donne pas son orientation. Le Mode ciel demande un téléphone avec une boussole. La carte du ciel marche partout.';
const RATE = 'La question n’a pas pu s’afficher. Touche à nouveau le bouton.';

// À appeler directement depuis l'appui sur le bouton : sinon l'iPhone refuse de poser la question.
async function autoriser() {
  const D = globalThis.DeviceOrientationEvent;
  if (!D) return ABSENT;
  if (typeof D.requestPermission !== 'function') return null; // Android : pas de question
  try { return await D.requestPermission() === 'granted' ? null : REFUS; } catch { return RATE; }
}

// Écoute l'orientation. Renvoie la fonction qui coupe tout.
function ecouter(recevoir) {
  const nom = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  const f = (e) => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return; // un ordinateur envoie parfois un message vide
    recevoir({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, cap: e.webkitCompassHeading, precision: e.webkitCompassAccuracy, absolu: e.absolute === true && e.webkitCompassHeading === undefined });
  };
  addEventListener(nom, f);
  return () => removeEventListener(nom, f);
}

const deg = (x, dec = 0) => `${nombre(Math.abs(x) < 0.5 * 10 ** -dec ? 0 : x, dec)}°`;
const signe = (x, plus, moins) => (Math.abs(x) < 0.5 ? null : `${deg(Math.abs(x))} trop ${x > 0 ? plus : moins}`);
const phraseErreur = (r) => [signe(r.az, 'à droite', 'à gauche'), signe(r.haut, 'haut', 'bas')].filter(Boolean).join(', ') || 'moins de 1° d’erreur';
const moy = (l) => l.reduce((s, x) => s + x, 0) / l.length;

// Une règle qui défile sous un trait fixe : on voit tout de suite si l'affichage traîne derrière le téléphone.
const NOMS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
function dessinerRegle(c, az) {
  const L = c.clientWidth, H = c.clientHeight, r = Math.min(3, devicePixelRatio || 1);
  if (!L) return;
  if (c.width !== Math.round(L * r)) { c.width = Math.round(L * r); c.height = Math.round(H * r); }
  const g = c.getContext('2d'), pas = L / 90; // 90° visibles
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, L, H);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  if (az !== null) for (let d = Math.ceil((az - 50) / 5) * 5; d <= az + 50; d += 5) {
    const x = L / 2 + (d - az) * pas, v = tour(d), nom = NOMS[v], grand = v % 15 === 0;
    g.fillStyle = grand ? '#fff' : '#8e8e93'; g.fillRect(x - 1, 0, 2, grand ? 16 : 9);
    if (nom) { g.font = '700 17px -apple-system, sans-serif'; g.fillText(nom, x, 38); } else if (grand) { g.font = '13px -apple-system, sans-serif'; g.fillStyle = '#aeaeb2'; g.fillText(`${v}°`, x, 36); }
  }
  g.fillStyle = '#ff9f0a'; g.fillRect(L / 2 - 1.5, 0, 3, 24);
}

let ouvert = false;
export async function ouvrirModeCiel(app, dire) {
  if (ouvert) return;
  ouvert = true; dire('');
  const refus = await autoriser();
  if (refus) { ouvert = false; return dire(refus); }

  const lieu = app.lieu, nord = declinaison(lieu.lat, lieu.lon, Date.now());
  let visee = creerVisee(), couper = null, recus = 0, cadence = 0, dernier = null, image = 0, seconde = performance.now(), secondes = 0, mesure = null, astres = [], reperes = lireReperes();
  const e = {}; // les morceaux de l'écran qui changent
  const el = (nom, balise, props, ...enfants) => (e[nom] = h(balise, props, ...enfants));

  // --- capteurs ---
  const allumer = () => {
    if (couper) return;
    visee = creerVisee(); // en se rallumant, l'iPhone repart d'un zéro différent : on oublie l'ancien
    couper = ecouter((m) => {
      const t = performance.now(), reste = mesure ? mesure.fin - t : -1;
      recus++; dernier = m; visee.recevoir(m, t);
      if (reste < 0 || reste > 1000) return;
      const s = visee.etat(performance.now(), nord); // dernière seconde du compte à rebours : on note chaque visée
      if (s.az !== null) mesure.visees.push({ az: s.az, haut: s.haut });
    });
  };
  const eteindre = () => { couper?.(); couper = null; annulerMesure(); };
  const selonPage = () => { if (document.hidden) eteindre(); else allumer(); };

  // --- écran ---
  const boite = h('div', { class: 'mode', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Mode ciel, essai des capteurs', onkeydown: (ev) => { if (ev.key === 'Escape') fermer(); } },
    h('div', { class: 'mode-tete' }, h('h1', {}, 'Mode ciel', h('small', {}, 'Essai des capteurs')), el('croix', 'button', { type: 'button', class: 'fermer', 'aria-label': 'Quitter et éteindre les capteurs', onclick: () => fermer() }, croix())),
    h('div', { class: 'mode-corps' },
      h('section', { class: 'mode-visee' },
        h('p', { class: 'mode-nom' }, 'Direction'), el('az', 'p', { class: 'mode-grand' }, '…'), el('cote', 'p', { class: 'mode-mot' }, ' '),
        el('regle', 'canvas', { class: 'mode-regle', 'aria-hidden': 'true' }),
        h('p', { class: 'mode-nom' }, 'Hauteur'), el('haut', 'p', { class: 'mode-grand' }, '…'), el('sens', 'p', { class: 'mode-mot' }, ' ')),
      h('section', {},
        el('etat', 'div', { class: 'mode-etat' }, el('pastille', 'span', { class: 'mode-pastille' }), h('div', {}, el('precision', 'strong', {}, 'Boussole : en attente'), el('conseil', 'p', { role: 'status' }, 'Tiens le téléphone droit devant toi, comme pour lire un message.'))),
        h('p', { class: 'alerte' }, 'Ne vise jamais le Soleil : le regarder abîme les yeux.'),
        h('h2', {}, 'Mesurer l’erreur'), el('consigne', 'p', { class: 'note', role: 'status' }, ''), el('astres', 'div', { class: 'groupe' }), el('resultats', 'div', {}),
        h('details', {}, h('summary', {}, 'Détails techniques'), el('details', 'dl', { class: 'groupe faits' })))),
    el('compte', 'p', { class: 'mode-compte', role: 'status', hidden: true }));

  const autresElements = [...document.body.children].filter((x) => !x.inert && x.tagName !== 'SCRIPT');
  const retour = document.activeElement;
  document.body.append(boite);
  autresElements.forEach((x) => { x.inert = true; });
  app.modeCiel = true; // le globe arrête de se dessiner
  e.croix.focus();

  function fermer(message = '') {
    eteindre(); cancelAnimationFrame(image); clearTimeout(silence); clearTimeout(effacer);
    document.removeEventListener('visibilitychange', selonPage); removeEventListener('pagehide', eteindre); removeEventListener('pageshow', selonPage);
    autresElements.forEach((x) => { x.inert = false; });
    boite.remove(); app.modeCiel = ouvert = false;
    dire(message); retour?.focus?.({ preventScroll: true });
  }

  // --- mesurer l'erreur sur un astre dont on calcule la vraie place ---
  const CONSIGNE = 'Choisis un astre que tu vois. Tends le bras et cache-le derrière le milieu du téléphone, écran bien face à toi. Vise 5 astres différents.';
  // Le compte à rebours, puis le résultat, restent en bas de l'écran, même si la liste a défilé.
  let effacer = 0;
  function compter(texte, duree) { clearTimeout(effacer); ecrire(e.compte, texte); e.compte.hidden = !texte; if (duree) effacer = setTimeout(() => { e.compte.hidden = true; }, duree); }
  function annulerMesure() { if (!mesure) return; mesure = null; compter(''); ecrireAstres(); }
  function commencer(nom) {
    if (visee.etat(performance.now(), nord)?.az === null) return compter('Boussole pas encore lue. Tiens d’abord le téléphone droit devant toi, comme pour lire un message, pendant 3 secondes.', 6000);
    mesure = { nom, fin: performance.now() + 5000, visees: [] }; ecrireAstres();
  }
  async function terminer() {
    const { nom, visees } = mesure, etat = visee.etat(performance.now(), nord);
    mesure = null;
    if (visees.length < 10) { compter('Mesure ratée : la direction n’était pas connue. Recommence.', 6000); return ecrireAstres(); }
    const { liste } = await calculer('astres', { lieu, ms: Date.now() - 500 });
    const vrai = liste.find((a) => a.nom === nom), r = erreur(moyenne(visees), vrai), arrondi = (x) => Math.round(x * 10) / 10;
    reperes = [...reperes.filter((x) => x.nom !== nom), { nom, az: arrondi(r.az), haut: arrondi(r.haut), ciel: arrondi(r.ciel), boussole: etat.precision === null ? null : Math.round(etat.precision), age: Math.round(etat.age) }];
    garderReperes(reperes);
    compter(`${nom} : ${phraseErreur(r)}.`, 8000);
    ecrireAstres(); ecrireResultats();
  }
  function ecrireAstres() {
    e.astres.replaceChildren(...astres.map((a) => {
      const fait = reperes.find((r) => r.nom === a.nom);
      return h('button', { type: 'button', class: 'ligne', disabled: !!mesure, onclick: () => commencer(a.nom) }, h('span', { class: 'nom' }, a.nom.replace(/^./, (c) => c.toUpperCase()), h('small', {}, `${direction(a.az)}, à ${deg(a.haut)} de haut`)), h('span', { class: 'val' }, fait ? 'Refaire' : 'Viser'));
    }));
  }
  function ecrireResultats() {
    if (!reperes.length) return e.resultats.replaceChildren();
    const signee = (x) => `${x > 0 ? '+' : ''}${nombre(x, 1)}°`;
    const texte = () => [`Mode ciel, erreurs mesurées sur ${pluriel(reperes.length, 'repère')}`, ...reperes.map((r) => `${r.nom} : direction ${signee(r.az)}, hauteur ${signee(r.haut)}, écart total ${nombre(r.ciel, 1)}° (boussole ${r.boussole === null ? 'inconnue' : `± ${r.boussole}°`}, lue ${r.age} s avant)`), `Écart moyen : ${nombre(moy(reperes.map((r) => r.ciel)), 1)}°`].join('\n');
    const copier = h('button', { type: 'button', class: 'bouton', onclick: async () => { try { await navigator.clipboard.writeText(texte()); copier.textContent = 'Copié'; } catch { copier.textContent = 'Copie impossible'; } setTimeout(() => { copier.textContent = 'Copier'; }, 2000); } }, 'Copier');
    e.resultats.replaceChildren(h('h2', {}, `Écart moyen : ${deg(moy(reperes.map((r) => r.ciel)), 1)}`),
      h('div', { class: 'groupe' }, reperes.map((r) => h('div', { class: 'ligne' }, h('span', { class: 'nom' }, r.nom.replace(/^./, (c) => c.toUpperCase()), h('small', {}, phraseErreur(r))), h('span', { class: 'val' }, deg(r.ciel, 1))))),
      h('p', { class: 'note' }, `${reperes.length < 5 ? `Encore ${5 - reperes.length} pour avoir 5 repères. ` : ''}Ces résultats restent dans ton téléphone.`),
      h('div', { class: 'boutons' }, copier, h('button', { type: 'button', class: 'bouton danger', onclick: () => { reperes = []; garderReperes(reperes); ecrireResultats(); ecrireAstres(); } }, 'Effacer')));
  }
  async function chercherAstres() {
    const { liste, soleil } = await calculer('astres', { lieu, ms: Date.now() });
    if (mesure || !ouvert) return;
    astres = liste.filter((a) => a.haut > 12 && a.haut < 80 && (a.nom === 'Lune' || soleil < -6));
    e.consigne.textContent = astres.length ? CONSIGNE : 'Aucun astre à viser pour le moment. Reviens quand il fait nuit, ou quand la Lune est levée.';
    ecrireAstres();
  }

  // --- affichage : à chaque image pour les grands nombres, une fois par seconde pour le reste ---
  const ecrire = (noeud, texte) => { if (noeud.textContent !== texte) noeud.textContent = texte; };
  function ecrireBoussole(s) {
    const p = s.precision, connue = s.age !== null;
    let ton = 'gris', titre = 'Boussole : en attente', conseil = 'Tiens le téléphone droit devant toi, comme pour lire un message, pendant 3 secondes.';
    if (p !== null && p < 0) { ton = 'rouge'; titre = 'Boussole pas calibrée'; conseil = 'Dessine de grands 8 dans l’air avec le téléphone, loin de tout objet en métal.'; } else if (connue && p === null) { titre = 'Erreur probable : inconnue'; conseil = 'Ce téléphone ne dit pas la précision de sa boussole.'; } else if (connue) {
      ton = p <= BONNE ? 'vert' : p <= MOYENNE ? 'orange' : 'rouge';
      titre = `Erreur probable : ± ${deg(p)}`;
      conseil = `Boussole ${{ vert: 'bonne', orange: 'moyenne', rouge: 'mauvaise' }[ton]}, d’après le téléphone. `;
      if (ton !== 'vert') conseil += 'Éloigne-toi du métal, enlève la coque si elle a un aimant.';
      else if (s.age < 2) conseil += 'Lecture en cours.';
      else if (s.age < 60) conseil += 'Téléphone levé : le gyroscope prend le relais.';
      else conseil += 'Baisse le téléphone 3 secondes pour la relire.';
    }
    e.pastille.dataset.ton = ton; ecrire(e.precision, titre); ecrire(e.conseil, conseil);
  }
  function ecrireDetails(s) {
    const m = dernier, l = [
      ['Mesures par seconde', nombre(cadence)], ['Angles bruts (α, β, γ)', [m.alpha, m.beta, m.gamma].map((x) => deg(x)).join(', ')],
      ['Cap magnétique brut', Number.isFinite(m.cap) ? deg(m.cap) : 'absent'], ['Correction vers le vrai nord', `${nord > 0 ? '+' : ''}${nombre(nord, 1)}°${annee(Date.now()) >= FIN ? ' (modèle périmé)' : ''}`],
      ['Boussole lue', s.age === null ? 'jamais' : s.age < 2 ? 'maintenant' : `il y a ${nombre(s.age)} s`], ['Position lisible', s.lisible ? 'oui' : 'non'], ['Cap brut moins direction visée', s.ecart === null ? 'inconnu' : deg(s.ecart)]];
    e.details.replaceChildren(...l.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b))));
  }
  function dessiner(t) {
    image = requestAnimationFrame(dessiner);
    const s = visee.etat(performance.now(), nord);
    if (!s) return;
    ecrire(e.az, s.az === null ? '…' : `${Math.round(s.az) % 360}°`);
    ecrire(e.cote, s.az !== null ? direction(s.az).replace(/^(au |à l’)/, '') : Math.abs(s.haut) > 87 ? 'pas de direction juste au-dessus de toi' : 'boussole pas encore lue');
    ecrire(e.haut, deg(s.haut)); ecrire(e.sens, s.haut >= 0.5 ? 'au-dessus de l’horizon' : s.haut <= -0.5 ? 'sous l’horizon' : 'à l’horizon');
    dessinerRegle(e.regle, s.az);
    if (mesure) {
      const reste = mesure.fin - t;
      compter(reste > 1000 ? `Vise : ${mesure.nom}. Mesure dans ${Math.ceil((reste - 1000) / 1000)}…` : 'Ne bouge plus…');
      if (reste <= 0) terminer().catch(() => { compter('Le calcul a échoué. Recommence.', 6000); ecrireAstres(); });
    }
    if (t - seconde > 1000) {
      if (++secondes % 60 === 0) chercherAstres().catch(() => {}); // le ciel tourne
      cadence = recus / ((t - seconde) / 1000); recus = 0; seconde = t; ecrireBoussole(s); ecrireDetails(s);
    }
  }

  document.addEventListener('visibilitychange', selonPage); addEventListener('pagehide', eteindre); addEventListener('pageshow', selonPage);
  allumer(); ecrireResultats(); chercherAstres().catch(() => { e.consigne.textContent = 'La place des astres n’a pas pu être calculée.'; });
  image = requestAnimationFrame(dessiner);
  const silence = setTimeout(() => { if (!dernier && !document.hidden) fermer(ABSENT); }, 3000); // aucun capteur n'a répondu
}
