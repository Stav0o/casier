# « Ce soir » : idées, repas complet, service

Maquette validée par l'utilisateur le 26/12/2026 (« Oui, codez-la »). Logique dans `src/evening.ts`, écrans dans `src/main.ts` (de `why` à `restoreAll`), styles sous « Ce soir » dans `src/style.css`.

## D'où viennent les raisons
Trois sources, jamais autre chose : la garde (guide ou dates saisies), les accords écrits dans une source nommée, le carnet de l'utilisateur. Pas de prix du marché, pas d'avis de communauté, pas de conseil d'IA.

### Accords par couleur
`pairings(fiche, couleur)` dans `src/logic.ts` est le seul endroit qui dit quels plats vont avec un vin.
- `colors` et `sources` d'une fiche : accords d'une source qui nomme la couleur (sites officiels des vignobles). Ils passent avant ceux du guide Hachette, et la fiche du vin affiche leurs liens.
- `foods` : liste Hachette, reprise seulement pour les couleurs dont la fiche parle.
- `split` : Hachette mélange les plats de plusieurs couleurs sans dire laquelle. Rien n'est repris.
- Sans source pour une couleur, l'app ne propose rien et le dit. Ne jamais déduire la couleur de l'ordre des plats.

## Ordre des vins
1. L'urgence : à boire vite, à boire, repère dépassé, garde non renseignée, à garder.
2. À urgence égale, le carnet : aimé avec ce plat, puis bien noté, puis sans avis, puis mal noté.
3. Puis la fin de période la plus proche ; un vin que la source dit de boire jeune passe devant.

« Aimé » : quatre étoiles ou plus, ou « à racheter », et jamais si la réponse est « à ne pas racheter ». Le dernier avis compte.

- **Trois idées** : jamais un vin à garder. Sans plat, une par couleur d'abord, parmi les bouteilles prêtes.
- **« Surprenez-moi »** : tirage à chances égales, seulement parmi « à boire vite » et « à boire ».
- **Vin sans accord vérifié** (absent du guide, ou source muette pour sa couleur) : jamais proposé pour un plat, sauf si l'utilisateur l'a aimé avec ce plat. Les autres sont comptés à part.
- **« Simple » et « Belle occasion »** : selon le prix payé saisi dans la fiche. Limite de 20 € au départ, réglable avec « Changer », retenue sur l'appareil (`belle-occasion`). Un vin sans prix n'est proposé dans aucun des deux, et l'écran le dit.

## Repas complet
- « Une par étape » : l'étape qui a le moins de choix est servie d'abord. Un vin ne revient deux fois que s'il n'y en a pas d'autre, et c'est alors une seule bouteille.
- « Une seule pour tout » : les vins qui vont avec le plus d'étapes. Ce qui manque est montré (« pas dans le guide »).
- « Sortir les N bouteilles » : « Annuler » les remet toutes, chacune à sa place.

## Mémoire des plats
Une note peut porter `food` (famille du guide, clé de `FOODS`) et `dish` (le plat en toutes lettres, 200 caractères). Les deux champs sont absents quand ils sont vides : Firestore refuse `undefined`, et un plat effacé doit disparaître partout (`replaceNote`).

Le plat choisi au moment de sortir la bouteille est gardé dans le champ `note` de l'historique, déjà accepté par les règles. Il préremplit « Servi avec ».

## Règles Firestore
`food` et `dish` sont à publier **avant** le site. Avec les règles précédentes, une note qui porte un plat est refusée : l'app le signale, la garde sur l'appareil et l'envoie au démarrage suivant la publication. Les anciennes versions de l'app continuent de marcher avec les nouvelles règles, mais modifier une note depuis l'une d'elles en retire le plat.

## Écarté
Menu à montrer aux invités : refusé par l'utilisateur.
