import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, Line, Path, Rect } from 'react-native-svg';
import { colors, fonts } from '../theme/tokens';

function Postbox() {
  return (
    <Svg width={150} height={150} viewBox="0 0 150 150">
      <Rect x={35} y={30} width={80} height={100} rx={38} fill="#7B1E1E" />
      <Rect x={35} y={30} width={80} height={100} rx={38} fill="none" stroke="#4A0F0F" strokeWidth={3} />
      <Rect x={52} y={62} width={46} height={8} rx={3} fill="#2A0A0A" />
      <Rect x={60} y={90} width={30} height={20} rx={3} fill="#5E1515" />
      <Rect x={30} y={128} width={90} height={8} rx={2} fill="#3A1010" />
      {/* cobweb in the top-right corner */}
      <Line x1={118} y1={20} x2={92} y2={46} stroke="#F5E9D3" strokeOpacity={0.55} strokeWidth={0.8} />
      <Line x1={118} y1={20} x2={100} y2={52} stroke="#F5E9D3" strokeOpacity={0.55} strokeWidth={0.8} />
      <Line x1={118} y1={20} x2={86} y2={36} stroke="#F5E9D3" strokeOpacity={0.55} strokeWidth={0.8} />
      <Path d="M108 30 Q 104 36 98 37 M112 38 Q 106 42 102 45 M100 26 Q 98 31 93 34" stroke="#F5E9D3" strokeOpacity={0.5} strokeWidth={0.8} fill="none" />
      <Path d="M104 34 Q 99 41 95 44" stroke="#F5E9D3" strokeOpacity={0.4} strokeWidth={0.8} fill="none" />
      <Circle cx={97} cy={48} r={2} fill="#1A1A1A" />
    </Svg>
  );
}

function QuillAndInkpot() {
  return (
    <Svg width={150} height={150} viewBox="0 0 150 150">
      <Ellipse cx={70} cy={128} rx={36} ry={6} fill="#140A03" fillOpacity={0.35} />
      <Path d="M44 92 Q 44 80 56 78 L 84 78 Q 96 80 96 92 L 96 118 Q 96 126 88 126 L 52 126 Q 44 126 44 118 Z" fill="#1F2A44" />
      <Rect x={58} y={68} width={24} height={12} rx={2} fill="#2B3A5E" />
      <Path d="M50 90 Q 52 84 58 83" stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={3} fill="none" strokeLinecap="round" />
      {/* quill */}
      <Path d="M72 70 L 120 14" stroke="#5C3B23" strokeWidth={2} />
      <Path d="M120 14 Q 128 30 110 44 Q 100 54 86 58 Q 96 40 120 14 Z" fill="#F5E9D3" />
      <Path d="M120 14 Q 104 22 96 36 Q 90 46 86 58" stroke="#C9B590" strokeWidth={1} fill="none" />
    </Svg>
  );
}

/** Empty states: an empty postbox with a cobweb, or a quill and inkpot. */
export function EmptyState({ variant = 'postbox', title, message, children, onWood = true }) {
  const textColor = onWood ? colors.textOnWood : colors.textOnPaper;
  const muted = onWood ? colors.textOnWoodMuted : colors.textOnPaperMuted;
  return (
    <View style={styles.wrap}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {variant === 'quill' ? <QuillAndInkpot /> : <Postbox />}
      </View>
      {title ? <Text style={[styles.title, { color: textColor }]}>{title}</Text> : null}
      {message ? <Text style={[styles.message, { color: muted }]}>{message}</Text> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 24 },
  title: { marginTop: 12, fontFamily: fonts.heading, fontSize: 22, textAlign: 'center' },
  message: { marginTop: 8, fontFamily: fonts.bodyItalic, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  actions: { marginTop: 20, alignSelf: 'stretch' },
});
