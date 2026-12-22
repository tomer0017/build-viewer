# Testing

Results of 22 and 23 December 2026, on a MacBook with 8 cores and 16 GB. Browser tests ran in Playwright's Chromium and WebKit (the engine of Safari).

**Not tested on physical devices.** iPad, Android tablet and phone were tested as profiles: the right engine, screen size, touch and language, on a computer. Speed, memory and touch still have to be confirmed on the devices that will be used. See [What has not been tested](#what-has-not-been-tested).

## Results

| Tests | Where | Result |
| --- | --- | --- |
| Unit tests | Node 24 | 107 passed |
| Browser tests, production build | Desktop, Chromium, English | 37 passed |
| | iPad Pro 11, WebKit, Hebrew | 29 passed, 1 not applicable |
| | Galaxy Tab S9, Chromium, Hebrew | 27 passed, 1 not applicable |
| | Pixel 7, Chromium, Russian | 27 passed, 1 not applicable |
| Browser tests, live site | Desktop, all but the two offline tests | 35 passed |
| | iPad, all but the two offline tests | 27 passed, 1 not applicable |
| | Android tablet: model and accessibility | 11 passed, 1 not applicable |
| | Phone: drawings and accessibility | 10 passed, 1 not applicable |
| Live site with the connection cut | Desktop and Android tablet | Opened a model, searched, opened its drawing and imported a new IFC |
| `deploy/verify.mjs` | Live site | 25 checks passed |
| Going back to an earlier release, and forward again | Live site | Works, in about eight seconds with its checks |
| A deployment whose checks fail (made to fail) | Live site | The previous release came back by itself |
| `npm audit` | All packages | 0 known vulnerabilities |

"Not applicable" is the keyboard test, which belongs to the desktop size.

Every browser test also fails on an error in the console, on a request to any other host, and on anything sent to the server except a failure code.

## What is covered

| Area | Test |
| --- | --- |
| Valid, compressed, damaged, cut-off, foreign and hostile files | `files.spec.ts`, `import.test.ts` |
| Choosing a piece by touch, without false choices while turning | `model.spec.ts` |
| Search: spaces, hyphens, letter case, repeated numbers, GlobalId | `model.spec.ts`, `model.test.ts` |
| Isolate, hide, fade, undo, levels, axes, kinds, sections, measuring | `model.spec.ts` |
| A beam to its drawing and back; linking by hand; old revisions; DWG | `drawings.spec.ts` |
| Switching between model, drawing and both without losing the place | `drawings.spec.ts` |
| Refresh in the middle of work, and of an import | `model.spec.ts`, `files.spec.ts` |
| No room left on the device | `files.spec.ts`. The browser's error is simulated: no browser lets a test make its disk smaller |
| Deleting, renaming, moving, duplicates, storage use | `library.spec.ts`, `storage.test.ts` |
| No connection, with the server really stopped | `offline.spec.ts` |
| A new version of the app, with every plan kept | `offline.spec.ts` |
| WCAG 2.2 AA rules (axe), 48 px buttons, no sideways scrolling, on every screen in three languages | `access.spec.ts` |
| Text at twice the size; keyboard only | `access.spec.ts` |

## Real models

Two real steel models exported from Tekla, both IFC 2x3. They are private and are not in this repository.

| | A | B |
| --- | --- | --- |
| Size | 30.3 MB | 37.7 MB |
| Pieces with a shape | 13,439 | 26,105 |
| First opening, Chromium / Safari's engine | 13.4 s / 14.6 s | 17.4 s / 19.9 s |
| Opening again | 1.9 s / 1.9 s | 2.4 s / 1.9 s |
| From typing a number to its results | 0.02 s / 0.09 s | 0.03 s / 0.03 s |
| From choosing a piece to its card | 0.06 s / 0.09 s | 0.06 s / 0.08 s |
| Turning the whole model | 60 / 60 frames a second | 60 / 60 frames a second |
| Slowest frame in twenty | 17 ms / 27 ms | 17 ms / 26 ms |

Two real DWG files of model A were matched to their assemblies by the numbers in their names, and shown as unconfirmed matches.

The first opening includes the conversion and happens once per file. A tablet is slower than this computer: expect its first opening to take a few times longer.

### Memory

Highest memory of the page's process. For Safari it is the figure iPadOS limits (the physical footprint), with the engine set to behave as on a device with 3 GB.

| | A | B |
| --- | --- | --- |
| Preparing, once, Safari's engine | 1.1 GB | 1.4 GB |
| Opening again, Safari's engine | 0.5 GB | 0.7 GB |
| Preparing, once, Chromium | 0.6 to 0.7 GB | 0.6 to 0.7 GB |

Opening is comfortable on any supported tablet. **Preparing a model of this size on an iPad with 3 GB is close to the limit**, and has to be tried on the real device. If it doesn't fit, the app says so instead of trying again and again.

## Security checks

- Headers, file types and caching on the live site: `deploy/verify.mjs`.
- The live site's user cannot read the folders of other sites or of root.
- Every other site on the server gave the same answer, with the same certificate, before and after the setup.
- Before the first commit, the marks and header texts of the real models were searched for in the repository. None were found.

## What has not been tested

- Physical iPad, Android tablet and phone, and sunlight, gloves and dirty screens.
- Screen readers by hand. The rules a program can check pass.
- IFC 4 from real projects. The IFC 4 tests use an invented model.
- Models far larger than these two.
- Real PDF sets of a project. The PDFs in the tests are invented, and file names on site may follow other patterns.

## Run the tests

```sh
npm run check                                   # types, lint, unit tests
npx playwright install chromium webkit          # once
npm run build && npm run test:e2e               # everything, about four minutes
npx playwright test --project=ipad drawings     # one device, one file
BASE_URL=https://… npx playwright test          # against a deployed site
```

The real models, from a folder outside the repository. The output has sizes and times and no names:

```sh
PRIVATE_SAMPLES=/some/folder npx playwright test real-models --project=desktop --workers=1
```
