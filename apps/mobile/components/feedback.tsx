import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, Alert, Animated, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/text';
import { colors } from '@/lib/theme';

// Success feedback and confirmations. Every mutation that succeeds says so
// (toast repeats the verb: "Booking cancelled"); destructive actions confirm
// with verb labels ("Cancel booking" / "Keep booking"), never OK / Cancel.

// ─── Toast ──────────────────────────────────────────────────────────────────

type ToastAction = { label: string; onPress: () => void };
type ToastInput = { message: string; tone?: 'success' | 'error'; action?: ToastAction };
type ToastState = ToastInput & { id: number };

const ToastCtx = createContext<((t: ToastInput) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const seq = useRef(0);
  const show = useCallback((t: ToastInput) => {
    seq.current += 1;
    setToast({ ...t, id: seq.current });
    AccessibilityInfo.announceForAccessibility(t.message);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDone={() => setToast(null)} /> : null}
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const show = useContext(ToastCtx);
  if (!show) throw new Error('useToast must be used inside <ToastProvider>');
  return useMemo(
    () => ({
      success: (message: string, action?: ToastAction) => show({ message, action }),
      error: (message: string) => show({ message, tone: 'error' }),
    }),
    [show],
  );
}

function ToastView({ toast, onDone }: { toast: ToastState; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      Animated.timing(anim, {
        toValue: 1,
        duration: reduce ? 0 : 200,
        useNativeDriver: true,
      }).start();
    });
    // Longer when there's an Undo to reach.
    timer = setTimeout(onDone, toast.action ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [anim, onDone, toast.action]);

  return (
    <View
      pointerEvents="box-none"
      className="absolute left-0 right-0 items-center px-4"
      // Above a bottom tab bar when there is one.
      style={{ bottom: insets.bottom + 72 }}
    >
      <Animated.View
        accessibilityLiveRegion="polite"
        style={{
          opacity: anim,
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
          ],
          elevation: 6,
          shadowColor: colors.ink,
          shadowOpacity: 0.18,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          maxWidth: 560,
          width: '100%',
        }}
        className={`flex-row items-center gap-3 rounded-container pl-4 pr-2 min-h-12 ${
          toast.tone === 'error' ? 'bg-danger' : 'bg-ink'
        }`}
      >
        <Text className="text-sm font-medium text-surface flex-1 py-3">{toast.message}</Text>
        {toast.action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={toast.action.label}
            onPress={() => {
              toast.action?.onPress();
              onDone();
            }}
            className="min-h-11 px-3 justify-center rounded-control active:opacity-70"
          >
            <Text className="text-sm font-semibold text-brand">{toast.action.label}</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
            onPress={onDone}
            className="min-h-11 px-2 justify-center"
          >
            <Text className="text-sm text-surface">Dismiss</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

// ─── Confirm ────────────────────────────────────────────────────────────────

/**
 * Native alert with verb labels. Resolves true when the action is chosen.
 *   if (await confirm({ title: 'Cancel booking?', confirmLabel: 'Cancel booking',
 *                       cancelLabel: 'Keep booking', destructive: true })) …
 */
export function confirm({
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
}: {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
        {
          text: confirmLabel,
          style: destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
