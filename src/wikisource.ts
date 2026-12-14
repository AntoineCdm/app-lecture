/**
 * Accès à fr.wikisource.org (bibliothèque libre, textes du domaine public)
 * via l'API MediaWiki, qui autorise les appels depuis le navigateur (origin=*).
 */
import { normalizePoemText } from './text';

const API = 'https://fr.wikisource.org/w/api.php';
export const WIKI_BASE = 'https://fr.wikisource.org/wiki/';

export interface ImportedPoem {
  title: string;
  author: string;
  collection: string;
  year: string;
  text: string;
  sourceUrl: string;
}

export interface SearchResult {
  title: string;
  snippet: string;
}

async function api<T>(params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ ...params, format: 'json', formatversion: '2', origin: '*' });
  const res = await fetch(`${API}?${query}`);
  if (!res.ok) throw new Error(`Wikisource ne répond pas (${res.status}).`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.info ?? 'Erreur Wikisource');
  return data as T;
}

export const pageUrl = (title: string) => WIKI_BASE + encodeURIComponent(title.replace(/ /g, '_'));

export async function search(q: string): Promise<SearchResult[]> {
  const data = await api<{ query?: { search: { title: string; snippet: string }[] } }>({
    action: 'query',
    list: 'search',
    srsearch: q,
    srnamespace: '0',
    srlimit: '30',
  });
  return (data.query?.search ?? []).map((r) => ({
    title: r.title,
    snippet: r.snippet.replace(/<[^>]+>/g, '').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'),
  }));
}

/** Récupère le HTML d'une page. */
export async function fetchPageHtml(title: string): Promise<{ title: string; html: string }> {
  const data = await api<{ parse: { title: string; text: string } }>({
    action: 'parse',
    page: title,
    prop: 'text',
    redirects: '1',
    disablelimitreport: '1',
  });
  return { title: data.parse.title, html: data.parse.text };
}

/** Liste des sous-pages (« Les Fleurs du mal (1868)/… »), c'est-à-dire les poèmes d'un recueil. */
export async function listSubpages(title: string): Promise<string[]> {
  const out: string[] = [];
  let cont: Record<string, string> = {};
  for (let i = 0; i < 20; i++) {
    const data = await api<{
      query?: { allpages: { title: string }[] };
      continue?: Record<string, string>;
    }>({ action: 'query', list: 'allpages', apprefix: title + '/', apnamespace: '0', aplimit: '500', ...cont });
    out.push(...(data.query?.allpages ?? []).map((p) => p.title));
    if (!data.continue) break;
    cont = data.continue;
  }
  return out;
}

/** Télécharge et analyse un poème. Renvoie null si la page ne contient pas de poème. */
export async function fetchPoem(title: string): Promise<ImportedPoem | null> {
  const page = await fetchPageHtml(title);
  return parsePoemPage(page.html, page.title, new DOMParser());
}

/* ------------------------------------------------------------------ */
/* Analyse du HTML                                                     */
/* ------------------------------------------------------------------ */

const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TABLE', 'TR', 'BLOCKQUOTE', 'DL', 'DD']);

/** Convertit un fragment HTML de poème en texte (<br> = vers, paragraphe = strophe). */
function nodeToText(node: Node): string {
  let out = '';
  node.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      out += (child.textContent ?? '').replace(/[\t\n\r ]+/g, ' ');
    } else if (child.nodeType === 1) {
      const el = child as Element;
      if (el.tagName === 'BR') out += '\n';
      else if (el.classList.contains('mw-poem-indented')) out += '  ' + nodeToText(el);
      else if (BLOCK.has(el.tagName)) out += '\n' + nodeToText(el) + '\n\n';
      else out += nodeToText(el);
    }
  });
  return out;
}

/** Un vers (avec son éventuel retrait), ou null pour une ligne vide. */
type RawLine = { text: string; indent: boolean } | null;

function toRawLines(text: string): RawLine[] {
  const lines: RawLine[] = text.split('\n').map((l) => {
    const t = l.trim();
    return t ? { text: t, indent: /^ * /.test(l) } : null;
  });
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines;
}

/**
 * Assemble les blocs du poème. Un poème à cheval sur deux pages du livre est découpé
 * en plusieurs blocs : si le bloc précédent finit sans ponctuation forte, le vers continue.
 * Si le poème n'a aucune ligne vide mais que certains vers sont en retrait,
 * ce retrait marque le début des strophes (usage des éditions anciennes).
 */
function assemble(blocks: string[]): string {
  let lines: RawLine[] = [];
  for (const block of blocks) {
    const next = toRawLines(block);
    if (!next.length) continue;
    const prev = lines[lines.length - 1];
    if (prev) lines.push(...(/[.!?;:…»]$/.test(prev.text) ? [null] : []));
    lines.push(...next);
  }
  // Une seule ligne vide entre deux strophes.
  lines = lines.filter((l, i) => l || (i > 0 && lines[i - 1]));

  const verses = lines.filter((l): l is { text: string; indent: boolean } => !!l);
  const indented = verses.filter((l, i) => i > 0 && l.indent).length;
  if (verses.length === lines.length && indented >= 1 && indented <= verses.length / 3) {
    lines = verses.flatMap((l, i) => (i > 0 && l.indent ? [null, l] : [l]));
  }
  return normalizePoemText(lines.map((l) => (l ? l.text : '')).join('\n'));
}

/** Retire l'année entre parenthèses : « Les Fleurs du mal (1868) » → titre + année. */
function splitYear(name: string): { name: string; year: string } {
  const m = name.match(/^(.*?)\s*\((\d{4})\)\s*$/);
  return m ? { name: m[1].trim(), year: m[2] } : { name: name.trim(), year: '' };
}

/** « (Alphonse de Lamartine) - non signé » → « Alphonse de Lamartine ». */
function cleanAuthor(author: string): string {
  return author
    .replace(/\s*[-–—]\s*non sign\S*/i, '')
    .replace(/^\((.*)\)$/, '$1')
    .trim();
}

/** Analyse le HTML d'une page Wikisource. Le DOMParser est injecté pour pouvoir tester hors navigateur. */
export function parsePoemPage(html: string, pageTitle: string, parser: DOMParser): ImportedPoem | null {
  const doc = parser.parseFromString(`<html><body>${html}</body></html>`, 'text/html');
  const txt = (sel: string) => doc.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  // Métadonnées (dans l'en-tête de la page, avant le nettoyage).
  const author = cleanAuthor(txt('.ws-author') || txt('.headertemplate-author') || txt('a[href^="/wiki/Auteur:"]'));
  const partOf = txt('[itemprop="isPartOf"] [itemprop="name"]');
  let year = (txt('.ws-year') || txt('time[itemprop="datePublished"]')).match(/\d{4}/)?.[0] ?? '';

  // Nettoyage : numéros de page, notes, bandeaux.
  doc
    .querySelectorAll(
      '.ws-noexport, .pagenum, .ws-pagenum, sup, .reference, .mw-editsection, style, script, [class*="lineno"], .ws-summary, .noprint, figure',
    )
    .forEach((el) => el.remove());

  let blocks = Array.from(doc.querySelectorAll('.poem'));
  if (!blocks.length) {
    // Repli : paragraphes contenant des retours à la ligne.
    blocks = Array.from(doc.querySelectorAll('p')).filter((p) => p.querySelector('br'));
  }
  const text = assemble(blocks.map((b) => nodeToText(b)));
  if (!text || text.split('\n').filter((l) => l.trim()).length < 2) return null;

  const segments = pageTitle.split('/');
  const last = splitYear(segments[segments.length - 1]);
  const coll = splitYear(partOf || (segments.length > 1 ? segments[0] : ''));
  if (!year) year = coll.year || last.year;
  // « Les Odes (Ronsard) » → « Les Odes »
  const surname = author.split(' ').pop() ?? '';
  const collection = surname ? coll.name.replace(new RegExp(`\\s*\\(${surname}\\)$`), '') : coll.name;

  return {
    title: last.name,
    author: author || 'Anonyme',
    collection,
    year,
    text,
    sourceUrl: pageUrl(pageTitle),
  };
}

/** Auteur d'une page (pour un recueil dont les sous-pages n'ont pas d'en-tête). */
export function parseAuthor(html: string, parser: DOMParser): string {
  const doc = parser.parseFromString(`<html><body>${html}</body></html>`, 'text/html');
  const q = (sel: string) => doc.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return cleanAuthor(q('.ws-author') || q('.headertemplate-author') || q('a[href^="/wiki/Auteur:"]'));
}
