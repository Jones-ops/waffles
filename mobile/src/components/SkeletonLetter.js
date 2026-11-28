import { StyleSheet, View } from 'react-native';
import { colors, radius } from '../theme/tokens';
import { Shimmer } from './Shimmer';

const WIDTHS = ['38%', '92%', '86%', '95%', '70%', '89%', '93%', '64%', '30%', '22%'];

/** Paper-shaped placeholder with handwriting-line placeholders of varied widths. */
export function SkeletonLetter({ style }) {
  return (
    <View style={[styles.paper, style]} accessible accessibilityLabel="Loading the letter">
      {WIDTHS.map((w, i) => (
        <View
          key={i}
          style={[styles.line, { width: w, alignSelf: i >= WIDTHS.length - 2 ? 'flex-end' : 'flex-start' }]}
        />
      ))}
      <Shimmer />
    </View>
  );
}

const styles = StyleSheet.create({
  paper: {
    backgroundColor: colors.paper,
    opacity: 0.8,
    borderRadius: radius.paper,
    padding: 28,
    paddingTop: 36,
    aspectRatio: 1 / 1.38,
    overflow: 'hidden',
  },
  line: {
    height: 11,
    borderRadius: 6,
    backgroundColor: 'rgba(31, 42, 68, 0.12)',
    marginBottom: 22,
  },
});
