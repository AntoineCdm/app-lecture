import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEFAULT_VOICE, resolveVoice } from './db';
import { dismissToast, go, poemPath, rememberScroll, useDefaultVoice, useRoute, useToast, type Route } from './hooks';
import { preparingLabel } from './components/Poem';
import { player, usePlayer } from './player';
import { Icon } from './components/Icon';
import { Discover } from './screens/Discover';
import { Library, PoetView } from './screens/Library';
import { PlaylistAdd, Playlists, PlaylistView } from './screens/Playlists';
import { Catalogue } from './screens/Catalogue';
import { Add } from './screens/Add';
import { PoemForm } from './screens/PoemForm';
import { Wikisource } from './screens/Wikisource';
import { PoemView } from './screens/PoemView';
import { Settings } from './screens/Settings';

const TABS = [
  { path: '/', label: 'Découvrir', icon: 'discover', match: ['discover'] },
  { path: '/bibliotheque', label: 'Bibliothèque', icon: 'library', match: ['library', 'poet', 'playlists', 'playlist', 'playlistAdd'] },
  { path: '/catalogue', label: 'Catalogue', icon: 'list', match: ['catalogue', 'poem'] },
  { path: '/ajouter', label: 'Ajouter', icon: 'plus', match: ['add', 'new', 'wikisource', 'edit'] },
  { path: '/reglages', label: 'Réglages', icon: 'settings', match: ['settings'] },
];

function scrollKey(route: Route): string {
  if (route.name === 'settings' && route.page) return `settings-${route.page}`;
  return route.name === 'poet' || route.name === 'playlist' ? `${route.name}-${route.id}` : route.name;
}

export function App() {
  const [route, hash] = useRoute();
  const prevKey = useRef(scrollKey(route));
  const [updateReady, setUpdateReady] = useState(false);

  // Mémorise la position de défilement de l'écran qu'on quitte.
  useEffect(() => {
    const onHash = () => {
      rememberScroll(prevKey.current);
    };
    window.addEventListener('hashchange', onHash, { capture: true });
    return () => window.removeEventListener('hashchange', onHash, { capture: true });
  }, []);
  useEffect(() => {
    prevKey.current = scrollKey(route);
    if (!['library', 'catalogue', 'poet', 'playlists', 'playlist'].includes(route.name)) window.scrollTo(0, 0);
  }, [hash]);

  useEffect(() => {
    const onUpdate = () => setUpdateReady(true);
    window.addEventListener('app-update', onUpdate);
    return () => window.removeEventListener('app-update', onUpdate);
  }, []);

  return (
    <>
      {updateReady && (
        <div className="update-banner">
          Nouvelle version disponible.
          <button type="button" className="link-btn" onClick={() => location.reload()}>
            Recharger
          </button>
        </div>
      )}
      <main key={hash}>{renderRoute(route)}</main>
      <MiniPlayer route={route} />
      <ToastView />
      <nav className="tab-bar">
        {TABS.map((t) => {
          const active = t.match.includes(route.name);
          return (
            <button key={t.path} type="button" className={active ? 'active' : ''} aria-current={active ? 'page' : undefined} onClick={() => go(t.path)}>
              <Icon name={t.icon} size={24} filled={active && t.icon === 'discover'} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

function renderRoute(route: Route) {
  switch (route.name) {
    case 'discover':
      return <Discover />;
    case 'library':
      return <Library />;
    case 'poet':
      return <PoetView id={route.id} />;
    case 'playlists':
      return <Playlists />;
    case 'playlist':
      return <PlaylistView id={route.id} />;
    case 'playlistAdd':
      return <PlaylistAdd id={route.id} />;
    case 'catalogue':
      return <Catalogue />;
    case 'add':
      return <Add />;
    case 'new':
      return <PoemForm />;
    case 'edit':
      return <PoemForm id={route.id} />;
    case 'wikisource':
      return <Wikisource />;
    case 'poem':
      return <PoemView id={route.id} playlistId={route.playlistId} />;
    case 'settings':
      return <Settings page={route.page} />;
  }
}

/** Petit lecteur affiché au-dessus des onglets quand un poème est en cours ailleurs. */
function MiniPlayer({ route }: { route: Route }) {
  const state = usePlayer();
  const global = useDefaultVoice();
  const data = useLiveQuery(async () => {
    if (state.poemId == null) return null;
    const poem = await db.poems.get(state.poemId);
    return poem ? { poem, poet: await db.poets.get(poem.poetId) } : null;
  }, [state.poemId]);

  // Pendant une suite, l'écran du poème passe au poème suivant en même temps que la lecture.
  const previousId = useRef(state.poemId);
  useEffect(() => {
    const before = previousId.current;
    previousId.current = state.poemId;
    if (state.queue && state.poemId != null && before !== state.poemId && route.name === 'poem' && route.id === before) {
      go(poemPath(state.poemId, route.playlistId), true);
    }
  }, [state.poemId]);

  // Les poèmes enchaînés sont préparés d'avance : chacun prend la vitesse réglée au moment où il commence.
  const { voice } = resolveVoice(data?.poem, data?.poet, global);
  useEffect(() => {
    if (data && global !== DEFAULT_VOICE) player.setRate(data.poem.id!, voice.rate);
  }, [data?.poem.id, global, voice.rate]);

  const onScreen = (route.name === 'poem' && route.id === state.poemId) || route.name === 'discover';
  if (state.poemId == null || onScreen || !data) return null;

  const toggle = () =>
    player.toggle({
      poemId: data.poem.id!,
      title: data.poem.title,
      poet: data.poet?.name,
      text: data.poem.text,
      voice,
      playlistId: state.playlistId,
    });

  return (
    <div className="mini-player">
      <button type="button" className="mini-info" onClick={() => go(poemPath(data.poem.id!, state.playlistId))}>
        <strong>{data.poem.title}</strong>
        <small>
          {state.preparing
            ? preparingLabel(state.preparing)
            : [data.poet?.name, state.queue && !state.chained && `${state.queue.index + 1} sur ${state.queue.total}`].filter(Boolean).join(' · ')}
        </small>
      </button>
      <button type="button" className="icon-btn" aria-label={state.playing ? 'Pause' : 'Lire'} onClick={toggle}>
        <Icon name={state.playing || state.preparing ? 'pause' : 'play'} size={24} />
      </button>
      <button type="button" className="icon-btn" aria-label="Fermer le lecteur" onClick={() => player.close()}>
        <Icon name="x" size={20} />
      </button>
    </div>
  );
}

function ToastView() {
  const t = useToast();
  if (!t) return null;
  return (
    <div className="toast" role="status" key={t.id}>
      <span>{t.message}</span>
      {t.action && (
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            t.action!.run();
            dismissToast();
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}
