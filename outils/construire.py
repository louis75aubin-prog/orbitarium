"""Croise CelesTrak et GCAT, puis écrit les fichiers lus par le site dans web/donnees/.

La clé commune est le numéro de catalogue (25544 chez CelesTrak, S25544 chez GCAT).
CelesTrak décide de l'orbite et de la présence en orbite ; GCAT raconte l'histoire
(lancement, fusée, base, rôle, constructeur). Un désaccord est noté dans la fiche, pas caché.

Usage : python3 -m outils.construire
"""
import csv
import hashlib
import json
import math
import shutil
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

from . import decollages, nouveaux
from .constellations import NOMS as CONSTELLATIONS
from .constellations import constellation
from .gcat import date_fr, iso_jour, lire_date, numero_jour, table
from .pays import PAYS
from .roles import ROLES, lire_role

RACINE = Path(__file__).resolve().parent.parent
BRUT = RACINE / "donnees" / "brut"
SORTIE = RACINE / "web" / "donnees"
PAR_FICHIER = 250  # fiches par fichier : assez petit pour s'ouvrir vite sur téléphone
EPOQUE = datetime(2026, 1, 1, tzinfo=timezone.utc)
ESPACE_LOINTAIN = {"DSO", "DSA", "DSA IN"}

TYPES = {"PAY": 0, "R/B": 1, "DEB": 2, "UNK": 3}
ETATS_CELESTRAK = {"+": "actif", "-": "hors service", "P": "partiellement actif", "B": "en réserve",
                   "S": "de secours", "X": "mission prolongée", "D": "retombé", "?": "inconnu"}
FINS = {"R": "rentré dans l'atmosphère", "D": "désorbité volontairement", "L": "revenu au sol",
        "LF": "détruit à l'arrivée au sol", "S": "retombé après un vol trop court", "E": "explosé en orbite",
        "C": "entré en collision", "AR": "rentré dans l'atmosphère, attaché à un autre engin",
        "AR IN": "rentré dans l'atmosphère, à l'intérieur d'un autre engin", "AL": "revenu au sol, attaché à un autre engin",
        "AL IN": "revenu au sol, à l'intérieur d'un autre engin", "DSO": "parti vers l'espace lointain",
        "DSA": "parti vers l'espace lointain, attaché à un autre engin", "F": "perdu au lancement"}
ORBITES = {"LLEO": "basse, sous 600 km", "LEO": "basse", "MEO": "moyenne", "HEO": "très allongée", "GTO": "de transfert",
           "GEO": "géosynchrone", "VHEO": "très haute", "DSO": "lointaine", "CLO": "vers la Lune", "EEO": "de départ de la Terre"}
CLASSES = {"A": "amateur ou universitaire", "B": "commercial", "C": "civil public", "D": "militaire"}


def lire_csv(nom):
    with open(BRUT / "celestrak" / nom, encoding="utf-8-sig", newline="") as fichier:
        return list(csv.DictReader(fichier))


def gcat(nom):
    return table(BRUT / "gcat" / nom)


def nombre(texte, decimales=None):
    try:
        valeur = float(texte)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(valeur):  # GCAT écrit « Inf » pour un engin qui quitte la Terre
        return None
    if decimales is not None:
        valeur = round(valeur, decimales)
    return int(valeur) if valeur == int(valeur) else valeur


def vide(valeur):
    """Un zéro est une vraie valeur ; un texte vide, None ou False n'en est pas une."""
    return valeur is None or valeur is False or valeur in ("", [], [None, None, None])


def ecrire(chemin, contenu):
    chemin.parent.mkdir(parents=True, exist_ok=True)
    chemin.write_text(json.dumps(contenu, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return chemin.stat().st_size


class Organisations:
    """Donne le nom lisible d'un code comme « SPXS » ou « NASA/TRW »."""

    def __init__(self):
        self.noms = {}
        for o in gcat("orgs.tsv"):
            self.noms.setdefault(o["Code"], o["EName"] or o["Name"] or o["ShortName"])

    def nom(self, code):
        return " et ".join(self.noms.get(c.strip("? "), c) + (" (incertain)" if c.endswith("?") else "")
                           for c in code.split("/") if c) if code else ""


def lire_bases(lancements):
    """Regroupe les codes GCAT d'un même lieu. Un code nouveau crée une base à part, jamais perdue."""
    bases = json.loads((Path(__file__).parent / "bases.json").read_text(encoding="utf-8"))
    par_code = {code: i for i, b in enumerate(bases) for code in b["codes"]}
    sites = {}
    for s in gcat("sites.tsv"):
        sites.setdefault(s["Site"], s)
    pas = {(p["Site"], p["Code"]): (float(p["Longitude"]), float(p["Latitude"]))
           for p in gcat("lp.tsv") if p["Longitude"] and p["Latitude"]}
    points = defaultdict(list)
    for tir in lancements:
        code = tir["Launch_Site"].rstrip("?")
        site = sites.get(code, {})
        if site.get("StateCode") == "LUNA" or not site.get("Longitude"):
            tir["base"] = -1  # départ de la Lune, ou lieu inconnu de GCAT
            continue
        if code not in par_code:
            par_code[code] = len(bases)
            bases.append({"id": code.lower(), "nom": site["ShortName"], "codes": [code],
                          "pays": PAYS.get(site["StateCode"], site["StateCode"]), "nouvelle": True})
        tir["base"] = par_code[code]
        points[tir["base"]].append(
            pas.get((code, tir["Launch_Pad"].rstrip("?")), (float(site["Longitude"]), float(site["Latitude"]))))
    for i, base in enumerate(bases):
        if points[i]:  # position moyenne des pas de tir utilisés, donc près des plus actifs
            base["lon"] = round(sum(p[0] for p in points[i]) / len(points[i]), 4)
            base["lat"] = round(sum(p[1] for p in points[i]) / len(points[i]), 4)
        base["sites"] = {c: (sites[c]["EName"] or sites[c]["Name"]) for c in base["codes"] if c in sites}
    return bases


def lire_lancements():
    """Un dictionnaire par lancement (GCAT donne une ligne par charge utile)."""
    tirs = {}
    for ligne in gcat("launchlog.tsv"):
        tirs.setdefault(ligne["Launch_Tag"], ligne)
    return list(tirs.values())


def resultat(code):
    """Code GCAT « OS », « OF40 » : S réussi, F raté, un nombre = réussi à tant de pour cent."""
    part = code[2:]
    if part and part != "00":
        return "partiel"
    return "reussi" if code[1:2] == "S" else "rate"


def orbite_gp(ligne, chiffres=9):
    """Les huit nombres dont SGP4 a besoin, et la date à laquelle ils sont justes."""
    epoque = datetime.fromisoformat(ligne["EPOCH"][:26]).replace(tzinfo=timezone.utc)
    return [round((epoque - EPOQUE).total_seconds() / 86400, chiffres), nombre(ligne["MEAN_MOTION"], 8),
            nombre(ligne["ECCENTRICITY"], 8), nombre(ligne["INCLINATION"], 4), nombre(ligne["RA_OF_ASC_NODE"], 4),
            nombre(ligne["ARG_OF_PERICENTER"], 4), nombre(ligne["MEAN_ANOMALY"], 4), float(ligne["BSTAR"] or 0)]


def evenements(phases, noms, organisations):
    """Histoire en orbite : changements de nom, amarrages, séparations."""
    sortie = []
    for i, p in enumerate(phases):
        etat, dest = p["Status"], p["Dest"].split(" ")[0]
        autre = noms.get(dest, "")
        if etat == "LEASE":
            fin = f" jusqu'à {date_fr(p['DDate'])}" if p["DDate"] else ""
            sortie.append((p["SDate"], f"loué à {organisations.nom(p['Owner'])} sous le nom {p['Name']}{fin}"))
        elif etat in ("N", "NA") and i + 1 < len(phases):
            suite = next((q for q in phases[i + 1:] if q["Status"] != "LEASE"), None)
            if suite and (suite["Name"], suite["Owner"]) != (p["Name"], p["Owner"]):
                quoi = f"devient {suite['Name']}" if suite["Name"] != p["Name"] else "change de propriétaire"
                sortie.append((p["DDate"], f"{quoi} ({organisations.nom(suite['Owner'])})"))
        elif etat in ("DK", "GRP", "ATT") and autre:
            sortie.append((p["DDate"], f"{'capturé par' if etat == 'GRP' else 'amarré à'} {autre}"))
        elif etat in ("UDK", "REL") and noms.get(p["Parent"].split(" ")[0]):
            sortie.append((p["DDate"], f"se sépare de {noms[p['Parent'].split(' ')[0]]}"))
        elif etat == "E":
            sortie.append((p["DDate"], "explose ou se brise en orbite"))
        elif etat == "C":
            sortie.append((p["DDate"], "entre en collision" + (f" avec {autre}" if autre else "")))
    sortie = [[date_fr(d) or "date inconnue", texte] for d, texte in sortie]
    if len(sortie) > 14:  # les stations ont des centaines d'étapes : on garde le début et la fin
        sortie = sortie[:7] + [["", f"{len(sortie) - 14} autres étapes non affichées"]] + sortie[-7:]
    return sortie


def comparer(sat, objet, fin_gcat):
    """Liste, en français, les désaccords entre les deux sources."""
    notes = []
    genre = {"P": "un satellite", "S": "un satellite", "R": "un étage de fusée", "C": "une pièce détachée", "D": "un débris"}
    gcat_dit = genre.get(objet["Type"][:1])
    if sat["OBJECT_TYPE"] == "PAY" and gcat_dit and gcat_dit != "un satellite":
        notes.append(f"CelesTrak classe ce numéro comme un satellite, GCAT comme {gcat_dit} ({objet['Name']}). "
                     "Propriétaire, masse et taille viennent de GCAT et peuvent donc décrire un autre objet.")
    d = lire_date(objet["LDate"])
    if d and d[1] and d[2] and sat["LAUNCH_DATE"]:
        ecart = abs(iso_jour(sat["LAUNCH_DATE"]) - numero_jour(objet["LDate"]))
        if ecart > 1:
            quand = date_fr("{} {} {}".format(*(lambda j: (j.year, j.strftime("%b"), j.day))(
                datetime.fromisoformat(sat["LAUNCH_DATE"]))))
            notes.append(f"CelesTrak donne le {quand} comme date de lancement. La date affichée vient de GCAT.")
    tombe = fin_gcat in FINS and fin_gcat not in ESPACE_LOINTAIN | {"E", "C"}
    if tombe and not sat["DECAY_DATE"]:
        notes.append("GCAT le dit retombé, CelesTrak le dit encore en orbite.")
    if sat["DECAY_DATE"] and fin_gcat in ("O", "OX"):
        notes.append("CelesTrak le dit retombé, GCAT le dit encore en orbite.")
    return notes


def fiche(sat, objet, charge, tir, phases, noms, unicode_, organisations, base):
    """La fiche d'un objet. Un champ absent des sources est absent de la fiche."""
    role, detail, incertain = lire_role(charge.get("Category"))
    dernier = next((p for p in reversed(phases) if p["Status"] != "LEASE"), objet)
    fin = dernier["Status"].rstrip("?")
    autres = [unicode_, objet["Name"], charge.get("Name", "").strip("[]"), objet["PLName"]]
    autres += [p["Name"] for p in phases]
    vus, uniques = {sat["OBJECT_NAME"].lower()}, []
    for nom in autres:
        if nom and nom.lower() not in vus and not nom.startswith("RCS"):
            vus.add(nom.lower())
            uniques.append(nom)
    f = {
        "nom": sat["OBJECT_NAME"], "autres": uniques[:6], "cospar": sat["OBJECT_ID"], "type": TYPES[sat["OBJECT_TYPE"]],
        "etat": ETATS_CELESTRAK.get(sat["OPS_STATUS_CODE"], ""), "role": role, "detail": detail, "doute": incertain or None,
        "classe": " et ".join(CLASSES[c] for c in charge.get("Class", "") if c in CLASSES),
        "programme": charge.get("Program"), "proprio": organisations.nom(objet["Owner"]), "pays": PAYS.get(objet["State"], objet["State"]),
        "constructeur": organisations.nom(objet["Manufacturer"]), "modele": objet["Bus"],
        "masse": nombre(objet["Mass"]) or None, "masse_doute": objet["MassFlag"] == "?" or None,
        "masse_tot": nombre(objet["TotMass"]) if (nombre(objet["TotMass"]) or 0) > 1.02 * (nombre(objet["Mass"]) or 0) else None,
        "taille": [nombre(objet[c]) or None for c in ("Length", "Diameter", "Span")], "forme": objet["Shape"],
        "note": charge.get("Comment"), "onu": charge.get("UNReg"),
        "dernier_signe": date_fr(charge.get("TLast", "")) if sat["OPS_STATUS_CODE"] in ("-", "D", "") else "", "fin_mission": date_fr(charge.get("TOp", "")) if charge.get("TOp") != "*" else "",
        "perigee": nombre(sat["PERIGEE"]), "apogee": nombre(sat["APOGEE"]), "inclinaison": nombre(sat["INCLINATION"]),
        "periode": nombre(sat["PERIOD"]), "orbite": ORBITES.get(objet["OpOrbit"].split("/")[0], ""),
        "retombe": date_fr(dernier["DDate"]) if fin in FINS else "", "retombe_iso": sat["DECAY_DATE"], "fin": FINS.get(fin, ""),
        "lieu_fin": dernier["Dest"] if fin in ("R", "D", "L", "LF") else "", "perdu": fin == "OX" or None,
        "histoire": evenements(phases, noms, organisations), "separation": date_fr(objet["SDate"]) if sat["OBJECT_TYPE"] == "DEB" else "",
        "id_doute": "?" in objet["Type"][8:9] or None, "secret": objet["Type"][8:9] == "C" or "*" in charge.get("Category", "") or None,
        "desaccords": comparer(sat, objet, fin),
    }
    if tir:
        f["lancement"] = {k: v for k, v in {
            "date": date_fr(tir["Launch_Date"]), "fusee": tir["LV_Type"], "vol": tir["Flight_ID"], "base": tir["base"],
            "site": base["sites"].get(tir["Launch_Site"].rstrip("?")) if base else "", "pas": tir["Launch_Pad"],
            "avion_bateau": tir["Platform"], "agence": organisations.nom(tir["Agency"]), "resultat": resultat(tir["Launch_Code"]),
            "code": tir["Launch_Tag"], "site_doute": tir["Launch_Site"].endswith("?")}.items() if not vide(v)}
    return {k: v for k, v in f.items() if not vide(v)}


def ecrire_decollages(sortie, bases, liste=None, arrivees=None):
    """Les lancements, chacun relié à sa base, et les satellites arrivés depuis peu. Ce petit fichier change plus souvent que les autres."""
    liste, arrivees = liste or decollages.lire(), arrivees or nouveaux.lire() or {}
    tirs = [t | {"base": b} if (b := decollages.relier(t, bases)) else t for t in liste["tirs"]]
    ecrire(sortie / "decollages.json", {"releve": liste["releve"], "tirs": tirs, "suivi": arrivees.get("depuis"), "nouveaux": arrivees.get("arrives", {})})


def construire(sortie=SORTIE):
    debut = time.time()
    organisations = Organisations()
    catalogue = lire_csv("satcat.csv")
    objets = {r["JCAT"]: r for nom in ("satcat.tsv", "satcat100k.tsv") for r in gcat(nom)}
    charges = {r["JCAT"]: r for nom in ("psatcat.tsv", "psatcat100k.tsv") for r in gcat(nom)}
    unicode_ = {r["JCAT"]: r["Name"] for r in gcat("usatcat.tsv")}
    suite = defaultdict(list)
    for r in gcat("ecat.tsv"):
        suite[r["JCAT"]].append(r)
    noms = {j: r["Name"] for j, r in objets.items()}

    lancements = lire_lancements()
    bases = lire_bases(lancements)
    rang = {t["Launch_Tag"]: i for i, t in enumerate(lancements)}

    # --- positions : la plus fraîche pour chaque numéro, « actifs » d'abord
    orbites, actifs = {}, set()
    noms_gp = ["active", "geo", "cosmos", "etages", "debris", "brillants"]
    noms_gp += sorted(f.stem[3:] for f in (BRUT / "celestrak").glob("gp-noms-*.csv"))
    for nom in noms_gp:
        for ligne in lire_csv(f"gp-{nom}.csv"):
            numero = int(ligne["NORAD_CAT_ID"])
            if nom == "active":
                actifs.add(numero)
            if numero not in orbites or ligne["EPOCH"] > orbites[numero]["EPOCH"]:
                orbites[numero] = ligne
    brillants = {int(r["NORAD_CAT_ID"]) for r in lire_csv("gp-brillants.csv")}

    pays_liste, compte = [], Counter()
    par_base = [Counter() for _ in bases]
    par_tir = [[0, 0] for _ in lancements]
    lignes = {"actifs": [], "autres": [], "brillants": []}
    histoire = {"satellites": [], "debris": []}
    fiches = defaultdict(dict)

    for sat in catalogue:
        numero = int(sat["NORAD_CAT_ID"])
        jcat = f"S{numero:05d}"
        objet = objets.get(jcat)
        if objet is None:  # catalogué par CelesTrak, pas encore décrit par GCAT
            compte["absents_gcat"] += 1
            objet = defaultdict(str, Name="", Type="", LDate="", Status="")
        charge = charges.get(jcat, {})
        r = rang.get(objet["Launch_Tag"], -1)
        tir = lancements[r] if r >= 0 else None
        base = bases[tir["base"]] if tir and tir["base"] >= 0 else None
        phases = [objet] + suite.get(jcat, [])
        f = fiche(sat, objet, charge, tir, phases, noms, unicode_.get(jcat, ""), organisations, base)
        fiches[numero // PAR_FICHIER][numero] = f

        type_ = f["type"]
        role, _, incertain = lire_role(charge.get("Category"))
        pays = f.get("pays", "Inconnu") or "Inconnu"
        if pays not in pays_liste:
            pays_liste.append(pays)
        dernier = next((p for p in reversed(phases) if p["Status"] != "LEASE"), objet)
        parti = dernier["Status"] in ESPACE_LOINTAIN
        en_orbite = not sat["DECAY_DATE"] and not parti and sat["ORBIT_CENTER"] == "EA"
        fin = iso_jour(sat["DECAY_DATE"])
        if fin is None and parti:
            fin = numero_jour(dernier["DDate"])
        nom2 = objet["Name"] if objet["Name"].lower().replace(" ", "-") != sat["OBJECT_NAME"].lower().replace(" ", "-") else ""

        compte["objets"] += 1
        compte[f"type{type_}"] += 1
        if en_orbite:
            compte["en_orbite"] += 1
            compte[f"en_orbite{type_}"] += 1
            compte["en_orbite_sans_position"] += numero not in orbites
        if type_ == 0 and role == 0:
            compte["satellites_sans_role"] += 1
        if base:
            c = par_base[tir["base"]]
            c["satellites"] += type_ == 0
            c["en_orbite"] += type_ == 0 and en_orbite
            c["actifs"] += numero in actifs
            c["debris"] += type_ != 0 and en_orbite
        if r >= 0 and type_ == 0:
            par_tir[r][0] += 1
            par_tir[r][1] += en_orbite

        if numero in orbites:
            ligne = [numero, sat["OBJECT_NAME"], nom2, type_, role, int(incertain), r, tir["base"] if tir else -1,
                     pays_liste.index(pays), constellation(charge.get("Program", ""))] + orbite_gp(orbites[numero])
            lignes["actifs" if numero in actifs else "autres"].append(ligne)
            if numero in actifs:
                compte["actifs"] += 1
                compte[f"role{role}"] += 1
            if numero in brillants:
                lignes["brillants"].append(ligne)

        # --- frise : altitude et inclinaison connues, place sur l'orbite inconnue
        p = [nombre(charge.get("DispPeri")), nombre(charge.get("DispApo")), nombre(charge.get("DispInc"))]
        if not p[1]:
            p = [nombre(objet["Perigee"]), nombre(objet["Apogee"]), nombre(objet["Inc"])]
        if not p[1]:
            p = [nombre(sat["PERIGEE"]), nombre(sat["APOGEE"]), nombre(sat["INCLINATION"])]
        debut_jour = numero_jour(objet["SDate"]) if type_ else None  # un débris naît quand il se détache
        if debut_jour is None:
            debut_jour = numero_jour(objet["LDate"])
        if debut_jour is None:
            debut_jour = iso_jour(sat["LAUNCH_DATE"])
        sans_orbite = p[0] is None or not p[1] or p[1] <= 80
        compte["frise_sans_orbite"] += sans_orbite
        if fin is not None and fin < debut_jour:  # six débris ont des dates qui se contredisent : on ne les montre pas dans la frise
            fin = debut_jour
            compte["dates_contradictoires"] += 1
        histoire["satellites" if type_ == 0 else "debris"].append(
            [numero, sat["OBJECT_NAME"], nom2, type_, role, r, debut_jour, fin if fin is not None else -1,
             -1 if sans_orbite else round(p[0]), -1 if sans_orbite else round(p[1]), round(p[2] or 0, 1),
             pays_liste.index(pays), int(en_orbite)])

    # --- écriture : une colonne par champ, plus léger qu'une ligne par objet
    if sortie.exists():
        shutil.rmtree(sortie)
    champs_gp = ["id", "nom", "nom2", "type", "role", "doute", "tir", "base", "pays", "constel",
                 "ep", "n", "e", "i", "raan", "argp", "m", "bstar"]
    champs_h = ["id", "nom", "nom2", "type", "role", "tir", "debut", "fin", "peri", "apo", "inc", "pays", "vol"]
    tailles = {}
    for nom, l in lignes.items():
        tailles[nom] = ecrire(sortie / f"{nom}.json", {c: list(v) for c, v in zip(champs_gp, zip(*l))})
    for nom, l in histoire.items():
        tailles[f"histoire-{nom}"] = ecrire(sortie / f"histoire-{nom}.json", {c: list(v) for c, v in zip(champs_h, zip(*l))})
    for i, contenu in fiches.items():
        ecrire(sortie / "fiches" / f"{i}.json", contenu)

    fusees = list(dict.fromkeys(t["LV_Type"] for t in lancements))
    tailles["lancements"] = ecrire(sortie / "lancements.json", {
        "fusees": fusees, "code": [t["Launch_Tag"] for t in lancements], "jour": [numero_jour(t["Launch_Date"]) for t in lancements],
        "date": [date_fr(t["Launch_Date"]) for t in lancements], "fusee": [fusees.index(t["LV_Type"]) for t in lancements],
        "base": [t["base"] for t in lancements], "res": [["reussi", "partiel", "rate"].index(resultat(t["Launch_Code"])) for t in lancements],
        "genre": [t["Launch_Code"][:1] for t in lancements], "nom": [t["Name"] for t in lancements],
        "sats": [p[0] for p in par_tir], "restent": [p[1] for p in par_tir]})

    for i, base in enumerate(bases):
        tirs = [t for t in lancements if t["base"] == i and t["Launch_Code"][:1] in "OD"]
        jours = [numero_jour(t["Launch_Date"]) for t in tirs]
        base.update(tirs=len(tirs), rates=sum(resultat(t["Launch_Code"]) == "rate" for t in tirs), premier=min(jours, default=None),
                    dernier=max(jours, default=None), **{k: par_base[i][k] for k in ("satellites", "en_orbite", "actifs", "debris")})
    ecrire(sortie / "bases.json", bases)

    croisements = RACINE / "donnees" / "croisements.json"  # fabriqué par outils/rapprochements.py, une fois par jour
    if croisements.exists():
        shutil.copy(croisements, sortie / croisements.name)

    journal = json.loads((BRUT / "journal.json").read_text()) if (BRUT / "journal.json").exists() else {}
    pris = {nom: journal.get(nom, (BRUT / nom).stat().st_mtime) for nom in
            ("celestrak/gp-active.csv", "celestrak/satcat.csv", "gcat/satcat.tsv", "gcat/launchlog.tsv")}
    maj_gcat = (BRUT / "gcat" / "satcat.tsv").read_text(encoding="utf-8").split("\n", 2)[1].replace("# Updated", "").strip()
    compte["tirs"] = sum(t["Launch_Code"][:1] in "OD" for t in lancements)
    compte["tirs_hors_carte"] = sum(t["base"] < 0 and t["Launch_Code"][:1] in "OD" for t in lancements)
    # Une empreinte du contenu : si les catalogues n'ont pas changé, les visiteurs gardent leurs fichiers au lieu de tout reprendre.
    version = hashlib.sha256()
    for fichier in sorted(sortie.rglob("*.json")):
        version.update(fichier.relative_to(sortie).as_posix().encode() + fichier.read_bytes())
    ecrire(sortie / "meta.json", {
        "construit": int(time.time()), "version": version.hexdigest()[:12], "pris": {k: int(v) for k, v in pris.items()}, "maj_gcat": date_fr(maj_gcat),
        "epoque": EPOQUE.isoformat(), "roles": ROLES, "constellations": CONSTELLATIONS, "pays": pays_liste,
        "par_fichier": PAR_FICHIER, "compte": dict(compte)})
    ecrire_decollages(sortie, bases)
    print(f"construit en {time.time() - debut:.0f} s,", {k: f"{v / 1e6:.2f} Mo" for k, v in tailles.items()})
    print(dict(compte))
    print("bases nouvelles :", [b["codes"] for b in bases if b.get("nouvelle")])
    return compte


if __name__ == "__main__":
    construire()
