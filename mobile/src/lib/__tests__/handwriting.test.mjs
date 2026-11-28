// node --test src/lib/__tests__
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, wordJitter, wrapText, paginateLetter, measurePage, pageText } from '../handwriting.js';

test('PRNG and jitter are deterministic and within bounds', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());

  for (let i = 0; i < 500; i++) {
    const j = wordJitter(123456, i);
    assert.ok(Math.abs(j.rotate) <= 1.5);
    assert.ok(Math.abs(j.translateY) <= 2);
    assert.ok(Math.abs(j.letterSpacing) <= 0.5);
    assert.deepEqual(j, wordJitter(123456, i));
  }
  assert.notDeepEqual(wordJitter(1, 0), wordJitter(2, 0));
  assert.deepEqual(wordJitter(5, 3, false), { rotate: 0, translateY: 0, letterSpacing: 0 });
});

test('wrapText respects width, paragraphs and long words', () => {
  const { lines } = wrapText('the quick brown fox jumps over\n\nthe lazy dog', 10);
  const text = lines.map((l) => l.map((w) => w.text).join(' '));
  assert.deepEqual(text, ['the quick', 'brown fox', 'jumps over', '', 'the lazy', 'dog']);
  for (const t of text) assert.ok(t.length <= 10);

  const long = wrapText('a supercalifragilistic word', 8).lines.map((l) => l.map((w) => w.text).join(' '));
  assert.deepEqual(long, ['a', 'supercal', 'ifragili', 'stic', 'word']);

  const idx = wrapText('one two three', 100).lines[0].map((w) => w.index);
  assert.deepEqual(idx, [0, 1, 2]);
});

test('paginateLetter splits long letters and keeps closing with signature', () => {
  const body = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ');
  const pages = paginateLetter(
    { greeting: 'Dear Ben,', body, closing: 'With love,', signature: 'Ada' },
    { charsPerLine: 20, linesPerPage: 12 }
  );
  assert.ok(pages.length > 1);
  for (const p of pages) assert.ok(p.lines.length <= 12, `page has ${p.lines.length} lines`);
  assert.equal(pages[0].lines[0].kind, 'greeting');
  const last = pages[pages.length - 1].lines;
  assert.equal(last[last.length - 1].kind, 'signature');
  assert.equal(last[last.length - 2].kind, 'closing');
  for (const p of pages.slice(1)) assert.notEqual(p.lines[0].kind, 'blank');

  // Every body word appears exactly once, in order.
  const words = pages.flatMap((p) => p.lines.filter((l) => l.kind === 'body').flatMap((l) => l.words.map((w) => w.text)));
  assert.equal(words.join(' '), body);
});

test('short letter fits on one page; empty letter still yields a page', () => {
  const m = measurePage({ pageWidth: 320, pageHeight: 440, fontSize: 22, widthFactor: 0.44 });
  const pages = paginateLetter({ greeting: 'Hi,', body: 'Short note.', closing: 'Bye', signature: 'A' }, m);
  assert.equal(pages.length, 1);
  assert.match(pageText(pages[0]), /^Hi,\n\nShort note\.\n\nBye\nA$/);
  assert.equal(paginateLetter({ body: '' }, m).length, 1);
});
