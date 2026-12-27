import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { compareFr, db, initialOf, sortNameFor, titleSortKey, type Poem } from '../db';
import { back, go, useRestoreScroll } from '../hooks';
import { Empty, MiniStars } from '../components/Controls';
import { LibraryTabs } from './Playlists';
import { Icon } from '../components/Icon';
import { VoiceSheet } from '../components/VoiceSheet';
import { startQueue } from '../queue';
import { firstLine } from '../text';

function initials(name: string) {
  return name
    .split(/[\s-]+/)
    .filter((w) => w && w[0] === w[0].toUpperCase())
    .slice(0, 2)
    .map((w) => w[0])
    .join('');
}

/** Liste des poètes, rangés par nom de famille, comme les artistes dans iTunes. */
export function Library() {
  const data = useLiveQuery(async () => {
    const [poets, poems, collections] = await Promise.all([db.poets.toArray(), db.poems.toArray(), db.collections.toArray()]);
    return poets
      .map((p) => {
        const theirs = poems.filter((x) => x.poetId === p.id && x.status !== 'discarded');
        return {
          poet: p,
          count: theirs.length,
          kept: theirs.filter((x) => x.status === 'kept').length,
          collections: collections.filter((c) => c.poetId === p.id && theirs.some((x) => x.collectionId === c.id)).length,
        };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => compareFr(a.poet.sortName, b.poet.sortName));
  });
  useRestoreScroll('library', !!data);
  if (!data) return null;

  let lastLetter = '';
  return (
    <div className="screen">
      <header className="screen-head">
        <h1>Bibliothèque</h1>
        <button type="button" className="icon-btn" aria-label="Ajouter" onClick={() => go('/ajouter')}>
          <Icon name="plus" />
        </button>
      </header>
      <LibraryTabs value="poets" />
      {!data.length ? (
        <Empty title="Bibliothèque vide">
          <p>Les poètes apparaîtront ici dès que vous aurez ajouté des poèmes.</p>
        </Empty>
      ) : (
        <ul className="list">
          {data.map(({ poet, count, kept, collections }) => {
            const letter = initialOf(poet.sortName);
            const header = letter !== lastLetter ? <li className="list-letter">{(lastLetter = letter)}</li> : null;
            return (
              <FragmentLi key={poet.id} header={header}>
                <button type="button" className="row" onClick={() => go(`/poete/${poet.id}`)}>
                  <span className="avatar">{initials(poet.name)}</span>
                  <span className="row-main">
                    <span className="row-title">{poet.name}</span>
                    <span className="row-sub">
                      {count} poème{count > 1 ? 's' : ''}
                      {collections > 0 && ` · ${collections} recueil${collections > 1 ? 's' : ''}`}
                      {kept < count && ` · ${count - kept} à découvrir`}
                    </span>
                  </span>
                  <Icon name="chevron" size={18} />
                </button>
              </FragmentLi>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function FragmentLi({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <>
      {header}
      <li>{children}</li>
    </>
  );
}

/** Fiche d'un poète : ses recueils (comme des albums) et leurs poèmes. */
export function PoetView({ id }: { id: number }) {
  const data = useLiveQuery(async () => {
    const poet = await db.poets.get(id);
    if (!poet) return { poet: undefined, groups: [] };
    const poems = (await db.poems.where('poetId').equals(id).toArray()).filter((p) => p.status !== 'discarded');
    const collections = await db.collections.where('poetId').equals(id).toArray();
    const sortPoems = (list: Poem[]) => list.sort((a, b) => compareFr(titleSortKey(a.title), titleSortKey(b.title)));
    const groups = collections
      .map((c) => ({ collection: c, poems: sortPoems(poems.filter((p) => p.collectionId === c.id)) }))
      .filter((g) => g.poems.length)
      .sort((a, b) => (a.collection.year || '9999').localeCompare(b.collection.year || '9999') || compareFr(a.collection.title, b.collection.title));
    const loose = sortPoems(poems.filter((p) => p.collectionId == null || !collections.some((c) => c.id === p.collectionId)));
    return { poet, groups: loose.length ? [...groups, { collection: null, poems: loose }] : groups };
  }, [id]);
  const [voiceOpen, setVoiceOpen] = useState(false);
  useRestoreScroll(`poet-${id}`, !!data);

  if (!data) return null;
  const { poet, groups } = data;
  if (!poet) {
    return (
      <div className="screen">
        <Empty title="Poète introuvable" />
      </div>
    );
  }
  const total = groups.reduce((n, g) => n + g.poems.length, 0);

  const rename = async () => {
    const name = window.prompt('Nom du poète :', poet.name)?.trim();
    if (!name || name === poet.name) return;
    const sortName = window.prompt('Classé à (nom de famille d’abord) :', sortNameFor(name))?.trim() || sortNameFor(name);
    const other = await db.poets.where('name').equalsIgnoreCase(name).first();
    if (other && other.id !== poet.id) {
      // Fusion avec un poète existant.
      await db.transaction('rw', db.poems, db.collections, db.poets, async () => {
        await db.poems.where('poetId').equals(poet.id!).modify({ poetId: other.id! });
        await db.collections.where('poetId').equals(poet.id!).modify({ poetId: other.id! });
        await db.poets.delete(poet.id!);
      });
      go(`/poete/${other.id}`, true);
    } else {
      await db.poets.update(poet.id!, { name, sortName });
    }
  };

  return (
    <div className="screen">
      <header className="screen-head with-back">
        <button type="button" className="icon-btn" aria-label="Retour" onClick={() => back('/bibliotheque')}>
          <Icon name="back" />
        </button>
        <h1 className="small">{poet.name}</h1>
        <button type="button" className="icon-btn" aria-label="Renommer" onClick={rename}>
          <Icon name="edit" />
        </button>
      </header>

      <div className="poet-hero">
        <span className="avatar large">{initials(poet.name)}</span>
        <div>
          <h2>{poet.name}</h2>
          <p className="row-sub">
            {total} poème{total > 1 ? 's' : ''}
          </p>
        </div>
      </div>
      <button type="button" className="btn secondary wide" onClick={() => setVoiceOpen(true)}>
        <Icon name="sliders" size={18} /> Voix pour tous ses poèmes{poet.voice ? ' (personnalisée)' : ''}
      </button>

      {total > 1 && (
        <button type="button" className="btn secondary wide" onClick={() => startQueue(groups.flatMap((g) => g.poems))}>
          <Icon name="play" size={16} /> Lire tous ses poèmes à la suite
        </button>
      )}

      {groups.map((g) => (
        <section key={g.collection?.id ?? 'none'} className="album">
          <h3 className="album-title">
            {g.collection ? g.collection.title : 'Sans recueil'}
            {g.collection?.year && <span className="album-year">{g.collection.year}</span>}
            {groups.length > 1 && g.poems.length > 1 && (
              <button type="button" className="icon-btn" aria-label={`Lire à la suite : ${g.collection?.title ?? 'Sans recueil'}`} onClick={() => startQueue(g.poems)}>
                <Icon name="play" size={18} />
              </button>
            )}
          </h3>
          <ul className="list">
            {g.poems.map((p) => (
              <li key={p.id}>
                <button type="button" className="row" onClick={() => go(`/poeme/${p.id}`)}>
                  <span className="row-main">
                    <span className="row-title">
                      {p.title}
                      {p.status === 'inbox' && <span className="dot" title="À découvrir" />}
                    </span>
                    <span className="row-sub">{firstLine(p.text)}</span>
                  </span>
                  <MiniStars value={p.rating} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {voiceOpen && (
        <VoiceSheet poet={poet} initialScope="poet" sample={groups[0]?.poems[0]?.text.split('\n').slice(0, 2).join(' ') ?? poet.name} onClose={() => setVoiceOpen(false)} />
      )}
    </div>
  );
}
