// services/lookService.js
// The plant's look: one accent colour, light or dark by
// default, and a logo. The app builds the accent's shades itself, in both themes
// (client/src/utils/accent.js); a colour that could not be read on the app's light or dark
// surfaces is refused here. On the board colour keeps meaning state: the accent is the
// colour of calls to action, never of a line's card.

const PlantSettings = require('../models/PlantSettings');
const plantSettingsService = require('./plantSettingsService');
const { APIError } = require('../utils/APIError');

// The surfaces the accent sits on: a card in the light theme and in the dark one
const SURFACES = ['#ffffff', '#171a22'];
// What an accent needs against each to be read as a button or an icon. The app's own
// orange is 2.89 against white (kept as it is on purpose), so the bar sits
// just under it: a plant's colour is not held to more than the app's own.
const MIN_CONTRAST = 2.8;
const MODES = ['system', 'light', 'dark'];

/** How bright a colour is to the eye, 0 to 1 (WCAG's relative luminance) */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(part => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast between two colours, 1 to 21 */
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Whether an accent can be read on both of the app's surfaces */
const readable = hex => SURFACES.every(surface => contrast(hex, surface) >= MIN_CONTRAST);

/** Save the look given: { accent?: '#rrggbb' | '', mode?: 'system' | 'light' | 'dark' } */
async function save(sent, userId) {
  const $set = { lastModifiedBy: userId };
  if (sent?.accent !== undefined) {
    const accent = typeof sent.accent === 'string' ? sent.accent.trim().toLowerCase() : '';
    if (accent && !/^#[0-9a-f]{6}$/.test(accent)) throw APIError.validation('A colour is written as # and six digits, such as #0a7d4f');
    if (accent && !readable(accent)) {
      throw APIError.validation('That colour could not be read on a light or a dark screen. Pick one that is neither very light nor very dark.', [{ field: 'accent', message: 'UNREADABLE' }]);
    }
    $set['look.accent'] = accent;
  }
  if (sent?.mode !== undefined) {
    if (!MODES.includes(sent.mode)) throw APIError.validation('Light, dark, or the same as the device');
    $set['look.mode'] = sent.mode;
  }
  if (sent?.logo !== undefined) $set['look.logo'] = sent.logo || '';
  await PlantSettings.findOneAndUpdate({ _singleton: true }, { $set }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
  plantSettingsService.clearCache();
  return (await plantSettingsService.getSettings()).look;
}

module.exports = { save, readable, contrast, MODES };
