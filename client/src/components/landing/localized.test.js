// client/src/components/landing/localized.test.js
// localized() must give the same objects on every read until the language changes: the demo
// tour compares its stops by identity, and new objects on each read re-ran its effects in a
// loop and kept stop 3 from opening its page.

const mockListeners = {};
const mockWords = { en: { title: 'Hello', items: [{ label: 'One' }] }, es: { title: 'Hola', items: [{ label: 'Uno' }] } };

vi.mock('../../i18n', () => {
  const i18n = {
    language: 'en',
    t: () => mockWords[i18n.language],
    on: (event, fn) => { mockListeners[event] = fn; },
    store: { on: () => {} }
  };
  return { __esModule: true, default: i18n };
});

const { default: i18n } = await import('../../i18n');
const { localized } = await import('./localized');

describe('localized', () => {
  test('two reads give the same objects', () => {
    const page = localized('page', { items: [{ href: '/a' }] });
    expect(page.items).toBe(page.items);
    expect(page.items[0]).toBe(page.items[0]);
    expect(page.items[0]).toEqual({ label: 'One', href: '/a' });
  });

  test('a language change gives the new words', () => {
    const page = localized('page', { items: [{ href: '/a' }] });
    const before = page.items[0];
    i18n.language = 'es';
    mockListeners.languageChanged();
    expect(page.title).toBe('Hola');
    expect(page.items[0]).toEqual({ label: 'Uno', href: '/a' });
    expect(page.items[0]).not.toBe(before);
  });
});
