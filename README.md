# À voix haute

Lecteur de poésie à voix haute pour iPhone, sous forme d'appli web installable sur l'écran d'accueil.
Pas besoin de Mac ni de licence développeur Apple.

## Fonctions

- **À découvrir** : les nouveaux poèmes à trier, avec les boutons *Je garde* / *Je vire* (annulables) et une note de 1 à 5 étoiles.
- **Bibliothèque** : les poètes, rangés par nom de famille, puis leurs recueils (comme des albums) et leurs poèmes.
- **Catalogue** : tous les titres à la suite, avec recherche (titre, poète, vers), filtres, tri et index alphabétique.
- **Lecture** : voix françaises de l'iPhone, vitesse de 0,50× à 2,00× par pas de 0,05, hauteur, pauses en fin de vers et entre les strophes, lecture *vers par vers* ou *strophe entière*. Le vers lu est surligné ; toucher un vers lance la lecture à cet endroit.
- **Voix Azure** (facultatif, avec sa propre clé) : voix de meilleure qualité, conçues pour continuer écran éteint. L'audio généré est gardé sur le téléphone.
- **Playlists** : listes nommées de poèmes (Bibliothèque › Playlists), dans l'ordre de votre choix.
- **Lecture à la suite** : le catalogue filtré, un poète, un recueil ou une playlist, jusqu'à 50 poèmes (demande une clé Azure).
- **Poèmes téléchargés** : un nuage signale un audio Azure à générer, une flèche cerclée un audio déjà sur le téléphone. À la fin d'un poème, la lecture passe au suivant déjà téléchargé (même poète, puis poète suivant ; ou ordre de la playlist).
- **Réglage de voix à trois niveaux** : *ce poème* › *le poète* › *par défaut*, plus des préréglages nommés.
- **Voix affichées** : chaque voix peut être masquée des listes de choix (*Réglages* › *Voix affichées*).
- **Ajout** : recherche sur [Wikisource](https://fr.wikisource.org) (un poème ou un recueil entier), texte collé ou fichier .txt.
- **Sauvegarde** : export et restauration de toute la bibliothèque (fichier JSON), sans la clé Azure, qui reste sur le téléphone.
- **Hors-ligne** : une fois installée, l'appli fonctionne sans réseau (sauf la recherche Wikisource et la génération de nouvel audio Azure).

## Développement

```bash
npm install
npm run dev       # serveur local, accessible depuis le téléphone sur le même Wi-Fi
npm run build     # version de production dans dist/
npm test          # tests automatiques (analyse Wikisource, sauvegarde, playlists…)
npm run seed      # régénère src/seed.json (poèmes d'exemple) depuis Wikisource
npm run seed2     # complète src/seed-2.json (109 poèmes à découvrir) depuis Wikisource
```

Il faut Node 18 ou plus récent. Sur ce PC, le `node` par défaut est en version 14 : lancer les commandes avec
`PATH=/usr/bin:$PATH npm …`.

### Organisation du code

Voir [ARCHITECTURE.md](ARCHITECTURE.md).

## Publication

Chaque envoi sur la branche `main` publie l'appli sur GitHub Pages
(workflow `.github/workflows/deploy.yml`), à condition que les tests passent. Dans les réglages du dépôt, *Pages* › *Source* doit être sur **GitHub Actions**.

## Installation sur l'iPhone

1. Ouvrir l'adresse de l'appli dans **Safari**.
2. Toucher **Partager**, puis **Sur l'écran d'accueil**.
3. Toujours ouvrir l'appli depuis cette icône : elle a sa propre mémoire, distincte de celle de Safari.

Pour de meilleures voix : *Réglages* › *Accessibilité* › *Contenu énoncé* › *Voix* › *Français*, puis télécharger une voix
*Améliorée* ou *Premium*.

## Crédits

Les textes viennent de Wikisource (licence CC BY-SA) et sont du domaine public.
