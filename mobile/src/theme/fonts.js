// Every font the app uses, loaded once during launch.
// Required per weight (not from the package index) so only these 12 files
// are bundled instead of every weight of every family.
export const fontAssets = {
  // Handwriting (letter content only)
  Caveat: require('@expo-google-fonts/caveat/400Regular/Caveat_400Regular.ttf'),
  HomemadeApple: require('@expo-google-fonts/homemade-apple/400Regular/HomemadeApple_400Regular.ttf'),
  DancingScript: require('@expo-google-fonts/dancing-script/400Regular/DancingScript_400Regular.ttf'),
  IndieFlower: require('@expo-google-fonts/indie-flower/400Regular/IndieFlower_400Regular.ttf'),
  ShadowsIntoLight: require('@expo-google-fonts/shadows-into-light/400Regular/ShadowsIntoLight_400Regular.ttf'),
  ReenieBeanie: require('@expo-google-fonts/reenie-beanie/400Regular/ReenieBeanie_400Regular.ttf'),
  // Interface
  'PlayfairDisplay-Regular': require('@expo-google-fonts/playfair-display/400Regular/PlayfairDisplay_400Regular.ttf'),
  'PlayfairDisplay-Bold': require('@expo-google-fonts/playfair-display/700Bold/PlayfairDisplay_700Bold.ttf'),
  'PlayfairDisplay-Italic': require('@expo-google-fonts/playfair-display/400Regular_Italic/PlayfairDisplay_400Regular_Italic.ttf'),
  'Lora-Regular': require('@expo-google-fonts/lora/400Regular/Lora_400Regular.ttf'),
  'Lora-Italic': require('@expo-google-fonts/lora/400Regular_Italic/Lora_400Regular_Italic.ttf'),
  'Lora-SemiBold': require('@expo-google-fonts/lora/600SemiBold/Lora_600SemiBold.ttf'),
};
