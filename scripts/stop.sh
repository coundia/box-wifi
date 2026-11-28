#!/usr/bin/env bash
# Arrête le serveur Box WiFi, lancé par les scripts ou à la main.
#
# Usage : scripts/stop.sh
#
# Envoie SIGTERM : le serveur se déconnecte alors de la box, ce qui libère sa
# session d'administration (la box n'en accepte qu'une). Au bout de 10 s sans
# arrêt, l'arrêt est forcé. Ne touche jamais à un autre programme qui
# utiliserait le même port.
set -eu
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

case "${1:-}" in
  -h | --help) aide "$0"; exit 0 ;;
  '') ;;
  *) erreur "Option inconnue : $1 (voir scripts/stop.sh --help)"; exit 2 ;;
esac

if ! PID="$(pid_serveur)"; then
  rm -f "$PID_FILE"
  AUTRE="$(proprietaire_du_port)"
  if [ -n "$AUTRE" ]; then
    echo "Le serveur Box WiFi n'est pas lancé. (Le port $PORT est utilisé par un autre programme, PID $AUTRE : je n'y touche pas.)"
  else
    echo "Le serveur Box WiFi n'est pas lancé."
  fi
  exit 0
fi

echo "Arrêt du serveur (PID $PID)…"
kill -TERM "$PID"
if attendre_arret "$PID" 100; then # 100 × 0,1 s = 10 s
  rm -f "$PID_FILE"
  echo "✓ Arrêté. La session de la box est libérée : son interface officielle est utilisable."
else
  echo "Le serveur ne s'est pas arrêté après 10 s : arrêt forcé."
  kill -KILL "$PID" 2>/dev/null || true
  attendre_arret "$PID" 30 || true
  rm -f "$PID_FILE"
  echo "✓ Arrêté (forcé). La session de la box n'a pas été fermée proprement : elle peut rester ouverte quelques minutes."
fi
