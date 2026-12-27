/** Voix masquées : retirées des listes de choix et du choix automatique, sans toucher aux poèmes qui les utilisent. */
import { useSyncExternalStore } from 'react';
import { liveQuery } from 'dexie';
import { getHiddenVoices } from './db';

let hidden: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

/** Suit le réglage enregistré. Appelé une fois, au lancement. */
export function watchHiddenVoices() {
  liveQuery(getHiddenVoices).subscribe({
    next: (uris) => {
      hidden = new Set(uris);
      listeners.forEach((l) => l());
    },
    error: (e) => console.error(e),
  });
}

export const hiddenVoices = () => hidden;

export function useHiddenVoices(): ReadonlySet<string> {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, hiddenVoices);
}
