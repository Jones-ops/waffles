import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MaskedView from '@react-native-masked-view/masked-view';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../lib/motion';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme/tokens';
import { mulberry32 } from '../lib/handwriting';
import { playSound } from '../lib/sounds';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * Plays a letter's ending over its content, then calls onDone.
 *   mode 'dust' — crumbles into specks of paper and ink, sweeping left → right (read-once letters)
 *   mode 'burn' — burns in from the edges with a glowing ember rim (deleting)
 *   mode null   — renders children untouched
 * With reduced motion it's a 200 ms fade.
 */
export function Disintegrate({ mode, onDone, children }) {
  const [size, setSize] = useState(null);
  const reduceMotion = useReducedMotion();

  if (!mode) return <View>{children}</View>;
  return (
    <View onLayout={(e) => !size && setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {!size ? (
        <View style={{ opacity: 0.999 }}>{children}</View>
      ) : reduceMotion ? (
        <FadeOut onDone={onDone}>{children}</FadeOut>
      ) : mode === 'burn' ? (
        <Burn size={size} onDone={onDone}>
          {children}
        </Burn>
      ) : (
        <Dust size={size} onDone={onDone}>
          {children}
        </Dust>
      )}
    </View>
  );
}

function FadeOut({ onDone, children }) {
  const o = useSharedValue(1);
  useEffect(() => {
    o.value = withTiming(0, { duration: 200 }, (f) => f && runOnJS(onDone)());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

// ---- Dust ----------------------------------------------------------------------

const DUST_MS = 1400;
const SPECKS = 70;

function Dust({ size, onDone, children }) {
  const t = useSharedValue(0);
  const specks = useMemo(() => {
    const rand = mulberry32(99);
    return Array.from({ length: SPECKS }, () => {
      const x = rand() * size.w;
      return {
        x,
        y: rand() * size.h,
        s: 2 + rand() * 5,
        dx: 40 + rand() * 120,
        dy: -(30 + rand() * 140),
        rot: (rand() - 0.5) * 540,
        delay: (x / size.w) * 0.45, // sweep from left to right
        ink: rand() < 0.3,
      };
    });
  }, [size]);

  useEffect(() => {
    playSound('rustle');
    t.value = withTiming(1, { duration: DUST_MS, easing: Easing.out(Easing.quad) }, (f) => f && runOnJS(onDone)());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The page dissolves as the sweep passes: a fade plus a slight lift.
  const pageStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - t.value * 1.6),
    transform: [{ translateY: -8 * t.value }],
  }));

  return (
    <View>
      <Animated.View style={pageStyle}>{children}</Animated.View>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {specks.map((sp, i) => (
          <Speck key={i} speck={sp} t={t} />
        ))}
      </View>
    </View>
  );
}

function Speck({ speck, t }) {
  const style = useAnimatedStyle(() => {
    const local = Math.min(1, Math.max(0, (t.value - speck.delay) / (1 - speck.delay)));
    return {
      opacity: local <= 0 ? 0 : 1 - local,
      transform: [
        { translateX: speck.dx * local },
        { translateY: speck.dy * local },
        { rotate: `${speck.rot * local}deg` },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.speck,
        {
          left: speck.x,
          top: speck.y,
          width: speck.s,
          height: speck.s * 0.8,
          backgroundColor: speck.ink ? colors.inkNavy : colors.paperAged,
        },
        style,
      ]}
    />
  );
}

// ---- Burn ----------------------------------------------------------------------

const BURN_MS = 1700;
const POINTS = 56;

/** A ragged closed outline around (cx, cy) with radius r. Runs on the UI thread. */
function blobPath(cx, cy, r, noise) {
  'worklet';
  let d = '';
  for (let i = 0; i < noise.length; i++) {
    const a = (i / noise.length) * Math.PI * 2;
    const rr = Math.max(0, r * (1 + noise[i]));
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr * 1.25;
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  return `${d}Z`;
}

function Burn({ size, onDone, children }) {
  const t = useSharedValue(0);
  const noise = useMemo(() => {
    const rand = mulberry32(7);
    const raw = Array.from({ length: POINTS }, () => (rand() - 0.5) * 0.3);
    // smooth neighbouring points so the edge curls rather than zigzags
    return raw.map((v, i) => (v + raw[(i + 1) % POINTS] + raw[(i + POINTS - 1) % POINTS]) / 3);
  }, []);
  const cx = size.w / 2;
  const cy = size.h / 2;
  const startR = Math.hypot(size.w, size.h) * 0.62;

  useEffect(() => {
    t.value = withDelay(80, withTiming(1, { duration: BURN_MS, easing: Easing.in(Easing.quad) }, (f) => f && runOnJS(onDone)()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const maskProps = useAnimatedProps(() => ({ d: blobPath(cx, cy, startR * (1 - t.value), noise) }));
  const charProps = useAnimatedProps(() => ({
    d: blobPath(cx, cy, startR * (1 - t.value), noise),
    strokeOpacity: t.value > 0.02 ? 0.85 : 0,
  }));
  const emberProps = useAnimatedProps(() => ({
    d: blobPath(cx, cy, startR * (1 - t.value) + 1, noise),
    strokeOpacity: t.value > 0.02 ? 0.95 - t.value * 0.3 : 0,
  }));

  return (
    <View style={{ width: size.w, height: size.h }}>
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={
          <Svg width={size.w} height={size.h}>
            <AnimatedPath animatedProps={maskProps} fill="black" />
          </Svg>
        }
      >
        {children}
      </MaskedView>
      {/* charred rim and glowing embers along the burning edge */}
      <Svg width={size.w} height={size.h} style={StyleSheet.absoluteFill} pointerEvents="none">
        <AnimatedPath animatedProps={charProps} fill="none" stroke="#2B1406" strokeWidth={14} strokeLinejoin="round" />
        <AnimatedPath animatedProps={emberProps} fill="none" stroke={colors.ember} strokeWidth={4} strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  speck: { position: 'absolute', borderRadius: 1 },
});
