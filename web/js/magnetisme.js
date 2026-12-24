// De combien de degrés la boussole se trompe-t-elle de nord ? Son aiguille montre le nord magnétique, pas le pôle Nord.
// Modèle magnétique mondial WMM2025 (NOAA et British Geological Survey, domaine public), valable de 2025 à fin 2029.
// Tout est calculé dans le téléphone : la position n'est envoyée nulle part.
const RAD = Math.PI / 180, EPOQUE = 2025, RAYON = 6371.2;
export const FIN = 2030; // ensuite, il faudra le modèle suivant
// Une ligne par degré n (de 1 à 12), un groupe par ordre m (de 0 à n) : g, h, et leur changement par an.
const COEFS = [
  [[-29351.8,0,12,0], [-1410.8,4545.4,9.7,-21.5]],
  [[-2556.6,0,-11.6,0], [2951.1,-3133.6,-5.2,-27.7], [1649.3,-815.1,-8,-12.1]],
  [[1361,0,-1.3,0], [-2404.1,-56.6,-4.2,4], [1243.8,237.5,0.4,-0.3], [453.6,-549.5,-15.6,-4.1]],
  [[895,0,-1.6,0], [799.5,278.6,-2.4,-1.1], [55.7,-133.9,-6,4.1], [-281.1,212,5.6,1.6], [12.1,-375.6,-7,-4.4]],
  [[-233.2,0,0.6,0], [368.9,45.4,1.4,-0.5], [187.2,220.2,0,2.2], [-138.7,-122.9,0.6,0.4], [-142,43,2.2,1.7], [20.9,106.1,0.9,1.9]],
  [[64.4,0,-0.2,0], [63.8,-18.4,-0.4,0.3], [76.9,16.8,0.9,-1.6], [-115.7,48.8,1.2,-0.4], [-40.9,-59.8,-0.9,0.9], [14.9,10.9,0.3,0.7], [-60.7,72.7,0.9,0.9]],
  [[79.5,0,-0,0], [-77,-48.9,-0.1,0.6], [-8.8,-14.4,-0.1,0.5], [59.3,-1,0.5,-0.8], [15.8,23.4,-0.1,0], [2.5,-7.4,-0.8,-1], [-11.1,-25.1,-0.8,0.6], [14.2,-2.3,0.8,-0.2]],
  [[23.2,0,-0.1,0], [10.8,7.1,0.2,-0.2], [-17.5,-12.6,0,0.5], [2,11.4,0.5,-0.4], [-21.7,-9.7,-0.1,0.4], [16.9,12.7,0.3,-0.5], [15,0.7,0.2,-0.6], [-16.8,-5.2,-0,0.3], [0.9,3.9,0.2,0.2]],
  [[4.6,0,-0,0], [7.8,-24.8,-0.1,-0.3], [3,12.2,0.1,0.3], [-0.2,8.3,0.3,-0.3], [-2.5,-3.3,-0.3,0.3], [-13.1,-5.2,0,0.2], [2.4,7.2,0.3,-0.1], [8.6,-0.6,-0.1,-0.2], [-8.7,0.8,0.1,0.4], [-12.9,10,-0.1,0.1]],
  [[-1.3,0,0.1,0], [-6.4,3.3,0,0], [0.2,0,0.1,-0], [2,2.4,0.1,-0.2], [-1,5.3,-0,0.1], [-0.6,-9.1,-0.3,-0.1], [-0.9,0.4,0,0.1], [1.5,-4.2,-0.1,0], [0.9,-3.8,-0.1,-0.1], [-2.7,0.9,-0,0.2], [-3.9,-9.1,-0,-0]],
  [[2.9,0,0,0], [-1.5,0,-0,-0], [-2.5,2.9,0,0.1], [2.4,-0.6,0,-0], [-0.6,0.2,0,0.1], [-0.1,0.5,-0.1,-0], [-0.6,-0.3,0,-0], [-0.1,-1.2,-0,0.1], [1.1,-1.7,-0.1,-0], [-1,-2.9,-0.1,0], [-0.2,-1.8,-0.1,0], [2.6,-2.3,-0.1,0]],
  [[-2,0,0,0], [-0.2,-1.3,0,-0], [0.3,0.7,-0,0], [1.2,1,-0,-0.1], [-1.3,-1.4,-0,0.1], [0.6,-0,-0,-0], [0.6,0.6,0.1,-0], [0.5,-0.1,-0,-0], [-0.1,0.8,0,0], [-0.4,0.1,0,-0], [-0.2,-1,-0.1,-0], [-1.3,0.1,-0,0], [-0.7,0.2,-0.1,-0.1]],
];

export const annee = (ms) => { const a = new Date(ms).getUTCFullYear(), d = Date.UTC(a, 0, 1); return a + (ms - d) / (Date.UTC(a + 1, 0, 1) - d); };

// Champ magnétique vers le nord (x), l'est (y) et le bas (z), en nanoteslas. alt en kilomètres.
export function champ(lat, lon, an, alt = 0) {
  const f = Math.max(-89.999, Math.min(89.999, lat)) * RAD, l = lon * RAD, dt = an - EPOQUE;
  // La Terre est un peu aplatie : le modèle est écrit pour une boule, on passe de l'une à l'autre.
  const e2 = 0.00669437999014, N = 6378.137 / Math.sqrt(1 - e2 * Math.sin(f) ** 2);
  const p = (N + alt) * Math.cos(f), h = (N * (1 - e2) + alt) * Math.sin(f), r = Math.hypot(p, h), c = h / r, s = p / r; // c et s : cosinus et sinus de l'angle au pôle
  const P = [[1]], D = [[0]]; // polynômes de Legendre et leur pente, de proche en proche
  let x = 0, y = 0, z = 0;
  for (let n = 1; n <= 12; n++) {
    P[n] = []; D[n] = [];
    const a = (RAYON / r) ** (n + 2);
    for (let m = 0; m <= n; m++) {
      if (m === n) {
        const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n));
        P[n][n] = k * s * P[n - 1][n - 1]; D[n][n] = k * (s * D[n - 1][n - 1] + c * P[n - 1][n - 1]);
      } else {
        const k = Math.sqrt((n - 1) ** 2 - m * m), d = Math.sqrt(n * n - m * m);
        P[n][m] = ((2 * n - 1) * c * P[n - 1][m] - k * (P[n - 2]?.[m] ?? 0)) / d;
        D[n][m] = ((2 * n - 1) * (c * D[n - 1][m] - s * P[n - 1][m]) - k * (D[n - 2]?.[m] ?? 0)) / d;
      }
      const [g0, h0, dg, dh] = COEFS[n - 1][m], g = g0 + dt * dg, q = h0 + dt * dh, cm = Math.cos(m * l), sm = Math.sin(m * l);
      x += a * (g * cm + q * sm) * D[n][m];
      y += a * m * (g * sm - q * cm) * P[n][m] / s;
      z -= a * (n + 1) * (g * cm + q * sm) * P[n][m];
    }
  }
  const b = Math.asin(c) - f;
  return { x: x * Math.cos(b) - z * Math.sin(b), y, z: x * Math.sin(b) + z * Math.cos(b) };
}
// Positif : le nord magnétique est à droite (à l'est) du vrai nord. Vrai cap = cap de la boussole + déclinaison.
export function declinaison(lat, lon, ms) { const { x, y } = champ(lat, lon, annee(ms)); return Math.atan2(y, x) / RAD; }
