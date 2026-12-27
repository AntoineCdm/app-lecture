import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { audioCacheBytes, checkAccess } from '../azure';
import {
  AZURE_FREE_CHARS,
  addPoem,
  db,
  deleteAzureConfig,
  exportBackup,
  getAzureConfig,
  getAzureUsage,
  importBackup,
  putSetting,
  saveAzureConfig,
  type Backup,
} from '../db';
import { back, go, isIOS, isStandalone, toast, useDefaultVoice, type SettingsPage } from '../hooks';
import { useHiddenVoices } from '../hiddenVoices';
import { QUALITY_LABEL, frenchVoices, useVoices, voiceQuality } from '../speech';
import { Icon } from '../components/Icon';
import { startAudioTest, stopAudioTest, useAudioTest } from '../audioTest';
import { VoiceEditor } from '../components/VoiceEditor';
import { azureVoiceName } from '../ssml';
import { ShownVoices } from './ShownVoices';
import seed from '../seed.json';

const PAGES: Record<SettingsPage, { title: string; icon: string; view: () => JSX.Element }> = {
  voix: { title: 'Voix par défaut', icon: 'voice', view: DefaultVoice },
  'voix-affichees': { title: 'Voix affichées', icon: 'list', view: ShownVoices },
  prereglages: { title: 'Préréglages', icon: 'sliders', view: Presets },
  iphone: { title: 'Voix de l’iPhone', icon: 'wave', view: IphoneVoices },
  azure: { title: 'Voix Azure', icon: 'globe', view: AzureSettings },
  test: { title: 'Test écran éteint', icon: 'play', view: ScreenOffTest },
  sauvegarde: { title: 'Sauvegarde', icon: 'library', view: LibraryBackup },
  installation: { title: 'Installation', icon: 'share', view: Installation },
};

const MENU: { title: string; pages: SettingsPage[] }[] = [
  { title: 'Voix', pages: ['voix', 'voix-affichees', 'prereglages'] },
  { title: 'Sources de voix', pages: ['iphone', 'azure', 'test'] },
  { title: 'Appli', pages: ['sauvegarde', 'installation'] },
];

/** Réglages : un menu, et un écran par sous-menu (`#/reglages/azure`…). */
export function Settings({ page }: { page?: SettingsPage }) {
  if (!page) return <Menu />;
  const { title, view: View } = PAGES[page];
  return (
    <div className="screen settings">
      <header className="screen-head with-back">
        <button type="button" className="icon-btn" aria-label="Retour" onClick={() => back('/reglages')}>
          <Icon name="back" />
        </button>
        <h1 className="small">{title}</h1>
        <span className="head-spacer" />
      </header>
      <View />
    </div>
  );
}

function Menu() {
  const voice = useDefaultVoice();
  const hidden = useHiddenVoices().size;
  const french = frenchVoices(useVoices()).length;
  const presets = useLiveQuery(() => db.presets.count());
  const poems = useLiveQuery(() => db.poems.count());
  const azure = useLiveQuery(async () => ((await getAzureConfig()) ? 'Clé enregistrée' : 'Aucune clé'));

  /** Valeur affichée à droite, comme dans les réglages de l'iPhone. */
  const values: Partial<Record<SettingsPage, string | number>> = {
    voix: azureVoiceName(voice) ?? (voice.voiceURI ? voice.voiceName : 'Automatique'),
    'voix-affichees': hidden ? `${hidden} masquée${hidden > 1 ? 's' : ''}` : 'Toutes',
    prereglages: presets,
    iphone: french,
    azure,
    sauvegarde: poems != null ? `${poems} poème${poems > 1 ? 's' : ''}` : undefined,
  };

  return (
    <div className="screen settings">
      <header className="screen-head">
        <h1>Réglages</h1>
      </header>
      {MENU.map((g) => (
        <section key={g.title}>
          <h2 className="list-caption">{g.title}</h2>
          <div className="menu">
            {g.pages.map((p) => (
              <button key={p} type="button" className="menu-row" onClick={() => go(`/reglages/${p}`)}>
                <Icon name={PAGES[p].icon} size={20} />
                <span className="menu-title">{PAGES[p].title}</span>
                <span className="menu-value">{values[p]}</span>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
        </section>
      ))}
      <p className="source center">
        À voix haute · version {__APP_VERSION__}
        <br />
        Textes : Wikisource (CC BY-SA)
      </p>
    </div>
  );
}

/** Voix utilisée par tous les poèmes sans réglage particulier. */
function DefaultVoice() {
  const global = useDefaultVoice();
  return (
    <section className="group">
      <p className="hint">
        Utilisée pour tous les poèmes, sauf si un poète ou un poème a son propre réglage (bouton « Voix » sur la page d’un poème ou d’un
        poète).
      </p>
      <VoiceEditor value={global} onChange={(v) => putSetting('defaultVoice', v)} sample="Souvent, pour s’amuser, les hommes d’équipage prennent des albatros, vastes oiseaux des mers." />
    </section>
  );
}

/** Préréglages enregistrés, à supprimer ici. */
function Presets() {
  const presets = useLiveQuery(() => db.presets.orderBy('name').toArray(), [], []);
  return (
    <section className="group">
      <p className="hint">Un préréglage retient une voix, sa vitesse et ses pauses. Pour en créer un : bouton « Enregistrer… » sous un réglage de voix.</p>
      <ul className="list">
        {presets.map((p) => (
          <li key={p.id} className="row static">
            <span className="row-main">
              <span className="row-title">{p.name}</span>
              <span className="row-sub">
                vitesse {p.voice.rate.toFixed(2).replace('.', ',')}× · {p.voice.mode === 'line' ? 'vers par vers' : 'strophe entière'}
              </span>
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Supprimer ${p.name}`}
              onClick={() => window.confirm(`Supprimer le préréglage « ${p.name} » ?`) && db.presets.delete(p.id!)}
            >
              <Icon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Voix françaises détectées, aide pour en télécharger. */
function IphoneVoices() {
  const voices = useVoices();
  const french = frenchVoices(voices);
  const counts = french.reduce<Record<string, number>>((acc, v) => {
    const q = QUALITY_LABEL[voiceQuality(v)];
    acc[q] = (acc[q] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <section className="group">
      <p>
        {french.length ? (
          <>
            {french.length} voix françaises disponibles
            {Object.entries(counts).length > 0 && ` (${Object.entries(counts).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(', ')})`}.
          </>
        ) : (
          'Aucune voix française détectée pour le moment.'
        )}
      </p>
      <details className="help" open={!counts['Premium'] && !counts['Améliorée']}>
        <summary>Obtenir de meilleures voix (gratuit)</summary>
        <ol>
          <li>
            Ouvrez <strong>Réglages</strong> › <strong>Accessibilité</strong> › <strong>Contenu énoncé</strong> › <strong>Voix</strong> ›{' '}
            <strong>Français</strong>.
          </li>
          <li>
            Choisissez une voix (Thomas, Amélie, Audrey, Aurélie, Marie…) et téléchargez sa version <strong>Améliorée</strong> ou{' '}
            <strong>Premium</strong> (quelques centaines de Mo).
          </li>
          <li>Fermez complètement l’appli À voix haute puis rouvrez-la : la voix apparaît dans la liste.</li>
        </ol>
        <p className="hint">
          iPhone en allemand : <strong>Einstellungen</strong> › <strong>Bedienungshilfen</strong> › <strong>Gesprochene Inhalte</strong> ›{' '}
          <strong>Stimmen</strong> › <strong>Französisch</strong>.
        </p>
        <p className="hint">Les voix « Siri » ne sont pas accessibles aux applis web.</p>
      </details>
      <details className="help">
        <summary>Toutes les voix détectées ({voices.length})</summary>
        <p className="hint">Liste brute renvoyée par Safari, toutes langues confondues. Si une voix téléchargée n’y figure pas, Safari ne la propose pas aux applis web.</p>
        <ul className="voice-dump">
          {voices
            .slice()
            .sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name))
            .map((v) => (
              <li key={v.voiceURI} className={/^fr/i.test(v.lang) ? 'fr' : undefined}>
                <strong>{v.name}</strong> · {v.lang} · {QUALITY_LABEL[voiceQuality(v)].toLowerCase()}
                <br />
                <small>{v.voiceURI}</small>
              </li>
            ))}
        </ul>
        <button
          type="button"
          className="btn secondary wide"
          onClick={() =>
            navigator.clipboard
              .writeText(voices.map((v) => `${v.name} | ${v.lang} | ${v.voiceURI}`).join('\n'))
              .then(() => toast('Liste des voix copiée'))
              .catch(() => toast('Copie impossible'))
          }
        >
          Copier la liste
        </button>
      </details>
    </section>
  );
}

/** Test provisoire de la lecture écran éteint. */
function ScreenOffTest() {
  const audioTest = useAudioTest();
  return (
    <section className="group">
      <p className="hint">
        Vérifie qu’un fichier audio continue à jouer écran verrouillé (indispensable pour les futures voix premium). Montez le volume, lancez le
        test, puis <strong>verrouillez tout de suite l’iPhone</strong>. Vous devez entendre 3 séries de cloches de 15 s, de plus en plus
        aiguës. Déverrouillez ensuite et lisez le journal.
      </p>
      {audioTest.running ? (
        <button type="button" className="btn secondary wide" onClick={() => stopAudioTest()}>
          Arrêter le test
        </button>
      ) : (
        <button type="button" className="btn primary wide" onClick={startAudioTest}>
          <Icon name="play" size={18} /> Lancer le test (45 s)
        </button>
      )}
      {audioTest.log.length > 0 && (
        <ul className="voice-dump">
          {audioTest.log.map((l, i) => (
            <li key={i} className="fr">
              {l}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Contenu de la bibliothèque, export et restauration. */
function LibraryBackup() {
  const stats = useLiveQuery(async () => ({
    poems: await db.poems.count(),
    kept: await db.poems.where('status').equals('kept').count(),
    inbox: await db.poems.where('status').equals('inbox').count(),
    poets: await db.poets.count(),
  }));
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const doExport = async () => {
    const data = await exportBackup();
    const date = new Date().toISOString().slice(0, 10);
    const file = new File([JSON.stringify(data, null, 1)], `a-voix-haute-${date}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Sauvegarde À voix haute' });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const doImport = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as Backup;
      const n = data.poems?.length ?? 0;
      if (!window.confirm(`Remplacer toute la bibliothèque actuelle par cette sauvegarde (${n} poèmes) ?`)) return;
      await importBackup(data);
      toast('Sauvegarde restaurée');
    } catch (e) {
      window.alert((e as Error).message || 'Fichier illisible.');
    }
  };

  const reseed = async () => {
    let added = 0;
    for (const p of seed) {
      if (await db.poems.where('sourceUrl').equals(p.sourceUrl).count()) continue;
      await addPoem({ title: p.title, poet: p.author, collection: p.collection, year: p.year, text: p.text, status: 'inbox', sourceUrl: p.sourceUrl });
      added++;
    }
    toast(added ? `${added} poèmes d’exemple ajoutés à « À découvrir »` : 'Les poèmes d’exemple sont déjà là');
  };

  return (
    <section className="group">
      {stats && (
        <p>
          {stats.poems} poèmes ({stats.kept} gardés, {stats.inbox} à découvrir) · {stats.poets} poètes
        </p>
      )}
      <div className="stack">
        <button type="button" className="btn secondary wide" onClick={doExport}>
          <Icon name="upload" size={18} /> Exporter une sauvegarde
        </button>
        <button type="button" className="btn secondary wide" onClick={() => fileRef.current?.click()}>
          <Icon name="download" size={18} /> Restaurer une sauvegarde
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) doImport(f);
            e.target.value = '';
          }}
        />
        <button type="button" className="btn secondary wide" onClick={reseed}>
          Ajouter les poèmes d’exemple
        </button>
      </div>
      <p className="hint">
        Vos poèmes sont enregistrés uniquement sur ce téléphone. Exportez une sauvegarde de temps en temps (dans Fichiers ou iCloud Drive). La clé Azure n’y figure jamais.
      </p>
      {persisted === false && (
        <button
          type="button"
          className="link-btn"
          onClick={async () => {
            const ok = await navigator.storage?.persist?.();
            setPersisted(!!ok);
            toast(ok ? 'Stockage protégé' : 'Le navigateur n’a pas accepté (normal hors écran d’accueil)');
          }}
        >
          Protéger le stockage contre l’effacement automatique
        </button>
      )}
    </section>
  );
}

/** Ajout à l’écran d’accueil. */
function Installation() {
  return (
    <section className="group">
      {isStandalone() ? (
        <p>✓ L’appli est installée sur l’écran d’accueil.</p>
      ) : (
        <>
          <p>
            {isIOS() ? 'Dans Safari' : 'Sur iPhone, dans Safari'}, touchez <Icon name="share" size={16} /> <strong>Partager</strong> puis{' '}
            <strong>« Sur l’écran d’accueil »</strong>.
          </p>
          <p className="hint">
            Attention : l’appli installée a sa propre mémoire, distincte de Safari. Utilisez toujours l’icône de l’écran d’accueil.
          </p>
        </>
      )}
    </section>
  );
}

/** Clé et région Azure Speech. La clé enregistrée n'est jamais réaffichée en entier. */
function AzureSettings() {
  const saved = useLiveQuery(() => getAzureConfig(), [], null);
  const used = useLiveQuery(() => getAzureUsage(), [], 0);
  const cacheBytes = useLiveQuery(() => audioCacheBytes(), [], 0);
  const [key, setKey] = useState('');
  const [region, setRegion] = useState('');
  const [check, setCheck] = useState<{ ok: boolean; message: string } | 'running' | null>(null);

  useEffect(() => setRegion(saved?.region ?? ''), [saved?.region]);

  const save = async () => {
    const newKey = key.trim() || saved?.key;
    if (!newKey || !region.trim()) {
      toast('Indiquez la clé et la région.');
      return;
    }
    await saveAzureConfig({ key: newKey, region });
    setKey('');
    toast('Accès Azure enregistré');
    await verify();
  };

  const verify = async () => {
    setCheck('running');
    setCheck(await checkAccess());
  };

  const remove = async () => {
    if (!window.confirm('Effacer la clé et la région Azure de ce téléphone ?')) return;
    await deleteAzureConfig();
    setKey('');
    setRegion('');
    setCheck(null);
    toast('Accès Azure effacé');
  };

  return (
    <section className="group">
      <p className="hint">
        Voix de meilleure qualité, qui continuent écran éteint. Une fois la clé enregistrée, choisissez une voix « Azure » dans « Voix par
        défaut ». La clé et la région restent sur ce téléphone et ne sont jamais incluses dans les sauvegardes.
      </p>
      <label className="field">
        <span>Clé</span>
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={saved ? `Enregistrée (…${saved.key.slice(-4)})` : 'Clé de la ressource Speech'}
          autoComplete="off"
        />
      </label>
      <label className="field">
        <span>Région</span>
        <input
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          placeholder="francecentral"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </label>
      <div className="stack">
        <button type="button" className="btn primary wide" onClick={save}>
          Enregistrer
        </button>
        {saved && (
          <button type="button" className="btn secondary wide" onClick={verify} disabled={check === 'running'}>
            {check === 'running' ? 'Vérification (jusqu’à 1 minute)…' : 'Vérifier l’accès'}
          </button>
        )}
        {saved && (
          <button type="button" className="btn danger wide" onClick={remove}>
            <Icon name="trash" size={18} /> Effacer la clé
          </button>
        )}
      </div>
      {check && check !== 'running' && (
        <p className={check.ok ? 'multiline' : 'multiline warning'} role="status">
          {check.message}
        </p>
      )}
      <p>
        Ce mois-ci : <strong>{used.toLocaleString('fr-FR')}</strong> caractères envoyés à Azure.
      </p>
      <p className="hint">En offre F0, {AZURE_FREE_CHARS.toLocaleString('fr-FR')} caractères par mois sont gratuits ; en S0, chaque caractère est facturé. Estimation faite sur ce téléphone, balises de pause et de repère comprises. Le portail Azure donne le chiffre exact. Les voix
        Onyx (OpenAI) peuvent avoir un autre tarif et n’existent que dans certaines régions.</p>
      {cacheBytes > 0 && (
        <>
          <p>Audio enregistré : {(cacheBytes / 1e6).toFixed(1).replace('.', ',')} Mo.</p>
          <button
            type="button"
            className="link-btn"
            onClick={() => window.confirm('Effacer l’audio enregistré ? Les poèmes devront être générés de nouveau.') && db.audio.clear()}
          >
            Effacer l’audio enregistré
          </button>
        </>
      )}
    </section>
  );
}
