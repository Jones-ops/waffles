import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { fonts } from '../../theme/tokens';

/**
 * Spotify attribution: the icon and wordmark-style label linking to Spotify.
 * Drawn to Spotify's icon proportions in Spotify Green. Before a store release,
 * swap in the official logo files from Spotify's design resources.
 */
export function SpotifyMark({ size = 18, color = '#1ED760', labelColor = '#FFFFFF', onPress, label = 'Spotify' }) {
  const content = (
    <View style={styles.row}>
      <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
        <Circle cx={12} cy={12} r={12} fill={color} />
        <Path d="M6.2 9.3c3.9-1.2 8.4-.9 11.8 1.1" stroke="#000" strokeWidth={1.9} strokeLinecap="round" fill="none" />
        <Path d="M6.8 12.6c3.2-.9 6.8-.6 9.6 1" stroke="#000" strokeWidth={1.6} strokeLinecap="round" fill="none" />
        <Path d="M7.4 15.6c2.6-.7 5.3-.4 7.5.8" stroke="#000" strokeWidth={1.3} strokeLinecap="round" fill="none" />
      </Svg>
      {label ? <Text style={[styles.label, { color: labelColor, fontSize: size * 0.8 }]}>{label}</Text> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={`Open in ${label || 'Spotify'}`} hitSlop={8}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  label: { marginLeft: 6, fontFamily: fonts.bodyBold },
});
