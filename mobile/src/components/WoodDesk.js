import { memo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg';
import { colors } from '../theme/tokens';
import { Texture } from './Texture';
import { useCandlelight } from '../lib/theme';

/**
 * Walnut desk surface: tiled wood texture, a soft vignette, and the warm
 * top-left lamp glow that every shadow in the app is cast from.
 */
function WoodDeskImpl({ children, style, lamp = true }) {
  const { width, height } = useWindowDimensions();
  const candle = useCandlelight();
  return (
    <View style={[styles.root, style]}>
      <Texture name="wood" />
      <Svg style={StyleSheet.absoluteFill} width={width} height={height} pointerEvents="none">
        <Defs>
          <RadialGradient id="lamp" cx="0.05" cy="0.0" rx="1.1" ry="0.85" fx="0.05" fy="0.0">
            <Stop offset="0" stopColor="#FFD9A0" stopOpacity="0.34" />
            <Stop offset="0.45" stopColor="#FFB870" stopOpacity="0.1" />
            <Stop offset="1" stopColor="#000000" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="candle" cx="0.5" cy="1.05" rx="0.95" ry="0.75" fx="0.5" fy="1.05">
            <Stop offset="0" stopColor="#FFB25C" stopOpacity="0.3" />
            <Stop offset="0.5" stopColor="#FF8A3D" stopOpacity="0.08" />
            <Stop offset="1" stopColor="#000000" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="vignette" cx="0.45" cy="0.4" r="0.85">
            <Stop offset="0.55" stopColor="#000000" stopOpacity="0" />
            <Stop offset="1" stopColor="#120804" stopOpacity="0.6" />
          </RadialGradient>
        </Defs>
        {/* darken the grain enough for text on wood to stay readable (WCAG AA) */}
        <Rect x="0" y="0" width={width} height={height} fill={candle ? '#0A0503' : '#140A04'} fillOpacity={candle ? 0.5 : 0.3} />
        <Rect x="0" y="0" width={width} height={height} fill="url(#vignette)" />
        {candle && <Rect x="0" y="0" width={width} height={height} fill="url(#vignette)" />}
        {candle ? (
          <Rect x="0" y="0" width={width} height={height} fill="url(#candle)" />
        ) : (
          lamp && <Rect x="0" y="0" width={width} height={height} fill="url(#lamp)" />
        )}
      </Svg>
      {children}
    </View>
  );
}

export const WoodDesk = memo(WoodDeskImpl);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.walnut },
});
