# TODO — À voix haute

Légende : `[ ]` à faire · `[~]` en cours · `[x]` fait · 👤 = action de l'utilisateur (Antoine)

## 1. Voix de qualité + lecture écran éteint (prioritaire)

Les deux vont ensemble : la synthèse de Safari (Web Speech) s'arrête quand l'écran se
verrouille, alors qu'un vrai fichier audio joué par un élément `<audio>` continue en
arrière-plan. Il faut donc faire générer l'audio par un service de voix en ligne.

Fournisseur retenu : **Azure Speech**.
- Offre gratuite (F0) : 500 000 caractères par mois, soit environ 370 poèmes comme « L'Albatros » (1 350 caractères, balises comprises : Azure les facture).
- Très bonnes voix neuronales françaises : Denise, Henri, Vivienne, Rémy, etc.
- Intonation réglable en SSML.

- [~] Moteur audio Azure : écrit et testé avec un faux service Azure, reste à valider sur l'iPhone.
  - 👤 Choisir une voix « Azure » dans Réglages › Voix par défaut, puis lire un poème : la voix sort-elle, le surlignage suit-il ?
  - 👤 Catalogue › « Lire à la suite », écran verrouillé pendant toute la suite : les poèmes s'enchaînent-ils ?
  - 👤 Boutons de l'écran verrouillé, reprise après un appel, écouteurs Bluetooth.
  - 👤 Comparer « Vers par vers » et « Strophe entière » (enjambements).
  - 👤 Comparer le compteur de caractères des Réglages avec celui du portail Azure.
- [~] Voix Onyx (OpenAI, par Azure) : ajoutée, à valider avec la vraie clé.
  - Antoine n'aime pas beaucoup les voix Azure françaises ; il a créé une ressource en Suède (`swedencentral`) pour Onyx.
  - 👤 Réglages › Voix Azure › « Vérifier l'accès », puis choisir Onyx et lire un poème : accent, pauses, surlignage estimé.
  - 26/12/2026 : clé et région validées (ressource S0), mais Onyx refusée avec une erreur 429 dès la première demande. Voix probablement saturée dans la région, à confirmer avec le message complet d'Azure.
  - Le prix d'Onyx et sa présence dans l'offre gratuite ne sont pas confirmés.
- [ ] Style et intonation (SSML `express-as`) : vérifier d'abord quels styles existent pour les voix françaises.
- [ ] Retirer le test « lecture écran éteint » des Réglages une fois le moteur validé.
  - Journal du 23/12/2026 : 3 extraits enchaînés, écran verrouillé, mais l'extrait 2 n'a duré que 5 s au lieu de 15 (cause inconnue).

## 2. Voix iOS

- [ ] La voix « Marie », pourtant téléchargée, n'apparaît pas.
  - 👤 Aller dans Réglages › Voix de l'iPhone › « Toutes les voix détectées » › **Copier la liste**, puis la coller à Claude.
  - Hypothèses : Safari ne fournit pas aux applis web toutes les voix téléchargées (Siri, peut-être Premium), ou l'appli n'a pas été relancée.

## 3. Plus tard

- [ ] Deuxième fournisseur de voix : Mistral Voxtral (payant, environ 15 $ par million de caractères).
- [ ] Autres langues que le français.

## Fait

- [x] Première version de la PWA : lecture, bibliothèque par poète, catalogue, je garde / je vire, notes, import Wikisource.
- [x] Publication automatique sur GitHub Pages : https://antoinecdm.github.io/app-lecture/
- [x] Liste brute des voix détectées dans Réglages, pour le diagnostic.
- [x] Carte du code courte ([ARCHITECTURE.md](ARCHITECTURE.md)), avec la règle de mise à jour dans CLAUDE.md.
- [x] Tests automatiques (analyse Wikisource, restauration de sauvegarde), exécutés avant chaque publication : un échec la bloque.
- [x] Réglages : clé et région Azure stockées **uniquement sur le téléphone**, exclues de l'export et conservées à la restauration.
- [x] Compte Azure et ressource Speech F0 (`francecentral`), clé saisie sur le téléphone.
- [x] Lecture à la suite (catalogue filtré, poète, recueil), réunie en un seul fichier audio.
- [x] Réglages : compteur des caractères Azure du mois et taille de l'audio enregistré.
