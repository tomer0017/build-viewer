import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './app.ts';

/**
 * Times real models on this computer. They stay private: PRIVATE_SAMPLES is a
 * folder outside the repository, and the output has sizes and times but no
 * names. PRIVATE_SAMPLES=/some/folder npx playwright test real-models --workers=1
 */
const folder = process.env.PRIVATE_SAMPLES;
const models = folder ? fs.readdirSync(folder).filter((f) => /\.ifc$/i.test(f)).sort() : [];
test.skip(models.length === 0, 'PRIVATE_SAMPLES is not set');
test.describe.configure({ mode: 'serial', timeout: 240_000 });

for (const [i, name] of models.entries()) {
  test(`model ${String.fromCharCode(65 + i)}`, async ({ app, page }) => {
    const report: Record<string, string | number> = { 'size, MB': +(fs.statSync(path.join(folder!, name)).size / 1e6).toFixed(1) };
    const time = async (what: string, work: () => Promise<unknown>) => { const start = Date.now(); await work(); report[`${what}, ms`] = Date.now() - start; };
    const ready = () => expect(page.locator('.model-pane')).toHaveAttribute('data-phase', 'ready', { timeout: 200_000 });

    await app.start();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.open-new').click()]);
    await time('first load', async () => { await chooser.setFiles(path.join(folder!, name)); await ready(); });
    await time('repeat load', async () => { await page.reload(); await ready(); });
    await app.still();

    // A mark from the middle of the model, without printing it.
    const mark = await page.evaluate(() => new Promise<string>((resolve) => {
      const opening = indexedDB.open('buildartlab');
      opening.onsuccess = () => {
        const read = opening.result.transaction('indexes').objectStore('indexes').get(location.pathname.split('/')[2]);
        read.onsuccess = () => {
          const { strings, text, count } = read.result as { strings: string[]; text: Record<string, Uint32Array>; count: number };
          opening.result.close();
          const rows = [...Array(count).keys()].filter((r) => text.asmMark[r] > 0);
          resolve(strings[text.asmMark[rows[rows.length >> 1]]]);
        };
      };
    }));
    await app.tool('search').click();
    await time('typing a number until its results', async () => { await app.panel().getByRole('searchbox').fill(mark); await expect(page.getByTestId('result').first().locator('.mark-tag')).toHaveText(mark); });
    await time('choosing it until its card', async () => { await page.getByTestId('result').first().click(); await expect(app.info()).toBeVisible(); });
    await app.still();
    await app.tool('show-all').click();
    await page.waitForTimeout(1500);

    // Turning the whole model with a finger or a mouse.
    const canvas = (await page.locator('.model-pane canvas').boundingBox())!;
    const [x, y] = [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2];
    await page.evaluate(() => {
      const gaps: number[] = [];
      let last = performance.now();
      const step = (now: number) => { gaps.push(now - last); last = now; if ((globalThis as { gapsWanted?: boolean }).gapsWanted) requestAnimationFrame(step); };
      Object.assign(globalThis, { gapsWanted: true, gaps });
      requestAnimationFrame(step);
    });
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let k = 0; k < 90; k++) { await page.mouse.move(x + Math.sin(k / 14) * 220, y + Math.cos(k / 20) * 60); await page.waitForTimeout(16); }
    await page.mouse.up();
    const gaps = await page.evaluate(() => { const g = globalThis as { gapsWanted?: boolean; gaps?: number[] }; g.gapsWanted = false; return g.gaps!.slice(1); });
    gaps.sort((a, b) => a - b);
    report['turning, frames per second'] = Math.round(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
    report['turning, slowest frame in 20, ms'] = Math.round(gaps[Math.floor(gaps.length * 0.95)]);
    await time('back to the library', async () => { await page.getByRole('link', { name: app.t('top.library') }).click(); await expect(page.getByTestId('card')).toBeVisible(); });
    await time('its picture', () => expect(page.locator('.picture:not(.empty)')).toBeVisible({ timeout: 60_000 }));
    console.log(test.info().project.name, test.info().title, JSON.stringify(report));
  });
}
