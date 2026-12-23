"""Compare nos passages à ceux de SOCRATES (CelesTrak), sur 24 heures et sous 5 km.

Deux tests séparés, car ils ne disent pas la même chose :
- mêmes orbites des deux côtés : un écart viendrait de notre calcul ;
- orbites plus récentes chez nous : l'écart montre surtout ce que l'âge des orbites change.

Le fichier de SOCRATES pèse 20 Mo. CelesTrak demande de ne le prendre qu'une fois par mise à jour : ce test se lance à la main.
    https://celestrak.org/SOCRATES/sort-minRange.csv

Usage : python3 -m outils.valider sort-minRange.csv [gp-active.csv] [--jour 2026-12-24]
"""
import argparse
import csv
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from statistics import median

from .rapprochements import ORBITES, VOISINS, chercher, est_starlink, lire_orbites

SEUIL = 5.0  # km : la limite de SOCRATES
BORD = 1.0  # km : on cherche un peu plus loin, pour qu'un passage à 5,01 km ne compte pas comme raté
MEME_INSTANT = 60  # secondes


def date(texte):
    return datetime.fromisoformat(texte[:23].ljust(23, "0")).replace(tzinfo=timezone.utc)


def quantile(valeurs, part):
    return sorted(valeurs)[min(len(valeurs) - 1, int(part * len(valeurs)))] if valeurs else float("nan")


def lire_socrates(fichier, rang):
    """Les lignes où les deux objets sont dans notre liste d'actifs, et la date des orbites utilisées par SOCRATES."""
    lignes, dates = [], defaultdict(list)
    with open(fichier, encoding="utf-8-sig", newline="") as f:
        for l in csv.DictReader(f):
            i, j = rang.get(int(l["NORAD_CAT_ID_1"])), rang.get(int(l["NORAD_CAT_ID_2"]))
            if i is None or j is None:
                continue
            quand = date(l["TCA"])
            lignes.append((min(i, j), max(i, j), quand, float(l["TCA_RANGE"])))
            for k, age in ((i, l["DSE_1"]), (j, l["DSE_2"])):
                dates[k].append(quand - timedelta(days=float(age)))
    return lignes, dates


def comparer(eux, nous):
    """Associe chaque passage de SOCRATES au nôtre : même paire, même minute."""
    libres = defaultdict(list)
    for p in nous:
        libres[p[:2]].append(p)
    paires, rates = [], []
    for e in eux:
        choix = [p for p in libres[e[:2]] if abs(p[2] - e[2]) < MEME_INSTANT]
        if choix:
            p = min(choix, key=lambda x: abs(x[2] - e[2]))
            libres[e[:2]].remove(p)
            paires.append((e, p))
        else:
            rates.append(e)
    return paires, rates, [p for l in libres.values() for p in l if p[3] < SEUIL]


def dire(titre, eux, nous):
    paires, rates, en_trop = comparer(eux, nous)
    ecarts, temps = [abs(e[3] - p[3]) for e, p in paires], [abs(e[2] - p[2]) for e, p in paires]
    print(f"\n{titre}")
    if not eux:
        return print("  aucun passage à comparer")
    print(f"  SOCRATES : {len(eux)} | trouvés : {len(paires)} ({100 * len(paires) / len(eux):.2f} %) | ratés : {len(rates)} | en trop : {len(en_trop)}")
    print(f"  écart de distance : médiane {median(ecarts) * 1000:.1f} m, 95 % sous {quantile(ecarts, .95) * 1000:.1f} m, maximum {max(ecarts) * 1000:.0f} m")
    print(f"  écart d'heure : médiane {median(temps):.3f} s, maximum {max(temps):.2f} s")
    pres = [(e, p) for e, p in paires if e[3] < 1]
    print(f"  annoncés sous 1 km par SOCRATES : {sum(e[3] < 1 for e in eux)}, dont {sum(p[3] < 1 for _, p in pres)} aussi sous 1 km chez nous")
    return paires, rates, en_trop


def principal():
    options = argparse.ArgumentParser()
    options.add_argument("socrates")
    options.add_argument("orbites", nargs="?", default=ORBITES)
    options.add_argument("--jour", default="2026-12-24")
    options.add_argument("--heures", type=float, default=24)
    o = options.parse_args()
    lignes = lire_orbites(o.orbites)
    rang = {int(l["NORAD_CAT_ID"]): k for k, l in enumerate(lignes)}
    debut = datetime.fromisoformat(o.jour).replace(tzinfo=timezone.utc)
    socrates, dates = lire_socrates(o.socrates, rang)
    passages, lents, mesures = chercher(lignes, debut, o.heures, SEUIL + BORD)
    print(f"{len(passages)} passages sous {SEUIL + BORD:g} km trouvés en {mesures['duree']:.0f} s, à partir du {o.jour} à 0 h UTC, pendant {o.heures:g} h")

    ensemble = {p for p, ecart in lents.items() if ecart < VOISINS}
    compte = lambda i, j: (i, j) not in ensemble and not (est_starlink(lignes[i]) and est_starlink(lignes[j]))
    fin = o.heures * 3600
    eux = [(i, j, (q - debut).total_seconds(), km) for i, j, q, km in socrates]
    eux = [e for e in eux if 0 <= e[2] <= fin]
    print(f"SOCRATES : {len(eux)} passages entre satellites actifs, dont {sum(e[:2] in ensemble for e in eux)} entre satellites qui voyagent ensemble "
          f"et {sum(est_starlink(lignes[e[0]]) and est_starlink(lignes[e[1]]) for e in eux)} entre Starlink, mis de côté")
    eux, nous = [e for e in eux if compte(*e[:2])], [p for p in passages if compte(*p[:2])]

    # Date des orbites : SOCRATES donne l'âge à 0,001 jour près, donc à une minute et demie près.
    retard = {k: (date(lignes[k]["EPOCH"]) - quand[0]).total_seconds() for k, quand in dates.items()}
    meme = {k for k, s in retard.items() if abs(s) < 200}
    print(f"{len(meme)} satellites sur {len(retard)} ont exactement la même orbite chez SOCRATES et chez nous")
    pareil = lambda p: p[0] in meme and p[1] in meme
    connus = lambda p: p[0] in retard and p[1] in retard
    a = dire("TEST 1, mêmes orbites : notre calcul est-il juste ?", [e for e in eux if pareil(e)], [p for p in nous if pareil(p)])
    b = dire("TEST 2, orbites plus récentes chez nous : que change l'âge des orbites ?", [e for e in eux if not pareil(e)], [p for p in nous if connus(p) and not pareil(p)])
    return lignes, a, b


if __name__ == "__main__":
    principal()
