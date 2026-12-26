/** Génération de l'audio par Azure Speech, avec cache : un même texte n'est jamais payé deux fois. */
import { addAzureUsage, db, DEFAULT_VOICE, getAzureConfig, type AzureConfig, type VoiceSettings } from './db';
import { audioFrames, concat, secondsOf, silence } from './mp3';
import { estimateMarks, findGaps } from './align';
import { audioKey, AZURE_VOICES, buildChunks, type Chunk } from './ssml';
import type { Clip, Mark } from './timeline';

export class AzureError extends Error {
  /** `retry` : limite de débit ou coupure passagère, il suffit d'attendre. */
  constructor(
    message: string,
    readonly retry = false,
    /** Message d'origine du service, pour le diagnostic. */
    readonly details = '',
  ) {
    super(message);
  }
}

/** Traduit les messages techniques du service. */
export function explain(details: string): AzureError {
  if (/unsupported voice|voice.*not (found|supported)/i.test(details)) {
    return new AzureError('Cette voix n’est pas proposée dans la région de votre ressource Azure.', false, details);
  }
  // Avant « quota » : le texte d'une erreur 429 peut contenir ce mot.
  if (/\b429\b|too many requests|throttl/i.test(details)) {
    return new AzureError('Azure refuse pour l’instant (erreur 429) : voix saturée dans cette région, ou trop de demandes.', true, details);
  }
  if (/quota/i.test(details)) return new AzureError('Quota Azure épuisé.', false, details);
  if (/401|403|authentication|forbidden|1006/i.test(details)) {
    return new AzureError('Azure ne répond pas : vérifiez la clé, la région et la connexion.', false, details);
  }
  return new AzureError(`Erreur Azure : ${details.slice(0, 160) || 'inconnue'}`);
}

/** Sans repères fournis par la voix, les débuts de vers sont estimés d'après l'audio. */
async function withMarks(clip: Clip, chunk: Chunk): Promise<Clip> {
  if (clip.marks.length) return clip;
  let gaps: ReturnType<typeof findGaps> = [];
  try {
    // decodeAudioData vide le tampon qu'on lui confie : on lui donne une copie.
    const audio = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(clip.data.slice().buffer as ArrayBuffer);
    gaps = findGaps(audio.getChannelData(0), audio.sampleRate);
  } catch (e) {
    console.warn('Analyse des silences impossible :', e);
  }
  return { ...clip, marks: estimateMarks(chunk.lines, secondsOf(clip.data), gaps) };
}

async function synthesize(ssml: string, cfg: AzureConfig): Promise<Clip> {
  // Le SDK est lourd : il n'est chargé qu'à la première génération.
  const sdk = await import('microsoft-cognitiveservices-speech-sdk');
  const config = sdk.SpeechConfig.fromSubscription(cfg.key, cfg.region);
  config.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3;
  const synth = new sdk.SpeechSynthesizer(config, null);
  const marks: Mark[] = [];
  synth.bookmarkReached = (_s, e) => marks.push([Number(e.text), e.audioOffset / 1e7]); // unité : 100 ns
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const audio = await new Promise<ArrayBuffer>((resolve, reject) => {
      timer = setTimeout(() => reject(new AzureError('Azure n’a pas répondu à temps.')), 90_000);
      synth.speakSsmlAsync(
        ssml,
        (r) => (r.reason === sdk.ResultReason.SynthesizingAudioCompleted ? resolve(r.audioData) : reject(explain(r.errorDetails ?? ''))),
        (e) => reject(explain(String(e))),
      );
    });
    return { data: audioFrames(new Uint8Array(audio)), marks };
  } finally {
    clearTimeout(timer);
    synth.close();
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * L'erreur 429 a deux causes : trop de demandes par minute (20 en offre gratuite), ou une voix momentanément
 * saturée dans la région. Dans les deux cas, on réessaie en attendant de plus en plus.
 */
export async function withRetry<T>(run: () => Promise<T>, delays: number[], cancelled = () => false): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (e) {
      if (!(e instanceof AzureError && e.retry) || attempt >= delays.length || cancelled()) throw e;
      await wait(delays[attempt]);
      if (cancelled()) throw e;
    }
  }
}

const GENERATION_DELAYS = [3_000, 8_000, 15_000, 30_000];
const CHECK_DELAYS = [2_000, 5_000, 10_000];

/** Audio d'un texte : depuis le cache, sinon généré. `cacheOnly` renvoie null plutôt que d'appeler Azure. */
export async function getClip(
  text: string,
  voice: VoiceSettings,
  { cacheOnly = false, cancelled = () => false }: { cacheOnly?: boolean; cancelled?: () => boolean } = {},
): Promise<Clip | null> {
  const chunks = buildChunks(text, voice);
  if (!chunks.length) return null;
  const key = audioKey(chunks);
  const cached = await db.audio.get(key);
  if (cached) return { data: cached.data, marks: cached.marks };
  if (cacheOnly) return null;

  const cfg = await getAzureConfig();
  if (!cfg) throw new AzureError('Clé Azure absente : ajoutez-la dans Réglages.');
  if (!navigator.onLine) throw new AzureError('Pas de connexion, et ce poème n’est pas encore enregistré.');

  const parts: Uint8Array[] = [];
  const marks: Mark[] = [];
  let at = 0;
  for (const chunk of chunks) {
    if (cancelled()) return null;
    const raw = await withRetry(() => synthesize(chunk.ssml, cfg), GENERATION_DELAYS, cancelled);
    await addAzureUsage(chunk.chars);
    const clip = await withMarks(raw, chunk);
    clip.marks.forEach(([line, s]) => marks.push([line, at + s]));
    const gap = silence(chunk.pauseAfter / 1000);
    parts.push(clip.data, gap);
    at += secondsOf(clip.data) + secondsOf(gap);
  }
  const data = concat(parts);
  // Stockage plein : la lecture reste possible, seul le cache manque.
  await db.audio.put({ key, data, marks, bytes: data.length }).catch((e) => console.warn('Cache audio :', e));
  return { data, marks };
}

/** Essaie vraiment la clé et la région enregistrées, sans passer par le cache (quelques caractères facturés). */
export async function checkAccess(): Promise<{ ok: boolean; message: string }> {
  const cfg = await getAzureConfig();
  if (!cfg) return { ok: false, message: 'Aucune clé enregistrée.' };
  const attempt = async (uri: string) => {
    const [chunk] = buildChunks('Bonjour.', { ...DEFAULT_VOICE, voiceURI: uri });
    try {
      await withRetry(() => synthesize(chunk.ssml, cfg), CHECK_DELAYS);
      await addAzureUsage(chunk.chars);
      return '';
    } catch (e) {
      const { message, details } = e as AzureError;
      return details ? `${message} Réponse d’Azure : « ${details.slice(0, 200)} »` : message;
    }
  };
  const where = `région « ${cfg.region} », clé …${cfg.key.slice(-4)}`;
  const results: { name: string; error: string }[] = [];
  for (const v of AZURE_VOICES.filter((x) => x.openai)) results.push({ name: v.name, error: await attempt(v.uri) });
  const accepted = results.filter((r) => !r.error).map((r) => r.name);
  const refused = results.filter((r) => r.error).map((r) => `${r.name} refusée : ${r.error}`);
  if (accepted.length) return { ok: true, message: [`Accès validé (${where}). Disponible : ${accepted.join(', ')}.`, ...refused].join('\n') };
  const standard = await attempt(AZURE_VOICES[0].uri);
  if (!standard) return { ok: true, message: [`Accès validé (${where}) avec les voix françaises.`, ...refused].join('\n') };
  return { ok: false, message: `Accès refusé (${where}). ${standard}` };
}

/** Ce qu'il reste à générer pour lire ces poèmes. */
export async function pendingCost(items: { text: string; voice: VoiceSettings }[]): Promise<{ poems: number; chars: number }> {
  const all = items.map((i) => buildChunks(i.text, i.voice)).filter((c) => c.length);
  const cached = new Set(await db.audio.where('key').anyOf(all.map(audioKey)).primaryKeys());
  const missing = all.filter((c) => !cached.has(audioKey(c)));
  return { poems: missing.length, chars: missing.flat().reduce((n, c) => n + c.chars, 0) };
}

export async function audioCacheBytes(): Promise<number> {
  return ((await db.audio.orderBy('bytes').keys()) as number[]).reduce((a, b) => a + b, 0);
}
