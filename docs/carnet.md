# « Ce soir » et carnet de dégustation

Validé par l'utilisateur le 26/12/2026. Écrans dans `src/main.ts`, logique dans `src/notes.ts`, `src/logic.ts` (`tonight`) et `src/sync.ts`.

## Ce soir
- « À boire » et « Accords » ne font plus qu'un onglet. Sans plat : toute la cave, par urgence. Avec un plat : seulement les vins dont l'accord est écrit dans le guide.
- Ordre : à boire vite, à boire, repère dépassé, garde non renseignée, puis à garder (« mieux vaut attendre »). Dans « À boire », les vins que la source dit de boire jeunes passent devant.
- Un vin absent du guide n'est jamais proposé pour un plat : il est compté à part.

## Carnet
- Une note (`Tasting`) porte l'identifiant de la sortie (`Opened.id`) : étoiles (0 = pas d'étoiles), texte, photo, « à racheter » (oui, non, sans réponse) et `at`, l'heure de la dernière modification.
- Elle recopie le nom du vin et la date : si l'entrée d'historique disparaît (annulation depuis un autre appareil), la note reste lisible.
- « Annuler » une sortie déjà notée demande confirmation avant d'effacer la note.
- « À racheter » : la réponse donnée pour la bouteille de ce vin ouverte le plus récemment compte.

## Pourquoi une collection à part (`tastings`)
Trois façons envisagées :
1. **Ajouter des champs à `opened`** : les règles en ligne refusent tout champ inconnu, et le refus emporterait la sortie de la bouteille, envoyée dans le même lot.
2. **Tout ranger dans le champ `note` existant** : accepté par les règles actuelles, mais pas de photo possible et un format caché dans un texte.
3. **Une collection à part (choisie)** : envoyée séparément, donc un refus ne touche jamais la cave ; un appareil resté sur l'ancienne version ne la connaît pas, donc ne peut pas l'effacer.

## Tant que les règles ne sont pas publiées
Chaque note est d'abord écrite sur l'appareil (`carnet-<compte>` dans IndexedDB), puis envoyée. Elle n'en est retirée qu'une fois confirmée par le serveur. Si le compte refuse la collection, l'app le dit dans le carnet, garde les notes et les envoie au premier démarrage après la publication. Si le compte a une version plus récente, c'est elle qui gagne, y compris dans les règles : une modification plus ancienne, faite hors ligne, est refusée.

Restaurer une copie de secours remplace la cave et l'historique, mais garde les notes du carnet.

Limites : une note modifiée hors ligne peut faire réapparaître la même note effacée ailleurs entre-temps ; supprimer son compte depuis une ancienne version de l'app laisserait les notes en base.
