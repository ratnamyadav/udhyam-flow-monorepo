import { useLocalSearchParams } from 'expo-router';
import { OpenOnWeb, webUrl } from '@/components/open-on-web';
import { AUTH_URL } from '@/lib/env';

// Booking-site pages the app has no native screen for — today that's
// membership sign-up (/book/<slug>/memberships, …/authorize, …/return),
// which needs the payment provider's mandate page. Android App Links send
// every /book/… link here; iOS excludes these paths in the AASA file.
export default function BookWebOnlyScreen() {
  const { orgSlug, rest, ...params } = useLocalSearchParams<{
    orgSlug: string;
    rest: string[];
  }>();
  const path = `/book/${encodeURIComponent(orgSlug)}/${(Array.isArray(rest) ? rest : [rest])
    .map(encodeURIComponent)
    .join('/')}`;
  return (
    <OpenOnWeb
      auto
      url={webUrl(AUTH_URL, path, params as Record<string, string | string[]>)}
      title="Continue in your browser"
      body="This page (memberships and their payment setup) opens on the web. Come back here when you're done."
    />
  );
}
