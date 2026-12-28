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

/** Wikisource limite le débit (erreur 429) : un appel à la fois, espacé, en respectant l'attente demandée. */
const directFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  for (let i = 0; ; i++) {
    await pause(1500);
    const res = await directFetch(url, { ...init, headers: { 'User-Agent': 'poem-seed-script/1.0 (node fetch)' } });
    if (i >= 6 || (res.status !== 429 && res.status < 500)) return res;
    const wait = Number(res.headers.get('retry-after')) || 15 * (i + 1);
    console.log(`  … ${res.status}, attente de ${wait} s`);
    await pause(wait * 1000);
  }
};

const out: ImportedPoem[] = [];
const missing: string[] = [];
for (const [author, verse, prefer] of WANTED) {
  // Sans ponctuation : la recherche exacte de MediaWiki l'ignore.
  const phrase = verse.replace(/[,;:.!?]/g, ' ').replace(/\s+/g, ' ').trim();
  const seen = new Set<string>();
  const preferred = (title: string) => Number(!!prefer && title.startsWith(prefer));
  let found: ImportedPoem | null = null;
  for (const q of [prefer && `"${phrase}" prefix:${prefer}/`, `"${phrase}" ${author}`, `${phrase} ${author}`]) {
    if (!q || found) continue;
    const titles = (await search(q)).map((r) => r.title).filter((t) => !seen.has(t) && !t.endsWith('/Texte entier'));
    for (const title of titles.sort((a, b) => preferred(b) - preferred(a)).slice(0, 5)) {
      seen.add(title);
      const page = await fetchPageHtml(title).catch(() => null);
      const poem = page && parsePoemPage(page.html, page.title, parser);
      if (!poem || !letters(poem.author).includes(letters(author))) continue;
      if (!letters(poem.text.split('\n').slice(0, 2).join(' ')).startsWith(letters(verse))) continue;
      found = poem;
      break;
    }
  }
  if (found) {
    out.push(found);
    console.log(`✓ ${found.author} | ${found.title} | ${found.collection} (${found.year}) | ${found.text.split('\n').filter(Boolean).length} vers`);
  } else {
    missing.push(`${author} — ${verse}`);
    console.log(`✗ ${author} — ${verse}\n    pages vues : ${[...seen].join(' ; ')}`);
  }
}
writeFileSync('src/seed-2.json', JSON.stringify(out, null, 2) + '\n');
console.log(`\n${out.length} poèmes écrits, ${missing.length} introuvables`);
