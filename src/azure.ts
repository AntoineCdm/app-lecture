/** Génération de l'audio par Azure Speech, avec cache : un même texte n'est jamais payé deux fois. */
import { addAzureUsage, db, DEFAULT_VOICE, getAzureConfig, type AzureConfig, type VoiceSettings } from './db';
import { audioFrames, concat, secondsOf, silence } from './mp3';
import { estimateMarks, findGaps } from './align';
import { audioKey, AZURE_VOICES, buildChunks, isOpenAiVoice, type Chunk } from './ssml';
import type { Clip, Mark } from './timeline';

export class AzureError extends Error {
  /** `retry` : limite de débit ou coupure passagère, il suffit d'attendre. */
  constructor(
    message: string,
    readonly retry = false,
  ) {
    super(message);
  }
}

/** Traduit les messages techniques du service. */
export function explain(details: string): AzureError {
  if (/unsupported voice|voice.*not (found|supported)/i.test(details)) {
    return new AzureError('Cette voix n’est pas proposée dans la région de votre ressource Azure.');
  }
  if (/quota/i.test(details)) return new AzureError('Quota Azure épuisé.');
  if (/429|too many requests|throttl/i.test(details)) return new AzureError('Azure limite le nombre de demandes par minute.', true);
  if (/401|403|authentication|forbidden|1006/i.test(details)) {
    return new AzureError('Azure ne répond pas : vérifiez la clé, la région et la connexion.');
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

/** L'offre gratuite accepte 20 demandes par minute : au-delà, on patiente. */
async function synthesizeWithRetry(ssml: string, cfg: AzureConfig, cancelled: () => boolean): Promise<Clip> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await synthesize(ssml, cfg);
    } catch (e) {
      if (!(e instanceof AzureError && e.retry) || attempt >= 4 || cancelled()) throw e;
      await wait(15_000);
    }
  }
}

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
    const raw = await synthesizeWithRetry(chunk.ssml, cfg, cancelled);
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
      await synthesize(chunk.ssml, cfg);
      await addAzureUsage(chunk.chars);
      return '';
    } catch (e) {
      return (e as Error).message;
    }
  };
  const where = `région « ${cfg.region} », clé …${cfg.key.slice(-4)}`;
  const onyx = await attempt(AZURE_VOICES.find(isOnyx)!.uri);
  if (!onyx) return { ok: true, message: `Accès validé (${where}). La voix Onyx est disponible.` };
  const standard = await attempt(AZURE_VOICES[0].uri);
  if (!standard) return { ok: true, message: `Accès validé (${where}), mais la voix Onyx a été refusée : ${onyx}` };
  return { ok: false, message: `Accès refusé (${where}). ${standard}` };
}

const isOnyx = (v: { uri: string }) => isOpenAiVoice({ voiceURI: v.uri });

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
