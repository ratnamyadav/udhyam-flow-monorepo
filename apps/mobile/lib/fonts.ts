import { AnekLatin_500Medium } from '@expo-google-fonts/anek-latin/500Medium';
import { AnekLatin_600SemiBold } from '@expo-google-fonts/anek-latin/600SemiBold';
import { AnekLatin_700Bold } from '@expo-google-fonts/anek-latin/700Bold';
import { Mukta_400Regular } from '@expo-google-fonts/mukta/400Regular';
import { Mukta_500Medium } from '@expo-google-fonts/mukta/500Medium';
import { Mukta_600SemiBold } from '@expo-google-fonts/mukta/600SemiBold';
import { Mukta_700Bold } from '@expo-google-fonts/mukta/700Bold';
import { useFonts } from 'expo-font';

// Anek Latin (display: headings, times, prices, counts) and Mukta (body/UI),
// imported per weight so only these seven files are bundled.
const FONTS = {
  Mukta_400Regular,
  Mukta_500Medium,
  Mukta_600SemiBold,
  Mukta_700Bold,
  AnekLatin_500Medium,
  AnekLatin_600SemiBold,
  AnekLatin_700Bold,
};

let available = false;

/** True once the identity fonts are registered (false if loading failed). */
export function fontsAvailable(): boolean {
  return available;
}

/** Loads the fonts; `ready` turns true when loaded or when loading failed. */
export function useAppFonts(): { ready: boolean } {
  const [loaded, error] = useFonts(FONTS);
  if (loaded && !error) available = true;
  return { ready: loaded || !!error };
}
