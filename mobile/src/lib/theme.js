import { useColorScheme } from 'react-native';
import { usePrefs } from '../store/prefs';

/**
 * The "candlelight" theme: a darker desk lit by a warm candle glow, paper
 * slightly dimmed. Follows the phone's dark mode unless chosen in Settings.
 */
export function useCandlelight() {
  const scheme = useColorScheme();
  const theme = usePrefs((p) => p.theme);
  return theme === 'candlelight' || (theme === 'system' && scheme === 'dark');
}
