import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme/tokens';
import { haptics } from '../lib/haptics';
import { Texture } from './Texture';

/** Leather bookmark tabs sticking up out of the drawer. */
export function LeatherTabs({ tabs, value, onChange }) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <Pressable
            key={t.id}
            onPress={() => {
              if (!active) {
                haptics.click();
                onChange(t.id);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={t.label}
            style={[styles.tab, active && styles.active]}
            hitSlop={4}
          >
            <Texture name="leather" opacity={active ? 1 : 0.7} style={styles.tex} />
            <View style={styles.stitch}>
              <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
                {t.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 16, alignItems: 'flex-end' },
  tab: {
    flex: 1,
    marginHorizontal: 3,
    backgroundColor: colors.leatherDark,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    paddingTop: 6,
    paddingHorizontal: 3,
    paddingBottom: 3,
    marginTop: 8,
    overflow: 'hidden',
  },
  tex: { borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  active: { backgroundColor: colors.leather, marginTop: 0, paddingTop: 10 },
  stitch: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(227, 200, 141, 0.45)',
    borderRadius: 6,
    paddingVertical: 5,
    alignItems: 'center',
  },
  label: { fontFamily: fonts.body, fontSize: 13, color: colors.textOnWoodMuted },
  labelActive: { fontFamily: fonts.bodyBold, color: colors.textOnWood },
});
