import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { en } from '../../src/i18n/en.ts';
import { he } from '../../src/i18n/he.ts';
import { ru } from '../../src/i18n/ru.ts';
import type { TestFile } from './files.ts';

export { expect };
type Key = keyof typeof en;

/** The app the way a person sees it: buttons are found by the words written on them, in the language of the device. */
export class App {
  readonly page: Page;
  private readonly words: Record<string, string>;
  private readonly hasTouch: boolean;
  constructor(page: Page, language: string, hasTouch: boolean) { this.page = page; this.words = ({ en, he, ru } as Record<string, object>)[language] as Record<string, string>; this.hasTouch = hasTouch; }

  t(key: Key, values: Record<string, string> = {}): string { return this.words[key].replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? ''); }
  button(key: Key, within: Page | Locator = this.page): Locator { return within.getByRole('button', { name: this.t(key), exact: true }); }

  readonly info = () => this.page.getByTestId('info');
  readonly panel = () => this.page.locator('.panel');
  readonly tool = (name: string) => this.page.getByTestId(name === 'show-all' ? name : `tool-${name}`);
  readonly card = (name: string) => this.page.getByTestId('card').filter({ hasText: name }).last();
  readonly title = () => this.page.locator('.title-name');
  readonly mode = (name: 'model' | 'split' | 'sheet') => this.button(`mode.${name}`, this.page.locator('.modes'));
  readonly toast = () => this.page.locator('.toast');

  async start(): Promise<void> { await this.page.goto('/'); await expect(this.page.locator('.open-new')).toBeVisible(); }

  async choose(files: TestFile[], press: () => Promise<void>): Promise<void> {
    const [chooser] = await Promise.all([this.page.waitForEvent('filechooser'), press()]);
    await chooser.setFiles(files);
  }
  /** Adds files from the library and waits until all of them are prepared. */
  async add(...files: TestFile[]): Promise<void> {
    await this.choose(files, () => this.page.locator('.open-new').click());
    if (files.length > 1) await this.prepared();
  }
  async prepared(): Promise<void> {
    await expect(this.page.getByTestId('card').first()).toBeVisible();
    await expect(this.page.locator('.card-work progress, .card-work .progress, .banner[role=status]')).toHaveCount(0, { timeout: 30_000 });
  }
  async open(name: string): Promise<void> { await this.card(name).locator('.card-open').click(); await expect(this.title()).toHaveText(name); }
  async modelReady(): Promise<void> { await expect(this.page.locator('.model-pane')).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 }); await this.still(); }
  async sheetReady(): Promise<void> { await expect(this.page.locator('.sheet-pane .sheet-layer.ready').first()).toBeVisible(); }

  /** Finds a piece by its number and goes to it. */
  async find(mark: string): Promise<void> {
    if (!(await this.panel().filter({ has: this.page.locator('.results') }).isVisible())) await this.tool('search').click();
    await this.panel().getByRole('searchbox').fill(mark);
    await this.page.getByTestId('result').first().click();
    if (await this.panel().isVisible()) await this.button('common.close', this.panel()).click();
    await expect(this.info()).toBeVisible();
    await this.still();
  }

  /** Waits until the picture stops moving. */
  async still(): Promise<void> {
    let before = '';
    await expect.poll(async () => {
      const now = JSON.stringify(await this.page.evaluate(() => {
        const tag = document.querySelector<HTMLElement>('.piece-tag');
        return [tag?.style.transform ?? null, (document.querySelector('.model-pane canvas') as HTMLCanvasElement | null)?.width ?? 0];
      }));
      const same = now === before;
      before = now;
      return same;
    }, { intervals: [350, 250, 250, 250, 250, 250, 250] }).toBe(true);
  }
  /** Where the tag of the selected piece is tied to it. */
  async anchor(): Promise<{ x: number; y: number }> {
    const box = (await this.page.locator('.piece-tag > i').boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  async touch({ x, y }: { x: number; y: number }): Promise<void> { if (this.hasTouch) await this.page.touchscreen.tap(x, y); else await this.page.mouse.click(x, y); }

  /** What is saved on the device for the plan on screen: camera, selection, page and so on. */
  async saved<T>(): Promise<T> {
    const read = () => this.page.evaluate(() => new Promise<unknown>((resolve, reject) => {
      const opening = indexedDB.open('buildartlab');
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const request = opening.result.transaction('views').objectStore('views').get(location.pathname.split('/')[2]);
        request.onsuccess = () => { opening.result.close(); resolve(request.result); };
      };
    }));
    // It is written a little after the last movement ends, so it has to stay the same for longer than that.
    let [value, text, same] = [await read(), '', 0];
    for (let i = 0; i < 40 && same < 4; i++) {
      await this.page.waitForTimeout(300);
      value = await read();
      const now = JSON.stringify(value);
      same = now === text ? same + 1 : 0;
      text = now;
    }
    return value as T;
  }
}

export const test = base.extend<{ app: App; watched: void }>({
  app: async ({ page, locale, hasTouch }, use) => { await use(new App(page, (locale ?? 'en').slice(0, 2), Boolean(hasTouch))); },

  /** In every test: nothing goes wrong behind the screen, and nothing is ever sent to anyone. */
  watched: [async ({ page, baseURL }, use, info) => {
    const problems: string[] = [];
    const strangers: string[] = [];
    const sent: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text()); });
    page.on('pageerror', (error) => problems.push(String(error)));
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && url.hostname !== new URL(baseURL!).hostname) strangers.push(request.url());
      if (request.method() !== 'GET') sent.push(`${request.method()} ${url.pathname}${url.search} ${request.postData() ?? ''}`.trim());
    });
    await use();
    // Playwright's own screenshot of a failed test is refused by the security policy in WebKit.
    const own = problems.filter((p) => !/Refused to apply a stylesheet/.test(p) && !info.annotations.some((a) => a.type === 'expected-problem' && new RegExp(a.description!).test(p)));
    expect(own, 'problems in the console').toEqual([]);
    expect(strangers, 'requests to other sites').toEqual([]);
    for (const line of sent) expect(line).toMatch(/^POST \/_problem\?code=[a-z_]+&version=[\d.]+$/);
  }, { auto: true }],
});
