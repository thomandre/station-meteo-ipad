# Météo maison : écran mural sur iPad mini 2

Une page web plein écran, pensée pour être lue de loin, qui affiche :

- les **températures min/max d'aujourd'hui et de demain**, en grand ;
- **s'il va pleuvoir** : « ☔ Pluie probable de 14h à 18h · 3,2 mm » ou « Pas de pluie prévue » ;
- une courbe des températures et du risque de pluie sur les 24 prochaines heures ;
- les prévisions sur 7 jours.

Les données viennent d'[Open-Meteo](https://open-meteo.com) (gratuit, sans compte ni clé, modèles de Météo-France inclus).
Le code est volontairement simple (HTML, CSS et JavaScript, sans dépendance) pour tourner sur Safari iOS 12.

## Choisir le lieu

Le lieu se règle dans l'adresse de la page :

- `index.html?ville=Nantes`
- `index.html?lat=47.218&lon=-1.553&nom=Maison` : coordonnées GPS exactes, plus précis qu'un nom de ville

Sans paramètre, la page affiche Paris.

## Mettre la page en ligne

**Option 1, GitHub Pages (recommandé, gratuit, rien ne tourne à la maison)**
1. Créer un dépôt GitHub et y mettre `index.html`, `style.css` et `app.js`.
2. Dans *Settings → Pages*, choisir la branche `main`.
3. L'adresse obtenue ressemble à `https://<compte>.github.io/<depot>/?ville=Nantes`.

**Option 2, un ordinateur ou un Raspberry Pi de la maison**
`python3 -m http.server 8000` dans ce dossier, puis ouvrir `http://<ip-de-la-machine>:8000/?ville=Nantes` sur l'iPad.

## Préparer l'iPad

1. Ouvrir l'adresse dans Safari, puis *Partager → Sur l'écran d'accueil*. L'icône lance la page en plein écran, sans barre Safari.
2. *Réglages → Luminosité et affichage → Verrouillage automatique : Jamais*.
3. Pour verrouiller l'iPad sur la page : *Réglages → Accessibilité → Accès guidé* (activer, puis triple-clic sur le bouton home).
4. Réduire la luminosité de moitié environ : l'écran se lit encore très bien et s'use moins.

La page se met à jour toute seule toutes les 15 minutes et se recharge entièrement toutes les 6 heures.
Si le Wi-Fi tombe, elle garde les dernières données et l'affiche en orange en haut à droite.
Un toucher sur l'en-tête force l'actualisation.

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
