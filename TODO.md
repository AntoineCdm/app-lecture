# TODO — À voix haute

Légende : `[ ]` à faire · `[~]` en cours · `[x]` fait · 👤 = action de l'utilisateur (Antoine)

## 1. Voix de qualité + lecture écran éteint (prioritaire)

Les deux vont ensemble : la synthèse de Safari (Web Speech) s'arrête quand l'écran se
verrouille, alors qu'un vrai fichier audio joué par un élément `<audio>` continue en
arrière-plan. Il faut donc faire générer l'audio par un service de voix en ligne.

Fournisseur retenu : **Azure Speech**.
- Offre gratuite (F0) : 500 000 caractères par mois, soit environ 800 sonnets.
- Très bonnes voix neuronales françaises : Denise, Henri, Vivienne, Rémy, etc.
- Intonation réglable en SSML.

- [ ] 👤 Créer un compte Azure, puis une ressource « Speech » en offre gratuite **F0**, région `francecentral` ou `westeurope`. Noter la **clé** et la **région**.
- [~] Test préalable sur iPhone : un fichier audio continue-t-il à jouer écran verrouillé dans l'appli installée ?
  - Bouton « Test : lecture écran éteint » dans Réglages ([src/audioTest.ts](src/audioTest.ts)) : 3 extraits de 15 s enchaînés sur un même `<audio>`, avec Media Session et un journal horodaté. Vérifié dans Chrome.
  - 👤 Le lancer sur l'iPhone dans l'appli installée, verrouiller l'écran, puis rapporter le journal.
- [ ] Moteur audio :
  - générer chaque vers via Azure ;
  - mettre les extraits en cache dans IndexedDB, pour ne jamais payer deux fois le même vers ;
  - assembler un seul fichier avec les pauses entre vers et entre strophes ;
  - le lire avec `<audio>`.
- [ ] Vitesse au pas de 0,05 via `playbackRate` (hauteur préservée), sans régénérer l'audio.
- [ ] Surlignage du vers en cours, calculé d'après la position de lecture (`currentTime`).
- [ ] Media Session : titre et poète sur l'écran verrouillé, avec les boutons lecture, pause, vers précédent et vers suivant.
- [ ] Réglages : compteur des caractères Azure consommés ce mois-ci (après le moteur audio).
- [ ] Choix de la voix Azure par poème, par poète ou par défaut, comme pour les voix iOS, avec le style et l'intonation SSML.
- [ ] Garder les voix iOS comme solution de secours : hors ligne, sans clé, ou quota épuisé.
- [ ] Test réel sur iPhone : lecture écran éteint, reprise après un appel, écouteurs Bluetooth.

## 2. Voix iOS

- [ ] La voix « Marie », pourtant téléchargée, n'apparaît pas.
  - 👤 Aller dans Réglages › Voix de l'iPhone › « Toutes les voix détectées » › **Copier la liste**, puis la coller à Claude.
  - Hypothèses : Safari ne fournit pas aux applis web toutes les voix téléchargées (Siri, peut-être Premium), ou l'appli n'a pas été relancée.

## 3. Plus tard

- [ ] Deuxième fournisseur de voix : Mistral Voxtral (payant, environ 15 $ par million de caractères).
- [ ] Enchaîner plusieurs poèmes : lecture continue d'un recueil ou d'une sélection (★ 4 et plus, Gardés…).
- [ ] Autres langues que le français.

## Fait

- [x] Première version de la PWA : lecture, bibliothèque par poète, catalogue, je garde / je vire, notes, import Wikisource.
- [x] Publication automatique sur GitHub Pages : https://antoinecdm.github.io/app-lecture/
- [x] Liste brute des voix détectées dans Réglages, pour le diagnostic.
- [x] Carte du code courte ([ARCHITECTURE.md](ARCHITECTURE.md)), avec la règle de mise à jour dans CLAUDE.md.
- [x] Tests automatiques (analyse Wikisource, restauration de sauvegarde), exécutés avant chaque publication : un échec la bloque.
- [x] Réglages : clé et région Azure stockées **uniquement sur le téléphone**, exclues de l'export et conservées à la restauration.
