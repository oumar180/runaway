import { useState } from 'react';
import { api, copyText } from '../lib/api.js';
import { CATEGORIES, dayDate } from '../lib/format.js';
import { tripHash } from '../lib/route.js';
import { forgetTrip, rememberTrip } from '../lib/storage.js';
import { Dialog } from './Dialog.jsx';
import { Icon } from './Icon.jsx';

function downloadJson(trip) {
  // Explicit allow-list: no read or edit secret can end up in the export.
  const data = {
    format: 'runaway-export',
    version: 1,
    exported_at: new Date().toISOString(),
    trip: {
      id: trip.id,
      is_example: trip.is_example,
      revision: trip.revision,
      generator: trip.generator,
      created_at: trip.created_at,
      updated_at: trip.updated_at,
      preferences: trip.preferences,
      itinerary: trip.itinerary,
      budget_lines: trip.budget_lines,
      budget: trip.budget,
    },
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `runaway-${trip.preferences.destination
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function OrganizerKey({ trip, editToken, onUnlocked }) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState('');
  const [candidate, setCandidate] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!trip.editable) {
    return (
      <p className="muted">
        Ce voyage a été créé avant l’arrivée de l’édition. Il garde son lien de lecture mais n’a pas de clé
        d’organisateur : il reste en lecture seule.
      </p>
    );
  }

  if (editToken) {
    return (
      <>
        <p className="muted">
          C’est elle qui vous permet de modifier le voyage. Elle est gardée{' '}
          <strong>uniquement dans ce navigateur</strong> : si vous videz ses données, elle disparaît. Copiez-la quelque
          part de sûr, vous pourrez la recoller ici depuis un autre appareil.
        </p>
        {shown ? (
          <div className="key-box">
            <label htmlFor="organizer-key">Clé d’organisateur</label>
            <input id="organizer-key" readOnly value={editToken} onFocus={e => e.target.select()} />
            <div className="inline-actions">
              <button
                type="button"
                className="btn btn-small btn-ghost"
                onClick={async () =>
                  setCopied((await copyText(editToken)) ? 'Clé copiée.' : 'Copie impossible : sélectionnez la clé.')
                }
              >
                <Icon name="copy" size={16} /> Copier la clé
              </button>
              <button type="button" className="btn btn-small btn-quiet" onClick={() => setShown(false)}>
                Masquer
              </button>
            </div>
            <p className="fine">
              À garder pour vous ou un co-organisateur de confiance : elle permet de tout modifier.
            </p>
          </div>
        ) : (
          <button type="button" className="btn btn-small btn-ghost" onClick={() => setShown(true)}>
            <Icon name="key" size={16} /> Afficher la clé pour la sauvegarder
          </button>
        )}
        <p className="fine" role="status">
          {copied}
        </p>
      </>
    );
  }

  async function unlock(event) {
    event.preventDefault();
    if (busy || !candidate.trim()) return;
    setError('');
    setBusy(true);
    try {
      const result = await api(`/trips/${trip.id}`, { token: candidate.trim() });
      if (result.role !== 'organizer') throw new Error('Cette clé ne donne qu’un accès en lecture.');
      rememberTrip({ id: trip.id, editToken: candidate.trim() });
      onUnlocked();
    } catch (e) {
      setError(e.status === 404 ? 'Clé incorrecte pour ce voyage.' : e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={unlock} className="key-box" noValidate>
      <p className="muted">
        Vous organisez ce voyage depuis un autre appareil ? Collez la clé d’organisateur sauvegardée. Elle restera dans
        ce navigateur.
      </p>
      <label htmlFor="paste-key">Clé d’organisateur</label>
      <input
        id="paste-key"
        value={candidate}
        onChange={e => setCandidate(e.target.value)}
        autoComplete="off"
        spellCheck="false"
        aria-invalid={!!error}
        aria-describedby={error ? 'paste-key-error' : undefined}
      />
      {error && (
        <p className="field-error" id="paste-key-error">
          <Icon name="alert" size={16} /> {error}
        </p>
      )}
      <button type="submit" className="btn btn-small btn-ghost" aria-disabled={busy || !candidate.trim()}>
        {busy ? 'Vérification…' : 'Activer l’édition'}
      </button>
    </form>
  );
}

function DeleteTrip({ trip, editToken, onDeleted }) {
  const [open, setOpen] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const destination = trip.preferences.destination;

  function close() {
    if (busy) return;
    setOpen(false);
    setUnderstood(false);
    setError('');
  }

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(`/trips/${trip.id}`, { method: 'DELETE', token: editToken });
    } catch (e) {
      // Already gone elsewhere: the end state is the one asked for.
      if (e.status !== 404) {
        setError(e.message);
        setBusy(false);
        return;
      }
    }
    forgetTrip(trip.id);
    onDeleted(destination);
  }

  return (
    <>
      <p className="muted">
        Efface le voyage du serveur pour tout le monde : programme, budget, décisions et liens. Les amis qui ont le lien
        de lecture ne pourront plus l’ouvrir.
      </p>
      <button type="button" className="btn btn-danger" onClick={() => setOpen(true)}>
        <Icon name="trash" size={16} /> Supprimer ce voyage
      </button>
      <Dialog open={open} onClose={close} title={`Supprimer « ${destination} » ?`}>
        <ul className="danger-list">
          <li>Le programme, le budget, les décisions et tout l’historique seront effacés du serveur.</li>
          <li>Le lien de lecture et la clé d’organisateur ne fonctionneront plus, pour personne.</li>
          <li>
            Il n’existe aucune copie de secours : <strong>impossible d’annuler</strong>.
          </li>
        </ul>
        <p className="fine">Pour garder une trace, faites d’abord un export JSON depuis cet onglet.</p>
        <label className="check">
          <input type="checkbox" checked={understood} onChange={e => setUnderstood(e.target.checked)} disabled={busy} />
          <span>Je comprends que la suppression est définitive.</span>
        </label>
        {error && (
          <p className="notice notice-danger" role="alert">
            <Icon name="alert" /> <span>{error}</span>
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={close} disabled={busy}>
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={confirm}
            disabled={!understood}
            aria-disabled={busy}
            aria-busy={busy}
          >
            {busy ? 'Suppression…' : 'Supprimer définitivement'}
          </button>
        </div>
      </Dialog>
    </>
  );
}

// A link that went too far, or a key that may have been seen: replace it, and the old one stops working.
function RenewKey({ trip, kind, editToken, onRenewed }) {
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const link = kind === 'read';

  async function renew() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { token } = await api(`/trips/${trip.id}/keys/${kind}`, { method: 'POST', token: editToken });
      setAsked(false);
      onRenewed(kind, token);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!asked)
    return (
      <button type="button" className="link-button" onClick={() => setAsked(true)}>
        {link ? 'Changer le lien' : 'Changer la clé'}
      </button>
    );
  return (
    <div className="renew" role="group" aria-label={link ? 'Changer le lien' : 'Changer la clé'}>
      <p>
        {link
          ? 'L’ancien lien cessera de fonctionner pour tout le monde. Il faudra envoyer le nouveau.'
          : 'L’ancienne clé cessera de fonctionner, sur vos autres appareils aussi.'}
      </p>
      <div className="inline-actions">
        <button type="button" className="btn btn-small btn-ink" onClick={renew} aria-disabled={busy}>
          {busy ? 'Changement en cours' : 'Changer maintenant'}
        </button>
        <button type="button" className="btn btn-small btn-quiet" onClick={() => setAsked(false)}>
          Annuler
        </button>
      </div>
      {error && (
        <p className="field-error" role="alert">
          <Icon name="alert" size={16} /> {error}
        </p>
      )}
    </div>
  );
}

function Decisions({ trip, icon, items, empty }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  return (
    <ul className="decision-list">
      {items.map(({ day, stop }) => (
        <li key={stop.id}>
          <Icon name={icon} size={18} />
          <span>
            <strong>{stop.name}</strong>
            <span className="fine">
              {CATEGORIES[stop.category]}, {dayDate(trip.preferences.start_date, day.number)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function origin(trip) {
  if (trip.generator === 'exemple') return 'Exemple inventé pour la démonstration.';
  if (trip.generator === 'fake') return 'Trame simple, sans lieu proposé.';
  return `Proposé par une IA (${trip.generator_model || trip.generator}), à vérifier.`;
}

export function Carnet({ trip, readToken, editToken, onUnlocked, onRenewed, onPrint, onDeleted }) {
  const [copied, setCopied] = useState('');
  const shareUrl = `${window.location.origin}${window.location.pathname}${tripHash(trip.id, readToken, true)}`;
  const pick = test => trip.itinerary.days.flatMap(day => day.stops.filter(test).map(stop => ({ day, stop })));
  const kept = pick(stop => stop.locked);
  const doubts = pick(stop => stop.needs_review);

  return (
    <div className="carnet">
      <section className="carnet-share" aria-labelledby="share-title">
        <h3 id="share-title" className="title-big">
          Tout le groupe sur la même page
        </h3>
        <p>
          Ce lien donne <strong>uniquement</strong> un accès en lecture au programme, au budget et à l’historique. Il ne
          contient pas la clé d’organisateur.
        </p>
        <label htmlFor="share-link" className="sr-only">
          Lien de lecture seule
        </label>
        <div className="input-with-button">
          <input id="share-link" readOnly value={shareUrl} onFocus={e => e.target.select()} />
          <button
            type="button"
            className="btn btn-sun"
            onClick={async () =>
              setCopied((await copyText(shareUrl)) ? 'Lien copié.' : 'Copie impossible : sélectionnez le lien.')
            }
          >
            <Icon name="copy" size={16} /> Copier
          </button>
        </div>
        <p className="fine" role="status">
          {copied}
        </p>
        <div className="inline-actions">
          <a
            href={tripHash(trip.id, readToken, true)}
            target="_blank"
            rel="noopener noreferrer"
            className="link-button"
          >
            Voir comme un ami <Icon name="external" size={14} />
          </a>
          {editToken && <RenewKey trip={trip} kind="read" editToken={editToken} onRenewed={onRenewed} />}
        </div>
      </section>

      <section aria-labelledby="kept-title">
        <h3 id="kept-title" className="title">
          Ce qu’on garde
        </h3>
        <Decisions
          trip={trip}
          icon="lock"
          items={kept}
          empty="Rien n’est encore verrouillé. Utilisez « On garde » dans le programme."
        />
      </section>

      <section aria-labelledby="doubts-title">
        <h3 id="doubts-title" className="title">
          Ce qui reste à revoir
        </h3>
        <Decisions trip={trip} icon="alert" items={doubts} empty="Rien à revoir dans le programme." />
      </section>

      <section aria-labelledby="export-title">
        <h3 id="export-title" className="title">
          Emporter le carnet
        </h3>
        <p className="muted">Une version papier avec le programme et le budget, ou une copie de vos données.</p>
        <div className="inline-actions">
          <button type="button" className="btn btn-ink" onClick={onPrint}>
            <Icon name="print" size={16} /> Imprimer
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => downloadJson(trip)}>
            <Icon name="download" size={16} /> Export JSON
          </button>
        </div>
        <p className="fine">Aucune clé ne se trouve dans l’export ni sur le papier.</p>
      </section>

      <section aria-labelledby="key-title">
        <h3 id="key-title" className="title">
          Clé d’organisateur
        </h3>
        <OrganizerKey trip={trip} editToken={editToken} onUnlocked={onUnlocked} />
        {editToken && <RenewKey trip={trip} kind="edit" editToken={editToken} onRenewed={onRenewed} />}
      </section>

      <section className="carnet-about" aria-labelledby="about-title">
        <h3 id="about-title" className="title">
          À savoir
        </h3>
        <dl className="facts">
          <div>
            <dt>Programme</dt>
            <dd>{origin(trip)}</dd>
          </div>
          <div>
            <dt>Votre accès</dt>
            <dd>{editToken ? 'Organisateur' : 'Lecture seule'}</dd>
          </div>
          <div>
            <dt>Conservation</dt>
            <dd>
              Effaçable après {trip.retention_months} mois sans ouverture.{' '}
              <a href="#confidentialite">Données et confidentialité</a>
            </dd>
          </div>
        </dl>
      </section>

      {editToken && (
        <section className="carnet-danger" aria-labelledby="danger-title">
          <h3 id="danger-title" className="title">
            Supprimer le voyage
          </h3>
          <DeleteTrip trip={trip} editToken={editToken} onDeleted={onDeleted} />
        </section>
      )}
    </div>
  );
}
