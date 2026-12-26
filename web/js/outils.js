// Petites fonctions partagées : fabriquer du HTML sans injection, écrire dates et nombres en français.
export function h(balise, props = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [cle, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (cle.startsWith('on')) e.addEventListener(cle.slice(2), v);
    else if (cle === 'class') e.className = v;
    else if (cle === 'checked' || cle === 'value') e[cle] = v;
    else e.setAttribute(cle, v === true ? '' : v);
  }
  e.append(...enfants.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}

export const nombre = (x, dec = 0) => x.toLocaleString('fr-FR', { maximumFractionDigits: dec, minimumFractionDigits: dec });
export const pluriel = (n, mot, plusieurs = mot + 's') => `${nombre(n)} ${n > 1 ? plusieurs : mot}`;
export const JOUR = 86400000;
export const ORIGINE = Date.UTC(1957, 9, 4); // le jour 0 : lancement de Spoutnik 1
export const versJour = (ms) => (ms - ORIGINE) / JOUR;
export const dateDuJour = (jour) => new Date(ORIGINE + jour * JOUR);
export const dateLongue = (jour) => dateDuJour(jour).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const heure = (ms, s) => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: s ? '2-digit' : undefined });
export const jourCourt = (ms) => new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
export const jourRelatif = (ms) => {
  const minuit = (t) => new Date(t).setHours(0, 0, 0, 0);
  const n = Math.round((minuit(ms) - minuit(Date.now())) / JOUR);
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return 'Demain';
  if (n === -1) return 'Hier';
  return new Date(ms).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase());
};
// « 2 j 4 h », « 5 h 07 min », « 12 min 08 s » : deux unités suffisent.
export function compte(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), j = Math.floor(s / 86400), hh = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60, deux = (x) => String(x).padStart(2, '0');
  if (j) return `${j} j ${hh} h`;
  if (hh) return `${hh} h ${deux(m)} min`;
  return m ? `${m} min ${deux(s % 60)} s` : `${s} s`;
}
const ROSE = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
export const direction = (az) => { const d = ROSE[Math.round(az / 45) % 8]; return d === 'est' || d === 'ouest' ? `à l’${d}` : `au ${d}`; };
// L'endroit où l'on arrive en partant de (lat, lon) vers le cap donné, après « angle » degrés sur la Terre (1° vaut 111 km).
export function plusLoin(lat, lon, cap, angle) {
  const r = Math.PI / 180, a = angle * r, f = lat * r, c = cap * r, s = Math.sin(f) * Math.cos(a) + Math.cos(f) * Math.sin(a) * Math.cos(c);
  return [Math.asin(s) / r, lon + Math.atan2(Math.sin(c) * Math.sin(a) * Math.cos(f), Math.cos(a) - Math.sin(f) * s) / r];
}
/** Le cap pour aller d'un point à un autre, en degrés (0 : nord, 90 : est). */
export function capVers(lat, lon, lat2, lon2) {
  const r = Math.PI / 180, d = (lon2 - lon) * r;
  return Math.atan2(Math.sin(d) * Math.cos(lat2 * r), Math.cos(lat * r) * Math.sin(lat2 * r) - Math.sin(lat * r) * Math.cos(lat2 * r) * Math.cos(d)) / r;
}
export const sansAccent = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const coord = (lat, lon) => `${nombre(Math.abs(lat), 1)}°\u00a0${lat >= 0 ? 'N' : 'S'}, ${nombre(Math.abs(lon), 1)}°\u00a0${lon >= 0 ? 'E' : 'O'}`;
const symbole = (trace) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 12 12');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', trace);
  s.append(p);
  return s;
};
export const croix = () => symbole('M1.5 1.5l9 9M10.5 1.5l-9 9');
export const cloche = () => symbole('M1.8 9.2h8.4M3 9.2V5.4a3 3 0 0 1 6 0v3.8M6 2.4V1.2M5 11h2');
export const chevron = () => symbole('M7.5 1.5 3 6l4.5 4.5');
// Quand l'écran change de taille, à quelle distance remettre le globe ? null : ne pas y toucher.
// On recadre quand le téléphone passe de debout à couché, ou l'inverse. Un téléphone pliant annonce plusieurs tailles de suite :
// tant que personne n'a zoomé depuis (la distance est restée celle qu'on a posée), on recadre à chacune, sinon le globe garde la taille d'un écran de passage.
export function recadreur(sens) {
  let posee = null;
  return (debout, distance, normale) => {
    if (debout === sens && distance !== posee) return null;
    sens = debout;
    return (posee = normale);
  };
}
export const moinsDeMouvement = matchMedia('(prefers-reduced-motion: reduce)');
