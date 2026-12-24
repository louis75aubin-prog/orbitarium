// La Lune et quelques étoiles brillantes : des repères dont on connaît la vraie place, pour mesurer l'erreur du téléphone.
const RAD = Math.PI / 180;
const sin = (x) => Math.sin(x * RAD), cos = (x) => Math.cos(x * RAD);

// Nom, ascension droite et déclinaison en l'an 2000, en degrés (catalogue Hipparcos). De la plus brillante à la moins brillante, l'étoile Polaire à part.
const ETOILES = [
  ['Sirius', 101.287, -16.716], ['Arcturus', 213.915, 19.182], ['Véga', 279.235, 38.784], ['Capella', 79.172, 45.998], ['Rigel', 78.634, -8.202], ['Procyon', 114.825, 5.225],
  ['Bételgeuse', 88.793, 7.407], ['Altaïr', 297.696, 8.868], ['Aldébaran', 68.980, 16.509], ['Antarès', 247.352, -26.432], ['Spica', 201.298, -11.161], ['Pollux', 116.329, 28.026],
  ['Fomalhaut', 344.413, -29.622], ['Deneb', 310.358, 45.280], ['Régulus', 152.093, 11.967], ['étoile Polaire', 37.955, 89.264],
];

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

// Vecteurs en kilomètres depuis le centre de la Terre, dans le même repère que les satellites : calcul.js s'en sert pareil.
export function vecteurs(jourJulien) {
  const T = (jourJulien - 2451545) / 36525, loin = 1e13; // la distance exacte des étoiles ne change rien à leur direction
  return [['Lune', lune(T)], ...ETOILES.map(([nom, a, d]) => [nom, precession([cos(d) * cos(a), cos(d) * sin(a), sin(d)], T).map((x) => x * loin)])];
}
