"""Regroupe les programmes GCAT en grandes constellations, pour le filtre."""

DEBUTS = [
    ("Starlink", "Starlink"), ("OneWeb", "OneWeb"), ("Kuiper", "Kuiper"), ("Qianfan", "Qianfan"),
    ("HWD", "Guowang"), ("GPS", "GPS"), ("Beidou", "Beidou"), ("Galileo", "Galileo"),
    ("Uragan", "Glonass"), ("Iridium", "Iridium"), ("Globalstar", "Globalstar"), ("Flock", "Planet"),
    ("Skysat", "Planet"), ("Jilin", "Jilin"), ("Spire", "Spire"), ("ICEYE", "ICEYE"), ("YG", "Yaogan"),
    ("SDA", "SDA (armée américaine)"), ("GeeSpace", "GeeSpace"), ("Rassvet", "Rassvet"), ("O3b", "O3b"),
]
NOMS = [""] + list(dict.fromkeys(nom for _, nom in DEBUTS))


def constellation(programme):
    for debut, nom in DEBUTS:
        if programme.startswith(debut):
            return NOMS.index(nom)
    return 0
