# Architecture — où se trouve quoi

Aide-mémoire du code, tenu à jour par Claude (règle dans [CLAUDE.md](CLAUDE.md)). **60 lignes maximum.**
Présentation et installation : [README.md](README.md). Tâches : [TODO.md](TODO.md).

## Pour modifier…

| Quoi | Fichier |
|---|---|
| Lecture, pauses, surlignage, choix de la voix iOS | `src/speech.ts` (`player`, `findVoice`) |
| Découpage en vers et strophes, nettoyage du texte lu | `src/text.ts` |
| Données, tri par nom de famille, sauvegarde JSON | `src/db.ts` |
| Adresses des écrans, retour, défilement, messages | `src/hooks.ts` |
| Onglets, mini-lecteur, bandeau de mise à jour | `src/App.tsx` |
| Texte du poème et barre de lecture | `src/components/Poem.tsx` |
| Réglage de voix (poème, poète, défaut) et préréglages | `src/components/VoiceSheet.tsx`, `VoiceEditor.tsx` |
| Étoiles, curseurs − / +, segments | `src/components/Controls.tsx` |
| Clé et région Azure | `src/db.ts` (`getAzureConfig`), `src/screens/Settings.tsx` (`AzureSettings`) |
| Import Wikisource | `src/wikisource.ts` (analyse), `src/screens/Wikisource.tsx` (écran) |
| Test audio écran éteint (provisoire) | `src/audioTest.ts` |
| Apparence | `src/styles.css` (un seul fichier, divisé en sections) |
| Mode hors-ligne | `src/sw-template.js`, complété par `vite.config.ts` |
| Tests automatiques | `tests/` (`npm test`), lancés sur chaque pull request et avant chaque publication |
| Poèmes d'exemple | `scripts/build-seed.ts`, qui génère `src/seed.json` |

## Écrans (`src/screens/`)

| Adresse | Fichier |
|---|---|
| `#/` | `Discover.tsx` |
| `#/bibliotheque`, `#/poete/:id` | `Library.tsx` |
| `#/catalogue` | `Catalogue.tsx` |
| `#/poeme/:id` | `PoemView.tsx` |
| `#/ajouter`, `#/wikisource` | `Add.tsx`, `Wikisource.tsx` |
| `#/nouveau`, `#/modifier/:id` | `PoemForm.tsx` |
| `#/reglages` | `Settings.tsx` |

## Fonctionnement

- **Données** : base IndexedDB `a-voix-haute`, tables `poets`, `collections`, `poems`, `presets`, `settings` (clé/valeur). Tout reste sur le téléphone.
- **Statut d'un poème** : `inbox` (à découvrir), `kept` (gardé), `discarded` (viré).
- **Voix** : le réglage du poème l'emporte sur celui du poète, puis sur le défaut (`resolveVoice`).
- **Lecture** : `player` lit une unité à la fois (vers ou strophe), attend la pause, puis passe à la suivante. Les écrans suivent son état avec `usePlayer()`.

## Pièges

- Changer les tables ou les index Dexie : passer à un nouveau numéro de `version()` et essayer avec une bibliothèque déjà remplie, pour ne pas perdre les poèmes déjà enregistrés sur le téléphone.
- `exportBackup` exporte la table `settings`, sauf les clés listées dans `LOCAL_SETTINGS` (`src/db.ts`), qu'une restauration conserve aussi. Y ajouter tout nouveau secret (clé d'API).
- Le cache hors-ligne change de version selon les **noms** de fichiers : remplacer un fichier de `public/` sans le renommer ne suffit pas à le mettre à jour.
- Safari coupe la synthèse vocale quand l'écran se verrouille ; `player` garde donc l'écran allumé (Wake Lock).
- Les tests ne couvrent que l'analyse Wikisource et la sauvegarde ; `npm run build` vérifie les types de `src/`, le reste se vérifie dans l'appli.
