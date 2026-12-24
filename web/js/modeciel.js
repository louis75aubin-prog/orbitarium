// « Mode ciel » : on lève le téléphone, et chaque satellite s'affiche à sa vraie place, avec les étoiles, la Lune et les planètes.
// Capteurs et caméra s'allument après un appui, et s'éteignent dès qu'on quitte l'écran. Rien n'est enregistré ni envoyé.
import { h, nombre, pluriel, heure, direction, croix } from './outils.js';
import { calculer, preparerCalcul } from './donnees.js';
import { creerVisee, direction3D, angle, vers, glisser, difference, erreurProbable } from './visee.js';
import { declinaison } from './magnetisme.js';
import { creerScene, entre, majuscule } from './scene.js';
import { choisirPassage, surTrajet, geste } from './guide.js';
import { creerCamera } from './camera.js';
import { creerMesure, ecrire, ton } from './mesure.js';
import { compte } from './croisements.js';

const REFUS = 'Tu as refusé l’accès aux capteurs, aucun souci : la carte du ciel marche sans. Si tu changes d’avis, ferme complètement le navigateur (ou l’appli Orbitarium), rouvre-le, puis touche à nouveau le bouton.';
const ABSENT = 'Cet appareil ne donne pas son orientation. Le Mode ciel demande un téléphone avec une boussole. La carte du ciel marche partout.';
const RATE = 'La question n’a pas pu s’afficher. Touche à nouveau le bouton.';
const PAS = 2000; // ms entre les deux directions calculées pour chaque satellite
const VUE = 70; // degrés montrés dans la longueur de l'écran, sans caméra
const CLE_CHAMP = 'orbitarium.champ', CHAMP = 67; // angle de vue de la caméra au départ, dans la longueur de l'image : une valeur courante, à ajuster
const lireChamp = () => { try { const c = Number(localStorage.getItem(CLE_CHAMP)); return c >= 40 && c <= 120 ? c : CHAMP; } catch { return CHAMP; } };

// Gardé tant que la page reste ouverte, même si on quitte le Mode ciel. Jamais écrit dans le téléphone.
const seance = { reglage: { az: 0, haut: 0 }, calibre: null, autres: false };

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
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    recevoir({ alpha: e.alpha, beta: e.beta, gamma: e.gamma, cap: e.webkitCompassHeading, precision: e.webkitCompassAccuracy, absolu: e.absolute === true && e.webkitCompassHeading === undefined });
  };
  addEventListener(nom, f);
  return () => removeEventListener(nom, f);
}
// La boussole ne se lit que téléphone debout, tenu comme pour lire.
const commentLire = () => `${angleEcran() % 180 ? 'Remets d’abord le téléphone debout, puis tiens-le' : 'Tiens le téléphone'} devant toi, comme pour lire un message, pendant 3 secondes. Ensuite, lève-le vers le ciel.`;
const angleEcran = () => screen.orientation?.angle ?? ((globalThis.orientation ?? 0) + 360) % 360; // 0 debout, 90 couché à gauche, 270 couché à droite

const trait = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
const DESSINS = {
  guide: 'M12 3l7 17-7-4-7 4z', autres: 'M5 6h.01M12 4h.01M19 8h.01M7 13h.01M14 11h.01M19 16h.01M5 19h.01M12 18h.01',
  calibrer: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 12h.01', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z',
};

let ouvert = false;
// passages() donne les passages visibles des 48 prochaines heures. nomDe(id) et stations : les noms à afficher.
export async function ouvrirModeCiel(app, dire, { passages, nomDe, stations }) {
  if (ouvert) return;
  ouvert = true; dire('');
  const refus = await autoriser();
  if (refus) { ouvert = false; return dire(refus); }

  const lieu = app.lieu, nord = declinaison(lieu.lat, lieu.lon, Date.now());
  let visee = creerVisee(), couper = null, recus = 0, vuUn = false, image = 0, seconde = 0, secondes = 0, veille = null;
  let astres = [], soleil = null, sats = [], recu = 0, brillants = null, vise = null, guide = null, cartes = [], calibrage = null, champ = lireChamp();
  const maintenant = () => visee.etat(performance.now(), nord, { reglage: calibrage?.reglage ?? seance.reglage, ecran: angleEcran() });
  const calibre = () => (seance.calibre && visee.etat(performance.now(), nord)?.fige ? seance.calibre : null);
  const nuit = () => soleil !== null && soleil < -6;

  // --- écran ---
  const e = {}, el = (nom, balise, props, ...enfants) => (e[nom] = h(balise, props, ...enfants)); // les morceaux de l'écran qui changent
  const outil = (nom, texte, onclick, aide) => el(nom, 'button', { type: 'button', class: 'mode-outil', 'aria-pressed': 'false', 'aria-label': aide, onclick }, trait(DESSINS[nom]), texte);
  const mesure = creerMesure({ lieu, nord, lire: maintenant, calibre: () => calibre()?.nom ?? null, fermer: () => { mesure.fermer(); e.erreur.focus(); } });
  const boite = h('div', { class: 'mode', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Mode ciel', onkeydown: (ev) => { if (ev.key === 'Escape') { if (mesure.ouverte) mesure.fermer(); else fermer(); } } },
    el('video', 'video', { class: 'mode-video', playsinline: true, muted: true, 'aria-hidden': 'true', hidden: true }),
    el('toile', 'canvas', { class: 'mode-toile', role: 'img', 'aria-label': 'Le ciel dans la direction du téléphone' }),
    h('div', { class: 'mode-haut' },
      h('div', { class: 'mode-tete' },
        el('erreur', 'button', { type: 'button', class: 'mode-erreur', onclick: () => mesure.ouvrir() }, el('pastille', 'span', { class: 'mode-pastille' }), el('erreurTexte', 'span', {}, 'Boussole en attente')),
        el('croix', 'button', { type: 'button', class: 'fermer', 'aria-label': 'Quitter et éteindre les capteurs', onclick: () => fermer() }, croix())),
      el('avis', 'p', { class: 'mode-avis', role: 'status' }, ''),
      el('soleil', 'p', { class: 'alerte', role: 'alert', hidden: true }, 'Le Soleil est par là. Ne le regarde pas : il abîme les yeux, même en quelques secondes.'),
      el('guideCarte', 'section', { class: 'mode-carte', 'aria-label': 'Guide-moi', hidden: true })),
    h('div', { class: 'mode-bas' },
      el('fiche', 'button', { type: 'button', class: 'mode-carte mode-fiche', hidden: true, onclick: () => vise && ouvrirFiche(vise.id) }, h('span', {}, el('ficheNom', 'strong', { 'aria-live': 'polite' }), el('ficheTexte', 'small', {})), h('span', { class: 'mode-lien' }, 'Fiche')),
      el('calibrerCarte', 'section', { class: 'mode-carte', 'aria-label': 'Calibrage', hidden: true }),
      el('cameraCarte', 'label', { class: 'mode-carte frise simple', hidden: true }, el('champ', 'span', {}), el('curseur', 'input', { type: 'range', min: 40, max: 120, step: 1, value: champ, oninput: () => { champ = Number(e.curseur.value); ecrireChamp(); try { localStorage.setItem(CLE_CHAMP, champ); } catch { /* navigation privée */ } } })),
      h('div', { class: 'mode-outils' }, outil('guide', 'Guide-moi', () => (guide ? arreterGuide() : commencerGuide()), 'Guide-moi vers le prochain passage visible'), outil('autres', 'Les autres', () => basculerAutres(), 'Montrer aussi les satellites invisibles à l’œil nu'),
        outil('calibrer', 'Calibrer', () => (calibrage ? finirCalibrage(false) : commencerCalibrage()), 'Calibrer sur la Lune ou une étoile'), outil('camera', 'Caméra', () => basculerCamera(), 'Montrer l’image de la caméra derrière le ciel'))),
    mesure.noeud);
  const scene = creerScene(e.toile), camera = creerCamera(e.video), taille = new ResizeObserver(scene.mesurer);
  const presser = (nom, oui) => e[nom].setAttribute('aria-pressed', String(oui));
  const placerCartes = () => { e.guideCarte.hidden = !guide; e.calibrerCarte.hidden = !calibrage; e.cameraCarte.hidden = !camera.allumee || !!guide || !!calibrage; }; // jamais trop de cartes : le milieu doit rester libre
  function ecrireChamp() { ecrire(e.champ, `Angle de vue : ${champ}°. Si les points vont plus vite que l’image quand tu tournes, augmente-le.`); }

  const autresElements = [...document.body.children].filter((x) => !x.inert && x.tagName !== 'SCRIPT'), retour = document.activeElement;
  document.body.append(boite);
  autresElements.forEach((x) => { x.inert = true; });
  app.modeCiel = true; // le globe arrête de se dessiner
  scene.mesurer(); taille.observe(e.toile); presser('autres', seance.autres); e.croix.focus();

  // --- capteurs ---
  const allumer = () => {
    if (couper) return;
    visee = creerVisee(); // en se rallumant, l'iPhone repart d'un zéro différent : on oublie l'ancien, et la boussole est relue
    couper = ecouter((m) => { const t = performance.now(); recus++; vuUn = true; visee.recevoir(m, t); mesure.recevoir(m, t); });
    navigator.wakeLock?.request('screen').then((v) => { if (couper) veille = v; else v.release(); }).catch(() => {}); // l'écran ne s'éteint pas pendant qu'on attend un passage
  };
  const eteindre = () => { couper?.(); couper = null; veille?.release().catch(() => {}); veille = null; mesure.annuler(); if (calibrage) finirCalibrage(false); if (camera.allumee) couperCamera(); else camera.eteindre(); };
  const selonPage = () => { if (document.hidden) eteindre(); else allumer(); };
  function fermer(message = '') {
    if (!ouvert) return;
    eteindre(); cancelAnimationFrame(image); clearTimeout(silence); clearTimeout(effacer); taille.disconnect(); mesure.fermer();
    document.removeEventListener('visibilitychange', selonPage); removeEventListener('pagehide', eteindre); removeEventListener('pageshow', selonPage);
    autresElements.forEach((x) => { x.inert = false; });
    boite.remove(); app.modeCiel = ouvert = false;
    dire(message); retour?.focus?.({ preventScroll: true });
  }
  function ouvrirFiche(id) { fermer(); app.ouvrirSat(id); }

  let effacer = 0, passager = false;
  function prevenir(texte, duree = 6000) { clearTimeout(effacer); passager = true; ecrire(e.avis, texte); effacer = setTimeout(() => { passager = false; }, duree); }

  // --- ce qu'il y a dans le ciel ---
  async function chercherAstres() {
    const { liste } = await calculer('astres', { lieu, ms: Date.now() });
    astres = liste.map((a) => ({ ...a, v: vers(a) }));
    soleil = astres.find((a) => a.genre === 'soleil').haut;
  }
  let occupe = false;
  async function chercherSatellites() {
    if (occupe || soleil === null) return;
    occupe = true;
    try {
      const ms = Date.now(), noms = seance.autres ? ['brillants', 'actifs'] : ['brillants'], sortie = [], deja = new Set();
      for (const nom of noms) {
        const d = nom === 'actifs' ? app.actifs : brillants;
        if (!d) continue;
        const { t } = await calculer('scene', { nom, lieu, ms, pas: PAS });
        for (let o = 0; o < t.length; o += 9) {
          const k = t[o], id = d.id[k], vu = nuit() && t[o + 8] === 1, genre = stations[id] ? 'station' : nom === 'brillants' && vu ? 'visible' : 'autre';
          if (deja.has(id) || (genre === 'autre' && (nom === 'brillants' || t[o + 3] < 0.02))) continue; // les autres : à partir de 1° de hauteur
          deja.add(id);
          sortie.push({ id, nom: stations[id] ?? d.nom[k], role: d.role[k], etage: d.type[k] === 1, genre, vu: vu && genre !== 'autre', eclaire: t[o + 8] === 1, dist: t[o + 7], a: [t[o + 1], t[o + 2], t[o + 3]], b: [t[o + 4], t[o + 5], t[o + 6]] });
        }
      }
      vise = vise && (sortie.find((s) => s.id === vise.id) ?? null); sats = sortie; recu = ms;
    } finally { occupe = false; }
  }
  const part = () => Math.min(3, (Date.now() - recu) / PAS);
  function basculerAutres() { seance.autres = !seance.autres; presser('autres', seance.autres); chercherSatellites().catch(() => {}); if (seance.autres) prevenir('Petits points : tous les satellites actifs. Trop faibles pour l’œil nu, sauf exception.'); }

  // Le satellite le plus près du viseur. On garde le même tant qu'un autre n'est pas nettement plus près, sinon le nom clignote.
  function viser(axes) {
    const loin = (s) => angle(axes.devant, entre(s, part())) + (s.genre === 'autre' ? 2 : 0) - (s === vise ? 1.5 : 0);
    let mieux = null, d = 6;
    for (const s of sats) { const x = loin(s); if (x < d) { d = x; mieux = s; } }
    vise = mieux;
  }
  function toucher(ev) {
    const s = maintenant();
    if (!s?.axes || calibrage) return;
    const b = e.toile.getBoundingClientRect(), f = focale(), x = ev.clientX - b.left - b.width / 2, y = ev.clientY - b.top - b.height / 2, v = direction3D(s.axes, f, x, y);
    let mieux = null, d = Math.atan(32 / f) * 180 / Math.PI;
    for (const sat of sats) { const a = angle(v, entre(sat, part())); if (a < d) { d = a; mieux = sat; } }
    if (!mieux && Math.hypot(x, y) < 60) mieux = vise;
    if (mieux) ouvrirFiche(mieux.id);
  }
  const focale = () => { const [L, H] = scene.taille; return (camera.allumee && camera.focale(champ, L, H)) || Math.max(L, H) / 2 / Math.tan(VUE * Math.PI / 360); };

  // --- « Guide-moi » ---
  const saufs = [];
  async function commencerGuide() {
    presser('guide', true); guide = { attente: true }; placerCartes(); e.guideCarte.replaceChildren(h('p', {}, 'Recherche du prochain passage visible…'));
    try {
      const p = choisirPassage(await passages(), Date.now(), { saufs, stations });
      if (!guide) return;
      if (!p) { arreterGuide(); saufs.length = 0; return prevenir('Aucun autre passage visible dans les 48 heures. Reviens dans un jour ou deux.', 8000); }
      const trajet = await calculer('trajet', { id: p.id, lieu, debut: p.debut.t, fin: p.fin.t });
      if (!guide) return;
      if (trajet.length < 2) throw new Error('trajet vide');
      guide = { p, trajet, chemin: trajet.map(vers) };
      e.guideCarte.replaceChildren(
        h('div', { class: 'mode-guide' }, h('div', {}, h('h2', {}, nomDe(p.id)), el('guideTemps', 'p', { class: 'rebours', role: 'timer' })), h('button', { type: 'button', class: 'bouton', onclick: () => { saufs.push(p); commencerGuide(); } }, 'Un autre')),
        el('guideGeste', 'p', { class: 'mode-geste', role: 'status' }), el('guideTexte', 'p', { class: 'note' }));
      ecrireGuide();
    } catch { arreterGuide(); prevenir('Les passages n’ont pas pu être calculés. Vérifie ta connexion, puis réessaie.'); }
  }
  function arreterGuide() { guide = null; placerCartes(); presser('guide', false); }
  function ecrireGuide() {
    if (!guide?.p) return;
    const { p, trajet } = guide, ms = Date.now(), s = maintenant(), cible = surTrajet(trajet, ms), avant = ms < p.debut.t;
    if (ms > p.fin.t) { prevenir(`${nomDe(p.id)} : passage terminé.`); return commencerGuide(); }
    ecrire(e.guideTemps, avant ? `Dans ${compte(p.debut.t - ms)}` : 'Il passe maintenant');
    ecrire(e.guideGeste, !s?.axes ? 'La flèche arrive dès que la boussole est lue.' : geste(s, cible) || (avant ? 'C’est par ici. Il apparaîtra dans le rond.' : 'C’est par ici. Suis le rond.'));
    ecrire(e.guideTexte, avant ? `À ${heure(p.debut.t)}, ${direction(p.debut.az)}, à ${nombre(p.debut.haut)}° de haut. Il montera à ${nombre(p.haut.haut)}°, si le ciel est dégagé.` : `Encore ${compte(p.fin.t - ms)}. Il disparaît ${direction(p.fin.az)}.`);
  }

  // --- calibrage : poser le nom d'un astre sur le vrai ---
  function commencerCalibrage() {
    if (!maintenant()?.axes) return prevenir(commentLire());
    if (soleil === null) return prevenir('Le ciel est en cours de calcul. Réessaie dans un instant.', 3000);
    const choix = astres.filter((a) => a.nom && a.genre !== 'soleil' && a.haut > 10 && a.haut < 80 && (a.genre === 'lune' || nuit())).slice(0, 8);
    if (!choix.length) return prevenir('Aucun astre pour calibrer en ce moment. Reviens quand il fait nuit, ou quand la Lune est levée. Jamais avec le Soleil.', 9000);
    calibrage = { reglage: { ...seance.reglage }, fige: maintenant().fige, choix, nom: null };
    visee.figer(true); // la boussole ne doit pas bouger le ciel pendant qu'on le pose
    presser('calibrer', true); placerCartes();
    e.calibrerCarte.replaceChildren(
      h('div', { class: 'reperes' }, choix.map((a) => h('button', { type: 'button', onclick: () => amener(a) }, majuscule(a.nom)))),
      el('calibrerTexte', 'p', { class: 'note', role: 'status' }), h('p', { class: 'alerte' }, 'Jamais le Soleil : il abîme les yeux.'),
      h('div', { class: 'boutons' }, h('button', { type: 'button', class: 'bouton fort', onclick: () => finirCalibrage(true) }, 'C’est aligné'), h('button', { type: 'button', class: 'bouton', onclick: () => finirCalibrage(false) }, 'Annuler'),
        seance.calibre && h('button', { type: 'button', class: 'bouton danger', onclick: () => { seance.reglage = { az: 0, haut: 0 }; seance.calibre = null; calibrage.fige = false; finirCalibrage(false); prevenir('Calibrage effacé : la boussole reprend la main.'); } }, 'Effacer')));
    passager = false; ecrireAvis(maintenant()); ecrireCalibrage();
  }
  function amener(a) {
    calibrage.nom = a.nom;
    for (let k = 0; k < 4; k++) { const s = maintenant(), az = s.az ?? a.az; calibrage.reglage = { az: difference(calibrage.reglage.az + a.az, az), haut: Math.max(-30, Math.min(30, calibrage.reglage.haut + a.haut - s.haut)) }; }
    ecrireCalibrage();
  }
  // Le téléphone sent très bien où est le bas : une grosse correction en hauteur veut dire qu'on s'est trompé d'astre.
  function ecrireCalibrage() {
    const { az, haut } = calibrage.reglage, sens = (x, a, b) => `${nombre(Math.abs(x))}° ${x >= 0 ? a : b}`;
    ecrire(e.calibrerTexte, Math.abs(haut) > 10 ? `Correction en hauteur de ${nombre(Math.abs(haut))}° : c’est beaucoup. Vérifie que c’est le bon astre.` : `Correction : ${sens(az, 'à droite', 'à gauche')}, ${sens(haut, 'vers le haut', 'vers le bas')}.`);
  }
  function finirCalibrage(garder) {
    if (garder) {
      const s = maintenant(), pres = s && calibrage.choix.map((a) => [angle(s.axes.devant, a.v), a.nom]).sort((a, b) => a[0] - b[0])[0], nom = calibrage.nom ?? (pres?.[0] < 6 ? pres[1] : null) ?? 'un astre choisi à la main';
      seance.reglage = calibrage.reglage; seance.calibre = { nom, quand: performance.now() };
      prevenir(`Calibré sur ${nom}. Gardé jusqu’à la fermeture de la page.`);
    } else visee.figer(calibrage.fige);
    calibrage = null; placerCartes(); presser('calibrer', false);
  }

  // --- caméra ---
  function couperCamera() { camera.eteindre(); placerCartes(); presser('camera', false); }
  async function basculerCamera() {
    if (camera.allumee) return couperCamera();
    e.camera.disabled = true;
    const souci = await camera.allumer(couperCamera);
    e.camera.disabled = false;
    if (souci) prevenir(souci, 8000);
    if (!camera.allumee || !ouvert) return;
    presser('camera', true); ecrireChamp(); placerCartes();
  }

  // --- le doigt : un appui ouvre une fiche, un glissement calibre ---
  let doigt = null;
  e.toile.addEventListener('pointerdown', (ev) => { if (doigt) return; doigt = { n: ev.pointerId, x: ev.clientX, y: ev.clientY, bouge: 0 }; e.toile.setPointerCapture(ev.pointerId); });
  e.toile.addEventListener('pointermove', (ev) => {
    if (doigt?.n !== ev.pointerId) return;
    const dx = ev.clientX - doigt.x, dy = ev.clientY - doigt.y, s = calibrage && maintenant();
    doigt.x = ev.clientX; doigt.y = ev.clientY; doigt.bouge += Math.hypot(dx, dy);
    if (s?.axes) { calibrage.reglage = glisser(calibrage.reglage, s.axes, focale(), dx, dy); ecrireCalibrage(); }
  });
  e.toile.addEventListener('pointerup', (ev) => { if (doigt?.n !== ev.pointerId) return; if (doigt.bouge < 12) toucher(ev); doigt = null; });
  e.toile.addEventListener('pointercancel', () => { doigt = null; });

  // --- affichage : le ciel à chaque image, les textes une fois par seconde ---
  function ecrireErreur(s) {
    const c = calibre(), p = erreurProbable(s, c, performance.now());
    e.pastille.dataset.ton = p ? ton(p.deg) : s?.precision < 0 ? 'rouge' : 'gris';
    ecrire(e.erreurTexte, !p ? (s?.precision < 0 ? 'Boussole à calibrer' : 'Boussole en attente') : p.deg === null ? 'Erreur probable inconnue' : `Erreur probable : ${p.auMoins ? 'au moins ' : ''}± ${nombre(p.deg)}°`);
  }
  function ecrireAvis(s) {
    if (passager) return;
    const n = sats.filter((x) => x.vu && entre(x, part())[2] > 0.17).length; // à plus de 10° de hauteur, comme pour les passages
    ecrire(e.avis, !s?.axes ? (s?.precision < 0 ? 'Dessine de grands 8 dans l’air avec le téléphone, loin de tout objet en métal.' : commentLire())
      : seance.calibre && !s.fige && !calibrage ? 'La boussole a été relue : refais le calibrage pour être plus précis.'
        : calibrage ? (camera.allumee ? 'Fais glisser le ciel pour poser un nom sur le vrai astre dans l’image.' : 'Cache un astre que tu connais derrière le rond du milieu, puis touche son nom. Fais glisser le ciel si besoin.')
        : guide ? '' : s.haut < -15 ? 'Lève le téléphone vers le ciel.' : soleil === null ? 'Calcul du ciel…' : !nuit() ? 'Il fait trop clair : aucun satellite visible à l’œil nu.' : n ? `${pluriel(n, 'satellite visible', 'satellites visibles')} à l’œil nu au-dessus de toi, si le ciel est dégagé.` : 'Aucun satellite visible à l’œil nu en ce moment. « Guide-moi » donne le prochain.');
  }
  function ecrireFiche() {
    e.fiche.hidden = !vise || !!calibrage;
    if (!vise) return;
    const [x, y, z] = entre(vise, part()), v = vise;
    ecrire(e.ficheNom, v.nom);
    ecrire(e.ficheTexte, `${v.etage ? 'Étage de fusée, ' : ''}${direction((Math.atan2(x, y) * 180 / Math.PI + 360) % 360)}, à ${nombre(Math.asin(Math.min(1, z)) * 180 / Math.PI)}° de haut et ${nombre(v.dist)} km. ${v.vu ? 'Visible à l’œil nu.' : v.genre === 'autre' && nuit() && v.eclaire ? 'Trop faible pour l’œil nu.' : !nuit() ? 'Pas visible : il fait trop clair.' : v.eclaire ? '' : 'Pas visible : il est dans l’ombre de la Terre.'}`);
  }
  // Où sont les cartes, pour que la flèche du guide ne passe pas dessous.
  const mesurerCartes = () => { const [L, H] = scene.taille; cartes = [...boite.querySelectorAll('.mode-carte, .mode-avis, .mode-tete > *, .mode-outils')].map((x) => x.getBoundingClientRect()).filter((b) => b.height).map((b) => [b.left - L / 2, b.top - H / 2, b.right - L / 2, b.bottom - H / 2]); };
  function dessiner(t) {
    image = requestAnimationFrame(dessiner);
    const s = maintenant();
    if (t - seconde > 1000) {
      const cadence = recus / ((t - seconde) / 1000); recus = 0; seconde = t;
      if (secondes % 20 === 0) chercherAstres().then(() => { if (!sats.length) chercherSatellites().catch(() => {}); }).catch(() => {}); // le ciel tourne d'un degré en 4 minutes
      if (!seance.autres || secondes % 2 === 0) chercherSatellites().catch(() => {});
      secondes++; ecrireErreur(s); ecrireAvis(s); ecrireGuide();
      if (guide) mesurerCartes();
      if (mesure.ouverte && s) mesure.seconde(s, cadence);
    }
    if (mesure.ouverte) { if (s) mesure.image(s, t); return; }
    if (!s?.axes) return;
    if (!calibrage) viser(s.axes); else vise = null;
    ecrireFiche();
    const f = focale(), p = erreurProbable(s, calibre(), performance.now()), astre = astres.find((a) => a.genre === 'soleil');
    e.soleil.hidden = !(astre && astre.haut > -1 && angle(s.axes.devant, astre.v) < 25);
    scene.dessiner({ axes: s.axes, focale: f, astres, sats, part: part(), vise, guide: guide?.p && { chemin: guide.chemin, cible: vers(surTrajet(guide.trajet, Date.now())), cartes }, erreur: p?.deg ?? null, legende: vise ? null : s.az === null ? 'juste au-dessus de toi' : `${direction(s.az).replace(/^(au |à l’)/, '')}, ${nombre(s.haut)}°`, camera: camera.allumee });
  }

  document.addEventListener('visibilitychange', selonPage); addEventListener('pagehide', eteindre); addEventListener('pageshow', selonPage);
  allumer();
  image = requestAnimationFrame(dessiner);
  preparerCalcul('brillants').then((d) => { brillants = d; }).catch(() => prevenir('La liste des satellites brillants n’a pas pu être chargée. Vérifie ta connexion.', 9000));
  const silence = setTimeout(() => { if (!vuUn && !document.hidden) fermer(ABSENT); }, 3000); // aucun capteur n'a répondu
}
