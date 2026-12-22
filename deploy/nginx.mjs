/**
 * Writes the nginx configuration of the site, from the one description in
 * deploy/site.mjs. The output is a CloudPanel template: the panel fills in the
 * {{...}} parts, and keeps using it when it renews the certificate.
 *
 *   node deploy/nginx.mjs <domain> <site user>
 */
import { APP_PATHS, CACHING, HEADERS, TYPES } from './site.mjs';

const [domain, user] = process.argv.slice(2);
if (!/^[a-z0-9.-]+$/.test(domain ?? '') || !/^[a-z][a-z0-9-]+$/.test(user ?? '')) { console.error('usage: node deploy/nginx.mjs <domain> <site user>'); process.exit(1); }
const site = `/home/${user}/htdocs/${domain}`;

const quoted = (value) => { if (/["$\\]/.test(value)) throw new Error(`cannot be written in nginx: ${value}`); return `"${value}"`; };
/** nginx drops inherited headers as soon as a location has one of its own, so every location carries all of them. */
const headers = (cache) => Object.entries({ ...HEADERS, 'Cache-Control': cache }).map(([name, value]) => `    add_header ${name} ${quoted(value)} always;`).join('\n');
const location = (match, files, cache) => `  location ${match} {\n    try_files ${files} =404;\n${headers(cache)}\n  }`;
const cacheOf = (path) => CACHING.find((c) => path.startsWith(c.path)).value;

const byType = new Map();
const withCharset = new Set();
for (const [extension, full] of Object.entries(TYPES)) {
  const [type, charset] = full.split(';');
  byType.set(type, [...(byType.get(type) ?? []), extension]);
  if (charset && type !== 'text/html') withCharset.add(type);
}

console.log(`# BuildArtLab. Made by deploy/nginx.mjs: change deploy/site.mjs and run deploy/provision.sh, not this file.
log_format ${user}_problem '$time_iso8601 $arg_code $arg_version';
limit_req_zone $binary_remote_addr zone=${user}_problem:1m rate=30r/m;

server {
  listen 80;
  listen [::]:80;
  listen 443 quic;
  listen 443 ssl;
  listen [::]:443 quic;
  listen [::]:443 ssl;
  http2 on;
  http3 off;

  {{ssl_certificate_key}}
  {{ssl_certificate}}

  server_name ${domain};
  root ${site}/current;

  {{nginx_access_log}}
  {{nginx_error_log}}

  if ($scheme != "https") {
    rewrite ^ https://$host$request_uri? permanent;
  }

  # Certificate renewal writes here, outside the releases.
  location ^~ /.well-known/ {
    root ${site};
    auth_basic off;
    allow all;
  }

  {{settings}}

  include /etc/nginx/global_settings;

  # The server's own list has no wasm, mjs or webmanifest, and a browser refuses a parser served as anything but application/wasm.
  types {
${[...byType].map(([type, extensions]) => `    ${type} ${extensions.join(' ')};`).join('\n')}
  }
  charset utf-8;
  charset_types ${[...withCharset].join(' ')};
  gzip_static on;
  brotli_static on;

  # The app says that something failed: a code from a fixed list and a version. One line each, without addresses.
  location = /_problem {
    access_log off;
    limit_req zone=${user}_problem burst=20 nodelay;
    if ($args ~ "^code=[a-z_]+&version=[0-9.]+$") {
      access_log /home/${user}/logs/nginx/problems.log ${user}_problem;
      return 204;
    }
    return 204;
  }

${location('= /', '/index.html', cacheOf('/'))}
${APP_PATHS.map((path) => location(`^~ ${path}`, '/index.html', cacheOf('/'))).join('\n')}
${CACHING.map(({ path, value }) => location(path === '/' ? '/' : `^~ ${path}`, '$uri', value)).join('\n')}

  # A part of an older version that is gone must be missing, not an HTML page with status 200.
  error_page 404 @missing;
${location('@missing', '/index.html', 'no-store')}
}`);
