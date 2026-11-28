#!/usr/bin/env bash
# Ouvre le tableau de bord dans le navigateur, en lançant le serveur au besoin.
#
# Usage : scripts/open.sh
set -eu
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
. "$DIR/_common.sh"

case "${1:-}" in
  -h | --help) aide "$0"; exit 0 ;;
esac

if ! pid_serveur >/dev/null; then
  bash "$DIR/start.sh"
fi
ouvrir_navigateur
