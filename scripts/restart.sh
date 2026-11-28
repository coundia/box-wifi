#!/usr/bin/env bash
# Relance le serveur Box WiFi (arrêt puis démarrage en arrière-plan).
#
# Usage : scripts/restart.sh [--open]
#   --open   ouvre le navigateur une fois le serveur prêt
set -eu
. "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

case "${1:-}" in
  -h | --help) aide "$0"; exit 0 ;;
esac

bash "$SCRIPTS_DIR/stop.sh"
exec bash "$SCRIPTS_DIR/start.sh" "$@"
