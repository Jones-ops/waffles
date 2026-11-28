import { memo, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, PixelRatio, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { PaperSheet } from './PaperSheet';
import { colors, fonts } from '../theme/tokens';
import { fontFor, inkFor, paperFor, sizeFor, signatureFontFor } from '../theme/stationery';
import { useReducedMotion } from '../lib/motion';
import { PageCurl } from './PageCurl';
import { measurePage, paginateLetter, pageText, wordJitter } from '../lib/handwriting';

const PAGE_RATIO = 1.38; // height / width, close to A5
const PAD_X = 26;
const PAD_TOP = 28;
const PAD_BOTTOM = 30;

/**
 * How the sender chose to reveal the letter to the reader.
 *   inkBleed     each word soaks into the paper in turn (quick)
 *   handwritten  words appear one by one at writing pace
 *   fade         the whole page fades in
 *   none         everything at once
 */
const PACE = {
  inkBleed: { perWord: 35, min: 700, max: 2600, overlap: 3 },
  handwritten: { perWord: 240, min: 1200, max: 14000, overlap: 1 },
};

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

/** True while a screen reader is running (reveals are skipped so text is there at once). */
function useScreenReader() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setOn).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

const wordStyle = (j, fontFamily, fontSize, color, gap) => ({
  fontFamily,
  fontSize,
  color,
  letterSpacing: j.letterSpacing,
  marginRight: gap,
});

const Word = memo(function Word({ text, index, seed, natural, fontFamily, fontSize, color, gap }) {
  const j = wordJitter(seed, index, natural);
  return (
    <Text
      allowFontScaling={false}
      style={[wordStyle(j, fontFamily, fontSize, color, gap), { transform: [{ translateY: j.translateY }, { rotate: `${j.rotate}deg` }] }]}
    >
      {text}
    </Text>
  );
});

/** A word that appears when the page's reveal reaches it (order = its position on the page). */
function RevealWord({ text, index, order, seed, natural, fontFamily, fontSize, color, gap, progress, mode }) {
  const j = wordJitter(seed, index, natural);
  const overlap = PACE[mode]?.overlap ?? 1;
  const animated = useAnimatedStyle(() => {
    const local = Math.min(1, Math.max(0, (progress.value - order) / overlap));
    const ink = mode === 'inkBleed';
    return {
      opacity: local,
      transform: [
        { translateY: j.translateY },
        { translateX: ink ? 0 : -3 * (1 - local) },
        { rotate: `${j.rotate}deg` },
        // ink bleed: the word starts a touch soft and spread, then settles crisp
        { scale: ink ? 1 + 0.08 * (1 - local) : 1 },
      ],
    };
  });
  return (
    <Animated.Text allowFontScaling={false} style={[wordStyle(j, fontFamily, fontSize, color, gap), animated]}>
      {text}
    </Animated.Text>
  );
}

/**
 * One page of handwriting on paper. Screen readers always get the whole page
 * as plain text.
 *   reveal: null | 'inkBleed' | 'handwritten' | 'fade' | 'none'
 *   play:   start the reveal now (until then the page waits, blank)
 */
export const HandwrittenPage = memo(function HandwrittenPage({
  page,
  style,
  metrics,
  width,
  pageNumber,
  pageCount,
  reveal = null,
  play = false,
  onRevealed,
}) {
  const ink = inkFor(style.inkColor).color;
  const sigFont = signatureFontFor(style.font, style.signatureFont);
  const seed = style.seed || 1;
  const natural = style.naturalEffect !== false;
  const { lineHeight, fontSize, pageHeight, font } = metrics;
  const gap = fontSize * 0.3;
  const animating = reveal && reveal !== 'none';
  const perWord = reveal === 'inkBleed' || reveal === 'handwritten';
  const total = useMemo(() => page.lines.reduce((n, l) => n + l.words.length, 0), [page]);
  const progress = useSharedValue(0); // words revealed so far (or 0 → 1 for fade)

  useEffect(() => {
    if (!animating || !play) return undefined;
    const done = () => onRevealed?.();
    if (reveal === 'fade') {
      progress.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }, (f) => f && runOnJS(done)());
    } else {
      const pace = PACE[reveal];
      const duration = Math.min(pace.max, Math.max(pace.min, total * pace.perWord));
      progress.value = withTiming(total + pace.overlap, { duration, easing: Easing.linear }, (f) => f && runOnJS(done)());
    }
    return () => cancelAnimation(progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animating, play, reveal, total]);

  const finishNow = () => {
    cancelAnimation(progress);
    progress.value = reveal === 'fade' ? 1 : total + 3;
    onRevealed?.();
  };

  const fadeStyle = useAnimatedStyle(() => ({ opacity: reveal === 'fade' ? progress.value : 1 }));

  let order = 0;
  const content = (
    <Animated.View style={[styles.page, fadeStyle]} importantForAccessibility="no-hide-descendants">
      {page.lines.map((line, i) => {
        const isSig = line.kind === 'signature';
        const right = line.kind === 'closing' || isSig;
        return (
          <View key={i} style={[styles.line, { height: lineHeight }, right && styles.lineRight]}>
            {line.words.map((w) => {
              const props = {
                text: w.text,
                index: w.index,
                seed,
                natural,
                fontFamily: isSig ? sigFont.family : font.family,
                fontSize: isSig ? Math.round(fontSize * (sigFont.sizeBoost / font.sizeBoost) * 1.1) : fontSize,
                color: ink,
                gap,
              };
              const k = order++;
              return animating && perWord ? (
                <RevealWord key={w.index} {...props} order={k} progress={progress} mode={reveal} />
              ) : (
                <Word key={w.index} {...props} />
              );
            })}
          </View>
        );
      })}
    </Animated.View>
  );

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
      {animating && play ? (
        <Pressable onPress={finishNow} accessible={false} style={styles.fill}>
          {content}
        </Pressable>
      ) : (
        content
      )}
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
 * The reveal a reader should see: the sender's choice, unless the reader has
 * reduced motion or a screen reader on (then the text is simply there).
 */
export function useRevealFor(style, enabled) {
  const reduceMotion = useReducedMotion();
  const screenReader = useScreenReader();
  if (!enabled || reduceMotion || screenReader) return null;
  return style?.reveal || 'inkBleed';
}

/**
 * A full letter: paginated handwriting. Pages turn with a page-curl drag;
 * with reduced motion on they page with a plain horizontal swipe instead.
 *
 * reveal:      the reveal to play (from useRevealFor), or null for none
 * revealStart: start revealing (e.g. once the envelope opening has finished)
 */
export function HandwrittenLetter({ letter, header, footer, onPageChange, reveal = null, revealStart = true }) {
  const reduceMotion = useReducedMotion();
  const { pages, metrics, paperWidth, screenWidth } = useLetterPages(letter);
  const [page, setPage] = useState(0);
  const [revealed, setRevealed] = useState(() => new Set());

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
      reveal={reveal && !revealed.has(i) ? reveal : null}
      play={revealStart && i === page}
      onRevealed={() => setRevealed((s) => new Set(s).add(i))}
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
  fill: { flex: 1 },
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
