import { forwardRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../theme/tokens';

/** A text field written on a ruled line of paper. The caret is ink-coloured. */
export const RuledInput = forwardRef(function RuledInput({ label, error, style, inputStyle, ...props }, ref) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        ref={ref}
        placeholderTextColor="rgba(43, 33, 24, 0.38)"
        cursorColor={colors.inkNavy}
        selectionColor={colors.inkNavy}
        accessibilityLabel={label}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[styles.input, inputStyle]}
      />
      <View style={[styles.rule, focused && styles.ruleFocused, error && styles.ruleError]} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { marginBottom: 18 },
  label: { fontFamily: fonts.bodyItalic, fontSize: 14, color: colors.textOnPaperMuted, marginBottom: 2 },
  input: {
    fontFamily: fonts.body,
    fontSize: 18,
    color: colors.inkNavy,
    paddingVertical: 6,
    paddingHorizontal: 0,
  },
  rule: { height: 1, backgroundColor: 'rgba(31, 42, 68, 0.3)' },
  ruleFocused: { height: 1.5, backgroundColor: colors.inkNavy },
  ruleError: { backgroundColor: colors.waxRed },
  error: { marginTop: 4, fontFamily: fonts.bodyItalic, fontSize: 13, color: colors.waxRed },
});
