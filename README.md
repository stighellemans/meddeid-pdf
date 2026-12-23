# MedDeID document viewer

`@meddeid/pdf-viewer` is the shared Dutch-language document viewer for the
MedDeID suite. The standalone JavaScript page, the PDF entry in Annotate
and the Blazor host in meddeid-dotnet use the same ES module, stylesheet,
Web Worker and MuPDF WASM binary. No other suite checkout is needed to
build or test this repository.

## Inputs

Use **Openen**, drop one file, or choose **Tekst plakken**. Pasting outside
a form field also opens the text dialog. Opening a replacement preserves the
current session until the first new page can be shown. No filename is displayed
or sent to the detector. Clear the clipboard separately after pasting.

- PDF uses its original pages. Text, XML, HTML, JSON/JSONL, CSV/TSV, Markdown
  and HL7 messages use a fixed A4 source view. XML markup, attributes, comments
  and literal escapes are visible. Documents never supply executable HTML,
  styles or network resources. There is no schema validation or entity expansion.
- JPEG, still PNG and TIFF scans use MuPDF. Drop a file or paste an image.
  Review each TIFF page separately. Use **Vak** to mask pixels manually.
  Scans have no text layer, search or automatic detection. The viewer checks
  for at most 40 megapixels per scan page before rasterizing it.
- Source text supports UTF-8, UTF-16 (BOM or recognizable Latin byte pattern)
  and Windows-1252, including Latin-1 XML declarations. Verify legacy characters.
  Text is drawn left to right, one grapheme per cell or pair of cells. Check
  glyphs visually, particularly for complex scripts or unavailable fonts.
  Control marks such as HL7 framing appear as dots. Search spans soft wrapping
  and page boundaries. Visual indentation does not alter detection offsets.
- Limits are 64 MiB per file, 600,000 UTF-16 units of source text and 500 pages.
  The viewer rejects over-limit input instead of truncating it. It requires a
  browser with OffscreenCanvas and Intl.Segmenter. Opening times out after 30 s.

All input types produce a reviewed raster PDF. Export does not write a modified
source file, XML or JSON resource. The optional detector receives the original
current page text, including markup, values in attributes and comments.

### Medical messages

Recognition uses content hints from [KMEHR](https://www.ehealth.fgov.be/standards/kmehr/en/page/specifications),
[CDA](https://hl7.org/cda/stds/core/StructureDefinition-ClinicalDocument.html),
[HL7 v2](https://hl7.eu/HL7v2x/v251/std251/ch02.html) and FHIR
([XML](https://hl7.org/fhir/R4/xml.html), [JSON](https://hl7.org/fhir/R4/json.html)).
The viewer shows the source even when a message cannot be classified.
Compact markup and JSON receive visual line breaks. Choose **Naar onderdeel**
to jump to one of the first 500 recognized sections. Navigation labels come
from a fixed vocabulary. The outline may miss sections or match examples in
comments. It never limits the content rendered, reviewed or exported.

Check all values, including IDs, attributes, URLs, encoded escapes and embedded
data. A warning flags some likely embedded content. Base64 can itself reveal
the original data. Cover the entire encoded value and inspect the underlying
attachment separately. The viewer does not decode attachments or fetch links.
Only use optional detection if the destination may receive the whole page,
including any encoded data.

## How it works

The PDF engine runs in a disposable browser worker. Each PDF page is
rendered with MuPDF at up to 180 dpi, capped at 4096 pixels per side. Character
positions and the UTF-16 detection string come from the same structured text
walk. The viewer stores coordinates in those raster pixels, so zoom never
changes the mask. Drawing across a letter includes its extracted character
bounds. PDF glyph bounds and extracted text can differ from visible ink.
Inspect images, handwriting, codes, headers and margins yourself.

Export consumes only reviewed PNG images and page sizes. It creates a new,
non-searchable document, with no transfer of original PDF objects, metadata,
signatures, forms, attachments or OCR layers. Anything visible outside a mask
remains visible in that new file. This is a review tool, not a guarantee of
anonymity. Use synthetic fixtures for development and validate locally before
clinical use.

## Run or embed

Use Node 22 or later. Run `npm ci` and `npm run dev`, then open the local
address printed by Vite. The standalone screen starts with two synthetic pages,
including a simulated scan. Open or drop a file to replace the example. There
is no upload, session recovery, OCR or automatic detection by default.
Closing the file or reloading discards the session. Use an approved download
location and a browser without data-collecting extensions for sensitive work.

- **Tekst** selects a word on click, or a range by dragging. **Vak** draws
  a box. Move it or drag a corner. Select a mark to edit its label or delete it.
  The panel lists the current page. Search marks all text-layer hits throughout
  the document. Check every page even after a successful search or detection.
- Press the same keys as in Annotate to change a selected mark or choose
  the type for the next mark when nothing is selected. **Esc** clears selection.
  For example, **N** then **Z** labels a caregiver name. A category keeps a
  compatible subtype or selects its first valid subtype. Expand **Sneltoetsen**
  for clickable keys. The bindings come from `config/label-shortcuts.json`.
- **Afschermen** opens the per-type settings. All 15 types start enabled.
  Unchecked types keep their editable annotations with dashed outlines, but
  their marks are skipped when painting the result. Enabled overlapping marks
  still take precedence. This applies to manual marks, search and suggestions
  across all pages. The choice lasts for the current tab until reload, including
  subsequent files. It does not configure detection or change transmitted text.
  Applying a change discards the reviewed images of affected pages.
- **Resultaat** displays the actual flattened pixels. Confirm each page.
  Changing any mark invalidates review on all affected pages. Download requires
  a complete review and at least one enabled mark. Very large documents may exhaust
  browser memory since the reviewed images stay in memory until closing.

## Build and test

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The browser test starts a temporary preview, checks synthetic documents,
and exercises a stub detection endpoint. To run the document checks on a
local host integration, set `PDF_VIEWER_URL` to its full page URL, including
the trailing slash. Use a test instance without a configured detector.

`npm pack` rebuilds and creates the local npm archive. Keep the whole
`dist/` directory together, including notices, worker and WASM. Serve it
over loopback HTTP or HTTPS with the correct JS and WASM MIME types.
`viewer.json` identifies the package, preview version and host API version.

## JavaScript and Blazor integration

Serve `dist/index.html` for the standalone app or copy the build under
`/viewer/` and mount it once on a dedicated page. Only the standalone
entry point mounts automatically. The application fills the viewport.

```html
<link rel="stylesheet" href="/viewer/viewer.css">
<div id="review"></div>
<script type="module">
  import { mount } from '/viewer/viewer.js';
  const dispose = mount(document.getElementById('review'));
  // Call dispose() when removing this view.
</script>
```

`mount(container, detector)` returns a teardown function. Omit the detector
for local-only review. A host may supply `{ destination, detect(text) }` where
`detect` resolves to `{ spans: [{ start, length, label }], warnings: 0 }` with
UTF-16 offsets, canonical MedDeID labels and a warning count.

For the standalone build only, an operator can add
`data-meddeid="/approved/deidentify"` to the `pdf-viewer` element in the
served HTML. This requires a trusted same-origin reverse proxy to a MedDeID
nl-BE service. Secure the proxy, keep credentials server-side and disable
body logging. After explicit confirmation the viewer sends the **original
text of the current page**, including marked content, for suggestions.
No PDF bytes, filename, images or drawn boxes are sent. Inspect, relabel or
delete suggestions before confirming the result.


## Maintaining the suite contracts

The committed `contracts/taxonomy.json` is generated by meddeid-core.
`config/label-shortcuts.json` mirrors the default bindings of meddeid-annotate.
Keep these snapshots synchronized when updating the suite. They allow this
repository to build independently of both applications. See `NOTICE` for
source attribution and `LICENSE` for the AGPL-3.0-only terms.
