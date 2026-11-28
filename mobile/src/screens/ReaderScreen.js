import { useEffect, useRef } from 'react';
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
  SkeletonLetter,
  ErrorState,
  BrassButton,
  ReplyClip,
  WaxSeal,
  PaperNote,
} from '../components';
import { colors, fonts, springs } from '../theme/tokens';
import { getLetter, markLetterRead, setLetterFavorite, setLetterKept } from '../lib/api';
import { keys } from '../lib/queryClient';
import { haptics } from '../lib/haptics';
import { toast } from '../store/toast';

async function openInSpotify(trackId) {
  const app = `spotify:track:${trackId}`;
  try {
    await Linking.openURL(app);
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

export function ReaderScreen({ route, navigation }) {
  const { letterId, correspondenceId } = route.params;
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const reduceMotion = useReducedMotion();
  const markedRef = useRef(false);

  const query = useQuery({ queryKey: keys.letter(letterId), queryFn: () => getLetter(letterId) });
  const letter = query.data;

  const refreshLists = () => {
    qc.invalidateQueries({ queryKey: keys.lettersOf(correspondenceId) });
    qc.invalidateQueries({ queryKey: keys.desk });
  };

  const markRead = useMutation({ mutationFn: () => markLetterRead(letterId), onSuccess: refreshLists });

  const favorite = useLetterToggle(letterId, setLetterFavorite, 'isFavorite', refreshLists);
  const keep = useLetterToggle(letterId, setLetterKept, 'isKept', refreshLists);

  // Opening: the seal cracks (medium haptic), then the letter slides up and settles.
  const seal = useSharedValue(1);
  const paper = useSharedValue(reduceMotion ? 0 : 80);
  const fade = useSharedValue(0);
  useEffect(() => {
    if (!letter) return;
    if (!markedRef.current && !letter.isMine && !letter.isRead) {
      markedRef.current = true;
      markRead.mutate();
    }
    if (reduceMotion) {
      seal.value = withTiming(0, { duration: 200 });
      fade.value = withTiming(1, { duration: 200 });
      return;
    }
    haptics.medium();
    seal.value = withSequence(withTiming(1.15, { duration: 140 }), withTiming(0, { duration: 260 }));
    fade.value = withDelay(220, withTiming(1, { duration: 280 }));
    paper.value = withDelay(220, withSpring(0, springs.bouncy));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [letter?.id]);

  const sealStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, seal.value),
    transform: [{ scale: seal.value }, { rotate: `${(1 - seal.value) * 25}deg` }],
  }));
  const paperStyle = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: paper.value }] }));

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
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
          <Animated.View style={[styles.sealOverlay, sealStyle]} pointerEvents="none">
            <WaxSeal size={84} color={letter.willFade ? colors.waxBlack : colors.waxRed} initial={letter.senderName} broken />
          </Animated.View>

          <Animated.View style={paperStyle}>
            <HandwrittenLetter
              letter={letter}
              header={letter.replyTo ? <ReplyClip senderName={letter.replyTo.senderName} excerpt={letter.replyTo.excerpt} /> : null}
            />
          </Animated.View>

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
        </ScrollView>
      )}
    </WoodDesk>
  );
}

const styles = StyleSheet.create({
  skeletonWrap: { paddingHorizontal: 16, paddingTop: 8 },
  faded: { paddingTop: 60 },
  sealOverlay: { position: 'absolute', top: 120, left: 0, right: 0, alignItems: 'center', zIndex: 5 },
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
