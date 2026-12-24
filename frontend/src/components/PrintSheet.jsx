import {
  CATEGORIES,
  DEPARTURES,
  MOMENT_LABELS,
  TRAVEL_MODES,
  dateRange,
  dayDate,
  duration,
  euros,
  plural,
} from '../lib/format.js';
import { knownAmount, verdictOf } from './Verdict.jsx';

const SCENARIOS = [
  ['low', 'Bas'],
  ['central', 'Central'],
  ['high', 'Haut'],
];

// Hidden on screen; the print stylesheet shows only this sheet.
export function PrintSheet({ trip }) {
  const { preferences: p, budget } = trip;
  return (
    <div className="print-sheet" aria-hidden="true">
      <p className="print-brand">Runaway, carnet de voyage{trip.is_example ? '. Exemple inventé.' : ''}</p>
      <h1>{p.destination}</h1>
      <p>
        {dateRange(p.start_date, p.end_date)}, {plural(p.travelers, 'voyageur')} depuis {DEPARTURES[p.departure]},
        plafond de {euros(p.budget_cents)} par personne
      </p>
      <p className="print-note">Lieux, horaires et prix à vérifier avant de partir. Version {trip.revision}.</p>
      {trip.itinerary.days.map(day => (
        <section key={day.number} className="print-day">
          <h2>
            Jour {day.number}, {dayDate(p.start_date, day.number)} : {day.title}
          </h2>
          <ul>
            {day.stops.map((stop, i) => (
              <li key={i}>
                <strong>
                  {stop.moment ? `${MOMENT_LABELS[stop.moment]} : ` : ''}
                  {stop.name}
                </strong>{' '}
                ({CATEGORIES[stop.category]}, {stop.city}){stop.locked ? ' (on garde)' : ''}
                {stop.needs_review ? ' (coûts et trajets à revoir)' : ''}
                <br />
                {stop.description}
                {stop.travel && (
                  <>
                    <br />
                    Pour y aller : {TRAVEL_MODES[stop.travel.mode].toLowerCase()}
                    {stop.travel.minutes != null && `, ${duration(stop.travel.minutes)}`}
                    {stop.travel.confirmed ? ' (vérifié)' : ' (à vérifier)'}
                  </>
                )}
              </li>
            ))}
          </ul>
          {day.stops.length === 0 && <p>Rien de prévu.</p>}
        </section>
      ))}
      <section className="print-day">
        <h2>Budget par personne (marge de {budget.margin_percent} % incluse)</h2>
        <ul>
          {SCENARIOS.map(([key, label]) => {
            const s = budget.scenarios[key];
            return (
              <li key={key}>
                {label} : {knownAmount(s)}. {verdictOf(s).text}
                {s.complete ? '' : ` (manque : ${s.missing_items.join(', ')})`}.
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
