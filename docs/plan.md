# Plan de construction

Spec : ../design-cave.md. Execution dans la session, tests avant assemblage.

1. `src/guide.json` + `src/logic.ts` : garde, accords, rapprochement LWIN (tests/logic.test.ts)
2. `src/store.ts` : IndexedDB, sauvegarde sans la cle IA (tests)
3. `src/scan.ts` : photo reduite, appel Gemini, lecture stricte (tests)
4. `src/cellar3d.ts` : casiers, selection au doigt
5. `src/main.ts`, `style.css` : ecrans ; PWA hors ligne
6. `scripts/lwin.mjs` : conversion du fichier LWIN (test)

Cas a surveiller : millesime absent, appellation inconnue, reponse IA invalide,
sauvegarde corrompue, casier reduit alors qu'il contient des bouteilles.
