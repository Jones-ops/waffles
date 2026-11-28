import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import Slider from '@react-native-community/slider';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { WoodDesk } from '../WoodDesk';
import { ScreenHeader } from '../ScreenHeader';
import { Shimmer } from '../Shimmer';
import { BrassButton } from '../BrassButton';
import { BrassToggle } from '../BrassToggle';
import { DrawerSheet } from '../DrawerSheet';
import { ErrorState } from '../ErrorState';
import { OrbitLoader } from '../OrbitLoader';
import { SpotifyEmbed } from './SpotifyEmbed';
import { SpotifyMark } from './SpotifyMark';
import { colors, fonts, shadows } from '../../theme/tokens';
import { formatTime, searchTracks, toLetterMusic } from '../../lib/spotify';
import { haptics } from '../../lib/haptics';

const GAP = 14;

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** An album sleeve with the record peeking out. */
function Sleeve({ track, size, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [{ width: size }, pressed && { transform: [{ translateY: -4 }] }]}
      accessibilityRole="button"
      accessibilityLabel={`${track.title} by ${track.artist}, ${formatTime(track.durationMs)}`}
    >
      <View style={{ width: size, height: size }}>
        <View style={[styles.peek, { width: size * 0.9, height: size * 0.9, top: size * 0.05, left: size * 0.16 }]}>
          <Svg width={size * 0.9} height={size * 0.9}>
            <Circle cx={size * 0.45} cy={size * 0.45} r={size * 0.45} fill="#111" />
            <Circle cx={size * 0.45} cy={size * 0.45} r={size * 0.36} fill="none" stroke="#FFF" strokeOpacity={0.07} />
            <Circle cx={size * 0.45} cy={size * 0.45} r={size * 0.12} fill={colors.waxRed} />
          </Svg>
        </View>
        <View style={[styles.sleeve, { width: size * 0.92, height: size * 0.92 }]}>
          {track.albumArtUrl ? (
            <Image source={{ uri: track.albumArtUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} cachePolicy="memory-disk" />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.kraftDark }]} />
          )}
        </View>
      </View>
      <Text style={styles.sleeveTitle} numberOfLines={1}>
        {track.title}
      </Text>
      <Text style={styles.sleeveArtist} numberOfLines={1}>
        {track.artist} · {formatTime(track.durationMs)}
      </Text>
    </Pressable>
  );
}

function SleeveSkeleton({ size }) {
  return (
    <View style={{ width: size }} accessibilityElementsHidden>
      <View style={[styles.skelSquare, { width: size * 0.92, height: size * 0.92 }]}>
        <Shimmer />
      </View>
      <View style={[styles.skelLine, { width: '80%' }]} />
      <View style={[styles.skelLine, { width: '55%', opacity: 0.7 }]} />
    </View>
  );
}

/**
 * Record crate: search Spotify, flip through sleeves, then pick where the song
 * should start and whether it loops.
 * onPick(music) receives the letter's music metadata.
 */
export function SongCrate({ visible, onClose, onPick, initial }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 400);
  const [chosen, setChosen] = useState(null);
  const size = Math.floor((Math.min(width, 560) - 20 * 2 - GAP) / 2);

  const results = useInfiniteQuery({
    queryKey: ['spotify-search', query],
    enabled: visible && query.length > 0,
    queryFn: ({ pageParam }) => searchTracks(query, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset,
    staleTime: 5 * 60 * 1000,
  });
  const tracks = useMemo(() => {
    const seen = new Set();
    return (results.data?.pages.flatMap((p) => p.tracks) || []).filter((t) => !seen.has(t.spotifyTrackId) && seen.add(t.spotifyTrackId));
  }, [results.data]);

  let body;
  if (!query) {
    body = (
      <View style={styles.hint}>
        <Text style={styles.hintTitle}>Flip through the crate</Text>
        <Text style={styles.hintText}>Search for a song to tuck into your letter. They’ll hear it while they read.</Text>
      </View>
    );
  } else if (results.isPending) {
    body = (
      <View style={styles.grid} accessible accessibilityLabel="Searching Spotify">
        {Array.from({ length: 6 }, (_, i) => (
          <SleeveSkeleton key={i} size={size} />
        ))}
      </View>
    );
  } else if (results.isError) {
    body = <ErrorState error={results.error} onRetry={() => results.refetch()} />;
  } else if (!tracks.length) {
    body = (
      <View style={styles.hint}>
        <Text style={styles.hintTitle}>Nothing in this crate</Text>
        <Text style={styles.hintText}>Try a different song or artist.</Text>
      </View>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <WoodDesk>
        <ScreenHeader title="Add a song" subtitle="From the record crate" onBack={onClose} right={<SpotifyMark size={20} label={null} />} />
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.searchRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Song or artist…"
              placeholderTextColor="rgba(43, 33, 24, 0.45)"
              style={styles.search}
              autoFocus
              autoCorrect={false}
              returnKeyType="search"
              cursorColor={colors.inkNavy}
              selectionColor={colors.inkNavy}
              accessibilityLabel="Search Spotify"
              clearButtonMode="while-editing"
            />
          </View>
          {body || (
            <FlatList
              data={tracks}
              keyExtractor={(t) => t.spotifyTrackId}
              numColumns={2}
              columnWrapperStyle={{ gap: GAP, paddingHorizontal: 20 }}
              contentContainerStyle={{ paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 18 }}
              renderItem={({ item }) => (
                <Sleeve
                  track={item}
                  size={size}
                  onPress={() => {
                    haptics.light();
                    setChosen(item);
                  }}
                />
              )}
              onEndReached={() => results.hasNextPage && !results.isFetchingNextPage && results.fetchNextPage()}
              onEndReachedThreshold={0.6}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              ListFooterComponent={results.isFetchingNextPage ? <OrbitLoader size="medium" color={colors.brassHighlight} style={styles.more} /> : null}
            />
          )}
        </KeyboardAvoidingView>

        <SongDetail
          track={chosen}
          initial={initial && chosen && initial.spotifyTrackId === chosen.spotifyTrackId ? initial : null}
          onClose={() => setChosen(null)}
          onAttach={(music) => {
            setChosen(null);
            haptics.success();
            onPick(music);
          }}
        />
      </WoodDesk>
    </Modal>
  );
}

/** Pick the start point and loop, with a preview player to find the chorus. */
function SongDetail({ track, initial, onClose, onAttach }) {
  const [startAt, setStartAt] = useState(0);
  const [loop, setLoop] = useState(false);
  const [position, setPosition] = useState(null);
  const embed = useRef(null);

  useEffect(() => {
    setStartAt(initial?.startAtMs || 0);
    setLoop(Boolean(initial?.loop));
    setPosition(null);
  }, [track?.spotifyTrackId, initial]);

  const max = Math.max(0, (track?.durationMs || 0) - 10_000);

  return (
    <DrawerSheet visible={Boolean(track)} onClose={onClose} title={track ? track.title : ''} maxHeightRatio={0.85}>
      {track && (
        <View>
          <Text style={styles.detailArtist}>{track.artist}</Text>
          <SpotifyEmbed
            ref={embed}
            uri={track.spotifyUri}
            height={80}
            onState={(s) => !s.isPaused && setPosition(s.positionMs)}
            style={styles.detailEmbed}
          />

          <Text style={styles.label}>Start the song at</Text>
          <View style={styles.startRow}>
            <Text style={styles.time}>{formatTime(startAt)}</Text>
            <Slider
              style={styles.slider}
              minimumValue={0}
              maximumValue={max}
              step={1000}
              value={startAt}
              onValueChange={setStartAt}
              minimumTrackTintColor={colors.brassHighlight}
              maximumTrackTintColor="rgba(245,233,211,0.3)"
              thumbTintColor={colors.brass}
              accessibilityLabel="Start time"
              accessibilityValue={{ text: formatTime(startAt) }}
            />
            <Text style={styles.time}>{formatTime(track.durationMs)}</Text>
          </View>
          {position != null && position > 0 && (
            <BrassButton
              title={`Start where it’s playing (${formatTime(position)})`}
              variant="leather"
              size="sm"
              onPress={() => setStartAt(Math.min(Math.round(position / 1000) * 1000, max))}
              style={styles.useHere}
            />
          )}
          <Text style={styles.small}>Previews are 30 seconds; the chosen start applies when the full song plays.</Text>

          <View style={styles.loopRow}>
            <BrassToggle value={loop} onValueChange={setLoop} label="Play on repeat" labelColor={colors.textOnWood} />
          </View>

          <BrassButton title="Tuck it into the letter" icon="🎵" onPress={() => onAttach(toLetterMusic(track, { startAtMs: startAt, loop }))} style={styles.attach} />
        </View>
      )}
    </DrawerSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  searchRow: { paddingHorizontal: 20, paddingBottom: 4 },
  search: {
    backgroundColor: colors.paperAged,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.inkNavy,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, rowGap: 18, paddingHorizontal: 20, paddingTop: 12 },
  hint: { padding: 32, alignItems: 'center' },
  hintTitle: { fontFamily: fonts.heading, fontSize: 20, color: colors.textOnWood, textAlign: 'center' },
  hintText: { marginTop: 8, fontFamily: fonts.bodyItalic, fontSize: 15, lineHeight: 22, color: colors.textOnWoodMuted, textAlign: 'center' },
  peek: { position: 'absolute' },
  sleeve: { borderRadius: 3, overflow: 'hidden', backgroundColor: '#222', ...shadows.paper },
  sleeveTitle: { marginTop: 8, fontFamily: fonts.bodyBold, fontSize: 14, color: colors.textOnWood },
  sleeveArtist: { fontFamily: fonts.bodyItalic, fontSize: 12, color: colors.textOnWoodMuted },
  skelSquare: { borderRadius: 3, backgroundColor: 'rgba(201, 165, 122, 0.35)', overflow: 'hidden' },
  skelLine: { height: 10, borderRadius: 5, backgroundColor: 'rgba(245, 233, 211, 0.2)', marginTop: 8 },
  more: { paddingVertical: 16 },
  detailArtist: { fontFamily: fonts.bodyItalic, fontSize: 15, color: colors.textOnWoodMuted, textAlign: 'center', marginTop: -8, marginBottom: 12 },
  detailEmbed: { marginBottom: 16 },
  label: { fontFamily: fonts.heading, fontSize: 15, color: colors.brassHighlight },
  startRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  slider: { flex: 1, height: 40, marginHorizontal: 8 },
  time: { width: 44, fontFamily: fonts.body, fontSize: 13, color: colors.textOnWood, textAlign: 'center' },
  useHere: { alignSelf: 'flex-start', marginTop: 4 },
  small: { marginTop: 8, fontFamily: fonts.bodyItalic, fontSize: 12, color: colors.textOnWoodMuted },
  loopRow: { marginTop: 18 },
  attach: { marginTop: 22 },
});
