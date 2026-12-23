// Tests du calcul des positions. Lancer : node --test tests/
// Les valeurs attendues viennent d'un autre programme (la bibliothèque Python sgp4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { charger, position, parId, imageCle, passages, actions } from '../web/js/calcul.js';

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
