// Small props for the envelope animations: wax shards, wax drop, brass stamp,
// postmark and the postbox slot.
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { colors, fonts } from '../../theme/tokens';

const SHARDS = [
  { d: 'M0 0 L14 -4 L18 8 L6 14 Z', dx: -70, dy: -50, rot: -220 },
  { d: 'M0 0 L12 2 L10 16 L-2 10 Z', dx: 80, dy: -30, rot: 260 },
  { d: 'M0 0 L10 -6 L16 6 L4 12 Z', dx: 10, dy: 90, rot: 180 },
];

/** 2–3 fragments of wax flying off with rotation. crack: shared value 0 → 1. */
export function WaxShards({ crack, color = colors.waxRed }) {
  return (
    <View style={styles.center} pointerEvents="none">
      {SHARDS.map((s, i) => (
        <Shard key={i} shard={s} crack={crack} color={color} />
      ))}
    </View>
  );
}

function Shard({ shard, crack, color }) {
  const style = useAnimatedStyle(() => {
    const t = crack.value;
    return {
      opacity: t <= 0 ? 0 : 1 - t * t,
      transform: [
        { translateX: shard.dx * t },
        { translateY: shard.dy * t + 60 * t * t }, // a little gravity
        { rotate: `${shard.rot * t}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[styles.shard, style]}>
      <Svg width={24} height={24} viewBox="-4 -8 24 24">
        <Path d={shard.d} fill={color} />
        <Path d={shard.d} fill="#FFFFFF" fillOpacity={0.12} />
      </Svg>
    </Animated.View>
  );
}

/** Molten wax pouring and spreading. drop: shared value 0 → 1. */
export function WaxDrop({ drop, color = colors.waxRed, size = 58 }) {
  const style = useAnimatedStyle(() => ({
    opacity: drop.value > 0 ? 1 : 0,
    transform: [{ scaleX: 0.3 + drop.value * 0.7 }, { scaleY: 0.2 + drop.value * 0.8 }],
  }));
  return (
    <Animated.View style={[{ width: size, height: size }, style]} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 60 60">
        <Path d="M30 4 C44 4 56 14 56 30 C56 44 46 56 30 56 C14 56 4 46 5 31 C6 16 16 4 30 4 Z" fill={color} />
        <Circle cx={22} cy={20} r={7} fill="#FFFFFF" fillOpacity={0.18} />
      </Svg>
    </Animated.View>
  );
}

/** A brass seal stamp with a turned wooden handle. */
export function BrassStamp({ style }) {
  return (
    <Animated.View style={[styles.stamp, style]} pointerEvents="none">
      <View style={styles.knob} />
      <LinearGradient colors={['#7A5233', '#5C3B23', '#3A2414']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.handle} />
      <LinearGradient colors={[colors.brassHighlight, colors.brass, colors.brassShadow]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.collar} />
      <LinearGradient colors={[colors.brassHighlight, colors.brass, colors.brassShadow]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.die} />
    </Animated.View>
  );
}

/** A circular postmark with the date and wavy cancellation lines. */
export function Postmark({ date = new Date(), style }) {
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const label = `${String(date.getDate()).padStart(2, '0')} ${months[date.getMonth()]}`;
  return (
    <Animated.View style={[styles.postmark, style]} pointerEvents="none">
      <Svg width={110} height={54} viewBox="0 0 110 54">
        <Circle cx={27} cy={27} r={24} fill="none" stroke="#2B1A10" strokeOpacity={0.6} strokeWidth={2} />
        <Circle cx={27} cy={27} r={18} fill="none" stroke="#2B1A10" strokeOpacity={0.45} strokeWidth={1} />
        <SvgText x={27} y={24} fontSize={9} fontFamily="Lora-SemiBold" fill="#2B1A10" fillOpacity={0.7} textAnchor="middle">
          WAFFLES
        </SvgText>
        <SvgText x={27} y={36} fontSize={10} fontFamily="Lora-SemiBold" fill="#2B1A10" fillOpacity={0.7} textAnchor="middle">
          {label}
        </SvgText>
        {[0, 1, 2].map((i) => (
          <Path key={i} d={`M54 ${17 + i * 10} q 7 -5 14 0 t 14 0 t 14 0 t 14 0`} fill="none" stroke="#2B1A10" strokeOpacity={0.45} strokeWidth={1.6} />
        ))}
      </Svg>
    </Animated.View>
  );
}

/** The brass-rimmed slot of a postbox. */
export function PostboxSlot({ style, width = 150 }) {
  return (
    <Animated.View style={[styles.slotWrap, { width }, style]} pointerEvents="none">
      <LinearGradient colors={[colors.brassHighlight, colors.brass, colors.brassShadow]} style={styles.slotRim}>
        <View style={styles.slot} />
      </LinearGradient>
      <Text style={styles.slotLabel}>LETTERS</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', width: 0, height: 0, alignItems: 'center', justifyContent: 'center' },
  shard: { position: 'absolute', left: -12, top: -12 },
  stamp: { alignItems: 'center', width: 64 },
  knob: { width: 30, height: 26, borderRadius: 15, backgroundColor: '#4A2F1C' },
  handle: { width: 22, height: 60, marginTop: -4, borderRadius: 4 },
  collar: { width: 34, height: 10, borderRadius: 3 },
  die: { width: 56, height: 16, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  postmark: { position: 'absolute' },
  slotWrap: { alignItems: 'center' },
  slotRim: { alignSelf: 'stretch', height: 22, borderRadius: 6, padding: 4 },
  slot: { flex: 1, backgroundColor: '#120A05', borderRadius: 3 },
  slotLabel: { marginTop: 4, fontFamily: fonts.bodyBold, fontSize: 10, letterSpacing: 3, color: colors.brassHighlight },
});
