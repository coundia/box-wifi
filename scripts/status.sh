#!/usr/bin/env bash
# Indique si le serveur Box WiFi tourne.
#
# Usage : scripts/status.sh
#
# Code de sortie : 0 = en marche, 3 = arrêté (utilisable dans d'autres scripts).
# Ne contacte pas la box : seule la page d'accueil locale est interrogée.
set -eu
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

case "${1:-}" in
  -h | --help) aide "$0"; exit 0 ;;
  '') ;;
  *) erreur "Option inconnue : $1 (voir scripts/status.sh --help)"; exit 2 ;;
esac

if PID="$(pid_serveur)"; then
  echo "● Serveur Box WiFi : en marche"
  echo "  PID           $PID"
  echo "  Adresse       $URL"
  echo "  Actif depuis  $(duree_lisible "$(ps -p "$PID" -o etime= | tr -d ' ')")"
  if serveur_repond; then
    echo "  Réponse       OK (HTTP 200)"
  else
    echo "  Réponse       aucune : le serveur démarre ou ne répond plus"
  fi
  if [ -f "$PID_FILE" ] && [ "$(cat "$PID_FILE" 2>/dev/null || true)" = "$PID" ]; then
    echo "  Journal       $(chemin_relatif "$LOG_FILE")"
  else
    echo "  Lancé         hors des scripts (npm start ou à la main) : pas de journal ici"
  fi
  exit 0
fi

echo "○ Serveur Box WiFi : arrêté"
AUTRE="$(proprietaire_du_port)"
if [ -n "$AUTRE" ]; then
  echo "  Le port $PORT est utilisé par un autre programme (PID $AUTRE)."
fi
echo "  Pour le lancer : scripts/start.sh  (ou npm run start:bg)"
exit 3
