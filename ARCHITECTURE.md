# Architecture — où se trouve quoi

Aide-mémoire du code, tenu à jour par Claude (règle dans [CLAUDE.md](CLAUDE.md)). **60 lignes maximum.**
Présentation et installation : [README.md](README.md). Tâches : [TODO.md](TODO.md).

## Pour modifier…

| Quoi | Fichier |
|---|---|
| Commandes de lecture, choix du moteur, secours | `src/player.ts` (`player`, `usePlayer`) |
| Moteur Azure : lecture, surlignage, écran verrouillé | `src/audioPlayer.ts` (test provisoire : `src/audioTest.ts`) |
| Génération Azure, cache, erreurs | `src/azure.ts` |
| Voix Azure proposées, texte envoyé (SSML), pauses | `src/ssml.ts` |
| Assemblage des MP3, position → vers (voix OpenAI sans repères : `align.ts`) | `src/mp3.ts`, `src/timeline.ts`, `src/align.ts` |
| Lecture à la suite (coût, limite de 50) | `src/queue.ts` |
| Icône nuage / téléchargé, poèmes enchaînés en fin de lecture | `src/downloads.ts`, `src/components/DownloadIcon.tsx` |
| Moteur iOS (Web Speech), voix de l'iPhone | `src/speech.ts` (`findVoice`) |
| Voix masquées (listes et choix automatique) | `src/hiddenVoices.ts`, `src/screens/ShownVoices.tsx` |
| Découpage en vers et strophes, nettoyage du texte lu | `src/text.ts` |
| Données, playlists, tri par nom de famille, sauvegarde JSON | `src/db.ts` (ajout à une playlist depuis un poème : `src/components/PlaylistSheet.tsx`) |
| Adresses des écrans, retour, défilement, messages | `src/hooks.ts` |
| Onglets, mini-lecteur, bandeau de mise à jour | `src/App.tsx` |
| Texte du poème et barre de lecture | `src/components/Poem.tsx` |
| Réglage de voix (poème, poète, défaut) et préréglages | `src/components/VoiceSheet.tsx`, `VoiceEditor.tsx` (feuille : `Sheet.tsx`) |
| Étoiles, curseurs − / +, segments | `src/components/Controls.tsx` |
| Clé et région Azure, vérification | `src/db.ts` (`getAzureConfig`), `src/azure.ts` (`checkAccess`), `src/screens/Settings.tsx` (`AzureSettings`) |
| Import Wikisource | `src/wikisource.ts` (analyse), `src/screens/Wikisource.tsx` (écran) |
| Apparence | `src/styles.css` (un seul fichier, divisé en sections) |
| Mode hors-ligne | `src/sw-template.js`, complété par `vite.config.ts` |
| Tests automatiques | `tests/` (`npm test`), lancés sur chaque pull request et avant chaque publication |
| Poèmes proposés d'office (lots) | `src/seed.ts`, `src/seed.json`, `src/seed-2.json` ; générés par `scripts/build-seed.ts` et `build-seed-2.ts` (liste et corrections : `seed-2-*.ts`) |

## Écrans (`src/screens/`)

| Adresse | Fichier |
|---|---|
| `#/bibliotheque`, `#/poete/:id` | `Library.tsx` |
| `#/playlists`, `#/playlist/:id`, `#/playlist-ajouter/:id` | `Playlists.tsx` |
| `#/` ; `#/catalogue` | `Discover.tsx` ; `Catalogue.tsx` |
| `#/poeme/:id` (`/playlist/:id` si ouvert depuis une playlist) | `PoemView.tsx` |
| `#/ajouter`, `#/wikisource` | `Add.tsx`, `Wikisource.tsx` |
| `#/nouveau`, `#/modifier/:id` | `PoemForm.tsx` |
| `#/reglages`, `#/reglages/azure`… | `Settings.tsx` (menu `MENU`, sous-menus `PAGES`), `ShownVoices.tsx` |

## Fonctionnement

- **Données** : base IndexedDB `a-voix-haute`, tables `poets`, `collections`, `poems`, `playlists` (identifiants ordonnés), `presets`, `settings` (clé/valeur), `audio` (cache Azure, non exporté). Tout reste sur le téléphone.
- **Statut d'un poème** : `inbox` (à découvrir), `kept` (gardé), `discarded` (viré).
- **Voix** : le réglage du poème l'emporte sur celui du poète, puis sur le défaut (`resolveVoice`).
- **Moteur** : une voix `azure:…` (dans `voiceURI`) passe par Azure, toute autre par iOS. Si Azure échoue, un poème seul est lu par la voix iOS.
- **Lecture Azure** : tous les poèmes sont générés, réunis en un seul MP3, puis lus. Changer la vitesse ne régénère rien ; tout autre réglage, si. Les voix OpenAI (Onyx) refusent repères et hauteur : leur surlignage est estimé.
- **Enchaînement** : un poème lu seul par Azure est suivi, dans le même MP3, des poèmes déjà en cache (49 au plus), sans rien générer. « À découvrir » n'enchaîne pas (`alone`).

## Pièges

- Changer les tables ou les index Dexie : passer à un nouveau numéro de `version()` et essayer avec une bibliothèque déjà remplie, pour ne pas perdre les poèmes déjà enregistrés sur le téléphone.
- `exportBackup` exporte la table `settings`, sauf les clés listées dans `LOCAL_SETTINGS` (`src/db.ts`), qu'une restauration conserve aussi. Y ajouter tout nouveau secret (clé d'API).
- Nouveaux poèmes d'office : ajouter un lot à la fin de `SEED_BATCHES`, sans modifier les lots publiés. Le réglage `seeded` compte les lots déjà proposés, pour qu'un poème supprimé ne revienne pas.
- Le cache hors-ligne change de version selon les **noms** de fichiers : remplacer un fichier de `public/` sans le renommer ne suffit pas à le mettre à jour.
- Safari coupe la synthèse vocale quand l'écran se verrouille ; `speech.ts` garde donc l'écran allumé (Wake Lock). iOS n'autorise le son que pendant un appui : `AudioPlayer.unlock()` doit être appelé avant toute attente.
- `mp3.ts` suppose le format MP3 24 kHz, 48 kbit/s, mono : changer de format dans `azure.ts` impose de l'adapter.
- Les tests couvrent Wikisource, la sauvegarde, les lots de poèmes, les voix masquées, les playlists, l'ordre d'enchaînement et la préparation de l'audio, pas la lecture ni Azure ; `npm run build` vérifie les types de `src/`, le reste se vérifie dans l'appli.
