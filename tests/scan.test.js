import test from 'node:test';
import assert from 'node:assert/strict';
import mupdf from 'mupdf';
import { identifyInput } from '../src/input.js';
import { open, readPage } from '../src/document.js';

// Two uncompressed 32 x 24 grayscale pages with distinct pixel values.
function twoPages() {
  const size = 32 * 24;
  const block = 2 + 9 * 12 + 4;
  const bytes = Buffer.alloc(8 + 2 * (block + size));
  bytes.write('II');
  bytes.writeUInt16LE(42, 2);
  bytes.writeUInt32LE(8, 4);
  for (let i=0; i<2; i++) {
    const start = 8 + i * block, pixels = 8 + block * 2 + i * size;
    const entries = [[256,32], [257,24], [258,8], [259,1], [262,1],
      [273,pixels], [277,1], [278,24], [279,size]];
    bytes.writeUInt16LE(entries.length, start);
    for (const [j, [tag,value]] of entries.entries()) {
      const field = start + 2 + j * 12;
      bytes.writeUInt16LE(tag, field);
      bytes.writeUInt16LE(tag === 273 ? 4 : 3, field+2);
      bytes.writeUInt32LE(1, field+4);
      bytes.writeUInt32LE(value, field+8);
    }
    bytes.writeUInt32LE(i ? 0 : start+block, start+block-4);
    bytes.fill(i ? 200 : 50, pixels, pixels+size);
  }
  return bytes;
}

test('TIFF keeps every page available for separate review', () => {
  const bytes = twoPages();
  const { mime } = identifyInput(bytes, 'dat');
  const doc = open(bytes, mime);
  try {
    assert.equal(doc.countPages(), 2);
    const first = readPage(doc, 0), second = readPage(doc, 1);
    assert.ok(first.scan && second.scan);
    assert.notDeepEqual(first.png, second.png);
    assert.equal(second.text, '');
  } finally { doc.destroy(); }
});

test('JPEG and PNG open by signature without a text layer, reject animated PNG', () => {
  const image = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0,0,100,64], false);
  image.clear(220);
  try {
    for (const [bytes, format] of [[image.asJPEG(90), 'JPEG'], [image.asPNG(), 'PNG']]) {
      const input = identifyInput(bytes, 'bin');
      assert.equal(input.format, format);
      const doc = open(bytes, input.mime);
      try {
        const scan = readPage(doc, 0);
        assert.ok(scan.scan && scan.png.length);
        assert.equal(scan.glyphs.length, 0);
      } finally { doc.destroy(); }
    }
    const animated = Buffer.from(image.asPNG());
    animated.write('acTL', 12);
    assert.throws(() => identifyInput(animated), {code:'animation'});
  } finally { image.destroy(); }
});
