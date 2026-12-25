# Runaway

**Scattered wishes. One departure together.**

> This is [oumar180](https://github.com/oumar180)’s fork of [Fanel-B/runaway](https://github.com/Fanel-B/runaway). This branch, `main`, is the original version. My work is on the **[`refonte` branch](https://github.com/oumar180/runaway/tree/refonte)**: new design, full trip editing, history, map, places and an optional AI generator.

Runaway organises group trips on a student budget, leaving from Paris or Toulouse. The project was born while preparing a trip whose destinations and budget never stopped changing. It aims to make constraints, unknown costs and decisions easier to understand. The interface and the other documents are in French.

## What this version does

- **Programme**: days presented as coloured chapters, activities sorted by time of day. Name, city, type and notes can be edited, with a **before/after comparison**. « On garde » (“we keep it”) locks a decision.
- **Budget**: three scenarios (low, central, high) and five items (transport, accommodation, meals, activities, extras), per person or for the group. Totals are **computed by the server**. An empty field stays unknown, a zero is a deliberate zero, and the trip is never declared within budget while an item is missing.
- **Notebook**: read-only link, JSON export without secrets, printing, organiser key, **permanent deletion**.
- **Privacy**: a short page explains which data is kept, why, for how long and how to erase it.

The generator is simulated (`FakeLLM`): **it is not a recommended itinerary**. No place, time or price is verified, and no paid AI is called. A fictional three-day example on the Basque coast shows a completed trip.

## Run it

```bash
python3 -m venv .venv && .venv/bin/python -m pip install -r backend/requirements.lock

# Terminal 1: API
cd backend && export DATABASE_URL=sqlite:///./runaway.db LLM_PROVIDER=fake
../.venv/bin/python -m alembic upgrade head
../.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1

# Terminal 2: interface
cd frontend && npm ci && npm run dev
```

Open http://127.0.0.1:5173. The interactive API documentation is on http://127.0.0.1:8000/docs. On Windows, see [MISE_A_JOUR_WINDOWS.md](MISE_A_JOUR_WINDOWS.md). The `refonte` branch starts with a single command.

## Configuration

The API reads the terminal environment, not the `.env` file (only Docker Compose reads it). Details are in [.env.example](.env.example).

| Variable                      | Default                  | Role                                                       |
| ----------------------------- | ------------------------ | ---------------------------------------------------------- |
| `DATABASE_URL`                | `sqlite:///./runaway.db` | Database                                                   |
| `LLM_PROVIDER`                | `fake`                   | Only accepted value in this version                        |
| `CORS_ORIGINS`                | empty                    | Origins allowed to call the API. `*` is refused at startup |
| `RATE_LIMIT_CREATIONS_PER_IP` | `10`                     | Trip creations per client and per window                   |
| `RATE_LIMIT_CREATIONS_GLOBAL` | `200`                    | Trip creations for all clients, per window                 |
| `RATE_LIMIT_WINDOW_SECONDS`   | `3600`                   | Length of the sliding window                               |
| `RETENTION_MONTHS`            | `12`                     | Time without being opened before a trip can be purged      |
| `LOG_LEVEL`                   | `INFO`                   | Level of the JSON logs                                     |
| `VITE_API_URL`                | `/api`                   | Address of the API seen by the interface, read when built  |

Behind a reverse proxy, start uvicorn with `--proxy-headers --forwarded-allow-ips=<proxy address>`, otherwise every client shares the same quota. Never trust `X-Forwarded-For` without that restriction.

## API

| Method   | Route                                 | Permission   | Role                                                           |
| -------- | ------------------------------------- | ------------ | -------------------------------------------------------------- |
| `POST`   | `/trips`                              | none         | Creates a trip, returns `read_token` **and** `edit_token`      |
| `POST`   | `/trips/example`                      | none         | Creates an independent copy of the fictional example           |
| `GET`    | `/trips/{id}`                         | read or edit | Returns the trip, `role`, `revision` and the recomputed budget |
| `PATCH`  | `/trips/{id}/days/{n}/stops/{i}`      | edit         | Edits an activity (refused if locked) or marks it as reviewed  |
| `PUT`    | `/trips/{id}/days/{n}/stops/{i}/lock` | edit         | Locks or unlocks                                               |
| `PUT`    | `/trips/{id}/budget`                  | edit         | Saves the five items                                           |
| `DELETE` | `/trips/{id}`                         | edit         | Deletes the trip for good (204)                                |

Secrets go into `Authorization: Bearer …` and every write sends `expected_revision`. The server answers `409 revision_conflict` if the trip changed in the meantime, `409 locked` for a kept activity and `403 read_only` for a read link. An unknown trip and a wrong secret give the same `404`.

## Tests

```bash
cd backend && ../.venv/bin/python -m pytest
cd frontend && npm run test && npm run lint && npm run build
```

`TEST_DATABASE_URL` targets a PostgreSQL database **reserved for tests**. The checks that were actually run are listed in [JOURNAL_DES_MODIFICATIONS.md](JOURNAL_DES_MODIFICATIONS.md).

## Choices and limits

- Amounts are stored in cents, the 8% margin is applied once and rounding happens at the end. The interface adds nothing up: it displays the server’s figures.
- **Two separate secrets.** The shared link only contains the read key, in the URL fragment, which is never sent to the web server. The edit key stays in the organiser’s browser. The server only keeps SHA-256 fingerprints.
- The organiser key disappears if the browser data is cleared. It can be displayed, saved and pasted back from the Notebook tab.
- Logs contain one JSON line per request, without headers, bodies or IP addresses.
- `python -m app.retention`, from `backend`, counts the trips that can be purged; `--apply` deletes them. Nothing runs it automatically in this version.
- Nothing is deployed. The procedure is in [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md).
