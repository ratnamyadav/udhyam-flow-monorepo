import { useGlobalSearchParams, usePathname } from 'expo-router';
import { OpenOnWeb, webUrl } from '@/components/open-on-web';
import { AUTH_URL } from '@/lib/env';

// Any link the app can't open natively: offer the same page on the web
// instead of a dead end.
export default function NotFoundScreen() {
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  return (
    <OpenOnWeb
      url={webUrl(AUTH_URL, pathname || '/', params as Record<string, string | string[]>)}
      title="This page isn't in the app"
      body="It's available on the UdyamFlow website. Open it in your browser, or go back."
    />
  );
}
