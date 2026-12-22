import type { ModelView, SheetView } from '../../src/storage/types.ts';
import { expect, test } from './app.ts';
import * as files from './files.ts';

test.beforeEach(async ({ app }) => {
  await app.start();
  await app.add(files.model(), files.beamSheet(), files.beamOld(), files.columnSheet(), files.notesSheet(), files.dwg());
});

const besides = (width: number, height: number) => (width > height ? height >= 560 : height >= 900);

test('from a beam to its drawing, and back', async ({ app, page, viewport }) => {
  await app.open(files.NAMES.model);
  await app.modelReady();
  await app.find('B12');
  const link = page.getByTestId('sheet-link').first();
  // The newest revision is offered, and it is clear that only the name matched.
  await expect(link).toContainText(files.NAMES.beam);
  await expect(link).toContainText(app.t('sheets.likely'));
  await app.button('sheets.open', link).click();
  await app.sheetReady();
  const strip = page.getByTestId('strip-link');
  await expect(strip).toContainText('B12');
  await expect(page.locator('.model-pane')).toBeVisible({ visible: besides(viewport!.width, viewport!.height) });
  await app.button('sheets.yes', strip).click();
  await expect(strip).toContainText(app.t('strip.confirmed'));
  await app.button('sheets.remove', strip).click();
  await expect(strip).toContainText(app.t('strip.likely'));
  await app.button('common.undo', app.toast()).click();
  await expect(strip).toContainText(app.t('strip.confirmed'));
  await app.button('strip.show', strip).click();
  await expect(app.info().locator('.mark-tag').first()).toHaveText('B12');
  await page.reload();
  await app.modelReady();
  await app.mode('model').click();
  await expect(page.getByTestId('sheet-link').first()).toContainText(app.t('sheets.confirmed'));
});

test('switching between model, both and drawing loses nothing', async ({ app }) => {
  await app.open(files.NAMES.model);
  await app.modelReady();
  await app.find('B12');
  await app.button('action.hide', app.info()).click();
  await app.find('K3');
  await app.button('common.undo', app.toast()).or(app.info()).first().waitFor();
  const before = await app.saved<ModelView>();
  await app.mode('sheet').click();
  await app.sheetReady();
  await app.button('sheet.closer').click();
  await app.mode('split').click();
  await app.still();
  await app.mode('model').click();
  await app.still();
  const after = await app.saved<ModelView>();
  expect({ selected: after.selected, visibility: after.visibility, sections: after.sections }).toEqual({ selected: before.selected, visibility: before.visibility, sections: before.sections });
  after.camera!.position.forEach((v, i) => expect(v).toBeCloseTo(before.camera!.position[i], 1));
});

test('the next page and the next document are different things', async ({ app, page }) => {
  await app.open(files.NAMES.beam);
  await app.sheetReady();
  const pages = page.getByRole('navigation', { name: app.t('sheet.pages') });
  await expect(pages).toContainText(app.t('sheet.page', { page: '1', pages: '3' }));
  await app.button('sheet.nextPage', pages).click();
  await app.button('sheet.nextPage', pages).click();
  await expect(pages).toContainText(app.t('sheet.page', { page: '3', pages: '3' }));
  await expect(app.button('sheet.nextPage', pages)).toBeDisabled();
  await expect(app.title()).toHaveText(files.NAMES.beam);
  await app.button('sheet.closer').click();
  const before = await app.saved<SheetView>();
  expect(before).toMatchObject({ page: 3 });

  await app.button('top.next').click();
  await expect(app.title()).not.toHaveText(files.NAMES.beam);
  await app.button('top.previous').click();
  await expect(app.title()).toHaveText(files.NAMES.beam);
  await expect(pages).toContainText(app.t('sheet.page', { page: '3', pages: '3' }));
  const after = await app.saved<SheetView>();
  expect(after.page).toBe(3);
  expect(after.zoom).toBeCloseTo(before.zoom, 1);
});

test('the order of the documents is up to the person', async ({ app, page }) => {
  await app.open(files.NAMES.model);
  await page.getByTestId('document-title').click();
  const list = page.getByRole('dialog');
  await app.button('picker.order', list).click();
  await list.getByRole('button', { name: app.t('picker.down', { name: files.NAMES.model }) }).click();
  await expect(list.locator('.document-row strong').nth(1)).toHaveText(files.NAMES.model);
  await app.button('common.close', list).click();
  await expect(app.button('top.previous')).toBeEnabled();
  await page.reload();
  await expect(app.button('top.previous')).toBeEnabled();
});

test('a person links a drawing whose name says nothing', async ({ app, page }) => {
  await app.open(files.NAMES.model);
  await app.modelReady();
  await app.find('B11');
  await expect(page.getByTestId('sheet-link')).toHaveCount(0);
  await app.button('sheets.link', app.info()).click();
  await page.getByRole('dialog').getByRole('button', { name: files.NAMES.notes }).click();
  await app.sheetReady();
  await expect(page.getByTestId('strip-link')).toContainText('B11');
  await expect(page.getByTestId('strip-link')).toContainText(app.t('strip.confirmed'));
  await app.mode('model').click();
  await expect(page.getByTestId('sheet-link')).toContainText(files.NAMES.notes);
});

test('an old revision warns about the newer one', async ({ app, page }) => {
  await app.open(files.NAMES.beamOld);
  await app.sheetReady();
  await expect(page.locator('.strip-note.warning')).toContainText('R01');
  await app.button('top.next').click();
  await expect(app.title()).toHaveText(files.NAMES.beam);
  await expect(page.locator('.strip-note.warning')).toHaveCount(0);
});

test('a DWG says plainly that it needs a PDF, and shows the one that is chosen', async ({ app, page }) => {
  await app.open(files.NAMES.dwg);
  await expect(page.getByRole('heading', { name: app.t('dwg.title') })).toBeVisible();
  await app.button('dwg.choose').click();
  await page.getByRole('dialog').getByRole('button', { name: files.NAMES.notes }).click();
  await app.sheetReady();
  await expect(page.locator('.strip-note').first()).toContainText(app.t('dwg.showingChosen'));
  await page.reload();
  await app.sheetReady();
});

test('the split can be moved, and either half can fill the screen', async ({ app, page }) => {
  await app.open(files.NAMES.beam);
  await app.sheetReady();
  await app.mode('split').click();
  await app.modelReady();
  const bar = page.getByRole('separator');
  const size = async () => { const box = (await page.locator('.model-pane').boundingBox())!; return box.width * box.height; };
  const before = await size();
  const at = (await bar.boundingBox())!;
  const vertical = at.height > at.width;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + (vertical ? 120 : 0), at.y + at.height / 2 + (vertical ? 0 : 120), { steps: 5 });
  await page.mouse.up();
  expect(Math.abs((await size()) - before)).toBeGreaterThan(before * 0.1);
  await app.button('split.onlySheet').click();
  await expect(page.locator('.model-pane')).toBeHidden();
  await app.mode('split').click();
  await app.button('split.onlyModel').click();
  await expect(page.locator('.sheet-pane')).toBeHidden();
});
