import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast } from '../store/toast';
import { PaperNote } from './PaperNote';

/** Renders pinned paper-note toasts above everything. Mount once at the root. */
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const toasts = useToast((s) => s.toasts);
  const dismiss = useToast((s) => s.dismiss);
  if (!toasts.length) return null;
  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + 12 }]}>
      {toasts.map((t) => (
        <PaperNote
          key={t.id}
          message={t.message}
          tone={t.tone}
          torn={t.tone === 'error'}
          onPress={() => dismiss(t.id)}
          style={styles.toast}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, zIndex: 1000, elevation: 1000 },
  toast: { marginBottom: 14 },
});
