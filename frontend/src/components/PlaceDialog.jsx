import { useState } from 'react';
import { PLACE_STATES } from '../lib/format.js';
import { Dialog } from './Dialog.jsx';
import { Icon } from './Icon.jsx';

// Search, pick, then confirm. The search only starts on demand: OpenStreetMap forbids suggestions while typing.
export function PlaceDialog({ target, onClose, mutate, ask, announce }) {
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState(null);
  const [choice, setChoice] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [shownFor, setShownFor] = useState(null);
  if (shownFor !== target) {
    setShownFor(target);
    setAnswer(null);
    setError('');
    if (target) {
      const { name, city } = target.stop;
      setQuery(name.toLowerCase().includes(city.toLowerCase()) ? name : `${name}, ${city}`);
    }
  }

  const stop = target?.stop;
  const place = stop?.place;
  const path = target ? `/days/${target.day}/stops/${target.index}/place` : '';

  async function attempt(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const search = event => {
    event.preventDefault();
    if (query.trim().length < 3) {
      setError('Écrivez au moins 3 caractères.');
      return;
    }
    attempt(async () => {
      setAnswer(await ask('/places/search', 'POST', { query: query.trim() }));
      setChoice(0);
    });
  };

  const change = (method, body, message) =>
    attempt(async () => {
      await mutate(path, method, body);
      announce(message, stop.id);
      onClose();
    });

  return (
    <Dialog open={!!target} onClose={onClose} eyebrow={stop?.name} title="Situer sur la carte">
      {place && (
        <div className="place-current">
          <p>
            <span className={`state state-${place.state}`}>{PLACE_STATES[place.state].label}</span> {place.label}
          </p>
          <p className="fine">Source : {place.source}.</p>
          <div className="inline-actions">
            {place.state === 'located' ? (
              <button
                type="button"
                className="btn btn-small btn-ink"
                aria-disabled={busy}
                onClick={() => change('PUT', { confirmed: true }, `Position de « ${stop.name} » confirmée.`)}
              >
                <Icon name="check" size={16} /> C’est bien là
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-small btn-ghost"
                aria-disabled={busy}
                onClick={() => change('PUT', { confirmed: false }, `Position de « ${stop.name} » à confirmer.`)}
              >
                Finalement, à confirmer
              </button>
            )}
            <button
              type="button"
              className="btn btn-small btn-quiet"
              aria-disabled={busy}
              onClick={() => change('DELETE', {}, `Position de « ${stop.name} » retirée.`)}
            >
              Retirer la position
            </button>
          </div>
        </div>
      )}
      <form onSubmit={search} className="place-search" noValidate>
        <div className="field">
          <label htmlFor="place-query">{place ? 'Chercher une autre position' : 'Nom du lieu et ville'}</label>
          <div className="input-with-button">
            <input
              id="place-query"
              value={query}
              maxLength={200}
              autoComplete="off"
              onChange={event => setQuery(event.target.value)}
            />
            <button type="submit" className="btn btn-ink" aria-disabled={busy} aria-busy={busy}>
              {busy ? 'Recherche' : 'Chercher'}
            </button>
          </div>
          <p className="field-hint">Ce texte est envoyé à OpenStreetMap, rien d’autre.</p>
        </div>
      </form>
      {error && (
        <p className="notice notice-danger" role="alert">
          <Icon name="alert" /> <span>{error}</span>
        </p>
      )}
      <div role="status">
        {answer?.results.length === 0 && (
          <p className="notice notice-info">
            <Icon name="info" />
            <span>
              Aucun résultat. Essayez un nom plus court, ou seulement la ville. Sinon l’activité reste « supposée », et
              ce n’est pas un problème.
            </span>
          </p>
        )}
      </div>
      {answer?.results.length > 0 && (
        <form
          className="place-answer"
          onSubmit={event => {
            event.preventDefault();
            change('PUT', { query: answer.query, choice }, `« ${stop.name} » est située. Il reste à confirmer.`);
          }}
        >
          <fieldset className="place-results">
            <legend>Lequel est le bon ?</legend>
            {answer.results.map((result, index) => (
              <label key={`${result.lat}-${result.lon}-${index}`} className="check">
                <input type="radio" name="place" checked={choice === index} onChange={() => setChoice(index)} />
                <span>{result.label}</span>
              </label>
            ))}
          </fieldset>
          <p className="fine">
            Résultats{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
              © les contributeurs d’OpenStreetMap
            </a>
          </p>
          <div className="dialog-actions">
            <button type="submit" className="btn btn-primary" aria-disabled={busy}>
              Placer sur la carte <Icon name="pin" />
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
