import { memo, useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Stop, Rect, Path } from 'react-native-svg';
import { colors } from '../theme/tokens';
import { mulberry32 } from '../lib/handwriting';

/**
 * Walnut desk surface: plank gradient, procedural grain, and the warm
 * top-left lamp glow every shadow in the app is cast from.
 * (Photographic tileable textures replace the procedural grain in build step 2.)
 */
function WoodDeskImpl({ children, style, lamp = true }) {
  const { width, height } = useWindowDimensions();

  const grain = useMemo(() => {
    const rand = mulberry32(7);
    const paths = [];
    const count = Math.ceil(width / 9);
    for (let i = 0; i < count; i++) {
      let x = (i / count) * width + rand() * 6;
      let d = `M ${x.toFixed(1)} 0`;
      const steps = 6;
      for (let s = 1; s <= steps; s++) {
        const y = (s / steps) * height;
        const cx = x + (rand() - 0.5) * 14;
        x += (rand() - 0.5) * 4;
        d += ` Q ${cx.toFixed(1)} ${(y - height / steps / 2).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      paths.push({ d, opacity: 0.06 + rand() * 0.14, w: 0.6 + rand() * 1.4 });
    }
    return paths;
  }, [width, height]);

  return (
    <View style={[styles.root, style]}>
      <Svg style={StyleSheet.absoluteFill} width={width} height={height} pointerEvents="none">
        <Defs>
          <LinearGradient id="plank" x1="0" y1="0" x2="1" y2="0.15">
            <Stop offset="0" stopColor={colors.walnutDark} />
            <Stop offset="0.35" stopColor={colors.walnut} />
            <Stop offset="0.6" stopColor="#6A4429" />
            <Stop offset="1" stopColor={colors.walnutDark} />
          </LinearGradient>
          <RadialGradient id="lamp" cx="0.05" cy="0.0" rx="1.1" ry="0.85" fx="0.05" fy="0.0">
            <Stop offset="0" stopColor="#FFD9A0" stopOpacity="0.38" />
            <Stop offset="0.45" stopColor="#FFB870" stopOpacity="0.12" />
            <Stop offset="1" stopColor="#000000" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="vignette" cx="0.45" cy="0.4" r="0.85">
            <Stop offset="0.6" stopColor="#000000" stopOpacity="0" />
            <Stop offset="1" stopColor="#120804" stopOpacity="0.55" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill="url(#plank)" />
        {grain.map((g, i) => (
          <Path key={i} d={g.d} stroke="#1E0F05" strokeOpacity={g.opacity} strokeWidth={g.w} fill="none" />
        ))}
        <Rect x="0" y="0" width={width} height={height} fill="url(#vignette)" />
        {lamp && <Rect x="0" y="0" width={width} height={height} fill="url(#lamp)" />}
      </Svg>
      {children}
    </View>
  );
}

export const WoodDesk = memo(WoodDeskImpl);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.walnut },
});
