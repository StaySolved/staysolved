// client/src/utils/menus.js
// Who may open a page, and what the menus list for a person. The pages, who may open each
// and where the menus list them are declared by each module on the server
// (server/modules/) and arrive with the plant's settings: usePlantSettings().pages.

import { hasPermission } from './permissions';

/** One of these permissions is enough; none asked means anyone signed in */
const holdsOne = (user, any) => !any.length || any.some(key => hasPermission(user, key));

/**
 * Whether this person may open a page: its module is on and they hold one of its permissions.
 * @param {object} user
 * @param {{module: string, any: string[]}} page - a page as the server declares it
 * @param {(moduleKey: string) => boolean} isModuleOn
 */
export const canOpenPage = (user, page, isModuleOn) => isModuleOn(page.module) && holdsOne(user, page.any);

/**
 * What the menus list for this person.
 * A menu with sections (operations, manage, setup) is a list of { section, entries }, in the
 * order the server gives its sections, without the empty ones. A menu without sections
 * (bar, user) is a list of entries. An entry is { to, label, page }.
 *
 * @param {object} args
 * @param {object[]} args.pages - usePlantSettings().pages
 * @param {Object<string, string[]>} args.menus - usePlantSettings().menus
 * @param {object} args.user
 * @param {(moduleKey: string) => boolean} args.isModuleOn
 * @returns {Object<string, object[]>}
 */
export const menusFor = ({ pages, menus, user, isModuleOn }) => {
  const shown = pages
    .filter(page => isModuleOn(page.module))
    .flatMap(page => page.menu
      .filter(entry => holdsOne(user, entry.any))
      .map(entry => ({ ...entry, page: page.page })));
  // As declared, unless an entry says where it goes among the others of its section
  const inOrder = entries => entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (a.entry.order - b.entry.order) || (a.index - b.index))
    .map(({ entry }) => ({ to: entry.to, label: entry.label, page: entry.page }));

  return Object.fromEntries(Object.entries(menus).map(([menu, sections]) => {
    const mine = shown.filter(entry => entry.in === menu);
    if (!sections.length) return [menu, inOrder(mine)];
    return [menu, sections
      .map(section => ({ section, entries: inOrder(mine.filter(entry => entry.section === section)) }))
      .filter(({ entries }) => entries.length)];
  }));
};

/**
 * Where a person starts after signing in: the board, or the first page the menus list for
 * them, or their profile.
 * @param {object} args - as for menusFor
 * @returns {string} an address of the app
 */
export const startPageFor = ({ pages, menus, user, isModuleOn }) => {
  // Where their role lands, where the plant said (Setup > Access Control) and they may open it
  const own = user?.startPage;
  const ownPage = own && pages.find(page => page.path === own);
  if (ownPage && canOpenPage(user, ownPage, isModuleOn)) return ownPage.path;
  const board = pages.find(page => page.path === '/dashboard');
  if (board && canOpenPage(user, board, isModuleOn)) return board.path;
  const mine = menusFor({ pages, menus, user, isModuleOn });
  const first = Object.values(mine)
    .flatMap(menu => menu.flatMap(item => item.entries || [item]))
    // (Help, a person's own notices and what waits for them are everyone's: none is where work starts)
    .find(entry => !['/help', '/notices', '/waiting'].includes(entry.to));
  return first ? first.to : '/profile';
};
