# Architecture

BuildArtLab is a browser app and nothing else. The server hands out static files. Everything that touches a plan happens on the device.

```
 file ─▶ check ─▶ IndexedDB: the original
                    │
                    ├─ IFC ─▶ worker 1: web-ifc + That Open importer ─▶ Fragments (shapes)
                    │         worker 2: Fragments ─▶ index (every piece, its marks, sizes, place)
                    │                                   │
                    │                                   ▼
                    │                    IndexedDB: Fragments + index
                    │                                   │
                    │             3D view ◀─ Fragments ─┴─ index ─▶ search, card, levels, links
                    │
                    └─ PDF ─▶ pdf.js, page by page, straight from the original
```

A model is converted once. After that only the Fragments and the index are read, which is why the second opening takes about two seconds instead of about sixteen.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/domain` | The rules: reading properties, search, levels, visibility, matching drawings, units. Plain TypeScript with no browser in it, so Node can test it |
| `src/import` | Checking files, unzipping, the conversion worker, thumbnails |
| `src/storage` | IndexedDB: what is stored, and every read and write |
| `src/viewer3d` | The 3D view, on That Open components |
| `src/viewer2d` | The drawing view, on pdf.js |
| `src/app` | State (Zustand), addresses, and the actions the interface calls |
| `src/features` | The two screens: library and workspace |
| `src/i18n` | All texts, in three languages. A test fails when one is missing or unused |
| `src/pwa` | Service worker and the "new version" notice |
| `scripts` | Build steps, the invented sample project, brand images |
| `deploy` | Headers, nginx configuration, deployment. See [Deployment](DEPLOYMENT.md) |

## Decisions

**An index of our own beside the Fragments.** That Open's `ItemsFinder`, `Classifier` and `BoundingBoxer` answer the same questions by asking the loaded model each time. Here search has to answer while someone types, over tens of thousands of pieces, before the 3D view has finished loading. So the import writes one compact table (typed arrays and a list of strings) with the values that search, the card, levels, filters and drawing links need. `IfcImporter`, `FragmentsManager`, `Highlighter`, `Hider`, `Clipper` and the camera are That Open's.

**A piece is a model and an id, never a mark.** The same mark appears many times in one model, and in every project. Marks are for people. Everything stored or selected uses the document's id and the IFC express id.

**Values are read, not computed.** Property names from Tekla exports, base quantities, materials and relations are brought to one set of fields. A piece's own properties come before those of its type, and a specific property name before a general one. When none has a value, the card says so. The one exception is marked on the card: elevations measured from the shape when the file doesn't give them. The original properties are always one tap away.

**Levels don't depend on storeys.** Steel models often have a single storey called "Undefined". Levels come from storeys when they are real, else from named grids, else from the heights where horizontal steel gathers.

**Quick View hides bolts by size, not by class.** A long anchor or tie rod can be exported as a fastener and still be structural. Only small ones are left out, and the screen says that something is.

**A match by file name is a suggestion.** "Likely" when one clear mark matches, "possible" when several do or when it is only a number. A person's yes or no replaces it. Matching stays inside a project.

**What is shown is plain data.** Filters, sections and the choice are one small object. Undo puts the previous object back, and leaving a plan stores it.

**Both halves stay alive.** Switching between model, drawing and both hides a half without closing it, so nothing is loaded or lost.

**The 3D view draws only when something changes.** A tablet left open on a table doesn't drain its battery.

**DWG is not decoded.** There is no free, reliable and legal way to draw a DWG in a browser. The app keeps the file, shows the preview picture that was saved inside it, and opens the matching PDF. It says so in plain words.

## Memory

The hard limit on a tablet is what one browser tab may use. That shaped the import:

- Files are prepared one at a time, also when two tabs are open.
- The parser reads the file in pieces, so the file is not in memory twice.
- Conversion and indexing run in two workers, one after the other. What a parser took is only given back when its worker is closed.
- If a file brings the browser down twice, it is not tried a third time. Its card says that the device doesn't have enough memory.
- Leaving a model frees the 3D view, its worker and its graphics memory.

Measured numbers are in [Testing](QA.md#memory).

## Storage

IndexedDB, version 1, one database: `projects`, `documents`, `originals`, `models`, `indexes`, `thumbnails`, `views`, `links`, `settings`. Files are stored as Blobs, which stay on disk until they are read. Only the chosen language and similar small settings are outside it.

- Originals are the only copy of a person's file. An upgrade may only add to the database.
- `models` and `indexes` can always be made again. Raise `INDEX_VERSION` when their shape changes, and each model is prepared again the next time it is opened.
- A document and its file are written in one transaction, and deleted in one.
- The app asks the browser for persistent storage after the first import. A browser may still clear the data of a site nobody visits; the storage screen says whether it promised not to.

## Security

- `connect-src 'self'` in the Content-Security-Policy is the privacy promise as a rule: the browser refuses to send anything to another address. The tests also fail on any request to another host.
- No inline scripts and no `eval`; `'wasm-unsafe-eval'` allows WebAssembly only. Inline style attributes are allowed because the 3D and PDF libraries position things with them.
- Text from files is only ever shown as text. There is no `innerHTML` in the app.
- A file has to be what its name says: the first bytes are checked, and an IFC that was cut off is refused, because it would open with steel missing.
- IFCZIP is measured while it is unpacked, whatever sizes its headers claim.
- Scripts inside a PDF are never run, and pdf.js's script engine is not shipped.
- Failures are reported to our own server as a code from a fixed list and the app version. No names, no contents.

## Versions

Every package is pinned to an exact version. The four that have to move together are `@thatopen/components`, `@thatopen/components-front`, `@thatopen/fragments` and `three`; `web-ifc` has to be the one Fragments was built with. After an update, run the browser tests and time the real models again.

`overrides` in `package.json` keeps one copy of `playwright-core` for the tests and the accessibility checker, and a fixed version of `glob` for the service worker build.

The oldest supported browsers are Safari on iPadOS 16.4 and Chrome 109.
