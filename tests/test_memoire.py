"""Chaque fichier de code doit être dans la liste du service worker, sinon il manque sans connexion."""
import re
import unittest
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"


class Memoire(unittest.TestCase):
    def test_tous_les_fichiers_sont_gardes(self):
        liste = re.search(r"FICHIERS = \[(.*?)\];", (WEB / "sw.js").read_text(), re.S).group(1)
        gardes = set(re.findall(r"'([^']+)'", liste))
        for f in [*WEB.glob("js/*.js"), *WEB.glob("vendor/*.js"), *WEB.glob("*.css")]:
            self.assertIn(f.relative_to(WEB).as_posix(), gardes)
        for nom in gardes - {"./"}:
            self.assertTrue((WEB / nom).exists(), nom)
