"""Cherche les satellites actifs qui vont passer très près l'un de l'autre, et écrit donnees/croisements.json.

En quatre étapes, de la plus rapide à la plus précise :
1. SGP4 donne la place de tous les satellites, un instant tous les PAS secondes ;
2. un arbre spatial trouve les voisins sans comparer toutes les paires ;
3. entre deux instants, chaque satellite va presque tout droit : on écarte les paires qui ne se frôleront pas ;
4. pour les paires qui restent, SGP4 est rappelé jusqu'à trouver l'instant exact et la distance minimale.

Usage : python3 -m outils.rapprochements [--heures 72] [--si-plus-vieux-que 20]
"""
import argparse
import csv
import json
import os
import time
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree
from sgp4 import omm
from sgp4.api import Satrec, SatrecArray, jday

from .construire import EPOQUE, orbite_gp

RACINE = Path(__file__).resolve().parent.parent
ORBITES = RACINE / "donnees" / "brut" / "celestrak" / "gp-active.csv"
SORTIE = RACINE / "donnees" / "croisements.json"

SEUIL = 1.0  # km : distance à partir de laquelle un passage est montré
PAS = 30.0  # secondes entre deux instants. 10 s demande 2,6 fois plus de calcul et trouve exactement les mêmes passages
MARGE = 0.2  # km : ce que la ligne droite peut rater entre deux instants (moins de 100 m en 15 s)
BLOC = 60  # instants calculés d'un coup
VITESSE_LENTE = 0.5  # km/s : en dessous, on vérifie que les deux satellites ne voyagent pas ensemble
VOISINS = 100.0  # km : deux satellites qui ne s'éloignent jamais plus que cela pendant un tour voyagent ensemble
JOUR = 86400.0
VERSION = 1  # à augmenter quand la méthode change : le résultat gardé est alors refait sans attendre le lendemain


def lire_orbites(fichier=ORBITES):
    with open(fichier, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def satrecs(lignes):
    """Prépare SGP4 pour chaque satellite."""
    sortie = []
    for ligne in lignes:
        sat = Satrec()
        omm.initialize(sat, ligne)
        sortie.append(sat)
    return sortie


def jour_julien(date):
    jd, fr = jday(date.year, date.month, date.day, date.hour, date.minute, date.second + date.microsecond / 1e6)
    return jd + fr


def voisins(r, v, rayon):
    """Étape 2. Les paires assez proches pour se frôler avant l'instant suivant."""
    ok = np.flatnonzero(np.isfinite(r[:, 0]))
    vitesses = np.sqrt(np.einsum("ij,ij->i", v[ok], v[ok]))
    approche = np.partition(vitesses, -2)[-2:].sum()  # personne ne se rapproche plus vite que les deux plus rapides face à face
    return ok[cKDTree(r[ok]).query_pairs(rayon + approche * PAS / 2, output_type="ndarray")]


def ligne_droite(paires, r, v, seuil):
    """Étape 3. Garde les paires dont le point le plus proche tombe dans ce pas de temps, et devine quand."""
    d, w = r[paires[:, 0]] - r[paires[:, 1]], v[paires[:, 0]] - v[paires[:, 1]]
    w2 = np.einsum("ij,ij->i", w, w)
    quand = -np.einsum("ij,ij->i", d, w) / np.maximum(w2, 1e-12)
    mini = d + w * quand[:, None]
    frole = (np.abs(quand) <= PAS / 2 + 0.1) & (np.einsum("ij,ij->i", mini, mini) < (seuil + MARGE) ** 2)
    colle = np.einsum("ij,ij->i", d, d) < seuil ** 2  # déjà tout près : amarré, ou presque immobile l'un pour l'autre
    garde = frole | colle
    return paires[garde], np.where(frole, quand, 0.0)[garde], np.sqrt(w2[garde])


def au_plus_pres(a, b, jd, t):
    """Étape 4. Instant (en secondes après jd), distance (km) et vitesse relative (km/s) au plus près."""
    for _ in range(8):
        _, p, v = a.sgp4(jd, t / JOUR)
        _, q, w = b.sgp4(jd, t / JOUR)
        d = [p[k] - q[k] for k in range(3)]
        g = [v[k] - w[k] for k in range(3)]
        g2 = sum(x * x for x in g)
        if g2 < 1e-10:
            break
        saut = -sum(d[k] * g[k] for k in range(3)) / g2  # au plus près, l'écart et la vitesse relative sont à angle droit
        if abs(saut) < 1e-4:
            break
        t += max(-PAS, min(PAS, saut))
    altitude = sum(((p[k] + q[k]) / 2) ** 2 for k in range(3)) ** 0.5 - 6371
    return t, sum(x * x for x in d) ** 0.5, g2 ** 0.5, altitude


def ecart_maximal(a, b, jd, t, points=36):
    """La plus grande distance entre deux satellites pendant un tour complet autour de l'instant t."""
    tour = 2 * np.pi / min(a.no_kozai, b.no_kozai) * 60
    fr = (t + np.linspace(-0.5, 0.5, points) * tour) / JOUR
    _, p, _ = a.sgp4_array(np.full(points, jd), fr)
    _, q, _ = b.sgp4_array(np.full(points, jd), fr)
    return float(np.sqrt(((p - q) ** 2).sum(1)).max())


_sats, _tous = None, None  # propres à chaque processus


def _preparer(lignes):
    global _sats, _tous
    _sats = satrecs(lignes)
    _tous = SatrecArray(_sats)


def _bloc(travail):
    """Tous les passages rapprochés de BLOC instants de suite."""
    jd, k0, combien, seuil = travail
    instants = (k0 + np.arange(combien)) * PAS
    erreurs, places, vitesses = _tous.sgp4(np.full(combien, jd), instants / JOUR)
    places[erreurs != 0] = np.nan
    trouves, lents, comparees = [], {}, 0
    for k, t in enumerate(instants.tolist()):
        r, v = places[:, k], vitesses[:, k]
        proches = voisins(r, v, seuil + MARGE)
        comparees += len(proches)
        gardees, quand, relative = ligne_droite(proches, r, v, seuil)
        for (i, j), c, w in zip(gardees.tolist(), quand.tolist(), relative.tolist()):
            i, j = min(i, j), max(i, j)
            if w < VITESSE_LENTE:
                if (i, j) not in lents:
                    lents[i, j] = ecart_maximal(_sats[i], _sats[j], jd, t + c)
                if lents[i, j] < VOISINS:
                    continue
            t2, distance, vitesse, altitude = au_plus_pres(_sats[i], _sats[j], jd, t + c)
            if distance < seuil and abs(t2 - t) <= PAS:
                trouves.append((i, j, t2, distance, vitesse, altitude))
    return trouves, lents, comparees


def sans_doublon(trouves):
    """Un passage à cheval sur deux instants est vu deux fois : on n'en garde qu'un."""
    sortie = []
    for p in sorted(trouves):
        if sortie and sortie[-1][:2] == p[:2] and p[2] - sortie[-1][2] < PAS * 1.5:
            continue
        sortie.append(p)
    return sortie


def chercher(lignes, debut, heures, seuil=SEUIL, coeurs=None):
    """Renvoie les passages (i, j, secondes, km, km/s, altitude), les paires lentes et quelques mesures."""
    chrono, jd = time.perf_counter(), jour_julien(debut)
    pas = int(heures * 3600 / PAS) + 1
    travaux = [(jd, k, min(BLOC, pas - k), seuil) for k in range(0, pas, BLOC)]
    coeurs = coeurs or os.cpu_count() or 1
    if coeurs == 1:
        _preparer(lignes)
        resultats = [_bloc(t) for t in travaux]
    else:
        with ProcessPoolExecutor(coeurs, initializer=_preparer, initargs=(lignes,)) as equipe:
            resultats = list(equipe.map(_bloc, travaux))
    trouves, lents = [], {}
    for t, l, _ in resultats:
        trouves += t
        lents.update(l)
    passages = [p for p in sans_doublon(trouves) if 0 <= p[2] <= heures * 3600]
    return passages, lents, {"duree": time.perf_counter() - chrono, "coeurs": coeurs, "comparees": sum(r[2] for r in resultats)}


def est_starlink(ligne):
    return ligne["OBJECT_NAME"].startswith("STARLINK")


def ecrire(lignes, passages, lents, mesures, debut, heures, orbites_du, sortie=SORTIE):
    """Les Starlink entre eux sont seulement comptés : la société les pilote ensemble et les fait s'éviter."""
    montres = [p for p in passages if not (est_starlink(lignes[p[0]]) and est_starlink(lignes[p[1]]))]
    montres.sort(key=lambda p: p[2])  # du plus tôt au plus tard : le site prend le premier pour son compte à rebours
    rang, sats = {}, defaultdict(list)
    for p in montres:
        for k in p[:2]:
            if k not in rang:
                rang[k] = len(rang)
                sats["id"].append(int(lignes[k]["NORAD_CAT_ID"]))
                sats["nom"].append(lignes[k]["OBJECT_NAME"])
                for champ, valeur in zip(("ep", "n", "e", "i", "raan", "argp", "m", "bstar"), orbite_gp(lignes[k], 11)):
                    sats[champ].append(valeur)
    contenu = {
        "version": VERSION, "debut": int(debut.timestamp() * 1000), "heures": heures, "seuil": SEUIL, "epoque": EPOQUE.isoformat(), "orbites": int(orbites_du),
        "compte": {"actifs": len(lignes), "starlink": len(passages) - len(montres), "ensemble": sum(e < VOISINS for e in lents.values()),
                   "duree": round(mesures["duree"]), "coeurs": mesures["coeurs"]},
        "sats": sats,
        "a": [rang[p[0]] for p in montres], "b": [rang[p[1]] for p in montres],
        "t": [round(p[2] * 1000) for p in montres],  # millisecondes après « debut »
        "km": [round(p[3], 3) for p in montres], "vitesse": [round(p[4], 3) for p in montres], "alt": [round(p[5]) for p in montres],
    }
    sortie.parent.mkdir(parents=True, exist_ok=True)
    provisoire = sortie.with_suffix(".part")
    provisoire.write_text(json.dumps(contenu, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    provisoire.replace(sortie)
    return contenu


def date_du_releve():
    """Quand la liste des orbites a été téléchargée."""
    journal = ORBITES.parent.parent / "journal.json"
    notes = json.loads(journal.read_text()) if journal.exists() else {}
    return notes.get("celestrak/gp-active.csv", ORBITES.stat().st_mtime)


def age_en_heures(sortie=SORTIE):
    """Âge du dernier calcul, ou l'infini s'il n'y en a pas ou s'il vient d'une ancienne méthode."""
    try:
        dernier = json.loads(sortie.read_text(encoding="utf-8"))
        return (time.time() - dernier["debut"] / 1000) / 3600 if dernier["version"] == VERSION else float("inf")
    except (OSError, ValueError, KeyError):
        return float("inf")


def principal():
    options = argparse.ArgumentParser()
    options.add_argument("--heures", type=float, default=72)
    options.add_argument("--si-plus-vieux-que", type=float, default=0, metavar="HEURES")
    o = options.parse_args()
    if age_en_heures() < o.si_plus_vieux_que:
        return print(f"dernier calcul il y a {age_en_heures():.1f} h, on le garde")
    lignes = lire_orbites()
    debut = datetime.now(timezone.utc).replace(microsecond=0) + timedelta(minutes=1)
    passages, lents, mesures = chercher(lignes, debut, o.heures)
    c = ecrire(lignes, passages, lents, mesures, debut, o.heures, date_du_releve())
    print(f"{len(lignes)} satellites, {o.heures:.0f} h, {mesures['duree']:.0f} s sur {mesures['coeurs']} cœurs, {mesures['comparees'] / 1e6:.0f} millions de paires regardées")
    print(f"{len(c['t'])} passages à moins de {SEUIL:g} km, {c['compte']['starlink']} entre Starlink non montrés, "
          f"{c['compte']['ensemble']} paires qui voyagent ensemble, {SORTIE.stat().st_size / 1e3:.0f} ko")


if __name__ == "__main__":
    principal()
