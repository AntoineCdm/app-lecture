import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addPoem, compareFr, db, deletePoem, updatePoem, type Collection, type PoemInput, type Status } from '../db';
import { back, go, toast } from '../hooks';
import { player } from '../player';
import { normalizePoemText } from '../text';
import { Segmented } from '../components/Controls';
import { Icon } from '../components/Icon';

const EMPTY: PoemInput = { title: '', poet: '', collection: '', year: '', text: '', status: 'kept' };

/** Brouillon transmis par l'écran Wikisource (« Modifier avant d'ajouter »). */
export function setDraft(draft: Partial<PoemInput>) {
  sessionStorage.setItem('draft', JSON.stringify(draft));
}

/** Formulaire d'ajout (id absent) ou de modification d'un poème. */
export function PoemForm({ id }: { id?: number }) {
  const [form, setForm] = useState<PoemInput | null>(id ? null : EMPTY);
  const fileRef = useRef<HTMLInputElement>(null);
  const poets = useLiveQuery(() => db.poets.toArray(), [], []);
  const poetMatch = poets.find((p) => p.name.toLowerCase() === form?.poet.trim().toLowerCase());
  const collections = useLiveQuery<Collection[], Collection[]>(
    () => (poetMatch ? db.collections.where('poetId').equals(poetMatch.id!).toArray() : []),
    [poetMatch?.id],
    [],
  );

  useEffect(() => {
    if (id) {
      (async () => {
        const poem = await db.poems.get(id);
        if (!poem) return;
        const poet = await db.poets.get(poem.poetId);
        const coll = poem.collectionId != null ? await db.collections.get(poem.collectionId) : undefined;
        setForm({
          title: poem.title,
          poet: poet?.name ?? '',
          collection: coll?.title ?? '',
          year: coll?.year ?? '',
          text: poem.text,
          status: poem.status,
        });
      })();
    } else {
      const raw = sessionStorage.getItem('draft');
      if (raw) {
        sessionStorage.removeItem('draft');
        setForm({ ...EMPTY, ...JSON.parse(raw) });
      }
    }
  }, [id]);

  if (!form) return null;
  const set = (patch: Partial<PoemInput>) => setForm({ ...form, ...patch });

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) set({ text: normalizePoemText(text) });
    } catch {
      toast('Collez le texte directement dans le champ (appui long › Coller).');
    }
  };

  const loadFile = async (file: File) => {
    const text = normalizePoemText(await file.text());
    const lines = text.split('\n');
    // Si le fichier commence par un titre isolé, on le reprend.
    if (!form.title && lines.length > 2 && lines[0].trim() && !lines[1].trim()) {
      set({ title: lines[0].trim(), text: lines.slice(2).join('\n') });
    } else {
      set({ text, title: form.title || file.name.replace(/\.[^.]+$/, '') });
    }
  };

  const save = async () => {
    const input = { ...form, text: normalizePoemText(form.text) };
    if (!input.text.trim()) {
      toast('Le texte du poème est vide.');
      return;
    }
    if (id) {
      await updatePoem(id, input);
      toast('Modifications enregistrées');
      back(`/poeme/${id}`);
    } else {
      const newId = await addPoem(input);
      toast('Poème ajouté');
      go(`/poeme/${newId}`, true);
    }
  };

  const remove = async () => {
    if (!id || !window.confirm('Supprimer définitivement ce poème ?')) return;
    if (player.getState().poemId === id) player.close();
    await deletePoem(id);
    toast('Poème supprimé');
    go('/catalogue', true);
  };

  return (
    <div className="screen form-screen">
      <header className="screen-head with-back">
        <button type="button" className="icon-btn" aria-label="Annuler" onClick={() => back(id ? `/poeme/${id}` : '/ajouter')}>
          <Icon name="back" />
        </button>
        <h1 className="small">{id ? 'Modifier' : 'Nouveau poème'}</h1>
        <button type="button" className="btn primary small" onClick={save}>
          Enregistrer
        </button>
      </header>

      <label className="field">
        <span>Titre</span>
        <input value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="L’Albatros" />
      </label>
      <label className="field">
        <span>Poète</span>
        <input value={form.poet} onChange={(e) => set({ poet: e.target.value })} list="poets-list" placeholder="Charles Baudelaire" autoComplete="off" />
        <datalist id="poets-list">
          {poets
            .slice()
            .sort((a, b) => compareFr(a.sortName, b.sortName))
            .map((p) => (
              <option key={p.id} value={p.name} />
            ))}
        </datalist>
      </label>
      <div className="field-row">
        <label className="field grow">
          <span>Recueil (facultatif)</span>
          <input value={form.collection} onChange={(e) => set({ collection: e.target.value })} list="coll-list" placeholder="Les Fleurs du mal" autoComplete="off" />
          <datalist id="coll-list">
            {collections.map((c) => (
              <option key={c.id} value={c.title} />
            ))}
          </datalist>
        </label>
        <label className="field year">
          <span>Année</span>
          <input value={form.year} onChange={(e) => set({ year: e.target.value })} inputMode="numeric" placeholder="1857" />
        </label>
      </div>

      <div className="field">
        <div className="field-head">
          <span>Texte</span>
          <div className="field-actions">
            <button type="button" className="link-btn" onClick={paste}>
              <Icon name="paste" size={16} /> Coller
            </button>
            <button type="button" className="link-btn" onClick={() => fileRef.current?.click()}>
              <Icon name="file" size={16} /> Fichier .txt
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,text/plain"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) loadFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>
        <textarea
          className="poem-input"
          value={form.text}
          onChange={(e) => set({ text: e.target.value })}
          placeholder={'Un vers par ligne.\nUne ligne vide entre deux strophes.'}
          rows={16}
        />
        <p className="hint">Un vers par ligne, une ligne vide entre les strophes.</p>
      </div>

      <div className="field">
        <span>Ranger dans</span>
        <Segmented<Status>
          value={form.status}
          onChange={(status) => set({ status })}
          options={[
            { value: 'inbox', label: 'À découvrir' },
            { value: 'kept', label: 'Gardés' },
            { value: 'discarded', label: 'Virés' },
          ]}
        />
      </div>

      <button type="button" className="btn primary wide" onClick={save}>
        Enregistrer
      </button>
      {id && (
        <button type="button" className="btn danger wide" onClick={remove}>
          <Icon name="trash" size={18} /> Supprimer ce poème
        </button>
      )}
    </div>
  );
}
