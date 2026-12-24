import { useCallback, useEffect, useRef, useState } from 'react';
import { api, copyText } from '../lib/api.js';
import { DEPARTURES, dayCount, euros, plural, shortRange } from '../lib/format.js';
import { tripHash } from '../lib/route.js';
import { getTrip, rememberTrip } from '../lib/storage.js';
import { AMBIENCE_LABELS, Ambience, ambienceFor, useAmbiencePaused } from './Ambience.jsx';
import { Budget } from './Budget.jsx';
import { Carnet } from './Carnet.jsx';
import { EditTripDialog } from './EditTripDialog.jsx';
import { History } from './History.jsx';
import { Icon } from './Icon.jsx';
import { Landscape } from './Landscape.jsx';
import { PrintSheet } from './PrintSheet.jsx';
import { Programme } from './Programme.jsx';
import { knownAmount, verdictOf } from './Verdict.jsx';

const TABS = [
  ['programme', 'Programme'],
  ['budget', 'Budget'],
  ['historique', 'Historique'],
  ['carnet', 'Carnet'],
];
const MISSING_KEY = 'Ce lien est incomplet : la clé de lecture manque.';

function resolveTokens(route) {
  const local = getTrip(route.id);
  return {
    readToken: route.key || local?.readToken || null,
    // The reader view ignores a locally known organizer key on purpose.
    editToken: route.readerView ? null : local?.editToken || null,
  };
}

async function fetchTrip(route) {
  const current = resolveTokens(route);
  const token = current.editToken || current.readToken;
  if (!token) return { current };
  try {
    return { current, result: await api(`/trips/${route.id}`, { token }) };
  } catch (failure) {
    return { current, failure };
  }
}

function Cover({ trip, canEdit, onEdit, onShare }) {
  const p = trip.preferences;
  const mood = ambienceFor(p);
  const [paused, setPaused] = useAmbiencePaused();
  return (
    <section className={`cover sky-${p.style}`} aria-labelledby="trip-title" data-paused={paused || undefined}>
      <div className="cover-text">
        <h1 id="trip-title" className="display cover-title">
          {p.destination}
        </h1>
        <p className="cover-facts">
          {shortRange(p.start_date, p.end_date)}
          <span>{plural(dayCount(p.start_date, p.end_date), 'jour')}</span>
          <span>
            {plural(p.travelers, 'voyageur')} depuis {DEPARTURES[p.departure]}
          </span>
        </p>
        <div className="cover-actions">
          {canEdit ? (
            <>
              <button type="button" className="btn btn-ink" onClick={onEdit}>
                <Icon name="edit" size={16} /> Modifier le voyage
              </button>
              <button type="button" className="btn btn-paper" onClick={onShare}>
                <Icon name="share" size={16} /> Partager
              </button>
            </>
          ) : (
            <p className="cover-reader">
              <Icon name="eye" size={16} /> Lecture seule
            </p>
          )}
        </div>
      </div>
      <Landscape variant={p.style} className="cover-landscape" wide />
      <Ambience mood={mood} />
      <button
        type="button"
        className="ambience-toggle"
        onClick={() => setPaused(value => !value)}
        aria-label={`${paused ? 'Relancer' : 'Mettre en pause'} l’animation « ${AMBIENCE_LABELS[mood].toLowerCase()} »`}
      >
        <Icon name={paused ? 'play' : 'pause'} size={16} />
      </button>
    </section>
  );
}

// The state of the budget follows everywhere: every decision has a price, or an unknown one.
function BudgetPill({ budget, onOpen }) {
  const { central } = budget.scenarios;
  const { tone, icon, text } = verdictOf(central);
  return (
    <button type="button" className={`budget-pill status-${tone}`} onClick={onOpen}>
      <Icon name={icon} size={18} />
      <span>
        <strong>{knownAmount(central)}</strong> sur {euros(budget.ceiling_cents)}
      </span>
      <span className="sr-only">par personne, scénario central. {text}. Ouvrir le budget</span>
    </button>
  );
}

export function TripView({ route, onDeleted }) {
  const [tokens, setTokens] = useState(() => resolveTokens(route));
  const [trip, setTrip] = useState(null);
  const [error, setError] = useState(null);
  const [conflict, setConflict] = useState(false);
  const [tab, setTab] = useState('programme');
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState(null);
  const tabRefs = useRef({});

  // State is only updated once the request has answered (in the promise callback).
  const show = useCallback(({ current, result, failure }) => {
    // Without any key there is nothing to fetch: the page shows MISSING_KEY from the tokens state.
    if (!result && !failure) return;
    if (failure) {
      setTokens(current);
      setError(
        failure.status === 404
          ? 'Voyage introuvable : le lien est peut-être incomplet ou remplacé, ou le voyage a été supprimé.'
          : failure.message,
      );
      return;
    }
    setTokens(result.role !== 'organizer' && current.editToken ? { ...current, editToken: null } : current);
    setTrip(result);
    setError(null);
    setConflict(false);
    remember(result, { readToken: current.readToken });
  }, []);

  const load = useCallback(() => fetchTrip(route).then(show), [route, show]);

  // Another route shows another trip: clear the previous one during render, then fetch.
  const [shownRoute, setShownRoute] = useState(route);
  if (shownRoute !== route) {
    setShownRoute(route);
    setTokens(resolveTokens(route));
    setTrip(null);
    setError(null);
  }
  useEffect(() => {
    fetchTrip(route).then(show);
  }, [route, show]);

  const announce = useCallback((message, { undo } = {}) => setToast({ message, undo }), []);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), toast.undo ? 9000 : 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  const canEdit = !!(trip && trip.role === 'organizer' && tokens.editToken);

  // Reading beside the trip itself: history, preview, place search.
  const tripId = trip?.id;
  const token = canEdit ? tokens.editToken : tokens.readToken;
  const ask = useCallback(
    (path, method = 'GET', body) => api(`/trips/${tripId}${path}`, { method, token, body }),
    [tripId, token],
  );

  const mutate = useCallback(
    async (path, method, body) => {
      const revision = { expected_revision: trip.revision };
      try {
        const updated = await api(
          `/trips/${trip.id}${path}${method === 'DELETE' ? `?${new URLSearchParams(revision)}` : ''}`,
          { method, token: tokens.editToken, body: method === 'DELETE' ? undefined : { ...body, ...revision } },
        );
        setTrip(updated);
        setConflict(false);
        if (path === '/preferences' || path.endsWith('/restore')) remember(updated);
        return updated;
      } catch (e) {
        if (e.code === 'revision_conflict') setConflict(true);
        throw e;
      }
    },
    [trip, tokens.editToken],
  );

  async function undo() {
    try {
      await mutate(`/versions/${toast.undo}/restore`, 'POST', {});
      setToast({ message: 'C’est annulé.' });
    } catch (e) {
      setToast({ message: e.message });
    }
  }

  async function share() {
    const url = `${window.location.origin}${window.location.pathname}${tripHash(trip.id, tokens.readToken, true)}`;
    if (await copyText(url)) announce('Lien de lecture copié : envoyez-le au groupe.');
    else openTab('carnet');
  }

  function openTab(key) {
    setTab(key);
    tabRefs.current[key]?.focus();
  }

  function onTabKey(event, index) {
    const offset = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!offset) return;
    event.preventDefault();
    openTab(TABS[(index + offset + TABS.length) % TABS.length][0]);
  }

  function onRenewed(kind, value) {
    const field = kind === 'read' ? 'readToken' : 'editToken';
    rememberTrip({ id: trip.id, [field]: value });
    setTokens(current => ({ ...current, [field]: value }));
    // The address holds the read key: the dead one is replaced there too, without a trace in the history.
    if (kind === 'read') window.location.replace(tripHash(trip.id, value));
    announce(kind === 'read' ? 'Nouveau lien prêt : l’ancien ne marche plus.' : 'Nouvelle clé enregistrée ici.');
  }

  const shownError = error || (!tokens.editToken && !tokens.readToken ? MISSING_KEY : null);
  if (shownError) {
    return (
      <section className="state-page">
        <h1 className="title-big">{shownError}</h1>
        <p className="muted">Vérifiez le lien complet reçu, ou revenez à l’accueil pour ouvrir un de vos voyages.</p>
        <div className="inline-actions">
          <button type="button" className="btn btn-ghost" onClick={load}>
            <Icon name="refresh" /> Réessayer
          </button>
          <a className="btn btn-primary" href="#">
            Retour à l’accueil
          </a>
        </div>
      </section>
    );
  }
  if (!trip) {
    return (
      <section className="state-page" aria-busy="true">
        <p className="muted">Ouverture du carnet</p>
        <div className="skeleton" />
      </section>
    );
  }

  const panel = { trip, canEdit, mutate, ask, announce };
  return (
    <>
      <Cover trip={trip} canEdit={canEdit} onEdit={() => setEditing(true)} onShare={share} />
      {conflict && (
        <div className="notice notice-danger band" role="alert">
          <Icon name="alert" />{' '}
          <span>Ce voyage a été modifié ailleurs (autre onglet ou appareil). Rien n’a été écrasé.</span>
          <button type="button" className="btn btn-small btn-ink" onClick={load}>
            <Icon name="refresh" size={16} /> Recharger la dernière version
          </button>
        </div>
      )}

      <div className="tabs">
        <div className="tabs-inner">
          <div className="tab-list" role="tablist" aria-label="Sections du carnet">
            {TABS.map(([key, label], index) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`tab-${key}`}
                aria-controls={`panel-${key}`}
                aria-selected={tab === key}
                tabIndex={tab === key ? 0 : -1}
                ref={node => {
                  tabRefs.current[key] = node;
                }}
                onClick={() => setTab(key)}
                onKeyDown={event => onTabKey(event, index)}
                className="tab"
              >
                {label}
              </button>
            ))}
          </div>
          <BudgetPill budget={trip.budget} onOpen={() => openTab('budget')} />
        </div>
      </div>

      <div className="toast-zone" role="status">
        {toast && (
          <p className="toast">
            {toast.message}
            {toast.undo && canEdit && (
              <button type="button" className="toast-undo" onClick={undo}>
                Annuler
              </button>
            )}
          </p>
        )}
      </div>

      <div className="tab-panels">
        {trip.is_example && (
          <p className="example-note">
            <strong>Exemple inventé.</strong> Cette copie est à vous : modifiez tout, rien n’est réservé ni vérifié.
          </p>
        )}
        <section id="panel-programme" role="tabpanel" aria-labelledby="tab-programme" hidden={tab !== 'programme'}>
          <h2 className="sr-only">Programme</h2>
          <Programme {...panel} />
        </section>
        <section id="panel-budget" role="tabpanel" aria-labelledby="tab-budget" hidden={tab !== 'budget'}>
          <h2 className="sr-only">Budget</h2>
          <Budget {...panel} />
        </section>
        <section id="panel-historique" role="tabpanel" aria-labelledby="tab-historique" hidden={tab !== 'historique'}>
          <h2 className="sr-only">Historique</h2>
          {tab === 'historique' && <History {...panel} />}
        </section>
        <section id="panel-carnet" role="tabpanel" aria-labelledby="tab-carnet" hidden={tab !== 'carnet'}>
          <h2 className="sr-only">Carnet</h2>
          <Carnet
            trip={trip}
            readToken={tokens.readToken}
            editToken={canEdit ? tokens.editToken : null}
            onUnlocked={load}
            onRenewed={onRenewed}
            onPrint={() => window.print()}
            onDeleted={onDeleted}
          />
        </section>
      </div>
      {canEdit && <EditTripDialog open={editing} onClose={() => setEditing(false)} {...panel} />}
      <PrintSheet trip={trip} />
    </>
  );
}

function remember(trip, keys = {}) {
  rememberTrip({
    id: trip.id,
    ...keys,
    destination: trip.preferences.destination,
    start: trip.preferences.start_date,
    end: trip.preferences.end_date,
    example: trip.is_example,
  });
}
