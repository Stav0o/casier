# Appellations officielles

Demandé par l'utilisateur le 26/12/2026, pour enrichir la base et améliorer les scans.

## Source
`src/inao.json`, 1 517 noms : liste de l'INAO, vins seulement, complétée par le registre européen. Licences et modifications : `public/INAO-LICENCE.txt`. Pour la refaire : `node scripts/inao.mjs <csv de l'INAO> <registre européen>`.

## Règles
- Même nom à l'écriture près (majuscules, accents, tirets, « AOC ») : le nom officiel est écrit, au scan et à la saisie.
- Nom à une ou deux lettres près : il est proposé, jamais écrit sans l'accord de l'utilisateur. Rien si plusieurs noms sont aussi proches, si c'est le début d'un autre nom, ou si LWIN connaît le nom saisi.
- Couleurs : la liste en oublie parfois, ou n'en dit rien (Pauillac). Une couleur absente n'est donc jamais dite fausse.
- Quand elle ne cite qu'un type de vin, il est proposé dans le contrôle de la cave. Il n'est « sûr » que si LWIN le confirme (voir `controle-cave.md`).

## Fiabilité mesurée
- Couleurs comparées à LWIN : 21 397 vins d'accord, 17 contraires.
- 1 199 noms étrangers justes du registre européen : 1 corrigé à tort sans LWIN (Cortona), 0 avec.
- Chaque nom abîmé d'une lettre : 1 489 retrouvés, 28 sans réponse, 0 confondu.
