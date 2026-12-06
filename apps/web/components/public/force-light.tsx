'use client';

import { useTheme } from 'next-themes';
import { useEffect, useRef } from 'react';

// Customer-facing pages render in light mode: a business's customers
// shouldn't inherit a staff member's dark toggle from the same browser, and
// tenant palettes are chosen against a light page. <ForceLightScript> (server)
// removes `.dark` before first paint; this keeps it off while mounted (the
// theme library re-applies it on system or storage changes) and puts the
// visitor's own theme back when they navigate into the app.
export function ForceLight() {
  const { resolvedTheme } = useTheme();
  const restore = useRef(resolvedTheme);
  restore.current = resolvedTheme;

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      if (root.classList.contains('dark')) root.classList.remove('dark');
      if (root.style.colorScheme !== 'light') root.style.colorScheme = 'light';
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { attributes: true, attributeFilter: ['class', 'style'] });
    return () => {
      observer.disconnect();
      if (restore.current === 'dark') {
        root.classList.add('dark');
        root.style.colorScheme = 'dark';
      }
    };
  }, []);

  return null;
}
