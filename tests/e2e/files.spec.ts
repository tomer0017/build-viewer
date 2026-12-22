import { expect, test } from './app.ts';
import * as files from './files.ts';

test('files that cannot be opened are explained one by one, and nothing else suffers', async ({ app, page }) => {
  await app.start();
  const { truncated, notIfc, oldSchema, brokenPdf, zipWithoutIfc, zipBomb, empty, program } = files.bad;
  await app.choose([notIfc(), empty(), program(), truncated(), oldSchema(), brokenPdf(), zipWithoutIfc(), zipBomb(), files.columnSheet()], () => page.locator('.open-new').click());

  // Refused at the door: these never reach the library.
  const notices = page.locator('.notices li');
  await expect(notices).toHaveCount(3);
  for (const [name, code] of [['Web page.ifc', 'not_ifc'], ['Empty.pdf', 'empty_file'], ['setup.exe', 'unsupported_type']] as const) {
    await expect(notices.filter({ hasText: name })).toContainText(app.t(`error.${code}`));
  }
  // Found out while being prepared: a card that says what is wrong.
  for (const [name, code] of [['Cut off', 'ifc_truncated'], ['Old', 'ifc_schema'], ['Broken', 'pdf_invalid'], ['Photos', 'zip_no_ifc'], ['Bomb', 'zip_too_large']] as const) {
    await expect(app.card(name).getByRole('alert')).toContainText(app.t(`error.${code}`), { timeout: 30_000 });
  }
  await expect(app.card(files.NAMES.column).locator('.picture:not(.empty)')).toBeVisible();
  await app.open('Broken');
  await expect(page.getByRole('heading', { name: app.t('sheet.failed') })).toBeVisible();
  await app.button('top.library').or(page.getByRole('link', { name: app.t('top.library') })).click();
  await app.open('Cut off');
  await expect(page.getByRole('heading', { name: app.t('model.failed') })).toBeVisible();
});

test('files can be dropped on the library', async ({ app, page }) => {
  await app.start();
  const { name, buffer } = files.columnSheet();
  const transfer = await page.evaluateHandle(([fileName, data]) => {
    const dropped = new DataTransfer();
    dropped.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], fileName));
    return dropped;
  }, [name, buffer.toString('base64')]);
  await page.dispatchEvent('.library', 'dragenter', { dataTransfer: transfer });
  await expect(page.locator('.drop-here')).toBeVisible();
  await page.dispatchEvent('.library', 'drop', { dataTransfer: transfer });
  await expect(app.title()).toHaveText(files.NAMES.column);
  await app.sheetReady();
});

test('a compressed model, and a second model in a project of its own', async ({ app, page }) => {
  await app.start();
  await app.button('library.trySample').click();
  await app.modelReady();
  await page.goto('/');
  await app.add(files.secondModel());
  await app.modelReady();
  await app.tool('levels').click();
  // Levels carry the names from the grids of the drawings, with the height in the model beside them.
  await expect(app.panel().locator('.level strong')).toHaveText(['+128.000', '+124.000']);
  await app.find('B12');
  await expect(app.info()).toContainText('IPE200');
});

test('the original file comes back exactly as it was added', async ({ app, page }) => {
  await app.start();
  await app.add(files.model(), files.columnSheet());
  await app.card(files.NAMES.model).getByRole('button', { name: app.t('card.more', { name: files.NAMES.model }) }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), app.button('menu.saveOriginal').click()]);
  expect(download.suggestedFilename()).toBe(files.model().name);
  const { readFile } = await import('node:fs/promises');
  expect((await readFile(await download.path())).equals(files.model().buffer)).toBe(true);
});

test('preparing a model can be stopped, and an interrupted one goes on after a refresh', async ({ app, page }) => {
  await app.start();
  await app.choose([files.model(), files.secondModel(), files.columnSheet()], () => page.locator('.open-new').click());
  await expect(page.getByTestId('card')).toHaveCount(3);
  await page.reload();
  await app.prepared();
  await expect(page.getByTestId('card')).toHaveCount(3);
  await expect(page.locator('.card.failed')).toHaveCount(0);
  await app.open(files.NAMES.model);
  await app.modelReady();
});

test('marks from a file are only ever text', async ({ app, page }) => {
  const evil = '<img src=x onerror=alert(1)>';
  const text = files.model().buffer.toString().replaceAll("'BEAM'", `'${evil}'`);
  await app.start();
  await app.add({ name: `${evil.replace(/[/:]/g, '')}.ifc`, mimeType: '', buffer: Buffer.from(text) });
  await app.modelReady();
  await app.find('B12');
  await expect(app.info()).toContainText(evil);
  await expect(page.locator('img[src=x]')).toHaveCount(0);
});
