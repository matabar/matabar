'use client';

import {useTheme} from 'next-themes';

/**
 * Switches between the light and dark theme. The label names the theme it
 * switches to and is chosen by CSS (the `dark` class next-themes sets before
 * the first paint), so server and browser render the same markup.
 */
export function ThemeSwitch({className}: {className?: string}) {
  const {resolvedTheme, setTheme} = useTheme();
  return (
    <button
      type="button"
      aria-label="Switch colour theme"
      className={className}
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
    >
      <span className="dark:hidden">Dark</span>
      <span className="hidden dark:inline">Light</span>
    </button>
  );
}
