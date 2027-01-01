// client/src/components/app/common/Views/ViewBar.test.js
// A page's views: opened the way the person left it, how they leave it kept, their own
// views by name, and a role's default for whoever manages roles.

import React from 'react';
import PropTypes from 'prop-types';
import { useLocation } from 'react-router-dom';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import { useViews } from '../../../../hooks';
import ViewBar from './ViewBar';

const PAGE = '/issue-analytics';
// A page that keeps its filters in its address, and says what they are
function Page({ user }) {
  const views = useViews(PAGE);
  const { search } = useLocation();
  return (
    <div>
      <ViewBar page={PAGE} views={views} user={user} />
      <p data-testid="address">{search}</p>
      <p data-testid="ready">{String(views.ready)}</p>
    </div>
  );
}

Page.propTypes = { user: PropTypes.object };

const jo = { id: 'u1', name: 'Jo Carter', permissions: ['VIEW_ANALYTICS'] };
const address = () => document.querySelector('[data-testid="address"]').textContent;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('a page\'s views', () => {
  it('opens the page the way the person left it; the first time, the way their role opens it', async () => {
    fakeServer({ 'GET /views': { named: [], last: 'range=90&shift=second', roleDefault: 'range=7' } });
    screen.show(<Page user={jo} />, { route: PAGE });
    await screen.settle();
    expect(address()).toBe('?range=90&shift=second');
    screen.close();

    screen = createScreen();
    fakeServer({ 'GET /views': { named: [], last: null, roleDefault: 'range=7' } });
    screen.show(<Page user={jo} />, { route: PAGE });
    await screen.settle();
    expect(address()).toBe('?range=7');
  });

  it('leaves a link that came with filters as it is, and a page left with nothing narrowed too', async () => {
    fakeServer({ 'GET /views': { named: [], last: 'range=90', roleDefault: null } });
    screen.show(<Page user={jo} />, { route: `${PAGE}?line=l3` });
    await screen.settle();
    expect(address()).toBe('?line=l3');
    screen.close();

    screen = createScreen();
    fakeServer({ 'GET /views': { named: [], last: '', roleDefault: 'range=7' } });
    screen.show(<Page user={jo} />, { route: PAGE });
    await screen.settle();
    expect(address()).toBe('');
  });

  it('keeps how the person leaves the page, a moment after the last change', async () => {
    const server = fakeServer({ 'GET /views': { named: [], last: null, roleDefault: null } });
    screen.show(<Page user={jo} />, { route: `${PAGE}?shift=third&range=30` });
    await screen.settle();
    await wait(900);
    await screen.settle();
    expect(server.sent('PUT', '/views/last').pop().body).toEqual({ page: PAGE, query: 'range=30&shift=third' });
  });

  it('a view is kept by name, picked again, and removed', async () => {
    const kept = { _id: 'v1', name: 'Nights', query: 'range=30&shift=third' };
    const server = fakeServer({
      'GET /views': { named: [{ _id: 'v0', name: 'Three months', query: 'range=90' }], last: null, roleDefault: null },
      'POST /views': kept,
      'DELETE /views/:id': null
    });
    screen.show(<Page user={jo} />, { route: `${PAGE}?range=30&shift=third` });
    await screen.settle();
    // (someone who does not manage roles is not offered a role's default)
    expect(screen.button('Open it this way for a role')).toBeFalsy();
    screen.click(screen.button('Save this view'));
    screen.type(screen.field('Name this view'), 'Nights');
    screen.click(screen.button('Keep it'));
    await screen.settle();
    expect(server.sent('POST', '/views')[0].body).toEqual({ page: PAGE, name: 'Nights', query: 'range=30&shift=third' });
    // The view the page is on is the one picked, and can be removed
    expect(screen.field('My views').value).toBe('v1');
    screen.type(screen.field('My views'), 'v0');
    await screen.settle();
    expect(address()).toBe('?range=90');
    expect(screen.field('My views').value).toBe('v0');
    screen.click(screen.button('Remove this view'));
    await screen.settle();
    expect(server.sent('DELETE', '/views/v0')).toHaveLength(1);
    expect([...screen.field('My views').options].map(option => option.textContent)).toEqual(['My views', 'Nights']);
  });

  it('whoever manages roles says a role opens the page this way', async () => {
    const server = fakeServer({
      'GET /views': { named: [], last: null, roleDefault: null },
      'GET /rbac/roles-for-hierarchy': { roles: [{ _id: 'r1', name: 'Technician' }, { _id: 'r2', name: 'Supervisor' }] },
      'PUT /views/roles': { page: PAGE, role: 'r2', query: 'range=7' }
    });
    screen.show(<Page user={{ ...jo, permissions: ['VIEW_ANALYTICS', 'MANAGE_ROLES'] }} />, { route: `${PAGE}?range=7` });
    await screen.settle();
    screen.click(screen.button('Open it this way for a role'));
    await screen.settle();
    screen.type(screen.field('Open it this way for a role'), 'r2');
    await screen.settle();
    expect(server.sent('PUT', '/views/roles')[0].body).toEqual({ page: PAGE, role: 'r2', query: 'range=7' });
    expect(screen.text()).toContain('That role opens the page this way now');
  });

  it('keeps nothing on the demo site, where visitors share the same few sign-ins', async () => {
    const server = fakeServer({ 'GET /views': { named: [], last: 'range=90', roleDefault: null } });
    screen.show(<Page user={jo} />, { route: PAGE, plant: { demoMode: true, demoLocked: true } });
    await screen.settle();
    await wait(900);
    expect(document.querySelector('[data-testid="view-bar"]')).toBeNull();
    expect(address()).toBe('');
    expect(server.sent('GET', '/views')).toHaveLength(0);
    expect(server.sent('PUT', '/views/last')).toHaveLength(0);
  });

  it('keeps views on a meeting copy of the demo, which one person drives', async () => {
    const server = fakeServer({ 'GET /views': { named: [], last: null, roleDefault: null } });
    screen.show(<Page user={jo} />, { route: PAGE, plant: { demoMode: true, demoLocked: false } });
    await screen.settle();
    expect(document.querySelector('[data-testid="view-bar"]')).not.toBeNull();
    expect(server.sent('GET', '/views')).toHaveLength(1);
  });

  it('a view of one\'s own can be sent to its owner every day or every week, at an hour', async () => {
    const view = { _id: 'v1', name: 'The week', query: 'days=7', send: { every: null, weekday: 1, hour: 7 } };
    const server = fakeServer({
      'GET /views': { named: [view], last: null, roleDefault: null },
      'PUT /views/:id/schedule': request => ({ ...view, send: { weekday: 1, hour: 7, ...request.body } })
    });
    screen.show(<Page user={jo} />, { route: `${PAGE}?days=7` });
    await screen.settle();
    expect(screen.field('Send it to me').value).toBe('');
    // (no hour to pick while it is not sent)
    expect(document.querySelector('select[aria-label="At what time"]')).toBeNull();
    screen.type(screen.field('Send it to me'), 'week:1');
    await screen.settle();
    expect(server.sent('PUT', '/views/v1/schedule')[0].body).toEqual({ every: 'week', weekday: 1, hour: 7 });
    expect(screen.field('Send it to me').value).toBe('week:1');
    screen.type(screen.field('At what time'), '14');
    await screen.settle();
    expect(server.sent('PUT', '/views/v1/schedule')[1].body).toEqual({ every: 'week', weekday: 1, hour: 14 });
  });
});
