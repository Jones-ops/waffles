import { View, StyleSheet } from 'react-native';
import { PaperNote } from './PaperNote';
import { OFFLINE_MESSAGE } from '../lib/api';

/** A torn paper note for failed loads, with a retry button. */
export function ErrorState({ error, onRetry }) {
  const offline = error?.code === 'offline';
  return (
    <View style={styles.wrap}>
      <PaperNote
        torn
        tone="error"
        title={offline ? 'The post office is closed' : 'Something went astray'}
        message={offline ? OFFLINE_MESSAGE.replace('The post office is closed. ', '') : error?.message || 'Please try again.'}
        actionLabel={onRetry ? 'Try again' : undefined}
        onAction={onRetry}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 40 },
});
