import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../lib/motion';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, shadows } from '../theme/tokens';
import { BrassButton } from './BrassButton';

const TONES = {
  info: { pin: colors.inkNavy },
  success: { pin: '#2E6B3A' },
  error: { pin: colors.waxRed },
};

/**
 * A small paper note pinned with a pushpin. It drops in and swings slightly.
 * `torn` gives it a ripped bottom edge (used for error states).
 */
export function PaperNote({ message, title, tone = 'info', torn = false, onPress, actionLabel, onAction, style }) {
  const reduceMotion = useReducedMotion();
  const drop = useSharedValue(reduceMotion ? 0 : -60);
  const swing = useSharedValue(0);
  const fade = useSharedValue(reduceMotion ? 0 : 1);

  useEffect(() => {
    if (reduceMotion) {
      fade.value = withTiming(1, { duration: 200 });
      return;
    }
    drop.value = withSpring(0, { damping: 14, stiffness: 160 });
    swing.value = withSequence(
      withTiming(-5, { duration: 160 }),
      withSpring(0, { damping: 4, stiffness: 120, mass: 0.6 })
    );
  }, [reduceMotion, drop, swing, fade]);

  const animated = useAnimatedStyle(() => ({
    opacity: reduceMotion ? fade.value : 1,
    transform: [{ translateY: drop.value }, { rotate: `${swing.value - 1}deg` }],
  }));

  const pin = TONES[tone]?.pin || TONES.info.pin;

  return (
    <Animated.View style={[styles.wrap, animated, style]}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={tone === 'error' ? 'alert' : undefined}
        accessibilityLiveRegion="polite"
        style={[styles.note, torn && styles.tornNote]}
      >
        {title ? <Text style={styles.title}>{title}</Text> : null}
        <Text style={styles.text}>{message}</Text>
        {actionLabel && onAction ? (
          <BrassButton title={actionLabel} onPress={onAction} size="sm" style={styles.action} />
        ) : null}
        {torn && (
          <Svg style={styles.tear} width="100%" height={10} viewBox="0 0 100 10" preserveAspectRatio="none">
            <Path d="M0 0 L100 0 L100 4 L94 9 L88 3 L80 8 L73 2 L66 9 L58 4 L50 9 L43 3 L35 8 L27 2 L19 9 L11 4 L5 8 L0 3 Z" fill="#FBF6EA" />
          </Svg>
        )}
      </Pressable>
      {/* pushpin */}
      <View style={styles.pinShadow} />
      <View style={[styles.pin, { backgroundColor: pin }]}>
        <View style={styles.pinShine} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'center', alignItems: 'center', maxWidth: 340, width: '86%' },
  note: {
    width: '100%',
    backgroundColor: '#FBF6EA',
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 14,
    borderRadius: 2,
    ...shadows.paper,
  },
  tornNote: { paddingBottom: 20, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  tear: { position: 'absolute', left: 0, right: 0, bottom: -9 },
  title: { fontFamily: fonts.heading, fontSize: 17, color: colors.textOnPaper, marginBottom: 4, textAlign: 'center' },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.textOnPaper, textAlign: 'center' },
  action: { marginTop: 12, alignSelf: 'center' },
  pin: {
    position: 'absolute',
    top: -6,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.3)',
  },
  pinShine: { position: 'absolute', top: 2, left: 3, width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.6)' },
  pinShadow: {
    position: 'absolute',
    top: -2,
    marginLeft: 6,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(20, 10, 4, 0.25)',
  },
});
