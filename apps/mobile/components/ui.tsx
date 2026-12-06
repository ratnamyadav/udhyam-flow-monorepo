import Feather from '@expo/vector-icons/Feather';
import { BOOKING_STATUS_TONE, type StatusTone } from '@udyamflow/tokens';
import { type ComponentProps, forwardRef, type ReactNode, useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Pressable,
  type PressableProps,
  type TextInput as RNTextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/text';
import type { BrandColors } from '@/lib/branding';
import { bookingStatusLabel, paymentStatusLabel } from '@/lib/format';
import { colors, radii } from '@/lib/theme';

// Shared building blocks for every screen. Colours are token utilities
// (bg-surface, text-ink, border-border-strong…); raw values only where a prop
// needs one (icons, spinners), from lib/theme. Every pressable is ≥44pt and
// carries a role and label.

export type IconName = ComponentProps<typeof Feather>['name'];

// ─── Section label ──────────────────────────────────────────────────────────

/** Sentence-case heading above a group of controls. */
export function SectionLabel({
  children,
  first = false,
  action,
}: {
  children: ReactNode;
  first?: boolean;
  action?: ReactNode;
}) {
  return (
    <View className={`flex-row items-end justify-between gap-3 mb-2 ${first ? '' : 'mt-7'}`}>
      <Text accessibilityRole="header" className="text-sm font-semibold text-ink-mute flex-1">
        {children}
      </Text>
      {action}
    </View>
  );
}

// ─── Button ─────────────────────────────────────────────────────────────────

export type ButtonTone = 'primary' | 'secondary' | 'danger' | 'ghost' | 'brand';

type ButtonProps = {
  label: string;
  tone?: ButtonTone;
  busy?: boolean;
  /** Label while busy, e.g. "Saving…". Defaults to the label. */
  busyLabel?: string;
  icon?: IconName;
  /** Tenant colours: the primary button takes the business's accent. */
  tenant?: BrandColors;
  size?: 'md' | 'sm';
} & Omit<PressableProps, 'children' | 'style'>;

const BUTTON_FILL: Record<ButtonTone, string> = {
  primary: 'bg-ink border border-ink',
  brand: 'bg-brand border border-brand',
  secondary: 'bg-surface border border-border-strong',
  danger: 'bg-surface border border-danger',
  ghost: 'bg-transparent border border-transparent',
};
const BUTTON_TEXT: Record<ButtonTone, string> = {
  primary: 'text-surface',
  brand: 'text-on-brand',
  secondary: 'text-ink',
  danger: 'text-danger',
  ghost: 'text-ink',
};
const BUTTON_ICON: Record<ButtonTone, string> = {
  primary: colors.surface,
  brand: colors.onBrand,
  secondary: colors.ink,
  danger: colors.danger,
  ghost: colors.ink,
};

export function Button({
  label,
  tone = 'secondary',
  busy,
  busyLabel,
  disabled,
  icon,
  tenant,
  size = 'md',
  accessibilityLabel,
  ...rest
}: ButtonProps) {
  const off = !!disabled || !!busy;
  const tenantFill = tenant && tone === 'primary';
  const fg = tenantFill ? tenant.accentFg : BUTTON_ICON[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy: !!busy }}
      disabled={off}
      className={`min-h-11 flex-row items-center justify-center gap-2 rounded-control active:opacity-80 ${
        size === 'sm' ? 'px-3' : 'px-4 py-2.5'
      } ${tenantFill ? 'border' : BUTTON_FILL[tone]} ${off ? 'opacity-50' : ''}`}
      style={
        tenantFill
          ? {
              backgroundColor: tenant.accent,
              borderColor: tenant.accent,
              borderRadius: tenant.radius,
            }
          : undefined
      }
      {...rest}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : icon ? (
        <Feather name={icon} size={18} color={fg} />
      ) : null}
      <Text
        className={`text-center text-base font-semibold ${tenantFill ? '' : BUTTON_TEXT[tone]}`}
        style={tenantFill ? { color: tenant.accentFg } : undefined}
        numberOfLines={2}
      >
        {busy && busyLabel ? busyLabel : label}
      </Text>
    </Pressable>
  );
}

/** Square 44pt icon-only button (header actions, clear search). */
export function IconButton({
  icon,
  label,
  onPress,
  color = colors.ink,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      className="w-11 h-11 items-center justify-center rounded-full active:bg-surface-mute"
    >
      <Feather name={icon} size={22} color={color} />
    </Pressable>
  );
}

/** Inline text action ("Resend code", "Use a different email"), 44pt tall. */
export function TextButton({
  label,
  onPress,
  disabled,
  tone = 'ink',
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'ink' | 'mute' | 'danger';
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      className="min-h-11 justify-center px-1 active:opacity-70"
    >
      <Text
        className={`text-sm font-medium ${
          disabled
            ? 'text-ink-soft'
            : tone === 'danger'
              ? 'text-danger'
              : tone === 'mute'
                ? 'text-ink-mute underline'
                : 'text-ink underline'
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// ─── Card + list rows ───────────────────────────────────────────────────────

export function Card({
  children,
  padded = true,
  selected = false,
  className = '',
}: {
  children: ReactNode;
  padded?: boolean;
  /** Ink edge for the picked item in a master-detail list. */
  selected?: boolean;
  className?: string;
}) {
  return (
    <View
      className={`bg-surface border ${selected ? 'border-ink' : 'border-border'} rounded-container overflow-hidden ${
        padded ? 'p-4' : ''
      } ${className}`}
    >
      {children}
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  meta,
  left,
  right,
  onPress,
  chevron = !!onPress,
  divider = false,
  accessibilityLabel,
  accessibilityHint,
  role = 'button',
  dim = false,
  selected,
}: {
  title: string;
  subtitle?: string | null;
  meta?: string | null;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  divider?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  role?: 'button' | 'link';
  dim?: boolean;
  /** Set (true or false) when the row picks an item in a master-detail list. */
  selected?: boolean;
}) {
  const body = (
    <>
      {left}
      <View className="flex-1">
        <Text className="text-base font-medium text-ink" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-sm text-ink-mute" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
        {meta ? (
          <Text className="text-xs text-ink-soft mt-0.5" numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Feather name="chevron-right" size={18} color={colors.inkSoft} /> : null}
    </>
  );
  const cls = `min-h-11 px-4 py-3 flex-row items-center gap-3 ${divider ? 'border-t border-border' : ''} ${
    dim ? 'opacity-60' : ''
  } ${selected ? 'bg-surface-mute' : ''}`;
  if (!onPress) {
    return (
      <View className={cls} accessible accessibilityLabel={accessibilityLabel}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? [title, subtitle, meta].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      className={`${cls} active:bg-surface-mute`}
    >
      {body}
    </Pressable>
  );
}

/** Label / value pair inside a details card. */
export function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-4 py-2" accessible>
      <Text className="text-sm text-ink-mute">{label}</Text>
      <Text className="text-sm text-ink flex-shrink text-right" selectable>
        {value}
      </Text>
    </View>
  );
}

// ─── Chips ──────────────────────────────────────────────────────────────────

/**
 * One chip for every pick-one list: locations, people, services, durations,
 * filters. ≥44pt; `tenant` swaps the selected fill to the business's accent on
 * public screens. Put chips that are a single choice inside <ChipGroup>.
 */
export function Chip({
  label,
  sub,
  selected,
  onPress,
  tenant,
  role = 'radio',
  disabled,
  accessibilityLabel,
}: {
  label: string;
  sub?: string | null;
  selected: boolean;
  onPress: () => void;
  tenant?: BrandColors;
  role?: 'radio' | 'tab' | 'button';
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const fill = selected
    ? tenant
      ? { backgroundColor: tenant.accent, borderColor: tenant.accent }
      : null
    : null;
  const fg = selected && tenant ? { color: tenant.accentFg } : undefined;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? (sub ? `${label}, ${sub}` : label)}
      accessibilityState={
        role === 'radio'
          ? { checked: selected, disabled: !!disabled }
          : { selected, disabled: !!disabled }
      }
      className={`min-h-11 px-3.5 py-2 justify-center border rounded-control active:opacity-80 ${
        selected ? (tenant ? '' : 'bg-ink border-ink') : 'bg-surface border-border-strong'
      } ${disabled ? 'opacity-50' : ''}`}
      style={[tenant ? { borderRadius: tenant.radius } : null, fill]}
    >
      <Text
        className={`text-sm ${selected ? 'font-semibold' : 'font-medium'} ${
          selected ? (tenant ? '' : 'text-surface') : 'text-ink'
        }`}
        style={fg}
      >
        {label}
      </Text>
      {sub ? (
        <Text
          className={`text-xs ${selected ? (tenant ? '' : 'text-surface') : 'text-ink-mute'}`}
          style={fg}
        >
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Wraps a set of single-choice chips with radio-group semantics. */
export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className="flex-row flex-wrap gap-2"
    >
      {children}
    </View>
  );
}

// ─── Text field ─────────────────────────────────────────────────────────────

export type TextFieldProps = {
  label: string;
  hint?: string;
  error?: string | null;
  optional?: boolean;
  /** Something before the input, e.g. "udyamflow.com/book/". */
  prefix?: string;
} & TextInputProps;

/**
 * Label, input, hint or error. Chain fields with `returnKeyType="next"` and
 * `onSubmitEditing={() => next.current?.focus()}` (forward a ref).
 */
export const TextField = forwardRef<RNTextInput, TextFieldProps>(function TextField(
  { label, hint, error, optional, prefix, ...input },
  ref,
) {
  const message = error || hint;
  return (
    <View>
      <Text className="text-sm font-medium text-ink mb-1.5">
        {label}
        {optional ? <Text className="text-sm text-ink-mute"> (optional)</Text> : null}
      </Text>
      <View
        className={`flex-row items-center min-h-12 bg-surface border rounded-control px-3 ${
          error ? 'border-danger' : 'border-border-strong'
        }`}
      >
        {prefix ? (
          <Text className="text-base text-ink-mute" numberOfLines={1}>
            {prefix}
          </Text>
        ) : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          accessibilityState={{ disabled: input.editable === false }}
          {...input}
          className={input.className ?? 'flex-1 text-base text-ink py-2.5'}
        />
      </View>
      {message ? (
        <Text
          accessibilityLiveRegion={error ? 'polite' : 'none'}
          className={`text-sm mt-1 ${error ? 'text-danger' : 'text-ink-mute'}`}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
});

// ─── States: loading, error, empty, notice ──────────────────────────────────

function usePulse() {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        ]),
      );
      loop.start();
    });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [opacity]);
  return opacity;
}

/** A grey placeholder block. */
export function Skeleton({ className = '' }: { className?: string }) {
  const opacity = usePulse();
  return (
    <Animated.View style={{ opacity }} className={`bg-surface-mute rounded-control ${className}`} />
  );
}

/** Placeholder rows while a list loads. */
export function SkeletonRows({ count = 4 }: { count?: number }) {
  const opacity = usePulse();
  return (
    <View
      accessible
      accessibilityLabel="Loading"
      accessibilityRole="progressbar"
      className="bg-surface border border-border rounded-container overflow-hidden"
    >
      {Array.from({ length: count }, (_, i) => (
        <Animated.View
          key={i}
          style={{ opacity }}
          className={`px-4 py-4 gap-2 ${i > 0 ? 'border-t border-border' : ''}`}
        >
          <View className="h-4 w-2/5 rounded bg-surface-mute" />
          <View className="h-3 w-3/5 rounded bg-surface-mute" />
        </Animated.View>
      ))}
    </View>
  );
}

/** Centered spinner for a whole screen that has nothing to show yet. */
export function LoadingScreen() {
  return (
    <View className="flex-1 bg-bg items-center justify-center" accessibilityLabel="Loading">
      <ActivityIndicator color={colors.ink} />
    </View>
  );
}

/** What went wrong, and a way to try again. */
export function ErrorState({
  title = "Couldn't load this",
  message,
  onRetry,
  retrying,
  action,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <Card>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Text className="text-base font-semibold text-ink">{title}</Text>
        <Text className="text-sm text-ink-mute mt-1">{message}</Text>
      </View>
      {onRetry || action ? (
        <View className="flex-row flex-wrap gap-2 mt-4">
          {onRetry ? (
            <Button
              label="Try again"
              icon="refresh-cw"
              busy={retrying}
              onPress={onRetry}
              size="sm"
            />
          ) : null}
          {action ? <Button label={action.label} onPress={action.onPress} size="sm" /> : null}
        </View>
      ) : null}
    </Card>
  );
}

/** Nothing here yet, and the next step. */
export function EmptyState({
  title,
  body,
  action,
  children,
}: {
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void; icon?: IconName; disabled?: boolean };
  children?: ReactNode;
}) {
  return (
    <Card>
      <Text className="text-base font-semibold text-ink">{title}</Text>
      {body ? <Text className="text-sm text-ink-mute mt-1">{body}</Text> : null}
      {children}
      {action ? (
        <View className="mt-4">
          <Button
            label={action.label}
            icon={action.icon}
            disabled={action.disabled}
            onPress={action.onPress}
          />
        </View>
      ) : null}
    </Card>
  );
}

const NOTICE: Record<
  'info' | 'warning' | 'danger' | 'success',
  [string, string, IconName, string]
> = {
  info: ['bg-surface-mute border-border', 'text-ink', 'info', colors.ink],
  warning: [
    'bg-warning-soft border-warning-soft',
    'text-warning',
    'alert-triangle',
    colors.warning,
  ],
  danger: ['bg-danger-soft border-danger-soft', 'text-danger', 'alert-circle', colors.danger],
  success: ['bg-success-soft border-success-soft', 'text-success', 'check-circle', colors.success],
};

/** Inline message (form errors, warnings). Announced when it appears. */
export function Notice({
  tone = 'info',
  children,
}: {
  tone?: keyof typeof NOTICE;
  children: ReactNode;
}) {
  const [box, text, icon, iconColor] = NOTICE[tone];
  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      className={`flex-row gap-2.5 items-start border rounded-control px-3 py-2.5 ${box}`}
    >
      <Feather name={icon} size={16} color={iconColor} style={{ marginTop: 3 }} />
      <Text className={`text-sm flex-1 ${text}`}>{children}</Text>
    </View>
  );
}

// ─── Status ─────────────────────────────────────────────────────────────────

const TONE_CLASS: Record<StatusTone, [string, string]> = {
  neutral: ['bg-surface-mute', 'text-ink-mute'],
  success: ['bg-success-soft', 'text-success'],
  warning: ['bg-warning-soft', 'text-warning'],
  danger: ['bg-danger-soft', 'text-danger'],
  info: ['bg-surface-mute', 'text-ink'],
  brand: ['bg-brand-soft', 'text-ink'],
};

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: StatusTone }) {
  const [bg, fg] = TONE_CLASS[tone];
  return (
    <View className={`rounded-full px-2.5 py-0.5 self-start ${bg}`}>
      <Text className={`text-xs font-semibold ${fg}`}>{label}</Text>
    </View>
  );
}

/** Booking status in words with its tone. */
export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge label={bookingStatusLabel(status)} tone={BOOKING_STATUS_TONE[status] ?? 'neutral'} />
  );
}

/** Paid / owed at a glance, so staff know who still owes at the desk. */
export function PaymentPill({ status, amount }: { status: string; amount: string }) {
  const paid = status === 'paid' || status === 'covered';
  const owed = status === 'unpaid' || status === 'failed';
  const label =
    status === 'covered'
      ? 'Membership'
      : paid
        ? `Paid ${amount}`
        : owed
          ? `Due ${amount}`
          : `${paymentStatusLabel(status)} ${amount}`;
  return <Badge label={label} tone={paid ? 'success' : owed ? 'warning' : 'neutral'} />;
}

export { radii };
