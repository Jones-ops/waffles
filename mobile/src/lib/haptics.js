import * as Haptics from 'expo-haptics';

// One place for haptics so a settings toggle (polish step) can turn them off.
let enabled = true;
export const setHapticsEnabled = (value) => {
  enabled = value;
};

const safe = (fn) => {
  if (!enabled) return;
  fn().catch(() => {});
};

export const haptics = {
  light: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  medium: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  heavy: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  click: () => safe(() => Haptics.selectionAsync()),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
