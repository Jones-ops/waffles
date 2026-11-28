// Stationery catalogue. The ids must match the database checks in
// supabase/migrations/*_waffles_mvp.sql (is_valid_style).

// widthFactor ≈ average glyph width / font size. Used to estimate how many
// characters fit on a line when splitting letters into pages. Slightly
// generous so lines never overflow the paper.
export const FONTS = [
  { id: 'caveat', family: 'Caveat', label: 'Caveat', widthFactor: 0.44, sizeBoost: 1.15 },
  { id: 'homemadeApple', family: 'HomemadeApple', label: 'Homemade Apple', widthFactor: 0.66, sizeBoost: 0.8 },
  { id: 'dancingScript', family: 'DancingScript', label: 'Dancing Script', widthFactor: 0.47, sizeBoost: 1.05 },
  { id: 'indieFlower', family: 'IndieFlower', label: 'Indie Flower', widthFactor: 0.52, sizeBoost: 0.95 },
  { id: 'shadowsIntoLight', family: 'ShadowsIntoLight', label: 'Shadows Into Light', widthFactor: 0.48, sizeBoost: 1.0 },
  { id: 'reenieBeanie', family: 'ReenieBeanie', label: 'Reenie Beanie', widthFactor: 0.4, sizeBoost: 1.25 },
];

export const INKS = [
  { id: 'black', label: 'Black', color: '#1B1B1B' },
  { id: 'navy', label: 'Navy', color: '#1F2A44' },
  { id: 'sepia', label: 'Sepia', color: '#704214' },
  { id: 'forest', label: 'Forest green', color: '#1F4D2B' },
  { id: 'burgundy', label: 'Burgundy', color: '#6B1626' },
  { id: 'violet', label: 'Violet', color: '#4B2C6B' },
];

export const PAPERS = [
  { id: 'cream', label: 'Cream', color: '#F7F0E1', edge: '#E9DDC4' },
  { id: 'lined', label: 'Lined', color: '#F8F3E6', edge: '#E6DCC6', rule: 'rgba(70, 110, 160, 0.28)', margin: 'rgba(180, 60, 60, 0.35)' },
  { id: 'grid', label: 'Grid', color: '#F6F4EC', edge: '#E2DFD2', rule: 'rgba(70, 120, 150, 0.2)' },
  { id: 'parchment', label: 'Parchment', color: '#EFE0BE', edge: '#D9C394' },
  { id: 'aged', label: 'Aged', color: '#EBDCB9', edge: '#C9A877', torn: true },
];

export const FONT_SIZES = [
  { id: 'small', label: 'Small', px: 18 },
  { id: 'medium', label: 'Medium', px: 22 },
  { id: 'large', label: 'Large', px: 27 },
];

// How the letter reveals itself as the reader opens it (the sender chooses).
export const REVEALS = [
  { id: 'inkBleed', label: 'Ink bleed', hint: 'Each word soaks into the paper in turn' },
  { id: 'handwritten', label: 'Written out', hint: 'Words appear one by one, at writing pace' },
  { id: 'fade', label: 'Gentle fade', hint: 'The whole page fades in' },
  { id: 'none', label: 'All at once', hint: 'No animation' },
];

export const DEFAULT_STYLE = {
  font: 'caveat',
  signatureFont: 'auto',
  reveal: 'inkBleed',
  inkColor: 'navy',
  paper: 'cream',
  fontSize: 'medium',
  naturalEffect: true,
};

const byId = (list, id, fallback) => list.find((x) => x.id === id) || list.find((x) => x.id === fallback);

export const fontFor = (id) => byId(FONTS, id, 'caveat');
export const inkFor = (id) => byId(INKS, id, 'navy');
export const paperFor = (id) => byId(PAPERS, id, 'cream');
export const sizeFor = (id) => byId(FONT_SIZES, id, 'medium');

/**
 * The signature's handwriting: the sender's choice, or by default ('auto') a
 * flowing script that differs from the body font.
 */
export function signatureFontFor(bodyFontId, signatureFontId = 'auto') {
  if (signatureFontId && signatureFontId !== 'auto') return fontFor(signatureFontId);
  return bodyFontId === 'dancingScript' ? fontFor('homemadeApple') : fontFor('dancingScript');
}
