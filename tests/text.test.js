import test from 'node:test';
import assert from 'node:assert/strict';
import { identifyInput, checkSize, maxBytes, maxChars, maxPages } from '../src/input.js';
import { paginate, textDocument } from '../src/text-document.js';
import { selection } from '../src/geometry.js';

const identify = (value, ext) => identifyInput(Buffer.from(value), ext);
test('input signatures, mixed-case suffixes, legacy encodings and message framing', () => {
  assert.equal(identify('%PDF-1.6', 'txt').format, 'PDF');
  assert.equal(identify('Kop;inhoud', 'CsV').format, 'CSV');
  assert.equal(identify('\vMSH|^~\\&\rPID|synthetisch\x1c\r').format, 'HL7');
  assert.equal(identify('{"resourceType":"Patient"}', 'fhir').format, 'JSON');
  assert.equal(identify('<ClinicalDocument />', 'dat').format, 'XML');
  assert.equal(identify('<html><script>1</script></html>').format, 'HTML');
  assert.equal(identify('\ufeffαβ').text, 'αβ');
  const xml = '<?xml version="1.0" encoding="ISO-8859-1"?><x>Zoë</x>';
  assert.equal(identify(Buffer.from(xml, 'latin1')).text, xml);
  assert.equal(identify(Buffer.from('café','latin1'), 'txt').text, 'café');
  for (const prefix of ['', '\ufeff']) {
    const source = '<x>Zoë 😃</x>';
    const le = Buffer.from(prefix + source, 'utf16le');
    assert.equal(identify(le, 'xml').text, source);
    assert.equal(identify(le.swap16()).text, source);
  }
});

test('rejects binary, unsupported, oversized, empty and incorrectly encoded documents', () => {
  const cases = [
    ['', 'txt'], [' \n  ', 'csv'], ['not a pdf', 'pdf'], ['a\0b', 'txt'], ['PK\x03\x04', 'txt'],
    ['{\\rtf1}', 'rtf'], [Buffer.from([0xff, 0xfe, 0x41]), 'xml'],
    ['<?xml encoding="X-unknown"?><x/>', 'xml'], ['a'.repeat(maxChars+1), 'txt'],
  ];
  for (const [value, ext] of cases) assert.throws(() => identify(value, ext), { name: 'Error' });
  assert.throws(() => checkSize(maxBytes + 1), { code: 'size' });
  assert.throws(() => paginate('a\f'.repeat(maxPages+1), 'Tekst'), { code: 'pages' });
});

test('wrapping, XML formatting, tabs and page boundaries preserve source and UTF-16 offsets', () => {
  const xml = '<a title=">"><b>Zoë e\u0301</b></a>';
  const source = xml + '\r\n\t' + 'x'.repeat(82) + '😀' + 'z'.repeat(10000) + '\fslot\r';
  const pages = paginate(source, 'XML');
  assert.ok(pages.length > 3);
  assert.equal(pages.map(p => source.slice(p.start, p.end)).join(''), source);
  assert.equal(pages.flatMap(p => p.lines.map(l => source.slice(l.start, l.end))).join(''), source);
  const doc = textDocument(source, 'XML');
  assert.equal(doc.search('zoë').length, 1);
  assert.deepEqual(doc.search('e').slice(-1), doc.search('e\u0301'));
  assert.equal(doc.search('😀')[0].rects[0][2] - doc.search('😀')[0].rects[0][0], 36);
  assert.equal(doc.search('slot')[0].page, pages.length - 1);
  assert.equal(textDocument('x'.repeat(82)+'woord', 'Tekst').search('woord')[0].rects.length, 2);
  assert.deepEqual(textDocument('abc\fdef', 'Tekst').search('abc def').map(h => h.page), [0,1]);
  assert.throws(() => textDocument('z'.repeat(2001), 'Tekst').search('z'));
});

test('click selection stops before XML markup or HL7 separators', () => {
  for (const text of ['<a>ABC</a>', 'PID|ABC|', 'id="ABC"', '{"id":"ABC"}']) {
    const glyphs = Array.from(text, (_, i) => ({ start:i, end:i+1, line:0, rect:[i*10, 0, i*10+10, 10] }));
    const x = text.indexOf('ABC')*10, p = [x+15, 5];
    assert.deepEqual(selection({ text, glyphs, width:300, height:50, source:true }, p, p), [[x-2,0,x+32,12]]);
  }
});
