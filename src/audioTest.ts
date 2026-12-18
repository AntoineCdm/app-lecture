/**
 * Test de lecture en arrière-plan : vérifie qu'un fichier audio joué par un élément
 * <audio> continue écran verrouillé dans l'appli installée, et qu'on peut enchaîner
 * plusieurs fichiers sans intervention (préalable aux voix premium).
 *
 * Le son est fabriqué ici (WAV) : 3 extraits de 15 s, une cloche par seconde,
 * de plus en plus aiguë d'un extrait à l'autre.
 */
import { useSyncExternalStore } from 'react';
import { player } from './speech';

const RATE = 22050;
const CLIP_SECONDS = 15;
const NOTES = [440, 554.37, 659.25]; // la, do#, mi
const LOG_KEY = 'audio-test-log';

function wav(samples: Float32Array): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([buf], { type: 'audio/wav' });
}

function bellClip(freq: number): Blob {
  const out = new Float32Array(RATE * CLIP_SECONDS);
  for (let sec = 0; sec < CLIP_SECONDS; sec++) {
    const start = sec * RATE;
    for (let i = 0; i < RATE * 0.8; i++) {
      const t = i / RATE;
      const env = Math.exp(-t * 5) * Math.min(1, t * 200);
      out[start + i] = 0.3 * env * (Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(2 * Math.PI * freq * 2 * t));
    }
  }
  return wav(out);
}

/* ------------------------------------------------------------------ */

export interface AudioTestState {
  running: boolean;
  log: string[];
}

let state: AudioTestState = { running: false, log: loadLog() };
const listeners = new Set<() => void>();
let audio: HTMLAudioElement | null = null;
let urls: string[] = [];

function loadLog(): string[] {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function set(patch: Partial<AudioTestState>) {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(state.log));
  } catch {
    /* sans importance */
  }
  listeners.forEach((l) => l());
}

function log(msg: string) {
  const time = new Date().toLocaleTimeString('fr-FR');
  set({ log: [...state.log, `${time} — ${msg}`] });
}

function onVisibility() {
  log(document.visibilityState === 'hidden' ? 'écran verrouillé / appli en arrière-plan' : 'appli de nouveau visible');
}

export function startAudioTest() {
  stopAudioTest(true);
  player.close(); // la voix Safari et l'audio ne doivent pas se marcher dessus
  set({ running: true, log: [] });
  urls = NOTES.map((f) => URL.createObjectURL(bellClip(f)));

  // Un seul élément réutilisé : c'est ce qui permet à iOS d'enchaîner en arrière-plan.
  const el = new Audio();
  audio = el;
  let index = 0;
  const playClip = (i: number) => {
    index = i;
    el.src = urls[i];
    el.play().then(
      () => log(`extrait ${i + 1}/3 commence`),
      (e: Error) => log(`extrait ${i + 1} : lecture refusée (${e.name})`),
    );
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `Test arrière-plan — extrait ${i + 1}/3`,
        artist: 'À voix haute',
        artwork: [{ src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    }
  };
  el.addEventListener('ended', () => {
    log(`extrait ${index + 1} terminé`);
    if (index + 1 < urls.length) playClip(index + 1);
    else {
      log('✅ test terminé : les 3 extraits ont été joués');
      stopAudioTest(true);
    }
  });
  el.addEventListener('pause', () => !el.ended && audio === el && log('pause'));
  el.addEventListener('error', () => log(`erreur audio (${el.error?.code ?? '?'})`));

  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => el.play());
    navigator.mediaSession.setActionHandler('pause', () => el.pause());
    navigator.mediaSession.setActionHandler('nexttrack', () => index + 1 < urls.length && playClip(index + 1));
    navigator.mediaSession.setActionHandler('previoustrack', () => playClip(Math.max(0, index - 1)));
  }
  document.addEventListener('visibilitychange', onVisibility);
  log('test lancé');
  playClip(0);
}

export function stopAudioTest(silent = false) {
  if (audio) {
    const el = audio;
    audio = null;
    el.pause();
    el.removeAttribute('src');
    el.load();
    if (!silent) log('test arrêté');
  }
  document.removeEventListener('visibilitychange', onVisibility);
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = null;
    for (const a of ['play', 'pause', 'nexttrack', 'previoustrack'] as const) navigator.mediaSession.setActionHandler(a, null);
  }
  if (state.running) set({ running: false });
}

export function useAudioTest(): AudioTestState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
