import { useEffect, useRef, useState } from 'react';
import { api, serverConfig } from '../lib/api.js';
import { EMPTY_BRIEF, briefToRequest, fieldErrors, validateBrief } from '../lib/brief.js';
import { go, tripHash } from '../lib/route.js';
import { rememberTrip } from '../lib/storage.js';
import { BriefFields } from './BriefFields.jsx';
import { Icon } from './Icon.jsx';
import { Landscape } from './Landscape.jsx';

// The model failed, not the brief: the user may retry or choose the simple outline.
const isGeneratorFailure = error => String(error.code || '').startsWith('generator_');

export function TripForm({ draft }) {
  const [form, setForm] = useState(() => ({
    ...EMPTY_BRIEF,
    ...(draft || {}),
    travelers: String(draft?.travelers ?? EMPTY_BRIEF.travelers),
  }));
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState(null);
  const formRef = useRef(null);
  const inFlight = useRef(false);

  useEffect(() => {
    let here = true;
    serverConfig().then(found => here && setConfig(found));
    return () => {
      here = false;
    };
  }, []);

  function focusFirst(found) {
    const first = Object.keys(found)[0];
    if (first) requestAnimationFrame(() => formRef.current?.querySelector(`[name="${first}"]`)?.focus());
  }

  async function create(outlineOnly) {
    if (inFlight.current) return;
    const found = validateBrief(form);
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) {
      focusFirst(found);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      const body = briefToRequest(form);
      const created = await api(outlineOnly ? '/trips?outline_only=true' : '/trips', { method: 'POST', body });
      rememberTrip({
        id: created.id,
        readToken: created.read_token,
        editToken: created.edit_token,
        destination: body.destination,
        start: body.start_date,
        end: body.end_date,
      });
      go(tripHash(created.id, created.read_token));
    } catch (e) {
      // The form state is untouched: nothing typed is lost.
      const found = fieldErrors(e);
      setErrors(found);
      setFailure(e);
      focusFirst(found);
      inFlight.current = false;
      setBusy(false);
    }
  }

  const realModel = config && !config.simulated;
  return (
    <div className="brief">
      <aside className={`brief-side sky-${form.style}`}>
        <a href="#" className="back-link">
          <Icon name="back" /> Accueil
        </a>
        <h1 className="display">{form.destination.trim() || 'Votre prochain voyage'}</h1>
        <p className="lead">
          Quelques contraintes, et vous avez une base commune. Tout se change ensuite, avec un avant et un après.
        </p>
        <div className="brief-art">
          <Landscape variant={form.style} />
        </div>
      </aside>

      <section className="brief-form" aria-labelledby="brief-form-title">
        <h2 id="brief-form-title" className="title">
          Le cadre du voyage
        </h2>
        {failure && (
          <div className="notice notice-danger" role="alert">
            <Icon name="alert" />
            <div>
              <p>
                <strong>Le voyage n’a pas été créé.</strong> {failure.message}
              </p>
              {isGeneratorFailure(failure) && (
                <>
                  <p>
                    Votre saisie est conservée. Vous pouvez réessayer, ou commencer avec une trame simple, sans lieu
                    proposé, à remplir ensemble.
                  </p>
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => create(true)}>
                    Commencer avec la trame simple
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        <form
          ref={formRef}
          onSubmit={event => {
            event.preventDefault();
            create(false);
          }}
          noValidate
        >
          <BriefFields form={form} errors={errors} onChange={setForm} />
          <button type="submit" className="btn btn-primary btn-block" aria-disabled={busy} aria-busy={busy}>
            {busy ? (
              realModel ? (
                'Le programme s’écrit, cela peut prendre une minute'
              ) : (
                'Préparation du carnet'
              )
            ) : (
              <>
                Créer notre carnet <Icon name="arrow" />
              </>
            )}
          </button>
          <p className="fine">
            {realModel
              ? 'Pas de compte. Une IA propose un premier programme, à vérifier : elle ne donne ni prix ni horaire. La destination, le mois et la taille du groupe lui sont transmis.'
              : 'Pas de compte. Vous recevez une trame de journées à remplir, sans aucun lieu ni prix inventé.'}
          </p>
        </form>
      </section>
    </div>
  );
}
