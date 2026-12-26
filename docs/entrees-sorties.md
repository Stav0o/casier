# Entrées et sorties de bouteilles

Logique dans `src/moves.ts` (testée dans `tests/moves.test.ts`), écrans dans `src/main.ts`.

- **Ranger d'un coup** (`plan`, `placeAll`) : places côte à côte sur le moins de rangées possible, sinon les premières libres. Le casier et le rang affichés passent d'abord. Si une place vient d'être touchée, la suite part de là. S'il manque des places, le reste attend dans « À ranger ».
- **Vin déjà en cave** (`findSame`, `conflicts`, `mergeInto`) : même domaine, cuvée, appellation, millésime et type ; format comparé seulement s'il est connu des deux côtés. Jamais de fusion sans accord. L'ajout complète les champs vides ; un prix ou des dates différents sont demandés (ancien par défaut, nouveau si le vin était épuisé).
- **Sortir** (`openBottle`) : la bouteille touchée en 3D, ou celle choisie dans « Laquelle sortez-vous ? ». Renvoie un `Exit`, qui contient l'identifiant de l'entrée d'historique (`openedId`) : la note du carnet s'y accroche (voir `carnet.md`).
- **Annuler** (`putBack`) : 10 secondes, sur l'appareil qui a sorti la bouteille. L'annulation part de l'état actuel, pas d'une copie d'avant, pour garder ce qu'un autre appareil a changé. Elle modifie la fiche du vin et supprime l'entrée d'historique : les règles Firestore l'autorisaient déjà. Place reprise ou supprimée : la bouteille va dans « À ranger ». Vin supprimé ailleurs : refus expliqué.

Limite d'origine, inchangée : si deux appareils hors ligne modifient le même vin, la dernière fiche envoyée l'emporte.
