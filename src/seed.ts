/** Poèmes proposés d'office dans « À découvrir », par lots ajoutés au fil des versions de l'appli. */
import { addPoem, db, getSetting, putSetting } from './db';
import first from './seed.json';
import second from './seed-2.json';
import type { ImportedPoem } from './wikisource';

/** Ne jamais modifier un lot déjà publié : en ajouter un nouveau à la fin. */
export const SEED_BATCHES: ImportedPoem[][] = [first, second];

/** Nombre de lots déjà proposés sur ce téléphone (`true` : premières versions, un seul lot). */
const SEEDED_SETTING = 'seeded';

/** Premier vers réduit à ses lettres : reconnaît un poème importé d'une autre édition. */
function verseKey(text: string): string {
  const verse = text.split('\n').find((l) => l.trim()) ?? '';
  return verse
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[^a-z]/g, '');
}

/** Ajoute à « À découvrir » les poèmes absents de la bibliothèque, sans toucher aux autres. Renvoie leur nombre. */
export async function addMissingPoems(poems: ImportedPoem[]): Promise<number> {
  return db.transaction('rw', db.poets, db.collections, db.poems, async () => {
    const known = await db.poems.toArray();
    const urls = new Set(known.map((p) => p.sourceUrl));
    const verses = new Set(known.map((p) => verseKey(p.text)));
    let added = 0;
    for (const p of poems) {
      if (urls.has(p.sourceUrl) || verses.has(verseKey(p.text))) continue;
      await addPoem({ title: p.title, poet: p.author, collection: p.collection, year: p.year, text: p.text, status: 'inbox', sourceUrl: p.sourceUrl });
      added++;
    }
    return added;
  });
}

/** Au lancement : propose une seule fois chaque nouveau lot, pour qu'un poème supprimé ne revienne pas. */
export async function seedNewPoems(): Promise<number> {
  return db.transaction('rw', db.poets, db.collections, db.poems, db.settings, async () => {
    const done = Number(await getSetting<boolean | number>(SEEDED_SETTING, 0));
    if (done >= SEED_BATCHES.length) return 0;
    const added = await addMissingPoems(SEED_BATCHES.slice(done).flat());
    await putSetting(SEEDED_SETTING, SEED_BATCHES.length);
    return added;
  });
}
