import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { DEPARTURES, STYLES, plural, shortRange } from '../lib/format.js';
import { go, tripHash } from '../lib/route.js';
import { forgetTrip, listTrips, rememberTrip } from '../lib/storage.js';
import { INSPIRATIONS } from '../data/inspirations.js';
import { Icon } from './Icon.jsx';
import { Landscape } from './Landscape.jsx';

// The brief as one sentence: the first thing to do is also the best explanation of the project.
function Sentence({ onStart }) {
  const [draft, setDraft] = useState({ departure: 'paris', destination: '', travelers: '4', budget: '400' });
  const set = key => event => setDraft({ ...draft, [key]: event.target.value });
  return (
    <form
      className="sentence"
      onSubmit={event => {
        event.preventDefault();
        onStart(draft);
      }}
    >
      <p>
        On part de{' '}
        <select aria-label="Ville de départ" value={draft.departure} onChange={set('departure')}>
          {Object.entries(DEPARTURES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>{' '}
        vers{' '}
        <input
          aria-label="Destination"
          className="sentence-destination"
          value={draft.destination}
          onChange={set('destination')}
          placeholder="une destination"
          maxLength={100}
          autoComplete="off"
        />
        , à{' '}
        <select aria-label="Nombre de voyageurs" value={draft.travelers} onChange={set('travelers')}>
          {Array.from({ length: 8 }, (_, i) => (
            <option key={i + 1}>{i + 1}</option>
          ))}
        </select>
        , avec{' '}
        <span className="sentence-amount">
          <input
            aria-label="Plafond par personne, en euros"
            inputMode="numeric"
            value={draft.budget}
            onChange={set('budget')}
            maxLength={5}
          />
          €
        </span>{' '}
        maximum chacun.
      </p>
      <button type="submit" className="btn btn-primary">
        Choisir les dates <Icon name="arrow" />
      </button>
    </form>
  );
}

const GESTURES = [
  {
    key: 'keep',
    icon: 'lock',
    title: 'On garde',
    text: 'Une décision prise se verrouille. Personne ne la change par erreur, même en raccourcissant le voyage.',
  },
  {
    key: 'change',
    icon: 'edit',
    title: 'On change',
    text: 'Chaque modification se compare avant d’être appliquée. Et si le groupe regrette, on revient en arrière.',
  },
  {
    key: 'implies',
    icon: 'route',
    title: 'Ça implique',
    text: 'Une nuit de plus ? Vous voyez aussitôt ce que devient le budget, et quels montants sont à revoir.',
  },
];

function GestureDemo({ kind }) {
  const [on, setOn] = useState(false);
  if (kind === 'keep')
    return (
      <button type="button" className="demo demo-keep" aria-pressed={on} onClick={() => setOn(!on)}>
        <span>
          <strong>Dîner au logement</strong>
          <small>Vendredi soir</small>
        </span>
        <span className={`keep ${on ? 'keep-on' : ''}`}>
          <Icon name={on ? 'lock' : 'unlock'} size={16} /> {on ? 'Gardé' : 'On garde'}
        </span>
      </button>
    );
  if (kind === 'change')
    return (
      <div className="demo demo-change">
        <s>Musée le matin</s>
        <strong>Marché le matin</strong>
      </div>
    );
  return (
    <ul className="demo demo-implies">
      <li>
        <Icon name="check" size={16} /> Repas, par jour : recalculés
      </li>
      <li className="is-doubt">
        <Icon name="alert" size={16} /> Logement, pour le séjour : à revoir
      </li>
    </ul>
  );
}

export function Home({ onInspiration, flash = '', onFlashDone }) {
  const [recent, setRecent] = useState(listTrips);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Shown for this visit only: the app-level message is consumed on arrival.
  const [notice] = useState(flash);
  useEffect(() => {
    if (flash) onFlashDone?.();
  }, [flash, onFlashDone]);

  async function openExample() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await api('/trips/example', { method: 'POST' });
      rememberTrip({
        id: created.id,
        readToken: created.read_token,
        editToken: created.edit_token,
        example: true,
        destination: 'Côte basque (exemple)',
      });
      go(tripHash(created.id, created.read_token));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  function forget(id) {
    forgetTrip(id);
    setRecent(listTrips());
    // The button that held the focus is gone.
    document.getElementById('recent-title')?.focus();
  }

  return (
    <>
      <section className="hero sky-equilibre" aria-labelledby="hero-title">
        <div className="hero-text">
          {notice && (
            <p className="notice notice-info" role="status">
              <Icon name="check" /> <span>{notice}</span>
            </p>
          )}
          <h1 id="hero-title" className="display hero-title">
            Des envies en vrac.
            <br />
            Un départ ensemble.
          </h1>
          <Sentence onStart={onInspiration} />
          <p className="hero-example">
            Envie de voir avant ?{' '}
            <button type="button" className="link-button" onClick={openExample} aria-disabled={busy} aria-busy={busy}>
              {busy ? 'Ouverture de l’exemple' : 'Explorer un exemple'}
            </button>
          </p>
          {error && (
            <p className="notice notice-danger" role="alert">
              <Icon name="alert" /> {error}
            </p>
          )}
        </div>
        <Landscape variant="equilibre" className="hero-landscape" wide />
      </section>

      {recent.length > 0 && (
        <section className="recent page-section" aria-labelledby="recent-title">
          <h2 id="recent-title" className="title" tabIndex={-1}>
            Vos voyages
          </h2>
          <ul className="trip-list">
            {recent.map(trip => (
              <li key={trip.id} className="trip-row">
                <a href={tripHash(trip.id, trip.readToken)} className="trip-link">
                  <strong>{trip.destination || 'Voyage sans titre'}</strong>
                  <span>
                    {[shortRange(trip.start, trip.end), trip.editToken ? 'vous organisez' : 'lecture seule']
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </a>
                <button
                  type="button"
                  className="btn btn-small btn-quiet"
                  onClick={() => forget(trip.id)}
                  aria-label={`Oublier ${trip.destination || 'ce voyage'} sur ce navigateur`}
                >
                  Oublier
                </button>
              </li>
            ))}
          </ul>
          <p className="fine">
            Cette liste est gardée seulement dans ce navigateur, avec la clé d’organisateur de vos voyages.
          </p>
        </section>
      )}

      <section className="page-section" aria-labelledby="gestures-title">
        <h2 id="gestures-title" className="title-big">
          Un voyage de groupe se décide en trois gestes
        </h2>
        <div className="gestures">
          {GESTURES.map(({ key, icon, title, text }) => (
            <article key={key} className="gesture">
              <GestureDemo kind={key} />
              <h3 className="title">
                <Icon name={icon} size={20} /> {title}
              </h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="honesty" aria-labelledby="honesty-title">
        <div className="honesty-inner">
          <h2 id="honesty-title" className="title-big">
            Un prix inconnu n’est pas un prix nul
          </h2>
          <p>
            Tant qu’il manque un montant, Runaway ne dira jamais que vous êtes dans le budget. Il vous dit ce qu’il
            manque. Même règle pour les lieux : la carte montre ce qui est vérifié, et ce qui n’est encore qu’une idée.
          </p>
        </div>
      </section>

      <section className="page-section" aria-labelledby="ideas-title">
        <h2 id="ideas-title" className="title-big">
          Par où commencer
        </h2>
        <ul className="idea-grid">
          {INSPIRATIONS.map(idea => (
            <li key={idea.id}>
              <button type="button" className="idea" onClick={() => onInspiration(idea)}>
                <span className={`idea-art sky-${idea.style}`}>
                  <Landscape variant={idea.style} />
                </span>
                <strong>{idea.destination}</strong>
                <span>
                  {idea.note}. Depuis {DEPARTURES[idea.departure]}, à {plural(idea.travelers, 'personne')}.
                </span>
                <span className="sr-only">Ambiance : {STYLES[idea.style].label}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="fine">Ce sont des points de départ à discuter : rien n’est réservé, chiffré ni vérifié.</p>
      </section>
    </>
  );
}
