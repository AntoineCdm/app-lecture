# À voix haute — consignes pour Claude

- Répondre en français.
- **Feuille de route : [TODO.md](TODO.md).**
  - La lire au début de chaque session.
  - La tenir à jour : cocher ce qui est fait, ajouter les nouvelles demandes, déplacer les tâches terminées dans « Fait ».
- **Carte du code : [ARCHITECTURE.md](ARCHITECTURE.md).** Elle sert à trouver vite le bon fichier, pour Claude comme pour Antoine.
  - La consulter avant d'explorer le code.
  - À chaque modification, vérifier si elle reste exacte (fichier, écran, données, fonctionnement, piège) et la corriger **dans le même commit**. Si rien n'y change, ne pas y toucher.
  - La garder courte : 60 lignes maximum, en français simple. Remplacer ou supprimer plutôt qu'ajouter. Pas d'historique (git) ni de tâches (TODO.md).
  - Si une fonction visible ou l'installation change, mettre aussi à jour [README.md](README.md).
- **Tests : dossier `tests/`, commande `PATH=/usr/bin:$PATH npm test`.**
  - À chaque développement, ajouter ou mettre à jour les tests de la logique modifiée (analyse, données, calculs), **dans le même commit**.
  - Pour un bug, écrire d'abord un test qui le reproduit, puis corriger.
  - Lancer les tests avant de pousser. Ne jamais supprimer ni affaiblir un test pour le faire passer.
  - Ce qui ne se teste pas ainsi (affichage, voix, Safari sur iPhone) : le dire, et indiquer quoi vérifier à la main.

@TODO.md
@ARCHITECTURE.md

## Technique

- PWA personnelle, installée sur iPhone via Safari : Vite 5, React 18, TypeScript, Dexie (IndexedDB), service worker écrit à la main ([src/sw-template.js](src/sw-template.js)).
- Le `node` par défaut est la v14, trop vieille. Il faut construire avec Node 18 : `PATH=/usr/bin:$PATH npm run build`.
- **Fusion sans attendre Antoine** (sa consigne du 27/12/2026) : une fois les tests de la pull request verts, la fusionner directement, ce qui publie l'appli, puis lui dire ce qui a changé et quoi vérifier.
- Publication : un push sur `main` déclenche GitHub Actions, qui publie sur https://antoinecdm.github.io/app-lecture/.
- `gh` est installé et authentifié : il sert à lire les logs des runs et à pousser.
- Aucune clé d'API dans le dépôt : les clés des voix premium restent dans les réglages de l'appli, sur le téléphone.
