# BuildArtLab

**Complex models. Simple viewing.** A local-first BIM and construction viewer for tablets, desktops and phones, in Hebrew, English and Russian.

Live: **https://buildartlab.185-176-255-3.sslip.io**

![The sample platform in the 3D view beside the drawing of the chosen beam](docs/images/split.jpg)

BuildArtLab is for foremen and site crews. Open a plan, find a beam by the number painted on it, see where it goes, read its details, and switch to its drawing. It is a viewer, not a CAD program: nothing in it changes a file, and its measurements are for checking, not for fabrication.

**Plans never leave the device.** There is no server side, no account and no upload. Files are read, converted and stored in the browser, and the app works without a connection after the first visit.

## What it does

- **Library.** Import several files at once, by button or by dropping them. Plans are grouped by project, with a real picture of each, favourites, recently opened, search and storage use.
- **3D model.** Turn, move, zoom, standard views, perspective or parallel. Tap a piece to choose it; isolate it, hide it, or fade the rest. Levels, grid axes and kinds of pieces, sections in three directions, and distances that catch corners and edges.
- **Search.** By assembly number, part number, tag, name, profile, material, position or GlobalId. Spaces, hyphens and upper or lower case don't matter. Pieces with the same number are listed one by one, by place.
- **Piece card.** Assembly number and part number first, then profile, material, sizes, weight, position and elevations. A value that is missing from the file is shown as missing.
- **Drawings.** PDF with fast zoom, pages and rotation, beside the model or on its own. Drawings find their steel by the numbers in their file names; a guess is always marked as one until a person confirms it.
- **Where you left off.** View, chosen piece, sections, page and zoom are remembered for each plan.

| Format | Support |
| --- | --- |
| IFC 2x3, IFC 4 | Full: 3D, search, properties |
| IFCZIP | Full. Unpacked with limits against zip bombs |
| PDF | Full |
| DWG | Kept, grouped and linked, with the preview picture stored inside the file. **The drawing itself is not displayed**: the app asks for a PDF of it and opens that in its place |

## Run it

Node 24 is required (`.nvmrc`).

```sh
npm ci
npm run dev        # http://localhost:5183
```

| Command | What it does |
| --- | --- |
| `npm run check` | Type check, lint and unit tests |
| `npm run build` | Production build in `dist/`, with the service worker |
| `npm run serve` | Serves `dist/` with the production headers, on port 4183 |
| `npm run test:e2e` | Browser tests against the production build (`npx playwright install chromium webkit` once) |
| `deploy/deploy.sh` | Builds a commit and puts it live. See [Deployment](docs/DEPLOYMENT.md) |

The library offers an invented sample project, so there is something to try without a file of your own.

## Documents

- [Architecture](docs/ARCHITECTURE.md): how it is built, and why
- [Deployment](docs/DEPLOYMENT.md): the server, a new version, going back, a new address
- [Testing](docs/QA.md): what is tested, the results, and what has not been tested

## Real plans stay out of this repository

It is public. `.gitignore` refuses IFC, DWG and PDF files, and every file the tests and the sample use is invented by the code in `scripts/sample`. To time real models, keep them in a folder outside the repository: see [Testing](docs/QA.md#real-models).

## בקצרה בעברית

צופה מודלים ותוכניות בנייה לטאבלט, למחשב ולטלפון. הקבצים נשמרים רק במכשיר ולא נשלחים לשום שרת. להעלאת גרסה חדשה לאוויר: commit, ‏push, ואז `deploy/deploy.sh`. לחזרה לגרסה קודמת: `deploy/rollback.sh`.
