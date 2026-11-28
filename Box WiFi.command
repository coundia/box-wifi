#!/bin/zsh
# Double-cliquer pour lancer le tableau de bord (fermer la fenêtre Terminal pour l'arrêter).
cd "$(dirname "$0")"
if lsof -ti tcp:8686 -sTCP:LISTEN >/dev/null 2>&1; then
  open http://localhost:8686
  exit 0
fi
NODE=$(command -v node || echo /opt/homebrew/bin/node)
exec "$NODE" server.mjs --open
