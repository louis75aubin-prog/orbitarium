"""Télécharge les catalogues, une seule fois par mise à jour, et garde une copie.

Règles de CelesTrak (https://celestrak.org/usage-policy.php) appliquées ici :
- un fichier n'est redemandé que si la copie locale est assez vieille ;
- à la première réponse autre que 200, on arrête CelesTrak et on garde l'ancienne copie ;
- on demande la version compressée, au format CSV.

Usage : python3 -m outils.telecharger
"""
import gzip
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BRUT = Path(__file__).resolve().parent.parent / "donnees" / "brut"
JOURNAL = BRUT / "journal.json"
HEURE = 3600

GP = "https://celestrak.org/NORAD/elements/gp.php?"
GCAT = "https://planet4589.org/space/gcat/tsv/"

# fichier local : (adresse, âge minimum en heures avant de redemander)
SOURCES = {
    "celestrak/satcat.csv": ("https://celestrak.org/pub/satcat.csv", 20),
    "celestrak/gp-active.csv": (GP + "GROUP=active&FORMAT=csv", 11),
    "celestrak/gp-debris.csv": (GP + "NAME=DEB&FORMAT=csv", 20),
    "celestrak/gp-etages.csv": (GP + "NAME=R/B&FORMAT=csv", 20),
    "celestrak/gp-cosmos.csv": (GP + "NAME=COSMOS&FORMAT=csv", 20),
    "celestrak/gp-geo.csv": (GP + "SPECIAL=GPZ-PLUS&FORMAT=csv", 20),
    "celestrak/gp-brillants.csv": (GP + "GROUP=visual&FORMAT=csv", 20),
    "gcat/satcat.tsv": (GCAT + "cat/satcat.tsv", 72),
    "gcat/satcat100k.tsv": (GCAT + "cat/satcat100k.tsv", 20),
    "gcat/psatcat.tsv": (GCAT + "cat/psatcat.tsv", 72),
    "gcat/psatcat100k.tsv": (GCAT + "cat/psatcat100k.tsv", 20),
    "gcat/usatcat.tsv": (GCAT + "cat/usatcat.tsv", 72),
    "gcat/ecat.tsv": (GCAT + "cat/ecat.tsv", 72),
    "gcat/launchlog.tsv": (GCAT + "derived/launchlog.tsv", 20),
    "gcat/sites.tsv": (GCAT + "tables/sites.tsv", 72),
    "gcat/lp.tsv": (GCAT + "tables/lp.tsv", 72),
    "gcat/orgs.tsv": (GCAT + "tables/orgs.tsv", 72),
}

# CelesTrak n'a pas de liste « satellites éteints » : on les retrouve par des morceaux de nom, choisis pour en couvrir
# le plus possible avec peu de demandes (Vanguard 1, Astérix, Telstar 1... seraient absents sans cela).
MORCEAUX = ["SA", "OP", "OB", "OR", "S-", "IR", "RA", "NI", "CA", "OV", "BE", "ZH", "ALA", "MC", "RS", "MA", "ELE", "CH", "AP", "VANG", "VELA", "TER", "TELS", "NOAA", "GGSE", "DIAD"]
SOURCES.update({f"celestrak/gp-noms-{m.lower()}.csv": (f"{GP}NAME={m}&FORMAT=csv", 44) for m in MORCEAUX})

# Première ligne attendue : évite de remplacer une bonne copie par une page d'erreur.
DEBUTS = {"celestrak": ("OBJECT_NAME,",), "gcat": ("#JCAT", "#Launch_Tag", "#Site", "#Code")}


def valide(nom, contenu):
    """Vrai si le contenu commence comme le vrai fichier et n'est pas vide."""
    debut = contenu[:200].decode("utf-8", "replace").lstrip("\ufeff")
    return debut.startswith(DEBUTS[nom.split("/")[0]]) and contenu.count(b"\n") > 1


def demander(adresse):
    requete = urllib.request.Request(
        adresse.replace("R/B", "R%2FB"),
        headers={"Accept-Encoding": "gzip", "User-Agent": "orbitarium/1.0 (site educatif, copie mise en cache)"},
    )
    with urllib.request.urlopen(requete, timeout=120) as reponse:
        contenu = reponse.read()
        if reponse.status != 200:
            raise OSError(f"réponse {reponse.status}")
        if reponse.headers.get("Content-Encoding") == "gzip":
            contenu = gzip.decompress(contenu)
    return contenu


def telecharger(brut=BRUT, demander=demander, maintenant=time.time, pause=2):
    """Met à jour les copies trop vieilles. Renvoie la liste des problèmes."""
    journal_fichier = Path(brut) / "journal.json"
    journal = json.loads(journal_fichier.read_text()) if journal_fichier.exists() else {}
    problemes, bloques = [], set()
    for nom, (adresse, age_min) in SOURCES.items():
        fichier = Path(brut) / nom
        serveur = nom.split("/")[0]
        if fichier.exists():
            pris = journal.get(nom, fichier.stat().st_mtime)
            journal.setdefault(nom, pris)
            if maintenant() - pris < age_min * HEURE:
                continue
        if serveur in bloques:
            problemes.append(f"{nom} : non demandé, {serveur} a déjà refusé une demande")
            continue
        try:
            contenu = demander(adresse)
            if not valide(nom, contenu):
                raise OSError("contenu inattendu")
            if fichier.exists() and contenu.count(b"\n") < 0.5 * fichier.read_bytes().count(b"\n"):
                raise OSError("deux fois moins de lignes que la copie précédente, on la garde")
        except (OSError, urllib.error.URLError) as erreur:
            bloques.add(serveur)
            problemes.append(f"{nom} : {erreur}")
            continue
        fichier.parent.mkdir(parents=True, exist_ok=True)
        provisoire = fichier.with_suffix(".part")
        provisoire.write_bytes(contenu)
        provisoire.replace(fichier)
        journal[nom] = maintenant()
        print(f"{nom} : {len(contenu) / 1e6:.1f} Mo")
        time.sleep(pause)
    journal_fichier.parent.mkdir(parents=True, exist_ok=True)
    journal_fichier.write_text(json.dumps(journal, indent=1))
    return problemes


if __name__ == "__main__":
    soucis = telecharger()
    for souci in soucis:
        print("PROBLÈME", souci, file=sys.stderr)
    manquants = [nom for nom in SOURCES if not (BRUT / nom).exists()]
    if manquants:
        sys.exit("Fichiers absents, impossible de construire le site : " + ", ".join(manquants))
