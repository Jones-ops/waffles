import { useEffect, useRef } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';

import { useReducedMotion } from '../lib/motion';
import { colors } from '../theme/tokens';
import { useAuth } from '../store/auth';
import { useRealtime } from '../lib/realtime';
import { startOutbox } from '../lib/outbox';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { AuthScreen } from '../screens/AuthScreen';
import { DeskScreen } from '../screens/DeskScreen';
import { PairingScreen } from '../screens/PairingScreen';
import { MailboxScreen } from '../screens/MailboxScreen';
import { ReaderScreen } from '../screens/ReaderScreen';
import { ComposerScreen } from '../screens/ComposerScreen';
import { SettingsScreen } from '../screens/SettingsScreen';

const Stack = createNativeStackNavigator();

export function RootNavigator({ welcomeSeen }) {
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  const reduceMotion = useReducedMotion();
  const qc = useQueryClient();
  const lastUser = useRef(userId);

  useRealtime(userId);

  // Letters sealed offline are posted when the connection returns.
  useEffect(() => {
    startOutbox(userId || null);
  }, [userId]);

  // Never show one account's cached letters to another.
  useEffect(() => {
    if (lastUser.current !== userId) {
      qc.clear();
      lastUser.current = userId;
    }
  }, [userId, qc]);

  // Physical metaphors: drawers slide out from below, letters rise off the desk.
  // Reduced motion: plain crossfades.
  const anim = (preferred) => (reduceMotion ? 'fade' : preferred);

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.walnutDark },
        animation: anim('fade'),
        animationDuration: reduceMotion ? 200 : 320,
      }}
    >
      {status === 'signedIn' ? (
        <>
          <Stack.Screen name="Desk" component={DeskScreen} />
          <Stack.Screen name="Mailbox" component={MailboxScreen} options={{ animation: anim('slide_from_bottom') }} />
          <Stack.Screen name="Reader" component={ReaderScreen} options={{ animation: anim('fade_from_bottom') }} />
          <Stack.Screen
            name="Composer"
            component={ComposerScreen}
            options={{ animation: anim('slide_from_bottom'), gestureEnabled: false }}
          />
          <Stack.Screen name="Pairing" component={PairingScreen} options={{ animation: anim('fade_from_bottom') }} />
          <Stack.Screen name="Settings" component={SettingsScreen} options={{ animation: anim('slide_from_right') }} />
        </>
      ) : (
        <>
          {!welcomeSeen && <Stack.Screen name="Welcome" component={WelcomeScreen} />}
          <Stack.Screen name="Auth" component={AuthScreen} />
        </>
      )}
    </Stack.Navigator>
  );
}
