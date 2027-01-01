// client/src/utils/accent.test.js
// The plant's accent colour: its shades, the text that sits on it, and the theme with it.

import { accentShades, contrast, withAccent } from './accent';
import { theme, darkTheme } from '../styles/app/theme';

describe('the plant\'s accent colour', () => {
  it('builds a lighter and a darker shade, and picks the text that reads on it', () => {
    expect(accentShades('#0a7d4f')).toEqual({ main: '#0a7d4f', light: '#3b9772', dark: '#08643f', contrast: '#ffffff' });
    // A light accent takes dark text
    expect(accentShades('#7fd1ae').contrast).toBe('#212529');
    // The app's own orange keeps its white text, as it always had
    expect(accentShades('#ff6900').contrast).toBe('#ffffff');
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 0);
  });

  it('goes where the theme keeps its colour for calls to action, in both themes, and nowhere else', () => {
    for (const base of [theme, darkTheme]) {
      const themed = withAccent(base, '#0A7D4F');
      expect(themed.colors.secondary.main).toBe('#0a7d4f');
      // The app's own mark keeps the app's own colour
      expect(themed.colors.brand).toBe(base.colors.secondary);
      expect(themed.colors.primary).toBe(base.colors.primary);
      expect(themed.colors.status).toBe(base.colors.status);
      expect(themed.spacing).toBe(base.spacing);
    }
  });

  it('leaves the theme as it is where the plant has no colour, or what it holds is not one', () => {
    expect(withAccent(theme, '')).toBe(theme);
    expect(withAccent(theme, undefined)).toBe(theme);
    expect(withAccent(theme, 'green')).toBe(theme);
  });
});
