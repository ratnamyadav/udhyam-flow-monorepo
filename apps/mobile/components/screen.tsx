import Feather from '@expo/vector-icons/Feather';
import { type Href, useRouter } from 'expo-router';
import type { ReactNode, RefObject } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ResponsiveContent } from '@/components/responsive';
import { Text } from '@/components/text';
import { colors } from '@/lib/theme';

// One scaffold for every screen: safe-area insets on all edges, keyboard
// avoidance, drag-to-dismiss keyboard, the same gutters, optional
// pull-to-refresh, and a width cap on tablets and unfolded foldables.

export const GUTTER = 20;

type Width = 'content' | 'form' | 'full';

export function Screen({
  children,
  header,
  footer,
  scroll = true,
  refreshing,
  onRefresh,
  width = 'content',
  scrollRef,
  centered = false,
}: {
  children: ReactNode;
  /** Sticky top bar, usually <ScreenHeader>. Gets the top inset. */
  header?: ReactNode;
  /** Sticky bottom bar (primary action). Gets the bottom inset. */
  footer?: ReactNode;
  /** false when the child is its own list (FlatList / SectionList). */
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  width?: Width;
  scrollRef?: RefObject<ScrollView | null>;
  /** Vertically centre short content (sign-in, empty states). */
  centered?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const sides = { paddingLeft: insets.left, paddingRight: insets.right };
  const top = header ? 0 : insets.top + 12;
  const bottom = footer ? 24 : insets.bottom + 32;

  const capped = (node: ReactNode) =>
    width === 'full' ? node : <ResponsiveContent variant={width}>{node}</ResponsiveContent>;

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-bg"
      // Headers are in-content (no native header), so no vertical offset.
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View className="flex-1" style={sides}>
        {header ? <View style={{ paddingTop: insets.top }}>{header}</View> : null}
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            className="flex-1"
            contentContainerStyle={{
              paddingHorizontal: GUTTER,
              paddingTop: header ? 8 : top,
              paddingBottom: bottom,
              flexGrow: centered ? 1 : undefined,
              justifyContent: centered ? 'center' : undefined,
            }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={!!refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.ink}
                  colors={[colors.ink]}
                />
              ) : undefined
            }
          >
            {capped(children)}
          </ScrollView>
        ) : (
          <View className="flex-1" style={{ paddingTop: header ? 0 : insets.top }}>
            {children}
          </View>
        )}
        {footer ? (
          <View
            className="border-t border-border bg-bg"
            style={{
              paddingHorizontal: GUTTER,
              paddingTop: 12,
              paddingBottom: Math.max(insets.bottom, 12),
            }}
          >
            {capped(footer)}
          </View>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

/** Padding for a FlatList/SectionList that lives inside <Screen scroll={false}>. */
export function useListPadding(hasHeader: boolean) {
  const insets = useSafeAreaInsets();
  return {
    paddingHorizontal: GUTTER,
    paddingTop: hasHeader ? 8 : 12,
    paddingBottom: insets.bottom + 32,
  };
}

/**
 * Title row. `back` shows a visible back button (every pushed screen and the
 * public booking flow); it goes back when there's history, else to
 * `backHref` (deep links land without history).
 */
export function ScreenHeader({
  title,
  subtitle,
  back = false,
  backHref = '/',
  backLabel = 'Back',
  onBack,
  actions,
  large = false,
}: {
  title?: string;
  subtitle?: string | null;
  back?: boolean;
  backHref?: Href;
  backLabel?: string;
  onBack?: () => void;
  actions?: ReactNode;
  /** Big title for tab roots; compact bar for pushed screens. */
  large?: boolean;
}) {
  const router = useRouter();
  const goBack = () => {
    if (onBack) return onBack();
    if (router.canGoBack()) router.back();
    else router.replace(backHref);
  };

  if (large) {
    return (
      <View className="flex-row items-end justify-between gap-3 mb-5">
        <View className="flex-1">
          {subtitle ? (
            <Text className="text-sm text-ink-mute" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
          {title ? (
            <Text
              accessibilityRole="header"
              className="text-2xl font-display font-semibold text-ink"
              numberOfLines={2}
            >
              {title}
            </Text>
          ) : null}
        </View>
        {actions ? <View className="flex-row items-center gap-2">{actions}</View> : null}
      </View>
    );
  }

  return (
    <View className="flex-row items-center gap-1 min-h-14 px-2">
      {back ? (
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          hitSlop={4}
          className="w-11 h-11 items-center justify-center rounded-full active:bg-surface-mute"
        >
          <Feather name="chevron-left" size={26} color={colors.ink} />
        </Pressable>
      ) : (
        <View className="w-3" />
      )}
      <View className="flex-1">
        {title ? (
          <Text
            accessibilityRole="header"
            className="text-lg font-display font-semibold text-ink"
            numberOfLines={1}
          >
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text className="text-xs text-ink-mute" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actions ? <View className="flex-row items-center gap-1 pr-1">{actions}</View> : null}
    </View>
  );
}
