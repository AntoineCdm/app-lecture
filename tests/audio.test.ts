/** Voix Azure : texte envoyé, assemblage des MP3, repères des vers, cache et compteur. Sans réseau. */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import Dexie from 'dexie';
import { AzureError, explain, getClip, pendingCost, withRetry } from '../src/azure';
import { addAzureUsage, db, DEFAULT_VOICE, exportBackup, getAzureUsage, putSetting } from '../src/db';
import { audioFrames, secondsOf, silence } from '../src/mp3';
import { audioKey, buildChunks, toAzure } from '../src/ssml';
import { buildTimeline, locate, type Mark } from '../src/timeline';

const voice = { ...DEFAULT_VOICE, voiceURI: 'azure:fr-FR-DeniseNeural' };
const POEM = 'Un & un,\ndeux.\n\n***\n\nTrois.';
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

test('vers par vers : repère par vers, pauses réglées, texte échappé, lignes décoratives ignorées', () => {
  const [chunk, ...rest] = buildChunks(POEM, voice);
  assert.equal(rest.length, 0);
  const inner =
    '<bookmark mark="0"/>Un &amp; un,<break time="350ms"/><bookmark mark="1"/>deux.<break time="1100ms"/><bookmark mark="3"/>Trois.';
  assert.ok(chunk.ssml.includes(`<voice name="fr-FR-DeniseNeural">${inner}</voice>`), chunk.ssml);
  assert.equal(chunk.chars, inner.length);
});

test('strophe entière : aucune pause entre deux vers', () => {
  const [{ ssml }] = buildChunks(POEM, { ...voice, mode: 'stanza' });
  assert.ok(ssml.includes('Un &amp; un, <bookmark mark="1"/>deux.<break time="1100ms"/>'), ssml);
});

test('la hauteur est bornée à ce qu’Azure accepte', () => {
  assert.ok(buildChunks('Un.', { ...voice, pitch: 2 })[0].ssml.includes('<prosody pitch="+50%">'));
  assert.ok(buildChunks('Un.', { ...voice, pitch: 0.9 })[0].ssml.includes('<prosody pitch="-10%">'));
});

test('un long poème est découpé sans perdre de vers', () => {
  const stanza = Array.from({ length: 4 }, () => 'Un vers assez long pour remplir la strophe,').join('\n');
  const text = Array.from({ length: 60 }, () => stanza).join('\n\n');
  const chunks = buildChunks(text, voice);
  assert.ok(chunks.length > 1);
  const marks = chunks.flatMap((c) => [...c.ssml.matchAll(/mark="(\d+)"/g)].map((m) => Number(m[1])));
  assert.deepEqual(marks, Array.from({ length: 240 }, (_, i) => i));
  assert.equal(chunks[0].pauseAfter, voice.stanzaPause);
  assert.equal(chunks.at(-1)!.pauseAfter, 0);
});

test('seule la vitesse ne change pas l’audio à générer', () => {
  const key = (patch: object) => audioKey(buildChunks(POEM, { ...voice, ...patch }));
  assert.equal(key({ rate: 1.5 }), key({}));
  assert.notEqual(key({ linePause: 400 }), key({}));
  assert.notEqual(key({ voiceURI: 'azure:fr-FR-HenriNeural' }), key({}));
});

test('dans une suite, une voix iOS est remplacée par la voix Azure par défaut', () => {
  const ios = { ...DEFAULT_VOICE, voiceURI: 'com.apple.thomas', rate: 0.7 };
  const henri = { ...DEFAULT_VOICE, voiceURI: 'azure:fr-FR-HenriNeural' };
  assert.equal(toAzure(ios, henri, new Set()).voiceURI, henri.voiceURI);
  assert.equal(toAzure(ios, henri, new Set()).rate, 0.7);
  assert.equal(toAzure(ios, ios, new Set()).voiceURI, voice.voiceURI);
  assert.equal(toAzure(voice, henri, new Set()), voice);
});

test('retire l’étiquette ID3, la trame d’information et les octets parasites', () => {
  const info = silence(0.024);
  info.set(new TextEncoder().encode('Info'), 13);
  const id3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 5, 1, 2, 3, 4, 5]);
  const sound = silence(0.24);
  assert.deepEqual(audioFrames(new Uint8Array([...id3, ...info, ...sound, 0, 0, 0])), sound);
  assert.throws(() => audioFrames(new Uint8Array(500)), /vide ou dans un format/);
});

test('réunit plusieurs poèmes et retrouve le poème et le vers d’après la position', () => {
  const clip = (marks: Mark[]) => ({ data: silence(4.8), marks });
  const { data, segments } = buildTimeline([clip([[0, 0], [1, 2]]), clip([[0, 0.1], [2, 3]])]);
  near(secondsOf(data), segments[1].end);
  const second = segments[1].start;
  assert.ok(second > 7 && second < 7.5);
  assert.deepEqual(locate(segments, 0), { segment: 0, mark: 0 });
  assert.deepEqual(locate(segments, 2), { segment: 0, mark: 1 });
  assert.deepEqual(locate(segments, second - 0.5), { segment: 0, mark: 1 });
  assert.deepEqual(locate(segments, second + 3), { segment: 1, mark: 1 });
  assert.deepEqual(locate(segments, 999), { segment: 1, mark: 1 });
});

test('un poème en cache est relu sans clé, et ne coûte plus rien', async () => {
  const item = { text: POEM, voice };
  assert.equal((await pendingCost([item])).poems, 1);
  await assert.rejects(getClip(POEM, voice), /Clé Azure absente/);
  assert.equal(await getClip(POEM, voice, { cacheOnly: true }), null);

  const data = silence(1);
  await db.audio.put({ key: audioKey(buildChunks(POEM, voice)), data, marks: [[0, 0]], bytes: data.length });
  assert.deepEqual(await pendingCost([item]), { poems: 0, chars: 0 });
  assert.equal((await getClip(POEM, voice))?.data.length, data.length);
});

test('compte les caractères du mois en cours, hors sauvegarde', async () => {
  await putSetting('azureUsage', { month: '2020-01', chars: 999 });
  assert.equal(await getAzureUsage(), 0);
  await addAzureUsage(100);
  await addAzureUsage(20);
  assert.equal(await getAzureUsage(), 120);
  assert.ok(!JSON.stringify(await exportBackup()).includes('azureUsage'));
});

test('seule la limite de débit donne lieu à un nouvel essai', () => {
  assert.equal(explain('websocket error code: 429 Too Many Requests').retry, true);
  assert.equal(explain('429: you have exceeded the quota or rate of requests').retry, true);
  assert.equal(explain('Quota exceeded').retry, false);
  assert.equal(explain('Request id a4291b failed').retry, false);
  assert.match(explain('Unable to contact server. StatusCode: 1006').message, /clé/);
});

test('réessaie une erreur 429, puis abandonne ; n’insiste pas sur une autre erreur', async () => {
  let calls = 0;
  const failing = (times: number, retry: boolean) => async () => {
    if (++calls <= times) throw new AzureError('refus', retry);
    return 'ok';
  };
  assert.equal(await withRetry(failing(2, true), [1, 1]), 'ok');
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(withRetry(failing(9, true), [1, 1]), /refus/);
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(withRetry(failing(9, false), [1, 1]), /refus/);
  assert.equal(calls, 1);
});

test('une bibliothèque de la version 1 garde ses poèmes après la mise à jour', async () => {
  db.close();
  await Dexie.delete('a-voix-haute');
  const old = new Dexie('a-voix-haute');
  old.version(1).stores({
    poets: '++id, &name, sortName',
    collections: '++id, poetId, [poetId+title]',
    poems: '++id, title, poetId, collectionId, status, rating, createdAt, sourceUrl',
    presets: '++id, &name',
    settings: '&key',
  });
  await old.table('poems').add({ title: 'L’Albatros', poetId: 1, text: POEM });
  old.close();

  await db.open();
  assert.equal((await db.poems.toArray())[0].title, 'L’Albatros');
  assert.equal(await db.audio.count(), 0);
});
