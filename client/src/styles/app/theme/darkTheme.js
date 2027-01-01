// client/src/styles/app/theme/darkTheme.js
// The dark theme, for night shift and for devices set to dark.
// It is the light theme with other colours: same spacing, type and sizes.
//
// How the colours were chosen:
// - Surfaces go dark and text goes light; every text colour passes 4.5:1 on a surface.
// - Fills keep white text. The brand fill becomes a blue light enough to stand off a dark
//   surface (3:1) and dark enough for white text (5.6:1). The status fills are unchanged,
//   so the board's red, yellow and green cards look the same by day and by night; only
//   red is lifted a little, because the daytime red is too dim as text on a dark surface.
// - The brand colour as text (primary.text) turns light.
// - The public pages (landing, install) stay light: they are wrapped in the light theme.

import theme from './theme';

const darkTheme = {
  ...theme,
  mode: 'dark',
  colors: {
    ...theme.colors,
    primary: {
      main: '#5059d9',
      light: '#6a72e3',
      dark: '#3f47c0',
      contrast: '#ffffff',
      text: '#b4bbff',
      textSoft: '#cdd2ff',
      textStrong: '#9aa3ff'
    },
    status: {
      ...theme.colors.status,
      error: '#dc3545'
    },
    neutral: {
      white: '#ffffff',
      black: '#000000',
      background: {
        main: '#0e1016',
        light: '#171a22',
        dark: '#232732'
      },
      border: {
        light: '#2a2f3b',
        main: '#3a4050',
        dark: '#525a6c'
      },
      text: {
        primary: '#e7e9ef',
        secondary: '#a7adbb',
        disabled: '#6f7686',
        hint: '#8b92a3'
      },
      fill: {
        main: '#5d6577',
        soft: '#4a5162',
        disabled: '#3a4050'
      }
    },
    overlay: 'rgba(0, 0, 0, 0.68)',
    tint: { blue: '#1c2b4d', amber: '#3b2f10', green: '#143222', red: '#3a1a1f', violet: '#2b2350' },
    tintText: { amber: '#fcd34d', green: '#86efac', red: '#fca5a5' },
    tintBorder: { red: '#7f2a33' },
    // The demo bar and the tour sit inside the app, so they follow it
    site: {
      ...theme.colors.site,
      ink: '#e7e9ef',
      body: '#c6cbd6',
      muted: '#a7adbb',
      line: '#2a2f3b',
      chipBorder: '#3a4050',
      surface: '#1d212b',
      surfaceStrong: '#232732',
      orangeTint: '#3a2413',
      orangeText: '#ffa15c',
      navyTint: '#1e2240',
      barMuted: '#3a4050',
      check: '#4cc38a',
      disabled: '#6f7686',
      bar: '#1b1f4d'
    }
  },
  shadows: {
    none: 'none',
    sm: '0 1px 2px 0 rgba(0, 0, 0, 0.4)',
    base: '0 1px 3px 0 rgba(0, 0, 0, 0.5), 0 1px 2px -1px rgba(0, 0, 0, 0.5)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.5), 0 2px 4px -2px rgba(0, 0, 0, 0.5)',
    lg: '0 10px 15px -3px rgba(0, 0, 0, 0.55), 0 4px 6px -4px rgba(0, 0, 0, 0.5)',
    xl: '0 20px 25px -5px rgba(0, 0, 0, 0.6), 0 8px 10px -6px rgba(0, 0, 0, 0.5)'
  }
};

export default darkTheme;
