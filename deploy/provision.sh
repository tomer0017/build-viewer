#!/usr/bin/env bash
# Sets up the site on the server: a CloudPanel site with a user of its own, the
# web server configuration, and a certificate. Safe to run again. It changes
# this site only, backs up first, and compares every other site before and after.
#
#   deploy/provision.sh          needs root on the server, by SSH key
source "$(dirname "$0")/common.sh"
KEY="${DEPLOY_KEY:-$HOME/.ssh/id_ed25519.pub}"
[ -f "$KEY" ] || fail "no public key at $KEY"

node deploy/nginx.mjs "$DOMAIN" "$SITE_USER" > "$WORK/template.conf"
connect root
"${SSH[@]}" "root@$SERVER" "bash -s -- '$DOMAIN' '$SITE_USER' '$(base64 < "$WORK/template.conf" | tr -d '\n')' '$(awk '{print $1, $2}' "$KEY")'" < deploy/provision-server.sh
