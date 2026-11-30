#!/bin/sh
# Server helper (Arch laptop). Run from the repo folder.
#   ./scripts/server.sh up        build + start everything (GPU for ollama)
#   ./scripts/server.sh start     start everything again after `stop` (no rebuild)
#   ./scripts/server.sh stop      stop everything; data, models and settings stay
#   ./scripts/server.sh update    git pull, rebuild, restart
#   ./scripts/server.sh logs [svc]
#   ./scripts/server.sh backup    database dump now (also runs daily at 04:00)
#   ./scripts/server.sh status
set -eu
cd "$(dirname "$0")/.."
# COMPOSE_PROFILES / COMPOSE_FILE in .env make plain `docker compose` cover everything; set them here too
export COMPOSE_PROFILES="${COMPOSE_PROFILES:-app,ai}" COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml:docker-compose.gpu.yml}"
DC="docker compose"

case "${1:-}" in
  up)      $DC up -d --build ;;
  start)   $DC up -d ;;
  stop)    $DC stop ;;
  update)  git pull --ff-only && $DC up -d --build ;;
  logs)    shift; $DC logs -f --tail=100 "$@" ;;
  backup)  $DC exec -T backup /bin/sh /backup.sh now && ls -lh backups | tail -3 ;;
  status)  $DC ps; echo; curl -fsS -o /dev/null -w "caddy → %{http_code}\n" http://127.0.0.1:8080/login || true
           command -v tailscale >/dev/null && tailscale funnel status 2>/dev/null | grep -m1 https || true ;;
  down)    $DC down ;;
  *)       echo "usage: $0 up|start|stop|update|logs [service]|backup|status|down"; exit 1 ;;
esac
