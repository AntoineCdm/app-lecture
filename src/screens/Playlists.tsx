import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { compareFr, db, getOrCreatePlaylist, getPlaylistPoems, movePlaylistPoem, renamePlaylist, setInPlaylist, titleSortKey } from '../db';
import { back, fold, go, poemPath, toast, useRestoreScroll } from '../hooks';
import { Empty, MiniStars, Segmented } from '../components/Controls';
import { DownloadIcon } from '../components/DownloadIcon';
import { Icon } from '../components/Icon';
import { CheckRow } from '../components/PlaylistSheet';
import { startQueue } from '../queue';

const plural = (n: number) => `${n} poème${n > 1 ? 's' : ''}`;

/** Bascule entre les deux vues de la bibliothèque. */
export function LibraryTabs({ value }: { value: 'poets' | 'playlists' }) {
  return (
    <Segmented
      value={value}
      onChange={(v) => v !== value && go(v === 'poets' ? '/bibliotheque' : '/playlists', true)}
      options={[
        { value: 'poets', label: 'Poètes' },
        { value: 'playlists', label: 'Playlists' },
      ]}
    />
  );
}

/** Liste des playlists. */
export function Playlists() {
  const data = useLiveQuery(async () => {
    const playlists = await db.playlists.toArray();
    const counts = await Promise.all(playlists.map(async (p) => (await getPlaylistPoems(p)).length));
    return playlists.map((playlist, i) => ({ playlist, count: counts[i] })).sort((a, b) => compareFr(a.playlist.name, b.playlist.name));
  });
  useRestoreScroll('playlists', !!data);
  if (!data) return null;

  const create = async () => {
    const name = window.prompt('Nom de la playlist :')?.trim();
    if (name) go(`/playlist/${await getOrCreatePlaylist(name)}`);
  };

  return (
    <div className="screen">
      <header className="screen-head">
        <h1>Bibliothèque</h1>
        <button type="button" className="icon-btn" aria-label="Nouvelle playlist" onClick={create}>
          <Icon name="plus" />
        </button>
      </header>
      <LibraryTabs value="playlists" />
      {!data.length ? (
        <Empty title="Aucune playlist">
          <p>Une playlist réunit des poèmes de votre choix, à lire à la suite.</p>
          <button type="button" className="btn primary" onClick={create}>
            Nouvelle playlist
          </button>
        </Empty>
      ) : (
        <ul className="list">
          {data.map(({ playlist, count }) => (
            <li key={playlist.id}>
              <button type="button" className="row" onClick={() => go(`/playlist/${playlist.id}`)}>
                <span className="row-main">
                  <span className="row-title">{playlist.name}</span>
                  <span className="row-sub">{plural(count)}</span>
                </span>
                <Icon name="chevron" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Contenu d'une playlist : lecture à la suite, ordre, retrait. */
export function PlaylistView({ id }: { id: number }) {
  const data = useLiveQuery(async () => {
    const playlist = await db.playlists.get(id);
    if (!playlist) return { playlist: undefined, poems: [], poets: new Map<number, string>() };
    const poems = await getPlaylistPoems(playlist);
    const poets = await db.poets.bulkGet(poems.map((p) => p.poetId));
    return { playlist, poems, poets: new Map(poets.flatMap((p) => (p ? [[p.id!, p.name] as const] : []))) };
  }, [id]);
  const [editing, setEditing] = useState(false);
  useRestoreScroll(`playlist-${id}`, !!data);

  if (!data) return null;
  const { playlist, poems, poets } = data;
  if (!playlist) {
    return (
      <div className="screen">
        <header className="screen-head with-back">
          <button type="button" className="icon-btn" aria-label="Retour" onClick={() => back('/playlists')}>
            <Icon name="back" />
          </button>
        </header>
        <Empty title="Cette playlist n’existe plus" />
      </div>
    );
  }
  const hidden = playlist.poemIds.length - poems.length;

  const rename = async () => {
    const name = window.prompt('Nom de la playlist :', playlist.name)?.trim();
    if (name && !(await renamePlaylist(id, name))) toast('Une autre playlist porte déjà ce nom.');
  };
  const remove = async () => {
    if (!window.confirm(`Supprimer la playlist « ${playlist.name} » ? Les poèmes restent dans la bibliothèque.`)) return;
    await db.playlists.delete(id);
    back('/playlists');
  };

  return (
    <div className="screen">
      <header className="screen-head with-back">
        <button type="button" className="icon-btn" aria-label="Retour" onClick={() => back('/playlists')}>
          <Icon name="back" />
        </button>
        <h1 className="small">{playlist.name}</h1>
        <button type="button" className="icon-btn" aria-label={editing ? 'Terminer' : 'Modifier'} onClick={() => setEditing(!editing)}>
          <Icon name={editing ? 'check' : 'edit'} />
        </button>
      </header>

      {!editing && poems.length > 1 && (
        <button type="button" className="btn primary wide" onClick={() => startQueue(poems)}>
          <Icon name="play" size={16} /> Lire à la suite
        </button>
      )}
      <button type="button" className="btn secondary wide" onClick={() => go(`/playlist-ajouter/${id}`)}>
        <Icon name="plus" size={18} /> Ajouter des poèmes
      </button>

      {!poems.length && <Empty title="Playlist vide" />}
      <ul className="list">
        {poems.map((p, i) => (
          <li key={p.id}>
            {editing ? (
              <div className="row row-edit">
                <span className="row-main">
                  <span className="row-title">{p.title}</span>
                  <span className="row-sub">{poets.get(p.poetId)}</span>
                </span>
                <button type="button" className="icon-btn" aria-label={`Monter : ${p.title}`} disabled={i === 0} onClick={() => movePlaylistPoem(id, p.id!, -1)}>
                  <Icon name="up" />
                </button>
                <button type="button" className="icon-btn" aria-label={`Descendre : ${p.title}`} disabled={i === poems.length - 1} onClick={() => movePlaylistPoem(id, p.id!, 1)}>
                  <Icon name="down" />
                </button>
                <button type="button" className="icon-btn" aria-label={`Retirer : ${p.title}`} onClick={() => setInPlaylist(id, p.id!, false)}>
                  <Icon name="x" />
                </button>
              </div>
            ) : (
              <button type="button" className="row" onClick={() => go(poemPath(p.id!, id))}>
                <span className="row-main">
                  <span className="row-title">{p.title}</span>
                  <span className="row-sub">{poets.get(p.poetId)}</span>
                </span>
                <MiniStars value={p.rating} />
                <DownloadIcon poemId={p.id!} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {hidden > 0 && <p className="hint">{plural(hidden)} masqué{hidden > 1 ? 's' : ''} : viré{hidden > 1 ? 's' : ''} depuis l’ajout.</p>}

      {editing && (
        <div className="stack">
          <button type="button" className="btn secondary wide" onClick={rename}>
            <Icon name="edit" size={18} /> Renommer la playlist
          </button>
          <button type="button" className="btn danger wide" onClick={remove}>
            <Icon name="trash" size={18} /> Supprimer la playlist
          </button>
        </div>
      )}
    </div>
  );
}

/** Choix des poèmes d'une playlist, dans toute la bibliothèque. */
export function PlaylistAdd({ id }: { id: number }) {
  const [q, setQ] = useState('');
  const playlist = useLiveQuery(() => db.playlists.get(id), [id]);
  const rows = useLiveQuery(async () => {
    const [poems, poets] = await Promise.all([db.poems.toArray(), db.poets.toArray()]);
    const names = new Map(poets.map((p) => [p.id!, p.name]));
    return poems
      .filter((p) => p.status !== 'discarded')
      .sort((a, b) => compareFr(titleSortKey(a.title), titleSortKey(b.title)))
      .map((p) => ({ id: p.id!, title: p.title, poet: names.get(p.poetId) ?? '', search: fold(`${p.title} ${names.get(p.poetId) ?? ''}`) }));
  });
  if (!playlist || !rows) return null;
  const needle = fold(q.trim());
  const shown = rows.filter((r) => r.search.includes(needle));

  return (
    <div className="screen">
      <header className="screen-head with-back">
        <button type="button" className="icon-btn" aria-label="Retour" onClick={() => back(`/playlist/${id}`)}>
          <Icon name="back" />
        </button>
        <h1 className="small">Ajouter à « {playlist.name} »</h1>
        <button type="button" className="icon-btn" aria-label="Terminer" onClick={() => back(`/playlist/${id}`)}>
          <Icon name="check" />
        </button>
      </header>
      <div className="search">
        <Icon name="search" size={18} />
        <input type="search" placeholder="Titre, poète…" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
        {q && (
          <button type="button" className="icon-btn" aria-label="Effacer" onClick={() => setQ('')}>
            <Icon name="x" size={16} />
          </button>
        )}
      </div>
      {!shown.length && <Empty title={q ? 'Aucun résultat' : 'Aucun poème'} />}
      <ul className="list">
        {shown.map((r) => (
          <li key={r.id}>
            <CheckRow title={r.title} sub={r.poet} extra={<DownloadIcon poemId={r.id} />} checked={playlist.poemIds.includes(r.id)} onChange={(on) => setInPlaylist(id, r.id, on)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
