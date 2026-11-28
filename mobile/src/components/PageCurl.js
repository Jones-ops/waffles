import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { Texture } from './Texture';
import { haptics } from '../lib/haptics';
import { playSound } from '../lib/sounds';
import { colors } from '../theme/tokens';

const TURN_THRESHOLD = 0.4;
const FLICK_VELOCITY = 900;

/**
 * Turn pages with a drag. A fold line follows the finger from the right edge:
 * left of it you see the page, right of it the next page, and the turned-over
 * back of the sheet (tilted toward the finger, like a held corner) lies across
 * the fold with a curling shadow. Released past 40% (or flicked) the page
 * turns; otherwise it springs back.
 *
 * pages: array of elements, each exactly width × height.
 */
export function PageCurl({ pages, width, height, index, onIndexChange, paperColor = colors.paper }) {
  const count = pages.length;
  const progress = useSharedValue(0); // 0 = flat, 1 = turned over
  const dir = useSharedValue(0); // 1 forward (turning current), -1 back (un-turning previous)
  const idx = useSharedValue(index);
  const tilt = useSharedValue(0); // −1 top corner … 1 bottom corner
  // Reset the curl only once React has rendered the new page, so the old
  // page never flashes for a frame.
  useEffect(() => {
    idx.value = index;
    dir.value = 0;
    progress.value = 0;
  }, [index, idx, dir, progress]);

  const commit = (next) => {
    haptics.light();
    playSound('rustle');
    onIndexChange(next);
  };

  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-16, 16],
    onActivate: (e) => {
      'worklet';
      dir.value = e.translationX < 0 ? 1 : -1;
      tilt.value = (e.y / height - 0.5) * 2;
      progress.value = dir.value === 1 ? 0 : 1;
    },
    onUpdate: (e) => {
      'worklet';
      const forward = dir.value === 1;
      const atEnd = forward ? idx.value >= count - 1 : idx.value <= 0;
      let p = forward ? -e.translationX / width : 1 - e.translationX / width;
      p = Math.min(1, Math.max(0, p));
      // Nothing to turn to: resist after a little.
      if (atEnd) p = forward ? Math.min(p, 0.08) : Math.max(p, 0.92);
      progress.value = p;
      tilt.value = (e.y / height - 0.5) * 2;
    },
    onDeactivate: (e) => {
      'worklet';
      const forward = dir.value === 1;
      const atEnd = forward ? idx.value >= count - 1 : idx.value <= 0;
      const turned = forward
        ? progress.value > TURN_THRESHOLD || e.velocityX < -FLICK_VELOCITY
        : 1 - progress.value > TURN_THRESHOLD || e.velocityX > FLICK_VELOCITY;

      if (!atEnd && turned) {
        const target = forward ? 1 : 0;
        const next = idx.value + (forward ? 1 : -1);
        progress.value = withTiming(target, { duration: 260, easing: Easing.out(Easing.cubic) }, (done) => {
          if (done) runOnJS(commit)(next);
        });
      } else {
        progress.value = withSpring(forward ? 0 : 1, { damping: 18, stiffness: 180 }, (done) => {
          if (done) {
            dir.value = 0;
            progress.value = 0;
          }
        });
      }
    },
  });

  // Fold line: right edge (p = 0) → left edge (p = 1).
  const currentLayer = useAnimatedStyle(() => ({
    // Current page: turning when going forward, the page underneath when going back.
    width: dir.value === 1 ? width * (1 - progress.value) : width,
  }));
  const previousLayer = useAnimatedStyle(() => ({
    width: dir.value === -1 ? width * (1 - progress.value) : 0,
  }));
  const nextLayer = useAnimatedStyle(() => ({ opacity: dir.value === 1 ? 1 : 0 }));

  const flapStyle = useAnimatedStyle(() => {
    const fold = width * (1 - progress.value);
    const flapW = Math.min(width - fold, fold);
    return {
      opacity: dir.value === 0 || progress.value <= 0.001 ? 0 : 1,
      left: fold - flapW,
      width: flapW,
      transform: [{ rotate: `${tilt.value * 6 * Math.sin(progress.value * Math.PI)}deg` }],
    };
  });
  const castShadow = useAnimatedStyle(() => ({
    opacity: dir.value === 0 ? 0 : Math.sin(progress.value * Math.PI) * 0.9,
    left: width * (1 - progress.value),
  }));

  const page = (i) => (i >= 0 && i < count ? pages[i] : null);

  return (
    <GestureDetector gesture={pan}>
      <View
        style={{ width, height }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Page ${index + 1} of ${count}`}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'increment' && index < count - 1) commit(index + 1);
          if (e.nativeEvent.actionName === 'decrement' && index > 0) commit(index - 1);
        }}
      >
        {/* next page, revealed when turning forward */}
        <Animated.View style={[styles.layer, nextLayer]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {page(index + 1)}
        </Animated.View>
        {/* current page */}
        <Animated.View style={[styles.layer, styles.clip, currentLayer]}>
          <View style={{ width, height }}>{page(index)}</View>
        </Animated.View>
        {/* previous page, laid back down when turning back */}
        <Animated.View style={[styles.layer, styles.clip, previousLayer]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <View style={{ width, height }}>{page(index - 1)}</View>
        </Animated.View>
        {/* shadow the curl casts on the page beneath */}
        <Animated.View style={[styles.castShadow, { height }, castShadow]} pointerEvents="none">
          <LinearGradient colors={['rgba(20,10,4,0.45)', 'rgba(20,10,4,0)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
        {/* the turned-over back of the sheet */}
        <Animated.View style={[styles.flap, { height, backgroundColor: paperColor }, flapStyle]} pointerEvents="none">
          <Texture name="paperGrain" opacity={0.8} />
          <LinearGradient
            colors={['rgba(20,10,4,0.28)', 'rgba(255,250,235,0.25)', 'rgba(20,10,4,0.12)']}
            locations={[0, 0.7, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0, bottom: 0 },
  clip: { overflow: 'hidden' },
  castShadow: { position: 'absolute', top: 0, width: 34 },
  flap: {
    position: 'absolute',
    top: 0,
    borderRadius: 3,
    overflow: 'hidden',
    shadowColor: '#1A0E05',
    shadowOffset: { width: -4, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
});
