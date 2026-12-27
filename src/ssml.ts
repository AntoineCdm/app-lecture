/** Préparation du texte envoyé à Azure (SSML) : fonctions pures, sans réseau. */
import type { VoiceSettings } from './db';
import { speakable, splitPoem } from './text';

const PREFIX = 'azure:';

export interface AzureVoice {
  /** Identifiant enregistré dans `voiceURI`, comme pour une voix iOS. */
  uri: string;
  name: string;
  label: string;
  /** Voix OpenAI proposée par Azure : ni repères, ni réglage de hauteur. */
  openai?: boolean;
}

const voice = (id: string, name: string, detail: string): AzureVoice => ({
  uri: `${PREFIX}fr-FR-${id}`,
  name: `${name} (Azure)`,
  label: `${name} · ${detail}`,
});

/** Azure les range sous « en-US », mais elles lisent la langue du texte. */
const openaiVoice = (id: string, name: string): AzureVoice => ({
  uri: `${PREFIX}en-US-${id}`,
  name: `${name} (Azure)`,
  label: `${name} · homme · OpenAI`,
  openai: true,
});

export const AZURE_VOICES: AzureVoice[] = [
  voice('DeniseNeural', 'Denise', 'femme'),
  voice('HenriNeural', 'Henri', 'homme'),
  voice('VivienneMultilingualNeural', 'Vivienne', 'femme'),
  voice('RemyMultilingualNeural', 'Rémy', 'homme'),
  voice('LucienMultilingualNeural', 'Lucien', 'homme'),
  voice('BrigitteNeural', 'Brigitte', 'femme'),
  voice('CelesteNeural', 'Céleste', 'femme'),
  voice('CoralieNeural', 'Coralie', 'femme'),
  voice('JacquelineNeural', 'Jacqueline', 'femme'),
  voice('JosephineNeural', 'Joséphine', 'femme'),
  voice('YvetteNeural', 'Yvette', 'femme'),
  voice('AlainNeural', 'Alain', 'homme'),
  voice('ClaudeNeural', 'Claude', 'homme'),
  voice('JeromeNeural', 'Jérôme', 'homme'),
  voice('MauriceNeural', 'Maurice', 'homme'),
  voice('YvesNeural', 'Yves', 'homme'),
  voice('EloiseNeural', 'Éloïse', 'enfant'),
  openaiVoice('OnyxMultilingualNeural', 'Onyx'),
  openaiVoice('OnyxMultilingualNeuralHD', 'Onyx HD'),
];

export const isOpenAiVoice = (v: Pick<VoiceSettings, 'voiceURI'>) => !!AZURE_VOICES.find((x) => x.uri === v.voiceURI)?.openai;

export const isAzureVoice = (v: Pick<VoiceSettings, 'voiceURI'>) => !!v.voiceURI?.startsWith(PREFIX);

export const azureVoiceName = (v: Pick<VoiceSettings, 'voiceURI'>) => AZURE_VOICES.find((x) => x.uri === v.voiceURI)?.name;

/**
 * Réglage à utiliser quand il faut de l'audio Azure : une voix iOS est remplacée par la voix Azure par défaut,
 * ou à défaut par la première voix Azure non masquée.
 */
export function toAzure(v: VoiceSettings, fallback: VoiceSettings, hidden: ReadonlySet<string>): VoiceSettings {
  if (isAzureVoice(v)) return v;
  const uri = isAzureVoice(fallback) ? fallback.voiceURI : (AZURE_VOICES.find((x) => !hidden.has(x.uri)) ?? AZURE_VOICES[0]).uri;
  return { ...v, voiceURI: uri, voiceName: AZURE_VOICES.find((x) => x.uri === uri)?.name };
}

/** Un vers envoyé à la voix. */
export interface SpokenLine {
  index: number;
  chars: number;
  /** Pause demandée avant ce vers, en millisecondes. */
  pause: number;
}

/** Une requête Azure : une partie du poème, avec un repère au début de chaque vers. */
export interface Chunk {
  ssml: string;
  /** Caractères facturés : tout, balises comprises, sauf <speak> et <voice>. */
  chars: number;
  /** Silence à ajouter après cette partie, en millisecondes. */
  pauseAfter: number;
  lines: SpokenLine[];
}

/** Azure coupe l'audio à 10 minutes par requête : les longs poèmes sont envoyés en plusieurs parties. */
const SOFT_LIMIT = 4000; // on coupe à la prochaine strophe
const HARD_LIMIT = 5000; // on coupe même au milieu d'une strophe

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * « Vers par vers » marque une pause après chaque vers ; « strophe entière » laisse la voix enchaîner les vers.
 * La vitesse n'y figure pas : elle se règle à la lecture, sans régénérer l'audio.
 */
export function buildChunks(text: string, v: VoiceSettings): Chunk[] {
  const chunks: Chunk[] = [];
  const openai = isOpenAiVoice(v);
  let lines: SpokenLine[] = [];
  let body = '';
  let size = 0;
  /** Pause due avant le prochain vers lu (null au tout début). */
  let pause: number | null = null;

  const flush = (pauseAfter: number) => {
    if (!body) return;
    const pitch = Math.round((Math.min(1.5, Math.max(0.5, v.pitch)) - 1) * 100);
    const inner = pitch && !openai ? `<prosody pitch="${pitch > 0 ? '+' : ''}${pitch}%">${body}</prosody>` : body;
    chunks.push({
      ssml: `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="fr-FR"><voice name="${v.voiceURI!.slice(PREFIX.length)}">${inner}</voice></speak>`,
      chars: [...inner].length,
      pauseAfter,
      lines,
    });
    lines = [];
    body = '';
    size = 0;
  };

  for (const stanza of splitPoem(text)) {
    stanza.forEach((line, i) => {
      const spoken = speakable(line.text);
      if (!/\p{L}/u.test(spoken)) return;
      if (pause != null) {
        if (size > HARD_LIMIT || (i === 0 && size > SOFT_LIMIT)) flush(pause);
        else body += pause ? `<break time="${pause}ms"/>` : ' ';
      }
      lines.push({ index: line.index, chars: spoken.length, pause: body ? (pause ?? 0) : 0 });
      body += (openai ? '' : `<bookmark mark="${line.index}"/>`) + escapeXml(spoken);
      size += spoken.length;
      pause = v.mode === 'line' ? v.linePause : 0;
    });
    if (pause != null) pause = v.stanzaPause;
  }
  flush(0);
  return chunks;
}

/** Clé de cache : deux réglages qui donnent le même audio ont la même clé (hachage cyrb53). */
export function audioKey(chunks: Chunk[]): string {
  const s = chunks.map((c) => `${c.ssml}|${c.pauseAfter}`).join('\n');
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${s.length}-${(b >>> 0).toString(36)}-${(a >>> 0).toString(36)}`;
}
