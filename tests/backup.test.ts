/** Sauvegarde et restauration, sur une base IndexedDB simulée en mémoire. */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { addPoem, db, DEFAULT_VOICE, exportBackup, getAzureConfig, importBackup, putSetting, saveAzureConfig, type Backup } from '../src/db';

const input = (title: string, poet: string) => ({
  title,
  poet,
  collection: 'Recueil',
  year: '1868',
  text: 'Un,\ndeux.',
  status: 'kept' as const,
});

/** Contenu de la base, sans la date d'export. */
const content = async () => ({ ...(await exportBackup()), exportedAt: '' });

/** Passe par le texte JSON, comme le fichier enregistré sur le téléphone. */
const asFile = async () => JSON.parse(JSON.stringify(await exportBackup())) as Backup;

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  const id = await addPoem(input('L’Albatros', 'Charles Baudelaire'));
  await db.poems.update(id, { rating: 5, voice: { ...DEFAULT_VOICE, rate: 0.75 } });
  await db.presets.add({ name: 'Lent', voice: { ...DEFAULT_VOICE, rate: 0.6 } });
  await putSetting('defaultVoice', { rate: 1.1 });
});

test('restaure tout le contenu et remplace la bibliothèque actuelle', async () => {
  const before = await content();
  const file = await asFile();
  assert.equal(file.poems.length, 1);

  await db.poems.clear();
  await db.presets.clear();
  await putSetting('defaultVoice', { rate: 2 });
  await addPoem(input('Autre poème', 'Paul Verlaine'));

  await importBackup(file);
  assert.deepEqual(await content(), before);
});

test('on peut ajouter un poème au même poète après une restauration', async () => {
  await importBackup(await asFile());
  await addPoem(input('Correspondances', 'Charles Baudelaire'));
  assert.equal(await db.poems.count(), 2);
  assert.equal(await db.poets.count(), 1);
  assert.equal(await db.collections.count(), 1);
});

test('accepte une sauvegarde sans préréglages ni réglages', async () => {
  const { presets: _presets, settings: _settings, ...partial } = await asFile();
  await importBackup(partial as Backup);
  assert.equal(await db.poems.count(), 1);
  assert.equal(await db.presets.count(), 0);
});

test('refuse un fichier étranger sans toucher à la bibliothèque', async () => {
  const before = await content();
  for (const bad of [null, {}, { app: 'autre', poems: [] }, { app: 'a-voix-haute' }]) {
    await assert.rejects(importBackup(bad as unknown as Backup), /n'est pas une sauvegarde/);
  }
  assert.deepEqual(await content(), before);
});

test('une sauvegarde abîmée échoue sans effacer la bibliothèque', async () => {
  const before = await content();
  const file = await asFile();
  file.poems.push(file.poems[0]); // identifiant en double : l'écriture échoue après l'effacement
  await assert.rejects(importBackup(file));
  assert.deepEqual(await content(), before);
});

test('la clé Azure n’est jamais exportée, et une restauration la conserve', async () => {
  await saveAzureConfig({ key: ' cle-secrete ', region: 'France Central' });
  const file = await asFile();
  assert.ok(!JSON.stringify(file).includes('cle-secrete'));

  // Même si un fichier contient une autre clé, celle du téléphone reste en place.
  file.settings.push({ key: 'azureSpeech', value: { key: 'autre-cle', region: 'westeurope' } });
  await importBackup(file);
  assert.deepEqual(await getAzureConfig(), { key: 'cle-secrete', region: 'francecentral' });
});
