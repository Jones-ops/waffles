import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '../../theme/tokens';

/**
 * The back of an envelope split into two layers so a letter can sit inside it:
 *
 *   <EnvelopeBack/>   inside of the envelope + the flap when it is open
 *   ...letter...
 *   <EnvelopeFront/>  the pocket + the flap when it is closed (with its seal)
 *
 * flap: shared value, 0 = closed, 1 = open (rotateX about the top edge, perspective 1000).
 */
export const flapHeightFor = (height) => height * 0.58;

function FlapShape({ width, height, fill, stroke }) {
  const fh = flapHeightFor(height);
  return (
    <Svg width={width} height={fh}>
      <Path d={`M0 0 L${width} 0 L${width / 2 + 10} ${fh - 4} Q${width / 2} ${fh + 2} ${width / 2 - 10} ${fh - 4} Z`} fill={fill} />
      <Path
        d={`M0 0 L${width / 2 - 10} ${fh - 4} Q${width / 2} ${fh + 2} ${width / 2 + 10} ${fh - 4} L${width} 0`}
        fill="none"
        stroke={stroke}
        strokeWidth={1}
      />
    </Svg>
  );
}

function useFlapStyle(flap, showWhen) {
  return useAnimatedStyle(() => {
    const open = flap.value > 0.5;
    return {
      opacity: showWhen === 'open' ? (open ? 1 : 0) : open ? 0 : 1,
      transform: [{ perspective: 1000 }, { rotateX: `${flap.value * 180}deg` }],
    };
  });
}

export function EnvelopeBack({ width, height, flap }) {
  const fh = flapHeightFor(height);
  const openFlap = useFlapStyle(flap, 'open');
  return (
    <View style={{ width, height }} pointerEvents="none">
      {/* inside of the envelope */}
      <View style={[StyleSheet.absoluteFill, styles.inside]} />
      {/* flap folded back, showing its inside */}
      <Animated.View style={[styles.flap, { width, height: fh, transformOrigin: 'top' }, openFlap]}>
        <FlapShape width={width} height={height} fill="#9C774D" stroke="rgba(60, 38, 18, 0.35)" />
      </Animated.View>
    </View>
  );
}

export function EnvelopeFront({ width, height, flap, seal, children }) {
  const fh = flapHeightFor(height);
  const closedFlap = useFlapStyle(flap, 'closed');
  const pocket = `M0 0 L${width / 2} ${fh * 0.82} L${width} 0 L${width} ${height} L0 ${height} Z`;
  return (
    <View style={{ width, height }} pointerEvents="none">
      {/* pocket: kraft texture clipped by the pocket outline */}
      <View style={[StyleSheet.absoluteFill, styles.pocketWrap]}>
        <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="pocketLight" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#FFF4DC" stopOpacity="0.2" />
              <Stop offset="0.6" stopColor="#FFF4DC" stopOpacity="0" />
              <Stop offset="1" stopColor="#3A2210" stopOpacity="0.22" />
            </LinearGradient>
          </Defs>
          <Path d={pocket} fill={colors.kraft} />
          <Path d={pocket} fill="url(#pocketLight)" />
          {/* side and bottom flap seams */}
          <Path d={`M0 ${height} L${width * 0.42} ${height * 0.5} M${width} ${height} L${width * 0.58} ${height * 0.5}`} stroke="rgba(80, 52, 26, 0.35)" strokeWidth={1} />
          <Rect x="0.5" y="0.5" width={width - 1} height={height - 1} fill="none" stroke="rgba(60, 38, 18, 0.25)" />
        </Svg>
      </View>
      {/* closed flap with the seal at its tip; it rotates with the flap */}
      <Animated.View style={[styles.flap, { width, height: fh, transformOrigin: 'top' }, closedFlap]}>
        <View style={StyleSheet.absoluteFill}>
          <FlapShape width={width} height={height} fill="#C4A071" stroke="rgba(80, 52, 26, 0.45)" />
        </View>
        {seal ? <View style={[styles.sealSlot, { top: fh - 34, left: width / 2 - 30 }]}>{seal}</View> : null}
      </Animated.View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  inside: { backgroundColor: '#7E5C38', borderRadius: 3 },
  flap: { position: 'absolute', top: 0, left: 0 },
  pocketWrap: { borderRadius: 3, overflow: 'hidden' },
  sealSlot: { position: 'absolute', width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
});
