import { useEffect, useState } from 'react';
import { saveVoice, type Poem, type Poet, type VoiceSettings, type VoiceSource } from '../db';
import { useDefaultVoice } from '../hooks';
import { Segmented } from './Controls';
import { Icon } from './Icon';
import { VoiceEditor } from './VoiceEditor';

/**
 * Feuille de réglage de la voix, à trois niveaux :
 * ce poème → le poète → global. Le niveau le plus précis l'emporte.
 */
export function VoiceSheet({
  poem,
  poet,
  sample,
  initialScope,
  onClose,
}: {
  poem?: Poem;
  poet?: Poet;
  sample: string;
  initialScope: VoiceSource;
  onClose: () => void;
}) {
  const global = useDefaultVoice();
  const [scope, setScope] = useState<VoiceSource>(initialScope);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.classList.add('sheet-open');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('sheet-open');
    };
  }, [onClose]);

  const poetVoice = poet?.voice ?? null;
  const poemVoice = poem?.voice ?? null;
  const inherited = (s: VoiceSource): VoiceSettings =>
    s === 'poem' ? (poetVoice ?? global) : s === 'poet' ? global : global;
  const own = scope === 'poem' ? poemVoice : scope === 'poet' ? poetVoice : global;
  const save = (v: VoiceSettings | null) => saveVoice(scope, v, poem, poet);

  const options: { value: VoiceSource; label: string }[] = [];
  if (poem) options.push({ value: 'poem', label: 'Ce poème' });
  if (poet) options.push({ value: 'poet', label: 'Le poète' });
  options.push({ value: 'global', label: 'Par défaut' });

  const parentLabel = scope === 'poem' ? (poetVoice ? `du poète (${poet?.name})` : 'par défaut') : 'par défaut';

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Réglage de la voix" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Voix et vitesse</h2>
          <button type="button" className="icon-btn" aria-label="Fermer" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <Segmented value={scope} onChange={setScope} options={options} />

        {scope !== 'global' && !own ? (
          <div className="inherit-box">
            <p>
              {scope === 'poem' ? 'Ce poème' : `Les poèmes de ${poet?.name}`} utilise{scope === 'poet' ? 'nt' : ''} le réglage{' '}
              <strong>{parentLabel}</strong>.
            </p>
            <button type="button" className="btn primary wide" onClick={() => save({ ...inherited(scope) })}>
              Personnaliser pour {scope === 'poem' ? 'ce poème' : poet?.name}
            </button>
          </div>
        ) : (
          <>
            {scope !== 'global' && (
              <div className="inherit-box compact">
                <p>
                  Réglage propre à {scope === 'poem' ? 'ce poème' : `tous les poèmes de ${poet?.name}`}
                  {scope === 'poet' && ' (sauf ceux qui ont leur propre réglage)'}.
                </p>
                <button type="button" className="link-btn" onClick={() => save(null)}>
                  Revenir au réglage {parentLabel}
                </button>
              </div>
            )}
            {scope === 'global' && <p className="hint">S’applique à tous les poèmes sans réglage particulier.</p>}
            <VoiceEditor value={own ?? global} onChange={save} sample={sample} />
          </>
        )}
      </div>
    </div>
  );
}
