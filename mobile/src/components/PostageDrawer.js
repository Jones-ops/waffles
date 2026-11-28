import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DrawerSheet } from './DrawerSheet';
import { WaxSeal } from './WaxSeal';
import { colors, fonts } from '../theme/tokens';
import { haptics } from '../lib/haptics';

export const DELIVERY_OPTIONS = [
  { id: 'instant', label: 'Instant', hint: 'Arrives as soon as it’s sealed' },
  { id: 'hour', label: 'In 1 hour', hint: 'Held at the post office for an hour' },
  { id: 'morning', label: 'Tomorrow morning', hint: 'Arrives at 8:00 in their time zone' },
];

export const LIFESPAN_OPTIONS = [
  { id: 'forever', lifespan: { mode: 'forever' }, label: 'Keep forever', hint: 'Stays in both mailboxes' },
  { id: 'readOnce', lifespan: { mode: 'readOnce' }, label: 'Read once', hint: 'Fades away when they close it' },
  { id: 'fade1', lifespan: { mode: 'fadeAfter', days: 1 }, label: 'Fades after 1 day', hint: 'Counted from when they first read it' },
  { id: 'fade7', lifespan: { mode: 'fadeAfter', days: 7 }, label: 'Fades after 7 days', hint: 'Counted from when they first read it' },
  { id: 'fade30', lifespan: { mode: 'fadeAfter', days: 30 }, label: 'Fades after 30 days', hint: 'Counted from when they first read it' },
];

export const lifespanId = (l) => (l?.mode === 'fadeAfter' ? `fade${l.days}` : l?.mode || 'forever');

export function describePostage(delivery, lifespan) {
  const d = DELIVERY_OPTIONS.find((o) => o.id === delivery) || DELIVERY_OPTIONS[0];
  const l = LIFESPAN_OPTIONS.find((o) => o.id === lifespanId(lifespan)) || LIFESPAN_OPTIONS[0];
  return `${d.label} · ${l.label}`;
}

function Option({ selected, label, hint, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}. ${hint}`}
      style={[styles.option, selected && styles.optionSelected]}
    >
      <View style={[styles.radio, selected && styles.radioOn]} />
      <View style={styles.optionText}>
        <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>{label}</Text>
        <Text style={styles.optionHint}>{hint}</Text>
      </View>
    </Pressable>
  );
}

/** Postage: when the letter arrives and how long it lasts. */
export function PostageDrawer({ visible, onClose, delivery, lifespan, partnerName, onChange }) {
  const disappearing = lifespanId(lifespan) !== 'forever';
  return (
    <DrawerSheet visible={visible} onClose={onClose} title="Postage">
      <Text style={styles.section}>Delivery</Text>
      {DELIVERY_OPTIONS.map((o) => (
        <Option
          key={o.id}
          selected={delivery === o.id}
          label={o.label}
          hint={o.id === 'morning' && partnerName ? `Arrives at 8:00 in ${partnerName}’s time zone` : o.hint}
          onPress={() => {
            haptics.click();
            onChange({ delivery: o.id });
          }}
        />
      ))}

      <Text style={[styles.section, styles.gap]}>How long it lasts</Text>
      {LIFESPAN_OPTIONS.map((o) => (
        <Option
          key={o.id}
          selected={lifespanId(lifespan) === o.id}
          label={o.label}
          hint={o.hint}
          onPress={() => {
            haptics.click();
            onChange({ lifespan: o.lifespan });
          }}
        />
      ))}

      {disappearing && (
        <View style={styles.notice}>
          <WaxSeal size={40} color={colors.waxBlack} seed={9} />
          <Text style={styles.noticeText}>
            Sealed in black wax. It can’t be kept or exported, and screenshots are blocked where the phone allows. Photos taken
            with another device can’t be prevented.
          </Text>
        </View>
      )}
    </DrawerSheet>
  );
}

const styles = StyleSheet.create({
  section: { fontFamily: fonts.heading, fontSize: 16, color: colors.brassHighlight, marginBottom: 8 },
  gap: { marginTop: 18 },
  option: {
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
  optionSelected: { borderColor: colors.brassHighlight, backgroundColor: 'rgba(20, 12, 6, 0.6)' },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.brass, marginRight: 12 },
  radioOn: { backgroundColor: colors.brassHighlight },
  optionText: { flex: 1 },
  optionLabel: { fontFamily: fonts.body, fontSize: 16, color: colors.textOnWood },
  optionLabelSelected: { fontFamily: fonts.bodyBold },
  optionHint: { fontFamily: fonts.bodyItalic, fontSize: 12, color: colors.textOnWoodMuted, marginTop: 1 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    padding: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  noticeText: { flex: 1, marginLeft: 12, fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.textOnWood },
});
