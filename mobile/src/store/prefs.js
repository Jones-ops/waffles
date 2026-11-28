import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const KEY = 'waffles:prefs';
const DEFAULTS = { autoplaySongs: true };

/** Device-level preferences. */
export const usePrefs = create((set, get) => ({
  ...DEFAULTS,
  loaded: false,
  async load() {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      set({ ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}), loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
  setPref(key, value) {
    set({ [key]: value });
    const { loaded: _loaded, load: _load, setPref: _set, ...values } = { ...get(), [key]: value };
    AsyncStorage.setItem(KEY, JSON.stringify(values)).catch(() => {});
  },
}));
