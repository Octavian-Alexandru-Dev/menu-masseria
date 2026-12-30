#!/usr/bin/env bash
# Test e app su un altro computer (Windows con WSL2, raggiunto con Tailscale):
# il codice si scrive qui, là se ne porta una copia e la si esegue.
#
#   export MDP_REMOTE=utenteWindows@nome-pc   MDP_REMOTE_DIR=/home/utenteLinux/menu
#   bash scripts/remote.sh test               tutta la suite
#   bash scripts/remote.sh test till-sala     solo queste spec
#   bash scripts/remote.sh app                app + emulatore là, aperti qui su http://localhost:5173
set -euo pipefail
: "${MDP_REMOTE:?imposta MDP_REMOTE=utente@nome-pc}"
: "${MDP_REMOTE_DIR:?imposta MDP_REMOTE_DIR=/home/utente/cartella}"
DISTRO="${MDP_REMOTE_DISTRO:-Ubuntu}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CMD="${1:-test}"; shift || true

for arg in "$@"; do
  [[ "$arg" =~ ^[A-Za-z0-9_./:=-]+$ ]] || { echo "Argomento non ammesso: $arg" >&2; exit 2; }
done

remote() { ssh -t "${SSH_OPTS[@]}" "$MDP_REMOTE" "wsl.exe -d $DISTRO --cd $MDP_REMOTE_DIR --exec bash -lc \"$1\""; }
SSH_OPTS=(-o ServerAliveInterval=30)

ssh "$MDP_REMOTE" "wsl.exe -d $DISTRO -- mkdir -p $MDP_REMOTE_DIR"
# Solo il codice: niente dipendenze (si installano là), niente credenziali.
rsync -az --delete --rsync-path="wsl.exe -d $DISTRO rsync" \
  --exclude node_modules --exclude .git --exclude dist --exclude .e2e-dist --exclude test-results \
  --exclude '.env' --exclude '.env.*' --exclude '.bws-token*' --exclude '.ftp-credentials*' --exclude '*serviceAccount*.json' \
  "$ROOT/" "$MDP_REMOTE:$MDP_REMOTE_DIR/"

# npm ci solo quando cambiano le dipendenze.
INSTALL="cmp -s package-lock.json node_modules/.lock-copy || { npm ci && cp package-lock.json node_modules/.lock-copy; }"

case "$CMD" in
  test)
    FILES=""
    for spec in "$@"; do FILES="$FILES tests/${spec%.spec.js}.spec.js"; done
    remote "$INSTALL && npx playwright test$FILES"
    ;;
  app)
    SSH_OPTS+=(-L 5173:localhost:5173 -L 8080:localhost:8080 -L 9099:localhost:9099)
    remote "$INSTALL && npm run dev:local -- --port 5173 --strictPort"
    ;;
  *) echo "Comando sconosciuto: $CMD (test | app)" >&2; exit 2 ;;
esac
