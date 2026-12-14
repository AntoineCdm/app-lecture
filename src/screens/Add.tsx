import { go } from '../hooks';
import { Icon } from '../components/Icon';

export function Add() {
  return (
    <div className="screen">
      <header className="screen-head">
        <h1>Ajouter</h1>
      </header>
      <div className="choices">
        <button type="button" className="choice" onClick={() => go('/wikisource')}>
          <Icon name="globe" size={28} />
          <span>
            <strong>Chercher sur Wikisource</strong>
            <small>Des milliers de poèmes du domaine public. Un poème ou un recueil entier.</small>
          </span>
        </button>
        <button type="button" className="choice" onClick={() => go('/nouveau')}>
          <Icon name="paste" size={28} />
          <span>
            <strong>Coller ou saisir un texte</strong>
            <small>Copiez un poème depuis n’importe où, ou importez un fichier .txt.</small>
          </span>
        </button>
      </div>
    </div>
  );
}
