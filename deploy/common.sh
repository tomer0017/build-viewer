# Shared by the scripts in this folder. Not run on its own.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -f deploy/deploy.env ] || { echo "deploy/deploy.env is missing: copy deploy/deploy.env.example and fill it in" >&2; exit 1; }
# shellcheck source=/dev/null
source deploy/deploy.env
: "${SERVER:?}" "${DOMAIN:?}" "${SITE_USER:?}"

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
fail() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }

# The Node version of .nvmrc, whatever this terminal happens to use.
NODE_MAJOR="$(tr -dc '0-9.' < .nvmrc | cut -d. -f1)"
if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)" != "$NODE_MAJOR" ]; then
  NEWEST="$(ls -d "$HOME/.nvm/versions/node/v$NODE_MAJOR."* 2>/dev/null | sort -V | tail -1 || true)"
  [ -n "$NEWEST" ] || fail "Node $NODE_MAJOR is needed: nvm install"
  PATH="$NEWEST/bin:$PATH"
fi

# Short on purpose: the address of an SSH socket may not be longer than about 100 characters.
WORK="$(mktemp -d /tmp/buildartlab.XXXXXX)"
# One connection for everything that follows: faster, and one place to retry a network that drops new ones.
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15 -o ControlMaster=auto -o ControlPersist=120 -o "ControlPath=$WORK/ssh-%C")
trap 'for u in root "$SITE_USER"; do "${SSH[@]}" -O exit "$u@$SERVER" 2>/dev/null || true; done; rm -rf "$WORK"' EXIT

connect() {
  local who="$1@$SERVER"
  for try in 1 2 3 4 5 6; do
    "${SSH[@]}" "$who" true 2>/dev/null && return 0
    log "no answer from the server yet (try $try of 6)"; sleep 10
  done
  fail "cannot connect as $1"
}

# Points the site at a release. Replacing the link is one step for the file system: nobody ever gets half of each.
switch_to() {
  "${SSH[@]}" "$SITE_USER@$SERVER" bash -s -- "$DOMAIN" "$1" <<'REMOTE'
set -euo pipefail
cd ~/htdocs/"$1"
[ -f "releases/$2/index.html" ] || { echo "there is no release $2" >&2; exit 1; }
ln -sfn "releases/$2" current.next
mv -T current.next current
REMOTE
}
live_release() { "${SSH[@]}" "$SITE_USER@$SERVER" "basename \"\$(readlink ~/htdocs/$DOMAIN/current 2>/dev/null || true)\""; }
