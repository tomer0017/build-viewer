/**
 * Asks the live site for everything a browser depends on.
 *
 *   node deploy/verify.mjs https://example.com [commit]
 */
import tls from 'node:tls';
import { HEADERS } from './site.mjs';

const [site, commit] = process.argv.slice(2);
const { host, hostname } = new URL(site);
let failed = 0;
const check = (name, ok, found = '') => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok || found === '' ? '' : `: ${found}`}`); };
async function get(path, options = {}) {
  for (let left = 4; ; left--) {
    try { return await fetch(new URL(path, site), { redirect: 'manual', headers: { 'accept-encoding': 'br, gzip' }, signal: AbortSignal.timeout(20_000), ...options }); }
    catch (error) { if (left === 0) throw error; await new Promise((r) => setTimeout(r, 3000)); }
  }
}
const of = (response, name) => response.headers.get(name) ?? '';
/** nginx has both versions of a file and usually sends the smaller one, but not always. Every browser reads both. */
const compressed = (response) => /^(br|gzip)$/.test(of(response, 'content-encoding'));

const home = await get('/');
const html = await home.text();
check('the page answers', home.status === 200, home.status);
const live = /name="app-revision" content="([^"]+)"/.exec(html)?.[1] ?? 'none';
check(`it is ${commit ? commit.slice(0, 12) : 'a known commit'}`, commit ? live.startsWith(commit) : /^[0-9a-f]{40}$/.test(live), live);
for (const [name, value] of Object.entries(HEADERS)) check(name, of(home, name) === value, of(home, name));
check('the page is always asked for again', of(home, 'cache-control') === 'no-cache', of(home, 'cache-control'));

const script = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
const js = await get(script);
check('scripts: type, compression, caching', /^text\/javascript/.test(of(js, 'content-type')) && compressed(js) && /immutable/.test(of(js, 'cache-control')), [...js.headers].join(' '));
check('scripts keep the security headers', of(js, 'content-security-policy') === HEADERS['Content-Security-Policy']);
const worker = await get('/sw.js');
const precache = await worker.text();
check('the service worker is always asked for again', worker.status === 200 && of(worker, 'cache-control') === 'no-cache' && /^text\/javascript/.test(of(worker, 'content-type')), of(worker, 'cache-control'));
const wasmPath = /vendor\/web-ifc-[^"'`]+\.wasm/.exec(precache)?.[0];
const wasm = await get(`/${wasmPath}`);
const bytes = new Uint8Array(await wasm.arrayBuffer());
check('WebAssembly: type and contents', of(wasm, 'content-type') === 'application/wasm' && WebAssembly.validate(bytes), of(wasm, 'content-type'));
check('WebAssembly is compressed on the way', compressed(wasm), of(wasm, 'content-encoding'));
const module = await get(`/${/assets\/pdf\.worker[^"'`]+\.mjs/.exec(precache)?.[0]}`);
check('module scripts: type', module.status === 200 && /^text\/javascript/.test(of(module, 'content-type')), of(module, 'content-type'));
const manifest = await get('/manifest.webmanifest');
check('the manifest', manifest.status === 200 && /^application\/manifest\+json/.test(of(manifest, 'content-type')), of(manifest, 'content-type'));
check('an address inside the app', (await get('/view/00000000-0000-4000-8000-000000000000')).status === 200);
const missing = await get('/assets/gone.js');
check('a missing file is missing', missing.status === 404 && of(missing, 'cache-control') === 'no-store', `${missing.status} ${of(missing, 'cache-control')}`);
check('no listing of folders, no hidden files', (await get('/assets/')).status === 404 && (await get('/.files.sha256')).status === 404 && (await get('/../releases/')).status === 404);
check('error reports are taken', (await get('/_problem?code=unknown&version=0', { method: 'POST' })).status === 204);
const picture = await get('/social.jpg');
check('the picture for shared links', picture.status === 200 && of(picture, 'content-type') === 'image/jpeg', of(picture, 'content-type'));

const plain = await get(`http://${host}/view/abcdefgh?mode=model&with=1`);
check('http moves to https, address intact', plain.status === 301 && of(plain, 'location') === `https://${host}/view/abcdefgh?mode=model&with=1`, `${plain.status} ${of(plain, 'location')}`);
const certificate = await new Promise((resolve, reject) => { const socket = tls.connect({ host: hostname, port: 443, servername: hostname }, () => { resolve({ ...socket.getPeerCertificate(), trusted: socket.authorized, protocol: socket.getProtocol() }); socket.end(); }); socket.on('error', reject); });
const days = Math.round((new Date(certificate.valid_to) - Date.now()) / 86_400_000);
check(`the certificate is trusted, for ${days} more days (${certificate.protocol})`, certificate.trusted && days > 14);

console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
