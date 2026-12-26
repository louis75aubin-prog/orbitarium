"""Tests des prochains lancements et des nouveaux satellites. Lancer : python3 -m unittest"""
import json
import tempfile
import unittest
from pathlib import Path

from outils import decollages as d
from outils import nouveaux as n

A, B, C = (f"{k}0000000-0000-0000-0000-000000000000" for k in "abc")
LE_26 = 1798286400  # 26 décembre 2026 à 12:00 UTC
BASES = [{"id": "vandenberg", "lat": 34.75, "lon": -120.52}, {"id": "mer-jaune", "lat": 36.0, "lon": 121.5, "mer": True}]


def brut(numero=A, net="2026-12-27T12:00:00Z", statut=1, precision=1, **autres):
    """Un lancement comme la source l'envoie."""
    return {"id": numero, "net": net, "status": {"id": statut}, "net_precision": {"id": precision}, "last_updated": "2026-12-26T10:00:00Z",
            "rocket": {"configuration": {"name": "Falcon 9", "full_name": "Falcon 9 Block 5"}},
            "mission": {"name": "Starlink Group 15-21", "type": "Communications", "orbit": {"id": 8, "name": "Low Earth Orbit"}},
            "pad": {"name": "Space Launch Complex 4E", "latitude": 34.632, "longitude": -120.611, "location": {"name": "Vandenberg SFB, CA, USA"}}} | autres


def tir(numero=A, net=LE_26 + d.JOUR, statut=1, precision=1, **autres):
    return {"id": numero, "net": net, "statut": statut, "precision": precision} | autres


def jamais(adresse):
    raise AssertionError(f"demande inattendue : {adresse}")


class Lecture(unittest.TestCase):
    def test_un_tir_ordinaire(self):
        t = d.simplifier(brut())
        self.assertEqual((t["net"], t["statut"], t["precision"], t["modele"], t["orbite"]), (LE_26 + d.JOUR, 1, 1, "Falcon 9 Block 5", "basse"))

    def test_l_inconnu_reste_vide(self):
        t = d.simplifier(brut(mission=None, rocket=None, pad={"name": "Unknown Pad", "latitude": "0.0", "longitude": "0.0", "location": {"name": "Unknown Location"}}))
        for cle in ("mission", "modele", "pas", "lieu", "lat", "lon", "genre"):
            self.assertNotIn(cle, t)

    def test_un_mot_nouveau_n_est_pas_devine(self):
        self.assertEqual(d.traduire("Space Farming", "Space Farming", d.GENRES), "Space Farming")

    def test_un_lieu_sur_la_lune_n_est_pas_mis_sur_la_terre(self):
        self.assertNotIn("lat", d.simplifier(brut(pad={"latitude": 1.0, "longitude": 23.0, "location": {"celestial_body": {"name": "Moon"}}})))

    def test_sans_date_ou_sans_numero_on_l_ecarte(self):
        self.assertIsNone(d.simplifier(brut(net=None)))
        self.assertIsNone(d.simplifier(brut(numero="../../autre")))


class Suivi(unittest.TestCase):
    def test_reporte(self):
        t, = d.suivre([tir()], [tir(net=LE_26 + 3 * d.JOUR)], LE_26, jamais)
        self.assertEqual(t["avant"], [LE_26 + d.JOUR, 1])

    def test_l_ancienne_date_reste_a_la_mise_a_jour_suivante(self):
        t, = d.suivre([tir(avant=[LE_26, 1])], [tir()], LE_26, jamais)
        self.assertEqual(t["avant"], [LE_26, 1])

    def test_une_date_plus_precise_n_est_pas_un_report(self):
        for precision, ecart in ((7, 9 * d.JOUR), (5, 7 * d.HEURE), (2, 20 * d.MINUTE), (1, 60)):
            with self.subTest(precision=precision):
                t, = d.suivre([tir(precision=precision)], [tir(net=LE_26 + d.JOUR + ecart, precision=0)], LE_26, jamais)
                self.assertNotIn("avant", t)

    def test_annule_la_source_ne_le_connait_plus(self):
        vus = d.suivre([tir()], [tir(B, LE_26 + 5 * d.JOUR)], LE_26, lambda adresse: None)
        self.assertEqual(vus[0]["retire"], LE_26)
        # deux jours plus tard, il n'est plus montré
        self.assertEqual([t["id"] for t in d.suivre(vus, [tir(B, LE_26 + 5 * d.JOUR)], LE_26 + 2 * d.JOUR, jamais)], [B])

    def test_disparu_de_la_liste_mais_seulement_repousse(self):
        vus = d.suivre([tir()], [tir(B, LE_26 + 5 * d.JOUR)], LE_26, lambda adresse: brut(net="2027-03-01T00:00:00Z", precision=7, statut=2, net_precision={"id": 7}))
        repousse = next(t for t in vus if t["id"] == A)
        self.assertNotIn("retire", repousse)
        self.assertEqual(repousse["avant"], [LE_26 + d.JOUR, 1])

    def test_une_panne_ne_fait_pas_dire_annule(self):
        def panne(adresse):
            raise OSError("pas de réseau")
        self.assertNotIn("retire", d.suivre([tir()], [tir(B, LE_26 + 5 * d.JOUR)], LE_26, panne)[0])

    def test_plus_loin_que_la_liste_on_ne_conclut_rien(self):
        self.assertEqual(len(d.suivre([tir(C, LE_26 + 90 * d.JOUR)], [tir()], LE_26, jamais)), 1)

    def test_rate(self):
        t, = d.suivre([tir(net=LE_26 - d.HEURE)], [tir(net=LE_26 - d.HEURE, statut=d.RATE)], LE_26, jamais)
        self.assertEqual(t["statut"], d.RATE)
        self.assertNotIn("avant", t)

    def test_une_heure_corrigee_apres_le_tir_n_est_pas_un_report(self):
        # vu en vrai le 26 décembre 2026 : un Soyouz déjà parti, noté à 6 h 30, puis à 4 h 30
        t, = d.suivre([tir(net=LE_26, statut=d.REUSSI, precision=2)], [tir(net=LE_26 - 2 * d.HEURE, statut=d.REUSSI)], LE_26 + d.JOUR, jamais)
        self.assertNotIn("avant", t)

    def test_trois_questions_au_plus(self):
        demandes = []
        vieux = [tir(f"{k}0000000-0000-0000-0000-000000000000") for k in range(6)]
        d.suivre(vieux, [tir(A, LE_26 + 5 * d.JOUR)], LE_26, lambda adresse: demandes.append(adresse))
        self.assertEqual(len(demandes), d.QUESTIONS)


class Bases(unittest.TestCase):
    def test_base_connue(self):
        self.assertEqual(d.relier(d.simplifier(brut()), BASES), "vandenberg")

    def test_base_inconnue(self):
        self.assertIsNone(d.relier({"lat": 60.8176, "lon": -0.7631}, BASES))
        self.assertIsNone(d.relier({}, BASES))

    def test_une_base_en_mer_est_cherchee_plus_loin(self):
        self.assertEqual(d.relier({"lat": 37.3, "lon": 122.8}, BASES), "mer-jaune")
        self.assertIsNone(d.relier({"lat": 36.1, "lon": -120.52}, BASES))  # 150 km de Vandenberg, à terre


class MiseAJour(unittest.TestCase):
    def setUp(self):
        dossier = tempfile.TemporaryDirectory()
        self.addCleanup(dossier.cleanup)
        self.garde = Path(dossier.name) / "decollages.json"

    def test_garde_la_liste_et_ne_redemande_pas_trop_vite(self):
        demandes = []

        def source(adresse):
            demandes.append(adresse)
            return {"results": [brut(B if adresse == d.PASSES else A)]}
        self.assertEqual(len(d.mettre_a_jour(self.garde, source, LE_26)["tirs"]), 2)
        d.mettre_a_jour(self.garde, source, LE_26 + 10 * d.MINUTE)
        self.assertEqual(len(demandes), 2)

    def test_en_panne_l_ancienne_liste_reste_avec_sa_date(self):
        d.mettre_a_jour(self.garde, lambda adresse: {"results": [brut()]}, LE_26)
        for reponse in ({"results": []}, {"detail": "Request was throttled."}, None):
            with self.subTest(reponse=reponse), self.assertRaises(ValueError):
                d.mettre_a_jour(self.garde, lambda adresse: reponse, LE_26 + d.JOUR)
            etat = d.lire(self.garde)
            self.assertEqual((etat["releve"], etat["essai"], len(etat["tirs"])), (LE_26, LE_26 + d.JOUR, 1))
            d.ecrire(self.garde, etat | {"essai": LE_26})

    def test_quand_redemander(self):
        def etat(*tirs, essai=LE_26 - d.HEURE):
            return {"essai": essai, "tirs": list(tirs)}
        self.assertFalse(d.utile(etat(tir()), LE_26))
        self.assertTrue(d.utile(etat(tir(), essai=LE_26 - 3 * d.HEURE), LE_26))
        self.assertTrue(d.utile(etat(tir(net=LE_26 + 50 * d.MINUTE)), LE_26))
        self.assertTrue(d.utile(etat(tir(net=LE_26 - 2 * d.HEURE)), LE_26))  # on attend le résultat
        self.assertFalse(d.utile(etat(tir(net=LE_26 - 2 * d.HEURE, statut=d.REUSSI)), LE_26))
        self.assertFalse(d.utile(etat(tir(net=LE_26 + 50 * d.MINUTE, precision=5)), LE_26))


class Nouveaux(unittest.TestCase):
    def setUp(self):
        dossier = tempfile.TemporaryDirectory()
        self.addCleanup(dossier.cleanup)
        self.garde = Path(dossier.name) / "nouveaux.json"

    def test_la_premiere_fois_personne_n_est_nouveau(self):
        self.assertEqual(n.noter({25544: "1998-11-20", 99001: "2026-12-20"}, self.garde, LE_26), {})

    def test_arrivee_puis_oubli(self):
        n.noter({25544: "1998-11-20"}, self.garde, LE_26)
        presents = {25544: "1998-11-20", 99001: "2026-12-20"}
        self.assertEqual(n.noter(presents, self.garde, LE_26 + 100), {"99001": LE_26 + 100})
        self.assertEqual(n.noter(presents, self.garde, LE_26 + 200), {"99001": LE_26 + 100})  # l'heure d'arrivée ne bouge pas
        self.assertEqual(n.noter(presents, self.garde, LE_26 + 100 + 48 * 3600), {})

    def test_un_vieux_satellite_qui_revient_n_est_pas_nouveau(self):
        n.noter({25544: "1998-11-20"}, self.garde, LE_26)
        self.assertEqual(n.noter({25544: "1998-11-20", 900: "1964-01-01"}, self.garde, LE_26 + 100), {})

    def test_un_satellite_absent_une_fois_reste_connu(self):
        n.noter({99001: "2026-12-20"}, self.garde, LE_26)
        n.noter({}, self.garde, LE_26 + 100)
        self.assertEqual(n.noter({99001: "2026-12-20"}, self.garde, LE_26 + 200), {})


class Fichier(unittest.TestCase):
    def test_le_fichier_du_site(self):
        chemin = Path(__file__).resolve().parent.parent / "web" / "donnees" / "decollages.json"
        if not chemin.exists():
            self.skipTest("données pas encore construites")
        contenu = json.loads(chemin.read_text(encoding="utf-8"))
        bases = {b["id"] for b in json.loads((chemin.parent / "bases.json").read_text(encoding="utf-8"))}
        self.assertLessEqual({t["base"] for t in contenu["tirs"] if "base" in t}, bases)
        self.assertEqual(len({t["id"] for t in contenu["tirs"]}), len(contenu["tirs"]))


if __name__ == "__main__":
    unittest.main()
