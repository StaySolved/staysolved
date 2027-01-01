// client/src/utils/accent.js
// The plant's accent colour (the server's services/lookService.js): the app builds the
// shades it needs from the one colour the plant picked, the same way in both themes, and
// puts them where the theme keeps its colour for calls to action (colors.secondary).

const channels = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
const toHex = parts => `#${parts.map(part => Math.round(Math.min(255, Math.max(0, part))).toString(16).padStart(2, '0')).join('')}`;
/** A colour moved toward white (amount above 0) or toward black (below 0) */
const shade = (hex, amount) => toHex(channels(hex).map(part => (amount > 0 ? part + (255 - part) * amount : part * (1 + amount))));

/** How bright a colour is to the eye, 0 to 1 (WCAG's relative luminance) */
const luminance = hex => channels(hex).map(part => part / 255)
  .map(part => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
  .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);

/** The contrast between two colours, 1 to 21 */
export const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

const WHITE = '#ffffff';
const DARK_TEXT = '#212529';

/**
 * The shades of an accent: { main, light, dark, contrast } (hover is lighter, pressed is
 * darker, and the text on it is white where white reads at least as well as the app's own
 * white on orange, else dark).
 */
export const accentShades = hex => ({
  main: hex,
  light: shade(hex, 0.2),
  dark: shade(hex, -0.2),
  contrast: contrast(WHITE, hex) >= 2.8 ? WHITE : DARK_TEXT
});

/** A theme with the plant's accent in place of the app's own; the theme itself where the plant has none */
export const withAccent = (theme, accent) => (/^#[0-9a-f]{6}$/i.test(accent || '')
  // (the app's own mark keeps the app's own colour: it stays at colors.brand)
  ? { ...theme, colors: { ...theme.colors, brand: theme.colors.brand || theme.colors.secondary, secondary: { ...theme.colors.secondary, ...accentShades(accent.toLowerCase()) } } }
  : theme);
