# Orbitarium

Un globe 3D des satellites connus et de leur histoire, fait pour le téléphone. Gratuit, sans compte, sans publicité.

**En ligne : https://louis75aubin-prog.github.io/orbitarium/**

## Ce qu'on peut faire

| Onglet | Contenu |
| --- | --- |
| En direct | 16 978 satellites actifs à leur vraie place, une couleur par rôle, recherche, filtres. Toucher un point ouvre sa fiche et trace son orbite. Satellites éteints, étages et débris en option. |
| Bases | 45 lieux de lancement. Toucher une base montre ses tirs, ses fusées et ce qui tourne encore. |
| Histoire | La frise de 1957 à aujourd'hui. Les bases s'allument à chaque tir, en rouge s'il est raté. |
| Mon ciel | Les satellites au-dessus de toi et les passages visibles des 48 prochaines heures (72 heures pour un satellite choisi). Un bouton ajoute le prochain passage de la Station spatiale à ton calendrier, avec une alerte 10 minutes avant ; une cloche fait pareil pour les autres. |

## Le lancer chez soi

Il faut Python 3 et rien d'autre.

```bash
python3 -m outils.telecharger   # récupère les catalogues (environ 60 Mo), sans redemander ce qui est récent
python3 -m outils.construire    # fabrique web/donnees en 5 secondes
python3 -m outils.servir        # ouvre http://localhost:8137
```

Tests : `python3 -m unittest` et `node --test tests/calcul.test.mjs`. Aucun test ne contacte les serveurs des catalogues.
Ajouter `?mesure` à l'adresse affiche les images par seconde, le temps de calcul, la plus longue pause et les étapes de l'ouverture.

## Comment c'est rangé

- `outils/` (Python) télécharge, croise et découpe les données. `construire.py` est le cœur.
- `web/js/calcul.js` calcule les positions dans un fil séparé, pour que l'écran ne se bloque pas.
- `web/js/globe.js` dessine avec la carte graphique. `main.js` relie le tout.
- `web/js/` contient ensuite un fichier par écran : `direct.js`, `bases.js`, `temps.js`, `ciel.js`, `fiche.js`, `recherche.js`. `rappel.js` fabrique l'événement de calendrier.
- [GLOSSAIRE.md](GLOSSAIRE.md) explique les mots techniques.

## Fluidité mesurée

Relevé le 23 décembre 2026 dans Safari, sur un iPhone 17 **simulé** sur Mac. Un vrai iPhone reste à mesurer, avec `?mesure`.

| Affichage | Points | Images par seconde |
| --- | --- | --- |
| En direct, en mouvement | 16 978 | 60 |
| Frise | 28 740 | 60 |
| Tout, débris compris, temps accéléré 60 fois | 32 268 | 61 |

Au repos, le site descend exprès vers 20 images par seconde pour économiser la batterie. Après une première visite, il s'ouvre sans connexion, avec les dernières orbites reçues. Un onglet jamais ouvert a encore besoin du réseau.

## Sources et licences

| Source | Ce qu'on y prend | Droits |
| --- | --- | --- |
| [CelesTrak](https://celestrak.org) | Orbites, dates de lancement et de retombée, état actif ou non | Données « freely available to all users », sans licence nommée. Son [règlement](https://celestrak.org/usage-policy.php) demande de ne télécharger chaque fichier qu'une fois par mise à jour. |
| [GCAT](https://planet4589.org/space/gcat), Jonathan McDowell | Rôles, fusées, bases, missions, propriétaires, histoire | CC-BY 4.0. Citation demandée : « data from GCAT (J. McDowell, planet4589.org/space/gcat) ». Textes traduits et bases regroupées ici. |
| NASA Blue Marble et Black Marble | Images de la Terre | Utilisation libre, source citée |
| [three.js](https://threejs.org) et [satellite.js](https://github.com/shashwatak/satellite-js) | Dessin 3D et mécanique orbitale | MIT, copiés dans `web/vendor` |

Le site lit uniquement ses propres fichiers : les visiteurs ne contactent jamais CelesTrak ni GCAT.

## Ce qui manque dans les données (relevé du 23 décembre 2026)

- 71 728 objets catalogués depuis 1957. 35 400 tournent encore autour de la Terre, dont 3 165 sans position dans les listes utilisées.
- 20 satellites actifs n'ont de rôle dans aucune des deux sources. Ils sont affichés « Inconnu ».
- Modèle absent pour 206 satellites actifs, inscription à l'ONU absente pour 6 823.
- Les deux sources donnent une date de lancement différente pour 785 objets, surtout ceux lâchés depuis la Station spatiale. La fiche le signale et affiche la date de GCAT.
- 224 objets n'ont pas d'orbite connue et n'apparaissent pas dans la frise.

## Limites

- **Positions en direct** : elles s'écartent de la réalité de quelques kilomètres, plus si les orbites datent. Au-delà de trois jours, le site prévient.
- **Passé** : dates, altitude et inclinaison viennent de GCAT, mais la place sur l'orbite est tirée au sort. L'écran l'écrit.
- **Passages visibles** : pour les objets que CelesTrak classe comme brillants. La météo et les immeubles ne comptent pas.
- **Position de l'utilisateur** : gardée dans le navigateur, jamais envoyée. Une règle de sécurité de la page (`connect-src 'self'`) empêche tout envoi vers un autre site.
- **Géolocalisation** : les navigateurs ne l'autorisent que sur une adresse en `https` ou sur `localhost`.

## Mise en ligne

`.github/workflows/mettre-a-jour.yml` refait les données deux fois par jour et publie sur GitHub Pages, gratuit pour un dépôt public. Il publie aussi à chaque modification envoyée sur `main`. GitHub coupe ces tâches automatiques après 60 jours sans activité dans le dépôt : il suffit alors de les réactiver dans l'onglet Actions.
