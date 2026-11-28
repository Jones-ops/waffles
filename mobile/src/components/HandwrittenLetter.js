import { memo, useMemo, useState } from 'react';
import { PixelRatio, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { PaperSheet } from './PaperSheet';
import { colors, fonts } from '../theme/tokens';
import { fontFor, inkFor, paperFor, sizeFor, signatureFontFor } from '../theme/stationery';
import { useReducedMotion } from 'react-native-reanimated';
import { PageCurl } from './PageCurl';
import { measurePage, paginateLetter, pageText, wordJitter } from '../lib/handwriting';

const PAGE_RATIO = 1.38; // height / width, close to A5
const PAD_X = 26;
const PAD_TOP = 28;
const PAD_BOTTOM = 30;

/** Font size and page metrics for a letter style at a given paper width. */
export function useLetterMetrics(style, paperWidth) {
  return useMemo(() => {
    const font = fontFor(style.font);
    // We size letter text ourselves (allowFontScaling off) so pagination can
    // account for the user's Dynamic Type / font scale setting.
    const fontScale = Math.min(PixelRatio.getFontScale(), 1.6);
    const fontSize = Math.round(sizeFor(style.fontSize).px * font.sizeBoost * fontScale);
    const pageHeight = Math.round(paperWidth * PAGE_RATIO);
    const m = measurePage({
      pageWidth: paperWidth - PAD_X * 2,
      pageHeight: pageHeight - PAD_TOP - PAD_BOTTOM,
      fontSize,
      widthFactor: font.widthFactor,
    });
    return { ...m, fontSize, pageHeight, font };
  }, [style.font, style.fontSize, paperWidth]);
}

const Word = memo(function Word({ text, index, seed, natural, fontFamily, fontSize, color, gap }) {
  const j = wordJitter(seed, index, natural);
  return (
    <Text
      allowFontScaling={false}
      style={{
        fontFamily,
        fontSize,
        color,
        letterSpacing: j.letterSpacing,
        marginRight: gap,
        transform: [{ translateY: j.translateY }, { rotate: `${j.rotate}deg` }],
      }}
    >
      {text}
    </Text>
  );
});

/** One page of handwriting on paper. Screen readers get the page as plain text. */
export const HandwrittenPage = memo(function HandwrittenPage({ page, style, metrics, width, pageNumber, pageCount }) {
  const ink = inkFor(style.inkColor).color;
  const sigFont = signatureFontFor(style.font);
  const seed = style.seed || 1;
  const natural = style.naturalEffect !== false;
  const { lineHeight, fontSize, pageHeight, font } = metrics;
  const gap = fontSize * 0.3;

  return (
    <PaperSheet
      paper={style.paper}
      lineHeight={lineHeight}
      ruleTop={PAD_TOP}
      marginLeft={PAD_X}
      style={{ width, height: pageHeight }}
      accessible
      accessibilityLabel={`${pageCount > 1 ? `Page ${pageNumber} of ${pageCount}. ` : ''}${pageText(page)}`}
    >
      <View style={styles.page} importantForAccessibility="no-hide-descendants">
        {page.lines.map((line, i) => {
          const isSig = line.kind === 'signature';
          const right = line.kind === 'closing' || isSig;
          return (
            <View key={i} style={[styles.line, { height: lineHeight }, right && styles.lineRight]}>
              {line.words.map((w) => (
                <Word
                  key={w.index}
                  text={w.text}
                  index={w.index}
                  seed={seed}
                  natural={natural}
                  fontFamily={isSig ? sigFont.family : font.family}
                  fontSize={isSig ? Math.round(fontSize * (sigFont.sizeBoost / font.sizeBoost) * 1.1) : fontSize}
                  color={ink}
                  gap={gap}
                />
              ))}
            </View>
          );
        })}
      </View>
      {pageCount > 1 && (
        <Text style={styles.pageNumber} allowFontScaling={false} importantForAccessibility="no">
          {pageNumber} / {pageCount}
        </Text>
      )}
    </PaperSheet>
  );
});

/** Paper width and pages for a letter on this screen. */
export function useLetterPages(letter) {
  const { width } = useWindowDimensions();
  const paperWidth = Math.min(width - 32, 520);
  const metrics = useLetterMetrics(letter.style, paperWidth);
  const pages = useMemo(
    () =>
      paginateLetter(
        { greeting: letter.greeting, body: letter.body, closing: letter.closing, signature: letter.signature },
        metrics
      ),
    [letter.greeting, letter.body, letter.closing, letter.signature, metrics]
  );
  return { pages, metrics, paperWidth, screenWidth: width };
}

/**
 * A full letter: paginated handwriting. Pages turn with a page-curl drag;
 * with reduced motion on they page with a plain horizontal swipe instead.
 */
export function HandwrittenLetter({ letter, header, footer, onPageChange }) {
  const reduceMotion = useReducedMotion();
  const { pages, metrics, paperWidth, screenWidth } = useLetterPages(letter);
  const [page, setPage] = useState(0);

  const changePage = (p) => {
    setPage(p);
    onPageChange?.(p);
  };

  const renderPage = (p, i) => (
    <HandwrittenPage
      key={i}
      page={p}
      style={letter.style}
      metrics={metrics}
      width={paperWidth}
      pageNumber={i + 1}
      pageCount={pages.length}
    />
  );

  return (
    <View>
      {header}
      {reduceMotion || pages.length === 1 ? (
        <ScrollView
          horizontal
          pagingEnabled
          scrollEnabled={pages.length > 1}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => changePage(Math.round(e.nativeEvent.contentOffset.x / screenWidth))}
        >
          {pages.map((p, i) => (
            <View key={i} style={{ width: screenWidth, alignItems: 'center', paddingVertical: 8 }}>
              {renderPage(p, i)}
            </View>
          ))}
        </ScrollView>
      ) : (
        <View style={styles.curlWrap}>
          <PageCurl
            pages={pages.map(renderPage)}
            width={paperWidth}
            height={metrics.pageHeight}
            index={page}
            onIndexChange={changePage}
            paperColor={paperFor(letter.style.paper).color}
          />
        </View>
      )}
      {footer}
      {pages.length > 1 && (
        <View style={styles.dots} accessibilityElementsHidden>
          {pages.map((_, i) => (
            <View key={i} style={[styles.dot, i === page && styles.dotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: PAD_TOP, paddingHorizontal: PAD_X },
  line: { flexDirection: 'row', alignItems: 'flex-end', overflow: 'visible' },
  lineRight: { justifyContent: 'flex-end' },
  pageNumber: {
    position: 'absolute',
    bottom: 10,
    alignSelf: 'center',
    fontFamily: fonts.bodyItalic,
    fontSize: 12,
    color: colors.textOnPaperMuted,
  },
  curlWrap: { alignItems: 'center', paddingVertical: 8 },
  dots: { flexDirection: 'row', justifyContent: 'center', marginTop: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, marginHorizontal: 4, backgroundColor: 'rgba(245, 233, 211, 0.35)' },
  dotActive: { backgroundColor: colors.brassHighlight },
});
