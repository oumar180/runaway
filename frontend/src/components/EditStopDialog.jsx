import { useCallback, useState } from 'react';
import { CATEGORIES, MOMENTS, MOMENT_LABELS, TRAVEL_MODES, duration } from '../lib/format.js';
import { Dialog } from './Dialog.jsx';
import { Icon } from './Icon.jsx';

const TEXTS = [
  { key: 'name', label: 'Nom', max: 150 },
  { key: 'city', label: 'Ville ou lieu', max: 100 },
  { key: 'description', label: 'Notes', max: 500 },
];

function toForm(stop, defaultCity) {
  return {
    name: stop?.name ?? '',
    city: stop?.city ?? defaultCity ?? '',
    description: stop?.description ?? '',
    category: stop?.category ?? 'activite',
    moment: stop?.moment ?? '',
    mode: stop?.travel?.mode ?? '',
    minutes: stop?.travel?.minutes != null ? String(stop.travel.minutes) : '',
    confirmed: !!stop?.travel?.confirmed,
  };
}

function toTravel(form) {
  if (!form.mode) return null;
  const minutes = form.minutes.trim() === '' ? null : Number(form.minutes);
  return { mode: form.mode, minutes, confirmed: minutes !== null && form.confirmed };
}

const sameTravel = (a, b) =>
  a === b || (!!a && !!b && a.mode === b.mode && a.minutes === b.minutes && a.confirmed === b.confirmed);

function describeTravel(travel) {
  if (!travel) return 'Non précisé';
  const time = travel.minutes == null ? 'durée inconnue' : duration(travel.minutes);
  return `${TRAVEL_MODES[travel.mode]}, ${time}${travel.confirmed ? ' (vérifiée)' : ''}`;
}

// What really changes, with the value to send and the words to show.
function listChanges(stop, form) {
  const changes = TEXTS.filter(({ key }) => form[key].trim() !== stop[key]).map(({ key, label }) => ({
    key,
    label,
    value: form[key].trim(),
    before: stop[key],
    after: form[key].trim(),
  }));
  if (form.category !== stop.category)
    changes.push({
      key: 'category',
      label: 'Type',
      value: form.category,
      before: CATEGORIES[stop.category],
      after: CATEGORIES[form.category],
    });
  const moment = form.moment || null;
  if (moment !== (stop.moment ?? null))
    changes.push({
      key: 'moment',
      label: 'Moment',
      value: moment,
      before: MOMENT_LABELS[stop.moment] || 'Non précisé',
      after: MOMENT_LABELS[moment] || 'Non précisé',
    });
  const travel = toTravel(form);
  if (!sameTravel(travel, stop.travel ?? null))
    changes.push({
      key: 'travel',
      label: 'Pour y aller',
      value: travel,
      before: describeTravel(stop.travel),
      after: describeTravel(travel),
    });
  return changes;
}

export function EditStopDialog({ target, defaultCity, onClose, mutate, announce }) {
  const [form, setForm] = useState(null);
  const [step, setStep] = useState('edit');
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);

  // A new target starts a fresh form. Adjusted during render rather than in an effect.
  const [formFor, setFormFor] = useState(null);
  if (formFor !== target) {
    setFormFor(target);
    setForm(target ? toForm(target.stop, defaultCity) : null);
    if (target) {
      setStep('edit');
      setErrors({});
      setFailure(null);
    }
  }

  // Each step replaces the previous one: the focus follows instead of falling out of the dialog.
  const focusOnArrival = useCallback(node => {
    node?.focus({ preventScroll: true });
    if (node) node.closest('dialog').scrollTop = 0;
  }, []);

  const ready = !!(target && form);
  const adding = ready && !target.stop;
  const changes = ready && !adding ? listChanges(target.stop, form) : [];
  // A new time of day or way to get there answers a question; anything else raises one.
  const raisesDoubt = changes.some(({ key }) => key !== 'moment' && key !== 'travel');
  const set = key => event => setForm({ ...form, [key]: event.target.value });
  const wiring = key => ({
    id: `stop-${key}`,
    value: form[key],
    onChange: set(key),
    'aria-invalid': !!errors[key],
    'aria-describedby': errors[key] ? `stop-${key}-error` : undefined,
  });

  function validate() {
    const found = {};
    for (const { key, label, max } of TEXTS) {
      const value = form[key].trim();
      if (!value && !(adding && key === 'description')) found[key] = `${label} : ce champ ne peut pas être vide.`;
      else if (value.length > max) found[key] = `${label} : ${max} caractères maximum.`;
    }
    if (
      form.mode &&
      form.minutes.trim() &&
      !(/^\d{1,4}$/.test(form.minutes.trim()) && +form.minutes >= 1 && +form.minutes <= 2880)
    )
      found.minutes = 'Durée : un nombre de minutes entre 1 et 2880.';
    setErrors(found);
    return !Object.keys(found).length;
  }

  function submit(event) {
    event.preventDefault();
    if (!validate()) return;
    if (adding) save(add);
    else if (changes.length) setStep('compare');
  }

  async function save(action) {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      announce(await action());
      onClose();
    } catch (e) {
      setFailure(e);
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const body = { name: form.name.trim(), city: form.city.trim(), category: form.category };
    if (form.description.trim()) body.description = form.description.trim();
    if (form.moment) body.moment = form.moment;
    if (toTravel(form)) body.travel = toTravel(form);
    await mutate(`/days/${target.day}/stops`, 'POST', body);
    return `« ${body.name} » est ajoutée au jour ${target.day}.`;
  }

  async function apply() {
    const body = Object.fromEntries(changes.map(({ key, value }) => [key, value]));
    await mutate(`/days/${target.day}/stops/${target.index}`, 'PATCH', body);
    return `Modification appliquée à « ${body.name || target.stop.name} ».${raisesDoubt ? ' Coûts et trajets à revoir.' : ''}`;
  }

  const problem = failure && (
    <p className="notice notice-danger" role="alert">
      <Icon name="alert" />
      <span>
        {failure.message}
        {failure.code === 'revision_conflict' &&
          ' Votre saisie est conservée ici : rechargez la dernière version depuis le bandeau, puis recommencez.'}
      </span>
    </p>
  );
  const errorOf = key =>
    errors[key] && (
      <p className="field-error" id={`stop-${key}-error`}>
        <Icon name="alert" size={16} /> {errors[key]}
      </p>
    );

  return (
    <Dialog
      open={ready}
      onClose={onClose}
      eyebrow={target ? `Jour ${target.day}` : ''}
      title={adding ? 'Ajouter une activité' : step === 'edit' ? 'Modifier l’activité' : 'Comparer avant d’appliquer'}
    >
      {ready && step === 'edit' && (
        <form onSubmit={submit} noValidate className="dialog-form">
          <div className={`field ${errors.name ? 'field-invalid' : ''}`}>
            <label htmlFor="stop-name">Nom</label>
            <input {...wiring('name')} ref={focusOnArrival} maxLength={150} autoComplete="off" />
            {errorOf('name')}
          </div>
          <div className={`field ${errors.city ? 'field-invalid' : ''}`}>
            <label htmlFor="stop-city">Ville ou lieu</label>
            <input {...wiring('city')} maxLength={100} autoComplete="off" />
            {errorOf('city')}
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="stop-category">Type</label>
              <select {...wiring('category')}>
                {Object.entries(CATEGORIES).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="stop-moment">Moment</label>
              <select {...wiring('moment')}>
                <option value="">Non précisé</option>
                {MOMENTS.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className={`field ${errors.description ? 'field-invalid' : ''}`}>
            <label htmlFor="stop-description">Notes</label>
            <textarea {...wiring('description')} rows={3} maxLength={500} />
            {errorOf('description')}
          </div>
          <fieldset className="field travel-fields">
            <legend>Pour y aller depuis l’étape précédente</legend>
            <div className="field-row">
              <div className="field">
                <label htmlFor="stop-mode">Moyen</label>
                <select {...wiring('mode')}>
                  <option value="">Non précisé</option>
                  {Object.entries(TRAVEL_MODES).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </div>
              {form.mode && (
                <div className={`field ${errors.minutes ? 'field-invalid' : ''}`}>
                  <label htmlFor="stop-minutes">Durée en minutes</label>
                  <input {...wiring('minutes')} inputMode="numeric" placeholder="Inconnue" />
                  {errorOf('minutes')}
                </div>
              )}
            </div>
            {form.mode && form.minutes.trim() && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={form.confirmed}
                  onChange={event => setForm({ ...form, confirmed: event.target.checked })}
                />
                <span>J’ai vérifié cette durée</span>
              </label>
            )}
          </fieldset>
          {problem}
          <div className="dialog-actions">
            <button type="button" className="btn btn-quiet" onClick={onClose}>
              Annuler
            </button>
            {adding ? (
              <button type="submit" className="btn btn-primary" aria-disabled={busy} aria-busy={busy}>
                {busy ? 'Ajout en cours' : 'Ajouter au programme'}
              </button>
            ) : (
              <button type="submit" className="btn btn-primary" disabled={!changes.length}>
                {changes.length ? 'Comparer les changements' : 'Aucun changement'}
              </button>
            )}
          </div>
        </form>
      )}

      {ready && step === 'compare' && (
        <>
          <div className="diff" role="table" aria-label="Avant et après" tabIndex={-1} ref={focusOnArrival}>
            <div className="diff-row diff-head" role="row">
              <span role="columnheader">Champ</span>
              <span role="columnheader">Avant</span>
              <span role="columnheader">Après</span>
            </div>
            {changes.map(({ key, label, before, after }) => (
              <div className="diff-row" role="row" key={key}>
                <span role="rowheader" className="diff-field">
                  {label}
                </span>
                <span role="cell" className="diff-before">
                  <span className="sr-only">Avant : </span>
                  {before}
                </span>
                <span role="cell" className="diff-after">
                  <span className="sr-only">Après : </span>
                  {after}
                </span>
              </div>
            ))}
          </div>
          {raisesDoubt && (
            <p className="notice notice-warn">
              <Icon name="alert" />
              <span>
                Ça implique : les coûts et trajets liés à cette activité seront « à revoir ».
                {target.stop.place &&
                  changes.some(({ key }) => key === 'name' || key === 'city') &&
                  ' Sa position sur la carte sera aussi à retrouver.'}
              </span>
            </p>
          )}
          {problem}
          <div className="dialog-actions">
            <button
              type="button"
              className="btn btn-quiet"
              onClick={busy ? undefined : () => setStep('edit')}
              aria-disabled={busy}
            >
              <Icon name="back" /> Revenir à la saisie
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => save(apply)}
              aria-disabled={busy}
              aria-busy={busy}
            >
              {busy ? (
                'Enregistrement…'
              ) : (
                <>
                  Appliquer <Icon name="check" />
                </>
              )}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
