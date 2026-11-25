import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { statusLabel } from '@/lib/format';

// Small shared building blocks for the owner screens. Colors come from the
// app palette in global.css (bg, surface, ink, accent, danger…).

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Text
      accessibilityRole="header"
      className="text-[11px] uppercase tracking-wider text-ink-mute font-mono mt-7 mb-2"
    >
      {children}
    </Text>
  );
}

type ButtonTone = 'primary' | 'secondary' | 'danger';

export function Button({
  label,
  tone = 'secondary',
  busy,
  disabled,
  icon,
  ...rest
}: {
  label: string;
  tone?: ButtonTone;
  busy?: boolean;
  icon?: ReactNode;
} & Omit<PressableProps, 'children'>) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      className={`rounded-md py-3.5 px-4 flex-row items-center justify-center gap-2 active:opacity-90 ${
        tone === 'primary'
          ? 'bg-ink'
          : tone === 'danger'
            ? 'bg-surface border border-danger'
            : 'bg-surface border border-border'
      } ${off ? 'opacity-60' : ''}`}
      {...rest}
    >
      {busy ? (
        <ActivityIndicator size="small" color={tone === 'primary' ? '#fbfaf8' : '#1a1815'} />
      ) : (
        icon
      )}
      <Text
        className={`text-center font-medium ${
          tone === 'primary' ? 'text-bg' : tone === 'danger' ? 'text-danger' : 'text-ink'
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Chip({
  label,
  sub,
  on,
  onPress,
}: {
  label: string;
  sub?: string;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      className={`px-3 py-2 rounded-md border ${on ? 'bg-ink border-ink' : 'bg-surface border-border'}`}
    >
      <Text className={`text-[13px] ${on ? 'text-bg font-medium' : 'text-ink'}`}>{label}</Text>
      {sub ? (
        <Text className={`text-[11px] mt-0.5 ${on ? 'text-bg opacity-80' : 'text-ink-mute'}`}>
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & TextInputProps) {
  return (
    <View>
      <Text className="text-[11px] uppercase tracking-wider text-ink-mute font-mono mb-1">
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#8a857a"
        {...input}
        className="text-base text-ink bg-surface border border-border rounded-md px-3 py-2.5"
      />
      {hint ? <Text className="text-xs text-ink-mute mt-1">{hint}</Text> : null}
    </View>
  );
}

/** Grey placeholder rows while a list loads. */
export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <View
      accessibilityLabel="Loading"
      className="bg-surface border border-border rounded-xl overflow-hidden"
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className={`px-4 py-3.5 gap-2 ${i > 0 ? 'border-t border-border' : ''}`}>
          <View className="h-3.5 w-2/5 rounded bg-surface-mute" />
          <View className="h-3 w-3/5 rounded bg-surface-mute" />
        </View>
      ))}
    </View>
  );
}

/** Paid / owed at a glance, so staff know who still owes at the desk. */
export function PaymentPill({ status, amount }: { status: string; amount: string }) {
  const paid = status === 'paid' || status === 'covered';
  const label = status === 'covered' ? 'Membership' : paid ? `Paid ${amount}` : `Due ${amount}`;
  return (
    <View
      accessibilityLabel={label}
      className={`rounded-full px-2.5 py-1 border ${
        paid ? 'border-accent bg-surface' : 'border-border bg-surface-mute'
      }`}
    >
      <Text className={`text-[11px] font-mono ${paid ? 'text-accent' : 'text-ink'}`}>
        {status === 'unpaid' || status === 'failed' || status === 'pending' || paid
          ? label
          : `${statusLabel(status)} ${amount}`}
      </Text>
    </View>
  );
}
