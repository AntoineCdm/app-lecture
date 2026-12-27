/** Voix masquées et adresses des sous-menus des réglages. */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { db, DEFAULT_VOICE, exportBackup, getHiddenVoices, importBackup, setVoicesHidden } from '../src/db';
import { parseRoute } from '../src/hooks';
import { findVoice } from '../src/speech';
import { AZURE_VOICES, toAzure } from '../src/ssml';

const ios = (name: string) => ({ name, voiceURI: `ios.${name}`, lang: 'fr-FR' }) as SpeechSynthesisVoice;
const auto = { voiceURI: null };

beforeEach(() => db.settings.clear());

test('masquer puis réafficher une voix ne change pas les autres', async () => {
  await setVoicesHidden(['a', 'b'], true);
  await setVoicesHidden(['b', 'c'], true);
  assert.deepEqual((await getHiddenVoices()).sort(), ['a', 'b', 'c']);
  await setVoicesHidden(['b'], false);
  assert.deepEqual((await getHiddenVoices()).sort(), ['a', 'c']);
});

test('deux changements simultanés sont tous les deux gardés', async () => {
  await Promise.all([setVoicesHidden(['a'], true), setVoicesHidden(['b'], true)]);
  assert.deepEqual((await getHiddenVoices()).sort(), ['a', 'b']);
});

test('les voix masquées font partie de la sauvegarde', async () => {
  await setVoicesHidden(['a'], true);
  const file = await exportBackup();
  await setVoicesHidden(['a'], false);
  await importBackup(file);
  assert.deepEqual(await getHiddenVoices(), ['a']);
});

test('le choix automatique évite les voix masquées, sauf si elles le sont toutes', () => {
  const all = [ios('Amélie'), ios('Thomas')];
  assert.equal(findVoice(all, auto, new Set())?.name, 'Amélie');
  assert.equal(findVoice(all, auto, new Set(['ios.Amélie']))?.name, 'Thomas');
  assert.equal(findVoice(all, auto, new Set(['ios.Amélie', 'ios.Thomas']))?.name, 'Amélie');
});

test('une voix masquée mais choisie reste utilisée', () => {
  assert.equal(findVoice([ios('Amélie'), ios('Thomas')], { voiceURI: 'ios.Thomas' }, new Set(['ios.Thomas']))?.name, 'Thomas');
});

test('la lecture à la suite remplace une voix iOS par une voix Azure non masquée', () => {
  const v = toAzure(DEFAULT_VOICE, DEFAULT_VOICE, new Set([AZURE_VOICES[0].uri]));
  assert.equal(v.voiceURI, AZURE_VOICES[1].uri);
  assert.equal(v.voiceName, AZURE_VOICES[1].name);
});

test('adresses des sous-menus : une page inconnue ramène au menu', () => {
  assert.deepEqual(parseRoute('#/reglages/azure'), { name: 'settings', page: 'azure' });
  assert.deepEqual(parseRoute('#/reglages'), { name: 'settings', page: undefined });
  assert.deepEqual(parseRoute('#/reglages/inconnu'), { name: 'settings', page: undefined });
});
