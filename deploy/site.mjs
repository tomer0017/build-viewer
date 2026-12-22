/**
 * How the site is served: one description, used by the nginx configuration
 * (deploy/nginx.mjs) and by the local server the tests run against
 * (scripts/serve.mjs). What the tests saw is what production sends.
 */

/** "connect-src 'self'" is the promise to the user in one line: the browser itself refuses to send a plan anywhere else. */
export const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

export const HEADERS = {
  'Content-Security-Policy': CSP,
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'accelerometer=(), autoplay=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), usb=(), screen-wake-lock=(self), fullscreen=(self)',
};

const FOREVER = 'public, max-age=31536000, immutable';
/** First match wins. Files with a hash or a version in their address never change. */
export const CACHING = [
  { path: '/assets/', value: FOREVER },
  { path: '/vendor/', value: FOREVER },
  { path: '/icons/', value: 'public, max-age=86400' },
  { path: '/', value: 'no-cache' },
];

/** Addresses that belong to the app itself and are answered with its page. */
export const APP_PATHS = ['/view/'];

export const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json',
  webmanifest: 'application/manifest+json', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', jpg: 'image/jpeg', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf',
  pdf: 'application/pdf', txt: 'text/plain; charset=utf-8', icc: 'application/vnd.iccprofile', pfb: 'application/octet-stream', bcmap: 'application/octet-stream', ifczip: 'application/octet-stream',
};
