import { useRef, useState, type FormEvent } from 'react';
import { addPoem, db, type Status } from '../db';
import { back, go, toast, useSessionState } from '../hooks';
import { fetchPageHtml, fetchPoem, listSubpages, pageUrl, parseAuthor, parsePoemPage, search, type ImportedPoem, type SearchResult } from '../wikisource';
import { Icon } from '../components/Icon';
import { setDraft } from './PoemForm';

interface Detail {
  title: string;
  loading: boolean;
  error: string;
  poem: ImportedPoem | null;
  existingId: number | null;
  subpages: string[];
  author: string;
}

interface Progress {
  done: number;
  total: number;
  added: number;
  skipped: number;
  running: boolean;
}

export function Wikisource() {
  const [q, setQ] = useSessionState('ws-q', '');
  const [results, setResults] = useSessionState<SearchResult[] | null>('ws-results', null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const cancelRef = useRef(false);

  // Recueils contenant les pages trouvées (« Les Fleurs du mal (1868) » pour « …/L’Albatros »).
  const collections = Array.from(
    new Set((results ?? []).filter((r) => r.title.includes('/')).map((r) => r.title.split('/').slice(0, -1).join('/'))),
  ).slice(0, 6);

  const runSearch = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!q.trim()) return;
    (document.activeElement as HTMLElement | null)?.blur();
    setSearching(true);
    setError('');
    setDetail(null);
    try {
      setResults(await search(q.trim()));
    } catch (err) {
      setError(navigator.onLine ? String((err as Error).message) : 'Pas de connexion Internet.');
    } finally {
      setSearching(false);
    }
  };

  const open = async (title: string) => {
    setProgress(null);
    setDetail({ title, loading: true, error: '', poem: null, existingId: null, subpages: [], author: '' });
    window.scrollTo(0, 0);
    try {
      const [page, subpages] = await Promise.all([fetchPageHtml(title), listSubpages(title)]);
      const parser = new DOMParser();
      const poem = parsePoemPage(page.html, page.title, parser);
      const existing = poem ? await db.poems.where('sourceUrl').equals(poem.sourceUrl).first() : undefined;
      setDetail({
        title: page.title,
        loading: false,
        error: '',
        poem,
        existingId: existing?.id ?? null,
        subpages,
        author: parseAuthor(page.html, parser),
      });
    } catch (err) {
      setDetail((d) => d && { ...d, loading: false, error: (err as Error).message });
    }
  };

  const addOne = async (status: Status) => {
    if (!detail?.poem) return;
    const p = detail.poem;
    const id = await addPoem({ title: p.title, poet: p.author, collection: p.collection, year: p.year, text: p.text, status, sourceUrl: p.sourceUrl });
    setDetail({ ...detail, existingId: id });
    toast(status === 'inbox' ? 'Ajouté à « À découvrir »' : 'Ajouté à la bibliothèque', { label: 'Ouvrir', run: () => go(`/poeme/${id}`) });
  };

  const editFirst = () => {
    if (!detail?.poem) return;
    const p = detail.poem;
    setDraft({ title: p.title, poet: p.author, collection: p.collection, year: p.year, text: p.text, status: 'kept' });
    go('/nouveau');
  };

  /** Importe toutes les sous-pages (poèmes) d'un recueil dans « À découvrir ». */
  const importAll = async () => {
    if (!detail) return;
    const pages = detail.subpages;
    cancelRef.current = false;
    const state: Progress = { done: 0, total: pages.length, added: 0, skipped: 0, running: true };
    setProgress({ ...state });
    const queue = [...pages];
    const worker = async () => {
      while (queue.length && !cancelRef.current) {
        const title = queue.shift()!;
        try {
          if (await db.poems.where('sourceUrl').equals(pageUrl(title)).count()) {
            state.skipped++;
          } else {
            const p = await fetchPoem(title);
            if (p) {
              await addPoem({
                title: p.title,
                poet: p.author !== 'Anonyme' ? p.author : detail.author || p.author,
                collection: p.collection,
                year: p.year,
                text: p.text,
                status: 'inbox',
                sourceUrl: p.sourceUrl,
              });
              state.added++;
            } else state.skipped++;
          }
        } catch {
          state.skipped++;
        }
        state.done++;
        setProgress({ ...state });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    state.running = false;
    setProgress({ ...state });
    toast(`${state.added} poème${state.added > 1 ? 's' : ''} ajouté${state.added > 1 ? 's' : ''} à « À découvrir »`);
  };

  return (
    <div className="screen">
      <header className="screen-head with-back">
        <button
          type="button"
          className="icon-btn"
          aria-label="Retour"
          onClick={() => (detail ? (setDetail(null), setProgress(null)) : back('/ajouter'))}
        >
          <Icon name="back" />
        </button>
        <h1 className="small">Wikisource</h1>
        <span />
      </header>

      {!detail && (
        <>
          <form className="search" onSubmit={runSearch}>
            <Icon name="search" size={18} />
            <input
              type="search"
              placeholder="Ex. : Verlaine Mon rêve familier"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              enterKeyHint="search"
              autoFocus={!results}
            />
            <button type="submit" className="btn primary small" disabled={searching}>
              {searching ? '…' : 'Chercher'}
            </button>
          </form>
          <p className="hint">
            Cherchez un titre, un auteur ou un recueil (« Les Fleurs du mal », « Les Contemplations »…). Un recueil peut être importé en entier.
          </p>
          {error && <p className="warning">{error}</p>}
          {results && !results.length && <p className="hint center">Aucun résultat.</p>}
          {collections.length > 0 && (
            <>
              <p className="list-caption">Recueils</p>
              <ul className="list">
                {collections.map((t) => (
                  <li key={t}>
                    <button type="button" className="row" onClick={() => open(t)}>
                      <Icon name="library" size={20} />
                      <span className="row-main">
                        <span className="row-title">{t.split('/').pop()}</span>
                        <span className="row-sub">{t.includes('/') ? t.split('/').slice(0, -1).join(' › ') : 'Recueil entier'}</span>
                      </span>
                      <Icon name="chevron" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="list-caption">Pages</p>
            </>
          )}
          {results && results.length > 0 && (
            <ul className="list">
              {results.map((r) => (
                <li key={r.title}>
                  <button type="button" className="row" onClick={() => open(r.title)}>
                    <span className="row-main">
                      <span className="row-title">{r.title.split('/').pop()}</span>
                      <span className="row-sub">{r.title.includes('/') ? r.title.split('/').slice(0, -1).join(' › ') : r.snippet.slice(0, 90)}</span>
                    </span>
                    <Icon name="chevron" size={18} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="source">Textes issus de Wikisource, la bibliothèque libre (licence CC BY-SA).</p>
        </>
      )}

      {detail && (
        <div className="ws-detail">
          <h2>{detail.title.split('/').pop()}</h2>
          <p className="row-sub">{detail.title}</p>
          {detail.loading && <p className="hint center">Chargement…</p>}
          {detail.error && <p className="warning">{detail.error}</p>}

          {detail.poem && (
            <section className="card">
              <p className="byline">
                {detail.poem.author}
                {detail.poem.collection && (
                  <>
                    {' · '}
                    <em>{detail.poem.collection}</em>
                    {detail.poem.year && ` (${detail.poem.year})`}
                  </>
                )}
              </p>
              <pre className="preview">{detail.poem.text.split('\n\n').slice(0, 2).join('\n\n')}</pre>
              {detail.poem.text.split('\n\n').length > 2 && <p className="hint">…</p>}
              {detail.existingId ? (
                <button type="button" className="btn secondary wide" onClick={() => go(`/poeme/${detail.existingId}`)}>
                  <Icon name="check" size={18} /> Déjà dans votre bibliothèque — ouvrir
                </button>
              ) : (
                <div className="stack">
                  <button type="button" className="btn primary wide" onClick={() => addOne('inbox')}>
                    Ajouter à « À découvrir »
                  </button>
                  <button type="button" className="btn secondary wide" onClick={() => addOne('kept')}>
                    <Icon name="heart" size={18} /> Ajouter et garder
                  </button>
                  <button type="button" className="link-btn center" onClick={editFirst}>
                    Modifier avant d’ajouter…
                  </button>
                </div>
              )}
            </section>
          )}

          {!detail.loading && detail.subpages.length > 0 && (
            <section className="card">
              <h3>Recueil : {detail.subpages.length} page{detail.subpages.length > 1 ? 's' : ''}</h3>
              <p className="hint">
                Les pages qui ne sont pas des poèmes (préface, table…) sont ignorées. Les poèmes arrivent dans « À découvrir » pour être triés.
              </p>
              {!progress && (
                <button type="button" className="btn primary wide" onClick={importAll}>
                  <Icon name="download" size={18} /> Importer tout le recueil
                </button>
              )}
              {progress && (
                <div className="progress">
                  <div className="progress-bar">
                    <div style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
                  </div>
                  <p>
                    {progress.done} / {progress.total} — {progress.added} ajouté{progress.added > 1 ? 's' : ''}
                    {progress.skipped > 0 && `, ${progress.skipped} ignoré${progress.skipped > 1 ? 's' : ''}`}
                  </p>
                  {progress.running ? (
                    <button type="button" className="btn secondary wide" onClick={() => (cancelRef.current = true)}>
                      Arrêter
                    </button>
                  ) : (
                    <button type="button" className="btn primary wide" onClick={() => go('/')}>
                      Aller trier dans « À découvrir »
                    </button>
                  )}
                </div>
              )}
              <details className="subpages">
                <summary>Voir la liste</summary>
                <ul>
                  {detail.subpages.map((t) => (
                    <li key={t}>
                      <button type="button" className="link-btn" onClick={() => open(t)}>
                        {t.slice(detail.title.length + 1)}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}

          {!detail.loading && !detail.error && !detail.poem && !detail.subpages.length && (
            <p className="warning">
              Aucun poème reconnu sur cette page. Ouvrez-la sur{' '}
              <a href={pageUrl(detail.title)} target="_blank" rel="noreferrer">
                Wikisource
              </a>{' '}
              et copiez le texte dans « Coller un poème ».
            </p>
          )}
        </div>
      )}
    </div>
  );
}
