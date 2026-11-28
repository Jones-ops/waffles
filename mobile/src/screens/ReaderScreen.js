import { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ScreenCapture from 'expo-screen-capture';
import { useIsFocused } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../lib/motion';
import {
  WoodDesk,
  ScreenHeader,
  HandwrittenLetter,
  HandwrittenPage,
  LetterOpening,
  SkeletonLetter,
  ErrorState,
  BrassButton,
  ReplyClip,
  WaxSeal,
  PaperNote,
  Polaroid,
  RecordPlayer,
  Disintegrate,
  useLetterPages,
  useRevealFor,
} from '../components';
import { usePrefs } from '../store/prefs';
import { colors, fonts, springs } from '../theme/tokens';
import { paperFor } from '../theme/stationery';
import { deleteLetter, finishReading, getLetter, markLetterRead, setLetterFavorite, setLetterKept } from '../lib/api';
import { keys } from '../lib/queryClient';
import { haptics } from '../lib/haptics';
import { toast } from '../store/toast';
import { exportLetterPdf, shareLetterImage } from '../lib/exportBook';

/** Optimistic on/off toggle for a per-person mark (favourite, keep). */
function useLetterToggle(letterId, fn, field, onSettled) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value) => fn(letterId, value),
    onMutate: (value) => {
      qc.setQueryData(keys.letter(letterId), (old) => old && { ...old, [field]: value });
      haptics.medium();
    },
    onError: (err, value) => {
      qc.setQueryData(keys.letter(letterId), (old) => old && { ...old, [field]: !value });
      toast(err.message, 'error');
    },
    onSettled,
  });
}

// Height the clipped polaroid adds above the first page (frame + photo − overlap),
// so the opening animation hands off exactly where the page sits.
function photoOffset(photo) {
  if (!photo) return 0;
  const inner = 124 - 16;
  const ratio = photo.width && photo.height ? photo.height / photo.width : 0.75;
  const imgH = Math.min(Math.max(inner * ratio, inner * 0.6), inner * 1.4);
  return Math.round(imgH + 36 + 4 - 40);
}

export function ReaderScreen({ route, navigation }) {
  const { letterId, correspondenceId } = route.params;
  const query = useQuery({ queryKey: keys.letter(letterId), queryFn: () => getLetter(letterId) });
  // Once a letter has been shown, keep showing it: when it fades or is burned
  // the realtime refetch must not cut its ending animation short.
  const lastShown = useRef(null);
  if (query.data && !query.data.faded) lastShown.current = query.data;
  const letter = lastShown.current || query.data;

  const title = letter ? (letter.isMine ? 'Your letter' : `From ${letter.senderName}`) : 'Letter';
  const date = letter ? new Date(letter.deliveredAt || letter.sentAt).toLocaleDateString(undefined, { dateStyle: 'long' }) : undefined;

  return (
    <WoodDesk>
      <ScreenHeader title={title} subtitle={date} onBack={() => navigation.goBack()} />
      {lastShown.current ? (
        <ReaderContent letter={lastShown.current} correspondenceId={correspondenceId} navigation={navigation} />
      ) : query.isPending ? (
        <View style={styles.skeletonWrap}>
          <SkeletonLetter />
        </View>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : letter.faded ? (
        <View style={styles.faded}>
          <PaperNote title="Faded away" message="This letter was read and has faded away." />
        </View>
      ) : (
        <ReaderContent letter={letter} correspondenceId={correspondenceId} navigation={navigation} />
      )}
    </WoodDesk>
  );
}

function ReaderContent({ letter, correspondenceId, navigation }) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const reduceMotion = useReducedMotion();
  const { pages, metrics, paperWidth } = useLetterPages(letter);
  // The sender's chosen reveal, played for the recipient (not for the sender re-reading their own letter).
  const reveal = useRevealFor(letter.style, !letter.isMine);
  const focused = useIsFocused();
  const autoplaySongs = usePrefs((p) => p.autoplaySongs);

  // Decide once, from the state the letter was in when it arrived:
  // unread → the full envelope opening; already read → a quick seal-pop.
  const [phase, setPhase] = useState(() =>
    !letter.isMine && !letter.isRead && !reduceMotion ? 'opening' : 'simple'
  );
  const markedRef = useRef(false);
  const [ending, setEnding] = useState(null); // null | 'dust' | 'burn'
  const [exporting, setExporting] = useState(null); // null | 'image' | 'pdf'
  const pageRef = useRef(null);
  const leaveAction = useRef(null);
  const finished = useRef(false);
  const readOnceForMe = letter.lifespan.mode === 'readOnce' && !letter.isMine;

  const refreshLists = () => {
    qc.invalidateQueries({ queryKey: keys.lettersOf(correspondenceId) });
    qc.invalidateQueries({ queryKey: keys.desk });
  };
  const markRead = useMutation({ mutationFn: () => markLetterRead(letter.id), onSuccess: refreshLists });
  const favorite = useLetterToggle(letter.id, setLetterFavorite, 'isFavorite', refreshLists);
  const keep = useLetterToggle(letter.id, setLetterKept, 'isKept', refreshLists);

  useEffect(() => {
    if (!markedRef.current && !letter.isMine && !letter.isRead) {
      markedRef.current = true;
      markRead.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [letter.id]);

  // Disappearing letters: block screenshots and screen recording while open.
  useEffect(() => {
    if (!letter.willFade) return undefined;
    const key = `letter-${letter.id}`;
    ScreenCapture.preventScreenCaptureAsync(key).catch(() => {});
    return () => {
      ScreenCapture.allowScreenCaptureAsync(key).catch(() => {});
    };
  }, [letter.id, letter.willFade]);

  // Closing a read-once letter: it crumbles to dust, then it's gone for both of you.
  // (iOS swipe-back can't be intercepted, so it's turned off for these letters.)
  useEffect(() => {
    if (!readOnceForMe) return undefined;
    navigation.setOptions({ gestureEnabled: false });
    return navigation.addListener('beforeRemove', (e) => {
      if (finished.current) return;
      e.preventDefault();
      leaveAction.current = e.data.action;
      haptics.medium();
      finishReading(letter.id)
        .catch(() => {}) // the server's 15-minute grace period fades it anyway
        .finally(refreshLists);
      setEnding('dust');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnceForMe, letter.id, navigation]);

  const burn = () =>
    Alert.alert('Burn this letter?', 'It will be gone from both mailboxes, for good.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Burn',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteLetter(letter.id);
          } catch (err) {
            toast(err.message, 'error');
            return;
          }
          haptics.heavy();
          finished.current = true; // don't crumble a read-once letter on top of burning it
          setEnding('burn');
        },
      },
    ]);

  const runExport = async (kind) => {
    setExporting(kind);
    try {
      if (kind === 'image') await shareLetterImage(pageRef, letter);
      else await exportLetterPdf(letter);
    } catch (err) {
      toast(err.message || 'Couldn’t export the letter.', 'error');
    } finally {
      setExporting(null);
    }
  };

  const onEndingDone = () => {
    finished.current = true;
    if (ending === 'burn') {
      qc.removeQueries({ queryKey: keys.letter(letter.id) });
      refreshLists();
      toast('The letter has burned away.', 'info', 2200);
    }
    if (leaveAction.current) navigation.dispatch(leaveAction.current);
    else navigation.goBack();
  };

  // Quick open for letters already read (and the fade-in after the full opening).
  const seal = useSharedValue(phase === 'simple' ? 1 : 0);
  const rise = useSharedValue(phase === 'simple' && !reduceMotion ? 60 : 0);
  const fade = useSharedValue(0);
  useEffect(() => {
    if (phase === 'opening') return;
    if (reduceMotion || phase === 'opened') {
      seal.value = 0;
      rise.value = 0;
      fade.value = withTiming(1, { duration: phase === 'opened' ? 1 : 200 });
      return;
    }
    haptics.light();
    seal.value = withSequence(withTiming(1.15, { duration: 140 }), withTiming(0, { duration: 260 }));
    fade.value = withDelay(220, withTiming(1, { duration: 280 }));
    rise.value = withDelay(220, withSpring(0, springs.bouncy));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const sealStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, seal.value),
    transform: [{ scale: seal.value }, { rotate: `${(1 - seal.value) * 25}deg` }],
  }));
  const paperStyle = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: rise.value }] }));

  const sealColor = letter.willFade ? colors.waxBlack : colors.waxRed;
  const photo = letter.photo ? (
    <View style={styles.photo}>
      <Polaroid photo={letter.photo} width={124} rotate={5} accessibilityLabel={`Photo from ${letter.isMine ? 'you' : letter.senderName}`} />
    </View>
  ) : null;
  const header = (
    <View>
      {letter.replyTo ? <ReplyClip senderName={letter.replyTo.senderName} excerpt={letter.replyTo.excerpt} /> : null}
      {photo}
    </View>
  );

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} scrollEnabled={phase !== 'opening'}>
        {phase === 'simple' && (
          <Animated.View style={[styles.sealOverlay, sealStyle]} pointerEvents="none">
            <WaxSeal size={84} color={sealColor} initial={letter.senderName} broken />
          </Animated.View>
        )}

        <Animated.View style={paperStyle}>
          <Disintegrate mode={ending} onDone={onEndingDone}>
            <View ref={pageRef} collapsable={false}>
              <HandwrittenLetter letter={letter} header={header} reveal={reveal} revealStart={phase !== 'opening'} />
            </View>
          </Disintegrate>
        </Animated.View>

        <Animated.View style={[paperStyle, ending && styles.hidden]}>
          {letter.scheduled && (
            <Text style={styles.fadeNote}>
              ✉ Waiting at the post office. Arrives {new Date(letter.deliverAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.
            </Text>
          )}
          {letter.willFade && (
            <Text style={styles.fadeNote}>
              ⏳{' '}
              {letter.lifespan.mode === 'readOnce'
                ? letter.isMine
                  ? 'Read once: it fades when they close it.'
                  : 'Read once: it will crumble away when you close it.'
                : `Fades ${letter.lifespan.days} ${letter.lifespan.days === 1 ? 'day' : 'days'} after it’s first read.`}
              {'\n'}Screenshots are blocked; photos taken with another device can’t be prevented.
            </Text>
          )}

          {letter.music && (
            <View style={styles.player}>
              <RecordPlayer
                music={letter.music}
                width={paperWidth}
                active={focused && phase !== 'opening'}
                autoPlay={autoplaySongs}
              />
            </View>
          )}

          <View style={styles.actions}>
            {!letter.isMine && (
              <BrassButton
                title="Reply"
                icon="✒"
                onPress={() =>
                  navigation.navigate('Composer', {
                    correspondenceId,
                    partnerName: letter.senderName,
                    replyTo: {
                      id: letter.id,
                      senderName: letter.senderName,
                      excerpt: (letter.body || '').replace(/\s+/g, ' ').trim().slice(0, 140),
                    },
                  })
                }
                style={styles.action}
              />
            )}
            <View style={styles.row}>
              <BrassButton
                title={letter.isFavorite ? 'Favourite ✓' : 'Favourite'}
                variant="leather"
                size="sm"
                onPress={() => favorite.mutate(!letter.isFavorite)}
                accessibilityLabel={letter.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
                style={styles.rowButton}
              />
              {!letter.isMine && !letter.willFade && (
                <BrassButton
                  title={letter.isKept ? 'Kept ✓' : 'Keep'}
                  variant="leather"
                  size="sm"
                  onPress={() => keep.mutate(!letter.isKept)}
                  accessibilityLabel={letter.isKept ? 'Stop keeping this letter' : 'Keep this letter so it can’t be deleted'}
                  style={styles.rowButton}
                />
              )}
            </View>
            {!letter.willFade && (
              <View style={[styles.row, styles.exportRow]}>
                <BrassButton
                  title="Share image"
                  variant="leather"
                  size="sm"
                  loading={exporting === 'image'}
                  disabled={Boolean(exporting)}
                  onPress={() => runExport('image')}
                  accessibilityHint="Shares this page as a picture"
                  style={styles.rowButton}
                />
                <BrassButton
                  title="Save as PDF"
                  variant="leather"
                  size="sm"
                  loading={exporting === 'pdf'}
                  disabled={Boolean(exporting)}
                  onPress={() => runExport('pdf')}
                  style={styles.rowButton}
                />
              </View>
            )}
            <BrassButton
              title="Burn this letter"
              icon="🔥"
              variant="leather"
              size="sm"
              onPress={burn}
              accessibilityHint="Deletes it from both mailboxes"
              style={styles.burn}
            />
          </View>
        </Animated.View>
      </ScrollView>

      {phase === 'opening' && (
        <LetterOpening
          renderPage={() => (
            <HandwrittenPage
              page={pages[0]}
              style={letter.style}
              metrics={metrics}
              width={paperWidth}
              pageNumber={1}
              pageCount={pages.length}
              reveal={reveal}
              play={false}
            />
          )}
          paperWidth={paperWidth}
          pageHeight={metrics.pageHeight}
          paperColor={paperFor(letter.style.paper).color}
          sealColor={sealColor}
          sealInitial={letter.senderName}
          finalTop={8 + (letter.replyTo ? 62 : 0) + photoOffset(letter.photo)}
          onDone={() => setPhase('opened')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  skeletonWrap: { paddingHorizontal: 16, paddingTop: 8 },
  faded: { paddingTop: 60 },
  sealOverlay: { position: 'absolute', top: 120, left: 0, right: 0, alignItems: 'center', zIndex: 5 },
  photo: { alignItems: 'flex-end', paddingRight: 24, marginBottom: -40, marginTop: 4, zIndex: 3, elevation: 10 },
  fadeNote: { textAlign: 'center', marginTop: 12, marginHorizontal: 24, fontFamily: fonts.bodyItalic, fontSize: 14, lineHeight: 20, color: colors.textOnWoodMuted },
  player: { alignItems: 'center', marginTop: 20 },
  actions: { paddingHorizontal: 24, marginTop: 20 },
  action: { marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'center' },
  rowButton: { flex: 1, marginHorizontal: 6 },
  burn: { marginTop: 12, alignSelf: 'center' },
  exportRow: { marginTop: 10 },
  hidden: { opacity: 0 },
});
