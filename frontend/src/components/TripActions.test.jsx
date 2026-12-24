import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { rememberTrip } from '../lib/storage.js';
import { makeTrip, scenario } from '../test/fixtures.js';

const ID = '11111111-1111-1111-1111-111111111111';
const API = `/api/trips/${ID}`;
let answers;
let sent;

function reply(body, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status });
}

beforeEach(() => {
  sent = [];
  answers = { [`GET ${API}`]: makeTrip() };
  vi.stubGlobal(
    'fetch',
    vi.fn((address, { method, body, headers }) => {
      const [path, query] = address.split('?');
      sent.push({ method, path, query, body: body && JSON.parse(body), key: headers.Authorization });
      const answer = answers[`${method} ${path}`];
      if (!answer)
        return Promise.resolve(reply({ detail: { code: 'test', message: `Pas prévu : ${method} ${path}` } }, 500));
      return Promise.resolve(answer.status ? reply(answer.body, answer.status) : reply(answer));
    }),
  );
});

async function open({ role = 'organizer' } = {}) {
  if (role === 'organizer') rememberTrip({ id: ID, readToken: 'lire', editToken: 'ecrire' });
  else answers[`GET ${API}`] = makeTrip({ role: 'reader' });
  window.history.replaceState(null, '', `#trip=${ID}&key=lire`);
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Normandie' });
  return userEvent.setup();
}

const last = () => sent.at(-1);

describe('programme', () => {
  it('removes an activity with the known revision, then undoes it', async () => {
    const user = await open();
    answers[`DELETE ${API}/days/1/stops/0`] = makeTrip({ revision: 4 });
    answers[`POST ${API}/versions/3/restore`] = makeTrip({ revision: 5 });
    await user.click(screen.getByRole('button', { name: 'Autres actions pour « Port »' }));
    await user.click(screen.getByRole('button', { name: 'Retirer du programme' }));
    expect(last()).toMatchObject({ method: 'DELETE', query: 'expected_revision=3', key: 'Bearer ecrire' });
    await user.click(await screen.findByRole('button', { name: 'Annuler' }));
    expect(last()).toMatchObject({ path: `${API}/versions/3/restore`, body: { expected_revision: 4 } });
    expect(await screen.findByText('C’est annulé.')).toBeInTheDocument();
  });

  it('moves an activity to the end of another day', async () => {
    const user = await open();
    answers[`POST ${API}/days/1/stops/0/move`] = makeTrip({ revision: 4 });
    await user.click(screen.getByRole('button', { name: 'Autres actions pour « Port »' }));
    await user.click(screen.getByRole('button', { name: 'Déplacer au jour 2' }));
    expect(last().body).toEqual({ day: 2, index: 0, expected_revision: 3 });
  });

  it('offers neither change nor removal for a kept decision', async () => {
    const trip = makeTrip();
    trip.itinerary.days[0].stops[0].locked = true;
    answers[`GET ${API}`] = trip;
    const user = await open();
    expect(screen.queryByRole('button', { name: 'Modifier « Port »' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Autres actions pour « Port »' }));
    expect(screen.queryByRole('button', { name: /Retirer|Déplacer/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Situer sur la carte' })).toBeInTheDocument();
  });

  it('closes the menu with Escape and gives the focus back', async () => {
    const user = await open();
    const opener = screen.getByRole('button', { name: 'Autres actions pour « Port »' });
    await user.click(opener);
    await user.tab();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Retirer du programme' })).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('shows a refusal next to the day it concerns', async () => {
    const user = await open();
    answers[`PUT ${API}/days/1/stops/0/lock`] = { status: 503, body: { detail: 'Sauvegarde indisponible.' } };
    await user.click(screen.getByRole('button', { name: 'On garde « Port »' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sauvegarde indisponible.');
  });

  it('gives a reader nothing to change', async () => {
    await open({ role: 'reader' });
    for (const name of [/On garde/, /Modifier/, /Ajouter/, /Autres actions/, /Renommer/, /Partager/])
      expect(screen.queryByRole('button', { name })).toBeNull();
    expect(last().key).toBe('Bearer lire');
  });
});

describe('situer', () => {
  it('searches on demand only, then sends a choice and no coordinates', async () => {
    const user = await open();
    const found = { query: 'Port, Honfleur', source: 'OpenStreetMap', results: [{ label: 'A' }, { label: 'B' }] };
    answers[`POST ${API}/places/search`] = found;
    answers[`PUT ${API}/days/1/stops/0/place`] = makeTrip({ revision: 4 });
    await user.click(screen.getByRole('button', { name: 'Autres actions pour « Port »' }));
    await user.click(screen.getByRole('button', { name: 'Situer sur la carte' }));
    expect(screen.getByLabelText('Nom du lieu et ville')).toHaveValue('Port, Honfleur');
    await user.type(screen.getByLabelText('Nom du lieu et ville'), ' ');
    expect(sent).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Chercher' }));
    await user.click(await screen.findByLabelText('B'));
    await user.click(screen.getByRole('button', { name: 'Placer sur la carte' }));
    expect(last().body).toEqual({ query: 'Port, Honfleur', choice: 1, expected_revision: 3 });
  });

  it('says that finding nothing is not a problem', async () => {
    const user = await open();
    answers[`POST ${API}/places/search`] = { query: 'x', source: 'OpenStreetMap', results: [] };
    await user.click(screen.getByRole('button', { name: 'Autres actions pour « Port »' }));
    await user.click(screen.getByRole('button', { name: 'Situer sur la carte' }));
    await user.click(screen.getByRole('button', { name: 'Chercher' }));
    expect(await screen.findByText(/Aucun résultat/)).toBeInTheDocument();
  });
});

describe('ça implique', () => {
  const before = makeTrip().preferences;
  function preview(overrides = {}) {
    const budget = central => ({ ...makeTrip().budget, days: 3, scenarios: { central } });
    return {
      changed: ['end_date'],
      preferences: { before, after: { ...before, end_date: '2027-06-14' } },
      added_days: [3],
      removed_days: [],
      blocking: [],
      to_review: ['Hébergement'],
      budget: {
        before: budget(scenario({ known_total_cents: 10000 })),
        after: budget(scenario({ known_total_cents: 77700, within_budget: null, to_review_items: ['Hébergement'] })),
      },
      ...overrides,
    };
  }

  async function look(user) {
    await user.click(screen.getByRole('button', { name: 'Modifier le voyage' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Modifier le voyage' }));
    await user.clear(dialog.getByLabelText('Voyageurs'));
    await user.type(dialog.getByLabelText('Voyageurs'), '4');
    await user.click(dialog.getByRole('button', { name: 'Voir ce que ça implique' }));
  }

  it('shows the consequences of the server before writing anything', async () => {
    const user = await open();
    answers[`POST ${API}/preview`] = preview();
    answers[`PUT ${API}/preferences`] = makeTrip({ revision: 4 });
    await look(user);
    const dialog = within(await screen.findByRole('dialog', { name: 'Ce que ça implique' }));
    expect(dialog.getByText(/777/)).toBeInTheDocument();
    expect(dialog.getByText(/À revoir dans le budget : Hébergement/)).toBeInTheDocument();
    expect(dialog.getByText(/1 journée à imaginer/)).toBeInTheDocument();
    expect(sent.some(({ method }) => method === 'PUT')).toBe(false);
    await user.click(dialog.getByRole('button', { name: 'Appliquer au voyage' }));
    expect(last()).toMatchObject({ method: 'PUT', body: { travelers: 4, expected_revision: 3 } });
    expect(await screen.findByText('Le voyage est modifié.')).toBeInTheDocument();
  });

  it('cannot apply a change that would remove a kept decision', async () => {
    const user = await open();
    const lost = { number: 2, title: 'Jour 2', stops: [{ name: 'Gîte', locked: true }] };
    answers[`POST ${API}/preview`] = preview({
      added_days: [],
      removed_days: [lost],
      blocking: [{ day: 2, name: 'Gîte' }],
    });
    await look(user);
    expect(await screen.findByText(/Impossible en l’état/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Appliquer au voyage' })).toBeNull();
  });
});

describe('historique', () => {
  const versions = {
    current: 3,
    kept: 60,
    versions: [
      { revision: 3, created_at: '2026-12-24T10:00:00', kind: 'activite', label: '« Port » modifiée (J1)' },
      { revision: 1, created_at: '2026-12-24T09:00:00', kind: 'creation', label: 'Carnet créé' },
    ],
  };
  const changes = { preferences: [], stops_back: [], stops_lost: [], stops_changed: [], budget_posts: [] };

  it('compares, then goes back', async () => {
    const user = await open();
    answers[`GET ${API}/versions`] = versions;
    answers[`GET ${API}/versions/1`] = {
      ...versions.versions[1],
      changes: { ...changes, stops_lost: [{ day: 1, name: 'Port' }] },
      budget: { before: makeTrip().budget, after: makeTrip().budget },
    };
    answers[`POST ${API}/versions/1/restore`] = makeTrip({ revision: 4 });
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    await user.click(await screen.findByRole('button', { name: 'Comparer avec la version 1' }));
    expect(await screen.findByText(/1 activité disparaît : « Port »/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Revenir à cette version' }));
    await waitFor(() =>
      expect(sent.some(({ path, body }) => path.endsWith('/restore') && body.expected_revision === 3)).toBe(true),
    );
  });

  it('lets a reader look but not go back', async () => {
    const user = await open({ role: 'reader' });
    answers[`GET ${API}/versions`] = versions;
    answers[`GET ${API}/versions/1`] = { ...versions.versions[1], changes, budget: {} };
    await user.click(screen.getByRole('tab', { name: 'Historique' }));
    await user.click(await screen.findByRole('button', { name: 'Comparer avec la version 1' }));
    await screen.findByRole('dialog', { name: 'Revenir à cette version' });
    expect(screen.queryByRole('button', { name: 'Revenir à cette version' })).toBeNull();
  });
});

describe('the generator fails', () => {
  it('keeps the brief and offers the outline as an explicit choice', async () => {
    const user = userEvent.setup();
    answers['GET /api/config'] = { generator: 'openrouter', simulated: false };
    answers['POST /api/trips'] = {
      status: 504,
      body: { detail: { code: 'generator_timeout', message: 'Trop long.' } },
    };
    window.history.replaceState(null, '', '#nouveau');
    const { container } = render(<App />);
    expect(await screen.findByText(/Une IA propose un premier programme/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Destination/), 'Cévennes');
    await user.type(container.querySelector('[name=start_date]'), '2027-06-12');
    await user.type(container.querySelector('[name=end_date]'), '2027-06-14');
    await user.click(screen.getByRole('button', { name: /Créer notre carnet/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Votre saisie est conservée');
    expect(screen.getByLabelText(/Destination/)).toHaveValue('Cévennes');
    await user.click(screen.getByRole('button', { name: 'Commencer avec la trame simple' }));
    expect(last()).toMatchObject({ path: '/api/trips', query: 'outline_only=true' });
  });
});
