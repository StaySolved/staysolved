// client/src/pages.test.js
// Every page a module declares (server/modules/) has a screen here, and no screen is left
// that no module declares: a declared page without one would be an address that shows nothing.

import PAGES from './pages';
import { declaredPages } from './testUtils/declared';

describe('the page map', () => {
  it('has a screen for every page the modules declare', () => {
    const missing = declaredPages().filter(page => !PAGES[page.page]).map(page => `${page.path} (${page.page})`);
    expect(missing).toEqual([]);
  });

  it('has no screen that no module declares', () => {
    const declared = new Set(declaredPages().map(page => page.page));
    expect(Object.keys(PAGES).filter(name => !declared.has(name))).toEqual([]);
  });
});
