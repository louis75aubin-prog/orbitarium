"""Tests des passages rapprochés. Il faut les bibliothèques de requirements.txt ; sans elles, ces tests sont sautés."""
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

try:
    from outils import rapprochements as r
except ImportError:
    r = None

RACINE = Path(__file__).resolve().parent.parent
MIDI = datetime(2026, 12, 24, 12, tzinfo=timezone.utc)


def satellite(numero, nom, **orbite):
    """Une ligne comme celles de CelesTrak. Par défaut : une orbite ronde, à 550 km."""
    ligne = {
        "OBJECT_NAME": nom, "OBJECT_ID": "2026-001A", "EPOCH": "2026-12-24T12:00:00.000000", "MEAN_MOTION": "15.05", "ECCENTRICITY": "0.0001",
        "INCLINATION": "53.0", "RA_OF_ASC_NODE": "0.0", "ARG_OF_PERICENTER": "0.0", "MEAN_ANOMALY": "0.0", "EPHEMERIS_TYPE": "0",
        "CLASSIFICATION_TYPE": "U", "NORAD_CAT_ID": str(numero), "ELEMENT_SET_NO": "999", "REV_AT_EPOCH": "1", "BSTAR": "0", "MEAN_MOTION_DOT": "0", "MEAN_MOTION_DDOT": "0",
    }
    return {**ligne, **{cle: str(valeur) for cle, valeur in orbite.items()}}


@unittest.skipUnless(r, "bibliothèques de requirements.txt absentes")
class Rapprochements(unittest.TestCase):
    def chercher(self, *lignes, heures=2, seuil=5):
        return r.chercher(list(lignes), MIDI, heures, seuil, coeurs=1)

    def force_brute(self, a, b, heures):
        """La même recherche sans aucune astuce : on regarde la distance dix fois par seconde."""
        import numpy as np
        un, deux = r.satrecs([a, b])
        fr = np.arange(0, heures * 3600, 0.1) / r.JOUR
        jd = np.full(len(fr), r.jour_julien(MIDI))
        d = np.sqrt(((un.sgp4_array(jd, fr)[1] - deux.sgp4_array(jd, fr)[1]) ** 2).sum(1))
        creux = np.flatnonzero((d[1:-1] < d[:-2]) & (d[1:-1] <= d[2:]) & (d[1:-1] < 5)) + 1
        return [(k * 0.1, d[k]) for k in creux]

    def test_deux_orbites_qui_se_croisent(self):
        # Même altitude, mais l'une penche de 53° et l'autre de 97° : elles se croisent à l'équateur.
        for depart in (350, 353, 355):
            a, b = satellite(1, "UN", MEAN_ANOMALY=depart), satellite(2, "DEUX", INCLINATION=97, MEAN_ANOMALY=depart)
            passages, _, _ = self.chercher(a, b)
            attendus = self.force_brute(a, b, 2)
            self.assertTrue(attendus)
            self.assertEqual(len(passages), len(attendus))
            for trouve, (t, km) in zip(passages, attendus):
                self.assertAlmostEqual(trouve[2], t, delta=0.1)
                self.assertLessEqual(trouve[3], km + 1e-6)  # le calcul fin descend au moins aussi bas que la force brute
                self.assertAlmostEqual(trouve[3], km, delta=0.6)  # en 0,05 s, à 11 km/s, l'écart bouge d'un demi-kilomètre

    def test_un_passage_n_est_compte_qu_une_fois(self):
        for decalage in (0, 0.05, 0.1, 0.15, 0.2):  # le croisement tombe à différents endroits entre deux instants
            passages, _, _ = self.chercher(satellite(1, "UN", MEAN_ANOMALY=decalage), satellite(2, "DEUX", INCLINATION=97, MEAN_ANOMALY=decalage), heures=1)
            instants = [p[2] for p in passages]
            self.assertTrue(all(b - a > 60 for a, b in zip(instants, instants[1:])), instants)

    def test_altitudes_differentes(self):
        self.assertEqual(self.chercher(satellite(1, "UN"), satellite(2, "HAUT", INCLINATION=97, MEAN_MOTION=14.5))[0], [])

    def test_amarres_et_formations_exclus(self):
        amarre = self.chercher(satellite(1, "STATION"), satellite(2, "CARGO"))
        formation = self.chercher(satellite(1, "UN"), satellite(2, "DEUX", MEAN_ANOMALY=0.02))  # 2,4 km derrière, pour toujours
        for passages, lents, _ in (amarre, formation):
            self.assertEqual(passages, [])
            self.assertLess(lents[0, 1], r.VOISINS)

    def test_lent_mais_pas_ensemble(self):
        # Deux plans presque pareils : ils se croisent doucement, puis s'écartent de plusieurs centaines de kilomètres.
        passages, lents, _ = self.chercher(satellite(1, "UN"), satellite(2, "DEUX", INCLINATION=56))
        self.assertGreater(lents[0, 1], r.VOISINS)
        self.assertTrue(passages)
        self.assertLess(passages[0][4], r.VITESSE_LENTE)

    def test_fichier_ecrit(self):
        lignes = [satellite(1, "UN"), satellite(2, "DEUX", INCLINATION=97), satellite(3, "STARLINK-1", RA_OF_ASC_NODE=90), satellite(4, "STARLINK-2", RA_OF_ASC_NODE=90, INCLINATION=97),
                  satellite(5, "TROIS", RA_OF_ASC_NODE=180, MEAN_ANOMALY=355), satellite(6, "QUATRE", RA_OF_ASC_NODE=180, MEAN_ANOMALY=355, INCLINATION=97),
                  satellite(7, "CINQ", RA_OF_ASC_NODE=220, MEAN_ANOMALY=358), satellite(8, "SIX", RA_OF_ASC_NODE=220, MEAN_ANOMALY=358, INCLINATION=97)]
        passages, lents, mesures = self.chercher(*lignes)
        with tempfile.TemporaryDirectory() as dossier:
            sortie = Path(dossier) / "croisements.json"
            c = r.ecrire(lignes, passages, lents, mesures, MIDI, 2, 0, sortie)
            self.assertEqual(json.loads(sortie.read_text()), json.loads(json.dumps(c)))
            self.assertEqual(r.age_en_heures(Path(dossier) / "absent.json"), float("inf"))
        self.assertGreater(c["compte"]["starlink"], 0)
        self.assertGreaterEqual(len(c["t"]), 3)
        self.assertEqual(c["t"], sorted(c["t"]))
        self.assertFalse([n for n in c["sats"]["nom"] if n.startswith("STARLINK")])  # comptés, mais pas montrés
        self.assertEqual({len(c[k]) for k in ("a", "b", "t", "km", "vitesse", "alt")}, {len(c["t"])})


class Mots(unittest.TestCase):
    def test_on_dit_passage_rapproche(self):
        for fichier in ("web/js/croisements.js", "outils/rapprochements.py", "outils/valider.py"):
            self.assertNotIn("collision", (RACINE / fichier).read_text().lower(), fichier)
        self.assertIn("plusieurs kilomètres", (RACINE / "web/js/croisements.js").read_text())
