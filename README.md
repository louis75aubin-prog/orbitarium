# Orbitarium

Un globe 3D des satellites connus et de leur histoire, fait pour le téléphone. Gratuit, sans compte, sans publicité.

**En ligne : https://louis75aubin-prog.github.io** (cette adresse ouvre directement https://louis75aubin-prog.github.io/orbitarium/)

En haut de l'écran, « Espace | Mer » passe à [Panoptès](https://github.com/louis75aubin-prog/panoptes), qui montre une journée de la mer. Les deux sites forment une seule appli, avec une seule icône sur l'écran d'accueil.

## Ce qu'on peut faire

| Onglet | Contenu |
| --- | --- |
| En direct | 16 978 satellites actifs à leur vraie place, une couleur par rôle, recherche, filtres. Toucher un point ouvre sa fiche et trace son orbite. Satellites éteints, étages et débris en option. Une ligne sur le globe annonce le prochain décollage. |
| Bases | 45 lieux de lancement. Toucher une base montre ses tirs, ses fusées, ses prochains décollages et ce qui tourne encore. |
| Histoire | La frise de 1957 à aujourd'hui. Les bases s'allument à chaque tir, en rouge s'il est raté. |
| Croisements | Les satellites actifs qui vont passer à moins de 1 km l'un de l'autre dans les 3 prochains jours : liste, compte à rebours, et scène 3D à la bonne échelle. |
| Mon ciel | Les satellites au-dessus de toi et les passages visibles des 48 prochaines heures (72 heures pour un satellite choisi). Un bouton ajoute le prochain passage de la Station spatiale à ton calendrier, avec une alerte 10 minutes avant ; une cloche fait pareil pour les autres. Le « Mode ciel » montre les satellites, les étoiles et les planètes dans la direction du téléphone. |

## Le lancer chez soi

Il faut Python 3 et rien d'autre, sauf pour l'onglet Croisements (voir plus bas).

```bash
python3 -m outils.telecharger   # récupère les catalogues (environ 60 Mo), sans redemander ce qui est récent
python3 -m outils.decollages    # récupère les prochains tirs (2 demandes)
python3 -m outils.nouveaux      # note les satellites qui viennent d'arriver
python3 -m outils.construire    # fabrique web/donnees en 5 secondes
python3 -m outils.servir        # ouvre http://localhost:8137
```

Pour calculer aussi les passages rapprochés, avant `outils.construire` :

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # numpy, scipy et sgp4
.venv/bin/python -m outils.rapprochements --heures 24                # écrit donnees/croisements.json
```

Tests : `python3 -m unittest` et `node --test tests/*.mjs`. Ceux du calcul des passages demandent les bibliothèques ci-dessus : `.venv/bin/python -m unittest`. Aucun test ne contacte les serveurs des catalogues.
Ajouter `?mesure` à l'adresse affiche les images par seconde, le temps de calcul, la plus longue pause et les étapes de l'ouverture.

## Comment c'est rangé

- `outils/` (Python) télécharge, croise et découpe les données. `construire.py` est le cœur.
- `outils/rapprochements.py` cherche les passages rapprochés, `outils/valider.py` les compare à SOCRATES.
- `outils/decollages.py` suit les prochains tirs : reports, disparitions, lien avec les bases. `outils/nouveaux.py` repère les satellites qui arrivent dans CelesTrak.
- `web/js/calcul.js` calcule les positions dans un fil séparé, pour que l'écran ne se bloque pas.
- `web/js/globe.js` dessine avec la carte graphique. `main.js` relie le tout.
- `web/js/` contient ensuite un fichier par écran : `direct.js`, `bases.js`, `temps.js`, `croisements.js`, `ciel.js`, `fiche.js`, `recherche.js`. `rappel.js` fabrique l'événement de calendrier.
- `web/js/tirs.js` choisit les mots d'un décollage (« confirmé », « en attente »…), sans rien dessiner. `decollages.js` montre la ligne, la fiche, la liste et l'animation.
- `web/js/modeciel.js` est l'écran du Mode ciel. `visee.js` calcule où pointe le téléphone, `magnetisme.js` corrige le nord, `astres.js` place le Soleil, la Lune, 5 planètes et les 288 étoiles de `etoiles.js`. `scene.js` dessine, `guide.js` choisit le passage à montrer, `camera.js` allume et coupe la caméra, `mesure.js` mesure l'erreur.
- `web/js/passage.js` et `web/passage.css` font le sélecteur « Espace | Mer » et la transition. **Ces deux fichiers sont les mêmes dans le dépôt de Panoptès** : une modification se recopie là-bas, et `tests/test_passage.py` échoue si on l'oublie.
- `web/sw.js` garde le site en mémoire pour l'ouvrir vite et sans connexion.
- [GLOSSAIRE.md](GLOSSAIRE.md) explique les mots techniques.

## Fluidité mesurée

Relevé le 23 décembre 2026 dans Safari, sur un iPhone 17 **simulé** sur Mac. Un vrai iPhone reste à mesurer, avec `?mesure`.

| Affichage | Points | Images par seconde |
| --- | --- | --- |
| En direct, en mouvement | 16 978 | 60 |
| Frise | 28 740 | 60 |
| Tout, débris compris, temps accéléré 60 fois | 32 268 | 61 |

Au repos, le site descend exprès vers 20 images par seconde pour économiser la batterie. Après une première visite, il s'ouvre sans connexion, avec les dernières orbites reçues. Un onglet jamais ouvert a encore besoin du réseau.

Passer d'Orbitarium à Panoptès prend 0,9 seconde dans l'appli installée, et autant pour revenir (médianes, 24 décembre 2026, même iPhone simulé). Le tout premier passage est plus long : 1,2 à 3,4 secondes selon les essais.

## Passages rapprochés

**Ce sont des estimations, pas des alertes.** Les orbites publiques peuvent se tromper de plusieurs kilomètres, et un satellite peut changer de route sans prévenir. La liste montre où regarder, pas ce qui va arriver.

Le calcul compare 16 978 satellites, soit 144 millions de paires, à chaque instant. Il se fait sur un ordinateur de GitHub, une fois par jour ; le site ne reçoit que le résultat. Temps de processeur pour 24 heures de prévision, mesuré sur un Mac M1 :

| Version | Temps | Ce qui change |
| --- | --- | --- |
| Toutes les paires | 7,5 h | Point de départ |
| + filtre d'altitude | 1,4 à 3,1 h | On saute les paires dont les altitudes ne se croisent pas |
| Arbre spatial à la place | 10,8 min | On ne regarde que les voisins |
| + tri en ligne droite | 3,8 min | Le calcul fin ne sert plus que pour les vrais candidats |
| + filtre d'altitude | 3,8 min | Aucun gain : l'arbre a déjà écarté ces paires. **Retiré.** |
| + pas de 30 s au lieu de 10 s | 1,5 min | Les mêmes 4 251 passages sur 3 heures, à 2 mm près |

Le site montre trois jours. Le 23 décembre 2026, cela faisait 1 614 passages à moins de 1 km, dont 26 à moins de 100 m, dans un fichier de 100 ko une fois compressé.

Sont comptés mais pas montrés : les passages entre deux Starlink, et les satellites qui voyagent ensemble (amarrés, en formation, ou qui se suivent de près sur la même orbite, souvent après avoir été lâchés par la même fusée), c'est-à-dire ceux qui restent à moins de 100 km l'un de l'autre pendant tout un tour.

### Validation contre SOCRATES

[SOCRATES](https://celestrak.org/SOCRATES/) est le service de CelesTrak qui fait ce calcul entre les satellites actifs et tous les objets suivis. Comparaison sur les 24 heures du 24 décembre 2026, sous 5 km (sa limite), sans les Starlink entre eux ni les satellites qui voyagent ensemble :

| | Test 1 : mêmes orbites | Test 2 : nos orbites sont plus récentes de 8 h (médiane) |
| --- | --- | --- |
| Ce qu'il mesure | Notre calcul | L'effet de l'âge des orbites |
| Passages de SOCRATES | 1 453 | 10 517 |
| Trouvés | 1 453 (100 %) | 8 436 (80 %) |
| Ratés | 0 | 2 081 |
| En trop | 0 | 2 812 |
| Écart de distance, médiane | 0,4 m | 288 m |
| Écart de distance, 95 % sous | 4,7 m | 2 240 m |
| Écart de distance, maximum | 108 m | 5 683 m |
| Annoncés sous 1 km, et encore sous 1 km chez nous | 62 sur 62 | 215 sur 470 |

Le calcul est donc juste, mais ses données ne le sont qu'à peu près : avec des orbites plus fraîches de quelques heures, plus de la moitié des passages annoncés sous 1 km n'y sont plus. Dans le test 1, 7 passages sur 1 453 ont plus de 10 m d'écart ; la cause n'est pas établie.

Pour refaire la comparaison : `python3 -m outils.valider` (le mode d'emploi est en haut du fichier). Il faut des orbites et un fichier SOCRATES du même jour.

## Décollages

Une ligne sur le globe annonce le prochain tir. Elle ouvre sa fiche : fusée, mission, base, statut, bouton calendrier. La liste montre les tirs à venir, ceux des dernières 48 heures et les satellites arrivés depuis moins de 24 heures, entourés d'un cercle sur le globe.

**Un tir est souvent reporté.** Voici ce que le site a le droit d'écrire :

| Situation | Ce que le site écrit |
| --- | --- |
| La source confirme la date (statut « Go ») | « Confirmé », et toujours « décollage prévu » |
| La date est annoncée sans être confirmée | « À confirmer » |
| L'heure exacte n'est pas connue | La date seule, sans compte à rebours |
| L'heure est passée, sans nouvelles | « En attente » |
| La date a bougé depuis notre dernier relevé | « Reporté : il était prévu… » |
| Le tir a disparu de la source | « Plus annoncé ». La source n'a pas de statut « annulé » : on ne devine pas. |
| Le tir a échoué | « Raté », et pas d'animation |
| La base n'est pas dans Orbitarium | « Base inconnue », avec le nom et la place donnés par la source |

**L'animation** dure 10 secondes. Elle part seule à l'heure prévue si rien n'est ouvert : ni fiche, ni recherche, ni autre onglet. On peut la passer, ou la revoir. C'est une illustration : la vraie trajectoire n'est pas publique, et à cette heure-là personne ne sait encore si la fusée est partie. L'écran le dit. Si l'appareil demande moins de mouvement, elle ne part jamais seule.

**Mise à jour.** Un ordinateur de GitHub regarde toutes les demi-heures s'il faut redemander la liste : elle a plus de 2 h 30, ou un tir est prévu dans l'heure ou a eu lieu depuis moins de 3 heures. Chaque relevé fait 2 demandes, 5 au plus, pour une limite de 15 par heure. GitHub lance souvent ses tâches en retard, donc chaque fiche donne l'heure du relevé, et prévient au-delà de 6 heures.

**Lien avec les bases.** On prend la base la plus proche du pas de tir, à moins de 60 km (250 km pour une base en mer). Vérifié sur 80 tirs passés, le 26 décembre 2026 : 72 donnent la même base que GCAT, 6 n'étaient pas encore dans GCAT, et les 2 autres sont des tirs sur lesquels les sources ne sont pas d'accord.

**Nouveaux satellites.** CelesTrak ne donne pas leur date d'arrivée. On garde donc les numéros déjà vus. Au premier relevé, aucun n'est annoncé comme nouveau.

## Mode ciel

Dans « Mon ciel », le bouton « Ouvrir le Mode ciel » remplit l'écran : on lève le téléphone, et l'horizon, les étoiles, la Lune, les planètes et les satellites s'affichent dans leur direction.

- **Par défaut**, seulement les satellites visibles à l'œil nu et les deux stations. « Les autres » ajoute tous les satellites actifs, en petits points.
- **Viser** un satellite affiche son nom. **Appuyer** dessus ouvre sa fiche.
- **Guide-moi** choisit le prochain passage visible qui monte à 30° ou plus (ou celui d'une station) : une flèche, un geste à faire et un compte à rebours. S'il n'y en a pas, il prend le premier venu.
- **Calibrer** : on cache la Lune, une planète ou une étoile derrière le milieu de l'écran, on touche son nom, on fait glisser le ciel si besoin. La correction est gardée jusqu'à la fermeture de la page. Jamais le Soleil : il n'est pas dans la liste, et un avertissement s'affiche quand on s'en approche à moins de 25°.
- **Caméra**, en option : son image passe derrière les points, avec un réglage de l'angle de vue. Rien n'est enregistré ni envoyé.

Comment ça marche :

- **Orientation** : les trois angles du téléphone sont transformés en quaternion, sinon ils sautent quand il est vertical.
- **Boussole et gyroscope** : quand la caméra vise au-dessus de l'horizon, la boussole de l'iPhone peut donner la direction opposée. Le site la lit donc seulement quand on tient le téléphone comme pour lire. Quand on le lève, le gyroscope prend le relais. Après un calibrage, la boussole n'est plus écoutée.
- **Nord** : la boussole montre le nord magnétique. Le modèle WMM2025 donne la correction (environ +2° à Paris), calculée dans le téléphone. Il est valable jusqu'à fin 2029.
- **Fluidité** : le fil de calcul donne deux directions par satellite, à 2 secondes d'écart. L'écran dessine tout ce qu'il y a entre les deux.
- **Capteurs et caméra** : allumés après un appui sur un bouton, coupés dès qu'on quitte l'écran ou l'appli.

| Vérifié sur ordinateur, avec un faux téléphone | Résultat |
| --- | --- |
| Nord magnétique, contre les 12 valeurs de contrôle de la NOAA | identique, au dernier chiffre près |
| Étoiles, planètes et Soleil, contre la bibliothèque astropy | moins de 0,1° |
| Lune, contre astropy | moins de 0,5° |
| Direction des satellites, contre la carte du ciel du site | moins de 0,01° |
| Retard de l'affichage | 6 à 53 millisecondes, soit environ un demi-degré |
| Tremblement de la main (9 fois par seconde) | réduit à 22 % |
| Images par seconde, simulateur d'iPhone sur un Mac | 60. Avec une fausse caméra : 58 à 59. Depuis l'icône de l'écran d'accueil, juste après l'ouverture : 54 à 57 |

Essai sur 5 repères avec un **faux** téléphone, dont la boussole se trompe exprès de 8° et dont le gyroscope est parfait : l'écart moyen dans le ciel est de 6,5° avant calibrage (Saturne, Véga, Capella, Altaïr, Aldébaran), et de 0,3° après un calibrage sur Saturne (Véga, Capella, Altaïr, Aldébaran, Deneb). Cela montre que les calculs et l'outil de mesure sont justes. Un vrai téléphone fera moins bien.

**Erreur sur un vrai iPhone, avec 5 repères : pas encore mesurée.** Pour la mesurer : toucher « Erreur probable » en haut de l'écran, viser 5 astres, puis « Copier ».

L'erreur affichée n'est pas une garantie. Sans calibrage, c'est celle qu'annonce le téléphone. Après un calibrage, l'écran écrit « au moins ± 3° », plus 1° toutes les 5 minutes : ces deux nombres sont choisis avec prudence, ils n'ont pas été mesurés.

## Sources et licences

| Source | Ce qu'on y prend | Droits |
| --- | --- | --- |
| [CelesTrak](https://celestrak.org) | Orbites, dates de lancement et de retombée, état actif ou non | Données « freely available to all users », sans licence nommée. Son [règlement](https://celestrak.org/usage-policy.php) demande de ne télécharger chaque fichier qu'une fois par mise à jour. |
| [GCAT](https://planet4589.org/space/gcat), Jonathan McDowell | Rôles, fusées, bases, missions, propriétaires, histoire | CC-BY 4.0. Citation demandée : « data from GCAT (J. McDowell, planet4589.org/space/gcat) ». Textes traduits et bases regroupées ici. |
| [Launch Library 2](https://thespacedevs.com/llapi), The Space Devs | Prochains décollages et derniers tirs | [Conditions](https://github.com/TheSpaceDevs/Tutorials/blob/main/faqs/faq_TSD.md#terms-of-use) : utilisation libre, exactitude non garantie, citation appréciée. 15 demandes par heure. Leurs photos ont d'autres droits : on n'en prend aucune. |
| [SOCRATES](https://celestrak.org/SOCRATES/), CelesTrak | Rien sur le site : sert à vérifier nos passages rapprochés | Même règlement que CelesTrak |
| NASA Blue Marble et Black Marble | Images de la Terre | Utilisation libre, source citée |
| [WMM2025](https://www.ncei.noaa.gov/products/world-magnetic-model), NOAA et British Geological Survey | Écart entre le nord magnétique et le vrai nord | Domaine public |
| [Catalogue Hipparcos](https://www.cosmos.esa.int/web/hipparcos) (ESA) | Place et éclat de 288 étoiles brillantes | Source citée |
| [Orbites simplifiées des planètes](https://ssd.jpl.nasa.gov/planets/approx_pos.html) (NASA, JPL) | Place de Mercure, Vénus, Mars, Jupiter et Saturne, de 1800 à 2050 | Source citée |
| [three.js](https://threejs.org) et [satellite.js](https://github.com/shashwatak/satellite-js) | Dessin 3D et mécanique orbitale | MIT, copiés dans `web/vendor` |

Le site lit uniquement ses propres fichiers : les visiteurs ne contactent jamais CelesTrak, GCAT ni Launch Library 2.

## Ce qui manque dans les données (relevé du 23 décembre 2026)

- 71 728 objets catalogués depuis 1957. 35 400 tournent encore autour de la Terre, dont 3 165 sans position dans les listes utilisées.
- 20 satellites actifs n'ont de rôle dans aucune des deux sources. Ils sont affichés « Inconnu ».
- Modèle absent pour 206 satellites actifs, inscription à l'ONU absente pour 6 823.
- Les deux sources donnent une date de lancement différente pour 785 objets, surtout ceux lâchés depuis la Station spatiale. La fiche le signale et affiche la date de GCAT.
- 224 objets n'ont pas d'orbite connue et n'apparaissent pas dans la frise.

## Limites

- **Positions en direct** : elles s'écartent de la réalité de quelques kilomètres, plus si les orbites datent. Au-delà de trois jours, le site prévient.
- **Passé** : dates, altitude et inclinaison viennent de GCAT, mais la place sur l'orbite est tirée au sort. L'écran l'écrit.
- **Passages rapprochés** : satellites actifs entre eux seulement, sans les débris. Plus le passage est loin dans le temps, moins la distance est sûre.
- **Décollages** : l'information vient d'une seule source, avec un retard possible de quelques heures. Un événement ajouté au calendrier ne bouge pas si le tir est reporté : la fiche et l'événement le disent.
- **Passages visibles** : pour les objets que CelesTrak classe comme brillants. La météo et les immeubles ne comptent pas.
- **Mode ciel** : une boussole de téléphone peut se tromper de 10° ou plus, surtout près du métal. Le calibrage corrige une grande partie de cette erreur, pas toute. L'angle de vue de la caméra (67° au départ) est une valeur courante, à ajuster : le navigateur ne donne pas la vraie.
- **Position de l'utilisateur** : gardée dans le navigateur, jamais envoyée. Une règle de sécurité de la page (`connect-src 'self'`) empêche tout envoi vers un autre site.
- **Géolocalisation** : les navigateurs ne l'autorisent que sur une adresse en `https` ou sur `localhost`.

## Mise en ligne

`.github/workflows/mettre-a-jour.yml` se réveille toutes les demi-heures et publie sur GitHub Pages, gratuit pour un dépôt public, seulement quand la liste des décollages doit être relue. Les orbites sont redemandées à CelesTrak deux fois par jour au plus, et les passages rapprochés recalculés une fois par jour. Il publie aussi à chaque modification envoyée sur `main`. GitHub coupe ces tâches automatiques après 60 jours sans activité dans le dépôt : il suffit alors de les réactiver dans l'onglet Actions.
