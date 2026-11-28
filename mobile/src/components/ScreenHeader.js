import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, shadows } from '../theme/tokens';
import { haptics } from '../lib/haptics';

/** A round brass knob button (back, settings…). */
export function BrassKnob({ label, glyph, onPress }) {
  return (
    <Pressable
      onPress={() => {
        haptics.light();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      style={({ pressed }) => [styles.knobWrap, pressed && { transform: [{ scale: 0.94 }] }]}
    >
      <LinearGradient
        colors={[colors.brassHighlight, colors.brass, colors.brassShadow]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={styles.knob}
      >
        <Text style={styles.glyph}>{glyph}</Text>
      </LinearGradient>
    </Pressable>
  );
}

export function ScreenHeader({ title, subtitle, onBack, right }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <View style={styles.side}>{onBack ? <BrassKnob label="Back" glyph="‹" onPress={onBack} /> : null}</View>
      <View style={styles.center}>
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.side, styles.sideRight]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12 },
  side: { width: 52 },
  sideRight: { alignItems: 'flex-end' },
  center: { flex: 1, alignItems: 'center' },
  title: { fontFamily: fonts.heading, fontSize: 24, color: colors.textOnWood },
  subtitle: { fontFamily: fonts.bodyItalic, fontSize: 14, color: colors.textOnWoodMuted, marginTop: 2 },
  knobWrap: { borderRadius: 20, ...shadows.small },
  knob: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.brassShadow,
  },
  glyph: { fontSize: 22, lineHeight: 26, color: colors.walnutDark, fontFamily: fonts.bodyBold },
});
