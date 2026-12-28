import Dexie, { type Table } from 'dexie';

/** Statut de tri d'un poème : à découvrir, gardé ou viré. */
export type Status = 'inbox' | 'kept' | 'discarded';

/** Lecture vers par vers (pauses précises) ou strophe entière (intonation plus fluide). */
export type ReadMode = 'line' | 'stanza';

export interface VoiceSettings {
  /** Identifiant de la voix système ; null = voix française par défaut. */
  voiceURI: string | null;
  /** Nom de la voix, pour la retrouver si l'identifiant change. */
  voiceName?: string;
  /** Vitesse, de 0,5 à 2 (pas de 0,05). */
  rate: number;
  /** Hauteur, de 0,5 à 2. */
  pitch: number;
  /** Pause en fin de vers, en millisecondes. */
  linePause: number;
  /** Pause entre deux strophes, en millisecondes. */
  stanzaPause: number;
  mode: ReadMode;
}

export const DEFAULT_VOICE: VoiceSettings = {
  voiceURI: null,
  rate: 0.9,
  pitch: 1,
  linePause: 350,
  stanzaPause: 1100,
  mode: 'line',
};

export interface Poet {
  id?: number;
  name: string;
  /** Clé de tri (« Baudelaire Charles »). */
  sortName: string;
  voice: VoiceSettings | null;
  createdAt: number;
}

export interface Collection {
  id?: number;
  poetId: number;
  title: string;
  year: string;
}

export interface Poem {
  id?: number;
  title: string;
  poetId: number;
  collectionId: number | null;
  text: string;
  status: Status;
  /** Note de 0 (non noté) à 5. */
  rating: number;
  voice: VoiceSettings | null;
  createdAt: number;
  updatedAt: number;
  sourceUrl: string;
}

/** Liste nommée de poèmes, dans l'ordre de lecture. */
export interface Playlist {
  id?: number;
  name: string;
  poemIds: number[];
  createdAt: number;
}

export interface Preset {
  id?: number;
  name: string;
  voice: VoiceSettings;
}

export interface Setting {
  key: string;
  value: unknown;
}

/** Audio déjà généré par Azure. Propre à ce téléphone, jamais exporté. */
export interface StoredAudio {
  key: string;
  data: Uint8Array;
  /** Début de chaque vers : [index du vers, secondes]. */
  marks: [number, number][];
  bytes: number;
}

class PoetryDB extends Dexie {
  poets!: Table<Poet, number>;
  collections!: Table<Collection, number>;
  poems!: Table<Poem, number>;
  presets!: Table<Preset, number>;
  settings!: Table<Setting, string>;
  audio!: Table<StoredAudio, string>;
  playlists!: Table<Playlist, number>;

  constructor() {
    super('a-voix-haute');
    this.version(1).stores({
      poets: '++id, &name, sortName',
      collections: '++id, poetId, [poetId+title]',
      poems: '++id, title, poetId, collectionId, status, rating, createdAt, sourceUrl',
      presets: '++id, &name',
      settings: '&key',
    });
    // Les tables de la version 1 sont conservées telles quelles.
    this.version(2).stores({ audio: '&key, bytes' });
    this.version(3).stores({ playlists: '++id' });
  }
}

export const db = new PoetryDB();

/* ------------------------------------------------------------------ */
/* Tri à la française                                                  */
/* ------------------------------------------------------------------ */

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
export const compareFr = (a: string, b: string) => collator.compare(a, b);

/** Titre sans ponctuation initiale (« … », guillemets) pour le tri. */
export function titleSortKey(title: string): string {
  return title.replace(/^[\s«»"'’“”….\-—–([]+/, '');
}

/** Première lettre pour l'index alphabétique (accents retirés). */
export function initialOf(text: string): string {
  const c = titleSortKey(text).charAt(0).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
}

/** Poèmes d'un poète par recueil, du plus ancien au plus récent, puis les poèmes sans recueil ; par titre dans chaque groupe. */
export function groupByCollection(poems: Poem[], collections: Collection[]): { collection: Collection | null; poems: Poem[] }[] {
  const byTitle = (list: Poem[]) => list.sort((a, b) => compareFr(titleSortKey(a.title), titleSortKey(b.title)));
  const groups = collections
    .map((c) => ({ collection: c, poems: byTitle(poems.filter((p) => p.collectionId === c.id)) }))
    .filter((g) => g.poems.length)
    .sort((a, b) => (a.collection.year || '9999').localeCompare(b.collection.year || '9999') || compareFr(a.collection.title, b.collection.title));
  const loose = byTitle(poems.filter((p) => p.collectionId == null || !collections.some((c) => c.id === p.collectionId)));
  return loose.length ? [...groups, { collection: null, poems: loose }] : groups;
}

const PARTICLES = new Set(['de', 'du', 'des', "d'", 'd’']);

/** « Gérard de Nerval » → « Nerval Gérard » ; « Jean de La Fontaine » → « La Fontaine Jean ». */
export function sortNameFor(name: string): string {
  const tokens = name.trim().split(/\s+/);
  if (tokens.length < 2) return name.trim();
  let cut = tokens.length - 1;
  for (let i = tokens.length - 2; i >= 1; i--) {
    if (PARTICLES.has(tokens[i].toLowerCase())) {
      cut = i + 1;
      break;
    }
  }
  return [...tokens.slice(cut), ...tokens.slice(0, cut).filter((t) => !PARTICLES.has(t.toLowerCase()))].join(' ');
}

/* ------------------------------------------------------------------ */
/* Écritures                                                           */
/* ------------------------------------------------------------------ */

export async function getOrCreatePoet(name: string): Promise<number> {
  const clean = name.trim() || 'Anonyme';
  const existing = await db.poets.where('name').equalsIgnoreCase(clean).first();
  if (existing) return existing.id!;
  return db.poets.add({ name: clean, sortName: sortNameFor(clean), voice: null, createdAt: Date.now() });
}

export async function getOrCreateCollection(poetId: number, title: string, year = ''): Promise<number | null> {
  const clean = title.trim();
  if (!clean) return null;
  const existing = await db.collections.where({ poetId, title: clean }).first();
  if (existing) {
    if (year && !existing.year) await db.collections.update(existing.id!, { year });
    return existing.id!;
  }
  return db.collections.add({ poetId, title: clean, year: year.trim() });
}

export interface PoemInput {
  title: string;
  poet: string;
  collection: string;
  year: string;
  text: string;
  status: Status;
  sourceUrl?: string;
}

export async function addPoem(input: PoemInput): Promise<number> {
  return db.transaction('rw', db.poets, db.collections, db.poems, async () => {
    const poetId = await getOrCreatePoet(input.poet);
    const collectionId = await getOrCreateCollection(poetId, input.collection, input.year);
    const now = Date.now();
    return db.poems.add({
      title: input.title.trim() || 'Sans titre',
      poetId,
      collectionId,
      text: input.text,
      status: input.status,
      rating: 0,
      voice: null,
      createdAt: now,
      updatedAt: now,
      sourceUrl: input.sourceUrl ?? '',
    });
  });
}

export async function updatePoem(id: number, input: PoemInput): Promise<void> {
  await db.transaction('rw', db.poets, db.collections, db.poems, async () => {
    const before = await db.poems.get(id);
    const poetId = await getOrCreatePoet(input.poet);
    const collectionId = await getOrCreateCollection(poetId, input.collection, input.year);
    await db.poems.update(id, {
      title: input.title.trim() || 'Sans titre',
      poetId,
      collectionId,
      text: input.text,
      status: input.status,
      updatedAt: Date.now(),
    });
    if (before) await cleanupOrphans(before.poetId, before.collectionId);
  });
}

export async function deletePoem(id: number): Promise<void> {
  await db.transaction('rw', db.poets, db.collections, db.poems, db.playlists, async () => {
    const poem = await db.poems.get(id);
    if (!poem) return;
    await db.poems.delete(id);
    await db.playlists.toCollection().modify((p) => {
      p.poemIds = p.poemIds.filter((x) => x !== id);
    });
    await cleanupOrphans(poem.poetId, poem.collectionId);
  });
}

/** Supprime le recueil / le poète devenus vides (on garde un poète qui a un réglage de voix). */
async function cleanupOrphans(poetId: number, collectionId: number | null) {
  if (collectionId != null && (await db.poems.where('collectionId').equals(collectionId).count()) === 0) {
    await db.collections.delete(collectionId);
  }
  if ((await db.poems.where('poetId').equals(poetId).count()) === 0) {
    const poet = await db.poets.get(poetId);
    if (poet && !poet.voice) {
      await db.collections.where('poetId').equals(poetId).delete();
      await db.poets.delete(poetId);
    }
  }
}

export const setStatus = (id: number, status: Status) => db.poems.update(id, { status, updatedAt: Date.now() });
export const setRating = (id: number, rating: number) => db.poems.update(id, { rating, updatedAt: Date.now() });

/* ------------------------------------------------------------------ */
/* Playlists                                                           */
/* ------------------------------------------------------------------ */

const samePlaylistName = (name: string) => (p: Playlist) => compareFr(p.name, name.trim()) === 0;

/** Crée une playlist vide, ou renvoie celle qui porte déjà ce nom. */
export async function getOrCreatePlaylist(name: string): Promise<number> {
  return db.transaction('rw', db.playlists, async () => {
    const existing = await db.playlists.filter(samePlaylistName(name)).first();
    return existing?.id ?? db.playlists.add({ name: name.trim(), poemIds: [], createdAt: Date.now() });
  });
}

/** Renvoie false, sans rien changer, si une autre playlist porte déjà ce nom. */
export async function renamePlaylist(id: number, name: string): Promise<boolean> {
  return db.transaction('rw', db.playlists, async () => {
    const others = await db.playlists.filter(samePlaylistName(name)).toArray();
    if (others.some((p) => p.id !== id)) return false;
    await db.playlists.update(id, { name: name.trim() });
    return true;
  });
}

/** Ajoute le poème à la fin de la playlist, ou l'en retire. */
export async function setInPlaylist(id: number, poemId: number, included: boolean): Promise<void> {
  await db.playlists.where('id').equals(id).modify((p) => {
    const others = p.poemIds.filter((x) => x !== poemId);
    if (!included) p.poemIds = others;
    else if (others.length === p.poemIds.length) p.poemIds = [...others, poemId];
  });
}

/** Poèmes de la playlist, dans l'ordre. Les poèmes virés gardent leur place mais sont masqués. */
export async function getPlaylistPoems(playlist: Playlist): Promise<Poem[]> {
  const poems = await db.poems.bulkGet(playlist.poemIds);
  return poems.filter((p): p is Poem => !!p && p.status !== 'discarded');
}

/** Échange le poème avec son voisin visible : -1 pour monter, 1 pour descendre. */
export async function movePlaylistPoem(id: number, poemId: number, delta: -1 | 1): Promise<void> {
  await db.transaction('rw', db.playlists, db.poems, async () => {
    const playlist = await db.playlists.get(id);
    if (!playlist) return;
    const visible = (await getPlaylistPoems(playlist)).map((p) => p.id!);
    const at = visible.indexOf(poemId);
    const other = visible[at + delta];
    if (at < 0 || other == null) return;
    const poemIds = playlist.poemIds.map((x) => (x === poemId ? other : x === other ? poemId : x));
    await db.playlists.update(id, { poemIds });
  });
}

/* ------------------------------------------------------------------ */
/* Réglages                                                            */
/* ------------------------------------------------------------------ */

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  return row ? (row.value as T) : fallback;
}

export const putSetting = (key: string, value: unknown) => db.settings.put({ key, value });

/** Accès au service de voix Azure Speech. */
export interface AzureConfig {
  key: string;
  /** Région de la ressource, par exemple « francecentral ». */
  region: string;
}

const AZURE_SETTING = 'azureSpeech';

/** Réglages propres à ce téléphone : jamais exportés, et conservés lors d'une restauration. */
const USAGE_SETTING = 'azureUsage';
const LOCAL_SETTINGS = [AZURE_SETTING, USAGE_SETTING];
const isShareable = (s: Setting) => !LOCAL_SETTINGS.includes(s.key);

/** Noms français du portail Azure → identifiant. */
const REGION_NAMES: Record<string, string> = {
  suedecentrale: 'swedencentral',
  suedecentre: 'swedencentral',
  suedecentral: 'swedencentral',
  centredelasuede: 'swedencentral',
  francecentre: 'francecentral',
  centredelafrance: 'francecentral',
  europeouest: 'westeurope',
  europedelouest: 'westeurope',
};

/** Accepte « Sweden Central », « Suède centrale » ou l'adresse du point de terminaison ; renvoie « swedencentral ». */
export function normalizeRegion(input: string): string {
  const host = input.trim().match(/^https?:\/\/([^./]+)/i)?.[1] ?? input;
  const id = host
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return REGION_NAMES[id] ?? id;
}

export async function getAzureConfig(): Promise<AzureConfig | null> {
  const saved = await getSetting<AzureConfig | null>(AZURE_SETTING, null);
  return saved && { ...saved, region: normalizeRegion(saved.region) };
}

export const saveAzureConfig = ({ key, region }: AzureConfig) =>
  putSetting(AZURE_SETTING, { key: key.trim(), region: normalizeRegion(region) });

export const deleteAzureConfig = () => db.settings.delete(AZURE_SETTING);

/** Caractères gratuits par mois (offre F0). */
export const AZURE_FREE_CHARS = 500_000;

interface AzureUsage {
  /** « 2026-12 » */
  month: string;
  chars: number;
}

const currentMonth = () => new Date().toISOString().slice(0, 7);

/** Caractères envoyés à Azure ce mois-ci depuis ce téléphone. */
export async function getAzureUsage(): Promise<number> {
  const usage = await getSetting<AzureUsage | null>(USAGE_SETTING, null);
  return usage?.month === currentMonth() ? usage.chars : 0;
}

export const addAzureUsage = (chars: number) =>
  db.transaction('rw', db.settings, async () => {
    await putSetting(USAGE_SETTING, { month: currentMonth(), chars: (await getAzureUsage()) + chars } satisfies AzureUsage);
  });

export async function getDefaultVoice(): Promise<VoiceSettings> {
  return { ...DEFAULT_VOICE, ...(await getSetting<Partial<VoiceSettings>>('defaultVoice', {})) };
}

const HIDDEN_VOICES_SETTING = 'hiddenVoices';

/** Identifiants des voix masquées (Azure et iPhone). */
export const getHiddenVoices = () => getSetting<string[]>(HIDDEN_VOICES_SETTING, []);

/** Masque ou réaffiche des voix, sans changer les autres. */
export const setVoicesHidden = (uris: string[], hide: boolean) =>
  db.transaction('rw', db.settings, async () => {
    const others = (await getHiddenVoices()).filter((u) => !uris.includes(u));
    await putSetting(HIDDEN_VOICES_SETTING, hide ? [...others, ...uris] : others);
  });

export type VoiceSource = 'poem' | 'poet' | 'global';

/** Réglage effectif : celui du poème, sinon celui du poète, sinon le réglage global. */
export function resolveVoice(
  poem: Poem | undefined,
  poet: Poet | undefined,
  global: VoiceSettings,
): { voice: VoiceSettings; source: VoiceSource } {
  if (poem?.voice) return { voice: { ...DEFAULT_VOICE, ...poem.voice }, source: 'poem' };
  if (poet?.voice) return { voice: { ...DEFAULT_VOICE, ...poet.voice }, source: 'poet' };
  return { voice: global, source: 'global' };
}

/** Enregistre un réglage au niveau demandé. */
export async function saveVoice(source: VoiceSource, voice: VoiceSettings | null, poem?: Poem, poet?: Poet) {
  if (source === 'poem' && poem?.id != null) await db.poems.update(poem.id, { voice });
  else if (source === 'poet' && poet?.id != null) await db.poets.update(poet.id, { voice });
  else if (source === 'global' && voice) await putSetting('defaultVoice', voice);
}

/* ------------------------------------------------------------------ */
/* Sauvegarde / restauration                                           */
/* ------------------------------------------------------------------ */

export interface Backup {
  app: 'a-voix-haute';
  version: 1;
  exportedAt: string;
  poets: Poet[];
  collections: Collection[];
  poems: Poem[];
  presets: Preset[];
  /** Absent des sauvegardes antérieures aux playlists. */
  playlists?: Playlist[];
  settings: Setting[];
}

export async function exportBackup(): Promise<Backup> {
  return {
    app: 'a-voix-haute',
    version: 1,
    exportedAt: new Date().toISOString(),
    poets: await db.poets.toArray(),
    collections: await db.collections.toArray(),
    poems: await db.poems.toArray(),
    presets: await db.presets.toArray(),
    playlists: await db.playlists.toArray(),
    settings: (await db.settings.toArray()).filter(isShareable),
  };
}

export async function importBackup(data: Backup): Promise<void> {
  if (data?.app !== 'a-voix-haute' || !Array.isArray(data.poems)) {
    throw new Error("Ce fichier n'est pas une sauvegarde d'« À voix haute ».");
  }
  await db.transaction('rw', [db.poets, db.collections, db.poems, db.presets, db.playlists, db.settings], async () => {
    await Promise.all([db.poets.clear(), db.collections.clear(), db.poems.clear(), db.presets.clear(), db.playlists.clear()]);
    await db.settings.where('key').noneOf(LOCAL_SETTINGS).delete();
    await db.poets.bulkAdd(data.poets ?? []);
    await db.collections.bulkAdd(data.collections ?? []);
    await db.poems.bulkAdd(data.poems);
    await db.presets.bulkAdd(data.presets ?? []);
    await db.playlists.bulkAdd(data.playlists ?? []);
    await db.settings.bulkAdd((data.settings ?? []).filter(isShareable));
  });
}
