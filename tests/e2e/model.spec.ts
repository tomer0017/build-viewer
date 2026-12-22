import type { ModelView } from '../../src/storage/types.ts';
import { expect, test } from './app.ts';
import * as files from './files.ts';

test.beforeEach(async ({ app }) => {
  await app.start();
  await app.add(files.model());
  await app.modelReady();
});

test('a tap selects a piece, a drag only turns the model', async ({ app, page }) => {
  await app.find('K3');
  await app.button('action.isolate', app.info()).click();
  await app.still();
  const at = await app.anchor();
  await app.button('info.close', app.info()).click();
  await expect(app.info()).toHaveCount(0);

  const before = (await app.saved<ModelView>()).camera!;
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(at.x + i * 9, at.y + i * 2);
  await page.mouse.up();
  await expect(app.info()).toHaveCount(0);
  const turned = (await app.saved<ModelView>()).camera!;
  expect(Math.hypot(...turned.position.map((v, i) => v - before.position[i]))).toBeGreaterThan(0.5);

  await app.find('K3');
  await app.still();
  const again = await app.anchor();
  await app.button('info.close', app.info()).click();
  await app.touch(again);
  await expect(app.info().locator('.mark-tag').first()).toHaveText('K3');
});

test('search finds a number however it is typed, and tells equal pieces apart', async ({ app, page }) => {
  await app.tool('search').click();
  const box = app.panel().getByRole('searchbox');
  const first = page.getByTestId('result').first();
  for (const typed of ['b12', 'B-12', 'b 12', 'В12']) {
    await box.fill(typed);
    await expect(first.locator('.mark-tag')).toHaveText('B12');
  }
  await box.fill('zzz');
  await expect(app.panel()).toContainText(app.t('search.nothing'));
  await box.fill('K2');
  await first.click();
  // Where the list and the card don't fit together, the list makes way.
  if (await app.panel().isVisible()) await expect(app.panel().locator('.place')).toHaveCount(4);
  await expect(app.info()).toContainText(app.t('info.twin', { at: '1', total: '4' }));
  await expect(app.info()).toContainText('2/A');
  await app.button('info.nextTwin', app.info()).click();
  await expect(app.info()).toContainText(app.t('info.twin', { at: '2', total: '4' }));
  await expect(app.info()).toContainText('2/C');
  await app.button('info.previousTwin', app.info()).click();
  await expect(app.info()).toContainText('2/A');
});

test('the card gives the numbers of the piece, and never invents one', async ({ app, page }) => {
  await app.find('B12');
  const marks = app.info().locator('.plates .mark-tag');
  await expect(marks).toHaveText(['B12', 'B12-1']);
  for (const value of ['IPE200', '5,730 mm', '+8.005', '2-3/B']) await expect(app.info()).toContainText(value);
  await app.button('info.onePart', app.info()).click();
  await expect(page.locator('.piece-tag .mark-tag')).toHaveText('B12-1');
  await app.button('info.more', app.info()).click();
  // The original data, with the names the file uses.
  await expect(page.getByTestId('details')).toContainText('GlobalId');
  await expect(page.getByTestId('details')).toContainText('IFCBEAM');
});

test('isolate, hide, fade, undo and show all', async ({ app, page }) => {
  await app.find('B12');
  const chips = page.getByTestId('filters');
  await app.button('action.isolate', app.info()).click();
  await expect(chips).toContainText(app.t('filter.isolated'));
  await app.button('action.unisolate', app.info()).click();
  await expect(chips).toHaveCount(0);
  await app.button('action.hide', app.info()).click();
  await expect(app.info()).toHaveCount(0);
  await expect(chips).toContainText(app.t('filter.hidden'));
  await app.button('common.undo', app.toast()).click();
  await expect(chips).toHaveCount(0);
  await expect(app.info()).toBeVisible();
  await app.button('action.hide', app.info()).click();
  await app.tool('show-all').click();
  await expect(chips).toHaveCount(0);
  // Going to a hidden piece brings it back, and says so.
  await app.find('B12');
  await app.button('action.hide', app.info()).click();
  await app.find('B12');
  await expect(app.toast()).toContainText(app.t('done.broughtBack'));
});

test('levels, axes and kinds', async ({ app, page }) => {
  // B1 is on the lower level: looking at the upper one lets go of it.
  await app.find('B1');
  await app.tool('levels').click();
  const panel = app.panel();
  await expect(panel.locator('.level strong')).toHaveText(['+8.000', '+4.000']);
  await panel.getByRole('button', { name: '+8.000' }).click();
  await expect(page.getByTestId('filters')).toContainText('+8.000');
  await expect(page.getByTestId('piece-tag')).toHaveCount(0);
  await panel.locator('.axes').first().getByRole('button', { name: '2' }).click();
  await expect(page.getByTestId('filters').getByRole('button')).toHaveCount(2);
  await panel.getByRole('checkbox', { name: app.t('role.railing') }).uncheck();
  await expect(page.getByTestId('filters').getByRole('button')).toHaveCount(3);
  await page.getByTestId('filters').getByRole('button').first().click();
  await expect(page.getByTestId('filters').getByRole('button')).toHaveCount(2);
  await app.tool('show-all').click();
  await expect(page.getByTestId('filters')).toHaveCount(0);
});

test('sections in every direction', async ({ app, page }) => {
  await app.find('B12');
  await app.tool('section').click();
  const panel = app.panel();
  const cut = panel.locator('.section-axis').first();
  await cut.getByRole('checkbox').check();
  // Starts at the chosen piece, at its height in the model.
  await expect(cut.locator('output')).toContainText('+7.900');
  await cut.getByRole('button', { name: app.t('section.forward', { name: app.t('section.y') }) }).click();
  await expect(cut.locator('output')).toContainText('+8.000');
  await panel.locator('.section-axis').nth(1).getByRole('checkbox').check();
  await expect(page.getByTestId('filters')).toContainText(app.t('filter.section'));
  expect((await app.saved<ModelView>()).sections.map((s) => s.axis).sort()).toEqual(['x', 'y']);
  await app.button('section.clear', panel).click();
  await expect(page.getByTestId('filters')).toHaveCount(0);
});

test('measuring along a beam', async ({ app, page }) => {
  await app.find('B12');
  await app.button('action.isolate', app.info()).click();
  await app.tool('view').click();
  await app.button('view.top', app.panel()).click();
  await app.button('view.orthographic', app.panel()).click();
  await app.button('view.fitSelected', app.panel()).click();
  await app.still();
  // From above, this beam runs across the screen. The tag is tied to its middle.
  const middle = await app.anchor();
  await app.tool('measure').click();
  await app.touch(middle);
  await expect(app.panel()).toContainText(app.t('measure.second'));
  await app.touch({ x: middle.x + 60, y: middle.y });
  const result = page.getByTestId('measure-result');
  await expect(result).toContainText(app.t('measure.horizontal'));
  const measured = Number((await result.locator('.measured').innerText()).replace(/[^\d.]/g, ''));
  expect(measured).toBeGreaterThan(100);
  expect(measured).toBeLessThan(3000);
  await app.button('measure.again', app.panel()).click();
  await expect(app.panel()).toContainText(app.t('measure.first'));
  // Beside the beam there is nothing to measure. (Below it: above it, on a phone, is the button that ends "only this piece".)
  await app.touch({ x: middle.x, y: middle.y + 90 });
  await expect(app.toast()).toContainText(app.t('measure.missed'));
});

test('standing views, parallel view and quick view', async ({ app, page }) => {
  await app.tool('view').click();
  for (const view of ['view.top', 'view.front', 'view.side', 'view.3d'] as const) { await app.button(view, app.panel()).click(); await app.still(); }
  await app.button('view.top', app.panel()).click();
  await app.button('view.orthographic', app.panel()).click();
  const { camera } = await app.saved<ModelView>();
  expect(camera!.orthographic).toBe(true);
  expect(camera!.position[1] - camera!.target[1]).toBeGreaterThan(5);
  // Only the projection changes now, and that is remembered too.
  await app.button('view.perspective', app.panel()).click();
  expect((await app.saved<ModelView>()).camera!.orthographic).toBe(false);
  await app.button('view.quick', app.panel()).click();
  await expect(page.getByTestId('filters')).toContainText(app.t('filter.quick'));
  await app.button('view.full', app.panel()).click();
  await expect(page.getByTestId('filters')).toHaveCount(0);
});

test('a refresh in the middle of work brings everything back', async ({ app, page }) => {
  await app.find('K3');
  await app.tool('section').click();
  await app.panel().locator('.section-axis').nth(2).getByRole('checkbox').check();
  await app.button('common.close', app.panel()).click();
  await app.still();
  const before = await app.saved<ModelView>();
  await page.reload();
  await app.modelReady();
  await expect(app.info().locator('.mark-tag').first()).toHaveText('K3');
  await expect(page.getByTestId('filters')).toContainText(app.t('filter.section'));
  const after = await app.saved<ModelView>();
  expect(after.sections).toEqual(before.sections);
  after.camera!.position.forEach((v, i) => expect(v).toBeCloseTo(before.camera!.position[i], 1));
});
