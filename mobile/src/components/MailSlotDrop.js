import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Texture } from './Texture';
import { WaxSeal } from './WaxSeal';
import { colors, shadows } from '../theme/tokens';
import { useReducedMotion } from '../lib/motion';

/**
 * When a letter arrives while the mailbox is open, an envelope drops through
 * a brass mail slot at the top and lands on the stack with a bounce.
 * Bump `trigger` (a counter) to play it.
 */
export function MailSlotDrop({ trigger }) {
  const reduceMotion = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const y = useSharedValue(-90);
  const tilt = useSharedValue(-10);
  const opacity = useSharedValue(0);
  const slot = useSharedValue(0);

  useEffect(() => {
    if (!trigger || reduceMotion) return;
    setVisible(true);
    slot.value = withSequence(withTiming(1, { duration: 140 }), withDelay(1300, withTiming(0, { duration: 300 })));
    y.value = -90;
    tilt.value = -10;
    opacity.value = 1;
    y.value = withDelay(120, withSpring(150, { damping: 11, stiffness: 150, mass: 0.9 }));
    tilt.value = withDelay(120, withSpring(3, { damping: 6, stiffness: 120 }));
    opacity.value = withDelay(
      1250,
      withTiming(0, { duration: 350, easing: Easing.in(Easing.quad) }, (f) => {
        if (f) runOnJS(setVisible)(false);
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger]);

  const envStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: y.value }, { rotate: `${tilt.value}deg` }],
  }));
  const slotStyle = useAnimatedStyle(() => ({ opacity: slot.value }));

  if (!visible) return null;
  return (
    <View style={styles.wrap} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.envelope, envStyle]}>
        <Texture name="kraft" />
        <View style={styles.flap} />
        <View style={styles.seal}>
          <WaxSeal size={30} color={colors.waxRed} seed={4} />
        </View>
      </Animated.View>
      <Animated.View style={[styles.slotWrap, slotStyle]}>
        <LinearGradient colors={[colors.brassHighlight, colors.brass, colors.brassShadow]} style={styles.slotRim}>
          <View style={styles.slot} />
        </LinearGradient>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0, height: 320, alignItems: 'center', zIndex: 20, elevation: 20, overflow: 'hidden' },
  slotWrap: { position: 'absolute', top: 6, width: 170 },
  slotRim: { height: 20, borderRadius: 6, padding: 4 },
  slot: { flex: 1, backgroundColor: '#120A05', borderRadius: 3 },
  envelope: {
    position: 'absolute',
    top: 0,
    width: 150,
    height: 92,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: colors.kraft,
    ...shadows.lifted,
  },
  flap: {
    position: 'absolute',
    top: -50,
    left: 15,
    width: 120,
    height: 100,
    transform: [{ rotate: '45deg' }, { scaleX: 0.8 }],
    borderWidth: 1,
    borderColor: 'rgba(80, 52, 26, 0.35)',
  },
  seal: { position: 'absolute', top: 36, left: 60 },
});
