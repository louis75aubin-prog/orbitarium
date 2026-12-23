"""Le glossaire ne doit jamais citer un fichier ou un nom qui n'existe plus."""
import re
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent


class Glossaire(unittest.TestCase):
    def test_les_noms_cites_existent(self):
        lignes = [x for x in (RACINE / "GLOSSAIRE.md").read_text().splitlines() if x.startswith("Code :")]
        self.assertGreater(len(lignes), 15)
        for ligne in lignes:
            paires = re.findall(r"`([^`]+)` dans `([^`]+)`", ligne)
            self.assertTrue(paires, ligne)
            for nom, fichier in paires:
                self.assertRegex((RACINE / fichier).read_text(), rf"(def|function|const|async function) {nom}\b", f"{nom} dans {fichier}")

    def test_chaque_mot_a_son_piege(self):
        texte = (RACINE / "GLOSSAIRE.md").read_text()
        self.assertEqual(texte.count("Code :"), texte.count("Piège :"))
