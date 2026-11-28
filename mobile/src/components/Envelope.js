import { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { colors, fonts, radius, shadows, springs } from '../theme/tokens';
import { WaxSeal } from './WaxSeal';
import { Texture } from './Texture';
import { wordJitter } from '../lib/handwriting';

const HEIGHT = 150;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function hashId(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return h >>> 0;
}

/**
 * A kraft envelope in the mailbox: sender in handwriting, postmark with the
 * date, wax seal (whole = unread, cracked = read; black = will fade), a vinyl
 * badge for music, an hourglass for fading letters and a ribbon for favourites.
 * Lifts with a bigger shadow while touched.
 */
function EnvelopeImpl({ letter, onPress, onLongPress }) {
  const [width, setWidth] = useState(0);
  const lift = useSharedValue(0);
  const tilt = wordJitter(hashId(letter.id), 0).rotate * 0.6;

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.value * 4 }, { scale: 1 + lift.value * 0.015 }, { rotate: `${tilt}deg` }],
  }));
  const shadowStyle = useAnimatedStyle(() => ({ opacity: 0.25 + lift.value * 0.3 }));

  const date = new Date(letter.deliveredAt || letter.sentAt);
  const postmark = `${String(date.getDate()).padStart(2, '0')} ${MONTHS[date.getMonth()]}`;
  const sealColor = letter.willFade ? colors.waxBlack : letter.isMine ? colors.waxBurgundy : colors.waxRed;
  const unread = !letter.isMine && !letter.isRead;
  const who = letter.faded ? 'Faded away' : letter.isMine ? 'You wrote' : `From ${letter.senderName}`;
  const arrives =
    letter.scheduled && letter.deliverAt
      ? `Arrives ${new Date(letter.deliverAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
      : null;

  const label = [
    letter.isMine ? 'Letter you sent' : `Letter from ${letter.senderName}`,
    date.toLocaleDateString(),
    letter.faded ? 'this letter was read and has faded away' : null,
    arrives ? `scheduled, ${arrives.toLowerCase()}` : null,
    unread ? 'unread' : letter.isMine ? (letter.isRead ? 'read by them' : 'not yet opened by them') : 'read',
    letter.hasPhoto ? 'with a photo' : null,
    letter.hasMusic ? 'with a song' : null,
    letter.willFade ? 'will fade away' : null,
    letter.isFavorite ? 'favourite' : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Animated.View style={[styles.wrap, letter.faded && styles.faded, animated]}>
      <Animated.View style={[styles.shadow, shadowStyle]} />
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        onPressIn={() => {
          lift.value = withSpring(1, springs.snappy);
        }}
        onPressOut={() => {
          lift.value = withSpring(0, springs.gentle);
        }}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Opens the letter. Long press to mark as favourite."
        style={styles.body}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        <Texture name="kraft" />
        {width > 0 && (
          <Svg style={StyleSheet.absoluteFill} width={width} height={HEIGHT}>
            <Defs>
              {/* lamp light from the top-left over the kraft texture */}
              <LinearGradient id="kraft" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFF4DC" stopOpacity="0.22" />
                <Stop offset="0.55" stopColor="#FFF4DC" stopOpacity="0" />
                <Stop offset="1" stopColor="#3A2210" stopOpacity="0.22" />
              </LinearGradient>
              <LinearGradient id="flap" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#5A3A1C" stopOpacity="0.06" />
                <Stop offset="1" stopColor="#5A3A1C" stopOpacity="0.16" />
              </LinearGradient>
            </Defs>
            <Path d={`M0 0 H${width} V${HEIGHT} H0 Z`} fill="url(#kraft)" />
            {/* back flaps */}
            <Path d={`M0 ${HEIGHT} L${width / 2} ${HEIGHT * 0.52} L${width} ${HEIGHT}`} fill="none" stroke="#8E6B43" strokeOpacity={0.35} strokeWidth={1} />
            {/* top flap */}
            <Path d={`M0 0 L${width / 2} ${HEIGHT * 0.55} L${width} 0 Z`} fill="url(#flap)" />
            <Path d={`M0 0 L${width / 2} ${HEIGHT * 0.55} L${width} 0`} fill="none" stroke="#7E5C37" strokeOpacity={0.45} strokeWidth={1} />
            {/* postmark */}
            <Circle cx={width - 44} cy={34} r={22} fill="none" stroke="#3E2A1A" strokeOpacity={0.5} strokeWidth={1.5} />
            <Circle cx={width - 44} cy={34} r={17} fill="none" stroke="#3E2A1A" strokeOpacity={0.35} strokeWidth={1} />
            <SvgText x={width - 44} y={38} fontSize={10} fontFamily="Lora-SemiBold" fill="#3E2A1A" fillOpacity={0.6} textAnchor="middle">
              {postmark}
            </SvgText>
            {[0, 1, 2].map((i) => (
              <Path
                key={i}
                d={`M${width - 120} ${24 + i * 9} q 8 -4 16 0 t 16 0 t 16 0 t 16 0`}
                fill="none"
                stroke="#3E2A1A"
                strokeOpacity={0.3}
                strokeWidth={1.2}
              />
            ))}
          </Svg>
        )}

        {letter.isFavorite && (
          <View style={styles.ribbon} accessibilityElementsHidden>
            <View style={styles.ribbonTail} />
          </View>
        )}

        <View style={styles.seal} pointerEvents="none">
          <WaxSeal size={46} color={sealColor} broken={!unread && !letter.isMine} initial={letter.senderName} seed={hashId(letter.id) % 97} />
        </View>

        <View style={styles.footer} pointerEvents="none">
          <View style={styles.nameCol}>
            <Text style={[styles.name, unread && styles.nameUnread]} numberOfLines={1}>
              {who}
            </Text>
            {arrives ? <Text style={styles.arrives}>✉ {arrives}</Text> : null}
          </View>
          <View style={styles.badges}>
            {letter.hasPhoto && (
              <View style={[styles.badge, styles.badgeDark]}>
                <Text style={styles.badgeText}>📷</Text>
              </View>
            )}
            {letter.hasMusic && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>🎵</Text>
              </View>
            )}
            {letter.willFade && (
              <View style={[styles.badge, styles.badgeDark]}>
                <Text style={styles.badgeText}>⏳</Text>
              </View>
            )}
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export const Envelope = memo(EnvelopeImpl);
export const ENVELOPE_HEIGHT = HEIGHT;

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 20, marginBottom: 16, height: HEIGHT },
  shadow: {
    position: 'absolute',
    top: 6,
    left: 6,
    right: -4,
    bottom: -6,
    borderRadius: radius.paper,
    backgroundColor: '#140A03',
  },
  body: { flex: 1, borderRadius: radius.paper, overflow: 'hidden', backgroundColor: colors.kraft, ...shadows.small },
  seal: { position: 'absolute', top: HEIGHT * 0.55 - 26, left: 0, right: 0, alignItems: 'center' },
  footer: {
    position: 'absolute',
    left: 18,
    right: 14,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  faded: { opacity: 0.6 },
  nameCol: { maxWidth: '70%' },
  name: { fontFamily: 'Caveat', fontSize: 26, color: colors.inkNavy },
  arrives: { fontFamily: 'Lora-Italic', fontSize: 12, color: '#3E2A1A' },
  nameUnread: { color: '#121A2E' },
  badges: { flexDirection: 'row' },
  badge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#1D1D1D',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
    borderWidth: 2,
    borderColor: '#3A3A3A',
  },
  badgeDark: { backgroundColor: colors.paperAged, borderColor: colors.kraftDark },
  badgeText: { fontSize: 13 },
  ribbon: {
    position: 'absolute',
    top: 0,
    left: 26,
    width: 16,
    height: 46,
    backgroundColor: colors.waxRed,
  },
  ribbonTail: {
    position: 'absolute',
    bottom: -8,
    left: 0,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 8,
    borderLeftColor: colors.waxRed,
    borderRightColor: colors.waxRed,
    borderTopColor: 'transparent',
  },
});
