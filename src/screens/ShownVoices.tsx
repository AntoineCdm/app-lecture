import { useLiveQuery } from 'dexie-react-hooks';
import { getAzureConfig, setVoicesHidden } from '../db';
import { useDefaultVoice } from '../hooks';
import { useHiddenVoices } from '../hiddenVoices';
import { QUALITY_LABEL, VOICE_QUALITIES, frenchVoices, useVoices, voiceDisplayName, voiceQuality } from '../speech';
import { AZURE_VOICES } from '../ssml';

interface Group {
  title: string;
  voices: { uri: string; label: string }[];
}

/** Réglages › Voix affichées : un interrupteur par voix. */
export function ShownVoices() {
  const hidden = useHiddenVoices();
  const french = frenchVoices(useVoices());
  const hasAzure = !!useLiveQuery(() => getAzureConfig());
  const { voiceURI } = useDefaultVoice();

  const groups: Group[] = [
    { title: 'Azure', voices: hasAzure ? AZURE_VOICES : [] },
    ...VOICE_QUALITIES.map((q) => ({
      title: `iPhone · ${QUALITY_LABEL[q]}`,
      voices: french.filter((v) => voiceQuality(v) === q).map((v) => ({ uri: v.voiceURI, label: voiceDisplayName(v) })),
    })),
  ].filter((g) => g.voices.length);

  return (
    <>
      <p className="hint">
        Une voix masquée disparaît des listes de choix et n’est plus prise automatiquement. Les poèmes et poètes déjà réglés sur elle la gardent.
      </p>
      {!groups.length && <p className="hint">Aucune voix détectée pour le moment.</p>}
      {groups.map((g) => {
        const uris = g.voices.map((v) => v.uri);
        const allHidden = uris.every((u) => hidden.has(u));
        return (
          <section key={g.title} className="group">
            <div className="group-head">
              <h2>{g.title}</h2>
              <button type="button" className="link-btn" onClick={() => setVoicesHidden(uris, !allHidden)}>
                {allHidden ? 'Tout afficher' : 'Tout masquer'}
              </button>
            </div>
            {g.voices.map((v) => (
              <label key={v.uri} className="switch-row">
                <span>
                  {v.label}
                  {v.uri === voiceURI && <small> · voix par défaut</small>}
                </span>
                <input type="checkbox" role="switch" className="switch" checked={!hidden.has(v.uri)} onChange={(e) => setVoicesHidden([v.uri], !e.target.checked)} />
              </label>
            ))}
          </section>
        );
      })}
    </>
  );
}
