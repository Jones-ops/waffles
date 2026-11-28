import { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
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
  useLetterPages,
} from '../components';
import { colors, fonts, springs } from '../theme/tokens';
import { paperFor } from '../theme/stationery';
import { getLetter, markLetterRead, setLetterFavorite, setLetterKept } from '../lib/api';
import { keys } from '../lib/queryClient';
import { haptics } from '../lib/haptics';
import { toast } from '../store/toast';

async function openInSpotify(trackId) {
  try {
    await Linking.openURL(`spotify:track:${trackId}`);
  } catch {
    await Linking.openURL(`https://open.spotify.com/track/${trackId}`);
  }
}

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
  const letter = query.data;

  const title = letter ? (letter.isMine ? 'Your letter' : `From ${letter.senderName}`) : 'Letter';
  const date = letter ? new Date(letter.deliveredAt || letter.sentAt).toLocaleDateString(undefined, { dateStyle: 'long' }) : undefined;

  return (
    <WoodDesk>
      <ScreenHeader title={title} subtitle={date} onBack={() => navigation.goBack()} />
      {query.isPending ? (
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

  // Decide once, from the state the letter was in when it arrived:
  // unread → the full envelope opening; already read → a quick seal-pop.
  const [phase, setPhase] = useState(() =>
    !letter.isMine && !letter.isRead && !reduceMotion ? 'opening' : 'simple'
  );
  const markedRef = useRef(false);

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
          <HandwrittenLetter letter={letter} header={header} />
        </Animated.View>

        <Animated.View style={paperStyle}>
          {letter.willFade && (
            <Text style={styles.fadeNote}>
              ⏳ {letter.lifespan.mode === 'readOnce' ? 'Meant to be read once.' : `Fades ${letter.lifespan.days} days after reading.`}
            </Text>
          )}

          {letter.music && (
            <View style={styles.song} accessible accessibilityLabel={`Song attached: ${letter.music.title} by ${letter.music.artist}`}>
              <Text style={styles.songIcon}>🎵</Text>
              <View style={styles.songText}>
                <Text style={styles.songTitle} numberOfLines={1}>
                  {letter.music.title}
                </Text>
                <Text style={styles.songArtist} numberOfLines={1}>
                  {letter.music.artist}
                </Text>
              </View>
              <BrassButton title="Open in Spotify" size="sm" onPress={() => openInSpotify(letter.music.spotifyTrackId)} />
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
          </View>
        </Animated.View>
      </ScrollView>

      {phase === 'opening' && (
        <LetterOpening
          renderPage={() => (
            <HandwrittenPage page={pages[0]} style={letter.style} metrics={metrics} width={paperWidth} pageNumber={1} pageCount={pages.length} />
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
  fadeNote: { textAlign: 'center', marginTop: 12, fontFamily: fonts.bodyItalic, fontSize: 14, color: colors.textOnWoodMuted },
  song: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(20, 12, 6, 0.55)',
  },
  songIcon: { fontSize: 22, marginRight: 10 },
  songText: { flex: 1, marginRight: 10 },
  songTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.textOnWood },
  songArtist: { fontFamily: fonts.bodyItalic, fontSize: 13, color: colors.textOnWoodMuted },
  actions: { paddingHorizontal: 24, marginTop: 20 },
  action: { marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'center' },
  rowButton: { flex: 1, marginHorizontal: 6 },
});
