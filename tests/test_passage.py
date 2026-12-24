"""Orbitarium et Panoptès forment une seule appli : sélecteur, passage, icône et fichiers gardés en mémoire."""
import hashlib
import json
import re
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parents[1]
WEB = RACINE / "web"
# Le même calcul est dans les tests de Panoptès : si tu changes un fichier, recopie-le là-bas et change les deux nombres.
COMMUNS = {"passage.css": "75081b8115260fdf", "js/passage.js": "f06c0dd8c97c1884"}


class Passage(unittest.TestCase):
    def test_les_fichiers_communs_sont_les_memes_dans_les_deux_depots(self):
        for nom, attendu in COMMUNS.items():
            self.assertEqual(hashlib.sha256((WEB / nom).read_bytes()).hexdigest()[:16], attendu, f"{nom} : à recopier dans l'autre dépôt")

    def test_le_passage_s_affiche_avant_tout_le_reste(self):
        page = (WEB / "index.html").read_text("utf-8")
        self.assertRegex(page, r'<body>\s*<script src="js/passage\.js" data-ici="espace"></script>')
        self.assertIn('<link rel="stylesheet" href="passage.css">', page)

    def test_une_seule_icone_pour_les_deux_sites(self):
        m = json.loads((WEB / "manifest.webmanifest").read_text("utf-8"))
        self.assertEqual((m["start_url"], m["scope"], m["display"]), ("./", "../", "standalone"))  # « ../ » contient aussi Panoptès
        self.assertNotIn("black-translucent", (WEB / "index.html").read_text("utf-8"))  # iOS 27 floute alors le haut de la page

    def test_le_cache_connait_tous_les_fichiers_et_laisse_panoptes_tranquille(self):
        sw = (WEB / "sw.js").read_text("utf-8")
        gardes = set(re.findall(r"'([^']+)'", re.search(r"const FICHIERS = \[(.*?)\];", sw, re.S)[1]))
        for nom in gardes - {"./"}:
            self.assertTrue((WEB / nom).is_file(), nom)
        self.assertEqual({f"js/{f.name}" for f in (WEB / "js").glob("*.js")} - gardes, set())
        self.assertIn("!u.href.startsWith(self.registration.scope)", sw)

    def test_la_fiche_du_satellite_mene_a_ses_images(self):
        fiche = (WEB / "js/fiche.js").read_text("utf-8")
        self.assertIn("SENTINEL_1D = 66315", fiche)
        self.assertRegex(fiche, r"id === SENTINEL_1D && h\('a', \{[^}]*href: '\.\./panoptes/#image', 'data-passage': 'mer' \}")

    @unittest.skipUnless((WEB / "donnees/actifs.json").exists(), "données pas encore fabriquées")
    def test_le_numero_est_bien_celui_de_sentinel_1d(self):
        actifs = json.loads((WEB / "donnees/actifs.json").read_text("utf-8"))
        self.assertEqual(actifs["nom"][actifs["id"].index(66315)], "SENTINEL-1D")


if __name__ == "__main__":
    unittest.main()
