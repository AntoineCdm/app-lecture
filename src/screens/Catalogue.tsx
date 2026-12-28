import { useMemo, useRef, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { compareFr, db, initialOf, titleSortKey, type Poem } from '../db';
import { fold, go, useRestoreScroll, useSessionState } from '../hooks';
import { Empty, MiniStars, STATUS_LABEL } from '../components/Controls';
import { DownloadIcon } from '../components/DownloadIcon';
import { Icon } from '../components/Icon';
import { startQueue } from '../queue';

type Filter = 'all' | 'inbox' | 'kept' | 'discarded' | 'fav';
type Sort = 'title' | 'poet' | 'rating' | 'recent';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'kept', label: 'Gardés' },
  { value: 'inbox', label: 'À découvrir' },
  { value: 'fav', label: '★ 4 et +' },
  { value: 'discarded', label: 'Virés' },
];

const SORTS: { value: Sort; label: string }[] = [
  { value: 'title', label: 'Titre' },
  { value: 'poet', label: 'Poète' },
  { value: 'rating', label: 'Note' },
  { value: 'recent', label: 'Ajout récent' },
];

interface Row {
  poem: Poem;
  poet: string;
  poetSort: string;
  collection: string;
}

/** Catalogue : tous les titres à la suite, avec recherche, filtres, tri et index alphabétique. */
export function Catalogue() {
  const data = useLiveQuery(async () => {
    const [poems, poets, collections] = await Promise.all([db.poems.toArray(), db.poets.toArray(), db.collections.toArray()]);
    const poetById = new Map(poets.map((p) => [p.id!, p]));
    const collById = new Map(collections.map((c) => [c.id!, c]));
    return poems.map<Row>((poem) => {
      const poet = poetById.get(poem.poetId);
      return {
        poem,
        poet: poet?.name ?? '',
        poetSort: poet?.sortName ?? '',
        collection: poem.collectionId != null ? (collById.get(poem.collectionId)?.title ?? '') : '',
      };
    });
  });
  const [q, setQ] = useSessionState('cat-q', '');
  const [filter, setFilter] = useSessionState<Filter>('cat-filter', 'all');
  const [sort, setSort] = useSessionState<Sort>('cat-sort', 'title');
  useRestoreScroll('catalogue', !!data);

  const groups = useMemo(() => {
    if (!data) return [];
    const needle = fold(q.trim());
    let rows = data.filter(({ poem }) => {
      if (filter === 'all') return poem.status !== 'discarded';
      if (filter === 'fav') return poem.status !== 'discarded' && poem.rating >= 4;
      return poem.status === filter;
    });
    if (needle) {
      rows = rows.filter((r) => fold(`${r.poem.title} ${r.poet} ${r.collection} ${r.poem.text}`).includes(needle));
    }
    const byTitle = (a: Row, b: Row) => compareFr(titleSortKey(a.poem.title), titleSortKey(b.poem.title));
    const out: { key: string; label: string; rows: Row[] }[] = [];
    const push = (key: string, label: string, row: Row) => {
      const last = out[out.length - 1];
      if (last && last.key === key) last.rows.push(row);
      else out.push({ key, label, rows: [row] });
    };
    if (sort === 'title') {
      rows.sort(byTitle).forEach((r) => {
        const l = initialOf(r.poem.title);
        push(l, l, r);
      });
    } else if (sort === 'poet') {
      rows
        .sort((a, b) => compareFr(a.poetSort, b.poetSort) || byTitle(a, b))
        .forEach((r) => push(initialOf(r.poetSort) + '|' + r.poet, r.poet || 'Anonyme', r));
    } else if (sort === 'rating') {
      rows
        .sort((a, b) => b.poem.rating - a.poem.rating || byTitle(a, b))
        .forEach((r) => push(String(r.poem.rating), r.poem.rating ? '★'.repeat(r.poem.rating) : 'Non notés', r));
    } else {
      rows.sort((a, b) => b.poem.createdAt - a.poem.createdAt).forEach((r) => push('all', '', r));
    }
    return out;
  }, [data, q, filter, sort]);

  const count = groups.reduce((n, g) => n + g.rows.length, 0);
  const letters = sort === 'title' || sort === 'poet' ? Array.from(new Set(groups.map((g) => g.key[0]))) : [];

  return (
    <div className="screen catalogue">
      <header className="screen-head">
        <h1>Catalogue</h1>
        <button type="button" className="icon-btn" aria-label="Ajouter" onClick={() => go('/ajouter')}>
          <Icon name="plus" />
        </button>
      </header>

      <div className="search">
        <Icon name="search" size={18} />
        <input type="search" placeholder="Titre, poète, vers…" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
        {q && (
          <button type="button" className="icon-btn" aria-label="Effacer" onClick={() => setQ('')}>
            <Icon name="x" size={16} />
          </button>
        )}
      </div>
      <div className="chips" role="tablist">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" role="tab" aria-selected={filter === f.value} className={'chip' + (filter === f.value ? ' active' : '')} onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="sort-row">
        <span>
          {count} poème{count > 1 ? 's' : ''}
        </span>
        <label>
          Trier par{' '}
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {count > 1 && (
        <button type="button" className="btn secondary wide" onClick={() => startQueue(groups.flatMap((g) => g.rows.map((r) => r.poem)))}>
          <Icon name="play" size={16} /> Lire à la suite
        </button>
      )}

      {data && !count ? (
        <Empty title={q ? 'Aucun résultat' : 'Aucun poème ici'}>
          {!q && filter === 'all' && <p>Ajoutez des poèmes avec le bouton +.</p>}
        </Empty>
      ) : (
        <ul className="list">
          {groups.map((g) => (
            <Group key={g.key} id={`cat-${g.key[0]}`} first={letters.length > 0} label={g.label}>
              {g.rows.map((r) => (
                <li key={r.poem.id}>
                  <button type="button" className="row" onClick={() => go(`/poeme/${r.poem.id}`)}>
                    <span className="row-main">
                      <span className="row-title">
                        {r.poem.title}
                        {r.poem.status === 'inbox' && filter !== 'inbox' && <span className="dot" title={STATUS_LABEL.inbox} />}
                      </span>
                      <span className="row-sub">
                        {sort === 'poet' ? r.collection || '—' : r.poet}
                        {sort !== 'poet' && r.collection && <em> · {r.collection}</em>}
                      </span>
                    </span>
                    <MiniStars value={r.poem.rating} />
                    <DownloadIcon poemId={r.poem.id!} />
                  </button>
                </li>
              ))}
            </Group>
          ))}
        </ul>
      )}

      {letters.length > 3 && <AlphaIndex letters={letters} />}
    </div>
  );
}

function Group({ id, label, children, first }: { id: string; label: string; children: ReactNode; first: boolean }) {
  // data-anchor : cible de l'index alphabétique (la première occurrence d'une lettre sert d'ancre).
  return (
    <>
      {label && (
        <li className="list-letter" data-anchor={first ? id : undefined}>
          {label}
        </li>
      )}
      {children}
    </>
  );
}

/** Index A–Z sur le bord droit : toucher ou glisser pour sauter à une lettre. */
function AlphaIndex({ letters }: { letters: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const jump = (letter: string | undefined) => {
    if (!letter) return;
    const el = document.querySelector<HTMLElement>(`[data-anchor="cat-${CSS.escape(letter)}"]`);
    if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70);
  };
  const fromPoint = (y: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const i = Math.floor(((y - box.top) / box.height) * letters.length);
    jump(letters[Math.max(0, Math.min(letters.length - 1, i))]);
  };
  return (
    <div
      className="alpha-index"
      ref={ref}
      onTouchStart={(e) => fromPoint(e.touches[0].clientY)}
      onTouchMove={(e) => fromPoint(e.touches[0].clientY)}
      onClick={(e) => fromPoint(e.clientY)}
    >
      {letters.map((l) => (
        <span key={l}>{l}</span>
      ))}
    </div>
  );
}
