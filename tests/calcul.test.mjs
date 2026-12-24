// Tests du calcul des positions. Lancer : node --test tests/
// Les valeurs attendues viennent d'un autre programme (la bibliothèque Python sgp4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { charger, position, parId, imageCle, passages, actions } from '../web/js/calcul.js';
import { evenement, tropTard } from '../web/js/rappel.js';

const T = JSON.parse(readFileSync(new URL('./temoins-sgp4.json', import.meta.url)));
charger('essai', T.elements, Date.parse(T.epoque));

test('même position que la bibliothèque Python, à moins de 20 mètres', () => {
  for (const [id, points] of Object.entries(T.attendu)) for (const [h, p] of points) {
    const r = position(parId.get(Number(id)), T.debut + h * 3600000).position;
    assert.ok(Math.hypot(r.x - p[0], r.y - p[1], r.z - p[2]) < 0.02, `objet ${id}, ${h} h`);
  }
});

test('entre deux images clés, la courbe du globe reste à moins de 100 mètres de SGP4', () => {
  for (const pas of [60, 180]) {
    const a = imageCle('essai', T.debut), b = imageCle('essai', T.debut + pas * 1000), m = imageCle('essai', T.debut + pas * 500);
    for (let k = 0; k < T.elements.id.length; k++) {
      let d = 0;
      for (let j = 0; j < 3; j++) {
        const o = k * 6 + j;
        d += (0.5 * a[o] + pas / 8 * a[o + 3] + 0.5 * b[o] - pas / 8 * b[o + 3] - m[o]) ** 2;
      }
      assert.ok(Math.sqrt(d) * 6378137 < 100, `objet ${T.elements.id[k]}, pas de ${pas} s : ${Math.sqrt(d) * 6378137} m`);
    }
  }
});

test('un passage visible respecte ses trois règles : hauteur, nuit, satellite au soleil', () => {
  const lieu = { lat: 48.86, lon: 2.35 }, liste = passages([25544], lieu, T.debut, 72, false);
  assert.ok(liste.length > 0);
  for (const p of liste) {
    assert.ok(p.debut.haut >= 10 && p.haut.haut >= p.debut.haut && p.fin.t - p.debut.t >= 30000);
    const [{ eclaire }] = actions.etat({ id: 25544, ms: p.haut.t });
    assert.ok(eclaire);
  }
});

test('la Station spatiale vole entre 380 et 450 km, à environ 27 600 km/h', () => {
  const [e] = actions.etat({ id: 25544, ms: T.debut });
  assert.ok(e.alt > 380 && e.alt < 450 && Math.abs(e.vitesse * 3600 - 27600) < 150);
});

test("le rappel est un événement de calendrier correct, sans la position de l'utilisateur", () => {
  const lieu = { lat: 48.8612, lon: 2.3487 }, [p] = passages([25544], lieu, T.debut, 72, false);
  const texte = evenement(p, 'Passage : Station, essai', `Monte à 62° à l’est ; ${'é'.repeat(80)}\nfin`, T.debut);
  assert.ok(texte.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n/.test(texte));
  for (const l of texte.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75, l); // limite du format
  const plat = texte.replaceAll('\r\n ', ''), champ = (n) => plat.match(new RegExp(`^${n}:(.*)$`, 'm'))[1].trim();
  const lire = (d) => Date.parse(d.replace(/(....)(..)(..)T(..)(..)(..)Z/, '$1-$2-$3T$4:$5:$6Z'));
  assert.ok(p.debut.t - lire(champ('DTSTART')) >= 0 && p.debut.t - lire(champ('DTSTART')) < 60000); // jamais après le vrai début
  assert.ok(lire(champ('DTEND')) >= p.fin.t && lire(champ('DTEND')) - p.fin.t < 60000);
  assert.equal(champ('TRIGGER'), '-PT10M');
  assert.equal(champ('SUMMARY'), 'Passage : Station\\, essai');
  assert.ok(champ('DESCRIPTION').includes('l’est \\; éé') && champ('DESCRIPTION').endsWith('é\\nfin'));
  assert.ok(!/48[.,]8|2[.,]34|GEO|LOCATION/.test(plat));
});

test('pas de rappel si le passage commence dans moins de 10 minutes', () => {
  const p = { debut: { t: 1e12 } };
  assert.equal(tropTard(p, 1e12 - 11 * 60000), false);
  assert.equal(tropTard(p, 1e12 - 9 * 60000), true);
});

// Deux orbites bien réelles qui se croisent : la scène doit retrouver l'instant et la distance annoncés par Python.
test('la scène d’un croisement retombe sur la distance calculée par Python', { skip: !existsSync(new URL('../web/donnees/croisements.json', import.meta.url)) }, () => {
  const d = JSON.parse(readFileSync(new URL('../web/donnees/croisements.json', import.meta.url))), epoque = Date.parse(d.epoque);
  const orbite = (k) => ({ id: d.sats.id[k], ...Object.fromEntries(['ep', 'n', 'e', 'i', 'raan', 'argp', 'm', 'bstar'].map((c) => [c, d.sats[c][k]])) });
  assert.ok(d.t.length > 0);
  for (let k = 0; k < d.t.length; k += Math.ceil(d.t.length / 60)) {
    const [c] = actions.croisement({ a: orbite(d.a[k]), b: orbite(d.b[k]), epoque, ms: d.debut + d.t[k] });
    assert.ok(c, `passage ${k}`);
    assert.ok(Math.abs(c.km - d.km[k]) < 0.003, `${c.km} au lieu de ${d.km[k]} km`);
    assert.ok(Math.abs(c.ms - d.debut - d.t[k]) < 5, `${c.ms - d.debut - d.t[k]} ms d’écart`);
    const m = (c.decalage + (c.t.length - 1) / 2) * 3, ecart = Math.hypot(...[0, 1, 2].map((i) => c.b[m + i] - c.a[m + i])); // le milieu des trajets est le point le plus proche
    assert.ok(Math.abs(ecart - c.km) < 0.001 && c.t[(c.t.length - 1) / 2] === 0);
  }
});

test('le globe retrouve sa taille quand on plie, déplie ou tourne le téléphone, et un zoom fait à la main est gardé', async () => {
  globalThis.matchMedia ??= () => ({ matches: false }); // demandé par outils.js, absent hors du navigateur
  const { recadreur } = await import('../web/js/outils.js');
  // Tailles annoncées par Safari sur un iPhone Duo simulé, avec la distance normale du globe pour chacune.
  const FERME = [true, 9.898], PASSAGE = [true, 12.824], OUVERT = [false, 4.037];
  let distance = 9.898;
  const recadrer = recadreur(true), ecran = ([debout, normale]) => { distance = recadrer(debout, distance, normale) ?? distance; return distance; };
  for (let i = 0; i < 2; i++) {
    ecran(PASSAGE); assert.equal(ecran(OUVERT), 4.037);
    ecran(PASSAGE); assert.equal(ecran(FERME), 9.898); // restait à 12.824 : un globe 23 % trop petit
  }
  distance = 3; // l'utilisateur zoome, puis la taille change un peu, sans rotation
  assert.equal(ecran(PASSAGE), 3);
  assert.equal(recadreur(true)(true, 9.898, 12.824), null); // sans rotation ni pliage, on ne touche à rien
});
