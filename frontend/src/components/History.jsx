import { useEffect, useState } from 'react';
import { dateTime, plural } from '../lib/format.js';
import { BudgetChange, Consequence, PreferenceChanges } from './Consequences.jsx';
import { Dialog } from './Dialog.jsx';
import { Icon } from './Icon.jsx';

const ICONS = {
  creation: 'book',
  depart: 'book',
  activite: 'edit',
  ajout: 'plus',
  retrait: 'trash',
  deplacement: 'calendar',
  verrou: 'lock',
  lieu: 'pin',
  budget: 'people',
  voyage: 'calendar',
  jour: 'edit',
  retour: 'history',
};

const names = stops => stops.map(stop => `« ${stop.name} »`).join(', ');

function Differences({ found }) {
  const { preferences, stops_back, stops_lost, stops_changed, budget_posts } = found.changes;
  const moved = stops_changed.filter(stop => stop.day !== stop.current_day && stop.name === stop.current_name);
  const edited = stops_changed.filter(stop => !moved.includes(stop));
  return (
    <>
      <PreferenceChanges items={preferences} />
      <ul className="consequences">
        {stops_back.length > 0 && (
          <Consequence icon="plus">
            {plural(stops_back.length, 'activité revient', 'activités reviennent')} : {names(stops_back)}.
          </Consequence>
        )}
        {stops_lost.length > 0 && (
          <Consequence icon="trash" tone="warn">
            {plural(stops_lost.length, 'activité disparaît', 'activités disparaissent')} : {names(stops_lost)}.
          </Consequence>
        )}
        {edited.length > 0 && (
          <Consequence icon="edit">
            {plural(edited.length, 'activité reprend son', 'activités reprennent leur')} ancien contenu :{' '}
            {names(edited)}.
          </Consequence>
        )}
        {moved.length > 0 && (
          <Consequence icon="calendar">
            {plural(moved.length, 'activité change', 'activités changent')} de journée : {names(moved)}.
          </Consequence>
        )}
        {budget_posts.length > 0 && (
          <Consequence icon="route">Les montants changent pour : {budget_posts.join(', ')}.</Consequence>
        )}
      </ul>
      {(budget_posts.length > 0 || preferences.length > 0) && <BudgetChange budget={found.budget} />}
    </>
  );
}

export function History({ trip, canEdit, ask, mutate, announce }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [found, setFound] = useState(null);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    let here = true;
    ask('/versions').then(
      result => {
        if (!here) return;
        setList(result);
        setError('');
      },
      e => here && setError(e.message),
    );
    return () => {
      here = false;
    };
  }, [ask, trip.revision]);

  async function look(revision) {
    if (busy) return;
    setBusy(revision);
    setFailure('');
    try {
      setFound(await ask(`/versions/${revision}`));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    if (busy) return;
    setBusy('restore');
    setFailure('');
    try {
      const before = trip.revision;
      await mutate(`/versions/${found.revision}/restore`, 'POST', {});
      announce(`Le voyage est revenu à la version ${found.revision}.`, { undo: before });
      setFound(null);
    } catch (e) {
      setFailure(e.message);
    } finally {
      setBusy(null);
    }
  }

  if (error && !list)
    return (
      <p className="notice notice-danger" role="alert">
        <Icon name="alert" /> {error}
      </p>
    );
  if (!list) return <div className="skeleton" aria-label="Chargement de l’historique" />;

  return (
    <div className="history">
      <h3 className="title">Tout ce qui a été décidé, dans l’ordre</h3>
      <p className="muted">
        Chaque modification laisse une version. Revenir en arrière n’efface rien : c’est une nouvelle version, que vous
        pouvez annuler à son tour. Les {list.kept} dernières sont gardées.
      </p>
      {list.versions.length === 0 && (
        <p className="muted">Ce voyage est antérieur à l’historique : il commencera à votre prochaine modification.</p>
      )}
      <ol className="versions">
        {list.versions.map(version => {
          const current = version.revision === list.current;
          return (
            <li key={version.revision} className={current ? 'version version-current' : 'version'}>
              <span className="version-icon">
                <Icon name={ICONS[version.kind] || 'edit'} />
              </span>
              <div>
                <p className="version-label">{version.label}</p>
                <p className="fine">
                  Version {version.revision}, {dateTime(version.created_at)}
                </p>
              </div>
              {current ? (
                <span className="version-now">Maintenant</span>
              ) : (
                <button
                  type="button"
                  className="btn btn-small btn-ghost"
                  aria-disabled={!!busy}
                  aria-label={`Comparer avec la version ${version.revision}`}
                  onClick={() => look(version.revision)}
                >
                  Comparer
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <Dialog
        open={!!found}
        onClose={() => setFound(null)}
        wide
        eyebrow={found ? `Version ${found.revision}, ${dateTime(found.created_at)}` : ''}
        title="Revenir à cette version"
      >
        {found && (
          <>
            <Differences found={found} />
            {failure && (
              <p className="notice notice-danger" role="alert">
                <Icon name="alert" /> {failure}
              </p>
            )}
            <div className="dialog-actions">
              <button type="button" className="btn btn-quiet" onClick={() => setFound(null)}>
                Fermer
              </button>
              {canEdit && (
                <button type="button" className="btn btn-primary" onClick={restore} aria-disabled={!!busy}>
                  {busy === 'restore' ? 'Retour en cours' : 'Revenir à cette version'}
                </button>
              )}
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}
