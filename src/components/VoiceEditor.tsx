import { useLiveQuery } from 'dexie-react-hooks';
import { db, getAzureConfig, type VoiceSettings } from '../db';
import { player } from '../player';
import { AZURE_VOICES, isAzureVoice, isOpenAiVoice } from '../ssml';
import {
  QUALITY_LABEL,
  VOICE_QUALITIES,
  findVoice,
  fmtRate,
  fmtSeconds,
  frenchVoices,
  speechSupported,
  useVoices,
  voiceDisplayName,
  voiceQuality,
} from '../speech';
import { go, toast } from '../hooks';
import { useHiddenVoices } from '../hiddenVoices';
import { Segmented, Stepper } from './Controls';
import { Icon } from './Icon';

const fmtPitch = (n: number) => n.toFixed(2).replace('.', ',');

/** Éditeur complet d'un réglage de voix. */
export function VoiceEditor({
  value,
  onChange,
  sample,
}: {
  value: VoiceSettings;
  onChange: (v: VoiceSettings) => void;
  /** Texte lu par le bouton « Écouter ». */
  sample: string;
}) {
  const all = useVoices();
  const french = frenchVoices(all);
  const presets = useLiveQuery(() => db.presets.orderBy('name').toArray(), [], []);
  const hasAzure = !!useLiveQuery(() => getAzureConfig());
  const azure = isAzureVoice(value);
  const set = (patch: Partial<VoiceSettings>) => onChange({ ...value, ...patch });
  const hidden = useHiddenVoices();
  const current = findVoice(all, value, hidden);

  // Une voix masquée reste dans la liste tant qu'elle est utilisée par ce réglage.
  const listed = (uri: string) => !hidden.has(uri) || uri === value.voiceURI;
  const suffix = (uri: string) => (hidden.has(uri) ? ' (masquée)' : '');
  const azureList = AZURE_VOICES.filter((v) => listed(v.uri));

  const savePreset = async () => {
    const name = window.prompt('Nom du préréglage (ex. « Baudelaire grave et lent ») :')?.trim();
    if (!name) return;
    const existing = await db.presets.where('name').equals(name).first();
    if (existing) await db.presets.update(existing.id!, { voice: value });
    else await db.presets.add({ name, voice: value });
    toast(`Préréglage « ${name} » enregistré`);
  };

  return (
    <div className="voice-editor">
      {!speechSupported && <p className="warning">Ce navigateur ne propose pas de synthèse vocale.</p>}

      <label className="field">
        <span>Voix</span>
        <select
          value={value.voiceURI ?? ''}
          onChange={(e) => {
            const uri = e.target.value;
            const name = AZURE_VOICES.find((x) => x.uri === uri)?.name ?? all.find((x) => x.voiceURI === uri)?.name;
            set({ voiceURI: name ? uri : null, voiceName: name });
          }}
        >
          <option value="">Automatique (meilleure voix de l’iPhone)</option>
          {(hasAzure || azure) && azureList.length > 0 && (
            <optgroup label="Azure (en ligne, écran éteint)">
              {azureList.map((v) => (
                <option key={v.uri} value={v.uri}>
                  {v.label}
                  {suffix(v.uri)}
                </option>
              ))}
            </optgroup>
          )}
          {VOICE_QUALITIES.map((q) => {
            const list = french.filter((v) => voiceQuality(v) === q && listed(v.voiceURI));
            if (!list.length) return null;
            return (
              <optgroup key={q} label={QUALITY_LABEL[q]}>
                {list.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {voiceDisplayName(v)}
                    {suffix(v.voiceURI)}
                  </option>
                ))}
              </optgroup>
            );
          })}
          {value.voiceURI && !azure && !all.some((v) => v.voiceURI === value.voiceURI) && (
            <option value={value.voiceURI}>{value.voiceName ?? value.voiceURI} (indisponible)</option>
          )}
        </select>
      </label>
      <button type="button" className="link-btn" onClick={() => go('/reglages/voix-affichees')}>
        Choisir les voix affichées
      </button>
      {azure && (
        <p className="hint">
          La lecture continue écran éteint. Chaque poème est généré une fois, puis gardé sur ce téléphone. Seule la vitesse se change sans
          nouvelle génération.
        </p>
      )}
      {azure && !hasAzure && <p className="warning">Clé Azure absente : ajoutez-la dans Réglages. En attendant, la voix de l’iPhone est utilisée.</p>}
      {!azure && current && (
        <p className="hint">
          Voix utilisée : <strong>{voiceDisplayName(current)}</strong> · {QUALITY_LABEL[voiceQuality(current)]}
          {french.length > 0 && ` · ${french.length} voix françaises sur cet appareil`}
        </p>
      )}

      <button type="button" className="btn secondary wide" onClick={() => player.preview(sample, value)}>
        <Icon name="play" size={16} /> Écouter un extrait
      </button>

      <Stepper label="Vitesse" value={value.rate} min={0.5} max={2} step={0.05} format={fmtRate} onChange={(rate) => set({ rate })} />
      {isOpenAiVoice(value) ? (
        <p className="hint">Avec Onyx, la hauteur n’est pas réglable et le surlignage des vers est estimé.</p>
      ) : (
        <Stepper label="Hauteur de la voix" value={value.pitch} min={0.5} max={2} step={0.05} format={fmtPitch} onChange={(pitch) => set({ pitch })} />
      )}
      <Stepper
        label="Pause en fin de vers"
        value={value.linePause}
        min={0}
        max={3000}
        step={50}
        format={fmtSeconds}
        onChange={(linePause) => set({ linePause })}
      />
      <Stepper
        label="Pause entre les strophes"
        value={value.stanzaPause}
        min={0}
        max={6000}
        step={100}
        format={fmtSeconds}
        onChange={(stanzaPause) => set({ stanzaPause })}
      />

      <div className="field">
        <span>Lecture</span>
        <Segmented
          value={value.mode}
          onChange={(mode) => set({ mode })}
          options={[
            { value: 'line', label: 'Vers par vers' },
            { value: 'stanza', label: 'Strophe entière' },
          ]}
        />
        <p className="hint">
          {value.mode === 'line'
            ? 'Chaque vers est lu séparément : pauses précises, mais intonation qui retombe à chaque fin de vers.'
            : 'La strophe est lue d’un seul souffle : intonation plus naturelle (enjambements), pause de fin de vers ignorée.'}
        </p>
      </div>

      <div className="field">
        <span>Préréglages</span>
        <div className="preset-row">
          <select
            value=""
            onChange={(e) => {
              const p = presets.find((x) => String(x.id) === e.target.value);
              if (p) onChange({ ...p.voice });
            }}
          >
            <option value="">{presets.length ? 'Appliquer un préréglage…' : 'Aucun préréglage'}</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn secondary" onClick={savePreset}>
            Enregistrer…
          </button>
        </div>
      </div>
    </div>
  );
}
