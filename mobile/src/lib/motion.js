import { useReducedMotion as useSystemReducedMotion } from 'react-native-reanimated';
import { usePrefs } from '../store/prefs';

/** True when the OS asks for reduced motion, or the user chose it in Settings. */
export function useReducedMotion() {
  const system = useSystemReducedMotion();
  const pref = usePrefs((p) => p.reduceMotion);
  return system || pref;
}
