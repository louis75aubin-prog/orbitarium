// Les astres du Mode ciel : étoiles brillantes, Lune, planètes et Soleil. Ils servent aussi de repères pour mesurer et corriger l'erreur du téléphone.
import { ETOILES } from './etoiles.js';

const RAD = Math.PI / 180;
const sin = (x) => Math.sin(x * RAD), cos = (x) => Math.cos(x * RAD);

// L'axe de la Terre tourne lentement, comme une toupie : les étoiles ont glissé d'environ un tiers de degré depuis l'an 2000.
function precession([x, y, z], T) {
  const a = 0.640616 * T, b = 0.640616 * T, c = 0.556753 * T; // trois rotations, en degrés
  const x1 = x * cos(a) - y * sin(a), y1 = x * sin(a) + y * cos(a);
  const x2 = x1 * cos(c) - z * sin(c), z2 = x1 * sin(c) + z * cos(c);
  return [x2 * cos(b) - y1 * sin(b), x2 * sin(b) + y1 * cos(b), z2];
}

// Formule courte de l'Astronomical Almanac : la Lune à environ 0,3° près, bien mieux qu'une boussole de téléphone.
function lune(T) {
  const lo = 218.32 + 481267.881 * T + 6.29 * sin(135 + 477198.87 * T) - 1.27 * sin(259.3 - 413335.36 * T) + 0.66 * sin(235.7 + 890534.22 * T) + 0.21 * sin(269.9 + 954397.74 * T) - 0.19 * sin(357.5 + 35999.05 * T) - 0.11 * sin(186.5 + 966404.03 * T);
  const la = 5.13 * sin(93.3 + 483202.02 * T) + 0.28 * sin(228.2 + 960400.89 * T) - 0.28 * sin(318.3 + 6003.15 * T) - 0.17 * sin(217.6 - 407332.21 * T);
  const parallaxe = 0.9508 + 0.0518 * cos(135 + 477198.87 * T) + 0.0095 * cos(259.3 - 413335.36 * T) + 0.0078 * cos(235.7 + 890534.22 * T) + 0.0028 * cos(269.9 + 954397.74 * T);
  const r = 6378.14 / sin(parallaxe), e = 23.439 - 0.013 * T, x = cos(la) * cos(lo), y = cos(la) * sin(lo), z = sin(la);
  return [r * x, r * (cos(e) * y - sin(e) * z), r * (sin(e) * y + cos(e) * z)];
}

// Orbites simplifiées des planètes, valables de 1800 à 2050 (JPL, « Approximate Positions of the Planets », tableau 1).
// Pour chacune : taille de l'orbite, excentricité, inclinaison, longitude moyenne, longitude du périhélie, longitude du nœud. Puis leur changement par siècle.
const TERRE = [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0];
const PLANETES = {
  Mercure: [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  Vénus: [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255, 0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
  Mars: [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  Jupiter: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  Saturne: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
};
// Place d'une planète autour du Soleil, dans le plan de l'orbite de la Terre.
function autourDuSoleil(o, T) {
  const [a, e, i, L, p, n] = [0, 1, 2, 3, 4, 5].map((k) => o[k] + o[k + 6] * T), M = (L - p) % 360;
  let E = M + e / RAD * sin(M);
  for (let k = 0; k < 6; k++) E -= (E - e / RAD * sin(E) - M) / (1 - e * cos(E)); // équation de Kepler, par la méthode de Newton
  const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E), w = p - n;
  const u = x * cos(w) - y * sin(w), v = x * sin(w) + y * cos(w);
  return [u * cos(n) - v * cos(i) * sin(n), u * sin(n) + v * cos(i) * cos(n), v * sin(i)];
}
// Vue depuis la Terre : la place de la planète moins celle de la Terre. Le Soleil est au milieu : zéro moins la Terre.
function depuisLaTerre(place, T) {
  const t = autourDuSoleil(TERRE, T), [x, y, z] = place.map((v, k) => v - t[k]), e = 23.43928;
  return precession([x, y * cos(e) - z * sin(e), y * sin(e) + z * cos(e)], T);
}

// Vecteurs en kilomètres depuis le centre de la Terre, dans le même repère que les satellites : calcul.js s'en sert pareil.
export function vecteurs(jourJulien) {
  const T = (jourJulien - 2451545) / 36525, UA = 149597870.7, loin = 1e13; // la distance exacte des étoiles ne change rien à leur direction
  const km = (v, n) => v.map((x) => x * n);
  return [
    { nom: 'Soleil', genre: 'soleil', v: km(depuisLaTerre([0, 0, 0], T), UA) }, { nom: 'Lune', genre: 'lune', v: lune(T) },
    ...Object.entries(PLANETES).map(([nom, o]) => ({ nom, genre: 'planete', v: km(depuisLaTerre(autourDuSoleil(o, T), T), UA) })),
    ...ETOILES.map(([a, d, mag, nom]) => ({ nom, genre: 'etoile', mag, v: km(precession([cos(d) * cos(a), cos(d) * sin(a), sin(d)], T), loin) })),
  ];
}
