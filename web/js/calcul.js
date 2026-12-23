// Fil de calcul séparé : il fait toute la mécanique orbitale pour que l'écran reste fluide.
// Le fil principal lui envoie des messages {quoi, ...} et reçoit des tableaux de nombres.
import { json2satrec, sgp4, gstime, geodeticToEcf, eciToEcf, ecfToLookAngles, sunPos, shadowFraction } from '../vendor/satellite.js';

const RAYON = 6378.137; // km, l'unité de longueur du globe
const RAD = Math.PI / 180;
const JOUR_MS = 86400000;
const couches = {}; // nom -> [satrec]
const parId = new Map(); // numéro -> satrec

const jourJulien = (ms) => ms / JOUR_MS + 2440587.5;
const minutes = (rec, ms) => (jourJulien(ms) - rec.jdsatepoch) * 1440;

function creer(d, k, epoque) {
  const rec = json2satrec({
    NORAD_CAT_ID: d.id[k], EPOCH: new Date(epoque + d.ep[k] * JOUR_MS).toISOString(), MEAN_MOTION: d.n[k], ECCENTRICITY: d.e[k],
    INCLINATION: d.i[k], RA_OF_ASC_NODE: d.raan[k], ARG_OF_PERICENTER: d.argp[k], MEAN_ANOMALY: d.m[k], BSTAR: d.bstar[k],
    MEAN_MOTION_DOT: 0, MEAN_MOTION_DDOT: 0, // SGP4 ne se sert pas de ces deux-là
  });
  return rec;
}

function charger(nom, d, epoque) {
  couches[nom] = d.id.map((id, k) => {
    if (!parId.has(id)) parId.set(id, creer(d, k, epoque));
    return parId.get(id);
  });
}

function position(rec, ms) {
  const r = sgp4(rec, minutes(rec, ms));
  return r && r.position && Number.isFinite(r.position.x) ? r : null;
}

// Une « image clé » : position et vitesse de toute la couche à un instant. La carte graphique
// dessine ensuite toutes les images intermédiaires. Axes du globe : x, nord, -y.
function imageCle(nom, ms, tampon) {
  const recs = couches[nom];
  const t = tampon && tampon.length === recs.length * 6 ? tampon : new Float32Array(recs.length * 6);
  for (let k = 0; k < recs.length; k++) {
    const r = position(recs[k], ms);
    const o = k * 6;
    if (!r) { t.fill(0, o, o + 6); continue; }
    const { position: p, velocity: v } = r;
    t[o] = p.x / RAYON; t[o + 1] = p.z / RAYON; t[o + 2] = -p.y / RAYON;
    t[o + 3] = v.x / RAYON; t[o + 4] = v.z / RAYON; t[o + 5] = -v.y / RAYON;
  }
  return t;
}

// Tour complet d'un satellite, vu dans un repère qui ne tourne pas avec la Terre.
function orbite(id, ms, points = 240) {
  const rec = parId.get(id);
  if (!rec) return null;
  const periode = (2 * Math.PI / rec.no) * 60000;
  const t = new Float32Array((points + 1) * 3);
  for (let k = 0; k <= points; k++) {
    const r = position(rec, ms + (k / points - 0.5) * periode);
    if (!r) return null;
    t[k * 3] = r.position.x / RAYON; t[k * 3 + 1] = r.position.z / RAYON; t[k * 3 + 2] = -r.position.y / RAYON;
  }
  return t;
}

const lieuRad = (lieu) => ({ latitude: lieu.lat * RAD, longitude: lieu.lon * RAD, height: 0 });

// Hauteur du Soleil au-dessus de l'horizon, en degrés.
function hauteurSoleil(lieu, ms) {
  const s = sunPos(jourJulien(ms)).rsun;
  const g = gstime(jourJulien(ms));
  const e = eciToEcf(s, g);
  const n = Math.hypot(e.x, e.y, e.z);
  const la = lieu.lat * RAD, lo = lieu.lon * RAD;
  return Math.asin((e.x * Math.cos(la) * Math.cos(lo) + e.y * Math.cos(la) * Math.sin(lo) + e.z * Math.sin(la)) / n) / RAD;
}

function regard(rec, lieu, ms) {
  const r = position(rec, ms);
  if (!r) return null;
  const a = ecfToLookAngles(lieuRad(lieu), eciToEcf(r.position, gstime(jourJulien(ms))));
  return { haut: a.elevation / RAD, az: ((a.azimuth / RAD) + 360) % 360, dist: a.rangeSat, eci: r.position };
}

const eclaire = (eci, ms) => shadowFraction(sunPos(jourJulien(ms)).rsun, eci) < 0.5;

// Tous les satellites au-dessus de l'horizon, du plus haut au plus bas.
function ciel(nom, lieu, ms, mini) {
  const recs = couches[nom], sortie = [];
  const g = gstime(jourJulien(ms)), l = lieuRad(lieu), o = geodeticToEcf(l), soleil = sunPos(jourJulien(ms)).rsun;
  const norme = Math.hypot(o.x, o.y, o.z);
  for (let k = 0; k < recs.length; k++) {
    const r = position(recs[k], ms);
    if (!r) continue;
    const e = eciToEcf(r.position, g);
    if (e.x * o.x + e.y * o.y + e.z * o.z < 0.99 * norme * norme) continue; // sûrement sous l'horizon
    const a = ecfToLookAngles(l, e);
    const haut = a.elevation / RAD;
    if (haut >= mini) sortie.push([k, haut, ((a.azimuth / RAD) + 360) % 360, a.rangeSat, shadowFraction(soleil, r.position) < 0.5 ? 1 : 0]);
  }
  return { liste: sortie.sort((a, b) => b[1] - a[1]), soleil: hauteurSoleil(lieu, ms) };
}

// Prochains passages. « Visible » veut dire : au moins 10° au-dessus de l'horizon,
// ciel sombre (Soleil 6° sous l'horizon) et satellite encore éclairé par le Soleil.
const MINI = 10, NUIT = -6;
function passages(ids, lieu, debut, heures, toutes) {
  const sortie = [], pas = 60000, fin = debut + heures * 3600000;
  const nuit = [];
  for (let t = debut; t <= fin; t += pas * 5) nuit.push(hauteurSoleil(lieu, t) < NUIT + 1.5);
  for (const id of ids) {
    const rec = parId.get(id);
    if (!rec) continue;
    if (2 * Math.PI / rec.no > 600) continue; // plus de 10 h par tour : quasi immobile, pas de « passage »
    for (let t = debut; t <= fin; t += pas) {
      if (!toutes && !nuit[Math.floor((t - debut) / (pas * 5))]) { t += pas * 4; continue; }
      let r = regard(rec, lieu, t);
      if (!r) break;
      if (r.haut < MINI) {
        if (r.haut < -25) t += pas * 3; // loin sous l'horizon : on avance plus vite
        continue;
      }
      // Passage trouvé : on revient à son début, puis on le suit toutes les 5 secondes.
      let a = t;
      while (a > debut && (r = regard(rec, lieu, a - 5000)) && r.haut >= MINI) a -= 5000;
      let b = a, haut = null, premier = null, dernier = null;
      for (; b < fin + 3600000; b += 5000) {
        r = regard(rec, lieu, b);
        if (!r || r.haut < MINI) break;
        const vu = hauteurSoleil(lieu, b) < NUIT && eclaire(r.eci, b);
        if (toutes || vu) {
          const p = { t: b, haut: r.haut, az: r.az, dist: r.dist };
          premier ??= { ...p, vu }; dernier = p;
          if (!haut || p.haut > haut.haut) haut = p;
          if (vu) premier.vu = true;
        }
      }
      if (premier && dernier.t - premier.t >= 30000) sortie.push({ id, debut: premier, haut, fin: dernier, visible: premier.vu });
      t = b;
    }
  }
  return sortie.sort((x, y) => x.debut.t - y.debut.t);
}

const actions = {
  charger: ({ nom, d, epoque }) => { charger(nom, d, epoque); return [{ ok: true }]; },
  cle: ({ nom, ms, tampon }) => { const t0 = performance.now(); const t = imageCle(nom, ms, tampon); return [{ nom, ms, t, duree: performance.now() - t0 }, [t.buffer]]; },
  orbite: ({ id, ms }) => { const t = orbite(id, ms); return [{ id, t }, t ? [t.buffer] : []]; },
  ciel: ({ nom, lieu, ms, mini }) => [ciel(nom, lieu, ms, mini)],
  passages: ({ ids, lieu, ms, heures, toutes }) => { const t0 = performance.now(); return [{ liste: passages(ids, lieu, ms, heures, toutes), duree: performance.now() - t0 }]; },
  etat: ({ id, ms }) => {
    const rec = parId.get(id), r = rec && position(rec, ms);
    if (!r) return [null];
    const e = eciToEcf(r.position, gstime(jourJulien(ms)));
    const p = Math.hypot(e.x, e.y), lon = Math.atan2(e.y, e.x);
    let lat = Math.atan2(e.z, p), alt = 0;
    for (let k = 0; k < 5; k++) { // latitude sur une Terre légèrement aplatie
      const e2 = 0.00669437999, n = RAYON / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
      lat = Math.atan2(e.z + n * e2 * Math.sin(lat), p);
      alt = Math.abs(lat) < 1.4 ? p / Math.cos(lat) - n : Math.abs(e.z) / Math.abs(Math.sin(lat)) - n * (1 - e2);
    }
    const v = r.velocity;
    return [{ lat: lat / RAD, lon: lon / RAD, alt, vitesse: Math.hypot(v.x, v.y, v.z), age: minutes(rec, ms) / 1440, eclaire: eclaire(r.position, ms) }];
  },
};

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  self.onmessage = ({ data }) => {
    try {
      const [reponse, transferts = []] = actions[data.quoi](data);
      self.postMessage({ n: data.n, reponse }, transferts);
    } catch (erreur) {
      self.postMessage({ n: data.n, erreur: String(erreur) });
    }
  };
}
export { actions, charger, position, parId, passages, ciel, hauteurSoleil, imageCle };
