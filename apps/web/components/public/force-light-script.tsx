import { ForceLight } from './force-light';

// Server-rendered so the inline script runs during HTML parsing, before the
// page paints (scripts rendered by client components don't execute).
const SCRIPT =
  "(function(){var d=document.documentElement;d.classList.remove('dark');d.style.colorScheme='light'})()";

export function ForceLightScript() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
      <ForceLight />
    </>
  );
}
