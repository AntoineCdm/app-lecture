import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { watchDownloads } from './downloads';
import { watchHiddenVoices } from './hiddenVoices';
import { seedNewPoems } from './seed';
import './styles.css';

/** Ajoute les nouveaux poèmes à « À découvrir », puis protège les données. */
async function prepareLibrary() {
  await seedNewPoems();
  // Demande au navigateur de ne pas effacer les données (accordé automatiquement une fois installée).
  navigator.storage?.persist?.().catch(() => {});
}

watchHiddenVoices();
watchDownloads();
prepareLibrary().catch((e) => console.error(e));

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
