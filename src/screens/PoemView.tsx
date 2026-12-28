import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, setRating, setStatus, type Status } from '../db';
import { back, go } from '../hooks';
import { useHiddenVoices } from '../hiddenVoices';
import { azureVoiceName } from '../ssml';
import { findVoice, useVoices, voiceDisplayName } from '../speech';
import { Empty, Segmented, Stars } from '../components/Controls';
import { DownloadIcon } from '../components/DownloadIcon';
import { Icon } from '../components/Icon';
import { PlayerBar, PoemText, usePoemPlayback } from '../components/Poem';
import { PlaylistSheet } from '../components/PlaylistSheet';
import { VoiceSheet } from '../components/VoiceSheet';

export function PoemView({ id, playlistId }: { id: number; playlistId?: number }) {
  const data = useLiveQuery(async () => {
    const poem = await db.poems.get(id);
    if (!poem) return { poem: undefined };
    const [poet, collection] = await Promise.all([
      db.poets.get(poem.poetId),
      poem.collectionId != null ? db.collections.get(poem.collectionId) : undefined,
    ]);
    return { poem, poet, collection };
  }, [id]);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const voices = useVoices();
  const hidden = useHiddenVoices();
  const playback = usePoemPlayback(data?.poem, data?.poet, { playlistId });

  if (!data) return null;
  const { poem, poet, collection } = data;
  if (!poem) {
    return (
      <div className="screen">
        <header className="screen-head with-back">
          <button type="button" className="icon-btn" aria-label="Retour" onClick={() => back()}>
            <Icon name="back" />
          </button>
        </header>
        <Empty title="Ce poème n’existe plus" />
      </div>
    );
  }

  const v = findVoice(voices, playback.voice, hidden);
  const voiceLabel = azureVoiceName(playback.voice) ?? (v ? voiceDisplayName(v) : 'Voix');
  const sample = poem.text
    .split('\n')
    .filter((l) => l.trim())
    .slice(0, 2)
    .join(' ');

  return (
    <div className="screen poem-screen">
      <header className="screen-head with-back">
        <button type="button" className="icon-btn" aria-label="Retour" onClick={() => back()}>
          <Icon name="back" />
        </button>
        <span className="spacer" />
        <button type="button" className="icon-btn" aria-label="Ajouter à une playlist" onClick={() => setPlaylistOpen(true)}>
          <Icon name="playlist" />
        </button>
        <button type="button" className="icon-btn" aria-label="Modifier" onClick={() => go(`/modifier/${poem.id}`)}>
          <Icon name="edit" />
        </button>
      </header>

      <div className="poem-head">
        <h1 className="poem-title">
          {poem.title}
          <DownloadIcon poemId={poem.id!} size={22} />
        </h1>
        <p className="byline">
          {poet && (
            <button type="button" className="link-btn" onClick={() => go(`/poete/${poet.id}`)}>
              {poet.name}
            </button>
          )}
          {collection && (
            <>
              {' · '}
              <em>{collection.title}</em>
              {collection.year && ` (${collection.year})`}
            </>
          )}
        </p>
      </div>

      <div className="poem-meta">
        <Segmented<Status>
          value={poem.status}
          onChange={(s) => setStatus(poem.id!, s)}
          options={[
            { value: 'inbox', label: 'À découvrir' },
            { value: 'kept', label: 'Gardé' },
            { value: 'discarded', label: 'Viré' },
          ]}
        />
        <Stars value={poem.rating} onChange={(n) => setRating(poem.id!, n)} />
      </div>

      <PoemText poem={poem} onLineTap={playback.playFrom} />
      <p className="hint center">Touchez un vers pour commencer la lecture à cet endroit.</p>
      {poem.sourceUrl && (
        <p className="source">
          Source :{' '}
          <a href={poem.sourceUrl} target="_blank" rel="noreferrer">
            Wikisource
          </a>{' '}
          (CC BY-SA)
        </p>
      )}

      <PlayerBar playback={playback} onVoice={() => setVoiceOpen(true)} voiceLabel={voiceLabel} />

      {playlistOpen && <PlaylistSheet poemId={poem.id!} onClose={() => setPlaylistOpen(false)} />}
      {voiceOpen && (
        <VoiceSheet
          poem={poem}
          poet={poet}
          sample={sample}
          initialScope={playback.source === 'global' ? 'poem' : playback.source}
          onClose={() => setVoiceOpen(false)}
        />
      )}
    </div>
  );
}
