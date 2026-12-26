# Design « Lie de vin »

Validé par l'utilisateur le 26/12/2026 (maquette, puis accord pour l'intégrer). Styles dans `src/style.css`, dessins dans `src/icons.ts`.

## Principes
- Mur lie-de-vin en haut (titre et choix), feuille blanche arrondie dessous, sol plus sombre sous l'armoire.
- Doré : seulement l'action principale d'un écran et « Scanner ». Les autres boutons sont rose pâle.
- Une police, Instrument Sans (500 et 600), en 28, 20, 15 et 13 px, exprimés en rem pour suivre la taille de texte du téléphone. Elle est dans l'app, donc disponible hors connexion (licence OFL : `public/POLICE-LICENCE.txt`).
- Cibles tactiles de 44 px au moins, contraste de 4,5 au moins, « réduire les animations » respecté.

## Cave
- Casier haut sur téléphone : réglages à droite de l'armoire. Casier large, tous les casiers, rangement : réglages dessous.
- L'armoire garde son allure. Deux changements de cadrage : elle est posée au sol, et un casier choisi se montre seul.
- « À boire vite », « À boire », « À ranger » et les boutons de rangement sont en bas, près du pouce.
- À partir de 900 px de large : pages à gauche, liste des vins toujours visible, donc plus de bascule « Cave » / « Liste ».
- Quand les boutons principaux sont en bas (rangement, scan), le message bref passe en haut de l'armoire.

## Fiche du vin
- La frise (`timeline` dans `src/logic.ts`) applique la même règle que l'état affiché. Sans années connues (« À boire jeune », non renseigné), il n'y a pas de frise : rien n'est inventé.
- Une période sans fin s'estompe à droite.
