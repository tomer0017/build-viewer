// Draws public/social.jpg, the picture shown when someone shares the address. Run by hand while "npm run serve" is running; the result is committed.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..', '..');
const font = (weight) => `data:font/woff2;base64,${fs.readFileSync(path.join(root, `node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-${weight}-normal.woff2`)).toString('base64')}`;
const browser = await chromium.launch({ channel: 'chromium', args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [] });
const page = await browser.newPage({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 2, locale: 'en-US' });
await page.goto(process.env.BASE_URL ?? 'http://localhost:4183/');
await page.locator('.try-sample').click();
await page.waitForFunction(() => document.querySelector('.model-pane')?.dataset.phase === 'ready');
await page.getByTestId('tool-search').click();
await page.locator('.panel input').fill('B12');
await page.getByTestId('result').first().click();
// The whole structure in its own colours, with one beam marked.
await page.getByRole('button', { name: 'Fade the rest' }).click();
await page.waitForTimeout(700);
await page.locator('.model-pane .canvas').press('Home');
await page.waitForTimeout(1500);
const [stage, info] = [await page.locator('.model-pane .stage').boundingBox(), await page.getByTestId('info').boundingBox()];
const model = await page.screenshot({ clip: { x: stage.x, y: stage.y, width: info.x - stage.x - 4, height: stage.height } });

const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await card.setContent(`<!doctype html><style>
  @font-face { font-family: Plex; font-weight: 700; src: url(${font(700)}); } @font-face { font-family: Plex; font-weight: 400; src: url(${font(400)}); }
  * { margin: 0; box-sizing: border-box; } body { width: 1200px; height: 630px; display: grid; grid-template-columns: 500px 1fr; font-family: Plex; background: #12355b; color: #fff; overflow: hidden; }
  main { padding: 72px 0 0 64px; } svg { display: block; width: 116px; height: 116px; border: 3px solid #fff; border-radius: 18px; } h1 { font-size: 66px; line-height: 1; margin: 44px 0 26px; letter-spacing: -1px; } p { font-size: 34px; line-height: 1.3; }
  figure { background: #eef2f6 url(data:image/png;base64,${model.toString('base64')}) 50% 50% / 108% auto no-repeat; margin: 48px 48px 48px 24px; border-radius: 12px; }
</style><main>${fs.readFileSync(path.join(root, 'public/icon.svg'), 'utf8')}<h1>BuildArtLab</h1><p>Complex models.<br>Simple viewing.</p></main><figure></figure>`);
await card.evaluate(() => document.fonts.ready);
await sharp(await card.screenshot()).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(root, 'public/social.jpg'));
await browser.close();
console.log('public/social.jpg written');
