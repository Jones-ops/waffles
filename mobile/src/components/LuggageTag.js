import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, fonts, shadows } from '../theme/tokens';

/** A vintage luggage tag on a string, showing the invite code. */
export function LuggageTag({ code, caption, children }) {
  const spaced = (code || '').split('').join(' ');
  return (
    <View style={styles.wrap}>
      <Svg width={60} height={50} style={styles.string}>
        <Path d="M30 0 C 10 18, 50 26, 30 48" stroke="#8A6A45" strokeWidth={2} fill="none" />
      </Svg>
      <View style={styles.tag} accessible accessibilityLabel={`Invite code ${spaced}`}>
        <View style={styles.notch}>
          <Svg width={22} height={22}>
            <Circle cx={11} cy={11} r={9} fill="#9C7A52" />
            <Circle cx={11} cy={11} r={5} fill={colors.walnutDark} />
          </Svg>
        </View>
        <Text style={styles.caption}>{caption || 'Your invite code'}</Text>
        <Text style={styles.code} selectable>
          {code}
        </Text>
        <View style={styles.rule} />
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  string: { marginBottom: -6 },
  tag: {
    width: 280,
    backgroundColor: '#D9BC8E',
    borderRadius: 6,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingTop: 36,
    paddingHorizontal: 22,
    paddingBottom: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#B08D60',
    transform: [{ rotate: '-2deg' }],
    ...shadows.paper,
  },
  notch: { position: 'absolute', top: 8 },
  caption: { fontFamily: fonts.bodyItalic, fontSize: 14, color: '#5B4027' },
  code: {
    marginTop: 6,
    fontFamily: fonts.heading,
    fontSize: 40,
    letterSpacing: 6,
    color: colors.walnutDark,
  },
  rule: { alignSelf: 'stretch', height: 1, backgroundColor: 'rgba(58, 36, 20, 0.3)', marginVertical: 14 },
});
