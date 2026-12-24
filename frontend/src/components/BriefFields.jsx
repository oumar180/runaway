import { DEPARTURES, STYLES, dayCount, plural } from '../lib/format.js';
import { Icon } from './Icon.jsx';

export function Field({ id, label, error, hint, children }) {
  return (
    <div className={`field ${error ? 'field-invalid' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          <Icon name="alert" size={16} /> {error}
        </p>
      )}
    </div>
  );
}

// The same fields to create a trip and to change it. `prefix` keeps the ids unique on the page.
export function BriefFields({ form, errors, onChange, prefix = '' }) {
  const set = key => event => onChange({ ...form, [key]: event.target.value });
  const days = dayCount(form.start_date, form.end_date);
  const goodDays = days > 0 && days <= 14;
  const input = (key, hint) => ({
    id: `${prefix}${key}`,
    name: key,
    value: form[key],
    onChange: set(key),
    'aria-invalid': !!errors[key],
    'aria-describedby': errors[key] ? `${prefix}${key}-error` : hint ? `${prefix}${key}-hint` : undefined,
  });

  return (
    <>
      <Field id={`${prefix}destination`} label="Destination ou région" error={errors.destination}>
        <input
          {...input('destination')}
          placeholder="Côte basque, Lisbonne, Cévennes"
          maxLength={100}
          autoComplete="off"
        />
      </Field>
      <fieldset className="field">
        <legend>Ville de départ</legend>
        <div className="segmented">
          {Object.entries(DEPARTURES).map(([value, label]) => (
            <label key={value} className="segment">
              <input
                type="radio"
                name={`${prefix}departure`}
                value={value}
                checked={form.departure === value}
                onChange={set('departure')}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field-row">
        <Field id={`${prefix}start_date`} label="Départ" error={errors.start_date}>
          <input {...input('start_date')} type="date" />
        </Field>
        <Field
          id={`${prefix}end_date`}
          label="Retour"
          error={errors.end_date}
          hint={goodDays ? `${plural(days, 'jour')}, ${plural(days - 1, 'nuit')}` : undefined}
        >
          <input {...input('end_date', goodDays)} type="date" min={form.start_date || undefined} />
        </Field>
      </div>
      <div className="field-row">
        <Field id={`${prefix}travelers`} label="Voyageurs" error={errors.travelers} hint="De 1 à 8">
          <input {...input('travelers', true)} type="number" inputMode="numeric" min="1" max="8" />
        </Field>
        <Field id={`${prefix}budget`} label="Plafond par personne (€)" error={errors.budget} hint="Pour tout le séjour">
          <input {...input('budget', true)} inputMode="decimal" />
        </Field>
      </div>
      <fieldset className="field">
        <legend>Ambiance</legend>
        <div className="mood-grid">
          {Object.entries(STYLES).map(([value, { label, hint }]) => (
            <label key={value} className={`mood sky-${value}`}>
              <input
                type="radio"
                name={`${prefix}style`}
                value={value}
                checked={form.style === value}
                onChange={set('style')}
              />
              <span className="mood-label">{label}</span>
              <span className="mood-hint">{hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
