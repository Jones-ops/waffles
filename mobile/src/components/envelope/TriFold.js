import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { Texture } from '../Texture';
import { colors } from '../../theme/tokens';

/**
 * A sheet folded in thirds, like a real letter. The middle third stays put;
 * the bottom third folds up over it and the top third folds down over both.
 *
 *   topFold / bottomFold: shared values, 0 = folded, 1 = flat
 *   renderContent(): the full page, sliced into the three panels
 *
 * Folded, the sheet occupies the middle third of its (width × height) box.
 */
export function TriFold({ width, height, topFold, bottomFold, renderContent, paperColor = colors.paper }) {
  const third = height / 3;

  return (
    <View style={{ width, height }} pointerEvents="none">
      <Panel index={1} width={width} third={third} renderContent={renderContent} />
      <Panel index={2} width={width} third={third} fold={bottomFold} hinge="top" renderContent={renderContent} paperColor={paperColor} />
      <Panel index={0} width={width} third={third} fold={topFold} hinge="bottom" renderContent={renderContent} paperColor={paperColor} />
    </View>
  );
}

function Panel({ index, width, third, fold, hinge, renderContent, paperColor }) {
  // Bottom panel swings up about its top edge (+180°); top panel swings down about its bottom edge (−180°).
  const sign = hinge === 'top' ? 1 : -1;

  const panelStyle = useAnimatedStyle(() => {
    if (!fold) return {};
    const angle = (1 - fold.value) * 180 * sign;
    return { transform: [{ perspective: 1200 }, { rotateX: `${angle}deg` }] };
  });
  // Past 90° we are looking at the back of the paper.
  const frontStyle = useAnimatedStyle(() => ({ opacity: !fold || fold.value > 0.5 ? 1 : 0 }));
  const backStyle = useAnimatedStyle(() => ({ opacity: fold && fold.value <= 0.5 ? 1 : 0 }));
  const shadeStyle = useAnimatedStyle(() => ({
    opacity: fold ? Math.sin((1 - fold.value) * Math.PI) * 0.35 : 0,
  }));

  return (
    <Animated.View
      style={[
        styles.panel,
        { top: index * third, width, height: third, transformOrigin: hinge === 'top' ? 'top' : hinge === 'bottom' ? 'bottom' : 'center' },
        panelStyle,
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.clip, frontStyle]}>
        <View style={{ position: 'absolute', top: -index * third, left: 0, width, height: third * 3 }}>{renderContent()}</View>
      </Animated.View>
      {fold && (
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: paperColor }, backStyle]}>
          <Texture name="paperGrain" opacity={0.8} />
        </Animated.View>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, styles.shade, shadeStyle]} />
      {/* the crease */}
      {index === 1 && <View style={styles.creaseTop} />}
      {index === 1 && <View style={styles.creaseBottom} />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', left: 0 },
  clip: { overflow: 'hidden' },
  shade: { backgroundColor: '#1A0E05' },
  creaseTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: 'rgba(90, 60, 30, 0.12)' },
  creaseBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 1, backgroundColor: 'rgba(90, 60, 30, 0.12)' },
});
