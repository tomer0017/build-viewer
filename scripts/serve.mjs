// Serves dist/ the way production does: same headers, same caching, same handling of addresses. For tests and for a last look before a deployment.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { APP_PATHS, CACHING, HEADERS, TYPES } from '../deploy/site.mjs';

const dist = path.resolve(process.env.DIST ?? path.join(import.meta.dirname, '..', 'dist'));
const port = Number(process.env.PORT ?? 4183);
// Over plain http on localhost these two would break the page or do nothing.
const headers = { ...HEADERS, 'Content-Security-Policy': HEADERS['Content-Security-Policy'].replace('; upgrade-insecure-requests', '') };
delete headers['Strict-Transport-Security'];

http.createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (pathname === '/_problem') { response.writeHead(204, headers).end(); return; }
  if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405, headers).end(); return; }
  let status = 200;
  let file = path.join(dist, path.normalize(decodeURIComponent(pathname)));
  if (pathname === '/' || APP_PATHS.some((p) => pathname.startsWith(p))) file = path.join(dist, 'index.html');
  if (!file.startsWith(dist) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) { status = 404; file = path.join(dist, 'index.html'); }
  const encoding = /\bbr\b/.test(request.headers['accept-encoding'] ?? '') && fs.existsSync(`${file}.br`) ? 'br' : null;
  response.writeHead(status, {
    ...headers,
    'Content-Type': TYPES[path.extname(file).slice(1)] ?? 'application/octet-stream',
    'Cache-Control': status === 404 ? 'no-store' : CACHING.find((c) => pathname.startsWith(c.path)).value,
    ...(encoding ? { 'Content-Encoding': encoding, Vary: 'Accept-Encoding' } : {}),
  });
  if (request.method === 'HEAD') response.end(); else fs.createReadStream(encoding ? `${file}.br` : file).pipe(response);
}).listen(port, () => console.log(`http://localhost:${port}`));
