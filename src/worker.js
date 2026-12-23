import { open, readPage, findAll, exportPdf } from './document.js';
import { identifyInput, InputError, maxPages } from './input.js';
import { textDocument } from './text-document.js';

let doc;
const actions = {
  open({ bytes, extension }) {
    const { format, mime, text, encoding } = identifyInput(bytes, extension);
    if (mime) {
      try {
        const source = open(bytes, mime);
        doc = {
          countPages: () => source.countPages(),
          page: index => readPage(source, index),
          search: query => findAll(source, query),
        };
      } catch { throw new InputError(format === 'PDF' ? 'pdf' : 'image'); }
    } else {
      doc = textDocument(text, format);
    }
    const count = doc.countPages();
    if (count > maxPages) throw new InputError('pages');
    return { count, format, encoding, ...doc.details };
  },
  page: index => doc.page(index),
  search: query => doc.search(query),
  export: pages => exportPdf(pages),
};

self.onmessage = async ({ data: { action, arg } }) => {
  try {
    const result = await actions[action](arg);
    self.postMessage({ result }, result.bitmap ? [result.bitmap] : result.png ? [result.png.buffer] : []);
  } catch (error) {
    self.postMessage({ error: error instanceof InputError ? error.code : 'failed' });
  }
};

// WASM initialization is asynchronous. Do not lose early messages.
self.postMessage({ ready: true });
