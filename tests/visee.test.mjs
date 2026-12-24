// Tests du « Mode ciel » : orientation du téléphone, nord magnétique, étoiles et Lune. Lancer : node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quaternion, tourner, capDuTelephone, creerVisee, difference, tour, moyenne, erreur } from '../web/js/visee.js';
import { champ, declinaison } from '../web/js/magnetisme.js';
import { actions } from '../web/js/calcul.js';

const T = JSON.parse(readFileSync(new URL('./temoins-ciel.json', import.meta.url)));
const RAD = Math.PI / 180;
const pres = (a, b, marge, quoi) => assert.ok(Math.abs(a - b) <= marge, `${quoi ?? ''} ${a} au lieu de ${b}`);

// Fabrique ce que donnerait un iPhone dont le dos vise (az, haut), penché de cote degrés. repere : le zéro au hasard de ses angles.
function iphone(az, haut, { cote = 0, repere = 0, precision = 10, cap } = {}) {
  const lacet = -(az - repere) * RAD, tangage = (90 + haut) * RAD, c = cote * RAD;
  const fois = (A, B) => A.map((l) => B[0].map((_, j) => l.reduce((s, x, k) => s + x * B[k][j], 0)));
  const Rz = (t) => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]], Rx = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
  const R = fois(fois(Rz(lacet), Rx(tangage)), Rz(c));
  // Mêmes formules que Safari (WebCoreMotionManager.mm) pour passer de la matrice aux trois angles.
  let a, b, g;
  if (R[2][2] > 0) { a = Math.atan2(-R[0][1], R[1][1]); b = Math.asin(R[2][1]); g = Math.atan2(-R[2][0], R[2][2]); } else { a = Math.atan2(R[0][1], -R[1][1]); b = -Math.asin(R[2][1]); b += b >= 0 ? -Math.PI : Math.PI; g = Math.atan2(R[2][0], -R[2][2]); }
  // Au-dessus de l'horizon, la boussole de l'iPhone peut donner la direction opposée : on simule ce défaut.
  return { alpha: tour(a / RAD), beta: b / RAD, gamma: g / RAD, cap: cap ?? tour(az + (haut > 0 ? 180 : 0)), precision };
}
// Joue une scène à 60 mesures par seconde.
function jouer(v, secondes, scene, t0 = 1000) {
  let t = t0;
  for (let k = 0; k < secondes * 60; k++) { t += 1000 / 60; v.recevoir(scene((t - t0) / 1000), t); }
  return t;
}

test('téléphone à plat, debout, couché : le dos vise au bon endroit', () => {
  const dos = (a, b, g) => tourner(quaternion(a, b, g), [0, 0, -1]).map((x) => Math.round(x * 1000) / 1000 + 0);
  assert.deepEqual(dos(0, 0, 0), [0, 0, -1]); // à plat sur une table : le sol
  assert.deepEqual(dos(0, 90, 0), [0, 1, 0]); // debout, dos vers le nord
  assert.deepEqual(dos(270, 90, 0), [1, 0, 0]); // debout, tourné d'un quart de tour à droite : l'est
  assert.deepEqual(dos(0, 180, 0), [0, 0, 1]); // écran vers le bas, au-dessus de la tête : le ciel
});

test('pas de saut quand le téléphone passe par la verticale', () => {
  const v = creerVisee();
  let t = jouer(v, 2, () => iphone(200, -40, { repere: 77 })), avant = null, sautAngles = 0, pire = 0, a0 = null;
  for (let haut = -40; haut <= 60; haut += 0.5) { // on lève le téléphone, un peu penché, de -40° à 60°
    const m = iphone(200, haut, { repere: 77, cote: 4 });
    t += 1000 / 60; v.recevoir(m, t);
    const e = v.etat(t, 0);
    if (avant) { pire = Math.max(pire, Math.abs(difference(e.az, avant.az)), Math.abs(e.haut - avant.haut)); sautAngles = Math.max(sautAngles, Math.abs(difference(m.alpha, a0))); }
    avant = e; a0 = m.alpha;
  }
  assert.ok(sautAngles > 90, `les angles bruts devraient sauter : ${sautAngles}`);
  assert.ok(pire < 1, `saut de ${pire}°`);
  jouer(v, 1, () => iphone(200, 60, { repere: 77, cote: 4 }), t);
  pres(v.etat(t + 1000, 0).az, 200, 1.5, 'direction'); pres(v.etat(t + 1000, 0).haut, 60, 0.1, 'hauteur');
});

test('la boussole inversée au-dessus de l’horizon ne change rien', () => {
  const v = creerVisee(), t = jouer(v, 2, () => iphone(30, -45, { repere: 250 }));
  jouer(v, 20, (s) => iphone(30 + s * 3, 50, { repere: 250 }), t);
  const e = v.etat(t + 20000, 0);
  pres(e.az, 90, 1, 'direction'); pres(e.haut, 50, 0.5, 'hauteur');
  assert.equal(e.lisible, false); assert.ok(e.age > 19 && Math.abs(Math.abs(e.ecart) - 180) < 1);
});

test('tant que la boussole n’a rien dit de sûr, pas de direction inventée, mais la hauteur marche', () => {
  const leve = creerVisee(); jouer(leve, 3, () => iphone(30, 40));
  assert.equal(leve.etat(4000, 0).az, null); pres(leve.etat(4000, 0).haut, 40, 0.1);
  const pasCalibree = creerVisee(); jouer(pasCalibree, 3, () => iphone(30, -40, { precision: -1 }));
  assert.equal(pasCalibree.etat(4000, 0).az, null); assert.equal(pasCalibree.etat(4000, 0).precision, -1);
  assert.equal(creerVisee().etat(0, 0), null);
});

test('téléphone trop penché sur le côté : la boussole attend', () => {
  const q = (o) => { const m = iphone(100, -40, o); return quaternion(m.alpha, m.beta, m.gamma); };
  assert.ok(capDuTelephone(q({})) !== null); assert.ok(capDuTelephone(q({ cote: 5 })) !== null);
  assert.equal(capDuTelephone(q({ cote: 30 })), null);
});

test('boussole qui tremble de 5° : la direction reste calme et juste', () => {
  const v = creerVisee(); let graine = 1;
  const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647 - 0.5; };
  const t = jouer(v, 5, () => iphone(120, -40, { cap: 120 + 10 * hasard() })), vus = [];
  jouer(v, 5, () => { vus.push(v.etat(0, 0).az); return iphone(120, -40, { cap: 120 + 10 * hasard() }); }, t);
  assert.ok(Math.max(...vus) - Math.min(...vus) < 1.5, `bouge de ${Math.max(...vus) - Math.min(...vus)}°`);
  pres(v.etat(0, 0).az, 120, 1);
});

test('le lissage n’a pas de retard visible, et enlève les tremblements de la main', () => {
  const v = creerVisee();
  let t = jouer(v, 2, () => iphone(0, -30));
  t = jouer(v, 1, (s) => iphone(60 * s, -30), t); // un quart de tour en une seconde et demie
  const retard = difference(60, v.etat(t, 0).az) / 60 * 1000;
  assert.ok(retard >= 0 && retard < 40, `retard de ${retard} ms`);
  const w = creerVisee(); jouer(w, 2, () => iphone(0, 30));
  const vus = []; jouer(w, 3, (s) => { vus.push(w.etat(0, 0).haut); return iphone(0, 30 + 0.5 * Math.sin(2 * Math.PI * 9 * s)); }, 3001); // main qui tremble 9 fois par seconde
  const reste = (Math.max(...vus.slice(60)) - Math.min(...vus.slice(60)));
  assert.ok(reste < 0.3, `il reste ${reste}° d’un tremblement de 1°`);
});

test('téléphone qui perd son repère : la boussole le retrouve en deux secondes', () => {
  const v = creerVisee(), t = jouer(v, 3, () => iphone(80, -40, { repere: 0 }));
  jouer(v, 2, () => iphone(80, -40, { repere: 140 }), t);
  pres(v.etat(t + 2000, 0).az, 80, 1);
});

test('Android : les angles partent déjà du nord magnétique', () => {
  const v = creerVisee(); jouer(v, 1, () => ({ ...iphone(300, 25), cap: undefined, precision: undefined, absolu: true }));
  pres(v.etat(2000, 0).az, 300, 0.1); assert.equal(v.etat(2000, 0).precision, null); pres(v.etat(2000, 2).az, 302, 0.1);
});

test('au zénith, pas de direction', () => { const v = creerVisee(), t = jouer(v, 1, () => iphone(10, -40)); jouer(v, 1, () => iphone(10, 89), t); assert.equal(v.etat(t, 0).az, null); });

test('nord magnétique : mêmes valeurs que la NOAA', () => {
  for (const [an, km, lat, lon, x, y, z, d] of T.champ) {
    const c = champ(lat, lon, an, km);
    pres(c.x, x, 0.06); pres(c.y, y, 0.06); pres(c.z, z, 0.06); pres(Math.atan2(c.y, c.x) / RAD, d, 0.006);
  }
  for (const [lat, lon, an, d] of T.declinaison) pres(declinaison(lat, lon, Date.UTC(Math.floor(an), 0, 1) + (an % 1) * 365.25 * 86400000), d, 0.01, `${lat}, ${lon}`);
});

test('Lune à 0,5° près, étoiles, planètes et Soleil à 0,1° près, comme astropy', () => {
  for (const { lat, lon, ms, attendu } of T.ciel) {
    const [{ liste }] = actions.astres({ lieu: { lat, lon }, ms }), nommes = liste.filter((a) => a.nom);
    assert.equal(nommes.length, Object.keys(attendu).length); assert.ok(nommes.length > 40);
    for (const a of nommes) { const [haut, az] = attendu[a.nom], e = erreur(a, { haut, az }).ciel; assert.ok(e < (a.nom === 'Lune' ? 0.5 : 0.1), `${a.nom} : ${e}°`); }
  }
});

test('erreur sur un repère', () => {
  const e = erreur({ az: 2, haut: 61 }, { az: 352, haut: 60 });
  pres(e.az, 10, 1e-9); pres(e.haut, 1, 1e-9); pres(e.ciel, 5.02, 0.05); // 10° de direction, mais seulement 5° dans le ciel à cette hauteur
  const m = moyenne([{ az: 359, haut: 10 }, { az: 3, haut: 10 }]); pres(difference(m.az, 1), 0, 1e-6);
});
test('l’écran corrige toujours le nord', () => {
  const v = creerVisee(); jouer(v, 1, () => iphone(100, -40));
  pres(v.etat(1000, 2.1).az, 102.1, 0.1); assert.ok(Number.isNaN(v.etat(1000).az)); // correction oubliée : pas de cap du tout, plutôt qu’un cap faux
  const code = readFileSync(new URL('../web/js/modeciel.js', import.meta.url), 'utf8'), combien = (x) => code.split(x).length - 1;
  assert.ok(combien('visee.etat(') >= 2); assert.equal(combien('visee.etat('), combien('visee.etat(performance.now(), nord'));
  assert.ok(!readFileSync(new URL('../web/js/mesure.js', import.meta.url), 'utf8').includes('.etat(')); // la page Précision passe par le Mode ciel
});
