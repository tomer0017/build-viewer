import { expect, test } from './app.ts';
import * as files from './files.ts';

test('a first visit explains itself, and the sample shows how it works', async ({ app, page }) => {
  await app.start();
  await expect(page.getByRole('heading', { name: app.t('library.emptyTitle') })).toBeVisible();
  await app.button('library.trySample').click();
  await app.modelReady();
  await app.find('B12');
  await expect(app.info()).toContainText('IPE200');
  await page.getByRole('link', { name: app.t('top.library') }).click();
  await expect(page.getByRole('heading', { name: app.t('library.sampleName') })).toBeVisible();
  // Every plan gets a picture of itself.
  await expect(page.locator('.project .picture:not(.empty)')).toHaveCount(3, { timeout: 20_000 });
});

test('several files land in their project, and are still there after a refresh', async ({ app, page }) => {
  await app.start();
  await app.add(files.model(), files.beamSheet(), files.beamOld(), files.columnSheet(), files.dwg());
  await expect(page.getByTestId('card')).toHaveCount(5);
  await expect(page.locator('.project h2').first()).toContainText('10417');
  await expect(app.card(files.NAMES.beam)).toContainText('R01');
  await expect(app.card(files.NAMES.model)).toContainText('IFC');
  await page.reload();
  await expect(page.getByTestId('card')).toHaveCount(5);
  await expect(app.card(files.NAMES.beam)).toContainText(app.t('card.neverOpened'));
  await app.open(files.NAMES.model);
  await app.modelReady();
});

test('rename, favorite, move and delete', async ({ app, page }) => {
  await app.start();
  await app.add(files.columnSheet(), files.notesSheet());
  const menu = page.getByRole('dialog');
  const more = (name: string) => app.card(name).getByRole('button', { name: app.t('card.more', { name }) });

  await more(files.NAMES.notes).click();
  await app.button('menu.rename', menu).click();
  await menu.getByRole('textbox').fill('הערות כלליות');
  await app.button('common.save', menu).click();
  await expect(app.card('הערות כלליות')).toBeVisible();

  await more('הערות כלליות').click();
  await expect(menu).toContainText('General notes.pdf');
  await app.button('menu.move', menu).click();
  await menu.getByRole('textbox').fill('Hall 7');
  await app.button('menu.create', menu).click();
  await expect(page.getByRole('heading', { name: 'Hall 7' })).toBeVisible();

  await app.card(files.NAMES.column).getByRole('button', { name: app.t('card.favorite', { name: files.NAMES.column }) }).click();
  await expect(page.getByRole('heading', { name: app.t('library.favorites') })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: app.t('library.favorites') })).toBeVisible();

  await more('הערות כלליות').click();
  await app.button('menu.delete', menu).click();
  await app.button('common.keep', menu).click();
  await expect(app.card('הערות כלליות')).toBeVisible();
  await more('הערות כלליות').click();
  await app.button('menu.delete', menu).click();
  await app.button('menu.deleteConfirm', menu).click();
  await expect(page.getByTestId('card').filter({ hasText: 'הערות כלליות' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('card').first()).toBeVisible();
  await expect(page.getByTestId('card').filter({ hasText: 'הערות כלליות' })).toHaveCount(0);
});

test('finding a plan by part of its name', async ({ app, page }) => {
  await app.start();
  await app.add(files.beamSheet(), files.columnSheet(), files.notesSheet());
  const box = page.getByRole('searchbox', { name: app.t('library.search') });
  await box.fill('b 12');
  await expect(page.getByTestId('card')).toHaveCount(1);
  await expect(page.getByTestId('card')).toContainText(files.NAMES.beam);
  await box.fill('zzz');
  await expect(page.getByText(app.t('library.nothingFound'))).toBeVisible();
  await app.button('common.clear').click();
  await expect(page.getByTestId('card')).toHaveCount(3);
});

test('the same file twice is noticed, and offered to open', async ({ app, page }) => {
  await app.start();
  await app.add(files.columnSheet(), files.notesSheet());
  await app.choose([{ ...files.columnSheet(), name: 'Copy.pdf' }, files.beamSheet()], () => page.locator('.open-new').click());
  const notice = page.locator('.notices li');
  await expect(notice).toContainText('Copy.pdf');
  await expect(notice).toContainText(app.t('library.duplicate'));
  await app.button('common.open', notice).click();
  await expect(app.title()).toHaveText(files.NAMES.column);
});

test('storage shows what each plan takes and lets it go', async ({ app, page }) => {
  await app.start();
  await app.add(files.model(), files.columnSheet());
  await app.button('storage.title').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await dialog.getByRole('button', { name: app.t('storage.delete', { name: files.NAMES.column }) }).click();
  await app.button('menu.delete', dialog).click();
  await app.button('menu.deleteConfirm', dialog).click();
  await expect(page.getByTestId('card')).toHaveCount(1);
});

test('the language can be changed, and is remembered', async ({ app, page }) => {
  await app.start();
  const languages = page.locator('.languages');
  for (const [name, code, dir] of [['English', 'en', 'ltr'], ['Русский', 'ru', 'ltr'], ['עברית', 'he', 'rtl']]) {
    await languages.getByRole('button', { name }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', code);
    await expect(page.locator('html')).toHaveAttribute('dir', dir);
  }
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.getByRole('heading', { name: 'פתיחת התוכנית הראשונה' }).or(page.locator('.welcome h2'))).toBeVisible();
});

test('a link to a plan that is not on this device says so', async ({ page, app }) => {
  await page.goto('/view/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('heading', { name: app.t('view.notHere') })).toBeVisible();
  await page.getByRole('link', { name: app.t('top.library') }).click();
  await expect(page.locator('.open-new')).toBeVisible();
});
