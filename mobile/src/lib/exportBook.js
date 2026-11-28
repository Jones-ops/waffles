// Export letters as PDF: a single letter, or the whole correspondence as a
// "book". The PDF uses the same handwriting fonts (embedded), ink, paper and
// the same seeded wobble as the app. Disappearing letters are never exported.
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { encode } from 'base64-arraybuffer';
import { supabase } from './supabase';
import { AppError } from './api';
import { fontAssets } from '../theme/fonts';
import { fontFor, inkFor, paperFor, signatureFontFor, sizeFor } from '../theme/stationery';
import { wordJitter } from './handwriting';

const A5 = { width: 420, height: 595 }; // points

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new AppError(error.message || 'Couldn’t prepare the export.', error.hint || 'export_failed');
  return data;
}

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const fontCache = {};
async function fontFace(family) {
  if (fontCache[family]) return fontCache[family];
  const mod = fontAssets[family];
  if (!mod) return '';
  const [asset] = await Asset.loadAsync(mod);
  const bytes = await new File(asset.localUri || asset.uri).arrayBuffer();
  fontCache[family] = `@font-face{font-family:'${family}';src:url(data:font/ttf;base64,${encode(bytes)}) format('truetype');}`;
  return fontCache[family];
}

/** Words wrapped in spans carrying the letter's seeded wobble (same as on screen). */
function handwrite(text, seed, natural, counter) {
  return esc(text)
    .split('\n')
    .map((line) =>
      line
        .split(/[ \t]+/)
        .filter(Boolean)
        .map((word) => {
          const j = wordJitter(seed, counter.i++, natural);
          return `<span class="w" style="transform:translateY(${j.translateY.toFixed(2)}px) rotate(${j.rotate.toFixed(2)}deg);letter-spacing:${j.letterSpacing.toFixed(2)}px">${word}</span>`;
        })
        .join(' ')
    )
    .join('<br/>');
}

async function photoUrl(photo) {
  if (!photo?.path) return null;
  const { data } = await supabase.storage.from('letter-photos').createSignedUrl(photo.path, 600);
  return data?.signedUrl || null;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

async function letterHtml(letter) {
  const style = letter.style || {};
  const font = fontFor(style.font);
  const sig = signatureFontFor(style.font, style.signatureFont);
  const ink = inkFor(style.inkColor).color;
  const paper = paperFor(style.paper);
  const size = Math.round(sizeFor(style.fontSize).px * font.sizeBoost * 0.75); // px → pt-ish for A5
  const natural = style.naturalEffect !== false;
  const seed = style.seed || 1;
  const counter = { i: 0 };
  const greeting = letter.greeting ? handwrite(letter.greeting, seed, natural, counter) : '';
  const body = handwrite(letter.body || '', seed, natural, counter);
  const closing = letter.closing ? handwrite(letter.closing, seed, natural, counter) : '';
  const signature = letter.signature ? handwrite(letter.signature, seed, natural, counter) : '';
  const img = await photoUrl(letter.photo);
  const rules =
    paper.id === 'lined'
      ? `background-image:repeating-linear-gradient(transparent 0 ${size * 1.55 - 1}px, ${paper.rule} ${size * 1.55 - 1}px ${size * 1.55}px);`
      : paper.id === 'grid'
        ? `background-image:linear-gradient(${paper.rule} 1px, transparent 1px),linear-gradient(90deg, ${paper.rule} 1px, transparent 1px);background-size:14px 14px;`
        : '';

  return `
  <section class="page" style="background-color:${paper.color};${rules}box-shadow: inset 0 0 60px ${paper.edge};">
    <div class="meta">${esc(letter.isMine ? 'You wrote' : `From ${letter.senderName}`)} · ${esc(formatDate(letter.deliveredAt || letter.sentAt))}</div>
    ${img ? `<img class="photo" src="${esc(img)}"/>` : ''}
    <div class="text" style="font-family:'${font.family}';font-size:${size}px;line-height:${(size * 1.55).toFixed(1)}px;color:${ink}">
      ${greeting ? `<p>${greeting}</p>` : ''}
      <p>${body}</p>
      ${closing ? `<p class="right">${closing}</p>` : ''}
      ${signature ? `<p class="right" style="font-family:'${sig.family}';font-size:${Math.round(size * 1.15)}px">${signature}</p>` : ''}
    </div>
    ${letter.music ? `<div class="song">♪ ${esc(letter.music.title)} — ${esc(letter.music.artist)} <span>(Spotify)</span></div>` : ''}
  </section>`;
}

async function documentHtml(sections, letters, cover) {
  const families = new Set(['PlayfairDisplay-Bold', 'Lora-Italic']);
  letters.forEach((l) => {
    families.add(fontFor(l.style?.font).family);
    families.add(signatureFontFor(l.style?.font, l.style?.signatureFont).family);
  });
  const faces = (await Promise.all([...families].map(fontFace))).join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"/>
<style>
${faces}
@page { size: A5; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: ${A5.width}pt; min-height: ${A5.height}pt; padding: 34pt 30pt; page-break-after: always; position: relative; overflow: hidden; }
.cover { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; background: #3A2414; color: #F5E9D3; }
.cover h1 { font-family: 'PlayfairDisplay-Bold'; font-size: 34pt; margin: 0 0 10pt; }
.cover p { font-family: 'Lora-Italic'; font-size: 12pt; margin: 4pt 0; color: #E3C88D; }
.meta { font-family: 'Lora-Italic'; font-size: 8pt; color: #6B5B4A; margin-bottom: 14pt; }
.text p { margin: 0 0 0.9em; }
.right { text-align: right; }
.w { display: inline-block; }
.photo { float: right; width: 120pt; margin: 0 0 10pt 12pt; padding: 6pt 6pt 18pt; background: #FBF8F1; transform: rotate(3deg); box-shadow: 2pt 3pt 6pt rgba(0,0,0,0.25); }
.song { position: absolute; bottom: 22pt; left: 30pt; right: 30pt; font-family: 'Lora-Italic'; font-size: 9pt; color: #4A3A2A; }
.song span { color: #1DB954; }
</style></head><body>
${cover || ''}
${sections.join('\n')}
</body></html>`;
}

async function share(uri, title) {
  if (!(await Sharing.isAvailableAsync())) throw new AppError('Sharing isn’t available on this device.', 'no_share');
  await Sharing.shareAsync(uri, { dialogTitle: title, mimeType: uri.endsWith('.pdf') ? 'application/pdf' : 'image/png', UTI: uri.endsWith('.pdf') ? 'com.adobe.pdf' : 'public.png' });
}

/** One letter as a PDF. */
export async function exportLetterPdf(letter) {
  if (letter.willFade) throw new AppError('Disappearing letters can’t be exported.', 'ephemeral');
  const html = await documentHtml([await letterHtml(letter)], [letter]);
  const { uri } = await Print.printToFileAsync({ html, width: A5.width, height: A5.height });
  await share(uri, 'Save this letter');
}

/** The visible letter page as an image. viewRef: ref to the view to capture. */
export async function shareLetterImage(viewRef, letter) {
  if (letter.willFade) throw new AppError('Disappearing letters can’t be exported.', 'ephemeral');
  const uri = await captureRef(viewRef, { format: 'png', quality: 1, result: 'tmpfile' });
  await share(uri, 'Share this letter');
}

/** The whole correspondence as a PDF book, oldest letter first. */
export async function exportCorrespondenceBook(correspondenceId) {
  const book = await rpc('export_correspondence', { p_correspondence_id: correspondenceId });
  if (!book.letters.length) throw new AppError('There are no letters to put in a book yet.', 'empty');
  const first = book.letters[0];
  const last = book.letters[book.letters.length - 1];
  const cover = `<section class="page cover">
    <h1>Letters</h1>
    <p>${esc(book.me || 'You')} &amp; ${esc(book.partner || 'your correspondent')}</p>
    <p>${esc(formatDate(first.deliveredAt))} — ${esc(formatDate(last.deliveredAt))}</p>
    <p>${book.letters.length} ${book.letters.length === 1 ? 'letter' : 'letters'}</p>
  </section>`;
  const sections = [];
  for (const letter of book.letters) sections.push(await letterHtml(letter));
  const html = await documentHtml(sections, book.letters, cover);
  const { uri } = await Print.printToFileAsync({ html, width: A5.width, height: A5.height });
  await share(uri, 'Your book of letters');
  return book.letters.length;
}
