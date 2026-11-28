#!/usr/bin/env bash
# Fonctions communes aux scripts de scripts/. Ce fichier est « sourcé » : il ne se lance pas seul.
# Compatible bash 3.2 (celui de macOS).

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
ROOT="$(cd "$SCRIPTS_DIR/.." && pwd -P)"
DATA="$ROOT/data"
PID_FILE="$DATA/serveur.pid"
LOG_FILE="$DATA/serveur.log"

# Port : variable PORT, sinon ligne PORT= du .env, sinon 8686.
# Le .env n'est jamais « sourcé » : il contient le mot de passe de la box.
lire_port() {
  local p="${PORT:-}"
  if [ -z "$p" ] && [ -f "$ROOT/.env" ]; then
    p="$(sed -n -E "s/^PORT=[[:space:]]*[\"']?([0-9]+).*/\\1/p" "$ROOT/.env" | tail -1)"
  fi
  case "$p" in '' | *[!0-9]*) p=8686 ;; esac
  echo "$p"
}
PORT="$(lire_port)"
URL="http://localhost:$PORT"

erreur() { echo "✗ $*" >&2; }

# Affiche l'aide d'un script : le bloc de commentaires qui suit sa première ligne (#!).
aide() { awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$1"; }

chemin_relatif() { echo "${1#"$ROOT"/}"; }

# Node.js : dans le PATH, sinon aux emplacements usuels (un lancement depuis le Finder a un PATH réduit).
trouver_node() {
  local c
  if command -v node >/dev/null 2>&1; then command -v node; return 0; fi
  for c in /opt/homebrew/bin/node /usr/local/bin/node; do
    if [ -x "$c" ]; then echo "$c"; return 0; fi
  done
  return 1
}

# Vrai si le processus $1 est CE serveur : « node server.mjs » lancé depuis le dossier du projet.
# Évite de confondre avec un autre programme qui écouterait sur le même port.
est_notre_serveur() {
  local pid="$1" cmd cwd
  cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
  case "$cmd" in *server.mjs*) ;; *) return 1 ;; esac
  cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)"
  [ "$cwd" = "$ROOT" ]
}

# PID du processus qui écoute sur le port (vide s'il n'y en a pas).
proprietaire_du_port() {
  lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null | head -1 || true
}

# PID de notre serveur : d'abord le fichier PID (vérifié), sinon le processus qui écoute sur le port.
# Ainsi un serveur lancé à la main (npm start, Box WiFi.command) est reconnu aussi.
pid_serveur() {
  local pid=""
  if [ -f "$PID_FILE" ]; then
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && est_notre_serveur "$pid"; then
      echo "$pid"
      return 0
    fi
  fi
  pid="$(proprietaire_du_port)"
  if [ -n "$pid" ] && est_notre_serveur "$pid"; then
    echo "$pid"
    return 0
  fi
  return 1
}

# La page d'accueil répond-elle ? (ne touche pas la box)
serveur_repond() {
  [ "$(curl -s -o /dev/null -m 2 -w '%{http_code}' "$URL/" 2>/dev/null || true)" = "200" ]
}

# Attend l'arrêt du processus $1, au plus $2 × 0,1 s. Vrai s'il s'est arrêté.
attendre_arret() {
  local pid="$1" n="$2" i=0
  while [ "$i" -lt "$n" ]; do
    if ! kill -0 "$pid" 2>/dev/null; then return 0; fi
    sleep 0.1
    i=$((i + 1))
  done
  ! kill -0 "$pid" 2>/dev/null
}

# Durée « ps » ([[jj-]hh:]mm:ss) en français lisible.
duree_lisible() {
  local e="$1" j=0 h=0 m=0 s=0 a b c
  case "$e" in *-*) j="${e%%-*}"; e="${e#*-}" ;; esac
  IFS=: read -r a b c <<<"$e"
  if [ -n "${c:-}" ]; then
    h=$((10#$a)); m=$((10#$b)); s=$((10#$c))
  else
    m=$((10#${a:-0})); s=$((10#${b:-0}))
  fi
  j=$((10#$j))
  if [ "$j" -gt 0 ]; then echo "$j j $h h"
  elif [ "$h" -gt 0 ]; then echo "$h h $m min"
  elif [ "$m" -gt 0 ]; then echo "$m min $s s"
  else echo "$s s"
  fi
}

# Lignes du journal depuis le dernier démarrage (repéré par la ligne « === … démarrage === »).
dernier_demarrage() {
  awk '/^=== / { buf = "" } { buf = buf $0 "\n" } END { printf "%s", buf }' "$LOG_FILE"
}

# Garde le journal sous 1 Mo : l'ancien devient serveur.log.1.
tourner_journal() {
  if [ -f "$LOG_FILE" ] && [ "$(wc -c <"$LOG_FILE")" -gt 1048576 ]; then
    mv -f "$LOG_FILE" "$LOG_FILE.1"
  fi
}

ouvrir_navigateur() {
  if command -v open >/dev/null 2>&1; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
  else echo "Ouvrez $URL dans votre navigateur."
  fi
}
