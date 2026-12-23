// File names stay out of the worker and out of diagnostics. Only pass an extension.
export const textFormats = {
  txt: 'Tekst', text: 'Tekst', log: 'Log', md: 'Markdown', csv: 'CSV', tsv: 'TSV',
  xml: 'XML', cda: 'XML', kmehr: 'XML', xhtml: 'HTML', html: 'HTML', htm: 'HTML',
  json: 'JSON', ndjson: 'JSONL', jsonl: 'JSONL', hl7: 'HL7', oru: 'HL7', adt: 'HL7',
  fhir: 'Tekst', er7: 'HL7', mllp: 'HL7', hl7v2: 'HL7',
};
export const binaryFormats = { pdf:'PDF', png:'PNG', jpg:'JPEG', jpeg:'JPEG', tif:'TIFF', tiff:'TIFF' };
export const accepted = [...Object.keys(binaryFormats), ...Object.keys(textFormats)].map(ext => '.' + ext).join(',');
export const maxBytes = 64 * 1024 * 1024;
export const maxChars = 600000;
export const maxPages = 500;
const messages = {
  empty: 'Dit bestand bevat geen leesbare inhoud.',
  size: 'Kies een bestand van maximaal 64 MiB.',
  length: 'De tekst is te lang. Splits hem in stukken van maximaal 600.000 tekens.',
  pages: 'Dit document telt meer dan 500 pagina’s. Splits het eerst op.',
  binary: 'Onbekend of binair formaat. Kies een ondersteund bestand of plak de tekst.',
  encoding: 'De tekencodering is ongeldig of onbekend. Sla de tekst op als UTF-8.',
  invalid: 'De inhoud komt niet overeen met het bestandsformaat.',
  pdf: 'Kies een leesbare PDF zonder wachtwoord.',
  image: 'Deze scan is beschadigd of wordt niet ondersteund.',
  pixels: 'Deze scan is te groot. Gebruik maximaal 40 megapixels per pagina.',
  animation: 'Open een stilstaande PNG of gebruik een TIFF voor meerdere pagina’s.',
  timeout: 'Het openen duurde te lang. Probeer een kleiner document.',
  failed: 'Het bestand kon niet worden gelezen.',
};

export class InputError extends Error {
  constructor(code) {
    super(messages[code] ?? messages.failed);
    this.code = code;
  }
}

export function checkSize(size) {
  if (!size) throw new InputError('empty');
  if (size > maxBytes) throw new InputError('size');
}

function decode(bytes, knownText) {
  if (bytes.length > maxChars * 4 + 3) throw new InputError('length');
  const head = String.fromCharCode(...bytes.subarray(0, 512));
  const utf16 = head.startsWith('\xff\xfe') ? 'utf-16le' : head.startsWith('\xfe\xff') ? 'utf-16be' : '';
  const utf8 = head.startsWith('\xef\xbb\xbf');
  // Also recognize XML and primarily Latin text encoded as UTF-16 without a BOM.
  const pairs = Math.min(64, Math.floor(bytes.length / 2));
  function likelyUtf16(offset) {
    let n = 0;
    for (let i=0; i<pairs; i++) if (bytes[2*i+offset] === 0 && bytes[2*i+1-offset] !== 0) n++;
    return pairs >= 4 && n >= pairs * .75;
  }
  const inferred = utf16 || (likelyUtf16(1) ? 'utf-16le' : likelyUtf16(0) ? 'utf-16be' : '');
  const declaration = /^\s*<\?xml\s+[^?]*?\bencoding\s*=\s*['"]([^'"]+)['"]/i.exec(head)?.[1];
  let encoding = inferred || (utf8 ? 'utf-8' : declaration || 'utf-8');
  function read() {
    const decoder = new TextDecoder(encoding, { fatal: true });
    if (!['utf-8','utf-16le','utf-16be','windows-1252'].includes(decoder.encoding)) throw Error();
    encoding = decoder.encoding;
    return decoder.decode(bytes);
  }
  let text;
  try { text = read(); }
  catch {
    if (inferred || utf8 || declaration || !knownText) throw new InputError('encoding');
    encoding = 'windows-1252';
    text = read();
  }
  if (text.length > maxChars) throw new InputError('length');
  if (!text.trim()) throw new InputError('empty');
  // Keep HL7 MLLP framing, tabs, line endings and form feeds.
  if (/[\x00-\x08\x0e-\x1b\x1d-\x1f\x7f-\x9f]/.test(text)) throw new InputError('binary');
  return { text, encoding: encoding.toUpperCase() };
}

export function identifyInput(bytes, extension = '') {
  checkSize(bytes.length);
  const ext = extension.toLowerCase();
  const head = String.fromCharCode(...bytes.subarray(0, 1024));
  if (/^[\s\x00]*(?:\xef\xbb\xbf)?%PDF-/.test(head)) return { format: 'PDF', mime: 'application/pdf' };
  if (head.startsWith('\x89PNG\r\n\x1a\n')) {
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i=8; i+12<=bytes.length; i+=12+data.getUint32(i)) {
      const type = data.getUint32(i+4);
      if (type === 0x6163544c) throw new InputError('animation'); // acTL
      if (type === 0x49444154) break; // IDAT
    }
    return { format:'PNG', mime:'image/png' };
  }
  if (head.startsWith('\xff\xd8\xff')) return { format:'JPEG', mime:'image/jpeg' };
  if (/^(II\x2a\x00|MM\x00\x2a)/.test(head)) return { format:'TIFF', mime:'image/tiff' };
  if (Object.hasOwn(binaryFormats, ext)) throw new InputError('invalid');
  if (/^(?:PK\x03\x04|MZ.{0,2}\x00|\xd0\xcf\x11\xe0|GIF8[79]a|RIFF.{4}WEBP|\{\\rtf)/s.test(head)) throw new InputError('binary');
  const known = Object.hasOwn(textFormats, ext);
  const { text, encoding } = decode(bytes, known);
  const start = text.trimStart().slice(0, 512);
  let format = known ? textFormats[ext] : 'Tekst';
  if (/^<(?:!doctype\s+html|html\b)/i.test(start)) format = 'HTML';
  else if (/^<(?:\?xml\b|!|[\p{L}_])/u.test(start) && format !== 'HTML') format = 'XML';
  else if (/^(MSH|BHS|FHS)[^a-z0-9\s]/i.test(start)) format = 'HL7';
  else if (/^[\[{]/.test(start) && !['JSONL','CSV','TSV'].includes(format)) format = 'JSON';
  else if (!known && ext && !['dat','bin'].includes(ext)) throw new InputError('binary');
  return { format, text, encoding };
}
