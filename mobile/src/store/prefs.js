import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { setHapticsEnabled } from '../lib/haptics';

const KEY = 'waffles:prefs';

/**
 * Device preferences.
 *   sounds        soft sound effects (off by default)
 *   haptics       vibration feedback
 *   reduceMotion  calmer animations even if the OS setting is off
 *   theme         'system' | 'day' | 'candlelight'
 *   autoplaySongs play a letter's song when it opens
 */
const DEFAULTS = { autoplaySongs: true, sounds: false, haptics: true, reduceMotion: false, theme: 'system' };

export const usePrefs = create((set, get) => ({
  ...DEFAULTS,
  loaded: false,
  async load() {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      const values = { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) };
      setHapticsEnabled(values.haptics);
      set({ ...values, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
  setPref(key, value) {
    set({ [key]: value });
    if (key === 'haptics') setHapticsEnabled(value);
    const state = get();
    const values = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, state[k]]));
    AsyncStorage.setItem(KEY, JSON.stringify(values)).catch(() => {});
  },
}));
