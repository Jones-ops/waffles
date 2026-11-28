import { AppState, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, focusManager, onlineManager } from '@tanstack/react-query';

// Pause queries while offline and refetch when the connection returns.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => setOnline(Boolean(state.isConnected)))
);

// Treat returning to the app as "window focus".
focusManager.setEventListener((handleFocus) => {
  if (Platform.OS === 'web') return undefined;
  const sub = AppState.addEventListener('change', (s) => handleFocus(s === 'active'));
  return () => sub.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      retry: (count, error) => error?.code !== 'not_found' && error?.code !== 'unauthorized' && count < 2,
    },
  },
});

export const keys = {
  desk: ['correspondences'],
  letters: (correspondenceId, filter, query) => ['letters', correspondenceId, filter, query],
  lettersOf: (correspondenceId) => ['letters', correspondenceId],
  letter: (id) => ['letter', id],
};
