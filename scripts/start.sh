#!/usr/bin/env bash
# Lance le serveur Box WiFi.
#
# Usage : scripts/start.sh [--open] [--fg]
#   --open   ouvre le navigateur une fois le serveur prêt
#   --fg     reste au premier plan (Ctrl+C pour arrêter), sans fichier PID ni journal
#
# Par défaut le serveur tourne en arrière-plan : PID dans data/serveur.pid,
# messages dans data/serveur.log. Sans effet s'il est déjà lancé.
set -eu
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

OUVRIR=0
AVANT_PLAN=0
for a in "$@"; do
  case "$a" in
    --open) OUVRIR=1 ;;
    --fg | --foreground) AVANT_PLAN=1 ;;
    -h | --help) aide "$0"; exit 0 ;;
    *) erreur "Option inconnue : $a (voir scripts/start.sh --help)"; exit 2 ;;
  esac
done

NODE="$(trouver_node)" || { erreur "Node.js introuvable. Installez-le (brew install node), version 21 ou plus."; exit 1; }
MAJEUR="$("$NODE" -p 'process.versions.node.split(".")[0]')"
if [ "$MAJEUR" -lt 21 ]; then
  erreur "Node.js $MAJEUR trouvé : il faut la version 21 ou plus."
  exit 1
fi

if PID="$(pid_serveur)"; then
  echo "✓ Déjà lancé (PID $PID) : $URL"
  if [ "$OUVRIR" = 1 ]; then ouvrir_navigateur; fi
  exit 0
fi

AUTRE="$(proprietaire_du_port)"
if [ -n "$AUTRE" ]; then
  erreur "Le port $PORT est déjà utilisé par un autre programme (PID $AUTRE : $(ps -p "$AUTRE" -o comm= 2>/dev/null || echo '?'))."
  erreur "Arrêtez-le, ou choisissez un autre port avec PORT=… dans .env."
  exit 1
fi

cd "$ROOT"

if [ "$AVANT_PLAN" = 1 ]; then
  echo "Box WiFi au premier plan : $URL (Ctrl+C pour arrêter)"
  if [ "$OUVRIR" = 1 ]; then exec "$NODE" server.mjs --open; fi
  exec "$NODE" server.mjs
fi

mkdir -p "$DATA"
tourner_journal
echo "=== $(date '+%Y-%m-%d %H:%M:%S') démarrage ===" >>"$LOG_FILE"
nohup "$NODE" server.mjs >>"$LOG_FILE" 2>&1 </dev/null &
PID=$!
echo "$PID" >"$PID_FILE"
disown "$PID" 2>/dev/null || true

printf 'Démarrage'
I=0
while [ "$I" -lt 50 ]; do # 50 × 0,2 s = 10 s
  if ! kill -0 "$PID" 2>/dev/null; then
    echo
    rm -f "$PID_FILE"
    erreur "Le serveur s'est arrêté au démarrage. Journal de ce démarrage ($(chemin_relatif "$LOG_FILE")) :"
    dernier_demarrage | tail -n 15 >&2
    exit 1
  fi
  if serveur_repond; then
    echo
    echo "✓ Lancé (PID $PID) : $URL"
    if [ "$OUVRIR" = 1 ]; then ouvrir_navigateur; fi
    exit 0
  fi
  printf '.'
  sleep 0.2
  I=$((I + 1))
done
echo
erreur "Le serveur ne répond pas après 10 s (PID $PID). Voir $(chemin_relatif "$LOG_FILE")."
exit 1
