# Casier

Cave à vins sur iPhone : scan d'étiquette, cave 3D, garde et accords sourcés.

- `npm run dev` : lancer sur l'ordinateur
- `npm test` : tests
- `npm run build` : produit `dist/`, à déposer sur un hébergement HTTPS
- `npm run lwin -- chemin/LWIN.xlsx` : crée `lwin.json` ; à copier dans `public/` avant `npm run build` pour l'offrir dans l'app

Avec un compte, la cave est enregistrée dans Firebase (Authentication et Firestore) et suivie sur tous les appareils.
Sans compte, elle reste sur l'appareil. La clé Gemini suit la même règle ; elle n'est jamais dans la copie de secours.
`firestore.rules` contient les règles d'accès : à publier dans la console Firebase à chaque modification.
`src/firebase-config.ts` contient les identifiants publics du projet. LWIN : Liv-ex, CC BY 4.0.
Garde, températures et familles de plats : fiches d'appellation Hachette Vins, liées dans l'app.
