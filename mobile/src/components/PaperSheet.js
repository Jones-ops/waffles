import { memo, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Rect, Line, Path, Circle } from 'react-native-svg';
import { radius, shadows } from '../theme/tokens';
import { paperFor } from '../theme/stationery';
import { mulberry32 } from '../lib/handwriting';

/**
 * A sheet of paper. Draws rules for lined/grid paper, edge ageing for
 * parchment/aged, a torn bottom edge for "aged", and faint fibres.
 *
 * ruleTop / lineHeight line the rules up with handwritten lines.
 */
function PaperSheetImpl({
  paper = 'cream',
  lineHeight = 34,
  ruleTop = 24,
  marginLeft = 32,
  style,
  children,
  accessible,
  accessibilityLabel,
}) {
  const spec = paperFor(paper);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const { w, h } = size;

  const fibres = useMemo(() => {
    if (!w || !h) return [];
    const rand = mulberry32(31);
    return Array.from({ length: 26 }, () => ({
      x: rand() * w,
      y: rand() * h,
      len: 4 + rand() * 10,
      angle: rand() * Math.PI,
      o: 0.05 + rand() * 0.08,
    }));
  }, [w, h]);

  const tornPath = useMemo(() => {
    if (!spec.torn || !w || !h) return null;
    const rand = mulberry32(11);
    let d = `M 0 0 L ${w} 0 L ${w} ${h - 6}`;
    for (let x = w; x > 0; x -= 6 + rand() * 6) {
      d += ` L ${x.toFixed(1)} ${(h - 8 + rand() * 8).toFixed(1)}`;
    }
    return `${d} L 0 ${h - 4} Z`;
  }, [spec.torn, w, h]);

  const rules = [];
  if (w && h && spec.id === 'lined') {
    for (let y = ruleTop + lineHeight - 4; y < h - 8; y += lineHeight) rules.push(y);
  }
  const grid = [];
  if (w && h && spec.id === 'grid') {
    for (let x = 18; x < w; x += 18) grid.push({ x1: x, y1: 0, x2: x, y2: h });
    for (let y = 18; y < h; y += 18) grid.push({ x1: 0, y1: y, x2: w, y2: y });
  }
  const aged = spec.id === 'parchment' || spec.id === 'aged';

  return (
    <View
      style={[styles.sheet, { backgroundColor: spec.torn ? 'transparent' : spec.color }, style]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      accessible={accessible}
      accessibilityLabel={accessibilityLabel}
    >
      {w > 0 && (
        <Svg style={StyleSheet.absoluteFill} width={w} height={h} pointerEvents="none">
          <Defs>
            <RadialGradient id="edge" cx="0.5" cy="0.45" r="0.75">
              <Stop offset="0.55" stopColor={spec.edge} stopOpacity="0" />
              <Stop offset="1" stopColor={spec.edge} stopOpacity={aged ? 0.95 : 0.5} />
            </RadialGradient>
            <RadialGradient id="light" cx="0" cy="0" r="1.2">
              <Stop offset="0" stopColor="#FFF8E8" stopOpacity="0.35" />
              <Stop offset="1" stopColor="#FFF8E8" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          {tornPath ? <Path d={tornPath} fill={spec.color} /> : null}
          <Rect x="0" y="0" width={w} height={h} fill="url(#edge)" />
          <Rect x="0" y="0" width={w} height={h} fill="url(#light)" />
          {fibres.map((f, i) => (
            <Line
              key={i}
              x1={f.x}
              y1={f.y}
              x2={f.x + Math.cos(f.angle) * f.len}
              y2={f.y + Math.sin(f.angle) * f.len}
              stroke="#7A6040"
              strokeOpacity={f.o}
              strokeWidth={0.6}
            />
          ))}
          {rules.map((y) => (
            <Line key={y} x1="0" y1={y} x2={w} y2={y} stroke={spec.rule} strokeWidth={1} />
          ))}
          {spec.id === 'lined' && (
            <Line x1={marginLeft - 8} y1="0" x2={marginLeft - 8} y2={h} stroke={spec.margin} strokeWidth={1} />
          )}
          {grid.map((g, i) => (
            <Line key={i} {...g} stroke={spec.rule} strokeWidth={0.7} />
          ))}
          {spec.id === 'aged' && <Circle cx={w * 0.82} cy={h * 0.2} r={18} fill="#B08850" fillOpacity={0.08} />}
        </Svg>
      )}
      {children}
    </View>
  );
}

export const PaperSheet = memo(PaperSheetImpl);

const styles = StyleSheet.create({
  sheet: {
    borderRadius: radius.paper,
    ...shadows.paper,
  },
});
