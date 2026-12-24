// Dessine le Mode ciel. Ce fichier ne décide de rien : il reçoit des directions et les pose à l'écran, 60 fois par seconde.
import { projeter, angle, cote } from './visee.js';

const RAD = Math.PI / 180, TOUR = 2 * Math.PI;
const ROSE = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'].map((nom, k) => [nom, [Math.sin(k * 45 * RAD), Math.cos(k * 45 * RAD), 0]]);
// Quadrillage discret : les hauteurs 30° et 60°, et une ligne vers chaque point cardinal. Sans lui, on est perdu dès que l'horizon sort de l'écran.
const dir = (az, haut) => [Math.sin(az * RAD) * Math.cos(haut * RAD), Math.cos(az * RAD) * Math.cos(haut * RAD), Math.sin(haut * RAD)];
const suite = (n, f) => Array.from({ length: n }, (_, k) => f(k));
const GRILLE = [...[30, 60].map((haut) => suite(37, (k) => dir(k * 10, haut))), ...suite(8, (a) => suite(18, (k) => dir(a * 45, k * 5)))];
const HAUTEURS = suite(16, (k) => [k < 8 ? '30°' : '60°', dir(k * 45, k < 8 ? 30 : 60)]);
const PLANETES = { Mercure: '#c9c4bb', Vénus: '#fff3c4', Mars: '#ff8a5c', Jupiter: '#ffe2b8', Saturne: '#f2d98d' };
export const VISIBLE = '#ffd60a', GUIDE = '#30d158';
const POLICE = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
export const majuscule = (s) => s.replace(/^./, (c) => c.toUpperCase());

// La partie de l'écran qui montre le sol. L'horizon y est une ligne droite : on découpe l'écran le long de cette ligne.
export function sousHorizon({ droite, dessus, devant }, focale, L, H) {
  const sol = (p) => -(devant[2] * focale + p[0] * droite[2] - p[1] * dessus[2]); // positif sous l'horizon
  const coins = [[-L / 2, -H / 2], [L / 2, -H / 2], [L / 2, H / 2], [-L / 2, H / 2]], sortie = [], ligne = [];
  coins.forEach((a, k) => {
    const b = coins[(k + 1) % 4], u = sol(a), v = sol(b);
    if (u >= 0) sortie.push(a);
    if (u >= 0 !== v >= 0) { const t = u / (u - v), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; sortie.push(p); ligne.push(p); }
  });
  return { sol: sortie, ligne };
}
// Où est un satellite à cet instant, entre les deux directions calculées. part : 0 = la première, 1 = la seconde.
export const entre = (s, part) => [0, 1, 2].map((k) => s.a[k] + (s.b[k] - s.a[k]) * part);

// La flèche du guide se rapproche du milieu tant qu'une carte la cache. cartes : [gauche, haut, droite, bas], le milieu de l'écran étant (0, 0).
export function placeFleche(vers, loin, cartes) {
  const cachee = (R) => { const x = R * Math.sin(vers * RAD), y = -R * Math.cos(vers * RAD); return cartes.some(([a, b, c, d]) => x > a - 26 && x < c + 26 && y > b - 26 && y < d + 26); };
  let R = loin;
  while (R > 44 && cachee(R)) R -= 4;
  return Math.max(44, R);
}

export function creerScene(toile) {
  const g = toile.getContext('2d'), css = getComputedStyle(document.documentElement), roles = Array.from({ length: 9 }, (_, k) => css.getPropertyValue(`--r${k}`).trim());
  let L = 0, H = 0, r = 1, pris = [], contour = false;
  const mesurer = () => { r = Math.min(2, devicePixelRatio || 1); L = toile.clientWidth; H = toile.clientHeight; toile.width = Math.round(L * r); toile.height = Math.round(H * r); };
  const dedans = (p, bord = 0) => p && Math.abs(p[0]) < L / 2 + bord && Math.abs(p[1]) < H / 2 + bord;
  const rond = (x, y, R) => { g.beginPath(); g.arc(x, y, R, 0, TOUR); };
  // Un nom n'est écrit que s'il ne recouvre pas un nom déjà écrit : les plus importants passent d'abord.
  function nommer(texte, x, y, { taille = 13, gras = 500, couleur = '#fff', milieu = false } = {}) {
    const large = texte.length * taille * 0.56, x0 = milieu ? x - large / 2 : x, boite = [x0 - 3, y - taille * 0.7, x0 + large + 3, y + taille * 0.7];
    if (pris.some((p) => boite[0] < p[2] && boite[2] > p[0] && boite[1] < p[3] && boite[3] > p[1])) return;
    pris.push(boite);
    g.font = `${gras} ${taille}px ${POLICE}`; g.textAlign = milieu ? 'center' : 'left'; g.textBaseline = 'middle';
    if (contour) { g.strokeStyle = 'rgb(0 0 0 / .8)'; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeText(texte, x, y); }
    g.fillStyle = couleur; g.fillText(texte, x, y);
  }
  // Le côté éclairé de la Lune est toujours tourné vers le Soleil.
  function dessinerLune(x, y, R, axes, lune, soleil) {
    const c = Math.cos(angle(lune, soleil) * RAD), vers = cote(axes, soleil.map((s, k) => s - c * lune[k])) - 90;
    g.save(); g.translate(x, y); g.rotate(vers * RAD);
    rond(0, 0, R); g.fillStyle = '#4a4a52'; g.fill();
    g.beginPath(); g.arc(0, 0, R, -TOUR / 4, TOUR / 4); g.ellipse(0, 0, Math.abs(c) * R, R, 0, TOUR / 4, -TOUR / 4, c > 0); g.fillStyle = '#f5f3e7'; g.fill();
    g.restore();
  }
  function fond(axes, focale, camera) {
    if (camera) { g.clearRect(-L / 2, -H / 2, L, H); g.fillStyle = 'rgb(5 7 12 / .3)'; } else g.fillStyle = '#05070c';
    g.fillRect(-L / 2, -H / 2, L, H);
    const { sol, ligne } = sousHorizon(axes, focale, L, H);
    if (!camera && sol.length) { g.beginPath(); sol.forEach((p) => g.lineTo(...p)); g.fillStyle = '#141a16'; g.fill(); }
    if (ligne.length === 2) { g.beginPath(); g.moveTo(...ligne[0]); g.lineTo(...ligne[1]); g.strokeStyle = '#6f8f7a'; g.lineWidth = 2; g.stroke(); }
    for (const [nom, v] of ROSE) { const p = projeter(axes, focale, v); if (dedans(p, 20)) nommer(nom, p[0], p[1] + 16, { taille: nom.length === 1 ? 22 : 15, gras: 700, couleur: nom === 'N' ? '#ff6961' : '#d7e6dc', milieu: true }); }
  }
  function tracer(axes, focale, points) {
    let leve = true;
    for (const v of points) { const p = projeter(axes, focale, v); if (!p) { leve = true; continue; } if (leve) g.moveTo(...p); else g.lineTo(...p); leve = false; }
  }
  function quadriller(axes, focale) {
    g.beginPath(); for (const points of GRILLE) tracer(axes, focale, points);
    g.strokeStyle = '#1e2a3d'; g.lineWidth = 1; g.stroke();
    for (const [texte, v] of HAUTEURS) { const p = projeter(axes, focale, v); if (dedans(p)) nommer(texte, p[0] + 4, p[1] - 9, { taille: 11, gras: 400, couleur: '#7f8ea6' }); }
  }
  function etoiles(axes, focale, astres) {
    g.beginPath();
    for (const a of astres) {
      if (a.genre !== 'etoile' || a.v[2] < 0) continue;
      const p = projeter(axes, focale, a.v);
      if (!dedans(p)) continue;
      const R = Math.max(0.8, Math.min(3.4, 2.7 - 0.55 * a.mag));
      g.moveTo(p[0] + R, p[1]); g.arc(p[0], p[1], R, 0, TOUR);
    }
    g.fillStyle = '#fff'; g.fill();
  }
  function nommerAstres(axes, focale, astres) {
    const soleil = astres.find((a) => a.genre === 'soleil');
    for (const a of astres) {
      if (!a.nom || a.v[2] < -0.01) continue;
      const p = projeter(axes, focale, a.v);
      if (!dedans(p, 30)) continue;
      const [x, y] = p;
      if (a.genre === 'soleil') { rond(x, y, 13); g.fillStyle = '#ff9f0a'; g.fill(); nommer('Soleil : ne le regarde pas', x, y + 26, { gras: 700, couleur: '#ffb340', milieu: true }); }
      else if (a.genre === 'lune') { dessinerLune(x, y, 10, axes, a.v, soleil.v); nommer(a.nom, x + 16, y, { gras: 600 }); }
      else if (a.genre === 'planete') { rond(x, y, 4); g.fillStyle = PLANETES[a.nom]; g.fill(); nommer(a.nom, x + 9, y, { gras: 600, couleur: PLANETES[a.nom] }); }
      else nommer(majuscule(a.nom), x + 8, y, { taille: 12, gras: 400, couleur: '#b9c2d0' });
    }
  }
  function satellites(axes, focale, sats, part, vise) {
    for (const s of sats) {
      const p = projeter(axes, focale, entre(s, part));
      if (!dedans(p, 10)) continue;
      const [x, y] = p;
      if (s.genre === 'autre') { g.fillStyle = roles[s.role]; g.fillRect(x - 1.5, y - 1.5, 3, 3); } else {
        const queue = projeter(axes, focale, entre(s, part - 5)); // d'où il vient : les 10 dernières secondes
        if (queue) { g.beginPath(); g.moveTo(...queue); g.lineTo(x, y); g.strokeStyle = VISIBLE; g.globalAlpha = 0.5; g.lineWidth = 2; g.stroke(); g.globalAlpha = 1; }
        rond(x, y, s.genre === 'station' ? 6 : 4);
        if (s.vu) { g.fillStyle = VISIBLE; g.fill(); } else { g.fillStyle = '#05070c'; g.fill(); g.strokeStyle = VISIBLE; g.lineWidth = 2; g.stroke(); }
      }
      if (s === vise) { rond(x, y, 15); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
    }
  }
  const nommerSatellites = (axes, focale, sats, part, vise) => {
    for (const s of [vise, ...sats.filter((x) => x.genre === 'station' && x !== vise)]) {
      const p = s && projeter(axes, focale, entre(s, part));
      if (dedans(p)) nommer(s.nom, p[0], p[1] - 26, { taille: s === vise ? 15 : 13, gras: 700, milieu: true });
    }
  };
  function guider(axes, focale, { chemin, cible, cartes }) {
    g.beginPath();
    tracer(axes, focale, chemin);
    g.strokeStyle = GUIDE; g.lineWidth = 2; g.setLineDash([2, 7]); g.lineCap = 'round'; g.stroke(); g.setLineDash([]);
    const p = projeter(axes, focale, cible);
    if (dedans(p, -30)) { rond(p[0], p[1], 20); g.lineWidth = 3; g.stroke(); return; }
    const sens = cote(axes, cible); // la cible est hors de l'écran : une flèche dit de quel côté tourner
    g.save(); g.rotate(sens * RAD); g.translate(0, -placeFleche(sens, Math.min(L, H) * 0.27, cartes));
    g.beginPath(); g.moveTo(0, -24); g.lineTo(20, 8); g.lineTo(7, 4); g.lineTo(7, 26); g.lineTo(-7, 26); g.lineTo(-7, 4); g.lineTo(-20, 8); g.closePath();
    g.fillStyle = GUIDE; g.strokeStyle = '#05070c'; g.lineWidth = 3; g.stroke(); g.fill(); g.restore();
  }
  // Le petit rond : ce que tu vises. Le grand cercle en pointillé : l'erreur probable.
  function viseur(focale, erreur, legende) {
    if (legende) nommer(legende, 0, 24, { gras: 600, couleur: '#d5dbe6', milieu: true });
    rond(0, 0, 9); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    if (!erreur || erreur > 60) return;
    const R = focale * Math.tan(erreur * RAD), n = Math.max(12, Math.round(R * TOUR / 14)); // tiret par tiret : Safari oublie parfois les pointillés d'un cercle entier
    g.beginPath(); for (let k = 0; k < n; k++) { const a = k * TOUR / n; g.moveTo(R * Math.cos(a), R * Math.sin(a)); g.arc(0, 0, R, a, a + 6 / R); }
    g.strokeStyle = 'rgb(255 255 255 / .55)'; g.lineWidth = 1.5; g.stroke();
  }
  return {
    mesurer,
    get taille() { return [L, H]; },
    dessiner({ axes, focale, astres, sats, part, vise, guide, erreur, legende, camera }) {
      if (!L) return;
      g.setTransform(r, 0, 0, r, L / 2 * r, H / 2 * r); pris = []; contour = camera;
      fond(axes, focale, camera);
      if (!camera) quadriller(axes, focale);
      etoiles(axes, focale, astres);
      satellites(axes, focale, sats, part, vise);
      if (guide) guider(axes, focale, guide);
      nommerSatellites(axes, focale, sats, part, vise);
      nommerAstres(axes, focale, astres);
      viseur(focale, erreur, legende);
    },
  };
}
