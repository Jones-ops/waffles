import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { colors, fonts, shadows } from '../theme/tokens';
import { haptics } from '../lib/haptics';
import { playSound } from '../lib/sounds';

const TRAVEL = 70; // px of pull for the full throw
const TRIGGER = 0.75;

/**
 * Pull-to-refresh as a brass postbox lever: drag it down and let go to check
 * for new letters; it springs back. Screen readers activate it directly.
 */
export function PostboxLever({ onPull, busy }) {
  const pull = useSharedValue(0); // 0 … 1
  const armed = useSharedValue(false);

  const fire = () => {
    haptics.medium();
    playSound('drawer');
    onPull();
  };
  const click = () => haptics.click();

  const pan = usePanGesture({
    activeOffsetY: [-6, 6],
    onUpdate: (e) => {
      'worklet';
      const p = Math.min(1, Math.max(0, e.translationY / TRAVEL));
      pull.value = p;
      if (p >= TRIGGER && !armed.value) {
        armed.value = true;
        runOnJS(click)();
      } else if (p < TRIGGER && armed.value) {
        armed.value = false;
      }
    },
    onDeactivate: () => {
      'worklet';
      if (armed.value) runOnJS(fire)();
      armed.value = false;
      pull.value = withSpring(0, { damping: 9, stiffness: 180 });
    },
  });

  const leverStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-20 + pull.value * 70}deg` }] }));

  return (
    <GestureDetector gesture={pan}>
      <View
        style={styles.wrap}
        accessible
        accessibilityRole="button"
        accessibilityLabel={busy ? 'Checking for new letters' : 'Check for new letters'}
        accessibilityHint="Pull the lever down, or double tap"
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'activate' && fire()}
        hitSlop={12}
      >
        <View style={styles.plate}>
          <View style={styles.pivot} />
          <Animated.View style={[styles.lever, leverStyle]}>
            <LinearGradient colors={[colors.brassHighlight, colors.brass, colors.brassShadow]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.arm} />
            <View style={styles.knob} />
          </Animated.View>
        </View>
        <Text style={styles.label}>{busy ? '…' : 'PULL'}</Text>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  wrap: { width: 56, alignItems: 'center' },
  plate: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.walnutDark,
    borderWidth: 2,
    borderColor: colors.brass,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.small,
  },
  pivot: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brassHighlight, zIndex: 2 },
  lever: { position: 'absolute', top: 20, width: 8, height: 34, alignItems: 'center', transformOrigin: 'top' },
  arm: { width: 6, height: 28, borderRadius: 3 },
  knob: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.waxBurgundy, marginTop: -3, borderWidth: 1, borderColor: '#3A0A10' },
  label: { marginTop: 18, fontFamily: fonts.bodyBold, fontSize: 8, letterSpacing: 2, color: colors.brassHighlight },
});
