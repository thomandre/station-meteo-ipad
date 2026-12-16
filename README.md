# Météo maison : écran mural sur iPad mini 2

Une page web plein écran, pensée pour être lue de loin, qui affiche :

- les **températures min/max d'aujourd'hui et de demain**, en grand ;
- **s'il va pleuvoir** : « ☔ Pluie probable de 14h à 18h · 3,2 mm » ou « Pas de pluie prévue » ;
- une courbe des températures et du risque de pluie sur les 24 prochaines heures ;
- les 7 jours suivants (à partir d’après-demain) ;
- le **saint du jour**, « 🎉 Bonne fête Alice ! » et les **anniversaires de la famille** à venir.

Les données viennent d'[Open-Meteo](https://open-meteo.com) (gratuit, sans compte ni clé, modèles de Météo-France inclus).
Le code est volontairement simple (HTML, CSS et JavaScript, sans dépendance) pour tourner sur Safari iOS 12.

## Rendus 3D

Rendus photoréalistes (Blender / Cycles), avec le cadre modélisé aux cotes exactes et la vraie interface à l'écran :

| Salon, lumière du jour | Détail : bouton home et câble |
|---|---|
| ![Jour](apercus/3d/rendu-jour.jpg) | ![Détail](apercus/3d/rendu-detail.jpg) |
| **Le soir** | **Entrée, cadre noir, jour d'anniversaire** |
| ![Soir](apercus/3d/rendu-soir.jpg) | ![Entrée](apercus/3d/rendu-entree.jpg) |

Pour les refaire : `Blender -b -P apercus/3d/rendu.py -- jour` (ou `detail`, `soir`, `entree`).
Les textures d'écran `apercus/3d/ecran-*.png` sont des captures de la page via `apercus/demo.html`.

## Décors selon le temps

Selon le temps qu'il fait à l'heure en cours, l'écran prend un décor **fixe** (aucune animation, pour ménager le vieil iPad) :

| Neige | Pluie | Grand ciel bleu |
|---|---|---|
| ![Neige](apercus/images/ecran-neige.png) | ![Pluie](apercus/images/ecran-pluie.png) | ![Soleil](apercus/images/ecran-soleil.png) |
| **Verglas** | **Orage** | **Brouillard** |
| ![Verglas](apercus/images/ecran-verglas.png) | ![Orage](apercus/images/ecran-orage.png) | ![Brouillard](apercus/images/ecran-brouillard.png) |
| **Nuit étoilée** (vraie phase de la lune) | **Heure dorée** (lever / coucher) | **Arc-en-ciel** (soleil après une averse) |
| ![Nuit](apercus/images/ecran-nuit.png) | ![Heure dorée](apercus/images/ecran-dore.png) | ![Arc-en-ciel](apercus/images/ecran-arc.png) |
| **Grand vent** (se superpose aux autres) | **Anniversaire** (confettis) | |
| ![Vent](apercus/images/ecran-vent.png) | ![Anniversaire](apercus/images/ecran-anniversaire.png) | |

Les cartes Aujourd'hui / Demain affichent aussi « 🧊 Risque de verglas » et « ⚡ Orages » quand c'est prévu.

Par grand vent, une **bourrasque animée** (feuilles qui traversent l'écran en tournoyant) passe toutes les 1 à 2 minutes pendant quelques secondes, puis tout s'arrête : l'iPad ne travaille que brièvement. Les animations se coupent dans les réglages ⚙︎ (« Animations : désactivées »).

**Mode allégé automatique** : pendant la première bourrasque, la page mesure sa fluidité. Si l'iPad décroche (moins de ~40 images/s ou des à-coups), elle passe d'elle-même en version allégée : bourrasques à 3 feuilles sans flou ni ombre, gouttes de pluie sans effet loupe, blocs sans verre dépoli. Le réglage ⚙︎ « Effets : Auto / Complets / Allégés » permet de forcer un mode ou de relancer la mesure (Auto).

La lune de la nuit étoilée suit la vraie phase du jour ; pour en voir une autre : `&effet=nuit&lune=0.5` (fraction du cycle : 0 nouvelle lune, 0.25 premier quartier, 0.5 pleine lune, 0.75 dernier quartier) ou `&lune=10` (âge en jours).

![Phases de la lune](apercus/images/phases-lune.png)

Pour **simuler une autre heure** : `&heure=21` (ou `&heure=7:30`) affiche l'écran d'aujourd'hui à cette heure-là, `&plus=30` avance de 30 heures (jusqu'à ~8 jours). Tout suit (cartes, graphique, jour/nuit, décors, lune, saint, anniversaires) et un badge « ⏩ Simulation » s'affiche.

Pour voir un décor sans attendre la météo, ajouter à l'adresse `&effet=` suivi de `neige`, `pluie`, `soleil`, `verglas`, `orage`, `brouillard`, `nuit`, `dore`, `arc` ou `vent`.

## Aperçus au mur (simulation 2D)

Simulations à l'échelle réelle (cadre imprimé aux cotes du fichier OpenSCAD, interrupteur standard de 80 mm), avec la vraie interface :

| Cuisine, cadre blanc | Entrée, cadre noir |
|---|---|
| ![Cuisine](apercus/images/cuisine.png) | ![Entrée](apercus/images/entree.png) |
| **Le soir** | **Jour d'anniversaire** |
| ![Le soir](apercus/images/soir.png) | ![Anniversaire](apercus/images/anniversaire.png) |

Pour régénérer les images : `apercus/scene.html?scene=cuisine` (ou `entree`, `soir`, `anniversaire`), servi par le serveur local.

## Réglages (roue ⚙︎ en haut à droite)

- **Ville** : par exemple « Nantes ». Ce réglage passe avant celui de l'adresse.
- **Fêtes du jour** : afficher le saint du jour tous les jours, seulement « Bonne fête » pour les prénoms de la famille, ou rien.
- **Anniversaires** : prénom, jour, mois et, si on veut, année de naissance pour afficher l'âge. Le jour J, un bandeau « Joyeux anniversaire » s'affiche. Sinon, l'en-tête montre ceux des 30 prochains jours.

- **Copier / coller la liste** : « Copier la liste » copie tous les anniversaires en texte (une ligne par personne, `Léa 18/12/2014` ou `Mamie 05/03`) ; « Coller une liste » ajoute ceux d'une liste collée (sans doublons). Pratique pour préparer la liste sur un ordinateur et l'envoyer à l'iPad par message.

Ces réglages sont enregistrés **uniquement sur l'iPad**, dans la mémoire de Safari. Ils ne sont pas dans le dépôt GitHub, qui est public.
Effacer les données de Safari les supprime.

On peut aussi choisir le lieu dans l'adresse : `?ville=Nantes` ou `?lat=47.218&lon=-1.553&nom=Maison`.

## Mettre la page en ligne

**En service** : https://thomandre.github.io/station-meteo-ipad/ (GitHub Pages, branche `main`).
Chaque `git push` met le site à jour en une minute environ.

**Option 2, un ordinateur ou un Raspberry Pi de la maison**
`python3 -m http.server 8000` dans ce dossier, puis ouvrir `http://<ip-de-la-machine>:8000/?ville=Nantes` sur l'iPad.

## Bloquer l'iPad sur l'écran météo (iOS 12)

**1. Installer la page en « app »**
Ouvrir l'adresse dans Safari, puis *Partager (carré avec flèche) → Sur l'écran d'accueil → Ajouter*.
Lancer ensuite la page depuis cette icône : elle s'ouvre en plein écran, sans barre Safari.
Faire les réglages (ville, anniversaires) depuis cette icône, car Safari et l'icône n'ont pas la même mémoire.

**2. Empêcher la mise en veille**
*Réglages → Luminosité et affichage → Verrouillage automatique → Jamais*.

**3. Activer l'Accès guidé (le vrai « mode kiosque »)**
1. *Réglages → Général → Accessibilité → Accès guidé* : activer.
2. *Réglages des codes → Définir le code d'Accès guidé* : choisir un code à 6 chiffres et le noter.
3. *Limites de temps* : rien. *Raccourci d'accessibilité* : vérifier que « Accès guidé » est coché.
4. Ouvrir l'app Météo depuis l'écran d'accueil, puis **triple-cliquer sur le bouton home**.
5. Toucher *Options* en bas à gauche :
   - **Boutons Veille/Verrouillage** : désactivé (empêche d'éteindre l'écran) ;
   - **Boutons de volume** : désactivé ;
   - **Mouvement** : désactivé (bloque l'écran dans son orientation actuelle, à faire en paysage) ;
   - **Clavier** : activé (nécessaire pour les réglages) ;
   - **Toucher** : activé pour garder la roue ⚙︎, ou désactivé pour un écran purement décoratif ;
   - **Limite de temps** : désactivé.
6. Toucher *Commencer*.

Pour sortir de l'Accès guidé : triple-clic sur le bouton home, puis le code.
Les notifications sont masquées tant que l'Accès guidé est actif.

**4. Petits réglages en plus**
- *Réglages → Général → Accessibilité → Adaptation de l'affichage → Luminosité automatique* : activé, pour que l'écran baisse dans une pièce sombre.
- *Réglages → Ne pas déranger* : activé, au cas où l'iPad sort de l'Accès guidé.
- Supprimer ou désactiver les comptes inutiles (iCloud, mail) pour éviter les demandes de mot de passe.
- Après une **coupure de courant** ou un redémarrage, l'Accès guidé n'est pas relancé : ouvrir l'app Météo et refaire un triple-clic.

La page se met à jour toute seule : la météo toutes les 15 minutes, et une **nouvelle version de l'application** est détectée et chargée automatiquement dans les 20 minutes qui suivent sa publication (plus un rechargement complet toutes les 6 heures).
Un bouton « Recharger la page » est aussi disponible dans les réglages ⚙︎.
Si le Wi-Fi tombe, elle garde les dernières données et l'affiche en orange en haut à droite.
Toucher l'heure de mise à jour force l'actualisation.

## Le cadre mural (impression 3D)

Le fichier `cadre/cadre-ipad-mini-2.scad` est un modèle paramétrique pour [OpenSCAD](https://openscad.org) (gratuit).

- Il comprend deux pièces : une **façade**, imprimée face contre le plateau, sans support, et une **plaque arrière** avec deux trous en serrure pour l'accrocher au mur (vis espacées de 120 mm).
- L'assemblage se fait avec 6 vis M3 autotaraudeuses d'environ 12 mm.
- Encombrement : environ 215 × 150 mm, ce qui passe sur un plateau de 220 × 220 mm.
- Le côté droit laisse le bouton home accessible et a une fente pour le câble Lightning. Un **câble coudé à 90°** est fortement conseillé.
- Avant d'imprimer, mesurer l'iPad au pied à coulisse et ajuster `ipad_l`, `ipad_h`, `ipad_e` et `jeu` en haut du fichier. Un essai en couche fine de la façade seule (en réduisant `face`) permet de vérifier l'ajustement à moindre coût.

Pour l'utiliser : ouvrir le fichier dans OpenSCAD, choisir `piece = "facade"` ou `"dos"`, faire le rendu (F6), puis *Exporter en STL*.

## Alimentation et batterie

Un iPad de 2013 branché en permanence peut voir sa batterie **gonfler** au bout de quelques mois.
Pour limiter le risque, brancher le chargeur sur une **prise programmable** (mécanique ou connectée), par exemple 2 h de charge toutes les 6 h, pour que la batterie fasse des cycles.
Vérifier de temps en temps que l'écran ne se soulève pas.
