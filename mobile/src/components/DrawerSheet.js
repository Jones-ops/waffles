import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../lib/motion';
import { colors, fonts, springs } from '../theme/tokens';
import { haptics } from '../lib/haptics';
import { playSound } from '../lib/sounds';
import { Texture } from './Texture';

/** Bottom sheet that slides out like a wooden drawer with a brass handle. */
export function DrawerSheet({ visible, onClose, title, children, maxHeightRatio = 0.78 }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const y = useSharedValue(height);
  const backdrop = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      haptics.light();
      playSound('drawer');
      backdrop.value = withTiming(1, { duration: 200 });
      y.value = reduceMotion ? withTiming(0, { duration: 200 }) : withSpring(0, springs.gentle);
    } else if (mounted) {
      backdrop.value = withTiming(0, { duration: 180 });
      y.value = withTiming(height, { duration: 220 }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const sheetStyle = useAnimatedStyle(() =>
    reduceMotion ? { opacity: backdrop.value } : { transform: [{ translateY: y.value }] }
  );
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));

  if (!mounted) return null;

  return (
    <Modal transparent visible statusBarTranslucent onRequestClose={onClose} animationType="none">
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close drawer" />
      </Animated.View>
      <Animated.View style={[styles.sheet, { maxHeight: height * maxHeightRatio, paddingBottom: insets.bottom + 16 }, sheetStyle]}>
        <View style={styles.front}>
          <Texture name="wood" />
          <LinearGradient
            colors={['rgba(255,220,170,0.18)', 'rgba(0,0,0,0)', 'rgba(20,10,4,0.45)']}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={[colors.brassHighlight, colors.brass, colors.brassShadow]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.handle}
          />
          {title ? (
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
          ) : null}
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(10, 5, 2, 0.55)' },
  sheet: {
    position: 'absolute',
    // inside of the drawer
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#4A2F1C',
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    overflow: 'hidden',
  },
  front: { alignItems: 'center', paddingTop: 12, paddingBottom: 12, borderBottomWidth: 2, borderBottomColor: '#2A1A0E' },
  handle: { width: 72, height: 10, borderRadius: 5, borderWidth: 1, borderColor: colors.brassShadow },
  title: { marginTop: 10, fontFamily: fonts.heading, fontSize: 18, color: colors.textOnWood },
  content: { padding: 20 },
});
