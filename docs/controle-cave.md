# « Contrôler ma cave »

Demandé par l'utilisateur le 26/12/2026, version gratuite choisie parmi trois.

## But
Après l'ajout de nombreuses bouteilles, repérer les fiches incomplètes, proposer de quoi les remplir, et laisser l'utilisateur valider une liste. Avertir de ce qui reste incomplet.

## Voies étudiées
- **Base LWIN et guide, l'IA ne fait que reconnaître le vin** (retenue) : gratuit, chaque valeur a une source.
- **Recherche web par Gemini** : payante, et les conditions de Google interdisent d'en remplir une base automatiquement.
- **IA de mémoire** : écartée, elle peut inventer.

## Règles
- Fiche complète : domaine (ou cuvée), appellation, millésime et type de vin. Le prix, l'alcool et le format sont facultatifs.
- Un champ déjà rempli n'est jamais modifié.
- Une seule valeur peut être « sûre », donc cochée d'avance : le type de vin, quand l'appellation est déjà sur la fiche et n'en a qu'un (l'INAO, ou à défaut le guide, n'en cite pas d'autre, au moins 97 % des vins de LWIN le confirment), ou quand c'est un champagne ou un crémant.
- Une appellation retrouvée par le domaine n'est jamais sûre : un domaine en fait souvent plusieurs. Elle n'est proposée que si toutes ses lignes LWIN sont d'accord, et s'il y en a au moins trois ou si la cuvée est reconnue.
- Une appellation à une ou deux lettres d'un nom officiel est signalée, même sur une fiche complète, et jamais cochée d'avance (voir `appellations.md`).
- Sans la cuvée, le type n'est pas déduit des autres vins du domaine.
- LWIN dit « White » pour un champagne ou un liquoreux : le type n'est proposé que si l'appellation ne laisse aucun doute.
- LWIN donne parfois une région sans appellation (« Bordeaux ») : rien n'est proposé.
- L'IA reçoit la fiche, sa petite photo et une liste de lignes LWIN. Elle rend un numéro de la liste, ou rien. Un numéro hors de la liste est refusé. Ce qu'elle reconnaît n'est jamais coché d'avance.
- Le millésime se lit seulement sur la bouteille. « Sans millésime » l'écrit dans les notes du vin : pas de nouveau champ, donc pas de règles Firestore à republier.

## Fiabilité mesurée
Sur 869 vins tirés de LWIN, dont on cache une partie de la fiche.
- Valeurs cochées d'avance : 301 justes, 0 fausse, 1 invérifiable.
- Valeurs « à vérifier », vin présent dans la base : 1 fausse sur plus de 1 100.
- Valeurs « à vérifier », vin absent de la base : 18 fausses sur environ 310. D'où la case à cocher soi-même.
La mesure compare LWIN à elle-même : elle ne voit pas une erreur de la base.
