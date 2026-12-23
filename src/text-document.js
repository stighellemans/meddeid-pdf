import { InputError, maxPages } from './input.js';
import { spans, spanRects } from './geometry.js';
import { medicalInfo } from './medical.js';

// Fixed A4 raster. Page breaks, masks and detection all refer to the same
// UTF-16 ranges. Soft wrapping and indentation never modify the source.
const width = 1488, height = 2105, left = 72, top = 72;
const cell = 16, columns = 84, lineHeight = 43, rows = 45;
const segments = new Intl.Segmenter('nl', { granularity: 'grapheme' });
const wide = /[\p{Extended_Pictographic}\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}\p{Script=Hangul}]/u;
const special = /[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u;
const isBreak = c => /^[\r\n\f\u2028\u2029]/.test(c);
const cells = (c, x) => c === '\t' ? 4 - x % 4 : wide.test(c) ? 2 : 1;
const markup = format => format === 'XML' || format === 'HTML';

export function paginate(text, format) {
  const pages = [];
  let lines = [], start = 0, col = 0, indent = 0, depth = 0;
  let tag = false, quote = '', opening = false;
  const json = format === 'JSON' || format === 'JSONL';
  let escape = false;
  function flush(end) {
    if (!lines.length) return;
    if (pages.length >= maxPages) throw new InputError('pages');
    pages.push({ start: lines[0].start, end, lines });
    lines = [];
  }
  function line(end, newPage = false) {
    lines.push({ start, end, indent, tag, quote, escape });
    if (newPage || lines.length === rows) flush(end);
    start = end;
    col = indent = 0;
  }
  for (const { segment: c, index } of segments.segment(text)) {
    if (c.length > 128) throw new InputError('encoding');
    if (isBreak(c)) {
      line(index + c.length, c === '\f');
      continue;
    }
    const xml = markup(format);
    if (json && !quote) {
      const closing = c === '}' || c === ']';
      if (closing) depth = Math.max(0, depth - 1);
      if (index > start && (/[{[,]/.test(text[index-1]) || (closing && !/\s/.test(text[index-1])))) {
        line(index);
        col = indent = Math.min(16, 2 * depth);
      }
    }
    if (xml && !quote && c === '<') {
      const closing = text[index + 1] === '/';
      if (closing) depth = Math.max(0, depth - 1);
      if (index > start && text[index - 1] === '>') {
        line(index);
        col = indent = Math.min(12, depth * 2);
      }
    }
    if (col + cells(c, col) > columns) line(index);
    // Lexical hints for colour and indentation only. Never parse markup,
    // dereference URLs, expand entities, or remove tags or comments.
    if (json) {
      if (escape) escape = false;
      else if (quote && c === '\\') escape = true;
      else if (c === '"') quote = quote ? '' : c;
      else if (!quote && (c === '{' || c === '[')) depth++;
    } else if (xml) {
      if (quote) {
        if (quote === c) quote = '';
      } else if (c === '<') {
        tag = true;
        opening = !/[?!/]/.test(text[index + 1]);
      } else if (tag && (c === '"' || c === "'")) quote = c;
      else if (c === '>') {
        if (tag && opening && text[index - 1] !== '/') depth++;
        tag = false;
      }
    }
    col += cells(c, col);
  }
  if (start < text.length) line(text.length);
  flush(text.length);
  return pages;
}

function read(text, layout, format, render) {
  const canvas = render && new OffscreenCanvas(width, height);
  const ctx = canvas && canvas.getContext('2d', { alpha: false });
  if (ctx) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.font = '26px monospace';
    ctx.textAlign = 'left';
  }
  const glyphs = [];
  for (const [line, row] of layout.lines.entries()) {
    let { indent: col, tag, quote, escape } = row;
    const y = top + line * lineHeight;
    for (const { segment: c, index } of segments.segment(text.slice(row.start, row.end))) {
      if (isBreak(c)) continue;
      const x = left + col * cell;
      const size = cells(c, col) * cell;
      col += size / cell;
      if (c === ' ' || c === '\t') continue;
      const start = row.start + index - layout.start;
      glyphs.push({ line, start, end: start + c.length, rect: [x, y, x + size, y + lineHeight] });
      if (!ctx) continue;
      if (markup(format) && c === '<' && !quote) tag = true;
      const control = special.test(c) || c === '\v' || c === '\x1c';
      const accent = tag || (format === 'HL7' && (index < 3 || /[|^~&]/.test(c))) ||
        (format.startsWith('JSON') && !quote && /[{}\[\],:]/.test(c));
      ctx.fillStyle = control ? '#a64c11' : quote && tag ? '#884510' : accent ? '#006963' : '#172f40';
      // Constrain the actual ink, including fallback fonts and combining marks,
      // to the very same rectangles used for review and export.
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, size, lineHeight);
      ctx.clip();
      ctx.fillText(control ? '·' : c, x, y + 31, size);
      ctx.restore();
      if (format.startsWith('JSON')) {
        if (escape) escape = false;
        else if (quote && c === '\\') escape = true;
        else if (c === '"') quote = quote ? '' : c;
      } else if (quote) {
        if (c === quote) quote = '';
      } else if (tag && (c === '"' || c === "'")) quote = c;
      else if (c === '>') tag = false;
    }
  }
  const info = {
    w: 595, h: 842, width, height, glyphs, source: true,
    text: text.slice(layout.start, layout.end),
  };
  if (canvas) info.bitmap = canvas.transferToImageBitmap();
  return info;
}

export function textDocument(text, format) {
  const pages = paginate(text, format);
  const { profile, embedded, items } = medicalInfo(text, format);
  let pageIndex = 0;
  const outline = items.map(({ title, offset }) => {
    while (offset >= pages[pageIndex].end) pageIndex++;
    const row = pages[pageIndex].lines.findIndex(l => l.end > offset);
    return { title, page: pageIndex, y: (top + row * lineHeight) / height };
  });
  return {
    details: { profile, embedded, outline },
    countPages: () => pages.length,
    page: index => read(text, pages[index], format, true),
    search(query) {
      const hits = [];
      let index = 0, page;
      for (const { start, length } of spans(text, query)) {
        const end = start + length;
        while (pages[index].end <= start) { index++; page = null; }
        while (index < pages.length && pages[index].start < end) {
          const layout = pages[index];
          const a = Math.max(start, layout.start), b = Math.min(end, layout.end);
          if (text.slice(a, b).trim()) {
            page ??= read(text, layout, format, false);
            const rects = spanRects(page, { start: a - layout.start, length: b - a });
            hits.push({ page: index, rects });
            if (hits.length > 2000) throw Error('Too many matches');
          }
          if (end <= layout.end) break;
          index++;
          page = null;
        }
      }
      return hits;
    },
  };
}
