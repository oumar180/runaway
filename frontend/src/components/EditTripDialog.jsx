import { useCallback, useState } from 'react';
import { briefToRequest, fieldErrors, validateBrief } from '../lib/brief.js';
import { centsToInput, plural } from '../lib/format.js';
import { BriefFields } from './BriefFields.jsx';
import { BudgetChange, Consequence, PreferenceChanges } from './Consequences.jsx';
import { Dialog } from './Dialog.jsx';
import { Icon } from './Icon.jsx';

const toForm = p => ({ ...p, travelers: String(p.travelers), budget: centsToInput(p.budget_cents) });

const listNames = stops => stops.map(stop => `« ${stop.name} »`).join(', ');

// « On change », then « Ça implique »: the server computes the consequences before anything is written.
export function EditTripDialog({ open, trip, onClose, ask, mutate, announce }) {
  const [form, setForm] = useState(() => toForm(trip.preferences));
  const [errors, setErrors] = useState({});
  const [preview, setPreview] = useState(null);
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setForm(toForm(trip.preferences));
      setErrors({});
      setPreview(null);
      setFailure(null);
    }
  }
  const focusOnArrival = useCallback(node => {
    node?.focus({ preventScroll: true });
    if (node) node.closest('dialog').scrollTop = 0;
  }, []);

  async function attempt(action) {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await action();
    } catch (e) {
      setErrors(fieldErrors(e));
      setFailure(e);
    } finally {
      setBusy(false);
    }
  }

  function look(event) {
    event.preventDefault();
    const found = validateBrief(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    attempt(async () =>
      setPreview(await ask('/preview', 'POST', { ...briefToRequest(form), expected_revision: trip.revision })),
    );
  }

  const apply = () =>
    attempt(async () => {
      const before = trip.revision;
      await mutate('/preferences', 'PUT', briefToRequest(form));
      announce('Le voyage est modifié.', { undo: before });
      onClose();
    });

  const blocked = preview?.blocking.length > 0;
  const lost = preview?.removed_days.flatMap(day => day.stops) || [];
  const quiet = preview && !preview.added_days.length && !preview.removed_days.length && !preview.to_review.length;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      title={preview ? 'Ce que ça implique' : 'Modifier le voyage'}
      eyebrow={trip.preferences.destination}
    >
      {failure && (
        <p className="notice notice-danger" role="alert">
          <Icon name="alert" /> <span>{failure.message}</span>
        </p>
      )}
      {!preview ? (
        <form onSubmit={look} noValidate className="dialog-form">
          <BriefFields form={form} errors={errors} onChange={setForm} prefix="edit-" />
          <div className="dialog-actions">
            <button type="button" className="btn btn-quiet" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="btn btn-primary" aria-disabled={busy} aria-busy={busy}>
              {busy ? 'Calcul en cours' : 'Voir ce que ça implique'}
            </button>
          </div>
        </form>
      ) : (
        <div tabIndex={-1} ref={focusOnArrival} className="preview">
          <PreferenceChanges
            items={preview.changed.map(field => ({
              field,
              before: preview.preferences.before[field],
              after: preview.preferences.after[field],
            }))}
          />
          <BudgetChange budget={preview.budget} />
          <ul className="consequences">
            {preview.added_days.length > 0 && (
              <Consequence icon="calendar">
                {plural(preview.added_days.length, 'journée')} à imaginer, à la fin du programme.
              </Consequence>
            )}
            {preview.to_review.length > 0 && (
              <Consequence icon="alert" tone="warn">
                À revoir dans le budget : {preview.to_review.join(', ')}. Ces montants comptent encore, mais personne ne
                les a confirmés pour ce nouveau voyage.
              </Consequence>
            )}
            {preview.removed_days.length > 0 && (
              <Consequence icon="trash" tone="warn">
                {plural(preview.removed_days.length, 'journée')} en moins
                {lost.length ? `, avec ${listNames(lost)}` : ''}.
              </Consequence>
            )}
            {quiet && <Consequence icon="check">Le programme et les montants ne changent pas.</Consequence>}
          </ul>
          {blocked && (
            <p className="notice notice-danger" role="alert">
              <Icon name="lock" />
              <span>
                <strong>Impossible en l’état :</strong> ce changement supprimerait ce que vous gardez,{' '}
                {listNames(preview.blocking)}. Déverrouillez ou déplacez d’abord.
              </span>
            </p>
          )}
          <div className="dialog-actions">
            <button type="button" className="btn btn-quiet" onClick={() => !busy && setPreview(null)}>
              <Icon name="back" /> Revenir à la saisie
            </button>
            {!blocked && (
              <button type="button" className="btn btn-primary" onClick={apply} aria-disabled={busy} aria-busy={busy}>
                {busy ? 'Enregistrement…' : 'Appliquer au voyage'}
              </button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
