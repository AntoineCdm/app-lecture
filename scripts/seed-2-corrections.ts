/**
 * Corrections du deuxième lot, relu à la main : titres illisibles, strophes coupées par un changement
 * de page, coquilles évidentes de la transcription Wikisource. La clé est le début du premier vers.
 */
import type { ImportedPoem } from '../src/wikisource';

const TITLES: Record<string, string> = {
  'J’ai voulu ce matin': 'Les Roses de Saadi',
  'N’écris pas': 'Les Séparés',
  'Pleurez, doux': 'La Jeune Tarentine',
  'Ta douleur': 'Consolation à M. du Périer (extrait)',
  'Marquise': 'Stances à Marquise',
  'Viens, mon beau chat': 'Le Chat',
  'Ne dites pas': 'Ne dites pas : la vie est un joyeux festin',
  'Un petit roseau': 'Un petit roseau m’a suffi',
  'Mon âme a son secret': 'Mon âme a son secret (Sonnet d’Arvers)',
};

/** Nombre de vers par strophe ; le dernier nombre se répète jusqu'à la fin. */
const STANZAS: Record<string, number[]> = {
  'Sous le pont Mirabeau': [4, 2, 4, 2, 4, 2, 4, 2],
  'Frères humains': [10, 10, 10, 5],
  'Comme je descendais': [4],
  'Oui, l’œuvre': [4],
  'Le pré est vénéneux': [7, 5, 3],
  'À Bacharach': [2],
  'Noirs dans la neige': [3],
  'La raison du plus fort': [2, 27],
  'Maître corbeau': [18],
  'Le chêne un jour': [32],
  'Comme on voit': [4, 4, 3, 3],
  'Ce toit tranquille': [6],
  'Murs, ville': [8],
  'La cigale, ayant': [22],
  'La chair est triste': [16],
  'On n’est pas sérieux': [4],
};

const FIXES: [verse: string, from: string, to: string][] = [
  ['Murs, ville', 'Djinns qui passe.\n', 'Djinns qui passe,\n'],
  ['Un pauvre petit grillon', 'l’herbe fleurie.\n', 'l’herbe fleurie,\n'],
  ['Nous n’irons plus', 'du ciel trempés,\n', 'du ciel trempés.\n'],
  ['Au-dessus des étangs', 'Par de la le soleil, par de la les éthers', 'Par delà le soleil, par delà les éthers'],
  ['Au-dessus des étangs', 'Par de la les confins', 'Par delà les confins'],
  ['Au-dessus des étangs', 'miasmes morbides\n', 'miasmes morbides ;\n'],
  ['Homme libre, toujours', 'chériras la mer\n', 'chériras la mer !\n'],
  ['Bientôt nous plongerons', 'quelque part.…', 'quelque part…'],
  ['Sur la bruyère', 'longue infiniment.\n', 'longue infiniment,\n'],
  ['Sur la bruyère', 'Voici le vent.\nLe vent sauvage', 'Voici le vent,\nLe vent sauvage'],
  ['Sur la bruyère', 'Les sceaux de fer', 'Les seaux de fer'],
  ['Sur la bruyère', 'Les sceaux et', 'Les seaux et'],
  ['Sur la bruyère', 'loques falote\n', 'loques falotes\n'],
  ['Salut ! bois', 'qu’elle expire.\nS exhale', 'qu’elle expire,\nS’exhale'],
  ['Ah ! comme la neige', 'où-vis-je', 'où vis-je'],
  ['Quand vous serez', 'vieille accroupie.', 'vieille accroupie,'],
  ['Elle est retrouvée', 'Ame sentinelle', 'Âme sentinelle'],
  ['Je suis venu', 'calme orphelin.', 'calme orphelin,'],
  ['Je suis venu', 'Gaspart', 'Gaspard'],
  ['Ce toit tranquille', 'Qui de la mort fait un sein', 'Qui de la mort fais un sein'],
  ['Pleurez, doux', 'noeuds', 'nœuds'],
];

const letters = (s: string) => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[^a-z]/g, '');

export function correct(poem: ImportedPoem): ImportedPoem {
  const start = letters(poem.text.slice(0, 80));
  const is = (verse: string) => start.startsWith(letters(verse));

  let lines = poem.text
    .replace(/'/g, '’')
    .replace(/\.{3}/g, '…')
    .replace(/(\S)([!?;:])/g, (m, a: string, b: string) => (/[\s!?…]/.test(a) ? m : `${a}\u00a0${b}`))
    .split('\n')
    .map((l) => l.replace(/[ \u00a0]+\d+$/, ''))
    // Astérisques, lignes de points, numéros de partie et dates ne se lisent pas.
    .filter((l) => !l.trim() || (/\p{L}/u.test(l) && !/^[IVX]+\.?$|^(\d+ )?\p{L}+ 1\d{3}\.$/u.test(l.trim())));
  // Lettrine : « LA Cigale », « J’Ai voulu ».
  lines[0] = lines[0]
    .replace(/^(\p{Lu})(\p{Lu}+)(?=[ ,])/u, (_, a: string, b: string) => a + b.toLowerCase())
    .replace(/^(\p{Lu}’)(\p{Lu})/u, (_, a: string, b: string) => a + b.toLowerCase());

  const sizes = Object.entries(STANZAS).find(([verse]) => is(verse))?.[1];
  if (sizes) {
    const verses = lines.filter((l) => l.trim());
    lines = [];
    for (let i = 0; verses.length; i++) lines.push(...verses.splice(0, sizes[Math.min(i, sizes.length - 1)]), '');
  }
  let text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  for (const [verse, from, to] of FIXES) {
    if (!is(verse)) continue;
    if (!text.includes(from) && !text.includes(to)) throw new Error(`Correction sans objet : ${from}`);
    text = text.replace(from, to);
  }

  const title =
    Object.entries(TITLES).find(([verse]) => is(verse))?.[1] ??
    poem.title.replace(/ \((?!«)[^)]*\)$/, '');
  return { ...poem, title, collection: poem.collection.replace(/ \(recueil\)$/, ''), text };
}
