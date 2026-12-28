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
- [~] Voix Onyx (OpenAI, par Azure) : disponible, à juger à l'écoute.
  - Antoine n'aime pas beaucoup les voix Azure françaises ; il a créé une ressource en Suède (`swedencentral`) pour Onyx.
  - 27/12/2026 : accès validé en S0, Onyx et Onyx HD acceptées. L'erreur 429 de la veille était passagère.
  - 👤 Lire un poème avec Onyx, puis Onyx HD : accent, pauses, surlignage estimé.
  - Le prix d'Onyx et sa présence dans l'offre gratuite ne sont pas confirmés.
- [ ] Style et intonation (SSML `express-as`) : vérifier d'abord quels styles existent pour les voix françaises.
- [ ] Retirer le test « lecture écran éteint » des Réglages une fois le moteur validé.
  - Journal du 23/12/2026 : 3 extraits enchaînés, écran verrouillé, mais l'extrait 2 n'a duré que 5 s au lieu de 15 (cause inconnue).

## 2. Voix iOS

- [ ] La voix « Marie », pourtant téléchargée, n'apparaît pas.
  - 👤 Aller dans Réglages › Voix de l'iPhone › « Toutes les voix détectées » › **Copier la liste**, puis la coller à Claude.
  - Hypothèses : Safari ne fournit pas aux applis web toutes les voix téléchargées (Siri, peut-être Premium), ou l'appli n'a pas été relancée.

## 3. Playlists

- [~] Playlists de poèmes : écrites et testées dans Chromium, reste à valider sur l'iPhone.
  - 👤 Bibliothèque › Playlists : créer une playlist, y ajouter des poèmes, changer l'ordre, « Lire à la suite ».
  - 👤 Vérifier que les poèmes, notes et réglages déjà enregistrés sont toujours là après la mise à jour.

## 4. Poèmes téléchargés

- [~] Icône nuage / téléchargé et enchaînement sur le poème téléchargé suivant : écrits et testés dans Chromium, reste à valider sur l'iPhone.
  - 👤 Lire un poème téléchargé, écran verrouillé : le suivant démarre-t-il ?
  - 👤 Le délai entre l'appui sur Lecture et le son reste-t-il acceptable avec beaucoup de poèmes téléchargés ?

## 5. Plus tard

- [ ] Deuxième fournisseur de voix : Mistral Voxtral (payant, environ 15 $ par million de caractères).
- [ ] Autres langues que le français.

## Fait

- [x] 109 poèmes ajoutés à « À découvrir » (25 Baudelaire, 11 Rimbaud, 37 autres poètes), textes Wikisource relus.
- [x] Première version de la PWA : lecture, bibliothèque par poète, catalogue, je garde / je vire, notes, import Wikisource.
- [x] Publication automatique sur GitHub Pages : https://antoinecdm.github.io/app-lecture/
- [x] Liste brute des voix détectées dans Réglages, pour le diagnostic.
- [x] Carte du code courte ([ARCHITECTURE.md](ARCHITECTURE.md)), avec la règle de mise à jour dans CLAUDE.md.
- [x] Tests automatiques (analyse Wikisource, restauration de sauvegarde), exécutés avant chaque publication : un échec la bloque.
- [x] Réglages : clé et région Azure stockées **uniquement sur le téléphone**, exclues de l'export et conservées à la restauration.
- [x] Compte Azure et ressource Speech F0 (`francecentral`), clé saisie sur le téléphone.
- [x] Lecture à la suite (catalogue filtré, poète, recueil), réunie en un seul fichier audio.
- [x] Réglages rangés en sous-menus, comme sur iPhone.
- [x] Voix masquables une par une ou par groupe (Réglages › Voix affichées).
- [x] Réglages : compteur des caractères Azure du mois et taille de l'audio enregistré.
