/** Playlists : contenu, ordre, noms, sauvegarde. */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import Dexie from 'dexie';
import {
  addPoem,
  db,
  deletePoem,
  exportBackup,
  getOrCreatePlaylist,
  getPlaylistPoems,
  importBackup,
  movePlaylistPoem,
  renamePlaylist,
  setInPlaylist,
  setStatus,
  type Backup,
} from '../src/db';

let list: number;
let a: number, b: number, c: number;

const add = (title: string) => addPoem({ title, poet: 'Paul Verlaine', collection: '', year: '', text: 'Un.', status: 'kept' });
const ids = async () => (await db.playlists.get(list))!.poemIds;
const titles = async () => (await getPlaylistPoems((await db.playlists.get(list))!)).map((p) => p.title);

test('la mise à jour de la base conserve les poèmes déjà enregistrés', async () => {
  await db.delete();
  const old = new Dexie('a-voix-haute');
  old.version(1).stores({
    poets: '++id, &name, sortName',
    collections: '++id, poetId, [poetId+title]',
    poems: '++id, title, poetId, collectionId, status, rating, createdAt, sourceUrl',
    presets: '++id, &name',
    settings: '&key',
  });
  old.version(2).stores({ audio: '&key, bytes' });
  await old.table('poems').add({ title: 'Ancien', poetId: 1, collectionId: null, text: 'Un.', status: 'kept' });
  old.close();

  await db.open();
  assert.deepEqual((await db.poems.toArray()).map((p) => p.title), ['Ancien']);
  assert.equal(await db.playlists.count(), 0);
});

beforeEach(async () => {
  if (!db.isOpen()) await db.open();
  await Promise.all(db.tables.map((t) => t.clear()));
  [a, b, c] = [await add('A'), await add('B'), await add('C')];
  list = await getOrCreatePlaylist(' Soir ');
  for (const id of [c, a, b]) await setInPlaylist(list, id, true);
});

test('garde l’ordre d’ajout, sans doublon', async () => {
  await setInPlaylist(list, c, true);
  assert.deepEqual(await titles(), ['C', 'A', 'B']);
  await setInPlaylist(list, a, false);
  assert.deepEqual(await titles(), ['C', 'B']);
});

test('monte et descend un poème, sans effet aux extrémités', async () => {
  await movePlaylistPoem(list, b, -1);
  assert.deepEqual(await titles(), ['C', 'B', 'A']);
  await movePlaylistPoem(list, c, -1);
  await movePlaylistPoem(list, a, 1);
  assert.deepEqual(await titles(), ['C', 'B', 'A']);
});

test('un poème viré est masqué, puis revient s’il est repris', async () => {
  await setStatus(a, 'discarded');
  assert.deepEqual(await titles(), ['C', 'B']);
  await movePlaylistPoem(list, b, -1); // saute par-dessus le poème masqué
  assert.deepEqual(await titles(), ['B', 'C']);
  await setStatus(a, 'kept');
  assert.deepEqual(await titles(), ['B', 'A', 'C']);
});

test('un poème supprimé quitte les playlists', async () => {
  await deletePoem(a);
  assert.deepEqual(await ids(), [c, b]);
});

test('deux playlists ne peuvent pas porter le même nom', async () => {
  assert.equal(await getOrCreatePlaylist('soir'), list);
  const other = await getOrCreatePlaylist('Matin');
  assert.equal(await renamePlaylist(other, 'SOIR'), false);
  assert.equal((await db.playlists.get(other))!.name, 'Matin');
  assert.equal(await renamePlaylist(list, 'SOIR'), true);
});

test('les playlists sont sauvegardées et restaurées', async () => {
  const file = JSON.parse(JSON.stringify(await exportBackup())) as Backup;
  await db.playlists.clear();
  await importBackup(file);
  assert.deepEqual(await titles(), ['C', 'A', 'B']);
});

test('une ancienne sauvegarde, sans playlists, se restaure', async () => {
  const { playlists: _playlists, ...old } = JSON.parse(JSON.stringify(await exportBackup())) as Backup;
  await importBackup(old as Backup);
  assert.equal(await db.poems.count(), 3);
  assert.equal(await db.playlists.count(), 0);
});
