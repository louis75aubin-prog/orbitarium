// Ce que le site dit d'un lancement. Lancer : node --test tests/decollages.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'Europe/Paris';
globalThis.matchMedia ??= () => ({ matches: false });
const T = await import('../web/js/tirs.js'), { fabriquer } = await import('../web/js/rappel.js'), { plusLoin, capVers } = await import('../web/js/outils.js');

const H = 3600000, J = 24 * H, MAINTENANT = Date.now();
const tir = (autres = {}) => ({ id: 'a0000000-0000-0000-0000-000000000000', net: Math.floor((MAINTENANT + 2 * H) / 1000), statut: 1, precision: 0, modele: 'Falcon 9', mission: 'Essai', lat: 34.6, lon: -120.6, ...autres });
const s = (ms) => Math.floor((MAINTENANT + ms) / 1000);

test('« confirmé » seulement si la source le dit', () => {
  for (const statut of [undefined, 2, 5, 8, 99]) assert.doesNotMatch(T.etat(tir({ statut }), MAINTENANT).mot, /^confirmé/i, `statut ${statut}`);
  assert.equal(T.etat(tir(), MAINTENANT).mot, 'Confirmé');
});

test('la ligne dit toujours « prévu » avant le tir', () => {
  assert.match(T.direLigne(tir(), MAINTENANT), /^Prochain décollage prévu dans /);
  assert.match(T.direLigne(tir({ statut: 8 }), MAINTENANT), /^Prochain décollage prévu dans /);
});

test('pas de compte à rebours sans heure exacte', () => {
  for (const autres of [{ precision: 2 }, { precision: 5 }, { precision: 7 }, { precision: undefined }, { statut: 2 }]) {
    const t = tir({ net: s(3 * J), ...autres });
    assert.equal(T.etat(t, MAINTENANT).rebours, false);
    assert.doesNotMatch(T.direLigne(t, MAINTENANT), /dans /);
  }
});

test('la date n’est jamais plus précise que la source', () => {
  const net = Date.UTC(2027, 1, 14, 12) / 1000;
  assert.equal(T.direDate(net, 5), 'le 14 février');
  assert.equal(T.direDate(net, 6), 'vers le 14 février, à une semaine près');
  assert.equal(T.direDate(net, 7), 'en février 2027');
  assert.equal(T.direDate(net, 8), 'au 1er trimestre 2027');
  assert.equal(T.direDate(net, 13), 'au 2e semestre 2027');
  assert.equal(T.direDate(net, 14), 'en 2027');
  assert.doesNotMatch(T.direDate(net, 1, 2), /:/, 'une date provisoire ne montre pas son heure');
});

test('sans nouvelles : en attente', () => {
  const t = tir({ net: s(-60000) });
  assert.equal(T.etat(t, MAINTENANT).mot, 'En attente');
  assert.match(T.direLigne(t, MAINTENANT), /^Décollage prévu à \d\d:\d\d : en attente de nouvelles$/);
  assert.equal(T.etat(tir({ net: s(-60000), precision: 2 }), MAINTENANT).phase, 'prevu', 'à une heure près, on attend une heure');
  assert.equal(T.prochain([t, tir()], MAINTENANT), t);
  assert.notEqual(T.prochain([tir({ net: s(-H) }), tir()], MAINTENANT).net, s(-H), 'après 30 minutes, la ligne passe au tir suivant');
});

test('reporté : l’ancienne date est dite', () => {
  assert.match(T.direReport(tir({ net: s(3 * J), avant: [s(H), 0] })), /^Reporté : il était prévu /);
  assert.match(T.direReport(tir({ net: s(H), avant: [s(3 * J), 0] })), /^Avancé : il était prévu /);
  assert.equal(T.direReport(tir()), null);
});

test('annulé : la source ne le dit pas, donc nous non plus', () => {
  const t = tir({ retire: s(-H) }), e = T.etat(t, MAINTENANT);
  assert.equal(e.mot, 'Plus annoncé');
  assert.match(e.texte, /peut-être annulé/);
  assert.equal(T.prochain([t], MAINTENANT), null);
  assert.equal(T.seMontre(t), false);
  assert.equal(T.cEstLHeure({ ...t, net: s(-1000) }, MAINTENANT), false);
  assert.equal(T.rendezVous(t, MAINTENANT, s(0)), null);
});

test('raté : pas d’animation, et il reste 48 heures', () => {
  const t = tir({ net: s(-5 * H), statut: 4 });
  assert.equal(T.etat(t, MAINTENANT).mot, 'Raté');
  assert.equal(T.seMontre(t), false);
  assert.deepEqual(T.recents([t, tir({ net: s(-49 * H), statut: 3 })], MAINTENANT), [t]);
});

test('l’animation part à l’heure prévue, une minute au plus', () => {
  assert.equal(T.cEstLHeure(tir({ net: s(1500) }), MAINTENANT), false);
  assert.equal(T.cEstLHeure(tir({ net: s(-5000) }), MAINTENANT), true);
  assert.equal(T.cEstLHeure(tir({ net: s(-65000) }), MAINTENANT), false);
  for (const autres of [{ statut: 2 }, { statut: 5 }, { precision: 2 }, { precision: 5 }]) assert.equal(T.cEstLHeure(tir({ net: s(-5000), ...autres }), MAINTENANT), false);
});

test('sans lieu connu, pas d’animation', () => assert.equal(T.seMontre(tir({ lat: undefined })), false));

test('calendrier : une heure exacte donne un rendez-vous, une date seule donne une journée', () => {
  const exact = fabriquer(T.rendezVous(tir(), MAINTENANT, s(0)), MAINTENANT);
  assert.match(exact, /DTSTART:\d{8}T\d{6}Z/);
  assert.match(exact, /SUMMARY:Décollage prévu/);
  const t = tir({ net: Date.UTC(2027, 1, 14) / 1000, precision: 5 }), jour = fabriquer(T.rendezVous(t, MAINTENANT, s(0)), MAINTENANT);
  assert.match(jour, /DTSTART;VALUE=DATE:20270214/);
  assert.doesNotMatch(jour, /DTSTART:\d{8}T/);
  assert.equal(T.rendezVous(tir({ net: s(60 * J), precision: 7 }), MAINTENANT, s(0)), null, 'un mois n’est pas une date');
});

test('la traînée : aller, puis retrouver son cap', () => {
  const [lat, lon] = plusLoin(5, -52, 80, 30);
  assert.ok(Math.abs(capVers(5, -52, lat, lon) - 80) < 1e-6);
  assert.ok(Math.abs(plusLoin(0, 0, 90, 62)[1] - 62) < 1e-9);
});
