# Runs on the server as root, sent there by deploy/provision.sh. It arrives on standard input, so nothing in here may read from there.
set -euo pipefail
DOMAIN="$1" SITE_USER="$2" TEMPLATE="$(base64 -d <<<"$3")" KEY="$4"
CONF="/etc/nginx/sites-enabled/$DOMAIN.conf"
DB=/home/clp/htdocs/app/data/db.sq3
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP="/root/backups/buildartlab-$STAMP"
SITE="/home/$SITE_USER/htdocs/$DOMAIN"
log() { printf '  %s\n' "$*"; }
panel() { runuser -u clp -- sqlite3 "$DB" "$1"; }

# Every other site on this server: its answer and its certificate. Has to be the same when this ends.
neighbours() {
  grep -hoE '^\s*server_name [^;]+' /etc/nginx/sites-enabled/*.conf | awk '{for (i = 2; i <= NF; i++) print $i}' | grep -E '^[a-z0-9.-]+$' | grep -vxF "$DOMAIN" | sort -u | while read -r host; do
    status="$(curl -sk -o /dev/null -m 20 --resolve "$host:443:127.0.0.1" -w '%{http_code}' "https://$host/" || true)"
    print="$(openssl s_client -connect 127.0.0.1:443 -servername "$host" </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256 2>/dev/null | cut -d= -f2 || true)"
    echo "$host $status $print"
  done
}

BEFORE="$(neighbours)"
log "other sites on this server: $(wc -l <<<"$BEFORE")"
install -d -m 700 "$BACKUP"
cp -a /etc/nginx/sites-enabled "$BACKUP/sites-enabled"
# As the panel's own user: files made by root beside its database would lock the panel out.
runuser -u clp -- sqlite3 -readonly "$DB" .dump | gzip > "$BACKUP/panel.sql.gz"
log "backup: $BACKUP"

if [ "$(panel "select count(*) from site where domain_name = '$DOMAIN';")" = 0 ]; then
  # The password is thrown away: the site's user signs in with a key only.
  clpctl site:add:static --domainName="$DOMAIN" --siteUser="$SITE_USER" --siteUserPassword="$(openssl rand -base64 30 | tr -d '/+=')" </dev/null
  log "site created"
fi
[ "$(panel "select user from site where domain_name = '$DOMAIN';")" = "$SITE_USER" ] || { echo "the site belongs to another user" >&2; exit 1; }

install -d -m 700 -o "$SITE_USER" -g "$SITE_USER" "/home/$SITE_USER/.ssh"
KEYS="/home/$SITE_USER/.ssh/authorized_keys"
touch "$KEYS"; chown "$SITE_USER:$SITE_USER" "$KEYS"; chmod 600 "$KEYS"
grep -qF "$KEY" "$KEYS" || echo "$KEY" >> "$KEYS"
runuser -u "$SITE_USER" -- mkdir -p "$SITE/releases"

# The panel's own copy comes first: it writes the configuration again whenever it renews the certificate.
FILE="$(mktemp)"; printf '%s\n' "$TEMPLATE" > "$FILE"; chmod 644 "$FILE"
panel "update site set vhost_template = cast(readfile('$FILE') as text) where domain_name = '$DOMAIN';"
rm -f "$FILE"

render() {
  sed -e "s#{{ssl_certificate_key}}#ssl_certificate_key /etc/nginx/ssl-certificates/$DOMAIN.key;#" -e "s#{{ssl_certificate}}#ssl_certificate /etc/nginx/ssl-certificates/$DOMAIN.crt;#" \
      -e "s#{{nginx_access_log}}#access_log /home/$SITE_USER/logs/nginx/access.log main;#" -e "s#{{nginx_error_log}}#error_log /home/$SITE_USER/logs/nginx/error.log;#" -e "s#{{settings}}##" <<<"$TEMPLATE"
}
apply() {
  render > "$CONF"
  if ! nginx -t 2>"$BACKUP/nginx-test.txt"; then
    cat "$BACKUP/nginx-test.txt" >&2
    if [ -f "$BACKUP/sites-enabled/$DOMAIN.conf" ]; then cp -a "$BACKUP/sites-enabled/$DOMAIN.conf" "$CONF"; else rm -f "$CONF"; fi
    nginx -t && systemctl reload nginx
    echo "the configuration was refused; the previous one is back" >&2
    exit 1
  fi
  systemctl reload nginx
}
apply
log "web server configured"

CERT="/etc/nginx/ssl-certificates/$DOMAIN.crt"
if ! openssl x509 -in "$CERT" -noout -issuer 2>/dev/null | grep -qi "let's encrypt" || ! openssl x509 -in "$CERT" -noout -checkend 2592000 >/dev/null; then
  clpctl lets-encrypt:install:certificate --domainName="$DOMAIN" </dev/null
  # The panel may have written its own version of the file.
  [ "$(render)" = "$(cat "$CONF")" ] || apply
fi
log "certificate: $(openssl x509 -in "$CERT" -noout -issuer -enddate | tr '\n' ' ')"

AFTER="$(neighbours)"
if [ "$BEFORE" = "$AFTER" ]; then log "every other site answers exactly as before"; else echo "ANOTHER SITE CHANGED:" >&2; diff <(echo "$BEFORE") <(echo "$AFTER") >&2; exit 1; fi
