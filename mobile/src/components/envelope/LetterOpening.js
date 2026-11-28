import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { EnvelopeBack, EnvelopeFront } from './EnvelopeLayers';
import { TriFold } from './TriFold';
import { WaxShards } from './Props';
import { WaxSeal } from '../WaxSeal';
import { colors, fonts, springs } from '../../theme/tokens';
import { haptics } from '../../lib/haptics';
import { playSound } from '../../lib/sounds';

const T = {
  crack: 520,
  flap: 760,
  slideOut: 1280,
  drop: 1800,
  unfoldTop: 1900,
  unfoldBottom: 2280,
  settle: 2680,
  done: 2950,
};

/**
 * The signature animation for opening an unread letter:
 *   envelope lifts to the centre → wax seal cracks, shards fly (medium haptic)
 *   → flap swings open in 3D → letter slides out → envelope drops away
 *   → letter unfolds its two folds → settles with a small bounce.
 * Tap anywhere to skip.
 *
 * The letter ends at the top of the stage (y = finalTop), where the reader's
 * first page sits, so the hand-off to the real pager is seamless.
 */
export function LetterOpening({ renderPage, paperWidth, pageHeight, paperColor, sealColor, sealInitial, finalTop = 8, onDone }) {
  const [stage, setStage] = useState(null); // { w, h }
  const [broken, setBroken] = useState(false);
  const finished = useRef(false);

  const envW = paperWidth + 20;
  const envH = Math.round(pageHeight / 3 + 30);

  const envY = useSharedValue(70);
  const envScale = useSharedValue(0.86);
  const envOpacity = useSharedValue(0);
  const flap = useSharedValue(0);
  const crack = useSharedValue(0);
  const letterY = useSharedValue(0);
  const topFold = useSharedValue(0);
  const bottomFold = useSharedValue(0);
  const settle = useSharedValue(1);
  // Hidden until the envelope has settled and covers it.
  const letterOpacity = useSharedValue(0);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onDone();
  };

  useEffect(() => {
    if (!stage) return undefined;
    const envTop = (stage.h - envH) / 2 + 30;
    const third = pageHeight / 3;
    const insideY = envTop + 15 - third;
    const outY = Math.max(-third + 16, envTop - envH * 0.85 - third);

    letterY.value = insideY;
    letterOpacity.value = withDelay(T.flap, withTiming(1, { duration: 1 }));
    envOpacity.value = withTiming(1, { duration: 220 });
    envY.value = withSpring(0, springs.gentle);
    envScale.value = withSpring(1, springs.gentle);

    flap.value = withDelay(T.flap, withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) }));
    crack.value = withDelay(T.crack, withTiming(1, { duration: 560, easing: Easing.out(Easing.quad) }));
    letterY.value = withDelay(T.slideOut, withSequence(withSpring(outY, springs.gentle), withDelay(T.drop - T.slideOut - 380, withSpring(finalTop, springs.gentle))));
    envY.value = withDelay(T.drop, withTiming(stage.h, { duration: 460, easing: Easing.in(Easing.cubic) }));
    envOpacity.value = withDelay(T.drop + 200, withTiming(0, { duration: 260 }));
    topFold.value = withDelay(T.unfoldTop, withTiming(1, { duration: 420, easing: Easing.inOut(Easing.cubic) }));
    bottomFold.value = withDelay(T.unfoldBottom, withTiming(1, { duration: 420, easing: Easing.inOut(Easing.cubic) }));
    settle.value = withDelay(T.settle, withSequence(withTiming(1.018, { duration: 110 }), withSpring(1, springs.bouncy)));

    const timers = [
      setTimeout(() => {
        setBroken(true);
        haptics.medium();
        playSound('crack');
      }, T.crack),
      setTimeout(() => playSound('rustle'), T.slideOut),
      setTimeout(() => haptics.light(), T.unfoldTop + 400),
      setTimeout(() => haptics.light(), T.unfoldBottom + 400),
      setTimeout(finish, T.done),
    ];
    return () => timers.forEach(clearTimeout);
    // run once per stage measurement
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const envStyle = useAnimatedStyle(() => ({
    opacity: envOpacity.value,
    transform: [{ translateY: envY.value }, { scale: envScale.value }],
  }));
  const letterStyle = useAnimatedStyle(() => ({
    opacity: letterOpacity.value,
    transform: [{ translateY: letterY.value }, { scale: settle.value }],
  }));

  const envLeft = stage ? (stage.w - envW) / 2 : 0;
  const envTop = stage ? (stage.h - envH) / 2 + 30 : 0;
  const letterLeft = stage ? (stage.w - paperWidth) / 2 : 0;

  return (
    <Pressable
      style={StyleSheet.absoluteFill}
      onLayout={(e) => !stage && setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      onPress={finish}
      accessibilityRole="button"
      accessibilityLabel="Opening the letter. Tap to skip."
    >
      {stage && (
        <>
          <Animated.View style={[styles.abs, { left: envLeft, top: envTop }, envStyle]}>
            <EnvelopeBack width={envW} height={envH} flap={flap} />
          </Animated.View>
          <Animated.View style={[styles.abs, { left: letterLeft, top: 0 }, letterStyle]}>
            <TriFold width={paperWidth} height={pageHeight} topFold={topFold} bottomFold={bottomFold} renderContent={renderPage} paperColor={paperColor} />
          </Animated.View>
          <Animated.View style={[styles.abs, { left: envLeft, top: envTop }, envStyle]}>
            <EnvelopeFront
              width={envW}
              height={envH}
              flap={flap}
              seal={
                <View>
                  <WaxSeal size={58} color={sealColor} initial={sealInitial} broken={broken} seed={5} />
                  <View style={styles.shards}>
                    <WaxShards crack={crack} color={sealColor} />
                  </View>
                </View>
              }
            />
          </Animated.View>
          <Text style={styles.skip}>Tap to skip</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  shards: { position: 'absolute', left: 29, top: 29 },
  skip: {
    position: 'absolute',
    bottom: 18,
    alignSelf: 'center',
    fontFamily: fonts.bodyItalic,
    fontSize: 13,
    color: colors.textOnWoodMuted,
  },
});
