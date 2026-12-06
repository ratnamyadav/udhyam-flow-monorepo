import Feather from '@expo/vector-icons/Feather';
import { Redirect, Tabs } from 'expo-router';
import { useToast } from '@/components/feedback';
import { useWindowClass } from '@/components/responsive';
import { familyFor } from '@/components/text';
import { LoadingScreen } from '@/components/ui';
import { useSession } from '@/lib/auth';
import { useOpenBookingFromNotification, usePushReceived, useRegisterForPush } from '@/lib/push';
import { colors } from '@/lib/theme';
import { useSwitchWorkspace } from '@/lib/workspace';
import { isNoOrganizationError, trpc } from '../../lib/trpc';

export default function AppLayout() {
  const { data: session, isPending } = useSession();
  const toast = useToast();
  const utils = trpc.useUtils();
  const switchWorkspace = useSwitchWorkspace();
  // On wide windows (unfolded foldables, tablets) the tab bar becomes a side
  // rail, freeing vertical space and keeping nav within thumb reach.
  const sideRail = useWindowClass() !== 'compact';
  // Resolves the organization tenant calls will use (the server falls back to
  // the user's first membership). PRECONDITION_FAILED ⇒ no organization yet.
  const membership = trpc.auth.activeMembership.useQuery(undefined, {
    enabled: !!session,
    retry: false,
    meta: { handlesNoOrganization: true },
  });

  // Booking alerts: re-register when already allowed (never prompts — the
  // dashboard card asks), refresh lists when one arrives in the foreground,
  // and open the booking when one is tapped, switching workspace if needed.
  useRegisterForPush(membership.data ? session?.user.id : null);
  usePushReceived(() => {
    void utils.booking.invalidate();
  });
  useOpenBookingFromNotification({
    activeOrganizationId: membership.data?.organizationId,
    switchWorkspace: (id) => switchWorkspace.mutateAsync(id),
    onSwitchFailed: () =>
      toast.error("Couldn't open that business. Switch to it in Settings to see the booking."),
  });

  if (isPending || (session && membership.isLoading)) return <LoadingScreen />;
  if (!session) return <Redirect href="/sign-in" />;
  if (isNoOrganizationError(membership.error)) return <Redirect href="/no-organization" />;

  const labelFamily = familyFor(500);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.inkSoft,
        tabBarPosition: sideRail ? 'left' : 'bottom',
        tabBarLabelStyle: labelFamily
          ? { fontFamily: labelFamily, fontSize: 12 }
          : { fontSize: 12 },
        // The side rail highlights the active item with a filled pill, which
        // defaults to the platform blue; keep it on-brand.
        tabBarActiveBackgroundColor: sideRail ? colors.surfaceMute : undefined,
        tabBarStyle: sideRail
          ? { backgroundColor: colors.surface, borderRightColor: colors.border }
          : { backgroundColor: colors.surface, borderTopColor: colors.border },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Today',
          tabBarAccessibilityLabel: 'Today',
          tabBarIcon: ({ color, size }) => <Feather name="sun" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: 'Bookings',
          tabBarAccessibilityLabel: 'Bookings',
          tabBarIcon: ({ color, size }) => <Feather name="calendar" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarAccessibilityLabel: 'Settings',
          tabBarIcon: ({ color, size }) => <Feather name="settings" color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
