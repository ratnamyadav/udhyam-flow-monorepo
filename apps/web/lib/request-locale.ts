import 'server-only';
import { headers } from 'next/headers';

// The visitor's locale from Accept-Language, for server-rendered dates,
// times and prices on public pages. Client components get it as a prop so
// their first render matches the server's (no hydration mismatch from
// navigator.language differing from what the server guessed).
export async function requestLocale(currency?: string | null): Promise<string> {
  const header = (await headers()).get('accept-language') ?? '';
  for (const part of header.split(',')) {
    const tag = part.split(';')[0]?.trim();
    if (!tag || tag === '*') continue;
    try {
      const [supported] = Intl.DateTimeFormat.supportedLocalesOf(tag);
      if (supported) return supported;
    } catch {
      // Malformed tag: try the next one.
    }
  }
  return currency?.toUpperCase() === 'INR' ? 'en-IN' : 'en-US';
}
