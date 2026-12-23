"""Lit les tables de GCAT et ses dates « floues »."""
import re
from datetime import date
from pathlib import Path

MOIS = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
MOIS_FR = "janv. févr. mars avr. mai juin juil. août sept. oct. nov. déc.".split()
SPOUTNIK = date(1957, 10, 4)  # jour 0 de la frise


def table(fichier):
    """Lignes d'une table GCAT, sous forme de dictionnaires. Un tiret veut dire « vide »."""
    lignes = Path(fichier).read_text(encoding="utf-8").split("\n")
    colonnes = lignes[0].lstrip("#").split("\t")
    for ligne in lignes[1:]:
        if ligne and not ligne.startswith("#"):
            valeurs = (v.strip() for v in ligne.split("\t"))
            yield {c: ("" if v == "-" else v) for c, v in zip(colonnes, valeurs)}


def lire_date(texte):
    """« 1957 Oct  4 1928:34 » donne (annee, mois, jour, heure, sûr). None si illisible.

    GCAT écrit ce qu'il sait : parfois seulement l'année, parfois un point d'interrogation.
    """
    m = re.match(r"(\d{4})(s)?(?:\s+([A-Z][a-z]{2}))?(?:\s+(\d{1,2})(?!\d))?(?:\s+(\d{2})(\d{2}))?", texte or "")
    if not m:
        return None
    annee, decennie, mois, jour, h, mn = m.groups()
    if mois and mois not in MOIS:
        mois = jour = h = None
    return (int(annee), MOIS.get(mois), int(jour) if jour and mois else None,
            f"{h}:{mn}" if h and jour else None, "?" not in texte and not decennie)


def date_fr(texte):
    """Date GCAT en français, sans inventer de précision."""
    d = lire_date(texte)
    if not d:
        return ""
    annee, mois, jour, heure, sur = d
    sortie = str(annee)
    if re.match(r"\d{4}s", texte):
        sortie = f"années {annee}"
    if mois:
        sortie = f"{MOIS_FR[mois - 1]} {annee}"
        if jour:
            sortie = f"{'1er' if jour == 1 else jour} {sortie}"
    if heure:
        sortie += f" à {heure} UTC"
    return sortie + ("" if sur else " (incertain)")


def numero_jour(texte):
    """Nombre de jours depuis Spoutnik. Une date incomplète prend le début de sa période."""
    d = lire_date(texte)
    if not d:
        return None
    try:
        return (date(d[0], d[1] or 1, d[2] or 1) - SPOUTNIK).days
    except ValueError:
        return None


def iso_jour(texte):
    """« 2026-12-21 » (CelesTrak) en nombre de jours depuis Spoutnik."""
    return (date.fromisoformat(texte[:10]) - SPOUTNIK).days if texte else None
