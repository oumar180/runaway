# Runaway

**Des envies en vrac. Un départ ensemble.**

Runaway aide un groupe d’amis à décider d’un voyage à petit budget, au départ de Paris ou de Toulouse. Un voyage de groupe change sans cesse : une nuit de plus, un ami en moins, une activité remplacée. L’application tient en trois gestes.

- **On garde** : une décision prise se verrouille. Personne ne la change par erreur.
- **On change** : chaque modification se compare, avant et après, puis se valide. On peut toujours revenir en arrière.
- **Ça implique** : avant d’appliquer une nuit ou un voyageur de plus, on voit le nouveau budget, les journées à imaginer et les montants à revoir.

Deux règles tiennent tout le reste. **Un montant inconnu n’est pas un montant nul** : tant qu’il manque un poste, Runaway ne dit jamais que le voyage tient dans le budget. **Rien n’est inventé** : aucun prix, aucun horaire, aucun lieu présenté comme vérifié alors qu’il ne l’est pas.

Ce dépôt est le fork d’[oumar180](https://github.com/oumar180), parti de [Fanel-B/runaway](https://github.com/Fanel-B/runaway). La branche `refonte` ajoute le nouveau design, la modification complète du voyage, l’historique, la carte, les lieux et le générateur réel.

## Essayer

### Avec Docker, rien d’autre à installer

```bash
docker compose -f compose.local.yaml up --build
```

Puis ouvrir http://localhost:8088. `Ctrl + C` arrête tout, les voyages sont gardés. Pour tout effacer : `docker compose -f compose.local.yaml down -v`.

### Sans Docker, sur Linux ou macOS

Il faut Python 3.11 ou plus et Node 22 ou plus.

```bash
./demarrer.sh
```

Le script installe ce qui manque dans le dossier du projet, prépare la base, lance l’API et l’interface, puis affiche l’adresse. Si un port est pris, il prend le suivant.

### Sous Windows

Voir [MISE_A_JOUR_WINDOWS.md](MISE_A_JOUR_WINDOWS.md).

## Ce que fait l’application

- **Accueil** : une phrase à compléter (« On part de… vers… à… avec… »), qui remplit le formulaire. Les voyages déjà ouverts dans ce navigateur sont juste en dessous.
- **Programme** : une borne kilométrique par jour, les activités du matin au soir. On ajoute, modifie, déplace, retire, verrouille. Chaque geste s’annule d’un clic.
- **Carte** : un plan sans fond de carte, avec trois états visibles : supposé, localisé, confirmé. Seuls les lieux situés sont à l’échelle. La recherche de lieu se fait à la demande, avec OpenStreetMap.
- **Budget** : trois scénarios, cinq postes, montants par personne ou pour le groupe, pour le séjour, par nuit ou par jour. Tout est calculé par le serveur. Quand le voyage change, les montants qui en dépendent sont marqués « à revoir ».
- **Historique** : chaque modification laisse une version. On compare, on revient, et ce retour s’annule aussi. Les 60 dernières sont gardées.
- **Carnet** : lien de lecture pour les amis, clé d’organisateur, impression, export, suppression définitive. Le lien et la clé se changent s’ils ont fuité.

Aucun compte. Un lien de lecture permet de lire, une clé d’édition permet de modifier, et le serveur ne garde que leurs empreintes.

### Une vraie IA, en option

Sans réglage, un nouveau voyage reçoit une **trame de départ** : des journées à remplir, sans lieu ni prix. Avec une clé [OpenRouter](https://openrouter.ai), un modèle propose un premier programme. Le serveur refuse alors toute réponse qui contient un prix ou un horaire, s’arrête à un budget quotidien, et ne montre jamais une trame à la place d’une réponse de l’IA sans le dire.

La clé se met dans un fichier `.env.local` à la racine (ignoré par Git), lu par `./demarrer.sh` :

```bash
LLM_PROVIDER=openrouter
OPENROUTER_API_KEY=la-clé
OPENROUTER_MODEL=le-modèle
```

Avec Docker : `docker compose --env-file .env.local -f compose.local.yaml up --build`.

## Comment c’est fait

| Partie     | Choix                                                                                 |
| ---------- | ------------------------------------------------------------------------------------- |
| Serveur    | FastAPI, SQLAlchemy, migrations Alembic 0001 à 0004, SQLite en local, PostgreSQL 17   |
| Interface  | React 19 et Vite, CSS écrit à la main, polices et illustrations servies par le projet |
| Production | Docker, Caddy (HTTPS), nginx, purge quotidienne, sauvegarde et restauration           |
| Tests      | pytest, Vitest, Playwright et axe, vérification de la pile complète dans la CI        |

```text
backend/app/main.py        routes, droits, écritures atomiques par révision, historique
backend/app/budget.py      seul endroit où un montant est calculé
backend/app/changes.py     effets d’un changement, sans base ni réseau
backend/app/llm.py         trame de départ, client OpenRouter, contrôle des réponses
backend/app/spending.py    budget quotidien de l’IA, et rapport de coût
backend/app/places.py      recherche OpenStreetMap, une demande par seconde, réponses gardées
backend/app/retention.py   purge des voyages que personne n’ouvre
frontend/src/components/   écrans et dialogues
frontend/src/lib/          appels à l’API, formats, disposition de la carte, stockage du navigateur
frontend/src/styles/       tokens.css porte toutes les couleurs et tous les espacements
frontend/e2e/              parcours complets dans un vrai navigateur
docs/                      décisions, direction artistique, déploiement
```

Les choix sont expliqués dans [docs/decisions.md](docs/decisions.md), le design dans [docs/DIRECTION_ARTISTIQUE.md](docs/DIRECTION_ARTISTIQUE.md).

## Configuration

Toutes les variables sont dans [.env.example](.env.example). L’API lit l’environnement du terminal, pas le fichier `.env` (réservé à `compose.yaml`).

| Variable                                  | Défaut                   | Rôle                                                            |
| ----------------------------------------- | ------------------------ | --------------------------------------------------------------- |
| `DATABASE_URL`                            | `sqlite:///./runaway.db` | Base de données                                                 |
| `LLM_PROVIDER`                            | `fake`                   | `fake` : trame de départ. `openrouter` : vrai modèle            |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`  | vides                    | Obligatoires avec `openrouter`                                  |
| `LLM_DAILY_BUDGET_USD`                    | `0.50`                   | Arrêt net pour tout le site, par jour                           |
| `LLM_TIMEOUT_SECONDS`                     | `45`                     | Attente maximale d’une réponse                                  |
| `GEOCODER`                                | `nominatim`              | `off` coupe toute recherche de lieu                             |
| `GEOCODER_USER_AGENT`                     | nom du projet            | Se présenter à OpenStreetMap, avec un contact                   |
| `RATE_LIMIT_PLACE_SEARCHES_PER_IP`        | `40`                     | Recherches de lieu par visiteur et par fenêtre                  |
| `RATE_LIMIT_CREATIONS_PER_IP`, `…_GLOBAL` | `10`, `200`              | Créations de voyages, par visiteur et au total                  |
| `RATE_LIMIT_WINDOW_SECONDS`               | `3600`                   | Durée de la fenêtre                                             |
| `RETENTION_MONTHS`                        | `12`                     | Durée sans ouverture avant la purge                             |
| `CORS_ORIGINS`                            | vide                     | Seulement si le site et l’API ont deux domaines. `*` est refusé |
| `API_DOCS`                                | `on`                     | Documentation interactive sur `/docs`, coupée en production     |
| `LOG_LEVEL`                               | `INFO`                   | Niveau des journaux JSON                                        |
| `VITE_API_URL`                            | `/api`                   | Adresse de l’API vue par l’interface, lue à la construction     |

Les journaux contiennent une ligne JSON par requête, sans en-tête, sans corps, sans adresse IP, et tout ce qui ressemble à un secret est masqué.

Deux commandes utiles, depuis `backend` : `python -m app.spending` montre le coût de l’IA, `python -m app.retention` compte les voyages à purger (`--apply` les supprime).

## API

Les clés passent dans `Authorization: Bearer …`. Chaque écriture envoie `expected_revision` : si quelqu’un est passé avant, le serveur répond `409` et rien n’est écrasé. Un voyage inconnu et une mauvaise clé donnent le même `404`.

| Méthode           | Route                                            | Droit   |
| ----------------- | ------------------------------------------------ | ------- |
| `POST`            | `/trips`, `/trips/example`                       | aucun   |
| `GET`             | `/trips/{id}`, `/trips/{id}/versions[/{rev}]`    | lecture |
| `POST`            | `/trips/{id}/preview` (ça implique, sans écrire) | édition |
| `PUT`             | `/trips/{id}/preferences`, `/trips/{id}/budget`  | édition |
| `PATCH`           | `/trips/{id}/days/{j}`                           | édition |
| `POST`            | `/trips/{id}/days/{j}/stops[/{i}/move]`          | édition |
| `PATCH`, `DELETE` | `/trips/{id}/days/{j}/stops/{i}`                 | édition |
| `PUT`             | `/trips/{id}/days/{j}/stops/{i}/lock`            | édition |
| `POST`            | `/trips/{id}/places/search`                      | édition |
| `PUT`, `DELETE`   | `/trips/{id}/days/{j}/stops/{i}/place`           | édition |
| `POST`            | `/trips/{id}/versions/{rev}/restore`             | édition |
| `POST`            | `/trips/{id}/keys/{read ou edit}`                | édition |
| `DELETE`          | `/trips/{id}`                                    | édition |

Le détail est sur http://127.0.0.1:8000/docs quand l’API tourne en local.

## Tests

```bash
cd backend && ../.venv/bin/python -m pytest       # règles, droits, budget, historique, IA et lieux simulés
cd frontend && npm run test && npm run lint       # interface
cd frontend && PYTHON=../.venv/bin/python npm run test:e2e   # parcours complets et accessibilité
```

La dernière commande demande un navigateur : `npx playwright install chromium`, ou `CHROMIUM_PATH=/usr/bin/google-chrome` pour utiliser celui de la machine. Avec Python dans `.venv`, donner un chemin absolu ou relatif à `backend`.

Ce qui a **réellement** été exécuté est noté dans le [journal](JOURNAL_DES_MODIFICATIONS.md).

## Mise en production

**Rien n’est en ligne.** Tout est prêt et testé à blanc : images, HTTPS, sauvegarde, restauration, retour arrière. Il manque des décisions, listées dans [NEXT.md](NEXT.md), puis une commande : [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md).

## Limites assumées

- Pas de compte : perdre la clé d’organisateur, c’est perdre le droit de modifier. Elle se sauvegarde dans l’onglet Carnet.
- Une seule personne modifie à la fois. Deux onglets ne s’écrasent pas, mais rien n’est en temps réel.
- Pas de réservation, de vol, de paiement ni de prix trouvés sur internet.
- La position d’un lieu « supposé » est une mise en page, pas une information.
- Le quota de créations vit en mémoire : une seule instance de l’API.
