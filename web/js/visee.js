// Vers où pointe le dos du téléphone ? Que du calcul, sans écran ni capteur, pour pouvoir le tester (tests/visee.test.mjs).
// Axes du téléphone : x vers la droite de l'écran, y vers le haut de l'écran, z vers tes yeux. La caméra arrière regarde donc vers -z.
// Axes du sol : x vers l'est, y vers le nord, z vers le ciel.
const RAD = Math.PI / 180;

// Les trois angles donnés par le téléphone sautent quand il est vertical. On les transforme tout de suite en quaternion, qui ne saute jamais.
export function quaternion(alpha, beta, gamma) {
  const [a, b, c] = [alpha, beta, gamma].map((x) => x * RAD / 2);
  const [ca, cb, cc] = [a, b, c].map(Math.cos), [sa, sb, sc] = [a, b, c].map(Math.sin);
  return [sb * cc * ca - cb * sc * sa, cb * sc * ca + sb * cc * sa, cb * cc * sa + sb * sc * ca, cb * cc * ca - sb * sc * sa]; // x, y, z, w
}
// Une direction du téléphone, vue depuis le sol.
export function tourner([x, y, z, w], [a, b, c]) {
  const p = 2 * (y * c - z * b), q = 2 * (z * a - x * c), r = 2 * (x * b - y * a);
  return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, c + w * r + x * q - y * p];
}
const longueur = (v) => Math.hypot(...v);
// Deux quaternions opposés décrivent la même position : on prend toujours le chemin le plus court.
const proche = (a, b) => (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? b.map((x) => -x) : b);
// La petite rotation qui mène de a à b : trois nombres, en degrés, un par axe.
function rotation(a, b) {
  const [x, y, z, w] = a, [p, q, r, s] = proche(a, b);
  return [p * w - s * x - q * z + r * y, q * w - s * y - r * x + p * z, r * w - s * z - p * y + q * x].map((c) => 2 * c / RAD);
}
function melanger(a, b, part) {
  const c = proche(a, b), m = a.map((x, k) => x + (c[k] - x) * part), n = longueur(m);
  return m.map((x) => x / n);
}

export const tour = (x) => (x % 360 + 360) % 360;
export const difference = (a, b) => tour(a - b + 180) - 180; // de -180 à 180 : positif si a est plus à droite que b
const azimut = ([x, y]) => tour(Math.atan2(x, y) / RAD);

// La boussole donne un cap pour le téléphone entier. On ne la croit que si le haut du téléphone et sa caméra regardent du même côté :
// téléphone tenu comme pour lire. Quand la caméra vise au-dessus de l'horizon, le haut du téléphone part derrière toi et le cap peut s'inverser.
export function capDuTelephone(q) {
  const haut = tourner(q, [0, 1, 0]), camera = tourner(q, [0, 0, -1]);
  if (camera[2] > -0.1) return null;
  const a = Math.hypot(haut[0], haut[1]), b = Math.hypot(camera[0], camera[1]);
  if (a > 0.15 && b > 0.15 && (haut[0] * camera[0] + haut[1] * camera[1]) / (a * b) < Math.cos(12 * RAD)) return null; // penché sur le côté
  return azimut([haut[0] + camera[0], haut[1] + camera[1]]);
}

const SANS = { az: 0, haut: 0 };
// Tourne une direction vers la droite, comme si on pivotait sur soi-même.
const pivoter = ([x, y, z], degres) => { const c = Math.cos(degres * RAD), s = Math.sin(degres * RAD); return [x * c + y * s, y * c - x * s, z]; };
const LENT = 25; // degrés par seconde : au-dessus, la boussole est en retard sur le gyroscope
const LOIN = 25; // degrés d'écart : ce n'est plus du bruit, le téléphone a perdu son repère

export function creerVisee() {
  let brut = null, lisse = null, quand = 0, elan = [0, 0, 0], vitesse = 0; // elan : vitesse de rotation autour de chaque axe
  let decalage = null, lu = null, precision = null, nb = 0, perdu = 0, ecart = null, fige = false;
  function boussole(m, dt) {
    if (m.absolu) { decalage = 0; lu = quand; return; } // Android compte déjà ses angles depuis le nord magnétique
    if (!Number.isFinite(m.cap) || !Number.isFinite(m.precision)) return;
    precision = m.precision; // négative : boussole pas calibrée
    const mien = capDuTelephone(brut);
    ecart = decalage === null ? null : difference(m.cap, azimut(tourner(brut, [0, 0, -1])) + decalage);
    if (precision < 0 || mien === null || vitesse > LENT) return;
    lu = quand;
    const mesure = m.cap - mien, e = decalage === null ? 0 : difference(mesure, decalage);
    perdu = Math.abs(e) > LOIN ? perdu + dt : 0;
    if (decalage === null || perdu > 1) { decalage = mesure; nb = 1; perdu = 0; fige = false; } else if (!perdu && !fige) decalage += e * Math.max(1 / ++nb, 1 - Math.exp(-dt / 3)); // moyenne des 3 dernières secondes
  }
  return {
    // m : { alpha, beta, gamma, cap, precision, absolu }. t : l'instant, en millisecondes.
    recevoir(m, t) {
      const dt = (t - quand) / 1000, q = quaternion(m.alpha, m.beta, m.gamma);
      if (brut && dt <= 0) return;
      if (!brut || dt > 0.5) { lisse = q; elan = [0, 0, 0]; vitesse = 0; } else {
        // Un tremblement va et vient : sur un dixième de seconde, il s'annule. Il ne reste que le vrai mouvement.
        elan = rotation(brut, q).map((x, k) => elan[k] + (x / dt - elan[k]) * (1 - Math.exp(-dt / 0.1)));
        vitesse = longueur(elan);
        // Immobile, on lisse beaucoup. Plus le téléphone tourne vite, moins on lisse, pour ne pas être en retard.
        lisse = melanger(lisse, q, 1 - Math.exp(-2 * Math.PI * (1.5 + 0.12 * vitesse) * dt));
      }
      brut = q; quand = t;
      boussole(m, Math.min(dt, 0.1));
    },
    // Après un calibrage, on n'écoute plus la boussole : elle déplacerait un ciel qu'on vient de poser au bon endroit. Le gyroscope suffit.
    figer(oui) { fige = oui; },
    // Direction visée. declinaison : l’angle entre le nord magnétique et le vrai nord, en degrés. Obligatoire : l’oublier donne un cap faux de quelques degrés.
    // reglage : la correction faite à la main en calibrant. ecran : de combien l'écran a tourné (0 debout, 90 ou 270 couché).
    etat(t, declinaison, { reglage = SANS, ecran = 0 } = {}) {
      if (!lisse) return null;
      const c = Math.cos(ecran * RAD), s = Math.sin(ecran * RAD), penche = [Math.cos(reglage.haut * RAD), Math.sin(reglage.haut * RAD)];
      const [d, h, v] = [[c, -s, 0], [s, c, 0], [0, 0, -1]].map((x) => pivoter(tourner(lisse, x), (decalage ?? 0) + declinaison + reglage.az));
      const axes = { droite: d, dessus: h.map((x, k) => x * penche[0] - v[k] * penche[1]), devant: v.map((x, k) => x * penche[0] + h[k] * penche[1]) };
      const haut = Math.asin(Math.max(-1, Math.min(1, axes.devant[2]))) / RAD;
      return {
        haut, az: decalage === null || Math.abs(haut) > 87 ? null : azimut(axes.devant), // au zénith, la direction ne veut plus rien dire
        axes: decalage === null ? null : axes, fige, precision, age: lu === null ? null : (t - lu) / 1000, lisible: capDuTelephone(brut) !== null, ecart, vitesse,
      };
    },
  };
}

// --- du ciel à l'écran ---
// axes : la droite de l'écran, le haut de l'écran et la direction visée, vus depuis le sol. focale : pixels pour un angle de 45°.
// Donne la place à l'écran, le milieu étant (0, 0), y vers le bas. null : c'est derrière toi.
const point = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function projeter({ droite, dessus, devant }, focale, v) {
  const z = point(devant, v);
  return z < 0.05 ? null : [focale * point(droite, v) / z, -focale * point(dessus, v) / z];
}
// Et l'inverse : quelle direction du ciel y a-t-il sous ce point de l'écran ?
export function direction3D({ droite, dessus, devant }, focale, x, y) {
  const v = devant.map((d, k) => d + (x * droite[k] - y * dessus[k]) / focale), n = longueur(v);
  return v.map((a) => a / n);
}
export const angle = (a, b) => 2 * Math.asin(Math.min(1, longueur(a.map((x, k) => x - b[k])) / 2)) / RAD;
// De quel côté tourner pour voir une direction, même derrière soi : 0 = vers le haut de l'écran, 90 = vers la droite.
export const cote = ({ droite, dessus }, v) => tour(Math.atan2(point(droite, v), point(dessus, v)) / RAD);

// Le doigt fait glisser le ciel de (dx, dy) pixels : quelle correction ajouter pour que le ciel suive le doigt ?
export function glisser(reglage, { droite, dessus, devant }, focale, dx, dy) {
  const plat = Math.max(0.3, Math.hypot(devant[0], devant[1])), [e, n] = [devant[1], -devant[0]].map((x) => x / Math.max(1e-6, Math.hypot(devant[0], devant[1])));
  const cr = droite[0] * e + droite[1] * n, sr = dessus[0] * e + dessus[1] * n; // tourner vers la droite déplace la visée dans cette direction de l'écran
  const az = -dx / (focale * plat * (Math.abs(cr) < 0.3 ? (cr < 0 ? -0.3 : 0.3) : cr)), haut = dy / focale - az * plat * sr;
  return { az: difference(reglage.az + az / RAD, 0), haut: Math.max(-30, Math.min(30, reglage.haut + haut / RAD)) };
}

// Ce qu'on peut honnêtement annoncer, en degrés. Sans calibrage : ce que dit la boussole. Après : au moins 3°, plus 1° toutes les 5 minutes,
// car le gyroscope glisse un peu. Ces deux nombres sont choisis avec prudence, ils n'ont pas été mesurés.
export function erreurProbable(etat, calibre, maintenant) {
  if (!etat?.axes) return null;
  if (calibre && etat.fige) return { deg: 3 + (maintenant - calibre.quand) / 300000, auMoins: true };
  return etat.precision === null ? { deg: null } : etat.precision < 0 ? null : { deg: etat.precision };
}

export const vers = ({ az, haut }) => [Math.sin(az * RAD) * Math.cos(haut * RAD), Math.cos(az * RAD) * Math.cos(haut * RAD), Math.sin(haut * RAD)];
export function moyenne(visees) {
  const v = visees.map(vers).reduce((s, x) => s.map((a, k) => a + x[k]), [0, 0, 0]);
  return { az: azimut(v), haut: Math.asin(v[2] / longueur(v)) / RAD };
}
// Erreur sur un repère dont on connaît la vraie place. ciel : l'écart total vu dans le ciel (près du zénith, un grand écart de direction est un petit écart dans le ciel).
export function erreur(vise, vrai) {
  const [a, b] = [vers(vise), vers(vrai)];
  return { az: difference(vise.az, vrai.az), haut: vise.haut - vrai.haut, ciel: 2 * Math.asin(Math.min(1, longueur(a.map((x, k) => x - b[k])) / 2)) / RAD };
}
