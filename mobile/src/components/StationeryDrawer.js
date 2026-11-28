import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { DrawerSheet } from './DrawerSheet';
import { BrassToggle } from './BrassToggle';
import { colors, fonts, shadows } from '../theme/tokens';
import { FONTS, FONT_SIZES, INKS, PAPERS, REVEALS, signatureFontFor } from '../theme/stationery';
import { haptics } from '../lib/haptics';

function InkBottle({ color, selected }) {
  return (
    <Svg width={44} height={58} viewBox="0 0 44 58">
      <Defs>
        <LinearGradient id={`glass-${color}`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.45" />
          <Stop offset="0.3" stopColor="#FFFFFF" stopOpacity="0.08" />
          <Stop offset="1" stopColor="#000000" stopOpacity="0.15" />
        </LinearGradient>
      </Defs>
      <Rect x={15} y={2} width={14} height={9} rx={2} fill={selected ? colors.brassHighlight : '#2B2118'} />
      <Path d="M12 11 H32 V16 Q40 20 40 30 V50 Q40 56 34 56 H10 Q4 56 4 50 V30 Q4 20 12 16 Z" fill={color} />
      <Path d="M12 11 H32 V16 Q40 20 40 30 V50 Q40 56 34 56 H10 Q4 56 4 50 V30 Q4 20 12 16 Z" fill={`url(#glass-${color})`} />
      <Rect x={8} y={32} width={28} height={14} rx={2} fill="#F3EAD6" fillOpacity={0.9} />
    </Svg>
  );
}

function Section({ title, children }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** The stationery drawer: ink bottles, a stack of papers, handwriting, size, natural effect. */
export function StationeryDrawer({ visible, onClose, value, onChange }) {
  const pick = (patch) => {
    haptics.click();
    onChange(patch);
  };

  return (
    <DrawerSheet visible={visible} onClose={onClose} title="Stationery drawer">
      <Section title="Ink">
        <View style={styles.row}>
          {INKS.map((ink) => {
            const selected = value.inkColor === ink.id;
            return (
              <Pressable
                key={ink.id}
                onPress={() => pick({ inkColor: ink.id })}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${ink.label} ink`}
                style={[styles.bottle, selected && styles.selectedLift]}
              >
                <InkBottle color={ink.color} selected={selected} />
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Section title="Paper">
        <View style={styles.row}>
          {PAPERS.map((p, i) => {
            const selected = value.paper === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => pick({ paper: p.id })}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${p.label} paper`}
                style={styles.paperItem}
              >
                <View
                  style={[
                    styles.swatch,
                    { backgroundColor: p.color, transform: [{ rotate: `${(i - 2) * 2}deg` }, { translateY: selected ? -8 : 0 }] },
                    selected && styles.swatchSelected,
                  ]}
                >
                  {p.id === 'lined' && [10, 18, 26, 34].map((y) => <View key={y} style={[styles.rule, { top: y }]} />)}
                  {p.id === 'grid' && <View style={styles.gridHint} />}
                </View>
                <Text style={styles.small}>{p.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Section title="Handwriting">
        {FONTS.map((f) => {
          const selected = value.font === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => pick({ font: f.id })}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${f.label} handwriting`}
              style={[styles.fontRow, selected && styles.fontRowSelected]}
            >
              <Text style={{ fontFamily: f.family, fontSize: 24 * f.sizeBoost, color: colors.inkNavy }} allowFontScaling={false}>
                Dear friend,
              </Text>
              <Text style={styles.fontLabel}>{f.label}</Text>
            </Pressable>
          );
        })}
      </Section>

      <Section title="Signature">
        {[{ id: 'auto', label: 'Automatic', hint: 'A flowing script that suits your handwriting' }, ...FONTS].map((f) => {
          const selected = (value.signatureFont || 'auto') === f.id;
          const family = signatureFontFor(value.font, f.id).family;
          const boost = signatureFontFor(value.font, f.id).sizeBoost;
          return (
            <Pressable
              key={f.id}
              onPress={() => pick({ signatureFont: f.id })}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${f.label} signature`}
              style={[styles.fontRow, selected && styles.fontRowSelected]}
            >
              <Text style={{ fontFamily: family, fontSize: 22 * boost, color: colors.inkNavy }} allowFontScaling={false}>
                Yours, Ada
              </Text>
              <Text style={styles.fontLabel}>{f.label}</Text>
            </Pressable>
          );
        })}
      </Section>

      <Section title="When they open it">
        <Text style={styles.sectionHint}>How your words appear as they read.</Text>
        {REVEALS.map((r) => {
          const selected = (value.reveal || 'inkBleed') === r.id;
          return (
            <Pressable
              key={r.id}
              onPress={() => pick({ reveal: r.id })}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${r.label}. ${r.hint}`}
              style={[styles.revealRow, selected && styles.revealRowSelected]}
            >
              <View style={[styles.radio, selected && styles.radioOn]} />
              <View style={styles.revealText}>
                <Text style={[styles.revealLabel, selected && styles.revealLabelSelected]}>{r.label}</Text>
                <Text style={styles.revealHint}>{r.hint}</Text>
              </View>
            </Pressable>
          );
        })}
        <Text style={styles.sectionHint}>Readers who turn on reduced motion or use a screen reader see the words straight away.</Text>
      </Section>

      <Section title="Size">
        <View style={styles.sizes}>
          {FONT_SIZES.map((s) => {
            const selected = value.fontSize === s.id;
            return (
              <Pressable
                key={s.id}
                onPress={() => pick({ fontSize: s.id })}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.sizeChip, selected && styles.sizeChipSelected]}
              >
                <Text style={[styles.sizeText, selected && styles.sizeTextSelected]}>{s.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Section title="Natural handwriting">
        <BrassToggle
          value={value.naturalEffect !== false}
          onValueChange={(v) => onChange({ naturalEffect: v })}
          label="A gentle wobble, like a real pen"
          labelColor={colors.textOnWood}
        />
      </Section>
    </DrawerSheet>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 22 },
  sectionTitle: { fontFamily: fonts.heading, fontSize: 16, color: colors.brassHighlight, marginBottom: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  bottle: { padding: 2 },
  selectedLift: { transform: [{ translateY: -6 }] },
  paperItem: { alignItems: 'center', width: 58 },
  swatch: { width: 46, height: 58, borderRadius: 2, ...shadows.small, overflow: 'hidden' },
  swatchSelected: { borderWidth: 2, borderColor: colors.brassHighlight },
  rule: { position: 'absolute', left: 4, right: 4, height: 1, backgroundColor: 'rgba(70,110,160,0.35)' },
  gridHint: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 0.5,
    borderColor: 'rgba(70,120,150,0.4)',
    margin: 6,
    borderStyle: 'dashed',
  },
  small: { marginTop: 6, fontFamily: fonts.body, fontSize: 12, color: colors.textOnWoodMuted },
  fontRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.paper,
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  fontRowSelected: { borderColor: colors.brassHighlight },
  fontLabel: { fontFamily: fonts.bodyItalic, fontSize: 12, color: colors.textOnPaperMuted },
  sectionHint: { fontFamily: fonts.bodyItalic, fontSize: 12, color: colors.textOnWoodMuted, marginBottom: 8 },
  revealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 6,
    backgroundColor: 'rgba(20, 12, 6, 0.35)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  revealRowSelected: { borderColor: colors.brassHighlight, backgroundColor: 'rgba(20, 12, 6, 0.6)' },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.brass, marginRight: 12 },
  radioOn: { backgroundColor: colors.brassHighlight },
  revealText: { flex: 1 },
  revealLabel: { fontFamily: fonts.body, fontSize: 16, color: colors.textOnWood },
  revealLabelSelected: { fontFamily: fonts.bodyBold },
  revealHint: { fontFamily: fonts.bodyItalic, fontSize: 12, color: colors.textOnWoodMuted, marginTop: 1 },
  sizes: { flexDirection: 'row' },
  sizeChip: {
    flex: 1,
    marginHorizontal: 4,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.leatherDark,
    alignItems: 'center',
  },
  sizeChipSelected: { backgroundColor: colors.brass },
  sizeText: { fontFamily: fonts.body, fontSize: 14, color: colors.textOnWood },
  sizeTextSelected: { color: colors.walnutDark, fontFamily: fonts.bodyBold },
});
