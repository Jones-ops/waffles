import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../lib/motion';
import { WoodDesk, OrbitLoader } from '../components';
import { colors, fonts } from '../theme/tokens';

/**
 * Launch: the desk fades in, then the lamp "clicks on" and warm light spreads
 * from the top-left while the saved session is restored.
 */
export function LaunchScreen() {
  const reduceMotion = useReducedMotion();
  const desk = useSharedValue(0);
  const lamp = useSharedValue(0);

  useEffect(() => {
    desk.value = withTiming(1, { duration: reduceMotion ? 200 : 500 });
    lamp.value = withDelay(reduceMotion ? 0 : 450, withTiming(1, { duration: reduceMotion ? 200 : 700 }));
  }, [desk, lamp, reduceMotion]);

  const deskStyle = useAnimatedStyle(() => ({ opacity: desk.value }));
  const lampStyle = useAnimatedStyle(() => ({
    opacity: lamp.value,
    transform: [{ scale: 0.6 + lamp.value * 0.4 }],
  }));

  return (
    <View style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, deskStyle]}>
        <WoodDesk lamp={false}>
          <Animated.View style={[styles.glow, lampStyle]} pointerEvents="none" />
          <View style={styles.center}>
            <Text style={styles.title} accessibilityRole="header">
              Waffles
            </Text>
            <Text style={styles.subtitle}>letters for two</Text>
            <OrbitLoader size="large" color={colors.brassHighlight} caption={true} captionColor={colors.textOnWoodMuted} style={styles.loader} />
          </View>
        </WoodDesk>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.walnutDark },
  glow: {
    position: 'absolute',
    top: -260,
    left: -260,
    width: 620,
    height: 620,
    borderRadius: 310,
    backgroundColor: 'rgba(255, 196, 120, 0.16)',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.heading, fontSize: 48, color: colors.textOnWood },
  subtitle: { fontFamily: fonts.bodyItalic, fontSize: 17, color: colors.textOnWoodMuted, marginTop: 4 },
  loader: { marginTop: 48 },
});
