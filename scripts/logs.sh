#!/usr/bin/env bash
# Affiche le journal du serveur lancé par scripts/start.sh.
#
# Usage : scripts/logs.sh [-n NOMBRE] [-f]
#   -n NOMBRE   nombre de lignes à afficher (40 par défaut)
#   -f          suit le journal en direct (Ctrl+C pour quitter)
set -eu
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

LIGNES=40
SUIVRE=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    -f | --follow) SUIVRE=1 ;;
    -n)
      shift
      case "${1:-}" in '' | *[!0-9]*) erreur "-n attend un nombre."; exit 2 ;; esac
      LIGNES="$1"
      ;;
    -h | --help) aide "$0"; exit 0 ;;
    *) erreur "Option inconnue : $1 (voir scripts/logs.sh --help)"; exit 2 ;;
  esac
  shift
done

if [ ! -f "$LOG_FILE" ]; then
  echo "Aucun journal ($(chemin_relatif "$LOG_FILE")) : le serveur n'a pas encore été lancé par scripts/start.sh."
  exit 0
fi

if [ "$SUIVRE" = 1 ]; then
  exec tail -n "$LIGNES" -f "$LOG_FILE"
fi
exec tail -n "$LIGNES" "$LOG_FILE"
