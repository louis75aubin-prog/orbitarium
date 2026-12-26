# Glossaire

Chaque mot : une phrase simple, où le voir dans le code, une question piège et sa réponse.

## Les satellites

**Orbite** : le chemin d'un objet qui tombe en permanence autour de la Terre sans la toucher.
Code : `orbite` dans `web/js/calcul.js`.
Piège : pourquoi un satellite n'a-t-il pas besoin de moteur pour avancer ? Il n'y a presque pas d'air pour le freiner, il garde donc sa vitesse.

**SGP4** : la formule qui donne la position d'un satellite à partir de ses éléments d'orbite, en tenant compte de l'air et de la forme de la Terre.
Code : `position` dans `web/js/calcul.js`.
Piège : est-ce exact au mètre ? Non, à quelques kilomètres près, et l'erreur grandit chaque jour.

**Éléments d'orbite** : sept nombres qui décrivent une orbite à une date donnée.
Code : `orbite_gp` dans `outils/construire.py`.
Piège : pourquoi faut-il les retélécharger ? L'air et les moteurs changent les orbites, les vieux nombres deviennent faux.

**Inclinaison** : l'angle entre l'orbite et l'équateur.
Code : `fiche` dans `outils/construire.py`.
Piège : un satellite incliné à 51,6° peut-il passer au-dessus du pôle ? Non, il ne monte jamais plus haut que 51,6° de latitude.

**Périgée et apogée** : le point le plus bas et le point le plus haut d'une orbite.
Code : `ajouterPasse` dans `web/js/globe.js`.
Piège : où le satellite va-t-il le plus vite ? Au périgée, quand il est le plus près.

**Géostationnaire** : à 35 786 km, un tour dure un jour, donc le satellite semble immobile dans le ciel.
Code : `typeOrbite` dans `web/js/donnees.js`.
Piège : peut-on en placer un au-dessus de Paris ? Non, seulement au-dessus de l'équateur.

**Numéro de catalogue** : le numéro unique donné à chaque objet suivi (25544 pour la Station spatiale).
Code : `chercher` dans `web/js/recherche.js`.
Piège : pourquoi certains ont-ils six chiffres ? Les numéros à cinq chiffres ont été épuisés en juillet 2026.

## Les données

**Croiser deux sources** : relier les lignes de deux catalogues qui parlent du même objet, ici grâce au numéro.
Code : `construire` dans `outils/construire.py`.
Piège : que faire quand elles se contredisent ? Le dire, au lieu de choisir en cachette.

**Rôle inconnu** : aucune source ne dit à quoi sert le satellite.
Code : `lire_role` dans `outils/roles.py`.
Piège : pourquoi ne pas deviner d'après le nom ? Une supposition affichée comme un fait serait une invention.

**Cache** : une copie gardée pour ne pas redemander la même chose.
Code : `telecharger` dans `outils/telecharger.py` et `cacheDabord` dans `web/sw.js`.
Piège : comment le navigateur sait-il qu'une copie est périmée ? L'adresse du fichier contient sa date de fabrication, elle change à chaque mise à jour.

## L'affichage

**Fil de calcul (worker)** : un deuxième travailleur du navigateur, qui calcule pendant que le premier dessine.
Code : `calculer` dans `web/js/donnees.js`.
Piège : que se passerait-il sans lui ? L'écran se figerait un court instant à chaque calcul.

**Shader** : un petit programme exécuté par la carte graphique, pour tous les points en même temps.
Code : `DIRECT_V` dans `web/js/globe.js`.
Piège : pourquoi est-ce si rapide ? La carte graphique traite des centaines de points en parallèle, le processeur presque un par un.

**Image clé** : les vraies positions calculées une fois par minute ; le reste est dessiné entre deux.
Code : `imageCle` dans `web/js/calcul.js`.
Piège : ne perd-on pas en précision ? Moins de 100 mètres, invisible à cette échelle.

**Courbe d'Hermite** : une courbe qui passe par deux points en respectant la vitesse à chaque bout.
Code : `place` dans `web/js/globe.js`.
Piège : pourquoi pas une ligne droite ? Le satellite couperait le virage et avancerait par à-coups.

**Temps sidéral** : l'angle dont la Terre a tourné par rapport aux étoiles.
Code : `sideral` dans `web/js/globe.js`.
Piège : la Terre fait-elle un tour en 24 heures ? Par rapport aux étoiles, en 23 h 56 min.

**Équation de Kepler** : la formule qui dit où en est un objet sur son ellipse à un moment donné.
Code : `placePasse` dans `web/js/globe.js`.
Piège : pourquoi la résoudre par essais successifs ? On ne sait pas isoler l'inconnue, alors on s'en approche en six étapes.

**Événement (« resize »)** : un signal du navigateur, ici « la taille de l'écran a changé », par exemple quand on tourne ou qu'on plie le téléphone. Un téléphone pliant l'envoie plusieurs fois de suite, avec des tailles de passage.
Code : `poser` dans `web/js/feuille.js`, `recadreur` dans `web/js/outils.js`.
Piège : pourquoi mesurer l'écran au lieu de demander « es-tu couché ? » ? Au moment du signal, l'iPhone répond parfois encore l'ancienne position, et le globe se plaçait mal.

**Transition entre deux sites** : le globe zoome sur l'Europe, sa dernière image reste affichée pendant que l'autre site s'ouvre dessous au même cadrage, puis elle s'efface.
Code : `photographier` dans `web/js/passage.js`, `cadre` dans `web/js/passage.js`.
Piège : est-ce une seule page ? Non, le navigateur change vraiment de page. L'image cache le moment où il n'y a rien à voir.

**Service worker** : un petit programme que le navigateur garde, et qui répond à la place du réseau avec les fichiers mis en mémoire.
Code : `reseauDabord` dans `web/sw.js`, `preparer` dans `web/sw.js`.
Piège : le site peut-il rester bloqué sur une vieille version ? Non, il redemande au réseau, sauf si les fichiers ont été vérifiés il y a moins de 9 minutes.

**Portée d'une appli installée (scope)** : les adresses qui restent dans l'appli ; toutes les autres ouvrent une fenêtre de Safari par-dessus.
Code : `joignable` dans `web/js/passage.js` évite cette fenêtre quand le réseau est coupé ; la portée elle-même est écrite dans le manifeste.
Piège : pourquoi écrire « ../ » et pas « ./ » ? Avec « ./ », seul Orbitarium serait dans l'appli, et toucher « Mer » en sortirait.

## Le ciel

**Passage visible** : un satellite à plus de 10° de hauteur, la nuit chez toi, et encore éclairé par le Soleil.
Code : `passages` dans `web/js/calcul.js`.
Piège : pourquoi presque jamais à minuit en hiver ? La Terre cache alors le Soleil aux satellites bas.

**Azimut et hauteur** : la direction à regarder (nord, est...) et l'angle au-dessus de l'horizon.
Code : `regard` dans `web/js/calcul.js`.
Piège : que veut dire une hauteur de 90° ? Juste au-dessus de ta tête.

**Fichier .ics** : un petit texte que tous les calendriers savent lire, avec un début, une fin et une alerte.
Code : `evenement` dans `web/js/rappel.js`.
Piège : pourquoi pas une vraie notification du site ? Il faudrait un serveur pour l'envoyer. Ici, c'est ton calendrier qui sonne, et ton lieu n'est pas écrit dans l'événement.

**Heure UTC** : l'heure commune à toute la planète, sans fuseau ni heure d'été.
Code : `heureUtc` dans `web/js/rappel.js`.
Piège : pourquoi le fichier dit 05:41 quand le passage est à 06:41 ? En hiver, la France a une heure d'avance sur UTC. Le calendrier fait la conversion.

**Quaternion** : quatre nombres qui décrivent comment un objet est tourné, sans jamais sauter.
Code : `quaternion` dans `web/js/visee.js`.
Piège : pourquoi ne pas garder les trois angles du téléphone ? Quand il est vertical, deux des trois angles tournent autour du même axe : ils sautent alors qu'on a à peine bougé.

**Déclinaison magnétique** : l'angle entre le nord de la boussole et le vrai nord.
Code : `declinaison` dans `web/js/magnetisme.js`.
Piège : est-ce le même angle partout ? Non : environ 2° à Paris, plus de 20° à certains endroits, et il change un peu chaque année.

**Gyroscope** : le capteur qui sent les rotations. Il est rapide et précis, mais il ne sait pas où est le nord.
Code : `creerVisee` dans `web/js/visee.js`.
Piège : pourquoi garder la boussole, alors ? Elle donne le nord au départ. Le gyroscope suit ensuite les mouvements.

**Boussole inversée** : au-dessus de l'horizon, le haut du téléphone part derrière toi, et le cap peut donner la direction opposée.
Code : `capDuTelephone` dans `web/js/visee.js`.
Piège : comment l'éviter ? On ne lit la boussole que si le haut du téléphone et sa caméra regardent du même côté.

**Lissage** : effacer les petits tremblements en faisant une moyenne avec les instants d'avant.
Code : `melanger` dans `web/js/visee.js`.
Piège : pourquoi ne pas lisser très fort ? L'image serait en retard. On lisse donc beaucoup à l'arrêt, et peu quand le téléphone tourne vite.

**Repère** : un point dont on connaît la vraie place, ici la Lune ou une étoile, pour mesurer l'erreur.
Code : `erreur` dans `web/js/visee.js`.
Piège : 10° d'erreur de direction font-ils toujours 10° dans le ciel ? Non : à 60° de hauteur, ça ne fait plus que 5°, car les directions se resserrent vers le haut.

**Projection** : passer d'une direction dans le ciel à un point de l'écran.
Code : `projeter` dans `web/js/visee.js`.
Piège : que fait-on d'une étoile qui est derrière toi ? Le calcul la placerait à l'envers sur l'écran. On ne la dessine pas.

**Angle de vue** : la largeur de monde qui tient dans une image, en degrés.
Code : `focaleImage` dans `web/js/camera.js`.
Piège : pourquoi un réglage à la main ? Le navigateur ne dit pas l'angle de la caméra. S'il est faux, seuls les points du milieu sont bien placés.

**Calibrage** : poser le nom d'un astre sur le vrai astre, pour corriger l'erreur de la boussole.
Code : `glisser` dans `web/js/visee.js`.
Piège : pourquoi ne plus écouter la boussole après ? Elle continuerait à se tromper et déplacerait un ciel qu'on vient de bien poser.

**Magnitude** : l'éclat d'une étoile. Plus le nombre est petit, plus elle brille.
Code : `ETOILES` dans `web/js/etoiles.js`.
Piège : une magnitude peut-elle être négative ? Oui : Sirius, la plus brillante de la nuit, est à -1,4.

**Orbites simplifiées des planètes** : six nombres par planète, qui changent lentement, au lieu d'un calcul complet.
Code : `vecteurs` dans `web/js/astres.js`.
Piège : pourquoi calculer aussi l'orbite de la Terre ? On regarde les planètes depuis la Terre, donc il faut soustraire sa place.

**Interpolation** : deviner les positions entre deux instants calculés.
Code : `entre` dans `web/js/scene.js`.
Piège : pourquoi ne pas tout calculer à chaque image ? Il faudrait refaire 17 000 calculs 60 fois par seconde. Ici, on en fait un toutes les 1 à 2 secondes, et l'écran complète.

## Les croisements

**Passage rapproché** : le moment où deux satellites sont le plus près l'un de l'autre, ici à moins de 1 km.
Code : `chercher` dans `outils/rapprochements.py`.
Piège : si la liste annonce 200 m, sont-ils vraiment à 200 m ? On ne sait pas. Les orbites publiques peuvent se tromper de plusieurs kilomètres, donc c'est une estimation.

**Arbre spatial (k-d tree)** : un rangement des points par zones de l'espace, pour trouver les voisins sans regarder tout le monde.
Code : `voisins` dans `outils/rapprochements.py`.
Piège : pourquoi ne pas comparer toutes les paires ? Il y en a 144 millions à chaque instant. L'arbre n'en garde que quelques dizaines de milliers.

**Pas de temps** : la durée entre deux instants calculés, ici 30 secondes.
Code : `_bloc` dans `outils/rapprochements.py`.
Piège : en 30 secondes, deux satellites face à face se rapprochent de 450 km. Pourquoi ne les rate-t-on pas ? L'arbre cherche assez loin pour attraper tous ceux qui auront le temps de se rejoindre.

**Tri en ligne droite** : pendant quelques secondes, une orbite ressemble à une ligne droite, ce qui permet de deviner la distance minimale avec une seule formule.
Code : `ligne_droite` dans `outils/rapprochements.py`.
Piège : est-ce le résultat affiché ? Non, il sert seulement à écarter les paires inutiles. La distance affichée vient de SGP4.

**Méthode de Newton** : deviner, mesurer l'erreur, corriger, recommencer. Trois ou quatre essais suffisent pour trouver l'instant exact.
Code : `au_plus_pres` dans `outils/rapprochements.py`.
Piège : comment sait-on qu'on est au plus près ? La vitesse relative est alors à angle droit avec l'écart entre les deux satellites : ils ne se rapprochent plus, et ne s'éloignent pas encore.

**Vol en formation** : des satellites qui restent voisins pendant tout leur tour, comme deux cyclistes côte à côte.
Code : `ecart_maximal` dans `outils/rapprochements.py`.
Piège : pourquoi ne pas exclure simplement les paires lentes ? Deux satellites sur des plans presque pareils se croisent lentement aussi, puis s'éloignent. C'est un vrai croisement, on le garde.

**Validation** : comparer son résultat à celui d'une source reconnue, ici SOCRATES, avant de lui faire confiance.
Code : `comparer` dans `outils/valider.py`.
Piège : pourquoi deux tests ? Avec les mêmes orbites, un écart viendrait de mon calcul. Avec des orbites de dates différentes, il vient surtout de leur âge.

## Les décollages

**Compte à rebours (T-0)** : T-0 est l'instant prévu du décollage. « 2 h 10 min » veut dire qu'il reste ce temps avant T-0.
Code : `direLigne` dans `web/js/tirs.js`.
Piège : s'il arrive à zéro, la fusée est-elle partie ? On ne sait pas. Le site écrit « en attente » jusqu'à ce que la source réponde.

**Précision d'une date** : ce que la source sait vraiment, à la seconde, au jour, ou seulement au mois.
Code : `direDate` dans `web/js/tirs.js`.
Piège : pour « février 2027 », la source envoie quand même un jour et une heure. Faut-il les afficher ? Non, ils ne servent qu'à remplir la case.

**Report** : une date annoncée qui change.
Code : `date_changee` dans `outils/decollages.py`.
Piège : si « le 14 février » devient « le 14 février à 10:30 », est-ce un report ? Non, la date est seulement devenue plus précise.

**Tir disparu** : un tir que la source n'annonce plus.
Code : `suivre` dans `outils/decollages.py`.
Piège : pourquoi ne pas écrire « annulé » ? La source ne dit jamais ce mot. Le tir est peut-être repoussé sans date, donc on écrit « plus annoncé ».

**Limite de demandes** : le nombre de questions qu'un site accepte par heure, ici 15.
Code : `utile` dans `outils/decollages.py`.
Piège : et si 1 000 personnes ouvrent Orbitarium ? Cela ne change rien : elles lisent notre copie, seul GitHub pose les questions.

**Relier par la distance** : trouver la base d'un tir avec la latitude et la longitude du pas de tir.
Code : `relier` dans `outils/decollages.py`.
Piège : pourquoi ne pas comparer les noms ? « Vandenberg SFB, CA, USA » et « Vandenberg » désignent le même endroit, mais ne s'écrivent pas pareil.

**Nouveau satellite** : un numéro qui apparaît dans CelesTrak et qu'on n'avait jamais vu.
Code : `noter` dans `outils/nouveaux.py`.
Piège : est-il arrivé dans l'espace aujourd'hui ? Pas forcément. Il faut souvent plusieurs jours après le tir pour qu'il soit catalogué.

**Cap** : la direction vers laquelle on part, en degrés : 0 pour le nord, 90 pour l'est.
Code : `plusLoin` dans `web/js/outils.js`, `capDe` dans `web/js/tirs.js`.
Piège : pourquoi la plupart des fusées partent-elles vers l'est ? La Terre tourne dans ce sens, ce qui leur donne de la vitesse gratuite.

**Empreinte (hachage)** : une courte suite de lettres calculée à partir d'un fichier. Si un seul caractère change, elle change aussi.
Code : `construire` dans `outils/construire.py`.
Piège : à quoi sert-elle ici ? Si les orbites n'ont pas changé, l'empreinte reste la même, et ton téléphone ne les télécharge pas une deuxième fois.
