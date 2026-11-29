#!/usr/bin/env bash
# Compila la landing (landing/, Astro) e carica landing/dist/ su Tophost
# via FTPS (pagine nella cartella principale, stile e caratteri in _astro/,
# foto su Cloudinary).
#
# Credenziali: se invocato tramite `bws run` (vedi .githooks/pre-push),
# FTP_HOST/FTP_USERNAME/FTP_PASSWORD sono già nell'ambiente. Altrimenti,
# fallback al file .ftp-credentials nella root del repo (mai committato,
# vedi .gitignore).
#
# Un fallimento di rete/FTP non fa fallire questo script: un deploy non
# riuscito non deve mai bloccare `git push`. Rilancia questo script a mano
# quando la rete lo consente per completare il deploy.
set -uo pipefail

REPO_ROOT="$(git rev-parse --show-toplevel)"

if [ -z "${FTP_HOST:-}" ] || [ -z "${FTP_USERNAME:-}" ] || [ -z "${FTP_PASSWORD:-}" ]; then
  CRED_FILE="$REPO_ROOT/.ftp-credentials"
  if [ ! -f "$CRED_FILE" ]; then
    echo "FTP deploy: né Bitwarden Secrets Manager né .ftp-credentials sono disponibili, salto il deploy." >&2
    exit 0
  fi
  # shellcheck disable=SC1090
  source "$CRED_FILE"
fi

cd "$REPO_ROOT/landing"
if [ ! -d node_modules ]; then npm ci --no-audit --no-fund >/dev/null 2>&1 || npm install --no-audit --no-fund >/dev/null; fi
if ! npm run build >/dev/null 2>&1; then
  echo "FTP deploy: la build della landing non è riuscita (cd landing && npm run build per vedere l'errore). Niente caricato." >&2
  exit 0
fi
cd dist

CURL_FTP=(curl -sS --connect-timeout 10 --ssl-reqd -k --tlsv1.2 --tls-max 1.2 --user "${FTP_USERNAME}:${FTP_PASSWORD}")
# Note sui parametri:
#  --connect-timeout: se la porta FTP (21) non è raggiungibile fallisce in pochi secondi.
#  TLS 1.2 forzato: questo ProFTPD (Tophost) interrompe con "426 Transfer aborted"
#  i trasferimenti su TLS 1.3 per file oltre poche decine di KB.
#  -k: il certificato del server FTP è un wildcard condiviso (*.th.seeweb.it).

# Si caricano solo i file cambiati dall'ultima pubblicazione riuscita:
# landing/.deploy-cache (non committato) tiene "percorso sha1" di ciò che è
# già sul server. Senza cache si ricarica tutto una volta.
CACHE="$REPO_ROOT/landing/.deploy-cache"
touch "$CACHE"
NEW_CACHE="$(mktemp)"

# Un file per connessione, con una pausa tra l'uno e l'altro: questo
# ProFTPD accetta una sola scrittura per connessione e blocca per un po'
# chi apre troppe connessioni di seguito (con decine di file andava in blocco).
FAILED=0
COUNT=0
while IFS= read -r f; do
  f="${f#./}"
  sum="$(shasum "$f" | cut -d' ' -f1)"
  if grep -qxF "$f $sum" "$CACHE"; then echo "$f $sum" >> "$NEW_CACHE"; continue; fi
  [ "$COUNT" -gt 0 ] && sleep 5
  COUNT=$((COUNT + 1))
  echo "FTP deploy: carico $f"
  if "${CURL_FTP[@]}" --ftp-create-dirs -T "$f" "ftp://${FTP_HOST}/$f"; then
    echo "$f $sum" >> "$NEW_CACHE"
  else
    echo "FTP deploy: upload di $f fallito." >&2
    FAILED=1
  fi
done < <(find . -type f | sort)
mv "$NEW_CACHE" "$CACHE"

# _astro/ contiene file con l'impronta nel nome: quelli che la build non
# produce più sono vecchi e si cancellano dal server.
if [ "$FAILED" = "0" ]; then
  while IFS= read -r old; do
    [ -z "$old" ] && continue
    [ -f "_astro/$old" ] && continue
    sleep 5
    echo "FTP deploy: rimuovo _astro/$old (vecchia versione)"
    "${CURL_FTP[@]}" -o /dev/null -Q "DELE _astro/$old" "ftp://${FTP_HOST}/" || true
  done < <("${CURL_FTP[@]}" --list-only "ftp://${FTP_HOST}/_astro/" 2>/dev/null | tr -d '\r' | grep -v '^\.\{1,2\}$')
fi

if [ "$FAILED" = "1" ]; then
  echo "FTP deploy: alcuni file non sono stati caricati (rete o limiti del server FTP). Il push su git è comunque andato a buon fine: rilancia 'scripts/ftp-deploy-landing.sh' tra qualche minuto." >&2
  exit 0
fi

echo "FTP deploy: landing/dist pubblicata su ${FTP_HOST} ($COUNT file caricati)."
