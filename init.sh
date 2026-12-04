#!/usr/bin/env bash
# Initialisation du projet steamlike
# Usage chmod +x init.sh && ./init.sh [--no-docker]

set -euo pipefail

cd "$(dirname "$0")"

USE_DOCKER=true
[[ "${1:-}" == "--no-docker" ]] && USE_DOCKER=false

# Statut et couleur (pattern)
info()  { printf '\033[1;34m[INFO]\033[0m %s\n' "$*"; }
ok()    { printf '\033[1;32m[ OK ]\033[0m %s\n' "$*"; }
warn()  { printf '\033[1;33m[WARN]\033[0m %s\n' "$*"; }
fail()  { printf '\033[1;31m[FAIL]\033[0m %s\n' "$*" >&2; exit 1; }

DB_FILE="data/steamlike.db"
LOCAL_DB_URL="file:./${DB_FILE}"

# Prérequis
command -v node >/dev/null 2>&1 || fail "Node.js est introuvable"
command -v npm  >/dev/null 2>&1 || fail "npm est introuvable."

if $USE_DOCKER; then
  command -v docker >/dev/null 2>&1 || fail "Docker est introuvable"
  docker compose version >/dev/null 2>&1 || fail "Le plugin 'docker compose' est introuvable."
  ok "Docker $(docker --version | awk '{print $3}' | tr -d ',')"
fi

# Fichier .env
if [[ ! -f .env ]]; then
  printf 'PORT=3000\nDATABASE_URL=%s\n' "$LOCAL_DB_URL" > .env
  ok ".env créé"
fi

# Dossier data/ : doit appartenir à l'utilisateur courant.
# Si un conteneur (root) a déjà créé la base, elle est en lecture seule pour nous
# on rend la propriété à l'utilisateur.
mkdir -p data
if [[ -e data ]] && find data ! -user "$(id -un)" -print -quit 2>/dev/null | grep -q .; then
  warn "data/ contient des fichiers en readonly"
  if $USE_DOCKER; then
    docker compose down >/dev/null 2>&1 || true
  fi
  info "Correction des permissions..."
  sudo chown -R "$(id -u):$(id -g)" data || fail "Impossible de corriger les permissions de data/"
  ok "Permissions corrigées"
fi
ok "Dossier data/ prêt"

# Dépendances
info "Installation des dépendances npm..."
if [[ -f package-lock.json ]]; then
  npm ci
else
  npm install
fi
ok "Dépendances installées"

# Base de données
# DATABASE_URL est forcée sur le chemin local : le .env ou le compose peuvent
# contenir un chemin de conteneur (/app/data/...) qui n'existe pas sur la machine.
if compgen -G "drizzle.config.*" >/dev/null; then
  info "Synchronisation du schéma Drizzle..."
  DATABASE_URL="$LOCAL_DB_URL" npx drizzle-kit push
  ok "Schéma appliqué"
else
  warn "Aucun drizzle.config.* trouvé"
fi

info "Insertion des données de test"
DATABASE_URL="$LOCAL_DB_URL" node seed.js
ok "Base remplie"

# Lancement
if $USE_DOCKER; then
  info "Build et démarrage des conteneurs..."
  docker compose up -d --build

  # On laisse le temps au serveur de démarrer, puis on vérifie qu'il tourne vraiment
  sleep 4
  STATE=$(docker inspect -f '{{.State.Status}}' steamlike 2>/dev/null || echo "inconnu")
  if [[ "$STATE" != "running" ]]; then
    docker compose logs --tail=30
    fail "Le conteneur ne tourne pas (état : $STATE). Voir les logs ci-dessus."
  fi

  PORT=$(grep -E '^PORT=' .env 2>/dev/null | head -n1 | cut -d= -f2 || true)
  ok "Application lancée : http://localhost:${PORT:-3000}"
  info "Logs : docker compose logs -f"
else
  ok "Initialisation terminée. Lance l'application avec : npm run dev  (ou npm start)"
fi