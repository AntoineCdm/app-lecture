/**
 * Moteur de secours : synthèse vocale du navigateur (voix de l'iPhone dans Safari).
 * Le poème est lu vers par vers (ou strophe par strophe), ce qui permet de surligner
 * le vers en cours et de régler précisément les pauses.
 */
import { useSyncExternalStore } from 'react';
import type { VoiceSettings } from './db';
import { hiddenVoices } from './hiddenVoices';
import { speakable, splitPoem } from './text';

export const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

/* ------------------------------------------------------------------ */
/* Voix disponibles                                                    */
/* ------------------------------------------------------------------ */

let voices: SpeechSynthesisVoice[] = [];
const voiceListeners = new Set<() => void>();

function refreshVoices() {
  const next = speechSynthesis.getVoices();
  if (next.length !== voices.length || next.some((v, i) => v.voiceURI !== voices[i]?.voiceURI)) {
    voices = next;
    voiceListeners.forEach((l) => l());
  }
}

if (speechSupported) {
  refreshVoices();
  speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  // Safari charge parfois les voix en différé, sans événement.
  let tries = 0;
  const poll = setInterval(() => {
    refreshVoices();
    if (++tries >= 20) clearInterval(poll);
  }, 300);
}

export function useVoices(): SpeechSynthesisVoice[] {
  return useSyncExternalStore(
    (l) => {
      voiceListeners.add(l);
      return () => voiceListeners.delete(l);
    },
    () => voices,
  );
}

/** Voix « Eloquence » d'iOS : amusantes mais très robotiques. */
const ELOQUENCE = ['Eddy', 'Flo', 'Grandma', 'Grandpa', 'Reed', 'Rocko', 'Sandy', 'Shelley', 'Grand-mère', 'Grand-père'];

export type VoiceQuality = 'premium' | 'enhanced' | 'standard' | 'eloquence';

export function voiceQuality(v: SpeechSynthesisVoice): VoiceQuality {
  const id = `${v.voiceURI} ${v.name}`.toLowerCase();
  if (id.includes('premium')) return 'premium';
  if (id.includes('enhanced') || id.includes('amélior') || id.includes('neural') || id.includes('natural')) return 'enhanced';
  if (ELOQUENCE.some((n) => v.name.startsWith(n)) || id.includes('eloquence')) return 'eloquence';
  return 'standard';
}

/** De la meilleure à la moins bonne. */
export const VOICE_QUALITIES: VoiceQuality[] = ['premium', 'enhanced', 'standard', 'eloquence'];

export const QUALITY_LABEL: Record<VoiceQuality, string> = {
  premium: 'Premium',
  enhanced: 'Améliorée',
  standard: 'Standard',
  eloquence: 'Robotique',
};

const QUALITY_RANK: Record<VoiceQuality, number> = { premium: 0, enhanced: 1, standard: 2, eloquence: 3 };

const isFrench = (v: SpeechSynthesisVoice) => /^fr([-_]|$)/i.test(v.lang);

/** Voix françaises, de la meilleure à la moins bonne (France d'abord). */
export function frenchVoices(all: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return all.filter(isFrench).sort((a, b) => {
    const q = QUALITY_RANK[voiceQuality(a)] - QUALITY_RANK[voiceQuality(b)];
    if (q) return q;
    const fa = /fr[-_]FR/i.test(a.lang) ? 0 : 1;
    const fb = /fr[-_]FR/i.test(b.lang) ? 0 : 1;
    return fa - fb || a.name.localeCompare(b.name, 'fr');
  });
}

/** Nom lisible : « Thomas » plutôt que « Thomas (Premium) (Français (France)) ». */
export function voiceDisplayName(v: SpeechSynthesisVoice): string {
  const name = v.name.replace(/\s*\((premium|enhanced|améliorée?|compact)\)/gi, '').replace(/\s*\([^)]*\)\s*$/, '');
  const region = v.lang.replace('_', '-').split('-')[1];
  return region && region.toUpperCase() !== 'FR' ? `${name} (${region.toUpperCase()})` : name;
}

/** Retrouve la voix choisie, même masquée ; sinon la meilleure voix française non masquée. */
export function findVoice(all: SpeechSynthesisVoice[], s: Pick<VoiceSettings, 'voiceURI' | 'voiceName'>, hidden: ReadonlySet<string>) {
  if (s.voiceURI) {
    const exact = all.find((v) => v.voiceURI === s.voiceURI);
    if (exact) return exact;
    const byName = s.voiceName && all.find((v) => v.name === s.voiceName);
    if (byName) return byName;
  }
  const french = frenchVoices(all);
  return french.find((v) => !hidden.has(v.voiceURI)) ?? french[0] ?? null;
}

/* ------------------------------------------------------------------ */
/* Lecteur                                                             */
/* ------------------------------------------------------------------ */

interface Unit {
  text: string;
  /** Index des vers couverts par cette unité. */
  lines: number[];
  /** Position de début de chaque vers dans `text` (pour surligner en mode strophe). */
  offsets: number[];
  pauseAfter: number;
}

export interface PlayItem {
  poemId: number;
  title: string;
  /** Affiché sur l'écran verrouillé. */
  poet?: string;
  text: string;
  voice: VoiceSettings;
  /** Playlist d'où vient le poème : l'enchaînement en suit l'ordre. */
  playlistId?: number;
  /** Ne pas enchaîner sur le poème suivant. */
  alone?: boolean;
}

/** État commun aux deux moteurs de lecture. */
export interface PlayerState {
  poemId: number | null;
  title: string;
  playing: boolean;
  /** Vers en cours de lecture (-1 si aucun). */
  line: number;
  error: string;
  /** Génération de l'audio Azure en cours. */
  preparing: { done: number; total: number } | null;
  /** Position dans une suite de poèmes. */
  queue: { index: number; total: number } | null;
  /** La suite est l'enchaînement automatique des poèmes téléchargés, pas « Lire à la suite ». */
  chained: boolean;
  playlistId?: number;
}

export const INITIAL: PlayerState = { poemId: null, title: '', playing: false, line: -1, error: '', preparing: null, queue: null, chained: false };

type WakeLockSentinelLike = { release: () => Promise<void>; addEventListener: (t: string, f: () => void) => void };

export class SpeechPlayer {
  private state: PlayerState = INITIAL;
  /** Unité (vers ou strophe) en cours. */
  private unit = 0;
  private item: PlayItem | null = null;
  private units: Unit[] = [];
  /** Incrémenté à chaque interruption : les rappels d'une lecture annulée sont ignorés. */
  private gen = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Référence gardée pour éviter que l'énoncé soit libéré pendant la lecture (bug Chrome). */
  current: SpeechSynthesisUtterance | null = null;
  private wakeLock: WakeLockSentinelLike | null = null;

  constructor(private onChange: () => void) {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => this.onVisibility());
    }
  }

  getState = () => this.state;

  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch };
    this.onChange();
  }

  private buildUnits(item: PlayItem) {
    const { linePause, stanzaPause, mode } = item.voice;
    const stanzas = splitPoem(item.text);
    const units: Unit[] = [];
    stanzas.forEach((stanza) => {
      if (mode === 'stanza') {
        let text = '';
        const offsets: number[] = [];
        stanza.forEach((l) => {
          const t = speakable(l.text);
          if (text && t) text += ' ';
          offsets.push(text.length);
          text += t;
        });
        units.push({ text: /\p{L}/u.test(text) ? text : '', lines: stanza.map((l) => l.index), offsets, pauseAfter: stanzaPause });
      } else {
        stanza.forEach((l, i) => {
          const t = speakable(l.text);
          units.push({
            text: /\p{L}/u.test(t) ? t : '',
            lines: [l.index],
            offsets: [0],
            pauseAfter: i === stanza.length - 1 ? stanzaPause : linePause,
          });
        });
      }
    });
    this.units = units;
  }

  private unitForLine(line: number): number {
    const i = this.units.findIndex((u) => u.lines.includes(line));
    return i < 0 ? 0 : i;
  }

  /** Lance (ou reprend) la lecture d'un poème, éventuellement à partir d'un vers. */
  play(item: PlayItem, fromLine?: number) {
    const same = this.state.poemId === item.poemId;
    this.item = item;
    this.buildUnits(item);
    let start = 0;
    if (fromLine != null) start = this.unitForLine(fromLine);
    else if (same && this.state.line >= 0) start = this.unitForLine(this.state.line);
    this.interrupt();
    this.set({ poemId: item.poemId, title: item.title, playing: true, error: '' });
    this.acquireWakeLock();
    this.speakUnit(start);
  }

  pause() {
    this.interrupt();
    this.set({ playing: false });
    this.releaseWakeLock();
  }

  toggle(item: PlayItem) {
    if (this.state.playing && this.state.poemId === item.poemId) this.pause();
    else this.play(item);
  }

  stop() {
    this.pause();
    this.unit = 0;
    this.set({ line: -1 });
  }

  /** Arrête et retire le poème du lecteur. */
  close() {
    this.stop();
    this.item = null;
    this.set(INITIAL);
  }

  /** Vers (ou strophe) précédent / suivant. */
  skip(delta: number) {
    if (!this.item || !this.units.length) return;
    const target = Math.max(0, Math.min(this.units.length - 1, this.unit + delta));
    if (this.state.playing) {
      this.interrupt();
      this.speakUnit(target);
    } else {
      this.unit = target;
      this.set({ line: this.units[target].lines[0] });
    }
  }

  /** Applique un nouveau réglage de voix au poème en cours (repart du vers en cours). */
  updateVoice(poemId: number, voice: VoiceSettings) {
    if (!this.item || this.item.poemId !== poemId) return;
    if (JSON.stringify(voice) === JSON.stringify(this.item.voice)) return;
    this.item = { ...this.item, voice };
    this.buildUnits(this.item);
    const unit = this.state.line >= 0 ? this.unitForLine(this.state.line) : 0;
    this.unit = unit;
    if (this.state.playing) {
      this.interrupt();
      this.speakUnit(unit);
    }
  }

  /** Lit un court extrait pour essayer une voix (met le lecteur en pause). */
  preview(text: string, voice: VoiceSettings) {
    if (!speechSupported) return;
    if (this.state.playing) this.pause();
    speechSynthesis.cancel();
    const u = this.makeUtterance(speakable(text), voice);
    this.current = u;
    speechSynthesis.speak(u);
  }

  private makeUtterance(text: string, voice: VoiceSettings) {
    const u = new SpeechSynthesisUtterance(text);
    const v = findVoice(voices, voice, hiddenVoices());
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    } else {
      u.lang = 'fr-FR';
    }
    u.rate = voice.rate;
    u.pitch = voice.pitch;
    return u;
  }

  private interrupt() {
    this.gen++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (speechSupported && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
  }

  private speakUnit(index: number) {
    const gen = ++this.gen;
    if (!this.item || index >= this.units.length) {
      this.finish();
      return;
    }
    const unit = this.units[index];
    this.unit = index;
    this.set({ line: unit.lines[0] });

    const next = () => {
      if (this.gen !== gen) return;
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.gen === gen) this.speakUnit(index + 1);
      }, unit.pauseAfter);
    };

    if (!unit.text || !speechSupported) {
      next();
      return;
    }
    const u = this.makeUtterance(unit.text, this.item.voice);
    u.onboundary = (e) => {
      if (this.gen !== gen || unit.lines.length < 2) return;
      let k = 0;
      while (k + 1 < unit.offsets.length && unit.offsets[k + 1] <= e.charIndex) k++;
      if (unit.lines[k] !== this.state.line) this.set({ line: unit.lines[k] });
    };
    u.onend = next;
    u.onerror = (e) => {
      if (this.gen !== gen || e.error === 'interrupted' || e.error === 'canceled') return;
      this.set({ playing: false, error: `La voix n'a pas pu lire ce passage (${e.error}).` });
      this.releaseWakeLock();
    };
    this.current = u;
    speechSynthesis.speak(u);
  }

  private finish() {
    this.current = null;
    this.unit = 0;
    this.set({ playing: false, line: -1 });
    this.releaseWakeLock();
  }

  /* L'écran reste allumé pendant la lecture (la voix s'arrête si l'iPhone se verrouille). */
  private async acquireWakeLock() {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } })
        .wakeLock;
      if (wl && !this.wakeLock) {
        this.wakeLock = await wl.request('screen');
        this.wakeLock.addEventListener('release', () => (this.wakeLock = null));
      }
    } catch {
      /* non disponible : tant pis */
    }
  }

  private releaseWakeLock() {
    this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
  }

  private onVisibility() {
    if (document.visibilityState !== 'visible' || !this.state.playing) return;
    if (speechSupported && speechSynthesis.paused) speechSynthesis.resume();
    // Si la lecture a été coupée pendant que l'appli était en arrière-plan, on se met en pause proprement.
    setTimeout(() => {
      if (this.state.playing && !this.timer && !speechSynthesis.speaking && !speechSynthesis.pending) {
        this.set({ playing: false });
      }
    }, 400);
    this.acquireWakeLock();
  }
}

/* ------------------------------------------------------------------ */
/* Formats                                                             */
/* ------------------------------------------------------------------ */

export const fmtRate = (n: number) => n.toFixed(2).replace('.', ',') + '×';
export const fmtSeconds = (ms: number) => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
