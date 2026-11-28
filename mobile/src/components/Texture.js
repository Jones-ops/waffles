import { memo } from 'react';
import { Image, StyleSheet } from 'react-native';
import { textures } from '../theme/textures';

/** Fills its parent with a repeating texture tile. name: wood | paperGrain | kraft | leather */
function TextureImpl({ name, opacity = 1, style }) {
  return (
    <Image
      source={textures[name]}
      resizeMode="repeat"
      style={[StyleSheet.absoluteFill, { opacity, width: undefined, height: undefined }, style]}
      accessibilityIgnoresInvertColors
      importantForAccessibility="no"
      fadeDuration={0}
    />
  );
}

export const Texture = memo(TextureImpl);
