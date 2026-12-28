/**
 * Génère src/seed-2.json (deuxième lot de « À découvrir ») depuis Wikisource, d'après seed-2-list.ts.
 * Un poème n'est retenu que si l'auteur et le premier vers correspondent ; les autres sont signalés.
 * Lancer avec : npm run seed2 (ou npm run seed2 -- --hors-ligne pour réappliquer seulement les corrections)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { DOMParser } from 'linkedom';
import { fetchPageHtml, parsePoemPage, search, type ImportedPoem } from '../src/wikisource';
import { correct } from './seed-2-corrections';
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

const FILE = 'src/seed-2.json';
/** Poèmes déjà récupérés : une reprise ne redemande que les manquants. */
const saved: ImportedPoem[] = JSON.parse(readFileSync(FILE, 'utf8'));
const matches = (p: ImportedPoem, author: string, verse: string) =>
  letters(p.author).includes(letters(author)) && letters(p.text.split('\n').slice(0, 2).join(' ')).startsWith(letters(verse));
/** Coupe ce qui précède le premier vers (épigraphe, numéro), ou null si ce n'est pas le bon poème. */
function cropTo(poem: ImportedPoem, author: string, verse: string): ImportedPoem | null {
  if (!letters(poem.author).includes(letters(author))) return null;
  // Page d'anthologie consacrée à un auteur : plusieurs poèmes à la suite.
  if (letters(poem.title).endsWith(letters(author))) return null;
  const lines = poem.text.split('\n');
  const at = lines.slice(0, 15).findIndex((l, i) => l.trim() && letters(lines.slice(i, i + 3).join(' ')).startsWith(letters(verse)));
  return at < 0 ? null : { ...poem, text: lines.slice(at).join('\n') };
}

const offline = process.argv.includes('--hors-ligne');
const out: ImportedPoem[] = [];
const missing: string[] = [];
for (const [author, verse, prefer] of WANTED) {
  const known = saved.find((p) => matches(p, author, verse));
  if (known) {
    out.push(correct(known));
    continue;
  }
  if (offline) continue;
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
      const raw = page && parsePoemPage(page.html, page.title, parser);
      const poem = raw && cropTo({ ...raw, title: raw.title.replace(/ \([^)]*\)$/, '') }, author, verse);
      if (!poem) {
        if (raw) console.log(`  écarté : ${title} | ${raw.author} | ${raw.text.slice(0, 90).replace(/\n/g, ' / ')}`);
        continue;
      }
      found = correct(poem);
      break;
    }
  }
  if (found) {
    out.push(found);
    writeFileSync(FILE, JSON.stringify(out, null, 2) + '\n');
    console.log(`✓ ${found.author} | ${found.title} | ${found.collection} (${found.year}) | ${found.text.split('\n').filter(Boolean).length} vers`);
  } else {
    missing.push(`${author} — ${verse}`);
    console.log(`✗ ${author} — ${verse}\n    pages vues : ${[...seen].join(' ; ')}`);
  }
}
writeFileSync(FILE, JSON.stringify(out, null, 2) + '\n');
console.log(`\n${out.length} poèmes écrits, ${missing.length} introuvables`);
