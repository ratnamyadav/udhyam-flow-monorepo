import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Screen, ScreenHeader } from '@/components/screen';
import { Text } from '@/components/text';
import { Button } from '@/components/ui';

// For links the app doesn't handle natively (e.g. membership sign-up, which
// needs the payment provider's page): opens the same page in an in-app
// browser, once, and offers a way back.
export function OpenOnWeb({
  url,
  title,
  body,
  auto = false,
}: {
  url: string;
  title: string;
  body: string;
  auto?: boolean;
}) {
  const router = useRouter();
  const opened = useRef(false);
  useEffect(() => {
    if (!auto || opened.current) return;
    opened.current = true;
    void WebBrowser.openBrowserAsync(url).catch(() => {});
  }, [auto, url]);

  return (
    <Screen width="form" header={<ScreenHeader back backHref="/" backLabel="Back to the app" />}>
      <Text accessibilityRole="header" className="text-2xl font-display font-semibold text-ink">
        {title}
      </Text>
      <Text className="text-base text-ink-mute mt-2">{body}</Text>
      <View className="mt-7 gap-3">
        <Button
          tone="primary"
          icon="external-link"
          label="Open in browser"
          onPress={() => void WebBrowser.openBrowserAsync(url)}
        />
        <Button
          label="Back to the app"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
      </View>
    </Screen>
  );
}

/** Rebuilds a web URL from a path and the route's search params. */
export function webUrl(base: string, path: string, params: Record<string, string | string[]>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const v of Array.isArray(value) ? value : [value]) query.append(key, v);
  }
  const qs = query.toString();
  return `${base}${path}${qs ? `?${qs}` : ''}`;
}
