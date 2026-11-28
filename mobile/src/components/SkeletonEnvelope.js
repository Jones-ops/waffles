import { StyleSheet, View } from 'react-native';
import { colors, radius } from '../theme/tokens';
import { Shimmer } from './Shimmer';

/** Envelope-shaped placeholder: kraft rectangle, faint seal circle, name lines. */
export function SkeletonEnvelope() {
  return (
    <View style={styles.envelope} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.seal} />
      <View style={[styles.line, { width: '42%', bottom: 40 }]} />
      <View style={[styles.line, { width: '26%', bottom: 22, opacity: 0.7 }]} />
      <View style={styles.postmark} />
      <Shimmer />
    </View>
  );
}

export function SkeletonMailbox({ count = 5 }) {
  return (
    <View accessible accessibilityLabel="Loading your letters">
      {Array.from({ length: count }, (_, i) => (
        <SkeletonEnvelope key={i} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  envelope: {
    height: 150,
    marginHorizontal: 20,
    marginBottom: 16,
    borderRadius: radius.paper,
    backgroundColor: colors.kraft,
    opacity: 0.55,
    overflow: 'hidden',
  },
  seal: {
    position: 'absolute',
    left: '50%',
    top: 50,
    marginLeft: -20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(90, 50, 20, 0.25)',
  },
  line: {
    position: 'absolute',
    left: 20,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(70, 40, 15, 0.25)',
  },
  postmark: {
    position: 'absolute',
    right: 18,
    top: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'rgba(70, 40, 15, 0.2)',
  },
});
