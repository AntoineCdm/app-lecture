/**
 * Génère src/seed.json : quelques poèmes du domaine public, téléchargés depuis Wikisource,
 * proposés au premier lancement dans « À découvrir ».
 * Lancer avec : npm run seed
 */
import { writeFileSync } from 'node:fs';
import { DOMParser } from 'linkedom';
import { fetchPageHtml, parsePoemPage, type ImportedPoem } from '../src/wikisource';

const PAGES = [
  'Les Fleurs du mal (1868)/L’Albatros',
  'Les Fleurs du mal (1868)/Correspondances',
  'Poèmes saturniens (1866)/Chanson d’automne',
  'Poèmes saturniens (1866)/Mon rêve familier',
  'Les Contemplations/« Demain, dès l’aube, à l’heure où blanchit la campagne »',
  'Poésies (Rimbaud)/éd. Vanier, 1895/Le Dormeur du val',
  'Les Chimères/El Desdichado',
  'Les Odes (Ronsard)/« Mignonne, allons voir si la rose »',
  'Méditations poétiques (éd. originale 1820)/Le Lac',
  'Les Trophées/Les Conquérants',
];

const out: ImportedPoem[] = [];
for (const title of PAGES) {
  const page = await fetchPageHtml(title);
  const poem = parsePoemPage(page.html, page.title, new DOMParser() as unknown as globalThis.DOMParser);
  if (!poem) {
    console.error('✗ Aucun poème trouvé :', title);
    continue;
  }
  console.log(`✓ ${poem.title} — ${poem.author} — ${poem.collection} (${poem.year}) — ${poem.text.split('\n').length} lignes`);
  out.push(poem);
}
writeFileSync('src/seed.json', JSON.stringify(out, null, 2) + '\n');
console.log(`\n${out.length} poèmes écrits dans src/seed.json`);
