import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from './app.ts';
import * as files from './files.ts';

test.skip(Boolean(process.env.BASE_URL), 'these tests stop and change their own server');

const controlled = () => navigator.serviceWorker.ready.then(async (registration) => {
  while (registration.active?.state !== 'activated') await new Promise((r) => setTimeout(r, 50));
  return registration.active.state;
});
const freePort = () => new Promise<number>((resolve) => { const s = net.createServer().listen(0, () => { const { port } = s.address() as net.AddressInfo; s.close(() => resolve(port)); }); });

/** A server of the test's own, that can be switched off or given a new version. */
async function serve(dist: string): Promise<{ home: string; server: ChildProcess }> {
  const port = await freePort();
  const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, DIST: dist, PORT: String(port) }, stdio: 'pipe' });
  await new Promise((resolve) => server.stdout!.once('data', resolve));
  return { home: `http://localhost:${port}/`, server };
}
const stop = (server: ChildProcess) => new Promise<void>((resolve) => { if (server.exitCode !== null || server.signalCode !== null) return resolve(); server.once('exit', () => resolve()); server.kill(); });

test('after the first visit everything works without a connection, even adding new plans', async ({ app, page }) => {
  test.info().annotations.push({ type: 'expected-problem', description: 'Failed to load resource|sw\\.js|Service ?Worker' });
  const { home, server } = await serve(path.resolve('dist'));
  try {
    await page.goto(home);
    expect(await page.evaluate(controlled)).toBe('activated');
    await app.add(files.model(), files.beamSheet());
    await stop(server);
    await expect(page.request.get(home, { timeout: 2000 })).rejects.toThrow();
    await page.reload();
    await expect(page.getByTestId('card')).toHaveCount(2);

    // What was saved opens.
    await app.open(files.NAMES.model);
    await app.modelReady();
    await app.find('B12');
    await app.mode('sheet').click();
    await app.sheetReady();
    await page.reload();
    await app.sheetReady();

    // New files are read here too: the converter itself is on the device.
    await page.getByRole('link', { name: app.t('top.library') }).click();
    await app.add(files.secondModel(), files.columnSheet());
    await app.open('Hall 7 mezzanine');
    await app.modelReady();
    await app.find('K1');
  } finally { await stop(server); }
});

test('a new version waits to be asked, and keeps every plan', async ({ app, page }) => {
  const dist = await fs.mkdtemp(path.join(os.tmpdir(), 'buildartlab-version-'));
  await fs.cp('dist', dist, { recursive: true });
  const { home, server } = await serve(dist);
  try {
    await page.goto(home);
    await page.evaluate(controlled);
    // From the second visit on, the app comes from the device.
    await page.reload();
    await app.add(files.columnSheet(), files.notesSheet());

    // The next version: another revision, and a service worker that knows about it.
    const revision = page.locator('meta[name=app-revision]');
    const before = await revision.getAttribute('content');
    for (const name of ['index.html', 'sw.js']) for (const extra of ['.br', '.gz']) await fs.rm(path.join(dist, name + extra), { force: true });
    await fs.writeFile(path.join(dist, 'index.html'), (await fs.readFile(path.join(dist, 'index.html'), 'utf8')).replace(`content="${before}"`, 'content="next-version"'));
    const worker = await fs.readFile(path.join(dist, 'sw.js'), 'utf8');
    const entry = /\{[^{}]*url["']?:\s*["'`]index\.html["'`][^{}]*\}/.exec(worker)![0];
    const changed = worker.replace(entry, entry.replace(/[0-9a-f]{32}/, '1'.repeat(32)));
    expect(changed).not.toBe(worker);
    await fs.writeFile(path.join(dist, 'sw.js'), changed);

    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r!.update()));
    await expect(page.getByText(app.t('pwa.update'))).toBeVisible();
    await expect(revision).toHaveAttribute('content', before!);
    await app.button('pwa.updateNow').click();
    await expect(revision).toHaveAttribute('content', 'next-version');
    await expect(page.getByTestId('card')).toHaveCount(2);
    await app.open(files.NAMES.column);
    await app.sheetReady();
  } finally {
    await stop(server);
    await fs.rm(dist, { recursive: true, force: true });
  }
});
