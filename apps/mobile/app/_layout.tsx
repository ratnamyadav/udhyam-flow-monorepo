import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastProvider } from '@/components/feedback';
import { OfflineBanner } from '@/components/offline-banner';
import { useAppFonts } from '@/lib/fonts';
import { colors } from '@/lib/theme';
import { TRPCProvider } from '../lib/trpc';
import '../global.css';

// Keep the splash up until the identity fonts are registered, so text never
// reflows from the system font.
void SplashScreen.preventAutoHideAsync().catch(() => {});

// The payment gateway returns to https://…/book/<slug>/confirmation?booking=…,
// which App Links / universal links route into the app. Close the in-app
// browser when that happens; the confirmation screen is singular per booking
// (below), so the return never stacks a second copy.
function useCloseBrowserOnPaymentReturn() {
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (/\/book\/[^/]+\/confirmation/.test(url)) {
        void WebBrowser.dismissBrowser().catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);
}

export default function RootLayout() {
  const { ready } = useAppFonts();
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  useCloseBrowserOnPaymentReturn();

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <TRPCProvider>
        <ToastProvider>
          {/* The app ships a light theme only (app.json userInterfaceStyle). */}
          <StatusBar style="dark" />
          <OfflineBanner />
          <Stack
            screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
          >
            <Stack.Screen
              name="book/[orgSlug]/confirmation"
              dangerouslySingular={(_name, params) =>
                typeof params.booking === 'string' ? params.booking : undefined
              }
            />
          </Stack>
        </ToastProvider>
      </TRPCProvider>
    </SafeAreaProvider>
  );
}
