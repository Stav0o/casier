# Casier : design de l'application (nom provisoire)

Version du 25 décembre 2026, à valider avant de coder.

## But

Une application web installée sur l'écran d'accueil de l'iPhone. On photographie une bouteille, une IA lit l'étiquette, on confirme, on la range dans la cave en 3D. L'app dit quand l'ouvrir et avec quoi, sans rien inventer.

**Demandé par vous :** iPhone, scan par IA dans l'app, enregistrement direct, vue 3D, accords, période d'ouverture, informations vérifiées, gratuité.

**Exclu :** copie du nom, du design, des textes ou des données d'Oeni ou de Vivino ; compte utilisateur ; notes de communauté ; prix du marché ; App Store.

**Serait un échec :** une date ou un accord affiché sans source, un vin enregistré sans confirmation, une cave perdue.

## Parcours de scan

1. Bouton « Scanner », puis photo de l'étiquette (contre-étiquette en option).
2. L'IA renvoie uniquement ce qu'elle lit : domaine, cuvée, appellation, millésime, couleur, degré, format. Un champ illisible reste vide.
3. L'app cherche les vins proches dans la base LWIN et affiche les candidats.
4. Vous confirmez ou corrigez, puis indiquez la quantité.
5. La cave 3D s'ouvre : vous touchez une place libre, la bouteille y apparaît.

Sans réseau ou si le scan échoue : recherche manuelle ou saisie libre.

## Écrans

```
 Cave 3D        À boire         Scanner        Accords        Réglages
 casiers,       maintenant /    photo,         plat -> mes    clé IA,
 zoom, clic     bientôt /       confirmation,  bouteilles     casiers,
 sur bouteille  à garder        rangement                     sauvegarde
```

La fiche bouteille montre l'identité, l'emplacement, la période d'ouverture, les accords, les sources et vos notes. « J'ai ouvert cette bouteille » la retire de la cave et l'ajoute à l'historique.

## Règle de vérité

Chaque information porte son origine :

| Donnée | Origine | Affichage |
|---|---|---|
| Texte de l'étiquette | Lecture par l'IA | « Lu sur l'étiquette », à confirmer |
| Identité du vin | LWIN | « Trouvé dans LWIN » ou « Non trouvé » |
| Période d'ouverture | Guide par appellation ou type de vin, rédigé à partir de sources publiées | Lien vers la source et mention « repère d'appellation » |
| Accords | Même guide | Lien vers la source |
| Correction | Vous | « Saisi par vous », prioritaire |

- L'IA ne fournit jamais de date de garde ni d'accord.
- Sans source : « Non renseigné ».
- Un repère d'appellation ne tient pas compte de la cuvée, ni de la qualité du millésime. L'app l'indique.
- Le guide commence par les appellations présentes dans votre cave, puis s'étend.

## Vue 3D

- Casiers réglables : nombre de casiers, colonnes, rangées, profondeur.
- Rotation et zoom au doigt ; couleur de la capsule selon le type de vin ; halo sur les bouteilles à boire.
- Liste classique toujours disponible.

## Approches envisagées pour le scan

| Approche | Avantage | Limite |
|---|---|---|
| Lecture de texte sur l'iPhone | Gratuit, privé | Moins fiable sur les étiquettes difficiles |
| **IA en ligne (choisie par vous)** | Meilleure lecture attendue | Clé nécessaire, photo envoyée au fournisseur |

### Fournisseur

| | Gemini, offre gratuite | Claude Haiku 5.5 |
|---|---|---|
| Coût | 0 €, avec des quotas | Estimé à moins de 1 $ pour 1 000 scans |
| Photos en Europe | Pas utilisées pour améliorer les produits, selon les conditions | À vérifier avant de choisir |
| Réserve | Conditions prévues pour un usage professionnel, « not for consumer use » ; réservé à vous seul, car servir d'autres utilisateurs dans l'EEE exige l'offre payante | Compte et crédit prépayé |

Proposition : Gemini, seule option à 0 €. Le module de scan est isolé, donc remplaçable.

## Technique (mes choix)

- Site statique en TypeScript, Vite et Three.js, installable sur l'iPhone.
- Hébergement gratuit en HTTPS. Le code est en ligne ; votre cave ne l'est pas.
- Données dans la mémoire locale de l'app (IndexedDB), avec demande de stockage persistant.
- Export et import d'un fichier de sauvegarde, avec rappel, car iOS peut effacer les données locales.
- Vous saisissez la clé IA vous-même dans les réglages. Elle reste hors du code et des sauvegardes. Avec un compte, elle y est enregistrée.
- Photos réduites avant envoi.

## À vérifier pendant la construction

- Licence exacte et format du fichier LWIN. Si la licence ne convient pas, vous importez le fichier vous-même.
- Taille de LWIN sur iPhone : garder seulement les vins et les champs utiles.
- Appel direct à l'IA depuis Safari.
- Qualité du scan sur au moins 10 de vos vraies étiquettes.

## Étapes

1. Saisie, fiches, stockage, sauvegarde.
2. Scan IA, LWIN, confirmation.
3. Cave 3D et rangement.
4. Guide sourcé : garde et accords.
5. Mise en ligne et essai sur votre iPhone.

## Comptes et synchronisation (validé le 25 décembre 2026)

- Firebase, offre gratuite : e-mail et mot de passe, une cave séparée par personne.
- Enregistrement automatique à chaque changement, y compris hors ligne, puis envoi au retour du réseau.
- La cave créée sans compte est proposée au transfert à la première connexion.
- Chaque compte n'accède qu'à ses données (`firestore.rules`). La clé IA est enregistrée dans le compte, à la demande de l'utilisateur, et le suit sur ses appareils.
- Le scan pour d'autres utilisateurs reste à décider : les conditions de Gemini exigent l'offre payante dans l'EEE.
