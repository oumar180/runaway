import { useMemo, useState } from 'react';
import { UNITS, centsToInput, euros, inputToCents, plural } from '../lib/format.js';
import { Icon } from './Icon.jsx';
import { Verdict, nothingKnown } from './Verdict.jsx';

const SCENARIOS = [
  ['low', 'Bas'],
  ['central', 'Central'],
  ['high', 'Haut'],
];

function toDraft(lines) {
  return lines.map(line => ({
    ...line,
    low: centsToInput(line.low),
    central: centsToInput(line.central),
    high: centsToInput(line.high),
  }));
}

// Input checks only; every total comes from the Python calculator on the server.
function checkDraft(draft) {
  const errors = {};
  for (const line of draft) {
    const values = SCENARIOS.map(([key]) => inputToCents(line[key]));
    SCENARIOS.forEach(([key], i) => {
      if (Number.isNaN(values[i])) errors[`${line.key}.${key}`] = 'Montant invalide';
    });
    const known = values.filter(v => v != null && !Number.isNaN(v));
    if (known.some((v, i) => i > 0 && v < known[i - 1])) errors[line.key] = 'Bas ≤ central ≤ haut';
  }
  return errors;
}

// Low to high on one axis, with the ceiling. Positions come from the ratios computed by the server.
function Range({ scenarios }) {
  const [low, central, high] = SCENARIOS.map(([key]) => scenarios[key].ceiling_ratio ?? 0);
  if (!high) return null;
  const end = Math.max(1.25, high * 1.12);
  const at = ratio => `${((ratio / end) * 100).toFixed(2)}%`;
  const from = (start, stop) => ({ left: at(start), right: `calc(100% - ${at(stop)})` });
  return (
    <div className="range" aria-hidden="true">
      <div className="range-track">
        {low <= 1 && <span className="range-under" style={from(low, Math.min(high, 1))} />}
        {high > 1 && <span className="range-over" style={from(Math.max(low, 1), high)} />}
        {!scenarios.high.complete && <span className="range-open" style={{ left: at(high) }} />}
        <span className="range-mark range-central" style={{ left: at(central) }}>
          <span>Central</span>
        </span>
        <span className="range-mark range-ceiling" style={{ left: at(1) }}>
          <span>Plafond</span>
        </span>
      </div>
    </div>
  );
}

export function Budget({ trip, canEdit, mutate, announce }) {
  const { budget } = trip;
  const linesKey = JSON.stringify(trip.budget_lines);
  const [draft, setDraft] = useState(() => toDraft(trip.budget_lines));
  const [view, setView] = useState('person');
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  // Reset only when the saved lines change, so locking a stop never wipes unsaved amounts.
  // Adjusted during render (React's pattern for state derived from a changed prop), not in an effect.
  const [draftFor, setDraftFor] = useState(linesKey);
  if (draftFor !== linesKey) {
    setDraftFor(linesKey);
    setDraft(toDraft(JSON.parse(linesKey)));
    setErrors({});
  }

  const dirty = useMemo(
    () => JSON.stringify(toDraft(JSON.parse(linesKey))) !== JSON.stringify(draft),
    [draft, linesKey],
  );
  const perPerson = view === 'person';
  const amount = scenario => (perPerson ? scenario.known_total_cents : scenario.group_known_total_cents);
  const margin = scenario => (perPerson ? scenario.margin_cents : scenario.group_margin_cents);
  const left = scenario => (perPerson ? scenario.remaining_cents : scenario.group_remaining_cents);

  // Typing an amount again, or saying how it counts, is looking at it again.
  function update(index, key, value) {
    setDraft(current =>
      current.map((line, i) => (i === index ? { ...line, needs_review: false, [key]: value } : line)),
    );
  }

  async function save(event) {
    event.preventDefault();
    if (!dirty || busy) return;
    const found = checkDraft(draft);
    setErrors(found);
    setFailure('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await mutate('/budget', 'PUT', {
        lines: draft.map(line => ({
          key: line.key,
          shared: line.shared,
          unit: line.unit || 'stay',
          needs_review: !!line.needs_review,
          ...Object.fromEntries(SCENARIOS.map(([key]) => [key, inputToCents(line[key])])),
        })),
      });
      announce('Budget enregistré et recalculé.');
    } catch (e) {
      setFailure(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="budget">
      <section className="budget-summary" aria-labelledby="budget-ceiling">
        <div className="budget-top">
          <p id="budget-ceiling" className="budget-ceiling">
            <strong>{euros(perPerson ? budget.ceiling_cents : budget.group_ceiling_cents)}</strong>
            <span>
              {perPerson
                ? 'de plafond par personne, pour tout le séjour'
                : `de plafond pour les ${trip.preferences.travelers} voyageurs`}
            </span>
          </p>
          <fieldset className="view-toggle">
            <legend className="sr-only">Afficher les montants</legend>
            <div className="segmented">
              <label className="segment">
                <input type="radio" name="budget-view" checked={perPerson} onChange={() => setView('person')} />
                <span>Par personne</span>
              </label>
              <label className="segment">
                <input type="radio" name="budget-view" checked={!perPerson} onChange={() => setView('group')} />
                <span>Pour le groupe</span>
              </label>
            </div>
          </fieldset>
        </div>
        <Range scenarios={budget.scenarios} />
        <div className="scenarios">
          {SCENARIOS.map(([key, label]) => {
            const scenario = budget.scenarios[key];
            const spare = left(scenario);
            const empty = nothingKnown(scenario);
            return (
              <section key={key} className={`scenario scenario-${key}`} aria-labelledby={`scenario-${key}`}>
                <h3 id={`scenario-${key}`}>Scénario {label.toLowerCase()}</h3>
                <dl>
                  {!empty && (
                    <div>
                      <dt>{scenario.complete ? 'Total' : 'Déjà connu'}</dt>
                      <dd className="figure">{euros(amount(scenario))}</dd>
                    </div>
                  )}
                  {!scenario.complete && (
                    <div>
                      <dt>Total</dt>
                      <dd className="unknown">Inconnu</dd>
                    </div>
                  )}
                </dl>
                <Verdict scenario={scenario} />
                {scenario.missing_items.length > 0 && (
                  <p className="fine">Manque : {scenario.missing_items.join(', ')}.</p>
                )}
                {!empty && spare != null && spare >= 0 && (
                  <p className="fine">
                    {scenario.complete ? 'Reste' : 'Reste au mieux'} {euros(spare)} sous le plafond.
                  </p>
                )}
                {margin(scenario) > 0 && <p className="fine">Dont {euros(margin(scenario))} de marge.</p>}
              </section>
            );
          })}
        </div>
      </section>

      <form onSubmit={save} className="budget-form" noValidate>
        <h3 className="title">Les cinq postes</h3>
        <p className="muted">
          Laissez vide ce que vous ne savez pas encore, écrivez 0 si c’est vraiment gratuit.
          {trip.is_example && ' Les montants de cet exemple sont inventés.'}
        </p>
        <table className="budget-table" role="table">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                Poste
              </th>
              {SCENARIOS.map(([key, label]) => (
                <th scope="col" role="columnheader" key={key}>
                  {label} (€)
                </th>
              ))}
              <th scope="col" role="columnheader">
                Le montant est
              </th>
              <th scope="col" role="columnheader" className="cell-total">
                {perPerson ? 'Par personne' : 'Pour le groupe'}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {draft.map((line, index) => {
              const post = budget.scenarios.central.posts?.[index];
              const total = post && (perPerson ? post.cents : post.group_cents);
              return (
                <tr key={line.key} role="row" className={errors[line.key] ? 'row-invalid' : ''}>
                  <th scope="row" role="rowheader">
                    {line.label}
                  </th>
                  {SCENARIOS.map(([key, label]) => {
                    const cellError = errors[`${line.key}.${key}`];
                    return (
                      <td key={key} role="cell" data-label={label}>
                        {canEdit ? (
                          <>
                            <input
                              inputMode="decimal"
                              value={line[key]}
                              placeholder="?"
                              onChange={e => update(index, key, e.target.value)}
                              aria-label={`${line.label}, scénario ${label.toLowerCase()}, en euros`}
                              aria-invalid={!!cellError}
                            />
                            {cellError && (
                              <span className="cell-error">
                                <Icon name="alert" size={14} /> {cellError}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className={line[key] === '' ? 'unknown' : ''}>
                            {line[key] === '' ? 'Inconnu' : `${line[key]} €`}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td role="cell" className="cell-basis">
                    {canEdit ? (
                      <>
                        <select
                          value={line.shared ? 'group' : 'person'}
                          aria-label={`${line.label} : montant par personne ou pour le groupe`}
                          onChange={e => update(index, 'shared', e.target.value === 'group')}
                        >
                          <option value="person">par personne</option>
                          <option value="group">pour le groupe</option>
                        </select>
                        <select
                          value={line.unit || 'stay'}
                          aria-label={`${line.label} : montant pour le séjour, par nuit ou par jour`}
                          onChange={e => update(index, 'unit', e.target.value)}
                        >
                          {Object.entries(UNITS).map(([value, text]) => (
                            <option key={value} value={value}>
                              {text}
                            </option>
                          ))}
                        </select>
                      </>
                    ) : (
                      `${line.shared ? 'pour le groupe' : 'par personne'}, ${UNITS[line.unit || 'stay']}`
                    )}
                  </td>
                  <td role="cell" className="cell-total" data-label="Central, pour le séjour">
                    <span className={total == null ? 'unknown' : ''}>{euros(total)}</span>
                  </td>
                  {(errors[line.key] || line.needs_review) && (
                    <td role="cell" className="cell-note">
                      {errors[line.key] && (
                        <span className="cell-error">
                          <Icon name="alert" size={14} /> {errors[line.key]}
                        </span>
                      )}
                      {line.needs_review && (
                        <span className="review">
                          <Icon name="alert" size={16} /> Le voyage a changé : ce montant est à revoir
                          {canEdit && (
                            <button
                              type="button"
                              className="link-button"
                              onClick={() => update(index, 'needs_review', false)}
                            >
                              Il est toujours bon
                            </button>
                          )}
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="fine">
          La dernière colonne et les totaux sont calculés par le serveur : frais du groupe divisés entre{' '}
          {plural(trip.preferences.travelers, 'voyageur')}, marge de {budget.margin_percent} % ajoutée une seule fois à
          la fin.
        </p>
        {failure && (
          <p className="notice notice-danger" role="alert">
            <Icon name="alert" /> {failure} Vos montants sont conservés.
          </p>
        )}
        {canEdit ? (
          <div className={`save-bar ${dirty ? 'save-bar-on' : ''}`}>
            <p>{dirty ? 'Montants modifiés, pas encore enregistrés.' : 'Tout est enregistré.'}</p>
            <button
              type="button"
              className="btn btn-quiet"
              aria-disabled={!dirty || busy}
              onClick={() => {
                if (!dirty || busy) return;
                setDraft(toDraft(trip.budget_lines));
                setErrors({});
              }}
            >
              Annuler
            </button>
            {/* aria-disabled: once saved, the button must keep the keyboard focus. */}
            <button type="submit" className="btn btn-primary" aria-disabled={!dirty || busy} aria-busy={busy}>
              {busy ? 'Enregistrement…' : 'Enregistrer le budget'}
            </button>
          </div>
        ) : (
          <p className="fine">Seul l’organisateur peut modifier les montants.</p>
        )}
      </form>
    </div>
  );
}
