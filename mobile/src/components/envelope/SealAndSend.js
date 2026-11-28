import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../../lib/motion';
import { EnvelopeBack, EnvelopeFront, flapHeightFor } from './EnvelopeLayers';
import { TriFold } from './TriFold';
import { BrassStamp, Postmark, PostboxSlot, WaxDrop } from './Props';
import { WaxSeal } from '../WaxSeal';
import { OrbitLoader } from '../OrbitLoader';
import { WoodDesk } from '../WoodDesk';
import { colors, springs } from '../../theme/tokens';
import { haptics } from '../../lib/haptics';
import { playSound } from '../../lib/sounds';

const T = {
  foldBottom: 150,
  foldTop: 560,
  envelopeIn: 980,
  slideIn: 1500,
  closeFlap: 1980,
  wax: 2440,
  stampDown: 2820,
  stampHit: 3040,
  stampUp: 3180,
  postmark: 3520,
  ready: 3800, // waits here until the server confirms
};

/**
 * Seal & Send, played over the composer:
 *   letter folds into thirds → slides into the envelope → flap closes
 *   → wax pours and spreads → brass stamp presses (heavy haptic) and lifts
 *   → postmark thumps onto the corner → envelope flies into the postbox
 *   slot (success haptic).
 *
 * status: 'sending' | 'sent'. The fly-off waits for 'sent', so a letter never
 * looks posted when the server hasn't accepted it. The parent unmounts this
 * component on error.
 */
export function SealAndSend({ renderPage, paperWidth, pageHeight, paperColor, sealColor = colors.waxRed, sealInitial, startTop = 90, topInset = 0, status, onDone }) {
  const reduceMotion = useReducedMotion();
  const [stage, setStage] = useState(null);
  const [sealed, setSealed] = useState(false);
  const [ready, setReady] = useState(false);
  const flown = useRef(false);

  const envW = paperWidth + 20;
  const envH = Math.round(pageHeight / 3 + 30);
  const fh = flapHeightFor(envH);

  const letterY = useSharedValue(startTop);
  const topFold = useSharedValue(1);
  const bottomFold = useSharedValue(1);
  const flap = useSharedValue(1);
  const envY = useSharedValue(0);
  const envScale = useSharedValue(1);
  const envRotate = useSharedValue(0);
  const envOpacity = useSharedValue(0);
  const drop = useSharedValue(0);
  const stampY = useSharedValue(-260);
  const stampSquash = useSharedValue(1);
  const stampOpacity = useSharedValue(0);
  const postmark = useSharedValue(0);
  const slot = useSharedValue(0);
  const fade = useSharedValue(0);

  useEffect(() => {
    if (!stage) return undefined;
    if (reduceMotion) {
      flap.value = 0;
      fade.value = withTiming(1, { duration: 200 });
      setSealed(true);
      setReady(true);
      return undefined;
    }
    const envTop = (stage.h - envH) / 2 + 40;
    const third = pageHeight / 3;
    const aboveY = envTop - envH * 0.9 - third;
    const insideY = envTop + 15 - third;

    envY.value = stage.h;
    fade.value = withTiming(1, { duration: 160 });
    bottomFold.value = withDelay(T.foldBottom, withTiming(0, { duration: 380, easing: Easing.inOut(Easing.cubic) }));
    topFold.value = withDelay(T.foldTop, withTiming(0, { duration: 380, easing: Easing.inOut(Easing.cubic) }));
    letterY.value = withDelay(T.envelopeIn, withSequence(withSpring(aboveY, springs.gentle), withDelay(80, withTiming(insideY, { duration: 420, easing: Easing.in(Easing.quad) }))));
    envOpacity.value = withDelay(T.envelopeIn, withTiming(1, { duration: 200 }));
    envY.value = withDelay(T.envelopeIn, withSpring(0, springs.gentle));
    flap.value = withDelay(T.closeFlap, withTiming(0, { duration: 420, easing: Easing.inOut(Easing.cubic) }));
    drop.value = withDelay(T.wax, withSequence(withTiming(1.12, { duration: 260, easing: Easing.out(Easing.quad) }), withSpring(1, springs.snappy)));
    stampOpacity.value = withDelay(T.stampDown, withTiming(1, { duration: 120 }));
    stampY.value = withDelay(
      T.stampDown,
      withSequence(
        withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }),
        withDelay(140, withTiming(-280, { duration: 320, easing: Easing.out(Easing.cubic) }))
      )
    );
    stampSquash.value = withDelay(T.stampHit, withSequence(withTiming(0.84, { duration: 70 }), withSpring(1, springs.bouncy)));
    stampOpacity.value = withDelay(T.stampUp + 260, withTiming(0, { duration: 160 }));
    postmark.value = withDelay(T.postmark, withTiming(1, { duration: 150, easing: Easing.in(Easing.quad) }));
    slot.value = withDelay(T.postmark, withTiming(1, { duration: 300 }));

    const timers = [
      setTimeout(() => playSound('rustle'), T.foldBottom),
      setTimeout(() => haptics.light(), T.foldBottom + 380),
      setTimeout(() => haptics.light(), T.foldTop + 380),
      setTimeout(() => haptics.light(), T.closeFlap + 420),
      setTimeout(() => {
        haptics.heavy();
        playSound('thud');
        setSealed(true);
      }, T.stampHit),
      setTimeout(() => haptics.medium(), T.postmark + 150),
      setTimeout(() => setReady(true), T.ready),
    ];
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  // Fly into the postbox once the server has the letter.
  useEffect(() => {
    // 'queued' = posted to the phone's outbox while offline; it still goes in the postbox.
    if (!ready || (status !== 'sent' && status !== 'queued') || flown.current || !stage) return;
    flown.current = true;
    const done = () => {
      haptics.success();
      playSound('mailDrop');
      onDone();
    };
    if (reduceMotion) {
      setTimeout(done, 500);
      return;
    }
    const envTop = (stage.h - envH) / 2 + 40;
    const slotCenter = topInset + 24 + 11;
    envRotate.value = withTiming(-7, { duration: 520 });
    envScale.value = withTiming(0.28, { duration: 560, easing: Easing.in(Easing.cubic) });
    envY.value = withTiming(slotCenter - (envTop + envH / 2), { duration: 560, easing: Easing.in(Easing.cubic) }, (f) => {
      if (f) runOnJS(done)();
    });
    envOpacity.value = withDelay(430, withTiming(0, { duration: 130 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, status, stage]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const letterStyle = useAnimatedStyle(() => ({ transform: [{ translateY: letterY.value }] }));
  const envStyle = useAnimatedStyle(() => ({
    opacity: envOpacity.value,
    transform: [{ translateY: envY.value }, { scale: envScale.value }, { rotate: `${envRotate.value}deg` }],
  }));
  const stampStyle = useAnimatedStyle(() => ({
    opacity: stampOpacity.value,
    transform: [{ translateY: stampY.value }, { scaleY: stampSquash.value }, { scaleX: 2 - stampSquash.value }],
  }));
  const postmarkStyle = useAnimatedStyle(() => ({
    opacity: postmark.value,
    transform: [{ scale: 1.8 - postmark.value * 0.8 }, { rotate: '-8deg' }],
  }));
  const slotStyle = useAnimatedStyle(() => ({ opacity: slot.value }));

  const envLeft = stage ? (stage.w - envW) / 2 : 0;
  const envTop = stage ? (stage.h - envH) / 2 + 40 : 0;
  const letterLeft = stage ? (stage.w - paperWidth) / 2 : 0;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, fadeStyle]}
      onLayout={(e) => !stage && setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      accessible
      accessibilityLabel={status === 'sent' ? 'Letter sealed and sent' : 'Sealing and sending your letter'}
      accessibilityLiveRegion="polite"
    >
      <WoodDesk>
        {stage && (
          <>
            <Animated.View style={[styles.slot, { top: topInset + 24 }, slotStyle]}>
              <PostboxSlot width={Math.min(170, envW * 0.55)} />
            </Animated.View>

            {reduceMotion ? (
              <View style={[styles.abs, { left: envLeft, top: envTop }]}>
                <EnvelopeFront width={envW} height={envH} flap={flap} seal={<WaxSeal size={58} color={sealColor} initial={sealInitial} seed={5} />} />
              </View>
            ) : (
              <>
                <Animated.View style={[styles.abs, { left: envLeft, top: envTop }, envStyle]}>
                  <EnvelopeBack width={envW} height={envH} flap={flap} />
                </Animated.View>
                <Animated.View style={[styles.abs, { left: letterLeft, top: 0 }, letterStyle]}>
                  <TriFold width={paperWidth} height={pageHeight} topFold={topFold} bottomFold={bottomFold} renderContent={renderPage} paperColor={paperColor} />
                </Animated.View>
                <Animated.View style={[styles.abs, { left: envLeft, top: envTop }, envStyle]}>
                  <EnvelopeFront width={envW} height={envH} flap={flap}>
                    {/* wax, stamp and seal sit at the closed flap's tip */}
                    <View style={[styles.tip, { left: envW / 2 - 30, top: fh - 34 }]}>
                      {sealed ? (
                        <WaxSeal size={58} color={sealColor} initial={sealInitial} seed={5} />
                      ) : (
                        <WaxDrop drop={drop} color={sealColor} />
                      )}
                    </View>
                    <Postmark style={[{ right: 10, top: 8 }, postmarkStyle]} />
                    <View style={[styles.tip, { left: envW / 2 - 32, top: fh - 34 - 112 }]}>
                      <BrassStamp style={stampStyle} />
                    </View>
                  </EnvelopeFront>
                </Animated.View>
              </>
            )}

            {ready && status === 'sending' && (
              <OrbitLoader size="medium" color={colors.brassHighlight} caption="Posting…" captionColor={colors.textOnWoodMuted} style={styles.loader} />
            )}
          </>
        )}
      </WoodDesk>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  tip: { position: 'absolute', width: 60, alignItems: 'center' },
  slot: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  loader: { position: 'absolute', bottom: 60, alignSelf: 'center' },
});
