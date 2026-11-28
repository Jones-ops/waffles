import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, shadows } from '../theme/tokens';
import { useSignedPhotoUrl } from '../lib/photos';
import { OrbitLoader } from './OrbitLoader';
import { Shimmer } from './Shimmer';
import { BrassKnob } from './ScreenHeader';

/**
 * A photo tucked into a letter, shown as a polaroid held on with a strip of
 * tape. Tap to see it full screen.
 *
 * photo: { path, width, height } (stored) — or pass localUri while uploading.
 */
export function Polaroid({ photo, localUri, uploading = false, width = 132, rotate = 4, onRemove, accessibilityLabel = 'Photo' }) {
  const signed = useSignedPhotoUrl(localUri ? null : photo?.path);
  const uri = localUri || signed.data;
  const [viewing, setViewing] = useState(false);
  const ratio = photo?.width && photo?.height ? photo.height / photo.width : 0.75;
  const imgH = Math.round(Math.min(Math.max((width - 16) * ratio, (width - 16) * 0.6), (width - 16) * 1.4));

  return (
    <View style={{ transform: [{ rotate: `${rotate}deg` }] }}>
      <Pressable
        onPress={() => uri && setViewing(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={`${accessibilityLabel}. Double tap to view.`}
        style={[styles.frame, { width }]}
      >
        <View style={[styles.photo, { height: imgH }]}>
          {uri ? (
            <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} cachePolicy="memory-disk" recyclingKey={photo?.path || localUri} />
          ) : (
            <Shimmer />
          )}
          {uploading && (
            <View style={styles.uploading}>
              <OrbitLoader size="small" color={colors.paper} />
            </View>
          )}
          {signed.isError && <Text style={styles.missing}>Photo unavailable</Text>}
        </View>
      </Pressable>
      <View style={styles.tape} pointerEvents="none" />
      {onRemove && (
        <View style={styles.remove}>
          <BrassKnob label="Remove photo" glyph="×" onPress={onRemove} />
        </View>
      )}
      <PhotoViewer uri={uri} visible={viewing} onClose={() => setViewing(false)} />
    </View>
  );
}

function PhotoViewer({ uri, visible, onClose }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.viewer} onPress={onClose} accessibilityLabel="Close photo" accessibilityRole="button">
        {uri ? <Image source={{ uri }} style={{ width, height: height * 0.8 }} contentFit="contain" /> : null}
        <Text style={[styles.close, { bottom: insets.bottom + 24 }]}>Tap to close</Text>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: '#FBF8F1',
    padding: 8,
    paddingBottom: 28,
    borderRadius: 2,
    ...shadows.paper,
  },
  photo: { backgroundColor: '#D9D2C3', overflow: 'hidden' },
  uploading: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20, 10, 4, 0.35)', alignItems: 'center', justifyContent: 'center' },
  missing: { position: 'absolute', alignSelf: 'center', top: '40%', fontFamily: fonts.bodyItalic, fontSize: 12, color: colors.textOnPaperMuted },
  tape: {
    position: 'absolute',
    top: -9,
    alignSelf: 'center',
    width: 58,
    height: 20,
    backgroundColor: 'rgba(236, 224, 190, 0.78)',
    transform: [{ rotate: '-6deg' }],
  },
  remove: { position: 'absolute', top: -14, right: -14, transform: [{ scale: 0.8 }] },
  viewer: { flex: 1, backgroundColor: 'rgba(8, 4, 2, 0.94)', alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', fontFamily: fonts.bodyItalic, fontSize: 14, color: colors.textOnWoodMuted },
});
