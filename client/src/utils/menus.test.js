// client/src/utils/menus.test.js
// What the menus list for a person, from the pages the modules declare.

import { declaredMenus, declaredPages } from '../testUtils/declared';
import { canOpenPage, menusFor, startPageFor } from './menus';

const pages = declaredPages();
const menus = declaredMenus();
const person = (...permissions) => ({ id: 'u1', permissions });
const on = (...keys) => key => key === 'core' || keys.includes(key);
const labels = menu => menu.flatMap(item => (item.entries ? item.entries.map(e => e.label) : [item.label]));
const args = (user, isModuleOn) => ({ pages, menus, user, isModuleOn });

describe('the menus', () => {
  it('list what a person may open, section by section, and leave out the empty ones', () => {
    const operator = person('VIEW_DASHBOARD', 'VIEW_LINES');
    const mine = menusFor(args(operator, on('pm', 'quality')));
    expect(mine.operations.map(s => s.section)).toEqual(['dashboard']);
    expect(labels(mine.operations)).toEqual(['mainDashboard', 'wallDisplay', 'lineTimeline', 'actions', 'onCall']);
    expect(mine.manage).toEqual([]);
    expect(mine.setup).toEqual([]);
    expect(labels(mine.user)).toEqual(['myReports', 'waitingForMe', 'notices']);
    expect(labels(mine.bar)).toEqual(['help']);
  });

  it('leave out a module that is off, whatever the person holds', () => {
    // (PM is a kind of check: its pages open with the checks' permission while PM is on)
    const lead = person('VIEW_DASHBOARD', 'VIEW_CHECKS', 'VIEW_KAIZEN', 'CREATE_KAIZEN');
    expect(menusFor(args(lead, on('pm'))).operations.map(s => s.section)).toEqual(['dashboard', 'preventiveMaintenance']);
    expect(menusFor(args(lead, on('pm', 'kaizen'))).operations.map(s => s.section))
      .toEqual(['dashboard', 'preventiveMaintenance', 'continuousImprovement']);
    expect(menusFor(args(lead, on())).operations.map(s => s.section)).toEqual(['dashboard']);
  });

  it('show an entry anyone may use while its module is on', () => {
    const anyone = person();
    expect(labels(menusFor(args(anyone, on('safety'))).operations)).toEqual(['reportSafetyIncident']);
    expect(menusFor(args(anyone, on())).operations).toEqual([]);
  });

  it('let a menu entry ask for more than its page does', () => {
    // The assets page opens for anyone who sees lines; Setup lists it for those who manage them
    const reader = person('VIEW_LINES');
    expect(canOpenPage(reader, pages.find(p => p.path === '/assets'), on())).toBe(true);
    expect(labels(menusFor(args(reader, on())).setup)).not.toContain('assetsList');
    expect(labels(menusFor(args(person('VIEW_LINES', 'MANAGE_LINES'), on())).setup)).toContain('assetsList');
  });

  it('give an administrator everything that is on', () => {
    const admin = person('SUPER_ADMIN');
    const mine = menusFor(args(admin, on('pm', 'sixs')));
    expect(mine.setup.map(s => s.section)).toEqual(['assets', 'systemConfiguration', 'usersAccess', 'helpContent']);
    // (6S audits are checks: its two pages are under Operations)
    expect(labels(mine.operations.filter(s => s.section === 'workplaceOrganization'))).toEqual(['auditZones', '6sTrends']);
  });
});

describe('where a person starts', () => {
  it('is the page their role lands on, where the plant said so and they may open it', () => {
    const supervisor = { ...person('VIEW_DASHBOARD', 'VIEW_CHECKS'), startPage: '/checks' };
    expect(startPageFor(args(supervisor, on()))).toBe('/checks');
    // A page they may not open, or one that is no longer there: the usual place
    expect(startPageFor(args({ ...person('VIEW_DASHBOARD'), startPage: '/checks' }, on()))).toBe('/dashboard');
    expect(startPageFor(args({ ...person('VIEW_DASHBOARD'), startPage: '/gone' }, on()))).toBe('/dashboard');
  });

  it('is the board for whoever may open it', () => {
    expect(startPageFor(args(person('VIEW_DASHBOARD'), on()))).toBe('/dashboard');
  });

  it('is the first page the menus list for them otherwise, and their profile when there is none', () => {
    const reader = person('VIEW_KAIZEN');
    expect(startPageFor(args(reader, on('kaizen')))).toBe(menusFor(args(reader, on('kaizen'))).operations[0].entries[0].to);
    expect(startPageFor(args(reader, on()))).toBe('/profile');
    expect(startPageFor(args(person(), on()))).toBe('/profile');
  });
});
