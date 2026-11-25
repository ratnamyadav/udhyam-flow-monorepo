import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OfflineBanner } from '@/components/offline-banner';
import { TRPCProvider } from '../lib/trpc';
import '../global.css';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <TRPCProvider>
        {/* The app ships a light theme only (app.json userInterfaceStyle). */}
        <StatusBar style="dark" />
        <OfflineBanner />
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#fbfaf8' } }}
        />
      </TRPCProvider>
    </SafeAreaProvider>
  );
}
