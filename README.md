# Runaway

**Scattered wishes. One departure together.**

Runaway helps a group of friends decide on a low-budget trip, leaving from Paris or Toulouse. A group trip never stops changing: one more night, one friend fewer, an activity replaced. The application comes down to three gestures.

- **Keep** (« On garde »): a decision that is made gets locked. Nobody changes it by mistake.
- **Change** (« On change »): every edit is compared, before and after, then confirmed. You can always go back.
- **What it implies** (« Ça implique »): before adding a night or a traveller, you see the new budget, the days left to plan and the amounts to review.

Two rules hold everything else together. **An unknown amount is not zero**: as long as an item is missing, Runaway never says the trip fits the budget. **Nothing is made up**: no price, no opening time, no place presented as verified when it is not.

This repository is [oumar180](https://github.com/oumar180)’s fork of [Fanel-B/runaway](https://github.com/Fanel-B/runaway). The `refonte` branch adds the new design, full trip editing, history, the map, places and the real generator. The interface and the other documents are in French.

## Try it

### With Docker, nothing else to install

```bash
docker compose -f compose.local.yaml up --build
```

Then open http://localhost:8088. `Ctrl + C` stops everything and trips are kept. To erase it all: `docker compose -f compose.local.yaml down -v`.

### Without Docker, on Linux or macOS

You need Python 3.11 or later and Node 22 or later.

```bash
./demarrer.sh
```

The script installs what is missing inside the project folder, prepares the database, starts the API and the interface, then prints the address. If a port is taken, it uses the next one.

### On Windows

See [MISE_A_JOUR_WINDOWS.md](MISE_A_JOUR_WINDOWS.md) (in French).

## What the application does

- **Home**: a sentence to complete (“We leave from… to… with… people and…”), which fills in the form. Trips already opened in this browser are listed just below.
- **Programme**: one milestone per day, activities from morning to evening. You add, edit, move, remove and lock. Each action can be undone in one click.
- **Map**: a plan without a background map, with three visible states: assumed, located, confirmed. Only located places are to scale. Place search runs on demand, with OpenStreetMap.
- **Budget**: three scenarios, five items, amounts per person or for the group, for the stay, per night or per day. Everything is computed by the server. When the trip changes, the amounts that depend on it are marked “to review”.
- **History**: every change leaves a version. You compare, you go back, and going back can be undone too. The last 60 are kept.
- **Notebook**: read-only link for friends, organiser key, printing, export, permanent deletion. The link and the key can be renewed if they leak.

No accounts. A read link lets you read, an edit key lets you edit, and the server only keeps their fingerprints.

### A real AI, optional

Without any setting, a new trip gets a **starting outline**: days to fill in, with no place and no price. With an [OpenRouter](https://openrouter.ai) key, a model suggests a first programme. The server then refuses any answer that contains a price or a time, stops at a daily budget, and never shows an outline in place of an AI answer without saying so.

The key goes into a `.env.local` file at the root (ignored by Git), read by `./demarrer.sh`:

```bash
LLM_PROVIDER=openrouter
OPENROUTER_API_KEY=your-key
OPENROUTER_MODEL=your-model
```

With Docker: `docker compose --env-file .env.local -f compose.local.yaml up --build`.

## How it is built

| Part       | Choice                                                                              |
| ---------- | ----------------------------------------------------------------------------------- |
| Server     | FastAPI, SQLAlchemy, Alembic migrations 0001 to 0004, SQLite locally, PostgreSQL 17 |
| Interface  | React 19 and Vite, hand-written CSS, fonts and illustrations served by the project  |
| Production | Docker, Caddy (HTTPS), nginx, daily purge, backup and restore                       |
| Tests      | pytest, Vitest, Playwright and axe, full stack checked in CI                        |

```text
backend/app/main.py        routes, permissions, atomic writes by revision, history
backend/app/budget.py      the only place where an amount is computed
backend/app/changes.py     effects of a change, without database or network
backend/app/llm.py         starting outline, OpenRouter client, answer checks
backend/app/spending.py    daily AI budget and cost report
backend/app/places.py      OpenStreetMap search, one request per second, answers kept
backend/app/retention.py   purge of trips nobody opens
frontend/src/components/   screens and dialogs
frontend/src/lib/          API calls, formats, map layout, browser storage
frontend/src/styles/       tokens.css holds every colour and every spacing
frontend/e2e/              full journeys in a real browser
docs/                      decisions, art direction, deployment
```

The choices are explained in [docs/decisions.md](docs/decisions.md), the design in [docs/DIRECTION_ARTISTIQUE.md](docs/DIRECTION_ARTISTIQUE.md).

## Configuration

Every variable is in [.env.example](.env.example). The API reads the terminal environment, not the `.env` file (reserved for `compose.yaml`).

| Variable                                  | Default                  | Role                                                            |
| ----------------------------------------- | ------------------------ | --------------------------------------------------------------- |
| `DATABASE_URL`                            | `sqlite:///./runaway.db` | Database                                                        |
| `LLM_PROVIDER`                            | `fake`                   | `fake`: starting outline. `openrouter`: real model              |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`  | empty                    | Required with `openrouter`                                      |
| `LLM_DAILY_BUDGET_USD`                    | `0.50`                   | Hard stop for the whole site, per day                           |
| `LLM_TIMEOUT_SECONDS`                     | `45`                     | Longest wait for an answer                                      |
| `GEOCODER`                                | `nominatim`              | `off` disables every place search                               |
| `GEOCODER_USER_AGENT`                     | project name             | Introduces you to OpenStreetMap, with a contact                 |
| `RATE_LIMIT_PLACE_SEARCHES_PER_IP`        | `40`                     | Place searches per visitor and per window                       |
| `RATE_LIMIT_CREATIONS_PER_IP`, `…_GLOBAL` | `10`, `200`              | Trip creations, per visitor and in total                        |
| `RATE_LIMIT_WINDOW_SECONDS`               | `3600`                   | Length of the window                                            |
| `RETENTION_MONTHS`                        | `12`                     | Time without being opened before the purge                      |
| `CORS_ORIGINS`                            | empty                    | Only if the site and the API have two domains. `*` is refused   |
| `API_DOCS`                                | `on`                     | Interactive documentation on `/docs`, disabled in production    |
| `LOG_LEVEL`                               | `INFO`                   | Level of the JSON logs                                          |
| `VITE_API_URL`                            | `/api`                   | Address of the API seen by the interface, read when it is built |

The logs contain one JSON line per request, without headers, bodies or IP addresses, and anything that looks like a secret is masked.

Two useful commands, from `backend`: `python -m app.spending` shows the cost of the AI, `python -m app.retention` counts the trips to purge (`--apply` deletes them).

## API

Keys go into `Authorization: Bearer …`. Every write sends `expected_revision`: if somebody got there first, the server answers `409` and nothing is overwritten. An unknown trip and a wrong key give the same `404`.

| Method            | Route                                               | Permission |
| ----------------- | --------------------------------------------------- | ---------- |
| `POST`            | `/trips`, `/trips/example`                          | none       |
| `GET`             | `/trips/{id}`, `/trips/{id}/versions[/{rev}]`       | read       |
| `POST`            | `/trips/{id}/preview` (what it implies, no writing) | edit       |
| `PUT`             | `/trips/{id}/preferences`, `/trips/{id}/budget`     | edit       |
| `PATCH`           | `/trips/{id}/days/{j}`                              | edit       |
| `POST`            | `/trips/{id}/days/{j}/stops[/{i}/move]`             | edit       |
| `PATCH`, `DELETE` | `/trips/{id}/days/{j}/stops/{i}`                    | edit       |
| `PUT`             | `/trips/{id}/days/{j}/stops/{i}/lock`               | edit       |
| `POST`            | `/trips/{id}/places/search`                         | edit       |
| `PUT`, `DELETE`   | `/trips/{id}/days/{j}/stops/{i}/place`              | edit       |
| `POST`            | `/trips/{id}/versions/{rev}/restore`                | edit       |
| `POST`            | `/trips/{id}/keys/{read or edit}`                   | edit       |
| `DELETE`          | `/trips/{id}`                                       | edit       |

Details are on http://127.0.0.1:8000/docs when the API runs locally.

## Tests

```bash
cd backend && ../.venv/bin/python -m pytest       # rules, permissions, budget, history, simulated AI and places
cd frontend && npm run test && npm run lint       # interface
cd frontend && PYTHON=../.venv/bin/python npm run test:e2e   # full journeys and accessibility
```

The last command needs a browser: `npx playwright install chromium`, or `CHROMIUM_PATH=/usr/bin/google-chrome` to use the one on the machine. With Python in `.venv`, give an absolute path or a path relative to `backend`.

What was **actually** run is recorded in the [journal](JOURNAL_DES_MODIFICATIONS.md) (in French).

## Going live

**Nothing is online.** Everything is ready and rehearsed: images, HTTPS, backup, restore, rollback. What is missing is a few decisions, listed in [NEXT.md](NEXT.md), then one command: [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md).

## Accepted limits

- No accounts: losing the organiser key means losing the right to edit. It can be saved from the Notebook tab.
- One person edits at a time. Two tabs do not overwrite each other, but nothing is real time.
- No booking, flights, payment or prices found on the Internet.
- The position of an “assumed” place is a layout, not information.
- The creation quota lives in memory: a single instance of the API.
