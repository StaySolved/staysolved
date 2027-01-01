// client/src/components/app/common/Theme/AppThemeProvider.js
// Gives the app its theme, light or dark, by this browser's choice,
// and tells the page itself: <html data-theme> for the global styles, color-scheme for the
// browser's own controls (date pickers, scroll bars) and the address bar's colour.
// LightOnly keeps a public page light whatever the choice.

// 1. React and React hooks
import React, { useEffect } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { ThemeProvider } from 'styled-components';

// 6. Custom hooks
import { useColorMode } from '../../../../hooks/useColorMode';

// 7. Styles
import { theme, darkTheme } from '../../../../styles/app/theme';

const THEMES = { light: theme, dark: darkTheme };

// What the app's choice resolves to, and how many always-light pages are showing. The
// document follows the light page while one is up, whichever effect ran last.
let appResolved = 'light';
let lightOnlyPages = 0;

/** Tells the document which theme is drawn */
function markDocument() {
  const drawn = lightOnlyPages > 0 ? 'light' : appResolved;
  const root = document.documentElement;
  root.dataset.theme = drawn;
  root.style.colorScheme = drawn;
  const meta = document.querySelector('meta[name="theme-color"]');
  // The phone's address bar: the brand navy by day, as it always was; the page's own dark by night
  if (meta) meta.setAttribute('content', drawn === 'dark' ? darkTheme.colors.neutral.background.main : theme.colors.primary.main);
}

function AppThemeProvider({ children }) {
  const { resolved } = useColorMode();
  useEffect(() => {
    appResolved = resolved;
    markDocument();
  }, [resolved]);
  return <ThemeProvider theme={THEMES[resolved]}>{children}</ThemeProvider>;
}

AppThemeProvider.propTypes = {
  children: PropTypes.node.isRequired
};

/** A page that is always light: the landing and install pages have their own design */
export function LightOnly({ children }) {
  useEffect(() => {
    lightOnlyPages += 1;
    markDocument();
    return () => {
      lightOnlyPages -= 1;
      markDocument();
    };
  }, []);
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}

LightOnly.propTypes = {
  children: PropTypes.node.isRequired
};

export default AppThemeProvider;
