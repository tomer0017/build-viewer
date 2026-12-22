import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { ModelView } from '../../src/storage/types.ts';
import { expect, test } from './app.ts';
import * as files from './files.ts';

async function flaws(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).slice(0, 4).join(' | ')}`);
}
/** Buttons a gloved finger has to hit. */
const small = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, a.button, input:not([type=checkbox])')]
  .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert]') && (r.height < 47.5 || r.width < 47.5); })
  .map((e) => `${e.className} "${e.textContent?.trim()}" ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('every screen passes the accessibility rules, in every language', async ({ app, page }) => {
  const check = async (where: string) => {
    expect.soft(await flaws(page), where).toEqual([]);
    expect.soft(await small(page), `small buttons, ${where}`).toEqual([]);
    expect.soft(await sideways(page), `sideways scrolling, ${where}`).toBeLessThanOrEqual(0);
  };
  await app.start();
  await check('first visit');
  await app.add(files.model(), files.beamSheet(), files.beamOld(), files.dwg());
  for (const language of ['English', 'Русский', 'עברית']) { await page.locator('.languages').getByRole('button', { name: language }).click(); await check(`library ${language}`); }
  await page.locator('.languages button[lang=' + (await page.evaluate(() => navigator.language.slice(0, 2))) + ']').click();
  await app.card(files.NAMES.beam).getByRole('button', { name: app.t('card.more', { name: files.NAMES.beam }) }).click();
  await check('plan menu');
  await app.button('common.close', page.getByRole('dialog')).click();
  await app.open(files.NAMES.model);
  await app.modelReady();
  await check('model');
  for (const tool of ['search', 'levels', 'view', 'section', 'measure']) { await app.tool(tool).click(); await check(tool); }
  await app.find('B12');
  await check('selected piece');
  await app.button('sheets.open', app.info()).click();
  await app.sheetReady();
  await check('drawing');
  await page.getByTestId('document-title').click();
  await check('documents');
  await app.button('common.close', page.getByRole('dialog')).click();
  await page.getByRole('link', { name: app.t('top.library') }).click();
  await app.open(files.NAMES.dwg);
  await check('DWG');
});

test('text can be twice as large without losing anything', async ({ app, page, viewport }) => {
  await app.start();
  await app.add(files.model(), files.beamSheet());
  // What a browser does at 200% zoom: the same screen with half as many CSS pixels.
  await page.setViewportSize({ width: Math.max(320, Math.round(viewport!.width / 2)), height: Math.round(viewport!.height / 2) });
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await app.open(files.NAMES.model);
  await app.modelReady();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await app.find('B12');
  await app.button('info.close', app.info()).scrollIntoViewIfNeeded();
  await app.button('info.close', app.info()).click();
  await app.tool('show-all').click();
});

test('everything can be done from the keyboard', async ({ app, page, hasTouch }) => {
  test.skip(Boolean(hasTouch), 'a keyboard belongs to the desktop size');
  await app.start();
  await app.add(files.model(), files.beamSheet());
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '');
  const tabTo = async (text: string) => { for (let i = 0; i < 60; i++) { await page.keyboard.press('Tab'); if ((await focused()).includes(text)) return; } throw new Error(`never reached "${text}"`); };

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await tabTo(files.NAMES.model);
  await page.keyboard.press('Enter');
  // The first stop may be the star or the menu of the card; the plan itself is a link.
  if (await page.getByRole('dialog').isVisible().catch(() => false)) await page.keyboard.press('Escape');
  if (!page.url().includes('/view/')) { await page.locator('.card-open').first().focus(); await page.keyboard.press('Enter'); }
  await app.modelReady();
  await tabTo(app.t('tools.search'));
  await page.keyboard.press('Enter');
  await page.keyboard.type('b12');
  await expect(page.getByTestId('result').first()).toContainText('B12');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('result').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(app.info()).toContainText('B12-1');
  await page.keyboard.press('Escape');
  await expect(app.panel()).toHaveCount(0);

  const canvas = page.locator('.model-pane .canvas');
  await canvas.focus();
  // Focus must be visible.
  expect(await canvas.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none');
  const before = (await app.saved<ModelView>()).camera!;
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('+');
  const after = (await app.saved<ModelView>()).camera!;
  expect(Math.hypot(...after.position.map((v, i) => v - before.position[i]))).toBeGreaterThan(0.5);
  await page.keyboard.press('Escape');
  await expect(app.info()).toHaveCount(0);
});
