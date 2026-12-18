# À voix haute — consignes pour Claude

- Répondre en français.
- **Feuille de route : [TODO.md](TODO.md).**
  - La lire au début de chaque session.
  - La tenir à jour : cocher ce qui est fait, ajouter les nouvelles demandes, déplacer les tâches terminées dans « Fait ».

@TODO.md

## Technique

- PWA personnelle, installée sur iPhone via Safari : Vite 5, React 18, TypeScript, Dexie (IndexedDB), service worker écrit à la main ([src/sw-template.js](src/sw-template.js)).
- Le `node` par défaut est la v14, trop vieille. Il faut construire avec Node 18 : `PATH=/usr/bin:$PATH npm run build`.
- Publication : un push sur `main` déclenche GitHub Actions, qui publie sur https://antoinecdm.github.io/app-lecture/.
- `gh` est installé et authentifié : il sert à lire les logs des runs et à pousser.
- Aucune clé d'API dans le dépôt : les clés des voix premium restent dans les réglages de l'appli, sur le téléphone.
