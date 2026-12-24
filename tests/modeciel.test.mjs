// Tests du « Mode ciel » : la place de chaque point à l'écran, le guide, le calibrage et la caméra. Lancer : node --test tests/modeciel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerVisee, projeter, direction3D, angle, cote, glisser, erreurProbable, vers, difference, tour } from '../web/js/visee.js';
import { sousHorizon, entre, placeFleche } from '../web/js/scene.js';
import { choisirPassage, surTrajet, geste } from '../web/js/guide.js';
import { creerCamera, focaleImage } from '../web/js/camera.js';
import { actions } from '../web/js/calcul.js';

const RAD = Math.PI / 180, F = 600;
const pres = (a, b, marge, quoi) => assert.ok(Math.abs(a - b) <= marge, `${quoi ?? ''} ${a} au lieu de ${b}`);
const place = (axes, az, haut) => projeter(axes, F, vers({ az, haut }));

// Un téléphone dont le dos vise (az, haut), tourné de cote degrés. La boussole est lue debout, puis le téléphone va à sa place.
function telephone(az, haut, { cote: penche = 0, ecran = 0, reglage, biais = 0 } = {}) {
  const mesure = (a, h, c) => {
    const fois = (A, B) => A.map((l) => B[0].map((_, j) => l.reduce((s, x, k) => s + x * B[k][j], 0)));
    const Rz = (t) => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]], Rx = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
    const R = fois(fois(Rz(-(a - 77) * RAD), Rx((90 + h) * RAD)), Rz(c * RAD));
    let x, y, z;
    if (R[2][2] > 0) { x = Math.atan2(-R[0][1], R[1][1]); y = Math.asin(R[2][1]); z = Math.atan2(-R[2][0], R[2][2]); } else { x = Math.atan2(R[0][1], -R[1][1]); y = -Math.asin(R[2][1]); y += y >= 0 ? -Math.PI : Math.PI; z = Math.atan2(R[2][0], -R[2][2]); }
    return { alpha: tour(x / RAD), beta: y / RAD, gamma: z / RAD, cap: tour(a + biais + (h > 0 ? 180 : 0)), precision: 10 };
  };
  const v = creerVisee(); let t = 1000;
  const aller = (a, h, c, n = 90) => { for (let k = 0; k < n; k++) v.recevoir(mesure(a, h, c), t += 1000 / 60); return v.etat(t, 0, { reglage, ecran }); };
  aller(az, -40, 0);
  return { v, aller, etat: aller(az, haut, penche), t: () => t };
}

test('ce que je vise est au milieu, l’est à droite du nord, le haut en haut', () => {
  const { axes } = telephone(0, 20).etat;
  const [x, y] = place(axes, 0, 20); pres(x, 0, 6); pres(y, 0, 3);
  assert.ok(place(axes, 10, 20)[0] > 80 && place(axes, 350, 20)[0] < -80);
  assert.ok(place(axes, 0, 30)[1] < -80 && place(axes, 0, 10)[1] > 80);
  assert.equal(place(axes, 180, 20), null); // derrière moi : rien à l'écran
});

test('écran couché, dans les deux sens ou à l’envers : le ciel reste droit', () => {
  for (const [penche, ecran] of [[0, 0], [90, 90], [-90, 270], [180, 180]]) {
    const { axes } = telephone(200, 15, { cote: penche, ecran }).etat, [x, y] = place(axes, 200, 25), [u, w] = place(axes, 210, 15);
    pres(x, 0, 8, `écran ${ecran}`); pres(y, -F * Math.tan(10 * RAD), 4, `écran ${ecran}`); assert.ok(u > 90 && Math.abs(w) < 12, `écran ${ecran} : ${u}, ${w}`);
  }
});

test('du ciel à l’écran et retour, on retombe au même endroit', () => {
  const { axes } = telephone(130, 40, { cote: 12 }).etat;
  for (const [x, y] of [[0, 0], [150, -300], [-190, 380]]) { const p = projeter(axes, F, direction3D(axes, F, x, y)); pres(p[0], x, 1e-6); pres(p[1], y, 1e-6); }
});

test('l’horizon : une ligne droite, le sol dessous', () => {
  const vue = (haut) => sousHorizon(telephone(90, haut).etat.axes, F, 390, 844);
  const { ligne, sol } = vue(10);
  assert.equal(ligne.length, 2); for (const p of ligne) pres(p[1], F * Math.tan(10 * RAD), 3);
  assert.ok(sol.every((p) => p[1] > 95));
  assert.deepEqual(vue(70), { sol: [], ligne: [] }); // que du ciel
  assert.equal(vue(-70).sol.length, 4); // que du sol
});

test('la flèche montre le bon côté, même pour un point derrière moi', () => {
  const { axes } = telephone(100, 10).etat;
  pres(cote(axes, vers({ az: 150, haut: 10 })), 88, 8); pres(cote(axes, vers({ az: 50, haut: 10 })), 272, 8);
  pres(difference(cote(axes, vers({ az: 100, haut: 60 })), 0), 0, 2); assert.ok(cote(axes, vers({ az: 240, haut: 10 })) < 180);
});

test('la flèche du guide ne passe pas sous une carte', () => {
  const carte = [[-185, -280, 185, -80]]; // en haut de l'écran
  assert.equal(placeFleche(180, 105, carte), 105); assert.equal(placeFleche(90, 105, carte), 105); // en bas et à droite : rien ne gêne
  const R = placeFleche(0, 105, carte); assert.ok(R <= 54 && R >= 44, `${R}`);
  assert.equal(placeFleche(0, 105, [[-200, -300, 200, 300]]), 44); // tout est caché : elle reste près du milieu
});

test('calibrage : le ciel suit le doigt', () => {
  for (const [haut, penche, ecran] of [[5, 0, 0], [45, 0, 0], [60, 0, 0], [30, 90, 90]]) for (const [dx, dy] of [[40, 0], [0, -40], [-25, 30]]) {
    const { v, etat, t } = telephone(200, haut, { cote: penche, ecran }), astre = direction3D(etat.axes, F, 0, 0);
    let reglage = { az: 0, haut: 0 };
    for (let k = 0; k < 10; k++) reglage = glisser(reglage, v.etat(t(), 0, { reglage, ecran }).axes, F, dx / 10, dy / 10);
    const p = projeter(v.etat(t(), 0, { reglage, ecran }).axes, F, astre);
    pres(p[0], dx, 5, `à ${haut}°, écran ${ecran}, x :`); pres(p[1], dy, 5, `à ${haut}°, écran ${ecran}, y :`);
  }
});

test('calibrage : une boussole fausse de 20° est corrigée partout dans le ciel', () => {
  const faux = telephone(160, 40, { biais: 20 }); pres(faux.etat.az, 180, 0.5);
  const { v, aller, t } = faux; v.figer(true); aller(280, 60, 0);
  const s = v.etat(t(), 0, { reglage: { az: -20, haut: 0 } });
  pres(s.az, 280, 0.5); pres(s.haut, 60, 0.2); assert.equal(s.fige, true);
});

test('calibré, la boussole ne touche plus au ciel', () => {
  const { v, aller } = telephone(50, -40); v.figer(true);
  const avant = aller(50, -40, 0).az; // puis un aimant passe : la boussole ment de 15°
  const autre = telephone(50, -40, { biais: 0 }); pres(avant, autre.etat.az, 0.2);
  assert.equal(aller(50, -40, 0, 600).fige, true);
});

test('l’erreur annoncée n’est jamais trop belle', () => {
  const axes = {}, s = (precision, fige = false) => ({ axes, precision, fige });
  assert.equal(erreurProbable(null), null); assert.equal(erreurProbable({ axes: null, precision: 5 }), null); assert.equal(erreurProbable(s(-1)), null);
  assert.deepEqual(erreurProbable(s(12)), { deg: 12 }); assert.deepEqual(erreurProbable(s(null)), { deg: null });
  assert.deepEqual(erreurProbable(s(12, true), { quand: 0 }, 0), { deg: 3, auMoins: true }); assert.equal(erreurProbable(s(12, true), { quand: 0 }, 600000).deg, 5); // dix minutes plus tard
  assert.deepEqual(erreurProbable(s(12, false), { quand: 0 }, 0), { deg: 12 }); // boussole relue : le calibrage ne compte plus
});

// --- calculs : les vraies données du site ---
const lire = (nom) => JSON.parse(readFileSync(new URL(`../web/donnees/${nom}.json`, import.meta.url)));
const epoque = Date.parse(lire('meta').epoque), brillants = lire('brillants'), lieu = { lat: 48.86, lon: 2.35 };
actions.charger({ nom: 'brillants', d: brillants, epoque });
const ms0 = lire('meta').construit * 1000; // le jour des orbites : bien plus tard, elles ne valent plus rien

test('scène : mêmes directions que la carte du ciel, maintenant et deux secondes plus tard', () => {
  let n = 0;
  for (let heure = 0; heure < 24; heure += 2) {
    const ms = ms0 + heure * 3600000, [r] = actions.scene({ nom: 'brillants', lieu, ms, pas: 2000 });
    for (const [part, quand] of [[0, ms], [1, ms + 2000]]) {
      const [c] = actions.ciel({ nom: 'brillants', lieu, ms: quand, mini: 0 }), carte = new Map(c.liste.map(([k, haut, az]) => [k, vers({ haut, az })]));
      for (let o = 0; o < r.t.length; o += 9) {
        const v = carte.get(r.t[o]);
        if (v) { n++; const d = angle(entre({ a: r.t.slice(o + 1, o + 4), b: r.t.slice(o + 4, o + 7) }, part), v); assert.ok(d < 0.02, `${brillants.nom[r.t[o]]} : ${d}°`); }
      }
    }
  }
  assert.ok(n > 60, `${n} comparaisons`);
});

test('« Guide-moi » : le trajet colle au passage annoncé, et le bon passage est choisi', () => {
  const [{ liste }] = actions.passages({ ids: brillants.id, lieu, ms: ms0, heures: 24 }), p = choisirPassage(liste, ms0, {});
  assert.ok(p.haut.haut >= 30);
  const [trajet] = actions.trajet({ id: p.id, lieu, debut: p.debut.t, fin: p.fin.t });
  assert.equal(trajet[0].t, p.debut.t); assert.ok(trajet.at(-1).t >= p.fin.t - 5000);
  const e = surTrajet(trajet, p.haut.t); pres(e.haut, p.haut.haut, 1, 'point le plus haut');
  assert.notEqual(choisirPassage(liste, ms0, { saufs: [p] }), p);
  const faux = (id, haut, fin) => ({ id, haut: { haut }, fin: { t: fin } });
  const l = [faux(1, 80, 5000), faux(2, 12, 99999), faux(3, 14, 99999), faux(4, 50, 99999)];
  assert.equal(choisirPassage(l, 0, {}).id, 4); // 1 finit dans 5 secondes, 2 est trop bas
  assert.equal(choisirPassage(l, 0, { stations: { 3: 'ISS' } }).id, 3); assert.equal(choisirPassage(l, 0, { saufs: [l[3]] }).id, 2); assert.equal(choisirPassage([], 0), null);
});

test('le trajet passe bien par le nord sans faire le tour, et les gestes sont dans le bon sens', () => {
  const t = [{ t: 0, az: 350, haut: 10 }, { t: 1000, az: 10, haut: 20 }];
  const m = surTrajet(t, 500); pres(difference(m.az, 0), 0, 1e-9); pres(m.haut, 15, 1e-9);
  assert.equal(surTrajet(t, -5), t[0]); assert.equal(surTrajet(t, 5000), t[1]);
  assert.equal(geste({ az: 350, haut: 0 }, { az: 20, haut: 21 }), 'Tourne de 30° à droite, puis lève de 20°');
  assert.equal(geste({ az: 20, haut: 50 }, { az: 350, haut: 48 }), 'Tourne de 30° à gauche'); assert.equal(geste({ az: 100, haut: 50 }, { az: 102, haut: 48 }), '');
  assert.equal(geste({ az: null, haut: 89 }, { az: 100, haut: 40 }), 'Baisse de 50°');
});

test('caméra : l’image couvre l’écran, l’angle de vue reste juste', () => {
  const f = focaleImage(90, 1080, 1920, 1080, 1920); pres(f, 960, 1e-9); // écran de la même forme : 90° dans la longueur
  pres(focaleImage(90, 1080, 1920, 540, 960), 480, 1e-9); pres(focaleImage(90, 1080, 1920, 1080, 960), 960, 1e-9); // coupée en haut et en bas : même échelle
  pres(focaleImage(90, 1920, 1080, 1920, 1080), 960, 1e-9);
});

test('caméra : coupée tout de suite, même si on quitte pendant la question', async () => {
  const piste = () => ({ etat: 'live', stop() { this.etat = 'ended'; }, addEventListener() {} }), flux = (p) => ({ getTracks: () => [p], getVideoTracks: () => [p] });
  const video = { play: async () => {}, videoWidth: 0 }, avant = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let repondre; const mettre = (f) => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: f } } });
  try {
    mettre((c) => { assert.equal(c.audio, false); return new Promise((ok) => { repondre = ok; }); });
    const c = creerCamera(video), tard = piste(), attente = c.allumer(() => {}); c.eteindre(); repondre(flux(tard));
    assert.equal(await attente, null); assert.equal(tard.etat, 'ended'); assert.equal(c.allumee, false);
    const p = piste(); mettre(async () => flux(p)); assert.equal(await c.allumer(() => {}), null); assert.equal(c.allumee, true); c.eteindre(); assert.equal(p.etat, 'ended'); assert.equal(video.srcObject, null);
    mettre(async () => { throw Object.assign(new Error(), { name: 'NotAllowedError' }); }); assert.match(await c.allumer(() => {}), /refusé/);
  } finally { if (avant) Object.defineProperty(globalThis, 'navigator', avant); else delete globalThis.navigator; }
});

test('rien n’est enregistré ni envoyé', () => {
  for (const f of ['modeciel', 'camera', 'scene', 'guide', 'mesure']) {
    const code = readFileSync(new URL(`../web/js/${f}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|MediaRecorder|toDataURL|toBlob|getImageData|drawImage/, f);
  }
});
