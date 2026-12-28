/**
 * Génère src/seed-2.json (deuxième lot de « À découvrir ») depuis Wikisource, d'après seed-2-list.ts.
 * Un poème n'est retenu que si l'auteur et le premier vers correspondent ; les autres sont signalés.
 * Lancer avec : npm run seed2
 */
import { writeFileSync } from 'node:fs';
import { DOMParser } from 'linkedom';
import { fetchPageHtml, parsePoemPage, search, type ImportedPoem } from '../src/wikisource';
import { WANTED } from './seed-2-list';

const parser = new DOMParser() as unknown as globalThis.DOMParser;
const letters = (s: string) => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[^a-z]/g, '');
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Réessaie : Wikisource limite le débit des appels automatiques. */
async function retry<T>(run: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      await pause(300);
      return await run();
    } catch (e) {
      if (i >= 4) throw e;
      await pause(3000 * (i + 1));
    }
  }
}

const out: ImportedPoem[] = [];
const missing: string[] = [];
for (const [author, verse, prefer] of WANTED) {
  // Sans ponctuation : la recherche exacte de MediaWiki l'ignore.
  const phrase = verse.replace(/[,;:.!?]/g, ' ').replace(/\s+/g, ' ').trim();
  const titles = new Set<string>();
  for (const q of [prefer && `"${phrase}" prefix:${prefer}/`, `"${phrase}" ${author}`, `${phrase} ${author}`]) {
    if (!q) continue;
    for (const r of await retry(() => search(q))) titles.add(r.title);
    if (titles.size >= 8) break;
  }
  const ranked = [...titles].sort((a, b) => Number(!!prefer && b.startsWith(prefer)) - Number(!!prefer && a.startsWith(prefer)));
  let found: ImportedPoem | null = null;
  for (const title of ranked.slice(0, 12)) {
    const page = await retry(() => fetchPageHtml(title)).catch(() => null);
    const poem = page && parsePoemPage(page.html, page.title, parser);
    if (!poem || !letters(poem.author).includes(letters(author))) continue;
    if (!letters(poem.text.split('\n').slice(0, 2).join(' ')).startsWith(letters(verse))) continue;
    found = poem;
    break;
  }
  if (found) {
    out.push(found);
    console.log(`✓ ${found.author} | ${found.title} | ${found.collection} (${found.year}) | ${found.text.split('\n').filter(Boolean).length} vers`);
  } else {
    missing.push(`${author} — ${verse}`);
    console.log(`✗ ${author} — ${verse}\n    pages vues : ${ranked.slice(0, 12).join(' ; ')}`);
  }
}
writeFileSync('src/seed-2.json', JSON.stringify(out, null, 2) + '\n');
console.log(`\n${out.length} poèmes écrits, ${missing.length} introuvables`);
