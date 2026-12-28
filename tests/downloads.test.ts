/** Poèmes téléchargés : état affiché, et ordre d'enchaînement en fin de lecture. */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { addPoem, db, DEFAULT_VOICE, getOrCreatePlaylist, putSetting, setInPlaylist, setStatus, type VoiceSettings } from '../src/db';
import { downloadedAfter, FOLLOW_LIMIT, getDownloads } from '../src/downloads';
import { parseRoute, poemPath } from '../src/hooks';
import { silence } from '../src/mp3';
import { audioKey, buildChunks } from '../src/ssml';

const denise: VoiceSettings = { ...DEFAULT_VOICE, voiceURI: 'azure:fr-FR-DeniseNeural' };
const henri: VoiceSettings = { ...denise, voiceURI: 'azure:fr-FR-HenriNeural' };
const iphone: VoiceSettings = { ...DEFAULT_VOICE, voiceURI: 'com.apple.thomas' };

const add = (title: string, poet: string, collection = '', year = '') =>
  addPoem({ title, poet, collection, year, text: `Texte de ${title}.`, status: 'kept' });

async function download(id: number, voice = denise) {
  const { text } = (await db.poems.get(id))!;
  const data = silence(0.1);
  await db.audio.put({ key: audioKey(buildChunks(text, voice)), data, marks: [[0, 0]], bytes: data.length });
}

const after = async (id: number, playlistId?: number) => (await downloadedAfter(id, playlistId)).map((i) => i.title);

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await putSetting('defaultVoice', denise);
});

test('un poème est téléchargé si son audio existe pour le réglage de voix actuel', async () => {
  const id = await add('A', 'Paul Verlaine');
  assert.equal((await getDownloads()).get(id), 'remote');
  await download(id);
  assert.equal((await getDownloads()).get(id), 'downloaded');
  // La vitesse ne change pas l'audio ; la voix, si.
  await db.poems.update(id, { voice: { ...denise, rate: 1.5 } });
  assert.equal((await getDownloads()).get(id), 'downloaded');
  await db.poems.update(id, { voice: henri });
  assert.equal((await getDownloads()).get(id), 'remote');
});

test('un poème lu par une voix de l’iPhone n’a pas d’état', async () => {
  const id = await add('A', 'Paul Verlaine');
  await db.poems.update(id, { voice: iphone });
  assert.equal((await getDownloads()).has(id), false);
});

test('enchaîne dans l’ordre du poète, puis chez le poète suivant, sans les poèmes non téléchargés', async () => {
  const verlaine = await add('Z', 'Paul Verlaine');
  const loose = await add('A', 'Charles Baudelaire');
  const late = await add('B', 'Charles Baudelaire', 'Le Spleen de Paris', '1869');
  const second = await add('D', 'Charles Baudelaire', 'Les Fleurs du mal', '1857');
  const first = await add('C', 'Charles Baudelaire', 'Les Fleurs du mal', '1857');
  await add('Pas téléchargé', 'Arthur Rimbaud');
  for (const id of [verlaine, loose, late, second, first]) await download(id);

  assert.deepEqual(await after(first), ['D', 'B', 'A', 'Z']);
  assert.deepEqual(await after(loose), ['Z']);
  assert.deepEqual(await after(verlaine), []);
});

test('ignore les poèmes virés, mais part bien d’un poème viré', async () => {
  const [a, b, c] = [await add('A', 'Paul Verlaine'), await add('B', 'Paul Verlaine'), await add('C', 'Paul Verlaine')];
  for (const id of [a, b, c]) await download(id);
  await setStatus(b, 'discarded');
  assert.deepEqual(await after(a), ['C']);
  assert.deepEqual(await after(b), ['C']);
});

test('depuis une playlist, suit son ordre et s’arrête à la fin', async () => {
  const [a, b, c] = [await add('A', 'Paul Verlaine'), await add('B', 'Paul Verlaine'), await add('C', 'Paul Verlaine')];
  for (const id of [a, b, c]) await download(id);
  const list = await getOrCreatePlaylist('Soir');
  for (const id of [c, a]) await setInPlaylist(list, id, true);
  assert.deepEqual(await after(c, list), ['A']);
  assert.deepEqual(await after(a, list), []);
  // Poème retiré de la playlist entre-temps : retour à l'ordre du poète.
  assert.deepEqual(await after(b, list), ['C']);
});

test('limite le nombre de poèmes enchaînés', async () => {
  const first = await add('000', 'Paul Verlaine');
  for (let i = 1; i <= FOLLOW_LIMIT + 5; i++) await download(await add(String(i).padStart(3, '0'), 'Paul Verlaine'));
  assert.equal((await after(first)).length, FOLLOW_LIMIT);
});

test('l’adresse d’un poème retient sa playlist', () => {
  assert.deepEqual(parseRoute('#' + poemPath(12, 3)), { name: 'poem', id: 12, playlistId: 3 });
  assert.deepEqual(parseRoute('#' + poemPath(12)), { name: 'poem', id: 12, playlistId: undefined });
});
