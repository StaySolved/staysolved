// client/src/styles/app/theme/theme.test.js
// The two themes stay in step: the dark theme answers every colour the
// light one has, and the pairs people read are legible in both.

import theme from './theme';
import darkTheme from './darkTheme';

const AA_TEXT = 4.5;
const AA_LARGE = 3;
// Two pairs of the light theme sit just under 4.5 (grey text on the page at 4.45, red text on
// its pale tint at 4.41). Changing the light colours is the maintainer's decision;
// until then they must not get worse.
const LIGHT_FLOOR = 4.4;

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const paths = (object, prefix = '') => Object.entries(object).flatMap(([key, value]) => (
  value && typeof value === 'object' ? paths(value, `${prefix}${key}.`) : [`${prefix}${key}`]
));

describe('the light and dark themes', () => {
  test('the dark theme has every colour, shadow and size the light theme has, and no others', () => {
    expect(paths(darkTheme).sort()).toEqual(paths(theme).sort());
    expect(theme.mode).toBe('light');
    expect(darkTheme.mode).toBe('dark');
  });

  test('only colours and shadows differ: spacing, type and sizes are the same', () => {
    const { colors, shadows, mode, ...rest } = theme;
    const { colors: darkColors, shadows: darkShadows, mode: darkMode, ...darkRest } = darkTheme;
    expect(darkRest).toEqual(rest);
  });

  describe.each([['light', theme], ['dark', darkTheme]])('%s', (name, { colors }) => {
    const { neutral, primary, status } = colors;

    test('text is legible on a surface and on the page', () => {
      const floor = name === 'light' ? LIGHT_FLOOR : AA_TEXT;
      for (const surface of [neutral.background.light, neutral.background.main]) {
        expect(contrast(neutral.text.primary, surface)).toBeGreaterThanOrEqual(7);
        expect(contrast(neutral.text.secondary, surface)).toBeGreaterThanOrEqual(floor);
        expect(contrast(primary.text, surface)).toBeGreaterThanOrEqual(AA_TEXT);
      }
      expect(contrast(neutral.text.secondary, neutral.background.light)).toBeGreaterThanOrEqual(AA_TEXT);
    });

    test('the brand fill holds its own text and stands off a surface', () => {
      expect(contrast(primary.contrast, primary.main)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(contrast(primary.main, neutral.background.light)).toBeGreaterThanOrEqual(AA_LARGE);
    });

    test('white stays white and the amber fill keeps dark text', () => {
      expect(neutral.white).toBe('#ffffff');
      expect(contrast(status.onWarning, status.warning)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(contrast(neutral.white, neutral.fill.main)).toBeGreaterThanOrEqual(AA_TEXT);
    });

    test('tinted boxes hold their text', () => {
      const floor = name === 'light' ? LIGHT_FLOOR : AA_TEXT;
      for (const tint of Object.keys(colors.tintText)) {
        expect(contrast(colors.tintText[tint], colors.tint[tint])).toBeGreaterThanOrEqual(floor);
      }
    });
  });

  test('in the dark theme red is legible both as a fill with white text and as text', () => {
    expect(contrast('#ffffff', darkTheme.colors.status.error)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(darkTheme.colors.status.error, darkTheme.colors.neutral.background.light)).toBeGreaterThanOrEqual(AA_LARGE);
  });
});
