import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, shadows } from '../theme/tokens';

/** A small note clipped to the letter, quoting the letter being answered. */
export function ReplyClip({ senderName, excerpt }) {
  if (!excerpt) return null;
  return (
    <View style={styles.wrap} accessible accessibilityLabel={`In reply to ${senderName || 'a letter'}: ${excerpt}`}>
      <View style={styles.clip} />
      <View style={styles.note}>
        <Text style={styles.label}>In reply to {senderName ? `${senderName}’s letter` : 'your letter'}</Text>
        <Text style={styles.quote} numberOfLines={3}>
          “{excerpt}”
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start', marginLeft: 26, marginBottom: -10, zIndex: 2, maxWidth: '78%' },
  note: {
    backgroundColor: '#FFFBF0',
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 10,
    borderRadius: 2,
    transform: [{ rotate: '-2deg' }],
    ...shadows.small,
  },
  clip: {
    position: 'absolute',
    top: -6,
    left: 18,
    width: 14,
    height: 26,
    borderRadius: 7,
    borderWidth: 2.5,
    borderColor: '#9A9A9A',
    zIndex: 3,
  },
  label: { fontFamily: fonts.bodyItalic, fontSize: 12, color: colors.textOnPaperMuted, marginBottom: 2 },
  quote: { fontFamily: 'Caveat', fontSize: 18, color: colors.sepia },
});
