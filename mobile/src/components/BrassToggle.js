import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { colors, fonts, springs } from '../theme/tokens';
import { haptics } from '../lib/haptics';

/** Old brass lever switch that flips with a click haptic. */
export function BrassToggle({ value, onValueChange, label, labelColor = colors.textOnPaper }) {
  const angle = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    angle.value = withSpring(value ? 1 : 0, springs.snappy);
  }, [value, angle]);

  const lever = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-35 + angle.value * 70}deg` }],
  }));

  return (
    <Pressable
      style={styles.row}
      onPress={() => {
        haptics.click();
        onValueChange(!value);
      }}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={8}
    >
      {label ? <Text style={[styles.label, { color: labelColor }]}>{label}</Text> : null}
      <LinearGradient
        colors={[colors.brassHighlight, colors.brass, colors.brassShadow]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.plate}
      >
        <View style={styles.screwTop} />
        <View style={styles.pivot}>
          <Animated.View style={[styles.lever, lever]}>
            <View style={styles.knob} />
          </Animated.View>
        </View>
        <View style={styles.screwBottom} />
      </LinearGradient>
      <Text style={[styles.state, { color: labelColor }]}>{value ? 'On' : 'Off'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  label: { flex: 1, fontFamily: fonts.body, fontSize: 16 },
  plate: {
    width: 40,
    height: 52,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.brassShadow,
  },
  screwTop: { position: 'absolute', top: 4, width: 5, height: 5, borderRadius: 3, backgroundColor: colors.brassShadow },
  screwBottom: { position: 'absolute', bottom: 4, width: 5, height: 5, borderRadius: 3, backgroundColor: colors.brassShadow },
  pivot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#5E4826', alignItems: 'center', justifyContent: 'center' },
  lever: { position: 'absolute', width: 6, height: 34, alignItems: 'center', justifyContent: 'flex-start', top: -27 },
  knob: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#2B2118', marginTop: -4 },
  state: { width: 32, marginLeft: 8, fontFamily: fonts.bodyItalic, fontSize: 13 },
});
