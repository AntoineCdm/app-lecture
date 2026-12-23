/**
 * Analyse des pages Wikisource. Les extraits HTML sont écrits à la main, sur le modèle
 * des balises que `parsePoemPage` recherche : ils ne détectent pas un changement du site.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOMParser } from 'linkedom';
import { parseAuthor, parsePoemPage } from '../src/wikisource';

const parser = new DOMParser() as unknown as globalThis.DOMParser;
const parse = (html: string, title = 'Recueil/Poème') => parsePoemPage(html, title, parser);
const poem = (html: string) => `<div class="poem"><p>${html}</p></div>`;

test('lit le titre, le poète, le recueil, l’année et les strophes', () => {
  const html = `
    <div class="ws-noexport">
      <span class="ws-author">Charles Baudelaire</span>
      <span itemprop="isPartOf"><span itemprop="name">Les Fleurs du mal (1868)</span></span>
      <span class="ws-year">1868</span>
    </div>
    <div class="poem">
      <p>Premier vers,<br />\nDeuxième vers.</p>
      <p>Troisième vers,<br />\nQuatrième vers.</p>
    </div>`;
  assert.deepEqual(parse(html, 'Les Fleurs du mal (1868)/L’Albatros'), {
    title: 'L’Albatros',
    author: 'Charles Baudelaire',
    collection: 'Les Fleurs du mal',
    year: '1868',
    text: 'Premier vers,\nDeuxième vers.\n\nTroisième vers,\nQuatrième vers.',
    sourceUrl: 'https://fr.wikisource.org/wiki/Les_Fleurs_du_mal_(1868)%2FL%E2%80%99Albatros',
  });
});

test('sans en-tête, déduit le recueil et l’année du titre de la page', () => {
  const p = parse(poem('Un,<br />deux.'), 'Poèmes saturniens (1866)/Chanson d’automne');
  assert.equal(p?.title, 'Chanson d’automne');
  assert.equal(p?.collection, 'Poèmes saturniens');
  assert.equal(p?.year, '1866');
  assert.equal(p?.author, 'Anonyme');
});

test('retire le nom du poète du titre du recueil', () => {
  const html = `<span class="ws-author">Pierre de Ronsard</span>${poem('Un,<br />deux.')}`;
  assert.equal(parse(html, 'Les Odes (Ronsard)/Mignonne')?.collection, 'Les Odes');
});

test('retire numéros de page, appels de note et numéros de vers', () => {
  const html = poem(
    '<span class="pagenum">12</span>Un<sup class="reference">[1]</sup>,<br /><span class="ws-lineno">5</span>deux.',
  );
  assert.equal(parse(html)?.text, 'Un,\ndeux.');
});

test('recolle une strophe coupée par un changement de page', () => {
  assert.equal(parse(poem('Un,<br />deux') + poem('trois,<br />quatre.'))?.text, 'Un,\ndeux\ntrois,\nquatre.');
});

test('sépare deux blocs quand le premier finit par une ponctuation forte', () => {
  assert.equal(parse(poem('Un,<br />deux.') + poem('Trois,<br />quatre.'))?.text, 'Un,\ndeux.\n\nTrois,\nquatre.');
});

test('un retrait isolé marque le début d’une strophe', () => {
  const html = poem('Un,<br />\ndeux,<br />\ntrois.<br />\n&#160;&#160;Quatre,<br />\ncinq,<br />\nsix.');
  assert.equal(parse(html)?.text, 'Un,\ndeux,\ntrois.\n\nQuatre,\ncinq,\nsix.');
});

test('des retraits fréquents ne sont pas pris pour des strophes', () => {
  const html = poem('Un,<br />&#160;&#160;deux,<br />trois,<br />&#160;&#160;quatre.');
  assert.equal(parse(html)?.text, 'Un,\ndeux,\ntrois,\nquatre.');
});

test('sans bloc « poem », se rabat sur les paragraphes à retours à la ligne', () => {
  const html = '<p>Une préface en prose.</p><p>Un,<br />deux.</p>';
  assert.equal(parse(html)?.text, 'Un,\ndeux.');
});

test('renvoie null quand la page ne contient pas de poème', () => {
  assert.equal(parse('<p>Une préface en prose.</p>'), null);
  assert.equal(parse(poem('Un seul vers.')), null);
});

test('nettoie le nom de l’auteur', () => {
  const html = '<span class="ws-author">(Alphonse de Lamartine) - non signé</span>';
  assert.equal(parseAuthor(html, parser), 'Alphonse de Lamartine');
  assert.equal(parseAuthor('<a href="/wiki/Auteur:Paul_Verlaine">Paul Verlaine</a>', parser), 'Paul Verlaine');
});
