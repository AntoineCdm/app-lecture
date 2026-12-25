/** Surlignage estimé des voix sans repères (OpenAI) et saisie de la région Azure. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateMarks, findGaps } from '../src/align';
import { normalizeRegion, DEFAULT_VOICE } from '../src/db';
import { AZURE_VOICES, buildChunks, isOpenAiVoice } from '../src/ssml';

const RATE = 8000;
const onyx = { ...DEFAULT_VOICE, voiceURI: 'azure:en-US-OnyxMultilingualNeural', pitch: 1.3 };

/** Fausse voix : un son par mot, débit irrégulier, virgules marquées ; renvoie aussi les vrais débuts. */
function speak(verses: string[], pause: number, stanzaEvery = 0, stanzaPause = 0) {
  const parts: [number, boolean][] = [[0.15, false]];
  const starts: number[] = [];
  let at = 0.15;
  const add = (s: number, sound: boolean) => {
    parts.push([s, sound]);
    at += s;
  };
  verses.forEach((v, k) => {
    if (k) add(stanzaEvery && k % stanzaEvery === 0 ? stanzaPause : pause, false);
    starts.push(at);
    v.split(/(?<=,)/).forEach((bit, i) => {
      if (i) add(0.16, false);
      add(bit.length * 0.065 * [1, 1.2, 0.85, 1.1][k % 4], true);
    });
  });
  add(0.4, false);
  const samples = new Float32Array(Math.round(at * RATE));
  let n = 0;
  for (const [s, sound] of parts) {
    const end = Math.min(samples.length, n + Math.round(s * RATE));
    for (; n < end; n++) samples[n] = sound ? 0.3 * Math.sin(n * 0.35) : 0;
  }
  return { samples, starts, duration: at };
}

const VERSES = [
  'Souvent, pour s’amuser, les hommes d’équipage',
  'Prennent des albatros, vastes oiseaux des mers,',
  'Qui suivent, indolents compagnons de voyage,',
  'Le navire glissant sur les gouffres amers.',
  'À peine les ont-ils déposés sur les planches,',
  'Que ces rois de l’azur, maladroits et honteux,',
  'Laissent piteusement leurs grandes ailes blanches',
  'Comme des avirons traîner à côté d’eux.',
];

function worstError(mode: 'line' | 'stanza') {
  const text = `${VERSES.slice(0, 4).join('\n')}\n\n${VERSES.slice(4).join('\n')}`;
  const [chunk] = buildChunks(text, { ...onyx, mode });
  const { samples, starts, duration } = speak(VERSES, mode === 'line' ? 0.35 : 0.02, 4, 1.1);
  const marks = estimateMarks(chunk.lines, duration, findGaps(samples, RATE));
  assert.deepEqual(marks.map(([l]) => l), [0, 1, 2, 3, 4, 5, 6, 7]);
  return Math.max(...marks.map(([, s], k) => Math.abs(s - starts[k])));
}

test('vers par vers : les débuts estimés tombent sur les pauses', () => {
  const error = worstError('line');
  assert.ok(error < 0.1, `écart maximal ${error} s`);
});

test('strophe entière : sans pause entre les vers, l’estimation reste proche', () => {
  const error = worstError('stanza');
  assert.ok(error < 1, `écart maximal ${error} s`);
});

test('sans silence détecté ou avec un audio trop court, chaque vers garde un repère croissant', () => {
  const [{ lines }] = buildChunks(VERSES.join('\n'), onyx);
  for (const duration of [30, 1]) {
    const times = estimateMarks(lines, duration, []).map(([, s]) => s);
    assert.equal(times.length, 8);
    assert.ok(times.every((t, i) => Number.isFinite(t) && (!i || t > times[i - 1])), times.join(' '));
  }
  assert.deepEqual(estimateMarks([], 3, []), []);
});

test('Onyx : seulement les balises acceptées par les voix OpenAI', () => {
  assert.equal(AZURE_VOICES.filter((v) => isOpenAiVoice({ voiceURI: v.uri })).length, 2);
  const [{ ssml }] = buildChunks('Un,\ndeux.', onyx);
  assert.ok(ssml.includes('<voice name="en-US-OnyxMultilingualNeural">Un,<break time="350ms"/>deux.</voice>'), ssml);
});

test('la région est comprise en français, en anglais ou depuis l’adresse Azure', () => {
  for (const s of ['swedencentral', ' Sweden Central ', 'Suède centrale', 'Suède Centre', 'https://swedencentral.api.cognitive.microsoft.com/']) {
    assert.equal(normalizeRegion(s), 'swedencentral', s);
  }
  assert.equal(normalizeRegion('France Central'), 'francecentral');
  assert.equal(normalizeRegion('West US 2'), 'westus2');
});
