#!/usr/bin/env bash
# Lance Runaway sur cette machine (Linux ou macOS) : ./demarrer.sh
# Installe ce qui manque, prépare la base, ouvre l'API et l'interface. Ctrl + C arrête tout.
set -euo pipefail
cd "$(dirname "$0")"

arret() { echo "$1" >&2; exit 1; }
PYTHON="$(command -v python3 || true)"
[ -n "$PYTHON" ] || arret "Python 3 est absent. Sur Ubuntu : sudo apt install python3 python3-venv"
"$PYTHON" -c 'import sys; sys.exit(sys.version_info < (3, 11))' || arret "Il faut Python 3.11 ou plus."
command -v npm > /dev/null || arret "Node est absent. Il faut Node 22 ou plus : https://nodejs.org"
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || arret "Il faut Node 22 ou plus (ici : $(node -v))."

libre() { ! (exec 3<> "/dev/tcp/127.0.0.1/$1") 2> /dev/null; }
port_libre() { local port="$1"; until libre "$port"; do port=$((port + 1)); done; echo "$port"; }

if [ ! -x .venv/bin/python ]; then
  echo "Préparation de Python (une seule fois)"
  "$PYTHON" -m venv .venv || arret "Sur Ubuntu : sudo apt install python3-venv, puis relancer."
fi
if [ ! .venv/installe -nt backend/requirements.lock ]; then
  .venv/bin/python -m pip install --quiet --disable-pip-version-check -r backend/requirements.lock
  touch .venv/installe
fi
if [ ! frontend/node_modules/.package-lock.json -nt frontend/package-lock.json ]; then
  echo "Préparation de l'interface (une seule fois)"
  (cd frontend && npm ci --no-audit --no-fund --loglevel=error && touch node_modules/.package-lock.json)
fi

# Réglages facultatifs (clé OpenRouter, par exemple). Ce fichier est ignoré par Git.
if [ -f .env.local ]; then set -a; . ./.env.local; set +a; fi
export DATABASE_URL="${DATABASE_URL:-sqlite:///./runaway.db}" PYTHONUNBUFFERED=1
API_PORT="$(port_libre "${API_PORT:-8000}")"
SITE_PORT="$(port_libre "${SITE_PORT:-5173}")"
export API_PORT

cd backend
../.venv/bin/python -m alembic upgrade head 2> /dev/null || arret "La base n'a pas pu être préparée."
trap 'kill $(jobs -p) 2> /dev/null; wait 2> /dev/null; echo; echo "Runaway est arrêté."' EXIT
trap 'exit 0' INT TERM
../.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port "$API_PORT" 2> ../runaway.log &
cd ../frontend
npx vite --host 127.0.0.1 --port "$SITE_PORT" --strictPort > /dev/null &

for _ in $(seq 60); do
  if curl -sf -o /dev/null "http://127.0.0.1:$API_PORT/ready" && curl -sf -o /dev/null "http://127.0.0.1:$SITE_PORT"; then
    echo
    echo "Runaway est prêt : http://127.0.0.1:$SITE_PORT"
    echo "Journal du serveur : runaway.log. Pour arrêter : Ctrl + C."
    wait -n || true
    arret "Un des deux programmes s'est arrêté. Voir runaway.log."
  fi
  sleep 0.5
done
arret "Le démarrage a échoué. Voir runaway.log."
