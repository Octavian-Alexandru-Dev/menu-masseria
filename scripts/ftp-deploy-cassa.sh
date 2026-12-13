#!/usr/bin/env bash
# Pubblica il client della cassa su https://www.masseria-della-piana.it/download/cassa/
# via FTPS, nello stesso spazio Tophost della landing (scripts/ftp-deploy-landing.sh).
#
#   scripts/ftp-deploy-cassa.sh [cassa-vX.Y.Z]     (senza argomento: l'ultimo tag cassa-v*)
#
# Va lanciato da questo Mac: Tophost blocca l'FTP dagli IP dei runner di
# GitHub Actions. Aspetta la build del tag (.github/workflows/desktop-client-release.yml),
# scarica la Release (privata) con gh, controlla versione e sha512 e carica:
#   download/cassa/X.Y.Z/Masseria-Cassa-Setup.exe       installer della versione
#   download/cassa/X.Y.Z/Masseria-Cassa-Setup.exe.blockmap
#   download/cassa/index.html                            pagina di download
#   download/cassa/latest.yml                            per ultimo: da qui i client vedono la versione nuova
# Una cartella per versione: il file in corso di download non viene mai
# sovrascritto e electron-updater trova il blockmap della versione precedente
# (aggiornamento differenziale). Le cartelle vecchie restano: lo spazio è di
# circa 1 GB e ogni versione pesa ~110 MB, cancella a mano le più vecchie.
#
# Credenziali come per la landing: FTP_HOST/FTP_USERNAME/FTP_PASSWORD
# nell'ambiente (bws run), altrimenti .ftp-credentials nella cartella del repo.
set -euo pipefail

REPO="Octavian-Alexandru-Dev/menu-masseria"
REMOTE_DIR="download/cassa"
PUBLIC_URL="https://www.masseria-della-piana.it/${REMOTE_DIR}"
EXE="Masseria-Cassa-Setup.exe"

REPO_ROOT="$(git rev-parse --show-toplevel)"
MAIN_ROOT="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"   # anche da un worktree

if [ -z "${FTP_HOST:-}" ] || [ -z "${FTP_USERNAME:-}" ] || [ -z "${FTP_PASSWORD:-}" ]; then
  for f in "$REPO_ROOT/.ftp-credentials" "$MAIN_ROOT/.ftp-credentials"; do
    # shellcheck disable=SC1090
    if [ -f "$f" ]; then source "$f"; break; fi
  done
fi
if [ -z "${FTP_HOST:-}" ] || [ -z "${FTP_USERNAME:-}" ] || [ -z "${FTP_PASSWORD:-}" ]; then
  echo "cassa: credenziali FTP non trovate (bws run o .ftp-credentials)." >&2
  exit 1
fi

TAG="${1:-$(git -C "$MAIN_ROOT" ls-remote --tags --refs origin 'cassa-v*' | sed 's#.*refs/tags/##' | sort -V | tail -1)}"
VERSION="${TAG#cassa-v}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "cassa: tag non valido: $TAG" >&2; exit 1; }

# 1. La Release esiste? Altrimenti aspetta la build del tag.
if ! gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  RUN_ID="$(gh run list --repo "$REPO" --workflow desktop-client-release.yml --branch "$TAG" --limit 1 --json databaseId -q '.[0].databaseId // empty')"
  [ -n "$RUN_ID" ] || { echo "cassa: nessuna build per $TAG (hai pushato il tag?)" >&2; exit 1; }
  echo "cassa: aspetto la build di $TAG (run $RUN_ID)..."
  gh run watch "$RUN_ID" --repo "$REPO" --exit-status --interval 30 >/dev/null || { echo "cassa: la build di $TAG non è riuscita." >&2; exit 1; }
fi

# 2. Scarica e controlla.
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
gh release download "$TAG" --repo "$REPO" -D "$TMP" -p latest.yml -p "$EXE" -p "$EXE.blockmap"
YML_VERSION="$(sed -n 's/^version: *//p' "$TMP/latest.yml" | head -1)"
[ "$YML_VERSION" = "$VERSION" ] || { echo "cassa: latest.yml dice $YML_VERSION, il tag $VERSION" >&2; exit 1; }
EXPECTED="$(sed -n 's/^sha512: *//p' "$TMP/latest.yml" | head -1)"
ACTUAL="$(openssl dgst -sha512 -binary "$TMP/$EXE" | openssl base64 -A)"
[ "$EXPECTED" = "$ACTUAL" ] || { echo "cassa: sha512 dell'installer diverso da latest.yml" >&2; exit 1; }
SIZE="$(wc -c < "$TMP/$EXE" | tr -d ' ')"

# latest.yml punta alla cartella della versione (stessi byte: sha512 e size invariati).
sed -i.bak -e "s#^\(  - url: \)$EXE\$#\1$VERSION/$EXE#" -e "s#^path: $EXE\$#path: $VERSION/$EXE#" "$TMP/latest.yml"
rm -f "$TMP/latest.yml.bak"
grep -q "^path: $VERSION/$EXE\$" "$TMP/latest.yml" || { echo "cassa: latest.yml inatteso" >&2; cat "$TMP/latest.yml" >&2; exit 1; }

cat > "$TMP/index.html" <<EOF
<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Masseria Cassa</title>
<style>
body{font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 16px;line-height:1.5;color:#1a1a1a;background:#fff}
a.b{display:inline-block;padding:14px 20px;background:#A14A22;color:#fff;border-radius:8px;text-decoration:none;font-weight:600}
</style>
</head>
<body>
<h1>Masseria Cassa</h1>
<p>Client Windows della cassa, versione ${VERSION} (Windows 10/11, 64 bit).</p>
<p><a class="b" href="${VERSION}/${EXE}">Scarica ${EXE}</a></p>
<p>Se il programma è già installato (dalla 1.5.1) non serve: si aggiorna da solo.</p>
</body>
</html>
EOF

# 3. Carica: un file per connessione, TLS 1.2, pause tra un file e l'altro
#    (stessi limiti di ProFTPD/Tophost descritti in ftp-deploy-landing.sh).
CURL_FTP=(curl -sS --connect-timeout 10 --ssl-reqd -k --tlsv1.2 --tls-max 1.2 --user "${FTP_USERNAME}:${FTP_PASSWORD}")
put() { # file-locale percorso-remoto
  local n
  for n in 1 2 3; do
    echo "cassa: carico $2 (tentativo $n)"
    if "${CURL_FTP[@]}" --ftp-create-dirs -T "$1" "ftp://${FTP_HOST}/$2"; then sleep 5; return 0; fi
    sleep 30
  done
  echo "cassa: caricamento di $2 non riuscito." >&2
  return 1
}
put "$TMP/$EXE" "$REMOTE_DIR/$VERSION/$EXE"
put "$TMP/$EXE.blockmap" "$REMOTE_DIR/$VERSION/$EXE.blockmap"

# 4. Prima di annunciare la versione, l'installer deve essere scaricabile e completo.
REMOTE_SIZE="$(curl -sfI "$PUBLIC_URL/$VERSION/$EXE" | tr -d '\r' | awk 'tolower($1)=="content-length:"{print $2}')"
[ "$REMOTE_SIZE" = "$SIZE" ] || { echo "cassa: online l'installer è di ${REMOTE_SIZE:-?} byte invece di $SIZE: latest.yml NON aggiornato." >&2; exit 1; }

put "$TMP/index.html" "$REMOTE_DIR/index.html"
put "$TMP/latest.yml" "$REMOTE_DIR/latest.yml"

curl -sf "$PUBLIC_URL/latest.yml?noCache=$(date +%s)" | grep -q "^version: $VERSION\$" \
  || { echo "cassa: latest.yml online non mostra $VERSION" >&2; exit 1; }
echo "cassa: $VERSION pubblicata su $PUBLIC_URL/"
