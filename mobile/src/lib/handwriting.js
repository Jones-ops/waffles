// Handwriting layout: seeded "natural" wobble and page splitting.
// Pure JS (no React Native imports) so it can be unit-tested with Node.

/** mulberry32: tiny, fast, deterministic PRNG. Same seed → same sequence on every device. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mix the letter seed with a word's position so each word gets its own stable random values. */
function wordRandom(seed, index) {
  return mulberry32((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
}

const range = (rand, max) => (rand() * 2 - 1) * max;

/**
 * Per-word transform: rotation ±1.5°, baseline wobble ±2px, letter-spacing variation.
 * Returns zeros when the effect is off.
 */
export function wordJitter(seed, index, enabled = true) {
  if (!enabled) return { rotate: 0, translateY: 0, letterSpacing: 0 };
  const rand = wordRandom(seed || 1, index);
  return {
    rotate: range(rand, 1.5),
    translateY: range(rand, 2),
    letterSpacing: range(rand, 0.5),
  };
}

/**
 * Greedy word-wrap by estimated character count. Keeps paragraph breaks as
 * empty lines. Words longer than a line are hard-split.
 * Each line is an array of { text, index } where index is the word's global
 * position (used for the jitter seed).
 */
export function wrapText(text, charsPerLine, startIndex = 0) {
  const lines = [];
  let index = startIndex;
  const paragraphs = (text || '').replace(/\r\n?/g, '\n').split('\n');

  paragraphs.forEach((para, p) => {
    const words = para.split(/[ \t]+/).filter(Boolean);
    if (words.length === 0) {
      if (p < paragraphs.length - 1 || lines.length) lines.push([]);
      return;
    }
    let line = [];
    let used = 0;
    for (let word of words) {
      while (word.length > charsPerLine) {
        if (line.length) {
          lines.push(line);
          line = [];
          used = 0;
        }
        lines.push([{ text: word.slice(0, charsPerLine), index: index++ }]);
        word = word.slice(charsPerLine);
      }
      if (!word) continue;
      const needed = used === 0 ? word.length : used + 1 + word.length;
      if (needed > charsPerLine && line.length) {
        lines.push(line);
        line = [];
        used = 0;
      }
      line.push({ text: word, index: index++ });
      used = used === 0 ? word.length : used + 1 + word.length;
    }
    if (line.length) lines.push(line);
  });

  // Drop trailing blank lines.
  while (lines.length && lines[lines.length - 1].length === 0) lines.pop();
  return { lines, nextIndex: index };
}

/**
 * Measure the page: how many characters fit per line and lines per page.
 * pageWidth/pageHeight are the paper's inner size in px.
 */
export function measurePage({ pageWidth, pageHeight, fontSize, widthFactor, lineHeightRatio = 1.55 }) {
  const lineHeight = Math.round(fontSize * lineHeightRatio);
  const charsPerLine = Math.max(8, Math.floor(pageWidth / (fontSize * widthFactor)));
  const linesPerPage = Math.max(4, Math.floor(pageHeight / lineHeight));
  return { lineHeight, charsPerLine, linesPerPage };
}

/**
 * Split a letter into pages.
 * Page 1 starts with the greeting line (+ a blank line); the closing and
 * signature always sit together at the end and move to a new page if needed.
 *
 * Returns pages: [{ lines: [{ kind: 'greeting'|'body'|'closing'|'signature'|'blank', words: [...] }] }]
 */
export function paginateLetter({ greeting, body, closing, signature }, { charsPerLine, linesPerPage }) {
  const all = [];
  let next = 0;

  const add = (kind, text) => {
    const { lines, nextIndex } = wrapText(text, charsPerLine, next);
    next = nextIndex;
    lines.forEach((words) => all.push({ kind: words.length ? kind : 'blank', words }));
  };

  if (greeting && greeting.trim()) {
    add('greeting', greeting.trim());
    all.push({ kind: 'blank', words: [] });
  }
  add('body', body || '');

  const tail = [];
  if ((closing && closing.trim()) || (signature && signature.trim())) {
    tail.push({ kind: 'blank', words: [] });
    if (closing && closing.trim()) {
      const { lines, nextIndex } = wrapText(closing.trim(), charsPerLine, next);
      next = nextIndex;
      lines.forEach((words) => tail.push({ kind: 'closing', words }));
    }
    if (signature && signature.trim()) {
      const { lines, nextIndex } = wrapText(signature.trim(), charsPerLine, next);
      next = nextIndex;
      lines.forEach((words) => tail.push({ kind: 'signature', words }));
    }
  }

  const pages = [];
  for (let i = 0; i < all.length; i += linesPerPage) {
    const lines = all.slice(i, i + linesPerPage);
    // Don't start a page with a blank line.
    while (pages.length && lines.length && lines[0].kind === 'blank') lines.shift();
    if (lines.length) pages.push({ lines });
  }
  if (pages.length === 0) pages.push({ lines: [] });

  if (tail.length) {
    const last = pages[pages.length - 1];
    if (last.lines.length + tail.length <= linesPerPage) {
      last.lines.push(...tail);
    } else {
      // Keep closing + signature together on a fresh page (without the leading blank).
      pages.push({ lines: tail.slice(1) });
    }
  }
  return pages;
}

/** Plain text of a page, for screen readers. */
export function pageText(page) {
  return page.lines
    .map((l) => l.words.map((w) => w.text).join(' '))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
