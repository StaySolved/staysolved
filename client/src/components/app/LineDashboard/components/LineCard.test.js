// client/src/components/app/LineDashboard/components/LineCard.test.js
// A line's card on the board: what it says for each state of the line, and where a tap leads.

import React from 'react';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import LineCard from './LineCard';

const minutesAgo = n => new Date(Date.now() - n * 60000).toISOString();
const quiet = { _id: 'm1', name: 'Line 1', openIssuesCount: 0, inProgressIssuesCount: 0, longTermIssuesCount: 0 };
const busy = {
  ...quiet,
  openIssuesCount: 1,
  inProgressIssuesCount: 2,
  longTermIssuesCount: 1,
  temporaryFixCount: 2,
  openIssues: [{ _id: 'i1', description: 'Product jam', additionalComments: 'At the infeed', createdAt: minutesAgo(12), status: 'open' }],
  inProgressIssues: [
    { _id: 'i2', description: 'Conveyor stopped', createdAt: minutesAgo(70), inProgressAt: minutesAgo(60), status: 'in_progress', waitingForParts: true },
    { _id: 'i3', description: 'Seal leak', createdAt: minutesAgo(40), inProgressAt: minutesAgo(30), status: 'in_progress',
      isQualityRelated: true, qualityHold: { holdInfoCompleted: false } }
  ],
  longTermIssues: [{ _id: 'i4', description: 'Oven belt tracking off', status: 'long_term_action', createdAt: minutesAgo(5000),
    deferral: { action: { what: 'New belt at the next shutdown', due: { date: '2099-01-01' }, state: 'open' }, deferredAt: minutesAgo(4000) } }]
};

let screen;
let onClick;

beforeEach(() => {
  // The plant's kinds of wait, which the card names a wait by
  fakeServer({ 'GET /lists': { lists: [{ key: 'wait_kinds', name: 'Kinds of wait', entries: [{ key: 'parts', name: 'Parts', isActive: true }, { key: 'cooling', name: 'Cooling down', isActive: true }] }] } });
  screen = createScreen();
  onClick = vi.fn();
});

afterEach(() => screen.close());

const show = (line, props = {}) => screen.show(<LineCard line={line} onClick={onClick} user={{ id: 'u1', permissions: [] }} {...props} />);
const rowOf = problem => screen.byText(problem).parentElement;

describe('a line\'s card on the board', () => {
  it('with nothing wrong, names the line and offers to report a problem', () => {
    show(quiet);
    expect(screen.text()).toBe('Line 1 Report a problem');
    screen.click(screen.button('Report a problem on Line 1'));
    expect(onClick).toHaveBeenCalledWith(quiet);
  });

  it('lists what is reported, what someone is on and what is set aside', () => {
    show(busy);
    expect(rowOf('Product jam').textContent).toContain('At the infeed');
    expect(rowOf('Product jam').textContent).toContain('Reported: 12 min ago');
    expect(rowOf('Seal leak').textContent).toContain('Started: 30 min ago');
    expect(rowOf('Oven belt tracking off').textContent).toContain('New belt at the next shutdown');
  });

  it('says which issue is waiting and for what, and only that one', async () => {
    show(busy);
    await screen.settle();
    expect(rowOf('Conveyor stopped').textContent).toContain('Waiting: Parts');
    expect(rowOf('Seal leak').textContent).not.toContain('Waiting');
  });

  it('says what a wait is for and when it is expected, and when it is late', async () => {
    const at = minutes => new Date(Date.now() + minutes * 60000).toISOString();
    const waiting = issue => ({ ...busy, inProgressIssues: busy.inProgressIssues.map(one => (one.description === 'Conveyor stopped' ? { ...one, ...issue } : one)) });
    show(waiting({ waitKind: 'cooling', waitExpectedAt: at(40) }));
    await screen.settle();
    expect(rowOf('Conveyor stopped').textContent).toContain('Waiting: Cooling down (expected');
    show(waiting({ waitKind: 'cooling', waitExpectedAt: at(-10) }));
    await screen.settle();
    expect(rowOf('Conveyor stopped').textContent).toMatch(/Waiting: Cooling down \(expected .*, late\)/);
  });

  it('says what the line is making where the plant has said, and nothing where it has not', () => {
    show(quiet);
    expect(document.querySelector('[data-testid="line-making"]')).toBeNull();
    show({ ...quiet, run: { number: 'WO-881', products: [{ name: 'Oat Cookie' }] } });
    expect(document.querySelector('[data-testid="line-making"]').textContent).toBe('Making: Oat Cookie · WO-881');
    // A trial run is said as one
    show({ ...quiet, run: { number: 'TRY-1', products: [], trial: true } });
    expect(document.querySelector('[data-testid="line-making"]').textContent).toBe('Trial run: TRY-1');
  });

  it('says a changeover is in progress and what it goes to, and nothing while there is none', () => {
    show(quiet);
    expect(document.querySelector('[data-testid="line-changeover"]')).toBeNull();
    show({ ...quiet, activeChangeover: { changeoverId: 'CHG-1', toTooling: 'Die B', toToolings: [{ tooling: 't2', name: 'Die B' }] } });
    expect(document.querySelector('[data-testid="line-changeover"]').textContent).toBe('Changeover in progress → Die B');
    // One that names no tooling is said by its kind
    show({ ...quiet, activeChangeover: { changeoverId: 'CHG-2', toTooling: '', toToolings: [], kind: { name: 'Cleaning' } } });
    expect(document.querySelector('[data-testid="line-changeover"]').textContent).toBe('Cleaning in progress');
  });

  it('counts the temporary fixes in place, and says nothing when there are none', () => {
    show(busy);
    expect(screen.text()).toContain('2 temporary fixes in place');
    show({ ...busy, temporaryFixCount: 1 });
    expect(screen.text()).toContain('1 temporary fix in place');
    show({ ...busy, temporaryFixCount: 0 });
    expect(screen.text()).not.toContain('temporary fix');
  });

  it('reads the quality mark out in words', () => {
    show(busy);
    expect(rowOf('Seal leak').textContent).toContain('Quality issue - needs follow-up');
    expect(rowOf('Product jam').textContent).not.toContain('Quality issue');
  });

  it('opens the window at the issue that was tapped, and at the line for a tap on its name', () => {
    show(busy);
    screen.click(rowOf('Conveyor stopped'));
    expect(onClick).toHaveBeenLastCalledWith(busy, 'i2');
    screen.click(screen.byText('Line 1'));
    expect(onClick).toHaveBeenLastCalledWith(busy);
  });

  it('on the wall display shows the problems and no buttons to report or set up', () => {
    show(busy, { displayMode: 'wall', onDocsToggle: vi.fn() });
    expect(screen.text()).toContain('Product jam');
    expect(screen.button('Report a problem on Line 1')).toBeUndefined();
    expect([...screen.container.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Line 1']);
  });
  it('a call that is not a problem says its kind; an urgent one and who it asks for are said after the time', () => {
    show({
      ...quiet, openIssuesCount: 2,
      openIssues: [
        { _id: 'c1', description: 'Waiting for material', isProblem: false, kind: { name: 'Waiting for material', names: { es: 'Espera de material' }, icon: 'package' }, createdAt: minutesAgo(3), status: 'open' },
        { _id: 'c2', description: 'No power', isProblem: true, urgent: true, asksFor: { trade: 'Electrician' }, createdAt: minutesAgo(1), status: 'open' }
      ]
    });
    expect(rowOf('Waiting for material').querySelector('svg')).not.toBeNull();
    expect(rowOf('Waiting for material').textContent).not.toContain('Urgent');
    expect(rowOf('No power').textContent).toContain(' · Urgent · asks for Electrician');
  });

  it('says what product from the line is on hold, and to keep it aside, until it is dispositioned', async () => {
    show({ ...busy, holdsOpen: [{ what: 'Oat Cookie', since: 'since 14:00' }] });
    await screen.settle();
    expect(document.querySelector('[data-hold-open]').textContent).toBe('On hold: Oat Cookie, since 14:00. Keep it aside until quality says what happens to it.');
    show(busy);
    await screen.settle();
    expect(document.querySelector('[data-hold-open]')).toBeNull();
  });
});

