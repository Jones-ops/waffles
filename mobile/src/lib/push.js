// Push notifications ("A letter from ___ has arrived ✉️") are sent by the
// database when a letter is delivered. This module registers the device's
// Expo push token and time zone on the user's profile.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { updateProfile } from './api';

// While the app is open, the in-app pinned-note toast announces new letters,
// so the system banner is suppressed (it still goes to the notification list).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const projectId = () => Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;

/** Save this device's time zone, so "tomorrow morning" means 8:00 where the reader is. */
export async function syncTimezone(userId) {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) await updateProfile(userId, { timezone: tz });
  } catch {
    // unknown zone or offline: deliveries fall back to UTC / the last saved zone
  }
}

/**
 * Ask for permission (once) and store the Expo push token on the profile.
 * Returns { status: 'registered' | 'denied' | 'simulator' | 'no_project' | 'error' }.
 */
export async function registerForPush(userId, { ask = true } = {}) {
  if (!Device.isDevice) return { status: 'simulator' };
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('letters', {
        name: 'Letters',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        lightColor: '#9E1B1B',
      });
    }
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain && ask) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return { status: 'denied' };

    const id = projectId();
    if (!id) return { status: 'no_project' }; // run `npx eas-cli init` to link an EAS project
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    await updateProfile(userId, { push_token: token });
    return { status: 'registered' };
  } catch {
    return { status: 'error' };
  }
}

/** Stop notifications to this device (on sign-out). */
export async function unregisterPush(userId) {
  try {
    await updateProfile(userId, { push_token: null });
  } catch {
    // offline: the next sign-in on another device replaces it anyway
  }
}

/** { letterId, correspondenceId } from a tapped notification, or null. */
export function letterFromNotification(response) {
  const data = response?.notification?.request?.content?.data;
  if (data && typeof data.letterId === 'string' && typeof data.correspondenceId === 'string') {
    return { letterId: data.letterId, correspondenceId: data.correspondenceId };
  }
  return null;
}
