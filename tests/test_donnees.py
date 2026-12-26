"""Tests de la partie données. Lancer : python3 -m unittest"""
import contextlib
import io
import json
import re
import tempfile
import unittest
from pathlib import Path

from outils import telecharger as t
from outils.construire import comparer, resultat
from outils.gcat import date_fr, iso_jour, lire_date, numero_jour
from outils.pays import PAYS
from outils.roles import CATEGORIES, ROLES, lire_role

WEB = Path(__file__).resolve().parent.parent / "web" / "donnees"


class Dates(unittest.TestCase):
    def test_jour_zero_est_spoutnik(self):
        self.assertEqual(numero_jour("1957 Oct  4 1928:34"), 0)
        self.assertEqual(iso_jour("1957-10-05"), 1)

    def test_precision_jamais_inventee(self):
        self.assertEqual(date_fr("1998 Nov 20 0640"), "20 nov. 1998 à 06:40 UTC")
        self.assertEqual(date_fr("1998 Nov"), "nov. 1998")
        self.assertEqual(date_fr("1998"), "1998")
        self.assertEqual(date_fr("1998 Nov  1?"), "1er nov. 1998 (incertain)")
        self.assertEqual(date_fr("2030s"), "années 2030 (incertain)")

    def test_illisible(self):
        for texte in ("", None, "-", "bientôt"):
            self.assertIsNone(lire_date(texte))
            self.assertEqual(date_fr(texte), "")


class Roles(unittest.TestCase):
    def test_role_absent_ou_nouveau_reste_inconnu(self):
        for categorie in ("", None, "ZZZ", "?", "*"):
            self.assertEqual(lire_role(categorie)[0], 0)
        self.assertEqual(ROLES[0], "Inconnu")

    def test_role_connu_et_incertain(self):
        numero, detail, doute = lire_role("NAV")
        self.assertEqual((ROLES[numero], doute), ("Navigation", False))
        self.assertTrue(detail)
        self.assertTrue(lire_role("COM?")[2])

    def test_chaque_categorie_a_un_role_qui_existe(self):
        self.assertTrue(all(0 <= n < len(ROLES) for n, _ in CATEGORIES.values()))


class Lancements(unittest.TestCase):
    def test_resultats(self):
        self.assertEqual([resultat(c) for c in ("OS", "OF", "OF40", "OF00")], ["reussi", "rate", "partiel", "rate"])

    def test_desaccord_de_date_signale(self):
        sat = {"OBJECT_TYPE": "PAY", "LAUNCH_DATE": "1998-11-20", "DECAY_DATE": ""}
        objet = {"Type": "P", "Name": "Essai", "LDate": "2003 Oct 18"}
        self.assertIn("20 nov. 1998", comparer(sat, objet, "O")[0])
        objet["LDate"] = "1998 Nov 20"
        self.assertEqual(comparer(sat, objet, "O"), [])


class Telechargement(unittest.TestCase):
    """Un faux serveur : aucun test ne contacte CelesTrak ni GCAT."""
    CSV, TSV = b"OBJECT_NAME,X\n" + b"a,1\n" * 40, b"#JCAT\tX\n" + b"S1\t1\n" * 40

    def lancer(self, dossier, demander, maintenant=1e9):
        with contextlib.redirect_stdout(io.StringIO()):
            return t.telecharger(dossier, demander, lambda: maintenant, pause=0)

    def bon(self, adresse):
        self.vus.append(adresse)
        return self.CSV if "celestrak" in adresse else self.TSV

    def setUp(self):
        self.vus = []
        self.dossier = tempfile.TemporaryDirectory()
        self.addCleanup(self.dossier.cleanup)

    def test_une_seule_demande_par_mise_a_jour(self):
        self.assertEqual(self.lancer(self.dossier.name, self.bon), [])
        self.assertEqual(len(self.vus), len(t.SOURCES))
        self.lancer(self.dossier.name, self.bon, 1e9 + 3600)  # une heure après : tout est encore frais
        self.assertEqual(len(self.vus), len(t.SOURCES))
        self.lancer(self.dossier.name, self.bon, 1e9 + 12 * 3600)  # douze heures après : seulement les satellites actifs
        self.assertEqual(self.vus[len(t.SOURCES):], [t.SOURCES["celestrak/gp-active.csv"][0]])

    def test_un_refus_arrete_ce_serveur_et_garde_la_copie(self):
        self.lancer(self.dossier.name, self.bon)
        essais = []

        def refus(adresse):
            essais.append(adresse)
            if "celestrak" in adresse:
                raise OSError("réponse 403")
            return self.TSV

        soucis = self.lancer(self.dossier.name, refus, 1e9 + 1000 * 3600)
        self.assertEqual(sum("celestrak" in a for a in essais), 1)
        self.assertTrue(soucis)
        self.assertEqual((Path(self.dossier.name) / "celestrak/satcat.csv").read_bytes(), self.CSV)

    def test_page_derreur_ou_fichier_tronque_refuse(self):
        self.lancer(self.dossier.name, self.bon)
        for mauvais in (b"<html>panne</html>" * 9, b"OBJECT_NAME,X\na,1\nb,2\n"):
            self.lancer(self.dossier.name, lambda a, m=mauvais: m, 1e9 + 1000 * 3600)
            self.assertEqual((Path(self.dossier.name) / "celestrak/satcat.csv").read_bytes(), self.CSV)


@unittest.skipUnless((WEB / "meta.json").exists(), "données pas encore construites")
class Resultat(unittest.TestCase):
    """Vérifie les vrais fichiers fabriqués par outils/construire.py."""
    @classmethod
    def setUpClass(cls):
        lire = lambda n: json.loads((WEB / f"{n}.json").read_text())
        cls.meta, cls.actifs, cls.autres, cls.tirs, cls.bases = map(lire, ("meta", "actifs", "autres", "lancements", "bases"))
        cls.sats, cls.debris = lire("histoire-satellites"), lire("histoire-debris")

    def test_colonnes_de_meme_longueur(self):
        for d in (self.actifs, self.autres, self.sats, self.debris):
            self.assertEqual(len({len(c) for c in d.values()}), 1)

    def test_plus_de_dix_mille_actifs_et_aucun_doublon(self):
        self.assertGreater(len(self.actifs["id"]), 10000)
        tous = self.actifs["id"] + self.autres["id"]
        self.assertEqual(len(tous), len(set(tous)))

    def test_une_fiche_par_objet(self):
        fiches = set()
        for f in (WEB / "fiches").glob("*.json"):
            for cle, contenu in json.loads(f.read_text()).items():
                self.assertEqual(int(cle) // self.meta["par_fichier"], int(f.stem))
                self.assertTrue(contenu["nom"])
                fiches.add(int(cle))
        self.assertEqual(fiches, set(self.sats["id"]) | set(self.debris["id"]))

    def test_chaque_tir_orbital_a_une_base_et_les_totaux_sont_justes(self):
        orbitaux = [k for k, g in enumerate(self.tirs["genre"]) if g in "OD"]
        self.assertTrue(all(self.tirs["base"][k] >= 0 for k in orbitaux))
        self.assertEqual(sum(b["tirs"] for b in self.bases), len(orbitaux))
        self.assertEqual(self.tirs["jour"], sorted(self.tirs["jour"]))

    def test_dates_dans_le_bon_ordre(self):
        for d in (self.sats, self.debris):
            self.assertTrue(all(f == -1 or f >= a for a, f in zip(d["debut"], d["fin"])))

    def test_temoins(self):
        sat = lambda n: json.loads((WEB / f"fiches/{n // self.meta['par_fichier']}.json").read_text())[str(n)]
        self.assertEqual(sat(2)["lancement"]["date"], "4 oct. 1957 à 19:28 UTC")
        self.assertEqual(self.bases[sat(25544)["lancement"]["base"]]["nom"], "Baïkonour")
        self.assertEqual(self.bases[sat(1778)["lancement"]["base"]]["nom"], "Hammaguir")
        for numero in (5, 1778):  # Vanguard 1 et Astérix tournent encore
            self.assertIn(numero, self.autres["id"])

    def test_les_baleares_sont_en_espagne(self):
        self.assertEqual(PAYS["ESIB"], "Espagne")
        self.assertIn("Espagne", self.meta["pays"])
        self.assertNotIn("Îles Baléares", self.meta["pays"])
        self.assertEqual(len(self.meta["pays"]), len(set(self.meta["pays"])))

    def test_sur_grand_ecran_les_resultats_passent_au_dessus_des_onglets(self):
        style = (WEB.parent / "style.css").read_text("utf-8")
        telephone, large = style.split("@media (min-width: 900px) and (min-height: 481px) {")
        niveau = lambda texte, nom: int(re.search(rf"\.{nom} {{[^}}]*z-index: (\d+)", texte)[1])
        self.assertGreater(niveau(large, "outils"), niveau(telephone, "onglets"))


if __name__ == "__main__":
    unittest.main()
