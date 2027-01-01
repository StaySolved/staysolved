// client/src/components/app/LineDetailsModal/LineWindow.test.js
// The line's window, as a person uses it: report a problem, start on it, fix it. The
// window's own hooks and the API client run as they are; only the server is stood in for.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import LineDetailsModal from './index';

const line = { _id: 'm1', name: 'Line 1' };
// A technician, with what a technician's role holds, plus a supervisor's say over other
// people's reports (he defers an issue he has written no note on)
const luis = {
  id: 'u2', name: 'Luis Ortega',
  permissions: ['VIEW_LINES', 'WORK_ON_ISSUES', 'RESOLVE_ISSUES', 'DEFER_ISSUES', 'CANCEL_OWN_REPORTS', 'MAKE_FIXES_PERMANENT', 'EDIT_REPORTS']
};
// An operator: reports, adds notes, changes their own report
const ben = { id: 'u1', name: 'Ben Ito', permissions: ['VIEW_LINES', 'CANCEL_OWN_REPORTS'] };
const minutesAgo = n => new Date(Date.now() - n * 60000).toISOString();
const jam = {
  _id: 'i1', description: 'Product jam', status: 'open', createdAt: minutesAgo(10), createdBy: { _id: 'u1', name: 'Ben Ito' },
  line: 'm1', workNotes: [], recurrences: []
};
const lists = {
  'GET /problems': { problems: [{ _id: 'p1', problemName: 'Product jam', isActive: true }, { _id: 'p2', problemName: 'Seal leak', isActive: true }, { _id: 'p3', problemName: 'Underweight pack', isActive: true, isQualityRelated: true }] },
  'GET /resolution/root-causes': { rootCauses: [{ _id: 'r1', key: 'worn_guide', label: 'Worn infeed guide', isActive: true }, { _id: 'r2', key: 'sensor_dirty', label: 'Dirty sensor', isActive: true }] },
  // The plant's kinds of wait
  'GET /lists': { lists: [{ key: 'wait_kinds', name: 'Kinds of wait', entries: [{ key: 'parts', name: 'Parts', isActive: true }, { key: 'cooling', name: 'Cooling down', isActive: true }] }] },
  'GET /resolution/actions-taken': { actionsTaken: [{ _id: 'a1', key: 'adjusted_guide', label: 'Adjusted the guide', isActive: true }] }
};
const counts = [{ problem: 'Product jam', count: 9 }, { problem: 'Seal leak', count: 2 }];

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

/** Open the window on Line 1 with these issues; `routes` are the server's other answers */
async function open(issues, routes = {}, user = luis, plant = {}) {
  const server = fakeServer({ ...lists, 'GET /lines/:id/issues': { issues, problemCounts: counts }, ...routes });
  screen.show(<LineDetailsModal line={line} onClose={() => {}} user={user} />, { plant });
  await screen.settle();
  await screen.settle();
  return server;
}
const option = words => [...document.querySelectorAll('[role=option]')].find(o => o.textContent.trim() === words);
/** Pick from one of the resolve form's lists */
async function pick(fieldId, words) {
  const field = document.getElementById(fieldId);
  screen.click(field);
  field.focus();
  await screen.settle();
  screen.click(option(words));
}

describe('the line\'s window', () => {
  // Each thing a person does with an issue is its own permission: a person sees the buttons
  // their role lets them use
  it('an operator reports and reads, and is offered none of the fixing', async () => {
    // One reported and one that someone is on: neither offers him a button to work it
    await open([jam, { ...jam, _id: 'i2', description: 'Seal leak', status: 'in_progress', createdBy: { _id: 'u7', name: 'Ivy Chen' } }], {}, ben);
    // The problems to report are offered as to anyone
    expect(screen.button('Seal leak')).toBeTruthy();
    for (const words of ['I\'m on it', 'Resolve', 'Defer to Long-Term', 'Wait for something', 'Fix Applied, Monitor']) {
      expect(screen.button(words)).toBeUndefined();
    }
    // Their own report is theirs to change
    expect(document.querySelectorAll('button[title="Edit issue"]')).toHaveLength(1);
  });

  it('an issue says what it belongs to where someone said it is not the line\'s own', async () => {
    await open([{ ...jam, belongsTo: { kind: 'station', item: 's1', name: 'Wrapper' } }]);
    expect(document.querySelector('[data-testid="issue-belongs-to"]').textContent).toBe('Belongs to: Wrapper');
    screen.close();
    screen = createScreen();
    await open([jam]);
    expect(document.querySelector('[data-testid="issue-belongs-to"]')).toBeNull();
  });

  it('with nothing wrong says so, and waits for a problem before it sends', async () => {
    await open([]);
    expect(screen.text()).toContain('No active issues');
    expect(screen.button('Submit Problem').disabled).toBe(true);
  });

  it('reports a problem in two taps: its tile, then Submit', async () => {
    const leak = { ...jam, _id: 'i2', description: 'Seal leak', createdAt: minutesAgo(0), createdBy: { _id: 'u2', name: 'Luis Ortega' } };
    const server = await open([], { 'POST /lines/:id/issues': leak });
    screen.click(screen.button('Seal leak'));
    screen.click(screen.button('Submit Problem'));
    await screen.settle();

    expect(server.sent('POST', '/lines/m1/issues').map(c => c.body)).toEqual([{ description: 'Seal leak', problemId: 'p2', additionalComments: '', answers: '{}', fillSeconds: expect.any(String) }]);
    expect(screen.text()).toContain('Sent: Seal leak on Line 1');
    expect(screen.text()).not.toContain('No active issues');
  });

  it('holds a report on this device when the server cannot be reached, as the person\'s, and says so', async () => {
    await open([], { 'POST /lines/:id/issues': () => { throw new Error('Network Error'); } });
    screen.click(screen.button('Seal leak'));
    screen.click(screen.button('Submit Problem'));
    await screen.settle();
    // Said as a warning, not as sent
    expect(document.querySelector('[data-testid="report-held"]').textContent).toContain('Not sent: the server could not be reached.');
    const held = JSON.parse(window.localStorage.getItem('staysolved.outbox'));
    expect(held).toEqual([expect.objectContaining({ by: 'u2', kind: 'report', form: true, method: 'post', url: '/lines/m1/issues', title: 'Line 1: Seal leak', state: 'waiting', body: expect.objectContaining({ description: 'Seal leak', problemId: 'p2' }) })]);
    // The first try carried the same key, so the server can take a second for it
    window.localStorage.clear();
  });

  it('adds a note to the line with no problem behind it', async () => {
    const server = await open([], { 'POST /thing-notes': { _id: 'n1', words: 'Contractor checked the fan' } }, ben);
    screen.click(screen.button('Add a note to this line'));
    screen.type(screen.field('The note (no problem to report)'), ' Contractor checked the fan ');
    screen.click(screen.button('Add the note'));
    await screen.settle();
    expect(server.sent('POST', '/thing-notes')[0].body).toEqual({ thing: 'm1', words: 'Contractor checked the fan' });
    expect(screen.text()).toContain('Note added. It is on the line\'s timeline.');
    expect(screen.button('Add the note')).toBeUndefined();
  });

  it('the report form follows the plant\'s set-up: details needed, no photo button, the plant\'s own field asked and sent', async () => {
    const server = await open([], {
      'GET /forms': { forms: [{
        key: 'issue_report',
        builtIn: [{ key: 'comments', hidden: false, required: true }, { key: 'photo', hidden: true, required: false }],
        fields: [{ key: 'lot', name: 'Lot number', type: 'text', required: true, order: 0 }]
      }] },
      'POST /lines/:id/issues': { ...jam, _id: 'i2', description: 'Seal leak' }
    });
    screen.click(screen.button('Seal leak'));
    await screen.settle();
    expect(screen.text()).toContain('Details *');
    expect(screen.text()).not.toContain('Additional Comments (optional)');
    expect(screen.button('Add Photo')).toBeUndefined();
    screen.type(screen.field('Lot number'), 'L-204');
    screen.click(screen.button('Submit Problem'));
    await screen.settle();
    expect(JSON.parse(server.sent('POST', '/lines/m1/issues')[0].body.answers)).toEqual({ lot: 'L-204' });
  });

  it('an issue shows what its report answered to the plant\'s own fields', async () => {
    await open([{ ...jam, answers: [{ field: 'lot', name: 'Lot number', type: 'text', value: 'L-204' }] }]);
    expect(document.querySelector('[data-testid="answer-list"]').textContent).toBe('Lot numberL-204');
  });

  describe('the other kinds of call', () => {
    const material = { _id: 'k2', name: 'Waiting for material', icon: 'package', asksFix: false, countedOnly: false, builtIn: null };
    const kinds = { kinds: [{ _id: 'k1', name: 'Problem', icon: 'alert-triangle', asksFix: true, builtIn: 'problem' }, material, { _id: 'k3', name: 'Need help', icon: 'hand', builtIn: null, switchedOffAt: '2026-11-01T00:00:00.000Z' }] };
    const call = { ...jam, _id: 'c1', description: 'Waiting for material', isProblem: false, kind: { id: 'k2', name: 'Waiting for material', icon: 'package', asksFix: false }, createdBy: { _id: 'u9', name: 'Ana Ruiz' } };

    it('are offered on the report form beside the problems, and sent by their kind', async () => {
      const server = await open([], { 'GET /call-kinds': kinds, 'POST /lines/:id/issues': call });
      const offered = [...document.querySelectorAll('[data-testid="call-kinds"] button')].map(button => button.textContent.trim());
      // Not the problem kind (the tiles above are its problems), not one that is switched off
      expect(offered).toEqual(['Something else', 'Waiting for material']);
      screen.click(screen.button('Waiting for material'));
      screen.click(screen.button('Submit Problem'));
      await screen.settle();
      const sent = server.sent('POST', '/lines/m1/issues')[0].body;
      expect(sent).toMatchObject({ kindId: 'k2', description: 'Waiting for material' });
      expect(sent.problemId).toBeUndefined();
    });

    it('"Something else" is sent in the person\'s own words, and the card says it is not in the list yet', async () => {
      const mine = { ...jam, _id: 'u1x', description: 'Grease on the belt', unlisted: { words: 'Grease on the belt', at: minutesAgo(0) }, problem: undefined };
      const server = await open([], { 'POST /lines/:id/issues': mine });
      screen.click(screen.button('Something else'));
      screen.click(screen.button('Submit Problem'));
      await screen.settle();
      // Words or a photo are needed
      expect(server.sent('POST', '/lines/m1/issues')).toHaveLength(0);
      expect(screen.text()).toContain('Say what it is in a few words, or add a photo.');
      screen.type(screen.field('What is it, in your own words?'), 'Grease on the belt');
      screen.click(screen.button('Submit Problem'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues')[0].body).toMatchObject({ somethingElse: 'true', words: 'Grease on the belt' });
      expect(document.querySelector('[data-issue-id="u1x"]').textContent).toContain('Not in the problem list yet');
    });

    it('a call says its kind, and is closed with one tap by whoever works on issues', async () => {
      const server = await open([call], { 'POST /lines/:id/issues/:issue/close': { ...call, status: 'resolved', resolvedAt: minutesAgo(0), resolvedBy: [{ _id: 'u2', name: 'Luis Ortega' }], resolution: { actionsTaken: [] } } });
      const card = document.querySelector('[data-issue-id="c1"]');
      expect(card.textContent).toContain('Waiting for material');
      expect([...card.querySelectorAll('button')].map(button => button.textContent.trim())).toEqual(expect.arrayContaining(['Close']));
      expect([...card.querySelectorAll('button')].some(button => button.textContent.trim() === 'Resolve')).toBe(false);
      screen.click([...card.querySelectorAll('button')].find(button => button.textContent.trim() === 'Close'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues/c1/close')).toHaveLength(1);
      expect(screen.text()).toContain('Closed: Waiting for material');
    });

    it('an operator closes only a call of their own', async () => {
      await open([call, { ...call, _id: 'c2', createdBy: { _id: ben.id, name: 'Ben Ito' } }], {}, ben);
      const buttonsOf = id => [...document.querySelector(`[data-issue-id="${id}"]`).querySelectorAll('button')].map(button => button.textContent.trim());
      expect(buttonsOf('c1')).not.toContain('Close');
      expect(buttonsOf('c2')).toContain('Close');
    });
  });

  describe('urgency, and asking for a trade or a person', () => {
    const asked = {
      'GET /trades': { trades: [{ _id: 't1', name: 'Electrician' }] },
      'GET /forms/people': { people: [{ _id: 'u7', name: 'Sam Patel' }] }
    };

    it('a report says it is urgent and who it asks for', async () => {
      const server = await open([], { ...asked, 'POST /lines/:id/issues': { ...jam, _id: 'i9', description: 'Seal leak' } });
      // Asked once something is picked
      expect(screen.field('Ask for (optional)')).toBeUndefined();
      screen.click(screen.button('Seal leak'));
      await screen.settle();
      expect([...screen.field('Ask for (optional)').options].map(option => option.textContent)).toEqual(['Nobody in particular', 'Electrician', 'Sam Patel']);
      screen.type(screen.field('Urgent'), true);
      screen.type(screen.field('Ask for (optional)'), 'trade:t1');
      screen.click(screen.button('Submit Problem'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues')[0].body).toMatchObject({ urgent: 'true', askForTrade: 't1' });
    });

    it('the card says so, and the person who sent it says it is not urgent after all', async () => {
      const urgent = { ...jam, urgent: true, asksFor: { trade: { item: 't1', name: 'Electrician' } } };
      const server = await open([urgent], { 'PUT /lines/:id/issues/:issue/urgency': { ...urgent, urgent: false } }, ben);
      expect(document.querySelector('[data-testid="call-marks"]').textContent).toBe('Urgent · Asks for Electrician');
      screen.click(screen.button('More'));
      screen.click(screen.button('Not urgent'));
      await screen.settle();
      expect(server.sent('PUT', '/lines/m1/issues/i1/urgency')[0].body).toEqual({ urgent: false });
      expect(document.querySelector('[data-testid="call-marks"]').textContent).toBe('Asks for Electrician');
      expect(screen.button('Mark urgent')).toBeDefined();
    });
  });

  describe('"Seen, coming" and "I\'m off it"', () => {
    const working = { ...jam, status: 'in_progress', inProgressAt: minutesAgo(5), inProgressBy: [{ _id: 'u2', name: 'Luis Ortega' }] };

    it('a technician says they have seen a call; the card then says who is coming', async () => {
      const server = await open([jam], { 'POST /lines/:id/issues/:issue/seen': { ...jam, seen: [{ by: 'u2', name: 'Luis Ortega' }] } });
      screen.click(screen.button('Seen, coming'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues/i1/seen')).toHaveLength(1);
      expect(document.querySelector('[data-testid="call-seen"]').textContent).toBe('Seen by Luis Ortega, coming');
      // Said once: the button goes, "I'm on it" stays
      expect(screen.button('Seen, coming')).toBeUndefined();
      expect(screen.button("I'm on it")).toBeDefined();
    });

    it('an operator is not offered it', async () => {
      await open([jam], {}, ben);
      expect(screen.button('Seen, coming')).toBeUndefined();
    });

    it('the person on a job hands it to a named person with a note, or just leaves it', async () => {
      const server = await open([working], {
        'GET /forms/people': { people: [{ _id: 'u2', name: 'Luis Ortega' }, { _id: 'u7', name: 'Sam Patel' }] },
        'POST /lines/:id/issues/:issue/off-it': request => (request.body.to
          ? { ...working, inProgressBy: [{ _id: 'u7', name: 'Sam Patel' }] }
          : { ...jam, status: 'open', inProgressBy: [] })
      });
      screen.click(screen.button('More'));
      screen.click(screen.button("I'm off it"));
      await screen.settle();
      const form = document.querySelector('[data-testid="off-it"]');
      // Not to oneself
      expect([...form.querySelector('select').options].map(option => option.textContent)).toEqual(['Nobody: I just leave it', 'Sam Patel']);
      screen.type(form.querySelector('select'), 'u7');
      screen.type(form.querySelector('input'), 'Guard is off');
      screen.click([...form.querySelectorAll('button')].find(button => button.textContent.trim() === 'Hand it on'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues/i1/off-it')[0].body).toEqual({ to: 'u7', note: 'Guard is off' });
      // It is Sam's now: the form is gone and Luis is no longer offered to leave it
      expect(document.querySelector('[data-testid="off-it"]')).toBeNull();
      expect(screen.button("I'm off it")).toBeUndefined();
    });
  });

  it('keeps the rarer actions behind "More", so the main ones stand alone', async () => {
    await open([{ ...jam, status: 'in_progress', inProgressAt: minutesAgo(5), inProgressBy: [{ _id: 'u2', name: 'Luis Ortega' }] }]);
    expect(screen.button('Resolve')).toBeDefined();
    expect(screen.button("I'm off it")).toBeUndefined();
    expect(screen.button('Running badly')).toBeUndefined();
    screen.click(screen.button('More'));
    expect(screen.button("I'm off it")).toBeDefined();
    expect(screen.button('Running badly')).toBeDefined();
    screen.click(screen.button('Fewer'));
    expect(screen.button("I'm off it")).toBeUndefined();
  });

  describe('stopped, or only running badly', () => {
    it('a report can say it, and a second tap takes it back', async () => {
      const server = await open([], { 'POST /lines/:id/issues': { ...jam, _id: 'i9', description: 'Seal leak', lineState: 'stopped' } });
      screen.click(screen.button('Seal leak'));
      await screen.settle();
      screen.type(screen.field('Running, but badly'), true);
      screen.type(screen.field('Line is stopped'), true);
      // One or the other
      expect(screen.field('Running, but badly').checked).toBe(false);
      screen.click(screen.button('Submit Problem'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues')[0].body.lineState).toBe('stopped');
      expect(document.querySelector('[data-testid="call-marks"]').textContent).toBe('Line stopped');
    });

    it('whoever works on it says when the line runs again', async () => {
      const stopped = { ...jam, lineState: 'stopped' };
      const server = await open([stopped], { 'PUT /lines/:id/issues/:issue/line-state': request => ({ ...stopped, lineState: request.body.lineState }) });
      screen.click(screen.button('More'));
      expect(screen.button('It is stopped')).toBeUndefined();
      screen.click(screen.button('Running badly'));
      await screen.settle();
      expect(server.sent('PUT', '/lines/m1/issues/i1/line-state')[0].body).toEqual({ lineState: 'running_badly' });
      expect(document.querySelector('[data-testid="call-marks"]').textContent).toBe('Running badly');
      screen.click(screen.button('Running again'));
      await screen.settle();
      expect(server.sent('PUT', '/lines/m1/issues/i1/line-state')[1].body).toEqual({ lineState: null });
      expect(document.querySelector('[data-testid="call-marks"]')).toBeNull();
    });
  });

  describe('a report sent on the wrong line', () => {
    const lines = { 'GET /lines': { lines: [{ _id: 'm1', name: 'Line 1' }, { _id: 'm2', name: 'Line 2' }] } };

    it('is moved to the right one by the person who sent it, and leaves this window', async () => {
      const server = await open([jam], { ...lines, 'POST /lines/:id/issues/:issue/move': { issueId: 'i1', line: { _id: 'm2', name: 'Line 2' } } }, ben);
      screen.click(screen.button('More'));
      screen.click(screen.button('Move to another line'));
      await screen.settle();
      const form = document.querySelector('[data-testid="move-report"]');
      // Not the line it is on
      expect([...form.querySelector('select').options].map(option => option.textContent)).toEqual(['Pick the line', 'Line 2']);
      expect(screen.button('Move it').disabled).toBe(true);
      screen.type(form.querySelector('select'), 'm2');
      screen.click(screen.button('Move it'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues/i1/move')[0].body).toEqual({ toLineId: 'm2' });
      expect(screen.text()).toContain('Moved to Line 2');
      expect(document.querySelector('[data-issue-id="i1"]')).toBeNull();
    });

    it('says why it was refused, and the report stays', async () => {
      await open([jam], { ...lines, 'POST /lines/:id/issues/:issue/move': refuse(409, 'CONFLICT', { reason: 'SAME_OPEN_THERE' }, 'The same thing is already open on \'Line 2\'.') }, ben);
      screen.click(screen.button('More'));
      screen.click(screen.button('Move to another line'));
      await screen.settle();
      screen.type(document.querySelector('[data-testid="move-report"] select'), 'm2');
      screen.click(screen.button('Move it'));
      await screen.settle();
      expect(screen.text()).toContain('The same thing is already open on');
      expect(document.querySelector('[data-issue-id="i1"]')).not.toBeNull();
    });

    it('someone else\'s report is not theirs to move', async () => {
      await open([{ ...jam, createdBy: { _id: 'u8', name: 'Ana Ruiz' } }], lines, ben);
      expect(screen.button('Move to another line')).toBeUndefined();
    });
  });

  it('adds a report of something already open to that issue', async () => {
    await open([jam]);
    screen.click(screen.button('Product jam'));
    expect(screen.text()).toContain('This problem is already open on this line. Your report will be added to it.');
    expect(screen.button('Log Recurrence')).toBeDefined();
    expect(screen.button('Submit Problem')).toBeUndefined();
  });

  it('"I\'m on it" starts the issue and offers what comes next', async () => {
    const server = await open([jam], {
      'PUT /lines/:id/issues/:issue': ({ body }) => ({ ...jam, status: body.status, inProgressAt: minutesAgo(0), inProgressBy: [{ _id: 'u2', name: 'Luis Ortega' }] })
    });
    expect(screen.button('Wait for something')).toBeUndefined();
    screen.click(screen.button('I\'m on it'));
    await screen.settle();

    expect(server.sent('PUT', '/lines/m1/issues/i1').map(c => c.body)).toEqual([{ status: 'in_progress' }]);
    expect(screen.text()).toContain('In Progress');
    ['Fix Applied, Monitor', 'Wait for something', 'Defer to Long-Term', 'Resolve'].forEach(name => expect(screen.button(name)).toBeDefined());
  });

  describe('the resolve form', () => {
    const working = { ...jam, status: 'in_progress', inProgressAt: minutesAgo(5), inProgressBy: [{ _id: 'u2', name: 'Luis Ortega' }] };
    const fixed = { ...working, status: 'resolved', resolvedAt: minutesAgo(0), resolvedBy: [{ _id: 'u2', name: 'Luis Ortega' }] };
    const dialog = () => [...document.querySelectorAll('[role=dialog]')].pop();
    const resolveButton = () => [...dialog().querySelectorAll('button')].find(b => b.textContent.trim() === 'Resolve Issue');

    async function fillIn() {
      screen.click(screen.button('Resolve'));
      await screen.settle();
      await pick('resolve-root-cause', 'Worn infeed guide');
      await pick('resolve-actions', 'Adjusted the guide');
      screen.type(document.getElementById('additionalComments'), 'Shimmed the guide back into line.');
    }

    // "Not known yet" was buried in the search, and "Fuse blown" was refused as too short
    it('offers "Not known yet" in one tap and takes a short fix in a few words', async () => {
      const server = await open([working], {
        'GET /resolution/root-causes': { rootCauses: [...lists['GET /resolution/root-causes'].rootCauses, { _id: 'r9', key: 'not_known', label: 'Not known yet', isActive: true }] },
        'PUT /lines/:id/issues/:issue': fixed
      });
      screen.click(screen.button('Resolve'));
      await screen.settle();
      screen.click(screen.button('Not known yet'));
      await screen.settle();
      expect(screen.button('Not known yet')).toBeUndefined();
      await pick('resolve-actions', 'Adjusted the guide');
      // Nothing held before, so the details are needed: marked, and a few words are enough
      expect(document.querySelector('label[for="additionalComments"]').textContent).toContain('*');
      screen.type(document.getElementById('additionalComments'), 'Fuse blown');
      screen.click(resolveButton());
      await screen.settle();
      expect(server.sent('PUT', '/lines/m1/issues/i1')[0].body).toMatchObject({ status: 'resolved', resolution: { rootCause: 'not_known', additionalComments: 'Fuse blown' } });
    });

    it('asks for a root cause before it saves', async () => {
      const server = await open([working]);
      screen.click(screen.button('Resolve'));
      await screen.settle();
      screen.click(resolveButton());
      await screen.settle();
      expect(server.calls.filter(c => c.method === 'PUT')).toEqual([]);
      expect(dialog().textContent).toContain('Please select a root cause');
    });

    // "Belongs to": asked with the fix, never at report. The line by default.
    it('asks what it belongs to where the line has something set up, and sends it only when it is not the line', async () => {
      const server = await open([working], {
        'PUT /lines/:id/issues/:issue': fixed,
        'GET /belongs-to/line/:id': { stations: [{ _id: 's1', name: 'Wrapper' }], toolings: [], products: [], others: [] }
      });
      await fillIn();
      await screen.settle();
      const belongsTo = document.getElementById('belongsTo');
      expect([...belongsTo.querySelectorAll('option')].map(o => o.textContent)).toEqual(['This line', 'Wrapper', 'Something else in the plant...']);
      screen.type(belongsTo, 'station:s1');
      screen.click(resolveButton());
      await screen.settle();
      expect(server.sent('PUT', '/lines/m1/issues/i1')[0].body).toMatchObject({ status: 'resolved', belongsToKind: 'station', belongsToId: 's1' });
    });

    it('asks nothing about it on a line with nothing set up', async () => {
      await open([working], { 'GET /belongs-to/line/:id': { stations: [], toolings: [], products: [], others: [] } });
      await fillIn();
      await screen.settle();
      expect(document.getElementById('belongsTo')).toBeNull();
    });

    it('follows the plant\'s set-up of the resolve form: no temporary tick, the plant\'s own field asked, sent with the fix and shown on it', async () => {
      const withAnswer = { ...fixed, resolution: { rootCause: 'worn_guide', actionsTaken: ['adjusted_guide'], additionalComments: 'Shimmed the guide back into line.', answers: [{ field: 'part', name: 'Part number', type: 'text', value: 'G-12' }] } };
      const server = await open([working], {
        'GET /forms': { forms: [{
          key: 'issue_resolve',
          builtIn: [{ key: 'temporary', hidden: true, required: false }, { key: 'photo', hidden: true, required: false }],
          fields: [{ key: 'part', name: 'Part number', type: 'text', order: 0 }]
        }] },
        'PUT /lines/:id/issues/:issue': withAnswer
      });
      await fillIn();
      expect(screen.field('This is a temporary fix')).toBeUndefined();
      screen.type(screen.field('Part number'), 'G-12');
      screen.click(resolveButton());
      await screen.settle();
      expect(server.sent('PUT', '/lines/m1/issues/i1')[0].body.answers).toEqual({ part: 'G-12' });
      screen.click(screen.button('History'));
      await screen.settle();
      expect(screen.text()).toContain('Part numberG-12');
    });

    it('saves the cause, what was done and that the fix is temporary', async () => {
      const server = await open([working], { 'PUT /lines/:id/issues/:issue': fixed });
      await fillIn();
      expect(document.getElementById('temporaryNeeds')).toBeNull();
      screen.click(screen.field('This is a temporary fix'));
      screen.type(document.getElementById('temporaryNeeds'), 'A new guide');
      screen.click(resolveButton());
      await screen.settle();

      expect(server.sent('PUT', '/lines/m1/issues/i1').map(c => c.body)).toEqual([{
        status: 'resolved',
        resolution: {
          rootCause: 'worn_guide', actionsTaken: ['adjusted_guide'], additionalComments: 'Shimmed the guide back into line.',
          isTemporary: true, temporaryNeeds: 'A new guide'
        },
        answers: {},
        fillSeconds: expect.any(Number)
      }]);
      expect(screen.text()).toContain('Fixed: Product jam');
    });

    it('asks who else fixed it, a contractor on record among them, and names them on the fix', async () => {
      const server = await open([working], {
        'GET /lines/fixers': { people: [{ _id: 'u7', name: 'Grace Kim', noSignIn: false }, { _id: 'u9', name: 'Acme Electric', noSignIn: true }] },
        'PUT /lines/:id/issues/:issueId': fixed
      });
      await fillIn();
      const group = dialog().querySelector('[role="group"][aria-label="Who else fixed it (optional)"]');
      // Only the person recording it, until someone else is picked
      expect(group.querySelector('[role="combobox"]').textContent).toBe('Only me');
      screen.click(group.querySelector('[role="combobox"]'));
      const offered = [...group.querySelectorAll('[role="listbox"] [role="option"], [role="listbox"] > *')].map(option => option.textContent.trim());
      expect(offered).toEqual(expect.arrayContaining(['Grace Kim', 'Acme Electric (no sign-in)']));
      screen.click([...group.querySelectorAll('[role="listbox"] *')].filter(option => option.textContent.trim() === 'Acme Electric (no sign-in)').pop());
      screen.click(resolveButton());
      await screen.settle();
      expect(server.sent('PUT', '/lines/m1/issues/i1')[0].body.alsoFixedBy).toEqual(['u9']);
    });

    it('with nobody else picked sends no one, and with nobody to pick asks nothing', async () => {
      const server = await open([working], { 'PUT /lines/:id/issues/:issueId': fixed });
      await fillIn();
      expect(dialog().querySelector('[role="group"][aria-label="Who else fixed it (optional)"]')).toBeNull();
      screen.click(resolveButton());
      await screen.settle();
      expect(server.sent('PUT', '/lines/m1/issues/i1')[0].body.alsoFixedBy).toBeUndefined();
    });

    it('says why when the server refuses, in the form itself, and keeps what was typed', async () => {
      const why = 'This issue is already resolved. Close it and open it again to see how it was fixed.';
      await open([working], { 'PUT /lines/:id/issues/:issue': refuse(409, 'CONFLICT', { reason: 'ALREADY_RESOLVED' }, why) });
      await fillIn();
      screen.click(resolveButton());
      await screen.settle();

      expect(dialog().textContent).toContain(why);
      expect(document.getElementById('additionalComments').value).toBe('Shimmed the guide back into line.');
      expect(screen.text()).not.toContain('Fixed: Product jam');
    });
  });

  describe('an issue someone is working on', () => {
    const working = { ...jam, status: 'in_progress', inProgressAt: minutesAgo(20), inProgressBy: [{ _id: 'u2', name: 'Luis Ortega' }] };
    const waiting = {
      ...working,
      partsWait: { isWaiting: true, waits: [{ kind: 'parts', note: 'Guide rail', startedAt: minutesAgo(1), startedBy: { _id: 'u2', name: 'Luis Ortega' } }] }
    };

    // The window reads the line's issues again after either button, as it does in the app
    const afterwards = (path, before, after) => {
      let issue = before;
      return {
        'GET /lines/:id/issues': () => ({ issues: [issue], problemCounts: counts }),
        [`POST /lines/:id/issues/:issue/${path}`]: () => { issue = after; return after; }
      };
    };

    it('can wait for parts: which part is asked, and the issue says it is waiting', async () => {
      const server = await open([], afterwards('waiting-for-parts', working, waiting));
      screen.click(screen.button('Wait for something'));
      screen.type(screen.field('What exactly? (optional)'), ' Guide rail ');
      screen.click(screen.button('Start waiting'));
      await screen.settle();

      expect(server.sent('POST', '/lines/m1/issues/i1/waiting-for-parts').map(c => c.body)).toEqual([{ note: 'Guide rail', kind: 'parts' }]);
      expect(screen.text()).toContain('Waiting: Parts');
      expect(screen.text()).toContain('(Guide rail)');
      expect(screen.button('The wait is over')).toBeDefined();
      expect(screen.button('Start waiting')).toBeUndefined();
    });

    it('can wait for another of the plant\'s kinds of wait, with when it is expected', async () => {
      const server = await open([], afterwards('waiting-for-parts', working, waiting));
      screen.click(screen.button('Wait for something'));
      screen.type(screen.field('Waiting for'), 'cooling');
      screen.type(screen.field('Expected by (optional)'), '2099-01-01T10:30');
      screen.click(screen.button('Start waiting'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues/i1/waiting-for-parts')[0].body).toEqual({ note: '', kind: 'cooling', expectedAt: new Date('2099-01-01T10:30').toISOString() });
    });

    it('carries on when the parts are here', async () => {
      const server = await open([], afterwards('parts-arrived', waiting, working));
      screen.click(screen.button('The wait is over'));
      await screen.settle();

      expect(server.sent('POST', '/lines/m1/issues/i1/parts-arrived')).toHaveLength(1);
      expect(screen.text()).not.toContain('(Guide rail)');
      expect(screen.button('Wait for something')).toBeDefined();
    });
  });

  describe('a fixed issue in the history', () => {
    const fix = { rootCause: 'worn_guide', actionsTaken: ['adjusted_guide'], additionalComments: 'Shimmed the guide back into line.' };
    const fixed = {
      ...jam, status: 'resolved', inProgressAt: minutesAgo(90), resolvedAt: minutesAgo(60),
      inProgressBy: [{ _id: 'u2', name: 'Luis Ortega' }], resolvedBy: [{ _id: 'u2', name: 'Luis Ortega' }],
      resolution: { ...fix, temporary: { isTemporary: true, needs: 'A new guide' } }
    };
    const history = async (routes) => {
      const server = await open([fixed], routes);
      screen.click(screen.button('History'));
      await screen.settle();
      return server;
    };

    it('shows a temporary fix until someone says it was made permanent, and asks first', async () => {
      const permanent = { ...fixed, resolution: { ...fixed.resolution, temporary: { ...fixed.resolution.temporary, madePermanentAt: minutesAgo(0), madePermanentBy: { _id: 'u2', name: 'Luis Ortega' } } } };
      const server = await history({ 'POST /lines/:id/issues/:issue/made-permanent': permanent });
      expect(screen.text()).toContain('Temporary fix, still in place');
      expect(screen.text()).toContain('The proper fix needs: A new guide');

      screen.click(screen.button('Mark as made permanent'));
      await screen.settle();
      expect(server.calls.filter(c => c.method === 'POST')).toEqual([]);
      expect(screen.text()).toContain('Say this only when the proper fix is done.');
      screen.click([...document.querySelectorAll('[role=dialog], [role=alertdialog]')].pop().querySelector('button:last-of-type'));
      await screen.settle();

      expect(server.sent('POST', '/lines/m1/issues/i1/made-permanent')).toHaveLength(1);
      expect(screen.text()).toContain('Was a temporary fix');
      expect(screen.text()).toContain('Made permanent by Luis Ortega');
      expect(screen.button('Mark as made permanent')).toBeUndefined();
    });

    // A note after the fix: what was seen later, a part that was ordered
    it('takes a work note after the fix, with none there before', async () => {
      const note = { _id: 'w1', text: 'Ordered a spare guide', createdBy: { _id: 'u2', name: 'Luis Ortega' }, createdAt: minutesAgo(0) };
      const server = await history({
        'GET /lines/:id/issues/:issue/work-notes': { workNotes: [] },
        'POST /lines/:id/issues/:issue/work-notes': { workNotes: [note] }
      });
      const box = document.querySelector('textarea[placeholder="Add a work note..."]');
      expect(box).toBeTruthy();
      screen.type(box, 'Ordered a spare guide');
      screen.click(screen.button('Send note'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues/i1/work-notes')).toHaveLength(1);
      expect(screen.text()).toContain('Ordered a spare guide');
    });

    // The demo site's history stays as it is (server/middleware/demoLock.js): its buttons
    // would only answer "view only", so they are not offered, and the line says what to try
    it('on the demo site, offers nothing on a fix from the demo\'s history and says what to try instead', async () => {
      await open([fixed], {}, luis, { demoMode: true, demoLocked: true, demoHistoryBefore: minutesAgo(30) });
      screen.click(screen.button('History'));
      await screen.settle();
      expect(screen.button('Correct the fix')).toBeUndefined();
      expect(screen.button('Mark as made permanent')).toBeUndefined();
      expect(document.querySelector('textarea[placeholder="Add a work note..."]')).toBeNull();
      expect(screen.text()).toContain('This fix is part of the demo plant\'s history');
    });

    it('lets the person who fixed it correct the fix, with a reason', async () => {
      const corrected = {
        ...fixed,
        resolution: { ...fixed.resolution, rootCause: 'sensor_dirty', corrections: [{ ...fix, reason: 'The guide was fine.', correctedBy: { _id: 'u2', name: 'Luis Ortega' }, correctedAt: minutesAgo(0) }] }
      };
      const server = await history({ 'PUT /lines/:id/issues/:issue/resolution': corrected });
      screen.click(screen.button('Correct the fix'));
      await screen.settle();
      const form = [...document.querySelectorAll('[role=dialog]')].pop();
      // It opens on the fix as it was saved
      expect(document.getElementById('resolve-root-cause').value).toBe('Worn infeed guide');
      expect(document.getElementById('additionalComments').value).toBe('Shimmed the guide back into line.');

      const save = () => screen.click([...form.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save the correction'));
      save();
      await screen.settle();
      expect(server.calls.filter(c => c.method === 'PUT')).toEqual([]);
      expect(form.textContent).toContain('Say why the fix is being corrected');

      await pick('resolve-root-cause', 'Dirty sensor');
      screen.type(document.getElementById('correctionReason'), 'The guide was fine.');
      save();
      await screen.settle();
      expect(server.sent('PUT', '/lines/m1/issues/i1/resolution').map(c => c.body)).toEqual([{
        resolution: { ...fix, rootCause: 'sensor_dirty' }, reason: 'The guide was fine.', answers: {}, fillSeconds: expect.any(Number)
      }]);
      expect(screen.text()).toContain('Fix corrected: Product jam.');
    });
  });

  // Nothing forces tooling: a quality problem used to need
  // a die, and a line with none could not send one
  describe('a quality problem', () => {
    // A quality problem that is reported here often, so it has a tile
    const quality = {
      'GET /lines/:id/issues': { issues: [], problemCounts: [{ problem: 'Underweight pack', count: 3 }] }
    };
    const underweight = { ...jam, _id: 'i3', description: 'Underweight pack', isQualityRelated: true, qualityHold: { holdInfoCompleted: false } };
    const pick = name => [...document.querySelectorAll('label')].find(label => label.textContent.trim() === name).querySelector('input');

    it('on a line that runs no tooling offers the line\'s own products, and is sent without a tooling', async () => {
      const server = await open([], {
        ...quality,
        'GET /lines/:id/tooling-with-products': { toolings: [], products: [{ _id: 'pr1', productName: 'Tomato Soup' }, { _id: 'pr2', productName: 'Broth' }] },
        'POST /lines/:id/issues': underweight
      });
      screen.click(screen.button('Underweight pack'));
      await screen.settle();
      expect(screen.text()).not.toContain('No Lines Available');
      expect(document.getElementById('report-quality-tooling')).toBeNull();
      // A product is still asked for, since there is one to name
      expect(screen.button('Submit Problem').disabled).toBe(true);
      screen.click(pick('Tomato Soup'));
      expect(screen.button('Submit Problem').disabled).toBe(false);
      screen.click(screen.button('Submit Problem'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues')[0].body).toEqual({
        description: 'Underweight pack', problemId: 'p3', additionalComments: '', isQualityRelated: 'true', 'qualityProductIds[0]': 'pr1', answers: '{}', fillSeconds: expect.any(String)
      });
    });

    it('on a line with tooling: picking one narrows the products, and none is needed', async () => {
      await open([], {
        ...quality,
        'GET /lines/:id/tooling-with-products': {
          toolings: [{ _id: 't1', name: 'Die A', isCurrent: false, products: [{ _id: 'pr1', productName: 'Bracket' }] }],
          products: [{ _id: 'pr1', productName: 'Bracket' }, { _id: 'pr2', productName: 'Clip' }]
        }
      });
      screen.click(screen.button('Underweight pack'));
      await screen.settle();
      const tooling = document.getElementById('report-quality-tooling');
      expect([...tooling.options].map(o => o.text)).toEqual(['No tooling in particular', 'Die A']);
      expect(pick('Bracket')).toBeTruthy();
      expect(pick('Clip')).toBeTruthy();
      screen.type(tooling, 't1');
      await screen.settle();
      expect([...document.querySelectorAll('label')].some(label => label.textContent.trim() === 'Clip')).toBe(false);
      expect(pick('Bracket')).toBeTruthy();
    });

    it('on a line with no products set up can still be sent, and names none', async () => {
      const server = await open([], {
        ...quality,
        'GET /lines/:id/tooling-with-products': { toolings: [], products: [] },
        'POST /lines/:id/issues': underweight
      });
      screen.click(screen.button('Underweight pack'));
      await screen.settle();
      expect(screen.text()).toContain('No products are set up for this line yet, so this report names none.');
      screen.click(screen.button('Submit Problem'));
      await screen.settle();
      expect(server.sent('POST', '/lines/m1/issues')[0].body).toEqual({
        description: 'Underweight pack', problemId: 'p3', additionalComments: '', isQualityRelated: 'true', answers: '{}', fillSeconds: expect.any(String)
      });
    });
  });
});
