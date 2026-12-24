import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, MOMENT_LABELS, PLACE_STATES, TRAVEL_MODES, dayDate, duration } from '../lib/format.js';
import { mapStops } from '../lib/map.js';
import { Borne, toneOf } from './Borne.jsx';
import { EditStopDialog } from './EditStopDialog.jsx';
import { Icon } from './Icon.jsx';
import { Menu } from './Menu.jsx';
import { PlaceDialog } from './PlaceDialog.jsx';
import { TripMap } from './TripMap.jsx';

const MAX_STOPS = 10;

function Travel({ travel }) {
  if (!travel) return null;
  return (
    <p className="travel">
      <Icon name="route" size={16} />
      {TRAVEL_MODES[travel.mode]}
      {travel.minutes != null && `, ${duration(travel.minutes)}`}
      <span className="fine">
        {travel.minutes == null ? 'durée inconnue' : travel.confirmed ? 'durée vérifiée' : 'durée à vérifier'}
      </span>
    </p>
  );
}

function StopEntry({ stop, number, moment, canEdit, busy, selected, onSelect, onEdit, onLock, onReviewed, menu }) {
  // aria-disabled, not disabled: a disabled button would drop the keyboard focus while saving.
  const lockButton = useRef(null);
  const reviewing = useRef(false);

  // « C’est revu » disappears once done: the focus moves to the next action of the same activity.
  useEffect(() => {
    if (reviewing.current && !stop.needs_review) lockButton.current?.focus();
    reviewing.current = false;
  }, [stop.needs_review]);

  const state = stop.place?.state || 'supposed';
  return (
    <li
      id={`stop-${stop.id}`}
      className={`stop ${stop.locked ? 'stop-locked' : ''} ${selected ? 'stop-selected' : ''}`}
      aria-busy={busy || undefined}
    >
      <Travel travel={stop.travel} />
      <div className="stop-line">
        <div className="stop-mark">
          {number ? (
            <button
              type="button"
              className={`stop-number stop-number-${state}`}
              onClick={onSelect}
              aria-pressed={selected}
              aria-label={`Étape ${number}, position ${PLACE_STATES[state].label.toLowerCase()} : voir sur la carte`}
            >
              {number}
            </button>
          ) : (
            <span className="stop-number stop-number-travel" aria-hidden="true">
              <Icon name="route" size={16} />
            </span>
          )}
        </div>
        <div className="stop-body">
          <p className="stop-meta">
            {moment && <strong>{moment}</strong>}
            <span>
              {CATEGORIES[stop.category]}, {stop.city}
            </span>
          </p>
          <h4 className="stop-name">{stop.name}</h4>
          <p className="stop-notes">{stop.description}</p>
          {stop.needs_review && (
            <p className="review">
              <Icon name="alert" size={16} /> Coûts et trajets à revoir
              {canEdit && (
                <button
                  type="button"
                  className="link-button"
                  aria-disabled={busy}
                  onClick={() => {
                    if (busy) return;
                    reviewing.current = true;
                    onReviewed();
                  }}
                >
                  C’est revu
                </button>
              )}
            </p>
          )}
        </div>
        {canEdit ? (
          <div className="stop-actions">
            <button
              type="button"
              className={`keep ${stop.locked ? 'keep-on' : ''}`}
              ref={lockButton}
              onClick={busy ? undefined : onLock}
              aria-disabled={busy}
              aria-pressed={stop.locked}
              aria-label={`On garde « ${stop.name} »`}
            >
              <Icon name={stop.locked ? 'lock' : 'unlock'} size={16} /> {stop.locked ? 'Gardé' : 'On garde'}
            </button>
            {!stop.locked && (
              <button
                type="button"
                className="icon-button"
                onClick={busy ? undefined : onEdit}
                aria-disabled={busy}
                aria-label={`Modifier « ${stop.name} »`}
              >
                <Icon name="edit" />
              </button>
            )}
            <Menu label={`Autres actions pour « ${stop.name} »`} disabled={busy} items={menu} />
          </div>
        ) : (
          stop.locked && (
            <span className="keep keep-on">
              <Icon name="lock" size={16} /> Gardé
            </span>
          )
        )}
      </div>
    </li>
  );
}

function DayTitle({ day, canEdit, onRename }) {
  const [draft, setDraft] = useState(null);
  const pencil = useRef(null);
  if (draft === null)
    return (
      <h3 id={`day-${day.number}`} className="day-title">
        <span className="sr-only">Jour {day.number} : </span>
        {day.title}
        {canEdit && (
          <button
            type="button"
            ref={pencil}
            className="icon-button icon-button-small"
            aria-label={`Renommer le jour ${day.number}`}
            onClick={() => setDraft(day.title)}
          >
            <Icon name="edit" size={16} />
          </button>
        )}
      </h3>
    );
  const close = () => {
    setDraft(null);
    requestAnimationFrame(() => pencil.current?.focus());
  };
  return (
    <form
      className="day-rename"
      onSubmit={event => {
        event.preventDefault();
        const title = draft.trim();
        if (title && title !== day.title) onRename(title);
        close();
      }}
      onKeyDown={event => event.key === 'Escape' && close()}
    >
      <h3 id={`day-${day.number}`} className="sr-only">
        Jour {day.number} : {day.title}
      </h3>
      <input
        autoFocus
        aria-label={`Titre du jour ${day.number}`}
        value={draft}
        maxLength={150}
        onChange={event => setDraft(event.target.value)}
      />
      <button type="submit" className="btn btn-small btn-ink">
        Enregistrer
      </button>
      <button type="button" className="btn btn-small btn-quiet" onClick={close}>
        Annuler
      </button>
    </form>
  );
}

export function Programme({ trip, canEdit, mutate, ask, announce }) {
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [placing, setPlacing] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [error, setError] = useState(null);
  const days = trip.itinerary.days;
  // A day can disappear when the trip gets shorter.
  const active = days.some(day => day.number === filter) ? filter : 'all';
  const shown = useMemo(() => (active === 'all' ? days : days.filter(day => day.number === active)), [active, days]);
  // Numbered over the whole trip: the filter never renames a stop.
  const numbers = useMemo(() => new Map(mapStops(days).map(stop => [stop.id, stop.number])), [days]);

  async function run(key, path, method, body, message, options) {
    setBusyKey(key);
    setError(null);
    try {
      await mutate(path, method, body);
      announce(message, options);
    } catch (e) {
      setError({ key, message: e.message });
    } finally {
      setBusyKey(null);
    }
  }

  function select(id) {
    setSelected(current => (current === id ? null : id));
    const row = document.getElementById(`stop-${id}`);
    const box = row?.getBoundingClientRect();
    if (box && (box.top < 90 || box.bottom > window.innerHeight)) row.scrollIntoView({ block: 'center' });
  }

  const position = (day, index) => ({ day: day.number, index, stop: day.stops[index] });

  function menuFor(day, index) {
    const stop = day.stops[index];
    const key = stop.id;
    const base = `/days/${day.number}/stops/${index}`;
    const undo = { undo: trip.revision };
    const move = (to, at, message) => run(key, `${base}/move`, 'POST', { day: to, index: at }, message, undo);
    return [
      stop.category !== 'trajet' && {
        icon: 'pin',
        text: stop.place ? 'Vérifier la position' : 'Situer sur la carte',
        onSelect: () => setPlacing(position(day, index)),
      },
      !stop.locked &&
        index > 0 && {
          icon: 'up',
          text: 'Monter',
          onSelect: () => move(day.number, index - 1, `« ${stop.name} » passe avant.`),
        },
      !stop.locked &&
        index < day.stops.length - 1 && {
          icon: 'down',
          text: 'Descendre',
          onSelect: () => move(day.number, index + 1, `« ${stop.name} » passe après.`),
        },
      ...(stop.locked
        ? []
        : days
            .filter(other => other !== day && other.stops.length < MAX_STOPS)
            .map(other => ({
              icon: 'calendar',
              text: `Déplacer au jour ${other.number}`,
              onSelect: () => move(other.number, other.stops.length, `« ${stop.name} » est au jour ${other.number}.`),
            }))),
      !stop.locked && {
        icon: 'trash',
        text: 'Retirer du programme',
        danger: true,
        onSelect: () => run(day.number, base, 'DELETE', {}, `« ${stop.name} » est retirée du programme.`, undo),
      },
    ];
  }

  return (
    <div className="programme">
      <div className="programme-main">
        {days.length > 1 && (
          <div className="filters" role="group" aria-label="Afficher les journées">
            <button type="button" className="chip" aria-pressed={active === 'all'} onClick={() => setFilter('all')}>
              Tout le voyage
            </button>
            {days.map(day => (
              <button
                key={day.number}
                type="button"
                className="chip"
                aria-pressed={active === day.number}
                aria-label={`J${day.number} : ${day.title}`}
                onClick={() => setFilter(day.number)}
              >
                J{day.number}
              </button>
            ))}
          </div>
        )}

        {shown.map(day => (
          <article key={day.number} className={`day tone-${toneOf(day.number)}`} aria-labelledby={`day-${day.number}`}>
            <header className="day-head">
              <Borne day={day.number} />
              <div>
                <p className="day-date">{dayDate(trip.preferences.start_date, day.number)}</p>
                <DayTitle
                  day={day}
                  canEdit={canEdit}
                  onRename={title =>
                    run(day.number, `/days/${day.number}`, 'PATCH', { title }, `Jour ${day.number} renommé.`)
                  }
                />
              </div>
            </header>
            {day.stops.length === 0 && (
              <p className="day-empty">
                Rien de prévu pour cette journée.
                {canEdit ? ' Ajoutez une première idée, ou laissez-la libre.' : ''}
              </p>
            )}
            <ol className="stops">
              {day.stops.map((stop, index) => {
                const base = `/days/${day.number}/stops/${index}`;
                const newMoment = stop.moment && stop.moment !== day.stops[index - 1]?.moment;
                return (
                  <StopEntry
                    key={stop.id}
                    stop={stop}
                    number={numbers.get(stop.id)}
                    moment={newMoment ? MOMENT_LABELS[stop.moment] : null}
                    canEdit={canEdit}
                    busy={busyKey === stop.id}
                    selected={selected === stop.id}
                    onSelect={() => setSelected(selected === stop.id ? null : stop.id)}
                    onEdit={() => setEditing(position(day, index))}
                    onLock={() =>
                      run(
                        stop.id,
                        `${base}/lock`,
                        'PUT',
                        { locked: !stop.locked },
                        stop.locked ? `« ${stop.name} » peut de nouveau changer.` : `On garde « ${stop.name} ».`,
                      )
                    }
                    onReviewed={() =>
                      run(stop.id, base, 'PATCH', { review_done: true }, `« ${stop.name} » est marquée comme revue.`)
                    }
                    menu={canEdit ? menuFor(day, index) : []}
                  />
                );
              })}
            </ol>
            {error && (error.key === day.number || day.stops.some(stop => stop.id === error.key)) && (
              <p className="notice notice-danger" role="alert">
                <Icon name="alert" /> {error.message}
              </p>
            )}
            {canEdit && day.stops.length < MAX_STOPS && (
              <button type="button" className="add-stop" onClick={() => setEditing({ day: day.number, adding: true })}>
                <Icon name="plus" /> Ajouter une activité<span className="sr-only"> au jour {day.number}</span>
              </button>
            )}
          </article>
        ))}
      </div>

      <aside className="programme-map">
        <TripMap
          days={active === 'all' ? days : days.map(day => (day.number === active ? day : { ...day, stops: [] }))}
          selected={selected}
          onSelect={select}
          canEdit={canEdit}
          onLocate={stop => {
            const day = days.find(d => d.number === stop.day);
            setPlacing(
              position(
                day,
                day.stops.findIndex(s => s.id === stop.id),
              ),
            );
          }}
        />
      </aside>

      <EditStopDialog
        target={editing}
        defaultCity={trip.preferences.destination}
        onClose={() => setEditing(null)}
        mutate={mutate}
        announce={announce}
      />
      <PlaceDialog
        ask={ask}
        target={placing}
        onClose={() => setPlacing(null)}
        mutate={mutate}
        announce={(message, id) => {
          announce(message);
          if (id) setSelected(id);
        }}
      />
    </div>
  );
}
