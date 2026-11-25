import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

// Light feedback for taps that change something. No-ops on web.
export const haptic = {
  tap() {
    if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
  },
  success() {
    if (Platform.OS !== 'web')
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
  warning() {
    if (Platform.OS !== 'web')
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  },
};
