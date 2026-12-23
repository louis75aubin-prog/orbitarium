"""Traduit la catégorie GCAT en rôle affiché. Rien n'est deviné : pas de catégorie, donc « inconnu »."""

ROLES = [  # l'ordre est celui des couleurs du site, ne pas le changer
    "Inconnu", "Communications", "Observation de la Terre", "Navigation", "Météo",
    "Science et exploration", "Technique et essais", "Vols habités", "Renseignement et alerte",
]

CATEGORIES = {
    "COM": (1, "communications"),
    "IMG": (2, "images optiques de la Terre"), "IMG-R": (2, "images radar de la Terre"),
    "EOSCI": (2, "mesures scientifiques de la Terre"), "GEOD": (2, "mesure de la forme de la Terre"),
    "NAV": (3, "navigation et heure"),
    "MET": (4, "images météo"), "MET-RO": (4, "sondage de l'atmosphère par radio"),
    "SCI": (5, "science"), "AST": (5, "astronomie"), "BIO": (5, "biologie"),
    "MGRAV": (5, "expériences en micropesanteur"), "PLAN": (5, "exploration lointaine"),
    "SIG": (8, "écoute de signaux radio"), "EW": (8, "alerte antimissile"),
    "WEAPON": (8, "arme ou essai d'arme"), "TARG": (8, "cible d'essai"),
    "SS": (7, "vol habité ou ravitaillement"),
    "TECH": (6, "essais techniques"), "EDU": (6, "éducation"), "CAL": (6, "étalonnage"),
    "INF": (6, "support technique"), "MISC": (6, "divers"), "RB": (6, "étage de fusée"),
    "RV": (6, "capsule de rentrée"),
}


def lire_role(categorie):
    """(numéro du rôle, texte détaillé, incertain). Exemple : « COM/TECH? »."""
    morceaux = [m for m in (categorie or "").replace("*", "").split("/") if m]
    connus = [CATEGORIES[m.rstrip("?")] for m in morceaux if m.rstrip("?") in CATEGORIES]
    if not connus:
        return 0, "", False
    return connus[0][0], " et ".join(dict.fromkeys(c[1] for c in connus)), "?" in categorie
