import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_VOICE, getDefaultVoice, type VoiceSettings } from './db';

/* ------------------------------------------------------------------ */
/* Navigation (adresses du type #/poeme/12)                             */
/* ------------------------------------------------------------------ */

export type Route =
  | { name: 'discover' }
  | { name: 'library' }
  | { name: 'poet'; id: number }
  | { name: 'playlists' }
  | { name: 'playlist'; id: number }
  | { name: 'playlistAdd'; id: number }
  | { name: 'catalogue' }
  | { name: 'add' }
  | { name: 'new' }
  | { name: 'edit'; id: number }
  | { name: 'wikisource' }
  | { name: 'poem'; id: number; playlistId?: number }
  | { name: 'settings'; page?: SettingsPage };

/** Sous-menus des réglages (`#/reglages/azure`…). */
export const SETTINGS_PAGES = ['voix', 'voix-affichees', 'prereglages', 'iphone', 'azure', 'test', 'sauvegarde', 'installation'] as const;
export type SettingsPage = (typeof SETTINGS_PAGES)[number];

export function parseRoute(hash: string): Route {
  const [, a, b, c, d] = hash.replace(/^#/, '').split('/');
  const id = Number(b);
  switch (a) {
    case 'bibliotheque':
      return { name: 'library' };
    case 'poete':
      return id ? { name: 'poet', id } : { name: 'library' };
    case 'playlists':
      return { name: 'playlists' };
    case 'playlist':
      return id ? { name: 'playlist', id } : { name: 'playlists' };
    case 'playlist-ajouter':
      return id ? { name: 'playlistAdd', id } : { name: 'playlists' };
    case 'catalogue':
      return { name: 'catalogue' };
    case 'ajouter':
      return { name: 'add' };
    case 'nouveau':
      return { name: 'new' };
    case 'modifier':
      return id ? { name: 'edit', id } : { name: 'catalogue' };
    case 'wikisource':
      return { name: 'wikisource' };
    case 'poeme':
      return id ? { name: 'poem', id, playlistId: (c === 'playlist' && Number(d)) || undefined } : { name: 'catalogue' };
    case 'reglages':
      return { name: 'settings', page: SETTINGS_PAGES.find((p) => p === b) };
    default:
      return { name: 'discover' };
  }
}

/** Adresse d'un poème ; ouvert depuis une playlist, il est suivi des poèmes de celle-ci. */
export const poemPath = (id: number, playlistId?: number) => `/poeme/${id}` + (playlistId ? `/playlist/${playlistId}` : '');

export function useRoute(): [Route, string] {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onChange = () => setHash(location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return [parseRoute(hash), hash || '#/'];
}

/** Nombre d'écrans ouverts dans l'appli, pour savoir si « Retour » peut revenir en arrière. */
let depth = 0;

export function go(path: string, replace = false) {
  const hash = path.startsWith('#') ? path : '#' + path;
  if (replace) {
    history.replaceState(null, '', hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    depth++;
    location.hash = hash;
  }
}

/** Retour à l'écran précédent (ou à un écran par défaut si on arrive directement). */
export function back(fallback = '/catalogue') {
  if (depth > 0) {
    depth--;
    history.back();
  } else {
    go(fallback, true);
  }
}

/* ------------------------------------------------------------------ */
/* Position de défilement par écran                                     */
/* ------------------------------------------------------------------ */

const scrollPositions = new Map<string, number>();

export function rememberScroll(key: string) {
  scrollPositions.set(key, window.scrollY);
}

/** Restaure la position de défilement d'un écran une fois son contenu chargé. */
export function useRestoreScroll(key: string, ready: boolean) {
  useLayoutEffect(() => {
    if (ready) window.scrollTo(0, scrollPositions.get(key) ?? 0);
  }, [key, ready]);
}

/* ------------------------------------------------------------------ */
/* État conservé pendant la session (filtres, tri…)                     */
/* ------------------------------------------------------------------ */

export function useSessionState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (v: T) => {
    setValue(v);
    try {
      sessionStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  };
  return [value, set];
}

/* ------------------------------------------------------------------ */
/* Réglage de voix global                                              */
/* ------------------------------------------------------------------ */

export function useDefaultVoice(): VoiceSettings {
  return useLiveQuery(() => getDefaultVoice(), [], DEFAULT_VOICE);
}

/* ------------------------------------------------------------------ */
/* Messages temporaires (« Poème viré — Annuler »)                      */
/* ------------------------------------------------------------------ */

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

let currentToast: Toast | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
const toastListeners = new Set<() => void>();

export function toast(message: string, action?: Toast['action'], duration = 4000) {
  currentToast = { id: Date.now(), message, action };
  toastListeners.forEach((l) => l());
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(dismissToast, duration);
}

export function dismissToast() {
  currentToast = null;
  toastListeners.forEach((l) => l());
}

export function useToast(): Toast | null {
  return useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => currentToast,
  );
}

/* ------------------------------------------------------------------ */
/* Divers                                                              */
/* ------------------------------------------------------------------ */

/** Texte sans accents ni majuscules, pour la recherche. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, "'")
    .toLowerCase();

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
