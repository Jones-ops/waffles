import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { colors, fonts, radius, shadows, springs } from '../theme/tokens';
import { haptics } from '../lib/haptics';
import { OrbitLoader } from './OrbitLoader';

const VARIANTS = {
  brass: {
    face: ['#EED9A6', colors.brassHighlight, colors.brass, '#94733F'],
    pressed: ['#B9975F', colors.brass, '#94733F', '#7D6236'],
    border: colors.brassShadow,
    text: '#3A2414',
    loader: colors.walnutDark,
  },
  leather: {
    face: ['#8A4E33', colors.leather, '#5A2F1D', colors.leatherDark],
    pressed: ['#5A2F1D', colors.leatherDark, '#3B1E12', '#3B1E12'],
    border: '#2E160C',
    text: colors.textOnWood,
    loader: colors.brassHighlight,
  },
};

/**
 * Metallic brass button. Pressing sinks it (inner shadow), scales to 0.97 and
 * gives a light haptic. `loading` swaps the label for a small orbit loader.
 */
export function BrassButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'brass',
  size = 'md',
  style,
  accessibilityLabel,
  accessibilityHint,
  icon,
}) {
  const v = VARIANTS[variant] || VARIANTS.brass;
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const inactive = disabled || loading;
  const small = size === 'sm';

  return (
    <Animated.View style={[animated, inactive && styles.disabled, style]}>
      <Pressable
        onPress={onPress}
        disabled={inactive}
        onPressIn={() => {
          setPressed(true);
          scale.value = withSpring(0.97, springs.snappy);
          haptics.light();
        }}
        onPressOut={() => {
          setPressed(false);
          scale.value = withSpring(1, springs.snappy);
        }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || title}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: inactive, busy: loading }}
        hitSlop={6}
        style={[styles.outer, { borderColor: v.border }, !pressed && shadows.small]}
      >
        <LinearGradient
          colors={pressed ? v.pressed : v.face}
          locations={[0, 0.18, 0.7, 1]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.4, y: 1 }}
          style={[styles.face, small && styles.faceSmall]}
        >
          {/* highlight edge from the top-left lamp */}
          <View style={[styles.highlight, pressed && { opacity: 0 }]} />
          {/* inner shadow when pressed */}
          {pressed && (
            <LinearGradient
              colors={['rgba(40, 22, 8, 0.45)', 'rgba(40, 22, 8, 0)']}
              style={styles.innerShadow}
              pointerEvents="none"
            />
          )}
          {loading ? (
            <OrbitLoader size="small" color={v.loader} />
          ) : (
            <View style={styles.row}>
              {icon ? <Text style={[styles.icon, { color: v.text }]}>{icon}</Text> : null}
              <Text style={[styles.label, small && styles.labelSmall, { color: v.text }]} numberOfLines={1}>
                {title}
              </Text>
            </View>
          )}
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outer: {
    borderRadius: radius.button,
    borderWidth: 1,
  },
  face: {
    minHeight: 48,
    paddingHorizontal: 22,
    borderRadius: radius.button - 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  faceSmall: { minHeight: 36, paddingHorizontal: 14 },
  highlight: {
    position: 'absolute',
    top: 1,
    left: 6,
    right: 6,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 250, 230, 0.8)',
  },
  innerShadow: { position: 'absolute', top: 0, left: 0, right: 0, height: 14 },
  row: { flexDirection: 'row', alignItems: 'center' },
  icon: { fontSize: 16, marginRight: 8 },
  label: { fontFamily: fonts.bodyBold, fontSize: 16, letterSpacing: 0.4 },
  labelSmall: { fontSize: 14 },
  disabled: { opacity: 0.55 },
});
