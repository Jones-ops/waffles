import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { BrassKnob } from '../ScreenHeader';
import { SpotifyMark } from './SpotifyMark';
import { colors, fonts, shadows } from '../../theme/tokens';
import { formatTime } from '../../lib/spotify';

/** The song tucked into a letter being written: a little sleeve with change/remove. */
export function SongCard({ music, onChange, onRemove }) {
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onChange}
        style={styles.card}
        accessibilityRole="button"
        accessibilityLabel={`Song: ${music.title} by ${music.artist}. Double tap to change.`}
      >
        <View style={styles.art}>
          {music.albumArtUrl ? <Image source={{ uri: music.albumArtUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        </View>
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {music.title}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {music.artist}
          </Text>
          <Text style={styles.meta}>
            {music.startAtMs > 0 ? `Starts at ${formatTime(music.startAtMs)}` : 'From the start'}
            {music.loop ? ' · on repeat' : ''}
          </Text>
        </View>
        <SpotifyMark size={18} label={null} />
      </Pressable>
      <View style={styles.remove}>
        <BrassKnob label="Remove song" glyph="×" onPress={onRemove} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 16, alignSelf: 'stretch', marginHorizontal: 20 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(20, 12, 6, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(227, 200, 141, 0.25)',
  },
  art: { width: 52, height: 52, borderRadius: 3, backgroundColor: colors.kraftDark, overflow: 'hidden', ...shadows.small },
  text: { flex: 1, marginHorizontal: 12 },
  title: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.textOnWood },
  artist: { fontFamily: fonts.bodyItalic, fontSize: 13, color: colors.textOnWoodMuted },
  meta: { fontFamily: fonts.body, fontSize: 12, color: colors.brassHighlight, marginTop: 2 },
  remove: { position: 'absolute', top: -12, right: -10, transform: [{ scale: 0.8 }] },
});
