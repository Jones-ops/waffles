import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../lib/motion';

/**
 * A soft warm light sweeping diagonally across its parent (1.4 s loop),
 * like lamplight sliding over paper. Place inside a view with overflow hidden.
 */
export function Shimmer({ tint = 'rgba(255, 240, 205, 0.5)' }) {
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);

  useEffect(() => {
    if (!width || reduceMotion) return undefined;
    x.value = 0;
    x.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, false);
    return () => cancelAnimation(x);
  }, [width, reduceMotion, x]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -width + x.value * width * 2.2 }, { rotate: '18deg' }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {!reduceMotion && width > 0 && (
        <Animated.View style={[styles.band, { width: width * 0.55 }, style]}>
          <LinearGradient
            colors={['transparent', tint, 'transparent']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute', top: '-50%', bottom: '-50%' },
});
