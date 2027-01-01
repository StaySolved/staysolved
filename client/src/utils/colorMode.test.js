// client/src/utils/colorMode.test.js
// The light or dark choice of a browser.

const STORAGE_KEY = 'staysolved.colorMode';

/** Loads the module afresh with the device set to light or dark */
async function load({ deviceDark = false, stored } = {}) {
  vi.resetModules();
  window.localStorage.clear();
  if (stored) window.localStorage.setItem(STORAGE_KEY, stored);
  const listeners = [];
  const query = { matches: deviceDark, addEventListener: (event, listener) => listeners.push(listener) };
  window.matchMedia = vi.fn(() => query);
  const colorMode = await import('./colorMode');
  return { colorMode, deviceChanges: (dark) => { query.matches = dark; listeners.forEach(listener => listener()); } };
}

describe('light or dark', () => {
  test('follows the device until someone chooses', async () => {
    expect((await load({ deviceDark: false })).colorMode.getResolvedColorMode()).toBe('light');
    const { colorMode } = await load({ deviceDark: true });
    expect(colorMode.getColorMode()).toBe('system');
    expect(colorMode.getResolvedColorMode()).toBe('dark');
  });

  test('a choice wins over the device, is kept in this browser and tells who is listening', async () => {
    const { colorMode } = await load({ deviceDark: true });
    const heard = vi.fn();
    colorMode.subscribeColorMode(heard);
    colorMode.setColorMode('light');
    expect(colorMode.getResolvedColorMode()).toBe('light');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('light');
    expect(heard).toHaveBeenCalledTimes(1);
    expect((await load({ deviceDark: true, stored: 'light' })).colorMode.getResolvedColorMode()).toBe('light');
  });

  test('the device switching is noticed while following it', async () => {
    const { colorMode, deviceChanges } = await load({ deviceDark: false });
    const heard = vi.fn();
    colorMode.subscribeColorMode(heard);
    deviceChanges(true);
    expect(heard).toHaveBeenCalled();
    expect(colorMode.getResolvedColorMode()).toBe('dark');
  });

  test('something that is not a mode is ignored, and paper is always light', async () => {
    const { colorMode } = await load({ stored: 'purple' });
    expect(colorMode.getColorMode()).toBe('system');
    colorMode.setColorMode('neon');
    expect(colorMode.getColorMode()).toBe('system');
    colorMode.setColorMode('dark');
    window.dispatchEvent(new Event('beforeprint'));
    expect(colorMode.getResolvedColorMode()).toBe('light');
    window.dispatchEvent(new Event('afterprint'));
    expect(colorMode.getResolvedColorMode()).toBe('dark');
  });

  test('where nobody has chosen on this browser, the plant\'s own default stands; a choice still wins', async () => {
    const { colorMode } = await load({ deviceDark: false });
    const heard = vi.fn();
    colorMode.subscribeColorMode(heard);
    colorMode.setPlantDefaultMode('dark');
    expect(colorMode.getColorMode()).toBe('dark');
    expect(colorMode.getResolvedColorMode()).toBe('dark');
    expect(heard).toHaveBeenCalledTimes(1);
    // Not one of the three: left as it was
    colorMode.setPlantDefaultMode('sepia');
    expect(colorMode.getColorMode()).toBe('dark');
    // The person picks light on this screen: that wins, and the plant changing its mind does not move it
    colorMode.setColorMode('light');
    colorMode.setPlantDefaultMode('system');
    expect(colorMode.getColorMode()).toBe('light');
    // A browser that had chosen keeps its choice whatever the plant's default
    const again = (await load({ deviceDark: false, stored: 'light' })).colorMode;
    again.setPlantDefaultMode('dark');
    expect(again.getResolvedColorMode()).toBe('light');
  });
});
