/** Poèmes « téléchargés » (audio Azure déjà sur le téléphone, avec le réglage de voix actuel) et enchaînement en fin de lecture. */
import { useSyncExternalStore } from 'react';
import { liveQuery } from 'dexie';
import { compareFr, db, getDefaultVoice, getPlaylistPoems, groupByCollection, resolveVoice, type Poem, type Poet, type VoiceSettings } from './db';
import type { PlayItem } from './speech';
import { audioKey, buildChunks, isAzureVoice } from './ssml';

/** Même limite que « Lire à la suite » : au-delà, le fichier audio serait trop lourd. */
export const FOLLOW_LIMIT = 49;

/** `remote` : audio à générer. Un poème lu par une voix de l'iPhone n'a rien à télécharger : il n'a pas d'état. */
export type DownloadState = 'downloaded' | 'remote';

function stateOf(text: string, voice: VoiceSettings, cached: ReadonlySet<string>): DownloadState | undefined {
  if (!isAzureVoice(voice)) return undefined;
  const chunks = buildChunks(text, voice);
  if (!chunks.length) return undefined;
  return cached.has(audioKey(chunks)) ? 'downloaded' : 'remote';
}

const cachedKeys = async () => new Set(await db.audio.toCollection().primaryKeys());

export async function getDownloads(): Promise<Map<number, DownloadState>> {
  const [poems, poets, global, cached] = await Promise.all([db.poems.toArray(), db.poets.toArray(), getDefaultVoice(), cachedKeys()]);
  const poetById = new Map(poets.map((p) => [p.id!, p]));
  const states = new Map<number, DownloadState>();
  for (const p of poems) {
    const state = stateOf(p.text, resolveVoice(p, poetById.get(p.poetId), global).voice, cached);
    if (state) states.set(p.id!, state);
  }
  return states;
}

/** Poèmes placés après celui-ci : dans la playlist, sinon chez le même poète puis chez les suivants, dans l'ordre de la bibliothèque. */
async function poemsAfter(poemId: number, poets: Poet[], playlistId?: number): Promise<Poem[]> {
  const playlist = playlistId != null ? await db.playlists.get(playlistId) : undefined;
  const at = playlist?.poemIds.indexOf(poemId) ?? -1;
  if (playlist && at >= 0) return getPlaylistPoems({ ...playlist, poemIds: playlist.poemIds.slice(at + 1) });

  const [all, collections] = await Promise.all([db.poems.toArray(), db.collections.toArray()]);
  // Le poème en cours sert de point de départ, même s'il est viré.
  const poems = all.filter((p) => p.status !== 'discarded' || p.id === poemId);
  const ordered = [...poets]
    .sort((a, b) => compareFr(a.sortName, b.sortName))
    .flatMap((poet) =>
      groupByCollection(
        poems.filter((p) => p.poetId === poet.id),
        collections.filter((c) => c.poetId === poet.id),
      ).flatMap((g) => g.poems),
    );
  const index = ordered.findIndex((p) => p.id === poemId);
  return index < 0 ? [] : ordered.slice(index + 1);
}

/** Poèmes à enchaîner après celui-ci : uniquement ceux déjà téléchargés, pour ne jamais rien facturer. */
export async function downloadedAfter(poemId: number, playlistId?: number): Promise<PlayItem[]> {
  const [poets, global, cached] = await Promise.all([db.poets.toArray(), getDefaultVoice(), cachedKeys()]);
  const poetById = new Map(poets.map((p) => [p.id!, p]));
  const items: PlayItem[] = [];
  for (const p of await poemsAfter(poemId, poets, playlistId)) {
    const poet = poetById.get(p.poetId);
    const { voice } = resolveVoice(p, poet, global);
    if (stateOf(p.text, voice, cached) !== 'downloaded') continue;
    items.push({ poemId: p.id!, title: p.title, poet: poet?.name, text: p.text, voice, playlistId });
    if (items.length === FOLLOW_LIMIT) break;
  }
  return items;
}

let downloads: ReadonlyMap<number, DownloadState> = new Map();
const listeners = new Set<() => void>();

/** Suit les poèmes, les réglages de voix et l'audio enregistré. Appelé une fois, au lancement. */
export function watchDownloads() {
  liveQuery(getDownloads).subscribe({
    next: (states) => {
      downloads = states;
      listeners.forEach((l) => l());
    },
    error: (e) => console.error(e),
  });
}

export function useDownloadState(poemId: number): DownloadState | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => downloads.get(poemId),
  );
}
