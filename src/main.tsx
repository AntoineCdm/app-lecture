import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { addPoem, db, getSetting, putSetting } from './db';
import { watchHiddenVoices } from './hiddenVoices';
import seed from './seed.json';
import './styles.css';

/** Au tout premier lancement : quelques poèmes d'exemple dans « À découvrir ». */
async function firstLaunch() {
  if (await getSetting('seeded', false)) return;
  if ((await db.poems.count()) === 0) {
    for (const p of seed) {
      await addPoem({ title: p.title, poet: p.author, collection: p.collection, year: p.year, text: p.text, status: 'inbox', sourceUrl: p.sourceUrl });
    }
  }
  await putSetting('seeded', true);
  // Demande au navigateur de ne pas effacer les données (accordé automatiquement une fois installée).
  navigator.storage?.persist?.().catch(() => {});
}

watchHiddenVoices();
firstLaunch().catch((e) => console.error(e));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker :', e));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) window.dispatchEvent(new Event('app-update'));
    });
  });
}
