import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { compareFr, db, getOrCreatePlaylist, setInPlaylist } from '../db';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

/** Choix des playlists qui contiennent un poème. */
export function PlaylistSheet({ poemId, onClose }: { poemId: number; onClose: () => void }) {
  const playlists = useLiveQuery(async () => (await db.playlists.toArray()).sort((a, b) => compareFr(a.name, b.name)));

  const create = async () => {
    const name = window.prompt('Nom de la playlist :')?.trim();
    if (name) await setInPlaylist(await getOrCreatePlaylist(name), poemId, true);
  };

  return (
    <Sheet title="Playlists" onClose={onClose}>
      {playlists && !playlists.length && <p className="hint">Aucune playlist pour l’instant.</p>}
      <ul className="list">
        {playlists?.map((p) => (
          <li key={p.id}>
            <CheckRow title={p.name} checked={p.poemIds.includes(poemId)} onChange={(on) => setInPlaylist(p.id!, poemId, on)} />
          </li>
        ))}
      </ul>
      <button type="button" className="btn secondary wide" onClick={create}>
        <Icon name="plus" size={18} /> Nouvelle playlist
      </button>
    </Sheet>
  );
}

/** Ligne de liste à cocher. */
export function CheckRow({
  title,
  sub,
  extra,
  checked,
  onChange,
}: {
  title: string;
  sub?: string;
  extra?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button type="button" className="row static" aria-pressed={checked} onClick={() => onChange(!checked)}>
      <span className="row-main">
        <span className="row-title">{title}</span>
        {sub && <span className="row-sub">{sub}</span>}
      </span>
      {extra}
      <span className="row-check">
        <Icon name="check" size={16} />
      </span>
    </button>
  );
}
