import { Icon } from './Icon.jsx';

// The brand mark: a distant bird drawn with two arcs, like the ones in the landscapes.
export function BirdMark({ className = '' }) {
  return (
    <svg
      className={`bird-mark ${className}`}
      viewBox="0 0 40 20"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 13 Q11 2 20 12 Q29 2 37 13" />
    </svg>
  );
}

export function Header({ page }) {
  return (
    <header className="site-header">
      <a href="#" className="logo" aria-label="Runaway, accueil">
        runaway
        <BirdMark />
      </a>
      <nav aria-label="Navigation principale" className="site-nav">
        {page !== 'new' && (
          <a href="#nouveau" className="btn btn-small btn-ink">
            Nouveau voyage
          </a>
        )}
      </nav>
    </header>
  );
}

export function Footer({ onJournal }) {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <p className="logo footer-logo">
          runaway
          <BirdMark />
        </p>
        <p className="footer-text">
          Projet étudiant pour préparer un voyage entre amis. Runaway ne vend rien, ne réserve rien et n’affiche aucun
          prix trouvé sur internet : tous les montants viennent du groupe.
        </p>
        <div className="footer-actions">
          <a className="footer-link" href="#confidentialite">
            Confidentialité
          </a>
          <button type="button" className="footer-link" onClick={onJournal}>
            <Icon name="book" size={16} /> Journal du projet
          </button>
        </div>
      </div>
    </footer>
  );
}
