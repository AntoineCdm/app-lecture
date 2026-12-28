import { useDownloadState } from '../downloads';
import { Icon } from './Icon';

/** Nuage : audio à générer. Flèche cerclée : audio sur le téléphone. Rien pour une voix de l'iPhone. */
export function DownloadIcon({ poemId, size = 17 }: { poemId: number; size?: number }) {
  const state = useDownloadState(poemId);
  if (!state) return null;
  const label = state === 'downloaded' ? 'Téléchargé' : 'À télécharger';
  return (
    <span className={`download-icon ${state}`} role="img" aria-label={label} title={label}>
      <Icon name={state === 'downloaded' ? 'downloaded' : 'cloud'} size={size} />
    </span>
  );
}
