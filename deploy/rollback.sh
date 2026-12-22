#!/usr/bin/env bash
# Puts an earlier release back. Takes a second: nothing is built or uploaded.
#
#   deploy/rollback.sh             shows the releases on the server
#   deploy/rollback.sh <release>   switches to one of them
source "$(dirname "$0")/common.sh"
connect "$SITE_USER"
LIVE="$(live_release)"
if [ $# -eq 0 ]; then
  "${SSH[@]}" "$SITE_USER@$SERVER" "ls -1t ~/htdocs/$DOMAIN/releases" | while read -r release; do
    printf '%s %s  %s\n' "$([ "$release" = "$LIVE" ] && echo 'live  ' || echo '      ')" "$release" "$(git log -1 --format='%cs %s' "$release" 2>/dev/null || true)"
  done
  exit 0
fi
switch_to "$1"
log "live: $1 (before: $LIVE)"
node deploy/verify.mjs "https://$DOMAIN" "$1"
