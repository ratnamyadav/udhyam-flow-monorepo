import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ResponsiveContent } from '@/components/responsive';

// For links the app doesn't handle natively (e.g. membership sign-up, which
// needs the payment mandate page): opens the same page in an in-app browser,
// once, and offers a way back.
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
    <View className="flex-1 bg-bg px-6 justify-center">
      <ResponsiveContent variant="form">
        <Text className="text-2xl font-semibold text-ink" accessibilityRole="header">
          {title}
        </Text>
        <Text className="text-sm text-ink-mute mt-2 leading-relaxed">{body}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void WebBrowser.openBrowserAsync(url)}
          className="bg-ink rounded-md py-3.5 mt-7 active:opacity-90"
        >
          <Text className="text-bg text-center font-medium">Open in browser</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          className="mt-4 self-center"
        >
          <Text className="text-sm text-ink-mute underline">Back to the app</Text>
        </Pressable>
      </ResponsiveContent>
    </View>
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
