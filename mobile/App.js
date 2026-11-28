import { useEffect, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { QueryClientProvider } from '@tanstack/react-query';

import { Asset } from 'expo-asset';
import { fontAssets } from './src/theme/fonts';
import { textures } from './src/theme/textures';
import { colors } from './src/theme/tokens';
import { queryClient } from './src/lib/queryClient';
import { startAuthListener, useAuth } from './src/store/auth';
import { usePrefs } from './src/store/prefs';
import { loadSpotifyState } from './src/lib/spotifyRemote';
import * as Notifications from 'expo-notifications';
import { joinCodeFromUrl, usePendingJoin, usePendingLetter } from './src/store/pending';
import { letterFromNotification } from './src/lib/push';
import { RootNavigator } from './src/navigation/RootNavigator';
import { LaunchScreen } from './src/screens/LaunchScreen';
import { WELCOME_SEEN_KEY } from './src/screens/WelcomeScreen';
import { ToastHost } from './src/components';

SplashScreen.preventAutoHideAsync().catch(() => {});

const MIN_LAUNCH_MS = 1100; // long enough for the desk lamp to click on

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.walnutDark,
    card: colors.walnutDark,
    primary: colors.brass,
    text: colors.textOnWood,
  },
};

export default function App() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const authStatus = useAuth((s) => s.status);
  const [welcomeSeen, setWelcomeSeen] = useState(null);
  const [minTimeDone, setMinTimeDone] = useState(false);
  const [texturesReady, setTexturesReady] = useState(false);

  useEffect(() => {
    startAuthListener();
    usePrefs.getState().load();
    loadSpotifyState();
    // Preload textures while the lamp clicks on, so surfaces never pop in.
    Asset.loadAsync(Object.values(textures))
      .catch(() => {})
      .finally(() => setTexturesReady(true));
    AsyncStorage.getItem(WELCOME_SEEN_KEY)
      .then((v) => setWelcomeSeen(Boolean(v)))
      .catch(() => setWelcomeSeen(false));
    const t = setTimeout(() => setMinTimeDone(true), MIN_LAUNCH_MS);

    // Invite links: waffles://join/ABC123 (cold start and while running).
    const handleUrl = (url) => {
      const code = joinCodeFromUrl(url);
      if (code) usePendingJoin.getState().setCode(code);
    };
    Linking.getInitialURL().then(handleUrl).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));

    // Tapping a "letter has arrived" notification opens that letter.
    const openLetter = (response) => {
      const letter = letterFromNotification(response);
      if (letter) usePendingLetter.getState().setLetter(letter);
    };
    Notifications.getLastNotificationResponseAsync().then(openLetter).catch(() => {});
    const tapSub = Notifications.addNotificationResponseReceivedListener(openLetter);

    return () => {
      clearTimeout(t);
      sub.remove();
      tapSub.remove();
    };
  }, []);

  const fontsReady = fontsLoaded || Boolean(fontError);
  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);

  // Keep the native splash (walnut background) up until fonts are in.
  if (!fontsReady) return null;

  const ready = authStatus !== 'loading' && welcomeSeen !== null && minTimeDone && texturesReady;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="light" />
          {ready ? (
            <NavigationContainer theme={navTheme}>
              <RootNavigator welcomeSeen={welcomeSeen} />
            </NavigationContainer>
          ) : (
            <LaunchScreen />
          )}
          <ToastHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.walnutDark },
});
