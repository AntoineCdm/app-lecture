import { useEffect, useMemo, useRef } from 'react';
import { resolveVoice, saveVoice, type Poem, type Poet } from '../db';
import { useDefaultVoice } from '../hooks';
import { fmtRate, player, usePlayer, type PlayItem } from '../speech';
import { splitPoem } from '../text';
import { Stepper } from './Controls';
import { Icon } from './Icon';

/** Réglage effectif d'un poème + commandes de lecture associées. */
export function usePoemPlayback(poem: Poem | undefined, poet: Poet | undefined) {
  const global = useDefaultVoice();
  const { voice, source } = resolveVoice(poem, poet, global);
  const state = usePlayer();
  const item: PlayItem | null = poem?.id != null ? { poemId: poem.id, title: poem.title, text: poem.text, voice } : null;
  const isCurrent = poem?.id != null && state.poemId === poem.id;

  // Le réglage change pendant la lecture : on l'applique tout de suite.
  const voiceKey = JSON.stringify(voice);
  useEffect(() => {
    if (poem?.id != null) player.updateVoice(poem.id, voice);
  }, [poem?.id, voiceKey]);

  return {
    voice,
    source,
    state,
    isCurrent,
    playing: isCurrent && state.playing,
    toggle: () => item && player.toggle(item),
    playFrom: (line: number) => item && player.play(item, line),
    /** Modifie la vitesse au niveau du réglage actuellement en vigueur. */
    setRate: (rate: number) => saveVoice(source, { ...voice, rate }, poem, poet),
  };
}

/** Texte du poème, vers par vers ; le vers lu est surligné, toucher un vers lance la lecture depuis là. */
export function PoemText({ poem, onLineTap }: { poem: Poem; onLineTap?: (line: number) => void }) {
  const stanzas = useMemo(() => splitPoem(poem.text), [poem.text]);
  const state = usePlayer();
  const active = state.poemId === poem.id ? state.line : -1;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (active < 0 || !state.playing) return;
    const el = ref.current?.querySelector<HTMLElement>(`[data-line="${active}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const bottomBars = 230;
    if (r.top < 90 || r.bottom > window.innerHeight - bottomBars) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [active, state.playing]);

  return (
    <div className="poem-text" ref={ref}>
      {stanzas.map((stanza, i) => (
        <p className="stanza" key={i}>
          {stanza.map((line) => (
            <span
              key={line.index}
              data-line={line.index}
              className={'verse' + (line.index === active ? ' current' : '')}
              onClick={onLineTap ? () => onLineTap(line.index) : undefined}
            >
              {line.text}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

/** Barre de lecture complète (écran d'un poème). */
export function PlayerBar({
  playback,
  onVoice,
  voiceLabel,
}: {
  playback: ReturnType<typeof usePoemPlayback>;
  onVoice: () => void;
  voiceLabel: string;
}) {
  const { voice, state, isCurrent, playing, toggle, setRate, source } = playback;
  const unitWord = voice.mode === 'stanza' ? 'strophe' : 'vers';
  const sourceLabel = source === 'poem' ? 'ce poème' : source === 'poet' ? 'poète' : 'défaut';
  return (
    <div className="player-bar">
      <div className="player-row top">
        <div className="speed">
          <Stepper compact label="Vitesse" value={voice.rate} min={0.5} max={2} step={0.05} format={fmtRate} onChange={setRate} />
          <small>réglage : {sourceLabel}</small>
        </div>
        <button type="button" className="voice-btn" onClick={onVoice}>
          <Icon name="sliders" size={18} />
          <span>{voiceLabel}</span>
        </button>
      </div>
      <div className="player-row controls">
        <button
          type="button"
          className="icon-btn"
          aria-label={`${unitWord} précédent`}
          onClick={() => player.skip(-1)}
          disabled={!isCurrent}
        >
          <Icon name="prev" size={26} />
        </button>
        <button type="button" className="play-btn" aria-label={playing ? 'Pause' : 'Lire'} onClick={toggle}>
          <Icon name={playing ? 'pause' : 'play'} size={30} />
        </button>
        <button type="button" className="icon-btn" aria-label={`${unitWord} suivant`} onClick={() => player.skip(1)} disabled={!isCurrent}>
          <Icon name="next" size={26} />
        </button>
        <button type="button" className="icon-btn" aria-label="Arrêter" onClick={() => player.stop()} disabled={!isCurrent || state.line < 0}>
          <Icon name="stop" size={20} />
        </button>
      </div>
      {isCurrent && state.error && <p className="player-error">{state.error}</p>}
    </div>
  );
}
