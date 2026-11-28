import { memo, useMemo } from 'react';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';
import { colors } from '../theme/tokens';
import { mulberry32 } from '../lib/handwriting';

const shade = (hex, amount) => {
  const n = parseInt(hex.slice(1), 16);
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp((n >> 16) + amount);
  const g = clamp(((n >> 8) & 0xff) + amount);
  const b = clamp((n & 0xff) + amount);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
};

/**
 * Wax seal with an irregular poured edge, an embossed ring and initial, lit
 * from the top-left. `broken` draws the crack of an opened seal.
 * Black wax marks letters that will fade away.
 */
function WaxSealImpl({ size = 44, color = colors.waxRed, initial = '', broken = false, seed = 3 }) {
  const r = size / 2;

  const blob = useMemo(() => {
    const rand = mulberry32(seed);
    const points = 14;
    let d = '';
    for (let i = 0; i <= points; i++) {
      const a = (i / points) * Math.PI * 2;
      const rr = r * (0.9 + rand() * 0.1);
      const x = r + Math.cos(a) * rr;
      const y = r + Math.sin(a) * rr;
      d += i === 0 ? `M ${x.toFixed(2)} ${y.toFixed(2)}` : ` L ${x.toFixed(2)} ${y.toFixed(2)}`;
    }
    return `${d} Z`;
  }, [r, seed]);

  const dark = shade(color, -40);
  const light = shade(color, 45);
  const gradId = `wax-${color.slice(1)}-${size}`;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Defs>
        <RadialGradient id={gradId} cx="0.35" cy="0.3" r="0.8">
          <Stop offset="0" stopColor={light} />
          <Stop offset="0.6" stopColor={color} />
          <Stop offset="1" stopColor={dark} />
        </RadialGradient>
      </Defs>
      {/* cast shadow toward bottom-right */}
      <Path d={blob} fill="#1A0E05" fillOpacity={0.3} transform={`translate(1.5, 2)`} />
      <Path d={blob} fill={`url(#${gradId})`} />
      <Circle cx={r} cy={r} r={r * 0.62} fill="none" stroke={dark} strokeWidth={size * 0.05} strokeOpacity={0.8} />
      <Circle cx={r - 0.6} cy={r - 0.6} r={r * 0.62} fill="none" stroke={light} strokeWidth={size * 0.02} strokeOpacity={0.5} />
      {initial ? (
        <SvgText
          x={r}
          y={r + size * 0.13}
          fontSize={size * 0.38}
          fontFamily="PlayfairDisplay-Bold"
          fill={dark}
          textAnchor="middle"
        >
          {initial.slice(0, 1).toUpperCase()}
        </SvgText>
      ) : null}
      {broken && (
        <G>
          <Path
            d={`M ${r * 0.25} ${r * 0.45} L ${r * 0.7} ${r * 0.85} L ${r * 0.95} ${r * 0.7} L ${r * 1.25} ${r * 1.2} L ${r * 1.5} ${r * 1.05} L ${r * 1.8} ${r * 1.55}`}
            stroke="#1A0E05"
            strokeOpacity={0.75}
            strokeWidth={size * 0.05}
            fill="none"
            strokeLinejoin="round"
          />
          <Path
            d={`M ${r * 1.55} ${r * 0.2} L ${r * 1.9} ${r * 0.55} L ${r * 1.7} ${r * 0.7} Z`}
            fill="#C9A57A"
            fillOpacity={0.9}
          />
        </G>
      )}
    </Svg>
  );
}

export const WaxSeal = memo(WaxSealImpl);
