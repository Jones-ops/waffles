import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../../lib/motion';
import Svg, { Circle, Defs, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Texture } from '../Texture';
import { OrbitLoader } from '../OrbitLoader';
import { SpotifyEmbed } from './SpotifyEmbed';
import { SpotifyMark } from './SpotifyMark';
import { colors, fonts, shadows, springs } from '../../theme/tokens';
import { haptics } from '../../lib/haptics';
import { canUseRemote, createRemotePlayer } from '../../lib/spotifyRemote';
import { formatTime, spotifyWebUrl } from '../../lib/spotify';

const PLINTH_H = 156;
const PLATTER = 132;
const VINYL = 124;
const REV_MS = 1800; // 33⅓ rpm
const ARM_REST = -25;

async function openInSpotify(trackId) {
  try {
    await Linking.openURL(`spotify:track:${trackId}`);
  } catch {
    await Linking.openURL(spotifyWebUrl(trackId));
  }
}

/**
 * A small turntable at the bottom of an open letter.
 * Plays the full song through the Spotify app (Premium + Spotify connected in
 * Settings), otherwise through Spotify's Embed player (a 30-second preview,
 * or the full song if signed in to Spotify on the web).
 *
 * active: the letter is on screen (playback stops when it isn't)
 * autoPlay: start once active
 */
export function RecordPlayer({ music, width, active, autoPlay }) {
  const reduceMotion = useReducedMotion();
  const [mode, setMode] = useState(() => (canUseRemote() ? 'remote' : 'embed'));
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const remote = useRef(null);
  const embed = useRef(null);
  const embedState = useRef({ ready: false, seeked: false, lastPos: 0, durationMs: 0, userPaused: false });
  const wantPlay = useRef(false);

  // ---- Spotify app (App Remote) -------------------------------------------
  useEffect(() => {
    if (mode !== 'remote') return undefined;
    const player = createRemotePlayer({ uri: music.spotifyUri, startAtMs: music.startAtMs || 0, loop: Boolean(music.loop) });
    remote.current = player;
    player.subscribe((s) => {
      if (s.isOurTrack) setPlaying(s.isPlaying);
      else if (s.isPlaying) setPlaying(false); // something else is playing now
    });
    return () => {
      remote.current = null;
      player.stop();
    };
  }, [mode, music.spotifyUri, music.startAtMs, music.loop]);

  // ---- Controls --------------------------------------------------------------
  const play = useCallback(async () => {
    setNote(null);
    if (mode === 'remote' && remote.current) {
      setBusy(true);
      try {
        await remote.current.resume();
        setPlaying(true);
      } catch (err) {
        if (['premium_required', 'not_connected', 'expired', 'not_configured'].includes(err.code)) {
          setNote(err.message);
          wantPlay.current = true;
          setMode('embed');
        } else {
          setNote(err.message);
        }
      } finally {
        setBusy(false);
      }
      return;
    }
    embedState.current.userPaused = false;
    if (!embedState.current.ready) {
      wantPlay.current = true;
      return;
    }
    embed.current?.play();
  }, [mode]);

  const pause = useCallback(() => {
    if (mode === 'remote') {
      remote.current?.pause();
      setPlaying(false);
    } else {
      embedState.current.userPaused = true;
      wantPlay.current = false;
      embed.current?.pause();
    }
  }, [mode]);

  const onEmbedState = useCallback(
    (s) => {
      const st = embedState.current;
      if (s.ready && !st.ready) {
        st.ready = true;
        if (wantPlay.current) {
          wantPlay.current = false;
          embed.current?.play();
        }
      }
      if (s.durationMs) st.durationMs = s.durationMs;
      // First play: skip to the sender's chosen moment, if the clip reaches it.
      if (!s.isPaused && !st.seeked) {
        st.seeked = true;
        const start = music.startAtMs || 0;
        if (start > 0 && st.durationMs && start < st.durationMs - 1500) embed.current?.seek(start);
      }
      // Loop: when the clip ends on its own, go round again.
      const nearEnd = st.durationMs > 0 && st.lastPos >= st.durationMs - 1500;
      if (music.loop && s.isPaused && !st.userPaused && nearEnd) {
        const start = music.startAtMs || 0;
        embed.current?.seek(start < st.durationMs - 1500 ? start : 0);
        embed.current?.resume();
      }
      st.lastPos = s.positionMs || 0;
      setPlaying(!s.isPaused);
    },
    [music.startAtMs, music.loop]
  );

  // Start when the letter has opened; stop when the reader leaves.
  useEffect(() => {
    if (active && autoPlay) play();
    if (!active) pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, autoPlay, mode]);

  // ---- Turntable animation -------------------------------------------------------
  const spin = useSharedValue(0);
  const arm = useSharedValue(ARM_REST);
  useEffect(() => {
    if (playing && !reduceMotion) {
      const from = spin.value % 360;
      spin.value = from;
      spin.value = withRepeat(withTiming(from + 360, { duration: REV_MS, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(spin);
    }
    arm.value = reduceMotion ? (playing ? 0 : ARM_REST) : withSpring(playing ? 0 : ARM_REST, springs.gentle);
    if (playing) haptics.light();
  }, [playing, reduceMotion, spin, arm]);

  const vinylStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));
  const armStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${arm.value}deg` }] }));

  const toggle = () => (playing ? pause() : play());
  const status =
    busy
      ? 'Connecting to Spotify…'
      : mode === 'remote'
        ? playing
          ? 'Playing in Spotify'
          : 'Plays in the Spotify app'
        : 'Spotify preview';

  return (
    <View style={{ width }}>
      <View style={[styles.plinth, { width }]}>
        <Texture name="wood" />
        <LinearGradient colors={['rgba(255,225,180,0.18)', 'rgba(0,0,0,0)', 'rgba(15,8,3,0.4)']} style={StyleSheet.absoluteFill} />

        {/* platter + vinyl */}
        <View style={styles.platter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Animated.View style={[styles.vinyl, vinylStyle]}>
            <Svg width={VINYL} height={VINYL}>
              <Circle cx={VINYL / 2} cy={VINYL / 2} r={VINYL / 2} fill="#111" />
              {Array.from({ length: 14 }, (_, i) => (
                <Circle key={i} cx={VINYL / 2} cy={VINYL / 2} r={VINYL / 2 - 4 - i * 2.6} fill="none" stroke="#FFFFFF" strokeOpacity={0.05 + (i % 3) * 0.02} strokeWidth={0.7} />
              ))}
            </Svg>
            <View style={styles.label}>
              {music.albumArtUrl ? (
                <Image source={{ uri: music.albumArtUrl }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
              ) : (
                <LinearGradient colors={[colors.waxRed, colors.waxBurgundy]} style={StyleSheet.absoluteFill} />
              )}
              <View style={styles.spindle} />
            </View>
          </Animated.View>
          {/* lamp sheen (doesn't rotate) */}
          <Svg width={VINYL} height={VINYL} style={styles.sheen} pointerEvents="none">
            <Defs>
              <RadialGradient id="sheen" cx="0.3" cy="0.25" r="0.6">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.16" />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx={VINYL / 2} cy={VINYL / 2} r={VINYL / 2} fill="url(#sheen)" />
          </Svg>
        </View>

        {/* tonearm, pivoting at its top-right */}
        <Animated.View style={[styles.arm, armStyle]} pointerEvents="none" accessibilityElementsHidden>
          <Svg width={70} height={112}>
            <Circle cx={56} cy={14} r={11} fill={colors.brassShadow} />
            <Circle cx={56} cy={14} r={7} fill={colors.brassHighlight} />
            <Line x1={56} y1={14} x2={24} y2={92} stroke="#CFC6B4" strokeWidth={3.5} strokeLinecap="round" />
            <Rect x={14} y={90} width={16} height={12} rx={2} fill="#2B2118" transform="rotate(-22 22 96)" />
            <Path d="M50 4 L62 4 L60 0 L52 0 Z" fill={colors.brassShadow} />
          </Svg>
        </Animated.View>

        {/* song info + controls */}
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={2}>
            {music.title}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {music.artist}
          </Text>
          {(music.startAtMs > 0 || music.loop) && (
            <Text style={styles.meta}>
              {music.startAtMs > 0 ? `from ${formatTime(music.startAtMs)}` : ''}
              {music.startAtMs > 0 && music.loop ? ' · ' : ''}
              {music.loop ? 'on repeat' : ''}
            </Text>
          )}
          <View style={styles.controls}>
            <Pressable
              onPress={toggle}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={playing ? `Pause ${music.title}` : `Play ${music.title}`}
              style={({ pressed }) => [styles.playWrap, pressed && { transform: [{ scale: 0.94 }] }]}
              hitSlop={8}
            >
              <LinearGradient colors={[colors.brassHighlight, colors.brass, colors.brassShadow]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={styles.play}>
                {busy ? <OrbitLoader size="small" color={colors.walnutDark} /> : <Text style={styles.playGlyph}>{playing ? '❚❚' : '▶'}</Text>}
              </LinearGradient>
            </Pressable>
            <SpotifyMark size={16} label="Open Spotify" onPress={() => openInSpotify(music.spotifyTrackId)} labelColor={colors.textOnWood} />
          </View>
          <Text style={styles.status} accessibilityLiveRegion="polite">
            {status}
          </Text>
        </View>
      </View>

      {note ? <Text style={styles.note}>{note}</Text> : null}

      {mode === 'embed' && (
        <SpotifyEmbed ref={embed} uri={music.spotifyUri} height={80} onState={onEmbedState} style={styles.embed} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  plinth: {
    height: PLINTH_H,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#2A1A0E',
    ...shadows.paper,
  },
  platter: {
    position: 'absolute',
    left: 14,
    top: (PLINTH_H - PLATTER) / 2,
    width: PLATTER,
    height: PLATTER,
    borderRadius: PLATTER / 2,
    backgroundColor: '#3B3B3B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#5A5A5A',
  },
  vinyl: { width: VINYL, height: VINYL, alignItems: 'center', justifyContent: 'center' },
  label: { position: 'absolute', width: 46, height: 46, borderRadius: 23, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  spindle: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#D8D2C4' },
  sheen: { position: 'absolute' },
  arm: { position: 'absolute', left: 98, top: 9, width: 70, height: 112, transformOrigin: '56px 14px' },
  info: { position: 'absolute', left: 14 + PLATTER + 34, right: 12, top: 14, bottom: 10 },
  title: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 19, color: colors.textOnWood },
  artist: { fontFamily: fonts.bodyItalic, fontSize: 13, color: colors.textOnWoodMuted, marginTop: 2 },
  meta: { fontFamily: fonts.body, fontSize: 12, color: colors.brassHighlight, marginTop: 2 },
  controls: { flexDirection: 'row', alignItems: 'center', marginTop: 'auto' },
  playWrap: { borderRadius: 22, marginRight: 12, ...shadows.small },
  play: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brassShadow },
  playGlyph: { fontSize: 16, color: colors.walnutDark, fontFamily: fonts.bodyBold },
  status: { marginTop: 6, fontFamily: fonts.bodyItalic, fontSize: 11, color: colors.textOnWoodMuted },
  note: { marginTop: 8, fontFamily: fonts.bodyItalic, fontSize: 13, color: colors.textOnWood, textAlign: 'center' },
  embed: { marginTop: 10 },
});
