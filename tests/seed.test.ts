/** Poèmes proposés d'office : ajout unique, sans doublon ni modification de la bibliothèque. */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { addPoem, db, deletePoem, getSetting, putSetting } from '../src/db';
import { addMissingPoems, SEED_BATCHES, seedNewPoems } from '../src/seed';

const [first, second] = SEED_BATCHES;
const all = SEED_BATCHES.flat();
const add = (p: (typeof all)[number], over = {}) =>
  addPoem({ title: p.title, poet: p.author, collection: p.collection, year: p.year, text: p.text, status: 'kept', sourceUrl: p.sourceUrl, ...over });

beforeEach(() => Promise.all(db.tables.map((table) => table.clear())));

test('première installation : tous les lots arrivent dans « À découvrir »', async () => {
  assert.equal(await seedNewPoems(), all.length);
  assert.equal(await db.poems.where('status').equals('inbox').count(), all.length);
  assert.equal(await seedNewPoems(), 0);
});

test('appli déjà installée : seul le nouveau lot est ajouté, le reste est intact', async () => {
  // Le premier lot a été proposé, puis presque tout supprimé : il ne doit pas revenir.
  const id = await add(first[0]);
  await db.poems.update(id, { rating: 5 });
  await putSetting('seeded', true);
  const before = await db.poems.get(id);

  assert.equal(await seedNewPoems(), second.length);
  assert.deepEqual(await db.poems.get(id), before);
  assert.equal(await db.poems.count(), second.length + 1);
  assert.equal(await getSetting('seeded', 0), SEED_BATCHES.length);
});

test('un poème supprimé ne revient pas au lancement suivant', async () => {
  await seedNewPoems();
  const poem = await db.poems.where('sourceUrl').equals(second[0].sourceUrl).first();
  await deletePoem(poem!.id!);
  assert.equal(await seedNewPoems(), 0);
  assert.equal(await db.poems.count(), all.length - 1);
});

test('un poème déjà importé d’une autre édition n’est pas ajouté en double', async () => {
  const [verse, ...rest] = second[0].text.split('\n');
  await add(second[0], { sourceUrl: 'https://exemple.fr/autre', text: [verse.toUpperCase().replace(/[,;.!]/g, ' '), ...rest].join('\n') });
  assert.equal(await addMissingPoems(second), second.length - 1);
});

test('le deuxième lot respecte la demande, sans doublon ni texte vide', () => {
  const by = (name: string) => second.filter((p) => p.author === name);
  assert.ok(second.length >= 100, `${second.length} poèmes`);
  assert.ok(by('Charles Baudelaire').length >= 20);
  assert.ok(by('Arthur Rimbaud').length >= 10);
  assert.ok(new Set(second.map((p) => p.author)).size >= 20);
  for (const title of ['La Fontaine de sang', 'L’Ennemi']) assert.ok(by('Charles Baudelaire').some((p) => p.title === title), title);
  assert.equal(new Set(all.map((p) => p.sourceUrl)).size, all.length);
  for (const p of second) {
    assert.ok(p.title && p.author && p.sourceUrl.startsWith('https://fr.wikisource.org/wiki/'), p.title);
    assert.ok(p.text.split('\n').filter((l) => l.trim()).length >= 8, `${p.title} : texte trop court`);
    assert.doesNotMatch(p.text, /[<>{}[\]|�]|&\w+;/, p.title);
  }
});
