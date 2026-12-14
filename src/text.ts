/** Un vers du poème, avec sa position. */
export interface Line {
  /** Index global du vers dans le poème (0, 1, 2…). */
  index: number;
  /** Numéro de la strophe. */
  stanza: number;
  text: string;
}

/** Découpe un texte en strophes (séparées par une ligne vide) puis en vers. */
export function splitPoem(text: string): Line[][] {
  const stanzas: Line[][] = [];
  let current: Line[] = [];
  let index = 0;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) {
      if (current.length) stanzas.push(current);
      current = [];
      continue;
    }
    current.push({ index: index++, stanza: stanzas.length, text: line });
  }
  if (current.length) stanzas.push(current);
  return stanzas;
}

/** Texte propre pour la synthèse vocale (espaces insécables, tirets décoratifs…). */
export function speakable(line: string): string {
  return line
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/^[\s—–-]+(?=\S)/, '')
    .replace(/\[\d+\]|\(\d+\)$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Premier vers, pour les aperçus et la recherche. */
export function firstLine(text: string): string {
  return text.split('\n').find((l) => l.trim())?.trim() ?? '';
}

/** Normalise un texte collé : fins de ligne, espaces superflus, lignes vides multiples. */
export function normalizePoemText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
}
