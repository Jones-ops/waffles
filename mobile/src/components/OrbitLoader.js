import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../lib/motion';
import Svg, { Circle, G } from 'react-native-svg';
import { colors, fonts } from '../theme/tokens';

const SIZES = {
  small: { radius: 7, dot: 3 },
  medium: { radius: 18, dot: 6 },
  large: { radius: 28, dot: 9 },
};
const DOTS = 8;
const DEFAULT_CAPTIONS = ['Fetching your letters…', 'Warming the wax…', 'Finding the record…'];

/**
 * Eight ink-drop dots orbiting in a comet trail (one turn per 1.2 s).
 * The whole ring rotates as one native view, so it runs on the UI thread.
 * With reduced motion the dots pulse in place instead.
 *
 * <OrbitLoader size="small|medium|large" color={...} caption={true | string | string[]} />
 */
export function OrbitLoader({ size = 'medium', color = colors.inkNavy, caption, captionColor, style }) {
  const reduceMotion = useReducedMotion();
  const { radius, dot } = SIZES[size] || SIZES.medium;
  const box = (radius + dot) * 2 + 2;
  const c = box / 2;
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = withRepeat(
        withSequence(withTiming(1, { duration: 700 }), withTiming(0, { duration: 700 })),
        -1
      );
    } else {
      progress.value = 0;
      progress.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, false);
    }
    return () => cancelAnimation(progress);
  }, [reduceMotion, progress]);

  const ringStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: 0.55 + progress.value * 0.45, transform: [{ scale: 0.92 + progress.value * 0.08 }] }
      : { transform: [{ rotate: `${progress.value * 360}deg` }] }
  );

  // Leading dot at angle 0 (top), trail behind it counter-clockwise.
  const dots = Array.from({ length: DOTS }, (_, i) => {
    const t = i / (DOTS - 1); // 0 = leader, 1 = tail
    const angle = -Math.PI / 2 - (i * 2 * Math.PI) / DOTS;
    return {
      x: c + Math.cos(angle) * radius,
      y: c + Math.sin(angle) * radius,
      r: (dot / 2) * (1 - t * 0.6), // scale 1.0 → 0.4
      o: 1 - t * 0.85, // opacity 1 → 0.15
    };
  });

  const captions = caption === true ? DEFAULT_CAPTIONS : Array.isArray(caption) ? caption : caption ? [caption] : null;

  return (
    <View
      style={[styles.wrap, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={captions ? captions[0] : 'Loading'}
    >
      <Animated.View style={[{ width: box, height: box }, ringStyle]}>
        <Svg width={box} height={box}>
          {dots.map((d, i) => (
            <G key={i} opacity={d.o}>
              <Circle cx={d.x} cy={d.y} r={d.r} fill={color} />
              {/* glossy highlight, lit from the top-left */}
              <Circle cx={d.x - d.r * 0.35} cy={d.y - d.r * 0.35} r={d.r * 0.32} fill="#FFFFFF" fillOpacity={0.55} />
            </G>
          ))}
        </Svg>
      </Animated.View>
      {captions && <CyclingCaption captions={captions} color={captionColor || color} size={size} />}
    </View>
  );
}

function CyclingCaption({ captions, color, size }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (captions.length < 2) return undefined;
    const t = setInterval(() => setIndex((i) => (i + 1) % captions.length), 2400);
    return () => clearInterval(t);
  }, [captions.length]);
  return (
    <Text style={[styles.caption, { color, fontSize: size === 'large' ? 17 : 14 }]}>{captions[index]}</Text>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  caption: { marginTop: 14, fontFamily: fonts.bodyItalic, textAlign: 'center' },
});
