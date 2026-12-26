"""Les prochains lancements et les derniers, d'après Launch Library 2 (The Space Devs).

Conditions de la source (https://github.com/TheSpaceDevs/Tutorials/blob/main/faqs/faq_TSD.md) :
- données libres d'usage, exactitude non garantie, citation demandée poliment : le site la cite ;
- 15 demandes par heure sans clé : ici, 2 par mise à jour, 5 au plus, et jamais depuis le navigateur d'un visiteur ;
- peu de demandes en temps normal, davantage autour d'un tir : c'est le travail de « utile ».

Ce que la source ne dit pas, on l'écrit : elle n'a pas de statut « annulé », un tir annulé disparaît de sa liste.

Usage : python3 -m outils.decollages            # met à jour donnees/decollages.json
        python3 -m outils.decollages --utile    # écrit « utile=oui » ou « utile=non », sans rien demander
"""
import json
import math
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

GARDE = Path(__file__).resolve().parent.parent / "donnees" / "decollages.json"
API = "https://ll.thespacedevs.com/2.3.0/launches/"
A_VENIR = API + "upcoming/?limit=30&hide_recent_previous=true&include_suborbital=false"
PASSES = API + "previous/?limit=12&include_suborbital=false"
MINUTE, HEURE, JOUR = 60, 3600, 86400
AGE_MIN = 20 * MINUTE  # une liste plus fraîche n'est pas redemandée
QUESTIONS = 3  # demandes en plus, au maximum, pour savoir ce que sont devenus des tirs disparus

# Codes de la source : https://ll.thespacedevs.com/2.3.0/config/launch_statuses/ et /config/net_precisions/
REUSSI, RATE, PARTIEL = 3, 4, 7
FINIS = {REUSSI, RATE, PARTIEL}
PARTIS = FINIS | {6, 9}  # en vol, satellite largué
SECONDE, A_LA_MINUTE, A_L_HEURE, MATIN, APRES_MIDI, AU_JOUR = range(6)

GENRES = {"Earth Science": "Sciences de la Terre", "Planetary Science": "Étude des planètes", "Astrophysics": "Astrophysique",
          "Heliophysics": "Étude du Soleil", "Human Exploration": "Vol habité", "Robotic Exploration": "Exploration robotisée",
          "Government/Top Secret": "Gouvernement ou secret", "Tourism": "Tourisme", "Communications": "Communications",
          "Resupply": "Ravitaillement", "Test Flight": "Vol d'essai", "Dedicated Rideshare": "Vol partagé entre plusieurs clients",
          "Navigation": "Navigation", "Test Target": "Cible d'essai", "Lunar Exploration": "Exploration de la Lune",
          "Materials Science": "Science des matériaux", "Biology": "Biologie", "Space Situational Awareness": "Surveillance de l'espace",
          "Technology": "Technologie", "Mission Extension": "Prolongation de mission"}
ORBITES = {0: "très allongée", 1: "géostationnaire", 2: "de transfert géostationnaire", 3: "géosynchrone", 4: "de transfert géosynchrone",
           5: "autour du point L1", 6: "autour du Soleil", 7: "très haute", 8: "basse", 9: "survol de la Lune", 10: "vers la Lune",
           11: "autour de la Lune", 12: "moyenne", 13: "polaire", 14: "hors du Système solaire", 16: "autour du point L2",
           17: "héliosynchrone (passe près des pôles)", 18: "de transfert, plus haute que géostationnaire", 19: "autour de Mars",
           20: "autour de Vénus", 21: "vers un astéroïde", 22: "survol de Vénus", 23: "survol de Mars", 24: "survol de Mercure",
           26: "de transfert géostationnaire", 27: "autour de Jupiter", 28: "retour dans l'atmosphère"}
POLAIRES = {13, 17}


def demander(adresse):
    """Le contenu JSON d'une adresse, ou None si la source répond qu'elle ne connaît pas ce tir (404)."""
    requete = urllib.request.Request(adresse, headers={"User-Agent": "orbitarium/1.0 (site educatif, copie mise en cache)"})
    try:
        with urllib.request.urlopen(requete, timeout=40) as reponse:
            return json.load(reponse)
    except urllib.error.HTTPError as erreur:
        if erreur.code == 404:
            return None
        raise


def secondes(texte):
    """« 2026-12-26T21:14:27Z » en secondes depuis 1970. None si illisible."""
    try:
        return int(datetime.fromisoformat(texte.replace("Z", "+00:00")).astimezone(timezone.utc).timestamp())
    except (AttributeError, ValueError):
        return None


def connu(texte):
    """La source écrit « Unknown Pad » ou « Unknown Payload » quand elle ne sait pas : on garde une case vide."""
    return "" if not texte or re.match(r"(unknown|tbd|n/a)\b", texte.strip(), re.I) else texte.strip()


def traduire(mot, cle, table):
    """Traduit un mot de la source. Un mot nouveau reste en anglais plutôt que d'être deviné."""
    return table.get(cle) or connu(mot)


def simplifier(brut):
    """Garde d'un lancement ce que le site affiche. None si la date ou le nom unique manquent."""
    net, numero = secondes(brut.get("net")), brut.get("id") or ""
    if net is None or not re.fullmatch(r"[0-9a-f-]{36}", numero):
        return None
    fusee = (brut.get("rocket") or {}).get("configuration") or {}
    mission, pas = brut.get("mission") or {}, brut.get("pad") or {}
    orbite, lieu = mission.get("orbit") or {}, pas.get("location") or {}
    tir = {
        "id": numero, "net": net, "statut": (brut.get("status") or {}).get("id"), "precision": (brut.get("net_precision") or {}).get("id"),
        "fusee": connu(fusee.get("name")), "modele": connu(fusee.get("full_name")), "mission": connu(mission.get("name")),
        "genre": traduire(mission.get("type"), mission.get("type"), GENRES), "orbite": traduire(orbite.get("name"), orbite.get("id"), ORBITES), "pole": orbite.get("id") in POLAIRES or None,
        "agence": connu((brut.get("launch_service_provider") or {}).get("name")), "lieu": connu(lieu.get("name")), "pas": connu(pas.get("name")),
        "maj": secondes(brut.get("last_updated")), "cospar": brut.get("launch_designator"),
    }
    try:
        lat, lon = float(pas["latitude"]), float(pas["longitude"])
        astre = (lieu.get("celestial_body") or {}).get("name", "Earth")  # la source connaît aussi des lieux sur la Lune
        if astre == "Earth" and abs(lat) <= 90 and abs(lon) <= 180 and (lat, lon) != (0, 0):  # 0, 0 : case non remplie
            tir.update(lat=round(lat, 4), lon=round(lon, 4))
    except (KeyError, TypeError, ValueError):
        pass
    return {cle: v for cle, v in tir.items() if v not in (None, "")}


def date_changee(avant, apres):
    """Vrai si la date annoncée a vraiment bougé. Une date qui devient plus précise n'est pas un report."""
    p, ecart = avant.get("precision", 99), apres["net"] - avant["net"]
    if p > AU_JOUR:  # « en janvier » n'était pas une promesse
        return False
    if p >= MATIN:  # seul le jour était annoncé
        return apres["net"] // JOUR != avant["net"] // JOUR
    return abs(ecart) >= (HEURE if p == A_L_HEURE else 5 * MINUTE)


def suivre(avant, tirs, maintenant, demander):
    """Compare avec la liste d'avant : garde l'ancienne date d'un tir reporté, cherche les tirs disparus."""
    presents = {t["id"]: t for t in tirs}
    dernier = max((t["net"] for t in tirs), default=0)  # plus loin que cette date, la liste s'arrête : on ne peut rien conclure
    questions = 0
    for vieux in avant:
        nouveau = presents.get(vieux["id"])
        if nouveau is None:
            if vieux.get("retire"):  # déjà signalé : on l'affiche deux jours, puis on l'oublie
                if maintenant - vieux["retire"] < 2 * JOUR:
                    presents[vieux["id"]] = vieux
                continue
            if vieux.get("statut") in FINIS or vieux["net"] > dernier or maintenant - vieux["net"] > 3 * JOUR:
                continue
            nouveau = vieux  # sans réponse sûre, on garde ce qu'on savait
            if questions < QUESTIONS:
                questions += 1
                try:
                    reponse = demander(f"{API}{vieux['id']}/")
                    nouveau = vieux | {"retire": int(maintenant)} if reponse is None else simplifier(reponse) or vieux
                except (OSError, ValueError):
                    pass
            presents[vieux["id"]] = nouveau
        if nouveau is not vieux and not nouveau.get("retire"):
            if vieux.get("statut") not in PARTIS and date_changee(vieux, nouveau):  # après le tir, la source corrige l'heure : ce n'est pas un report
                nouveau["avant"] = [vieux["net"], vieux["precision"]]
            elif vieux.get("avant"):
                nouveau["avant"] = vieux["avant"]
    return sorted(presents.values(), key=lambda t: (t["net"], t["id"]))


def lire(garde=GARDE):
    try:
        return json.loads(Path(garde).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"releve": 0, "essai": 0, "tirs": []}


def ecrire(garde, contenu):
    Path(garde).parent.mkdir(parents=True, exist_ok=True)
    provisoire = Path(garde).with_suffix(".part")
    provisoire.write_text(json.dumps(contenu, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    provisoire.replace(garde)


def mettre_a_jour(garde=GARDE, demander=demander, maintenant=None):
    """Demande les deux listes et garde le résultat. En cas d'échec, l'ancienne copie reste, avec sa date."""
    maintenant = maintenant or time.time()
    ancien = lire(garde)
    if maintenant - ancien["essai"] < AGE_MIN:
        return ancien
    ecrire(garde, ancien | {"essai": int(maintenant)})  # noté avant : si la source est en panne, on n'insiste pas
    listes = [demander(adresse) for adresse in (A_VENIR, PASSES)]
    if not all(isinstance(x, dict) and x.get("results") for x in listes):
        raise ValueError("liste vide ou inattendue")
    tirs = {t["id"]: t for liste in listes for t in map(simplifier, liste["results"]) if t}
    nouveau = {"releve": int(maintenant), "essai": int(maintenant), "tirs": suivre(ancien["tirs"], list(tirs.values()), maintenant, demander)}
    ecrire(garde, nouveau)
    return nouveau


def utile(etat, maintenant):
    """Faut-il redemander la liste ? Toutes les 2 h 30, et à chaque occasion autour d'un tir : une heure avant, trois heures après."""
    if maintenant - etat["essai"] > 2.5 * HEURE:
        return True
    return any(-HEURE <= maintenant - t["net"] <= 3 * HEURE for t in etat["tirs"]
               if t.get("statut") not in FINIS and not t.get("retire") and t.get("precision", 99) <= A_L_HEURE)


def distance(a, b):
    """Kilomètres entre deux lieux (lat, lon) sur une Terre ronde."""
    (la, oa), (lb, ob) = [tuple(map(math.radians, x)) for x in (a, b)]
    h = math.sin((lb - la) / 2) ** 2 + math.cos(la) * math.cos(lb) * math.sin((ob - oa) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def relier(tir, bases):
    """L'identifiant de la base d'où part ce tir, ou None. Une base en mer n'a pas de place fixe : on la cherche plus loin."""
    if "lat" not in tir:
        return None
    proches = [(bool(b.get("mer")), distance((tir["lat"], tir["lon"]), (b["lat"], b["lon"])), b["id"]) for b in bases if "lat" in b]
    proches = [p for p in proches if p[1] <= (250 if p[0] else 60)]
    return min(proches)[2] if proches else None


if __name__ == "__main__":
    if "--utile" in sys.argv:
        print("utile=" + ("oui" if utile(lire(), time.time()) else "non"))
    else:
        try:
            resultat = mettre_a_jour()
        except (OSError, ValueError) as erreur:
            sys.exit(f"PROBLÈME Launch Library 2 : {erreur}. La dernière liste est gardée.")
        print(f"{len(resultat['tirs'])} tirs, liste du {datetime.fromtimestamp(resultat['releve'], timezone.utc):%d/%m/%Y à %H:%M} UTC")
