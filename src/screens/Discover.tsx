import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, setRating, setStatus, type Status } from '../db';
import { go, isIOS, isStandalone, toast } from '../hooks';
import { player } from '../player';
import { Empty, Stars } from '../components/Controls';
import { DownloadIcon } from '../components/DownloadIcon';
import { Icon } from '../components/Icon';
import { PoemText, preparingLabel, usePoemPlayback } from '../components/Poem';

/** Ici, on trie un poème à la fois : la lecture ne passe pas au suivant. */
const ALONE = { alone: true };

export function Discover() {
  const inbox = useLiveQuery(() => db.poems.where('status').equals('inbox').sortBy('createdAt'));
  const poets = useLiveQuery(() => db.poets.toArray(), [], []);
  const collections = useLiveQuery(() => db.collections.toArray(), [], []);
  const [index, setIndex] = useState(0);
  const [hideInstall, setHideInstall] = useState(() => localStorage.getItem('hideInstall') === '1');

  const list = inbox ?? [];
  const i = list.length ? index % list.length : 0;
  const poem = list[i];
  const poet = poets.find((p) => p.id === poem?.poetId);
  const collection = collections.find((c) => c.id === poem?.collectionId);
  const playback = usePoemPlayback(poem, poet, ALONE);

  const decide = async (status: Status) => {
    if (!poem?.id) return;
    const id = poem.id;
    if (playback.isCurrent) player.close();
    await setStatus(id, status);
    toast(status === 'kept' ? 'Gardé dans la bibliothèque' : 'Poème viré', {
      label: 'Annuler',
      run: () => setStatus(id, 'inbox'),
    });
  };

  const installBanner = !hideInstall && isIOS() && !isStandalone() && (
    <div className="banner">
      <p>
        <strong>Installez l’appli :</strong> touchez <Icon name="share" size={16} /> <em>Partager</em>, puis{' '}
        <em>« Sur l’écran d’accueil »</em>.
      </p>
      <button
        type="button"
        className="icon-btn"
        aria-label="Masquer"
        onClick={() => {
          localStorage.setItem('hideInstall', '1');
          setHideInstall(true);
        }}
      >
        <Icon name="x" size={18} />
      </button>
    </div>
  );

  if (!inbox) return null;

  if (!poem) {
    return (
      <div className="screen">
        <header className="screen-head">
          <h1>À découvrir</h1>
        </header>
        {installBanner}
        <Empty title="Plus rien à découvrir">
          <p>Ajoutez des poèmes depuis Wikisource ou collez vos textes : ils arriveront ici pour être triés.</p>
          <div className="stack">
            <button type="button" className="btn primary" onClick={() => go('/wikisource')}>
              <Icon name="globe" size={18} /> Chercher sur Wikisource
            </button>
            <button type="button" className="btn secondary" onClick={() => go('/nouveau')}>
              <Icon name="paste" size={18} /> Coller un poème
            </button>
          </div>
        </Empty>
      </div>
    );
  }

  return (
    <div className="screen discover">
      <header className="screen-head">
        <h1>À découvrir</h1>
        <span className="counter">
          {i + 1} / {list.length}
        </span>
      </header>
      {installBanner}

      <article className="card">
        <button type="button" className="card-title" onClick={() => go(`/poeme/${poem.id}`)}>
          <h2>
            {poem.title}
            <DownloadIcon poemId={poem.id!} size={20} />
          </h2>
          <p className="byline">
            {poet?.name}
            {collection && (
              <>
                {' · '}
                <em>{collection.title}</em>
                {collection.year && ` (${collection.year})`}
              </>
            )}
          </p>
        </button>
        <PoemText poem={poem} onLineTap={playback.playFrom} />
      </article>

      <div className="decide-bar">
        <Stars value={poem.rating} onChange={(n) => setRating(poem.id!, n)} size={28} />
        <div className="decide-row">
          <button type="button" className="decide discard" onClick={() => decide('discarded')}>
            <Icon name="x" size={22} />
            <span>Je vire</span>
          </button>
          <button type="button" className="play-btn" aria-label={playback.playing ? 'Pause' : 'Écouter'} onClick={playback.toggle}>
            <Icon name={playback.playing || playback.preparing ? 'pause' : 'play'} size={28} />
          </button>
          <button type="button" className="decide keep" onClick={() => decide('kept')}>
            <Icon name="heart" size={22} />
            <span>Je garde</span>
          </button>
        </div>
        {playback.preparing && <p className="player-status">{preparingLabel(playback.preparing)}</p>}
        <div className="decide-links">
          <button type="button" className="link-btn" onClick={() => go(`/poeme/${poem.id}`)}>
            Voix et vitesse…
          </button>
          {list.length > 1 && (
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                if (playback.isCurrent) player.stop();
                setIndex(i + 1);
                window.scrollTo(0, 0);
              }}
            >
              Passer pour l’instant →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
