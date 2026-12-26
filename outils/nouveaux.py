"""Quels satellites viennent d'arriver dans CelesTrak ? Le site les met en valeur pendant 24 heures.

CelesTrak ne donne pas la date d'arrivée d'un satellite dans sa liste. On garde donc les numéros déjà vus,
et on note l'heure à laquelle un numéro apparaît pour la première fois.

Usage : python3 -m outils.nouveaux   # après outils.telecharger
"""
import csv
import json
import time
from datetime import date, timedelta
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
CELESTRAK = RACINE / "donnees" / "brut" / "celestrak"
GARDE = RACINE / "donnees" / "nouveaux.json"
JOURS_RECENTS = 120  # un vieux satellite qui revient dans la liste des actifs n'est pas nouveau
HEURES_GARDEES = 48


def lire(garde=GARDE):
    try:
        return json.loads(Path(garde).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def noter(presents, garde=GARDE, maintenant=None):
    """presents : {numéro: date de lancement} des satellites actifs qui ont une position. Renvoie {numéro: heure d'arrivée}."""
    maintenant = int(maintenant or time.time())
    avant = lire(garde)
    if avant is None:  # première fois : on ne sait pas depuis quand ils sont là, donc aucun n'est dit nouveau
        avant = {"depuis": maintenant, "connus": list(presents), "arrives": {}}
    connus = set(avant["connus"])
    limite = (date.fromtimestamp(maintenant) - timedelta(days=JOURS_RECENTS)).isoformat()
    arrives = {n: t for n, t in avant["arrives"].items() if maintenant - t < HEURES_GARDEES * 3600}
    arrives.update({str(n): maintenant for n, jour in presents.items() if n not in connus and jour >= limite})
    Path(garde).parent.mkdir(parents=True, exist_ok=True)
    Path(garde).write_text(json.dumps({"depuis": avant["depuis"], "connus": sorted(connus | set(presents)), "arrives": arrives}, separators=(",", ":")))
    return arrives


def presents(dossier=CELESTRAK):
    """Les satellites actifs avec une position, et leur date de lancement."""
    lignes = {}
    for nom in ("gp-active.csv", "satcat.csv"):
        with open(Path(dossier) / nom, encoding="utf-8-sig", newline="") as fichier:
            lignes[nom] = {int(ligne["NORAD_CAT_ID"]): ligne for ligne in csv.DictReader(fichier)}
    return {n: lignes["satcat.csv"][n]["LAUNCH_DATE"] for n in lignes["gp-active.csv"] if n in lignes["satcat.csv"]}


if __name__ == "__main__":
    print(len(noter(presents())), "satellites arrivés depuis moins de", HEURES_GARDEES, "heures")
