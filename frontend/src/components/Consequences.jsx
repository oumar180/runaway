import { DEPARTURES, STYLES, dayDate, euros, plural } from '../lib/format.js';
import { Icon } from './Icon.jsx';
import { Verdict, nothingKnown } from './Verdict.jsx';

const FIELDS = {
  departure: ['Ville de départ', value => DEPARTURES[value]],
  destination: ['Destination', value => value],
  start_date: ['Départ', value => dayDate(value, 1)],
  end_date: ['Retour', value => dayDate(value, 1)],
  travelers: ['Voyageurs', value => value],
  budget_cents: ['Plafond par personne', euros],
  style: ['Ambiance', value => STYLES[value]?.label],
};

export function PreferenceChanges({ items }) {
  if (!items.length) return null;
  return (
    <div className="diff" role="table" aria-label="Avant et après">
      <div className="diff-row diff-head" role="row">
        <span role="columnheader">Champ</span>
        <span role="columnheader">Avant</span>
        <span role="columnheader">Après</span>
      </div>
      {items.map(({ field, before, after }) => (
        <div className="diff-row" role="row" key={field}>
          <span role="rowheader" className="diff-field">
            {FIELDS[field][0]}
          </span>
          <span role="cell" className="diff-before">
            <span className="sr-only">Avant : </span>
            {FIELDS[field][1](before)}
          </span>
          <span role="cell" className="diff-after">
            <span className="sr-only">Après : </span>
            {FIELDS[field][1](after)}
          </span>
        </div>
      ))}
    </div>
  );
}

// Both sides come from the server: nothing is subtracted here.
export function BudgetChange({ budget }) {
  return (
    <div className="budget-change">
      {[
        ['Aujourd’hui', budget.before],
        ['Après', budget.after],
      ].map(([label, side]) => {
        const central = side.scenarios.central;
        return (
          <section key={label} aria-label={`Budget central, ${label.toLowerCase()}`}>
            <p className="fine">{label}, scénario central</p>
            <p className="figure">
              {nothingKnown(central) ? 'Rien de chiffré' : euros(central.known_total_cents)}
              <small> sur {euros(side.ceiling_cents)}</small>
            </p>
            <p className="fine">
              par personne, {plural(side.days, 'jour')}
              {!central.complete && ', sans les postes inconnus'}
            </p>
            <Verdict scenario={central} />
          </section>
        );
      })}
    </div>
  );
}

export function Consequence({ icon = 'route', tone, children }) {
  return (
    <li className={tone ? `is-${tone}` : ''}>
      <Icon name={icon} size={18} />
      <span>{children}</span>
    </li>
  );
}
