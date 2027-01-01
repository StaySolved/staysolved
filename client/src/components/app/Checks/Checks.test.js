// client/src/components/app/Checks/Checks.test.js
// The Checks page: the checks to start or carry on, doing one (answers kept as they are
// given, a second person, finish), the ones done, and the plans for whoever manages them.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../testUtils/screen';
import Checks from './index';

const jo = { id: 'u1', name: 'Jo Carter', permissions: ['VIEW_CHECKS', 'DO_CHECKS'] };
const dan = { id: 'u3', name: 'Dan Brooks', permissions: ['VIEW_CHECKS', 'DO_CHECKS', 'MANAGE_CHECKS'] };
const asked = [
  { key: 'guard', name: 'Guard in place', type: 'pass_fail', required: true, order: 0 },
  { key: 'zone', name: 'Oven zone 2', type: 'reading', unit: 'C', min: 180, max: 200, order: 1 }
];
const oven = { _id: 'p1', name: 'Start-of-shift oven check', kind: 'inspection', place: { item: 'l3', name: 'Line 3' }, fields: asked, secondPerson: true, isActive: true };
const exits = { _id: 'p2', name: 'Fire exits clear', kind: 'audit', place: { item: null }, fields: [{ key: 'clear', name: 'Clear', type: 'yes_no' }], isActive: true };
const open = { _id: 'c1', plan: 'p1', name: oven.name, kind: 'inspection', place: oven.place, asked, answers: [], state: 'open', startedBy: { person: 'u2', name: 'Sam Patel' }, startedAt: '2026-11-27T12:00:00.000Z', secondPerson: { needed: true } };
const finished = {
  _id: 'c0', plan: 'p1', name: oven.name, kind: 'inspection', place: oven.place, asked, state: 'done', doneBy: { name: 'Sam Patel' }, doneAt: '2026-11-26T12:00:00.000Z', result: { judged: 2, failed: 1 }, raised: { kind: 'call', item: 'i9' },
  answers: [{ field: 'guard', name: 'Guard in place', type: 'pass_fail', value: 'pass', ok: true }, { field: 'zone', name: 'Oven zone 2', type: 'reading', value: 212, unit: 'C', ok: false }]
};
const skipped = { _id: 'c9', plan: 'p2', name: 'Fire exits clear', kind: 'audit', place: { item: null }, asked: [], answers: [], state: 'missed', missedReason: 'Site was shut', period: { key: 'day:1:1', every: 'day', date: '2026-11-25' }, doneBy: { name: 'Dan Brooks' }, doneAt: '2026-11-26T08:00:00.000Z' };
const lists = { lists: [{ key: 'check_kinds', name: 'Kinds of check', entries: [{ key: 'inspection', name: 'Inspection check', isActive: true }, { key: 'audit', name: 'Audit', isActive: true }] }] };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

async function show(user, routes = {}) {
  const server = fakeServer({
    'GET /lists': lists,
    'GET /checks/plans': { plans: [oven, exits], types: ['text', 'number', 'pass_fail', 'reading', 'score', 'yes_no'] },
    'GET /checks': request => ({ checks: request.params.state === 'open' ? [open] : [finished, skipped] }),
    'GET /forms/things': { things: [{ _id: 'l3', name: 'Line 3' }] },
    ...routes
  });
  screen.show(<Checks user={user} />);
  await screen.settle();
  return server;
}
const planRow = id => document.querySelector(`[data-plan="${id}"]`);
const openRow = id => document.querySelector(`[data-open="${id}"]`);
const tab = words => [...document.querySelectorAll('[role="tab"]')].find(one => one.textContent.startsWith(words));

describe('the Checks page', () => {
  it('lists the checks with their kind and place, and says which is open and since when', async () => {
    await show(jo);
    expect([...document.querySelectorAll('[role="tab"]')].map(one => one.textContent)).toEqual(['To do (1)', 'Done']);
    // The open check is a row of its own, carried on; its plan is not offered a second time
    expect(openRow('c1').textContent).toContain('Start-of-shift oven check, Line 3');
    expect(openRow('c1').textContent).toContain('Open since');
    expect(openRow('c1').textContent).toContain('(Sam Patel)');
    expect(openRow('c1').querySelector('button').textContent).toBe('Carry on');
    expect(planRow('p1')).toBeNull();
    expect(planRow('p2').textContent).toContain('Fire exits clear');
    expect(planRow('p2').textContent).toContain('Audit');
    expect(planRow('p2').querySelector('button').textContent).toBe('Start');
  });

  it('carries on an open check: answers are kept as they are given, a second person confirms, then it is finished', async () => {
    const server = await show(jo, {
      'POST /checks/plans/:id/start': open,
      'PUT /checks/:id/answers': request => ({ ...open, answers: [{ field: 'guard', name: 'Guard in place', type: 'pass_fail', value: request.body.answers.guard, ok: true, by: 'u2' }] }),
      'POST /checks/:id/confirm': { ...open, secondPerson: { needed: true, by: { name: 'Jo Carter' }, at: '2026-11-27T12:30:00.000Z' } },
      'POST /checks/:id/finish': { ...open, state: 'done' }
    });
    screen.click(openRow('c1').querySelector('button'));
    await screen.settle();
    const doing = document.querySelector('[data-testid="do-check"]');
    expect(doing.textContent).toContain('At Line 3');
    expect(doing.textContent).toContain('Guard in place *');
    expect(doing.textContent).toContain('Oven zone 2 (C)');
    expect(doing.textContent).toContain('A second person has to confirm this check.');
    expect(screen.button('Keep the answers').disabled).toBe(true);

    screen.type(doing.querySelector('[data-field="guard"]'), 'pass');
    screen.click(screen.button('Keep the answers'));
    await screen.settle();
    expect(server.sent('PUT', '/checks/c1/answers')[0].body).toEqual({ answers: { guard: 'pass' } });

    // Jo did not answer it (Sam did): she may be the second person
    screen.click(screen.button('Confirm as the second person'));
    await screen.settle();
    expect(document.querySelector('[data-testid="second-person"]').textContent).toBe('Confirmed by Jo Carter.');

    screen.type(document.querySelector('[data-field="zone"]'), '190');
    screen.click(screen.button('Finish'));
    await screen.settle();
    // (a number box sends what was typed; the server reads it as a number)
    expect(server.sent('POST', '/checks/c1/finish')[0].body).toEqual({ answers: { zone: '190' } });
    expect(screen.text()).toContain('The check is done');
    expect(document.querySelector('[data-testid="do-check"]')).toBeNull();
  });

  it('says why a check could not be finished and stays on it', async () => {
    await show(jo, { 'POST /checks/plans/:id/start': open, 'POST /checks/:id/finish': refuse(400, 'VALIDATION_ERROR', {}, 'Guard in place is needed') });
    screen.click(openRow('c1').querySelector('button'));
    await screen.settle();
    screen.click(screen.button('Finish'));
    await screen.settle();
    expect(screen.text()).toContain('Guard in place is needed');
    expect(document.querySelector('[data-testid="do-check"]')).not.toBeNull();
  });

  it('holds a finish on this device when the server cannot be reached, with the key its first try had', async () => {
    const server = await show(jo, { 'POST /checks/plans/:id/start': open, 'POST /checks/:id/finish': () => { throw new Error('Network Error'); } });
    screen.click(openRow('c1').querySelector('button'));
    await screen.settle();
    screen.click(screen.button('Finish'));
    await screen.settle();
    expect(screen.text()).toContain('Not sent: the server could not be reached.');
    expect(document.querySelector('[data-testid="do-check"]')).toBeNull();
    const held = JSON.parse(window.localStorage.getItem('staysolved.outbox'));
    const tried = server.sent('POST', '/checks/c1/finish')[0];
    expect(held).toEqual([expect.objectContaining({ by: 'u1', kind: 'answers', method: 'post', url: '/checks/c1/finish', title: oven.name, key: tried.headers['X-Client-Key'] })]);
    window.localStorage.clear();
  });

  it('names the gauge used, and says when its calibration is overdue', async () => {
    const server = await show(jo, {
      'POST /checks/plans/:id/start': open,
      'GET /checks/gauges': { gauges: [{ _id: 'g1', name: 'Scale 3', overdue: true, lastCalibrated: null }] },
      'PUT /checks/:id/gauge': { ...open, gauge: { item: 'g1', name: 'Scale 3', overdue: true, lastCalibrated: null } }
    });
    screen.click(openRow('c1').querySelector('button'));
    await screen.settle();
    screen.type(screen.field('Gauge used'), 'g1');
    await screen.settle();
    expect(server.sent('PUT', '/checks/c1/gauge')[0].body).toEqual({ gauge: 'g1' });
    expect(document.querySelector('[data-testid="gauge-overdue"]').textContent).toBe('Scale 3\'s calibration is overdue: no calibration of it is on record.');
  });

  it('asks no gauge where the plant calibrates none', async () => {
    await show(jo, { 'POST /checks/plans/:id/start': open, 'GET /checks/gauges': { gauges: [] } });
    screen.click(openRow('c1').querySelector('button'));
    await screen.settle();
    expect(screen.field('Gauge used')).toBeFalsy();
  });

  it('corrects a wrong answer on a check that is done, with why, and lists the correction', async () => {
    const corrected = { ...finished, answers: [finished.answers[0], { ...finished.answers[1], value: 198, ok: true }], result: { judged: 2, failed: 0 }, corrections: [{ field: 'zone', name: 'Oven zone 2', was: '212 C', now: '198 C', reason: 'Read the wrong dial', by: { name: 'Jo Carter' }, at: '2026-11-28T10:00:00.000Z' }] };
    const server = await show(jo, { 'POST /checks/:id/corrections': corrected });
    screen.click(tab('Done'));
    screen.click(document.querySelector('[data-check="c0"] button'));
    screen.click(screen.button('Correct an answer'));
    expect(screen.button('Save the correction').disabled).toBe(true);
    screen.type(screen.field('Which answer'), 'zone');
    screen.type(document.querySelector('[data-testid="correct-answer"] [data-field="zone"]'), '198');
    screen.type(screen.field('Why it is corrected'), ' Read the wrong dial ');
    screen.click(screen.button('Save the correction'));
    await screen.settle();
    expect(server.sent('POST', '/checks/c0/corrections')[0].body).toEqual({ field: 'zone', value: '198', reason: 'Read the wrong dial' });
    expect(document.querySelector('[data-testid="corrections"]').textContent).toContain('Corrected: Oven zone 2 was 212 C, now 198 C. Read the wrong dial');
  });

  it('a first piece is finished only by whoever may accept one', async () => {
    const firstPiece = { ...open, firstPiece: true, secondPerson: { needed: false } };
    await show(jo, { 'GET /checks': request => ({ checks: request.params.state === 'open' ? [firstPiece] : [] }) });
    screen.click(openRow('c1').querySelector('button'));
    await screen.settle();
    expect(document.querySelector('[data-testid="first-piece"]').textContent).toContain('whoever your plant lets accept one finishes it');
    expect(screen.button('Finish').disabled).toBe(true);
  });

  it('a plan can be a first piece', async () => {
    const server = await show(dan, { 'POST /checks/plans': request => ({ ...request.body, _id: 'p9', fields: request.body.fields }) });
    screen.click(tab('The checks'));
    screen.click(screen.button('New check'));
    const box = [...document.querySelectorAll('label')].find(label => label.textContent.startsWith('A first piece'));
    expect(box).toBeTruthy();
    expect(server.sent('POST', '/checks/plans')).toHaveLength(0);
  });

  it('lists the checks done with how many answers failed, and reads one', async () => {
    await show(jo);
    screen.click(tab('Done'));
    const row = document.querySelector('[data-check="c0"]');
    expect(row.textContent).toContain('Start-of-shift oven check, Line 3');
    expect(row.textContent).toContain('Sam Patel');
    expect(row.textContent).toContain('1 answer failed');
    expect(row.textContent).toContain('Raised a call');
    screen.click(row.querySelector('button'));
    expect(row.textContent).toContain('Oven zone 2');
    expect(row.textContent).toContain('212 C');
  });

  it('whoever manages checks writes a plan: its name, kind, place, questions and a second person', async () => {
    const server = await show(dan, { 'POST /checks/plans': request => ({ _id: 'p9', ...request.body }) });
    expect(tab('The checks')).toBeTruthy();
    screen.click(tab('The checks'));
    screen.click(screen.button('New check'));
    await screen.settle();
    const form = document.querySelector('[data-testid="check-plan"]');
    expect(screen.button('Save the check').disabled).toBe(true);
    screen.type(screen.field('What the check is called'), 'Weekly greasing');
    screen.type(screen.field('What kind of check'), 'inspection');
    screen.type(screen.field('Where it is done'), 'l3');
    // A question of a kind only a check takes
    const add = form.querySelector('input[placeholder]');
    screen.type(add, 'Chain greased');
    screen.type(form.querySelector('select[aria-label="Kind of answer"]'), 'pass_fail');
    screen.click([...form.querySelectorAll('button')].find(button => button.textContent.trim() === 'Add field'));
    screen.click(form.querySelector('input[type="checkbox"]:last-of-type'));
    screen.type(screen.field('If an answer fails'), 'action');
    screen.click(screen.button('Save the check'));
    await screen.settle();
    const sent = server.sent('POST', '/checks/plans')[0].body;
    expect(sent).toMatchObject({ name: 'Weekly greasing', kind: 'inspection', place: 'l3', onFail: 'action' });
    expect(sent.fields.map(field => [field.name, field.type])).toEqual([['Chain greased', 'pass_fail']]);
    expect(screen.text()).toContain('The check is saved');
  });

  it('says what is due and what was not done, and takes the reason', async () => {
    const due = { ...exits, when: { every: 'day', count: 1 }, due: { key: 'day:1:3', every: 'day', date: '2026-11-27' }, missed: { key: 'day:1:2', every: 'day', date: '2026-11-26' } };
    const server = await show(jo, { 'GET /checks/plans': { plans: [oven, due], types: [] }, 'POST /checks/plans/:id/missed': { _id: 'c8', state: 'missed' } });
    expect([...document.querySelectorAll('[data-plan]')].map(row => row.getAttribute('data-plan'))).toEqual(['p2']);
    expect(planRow('p2').textContent).toContain('Due: Nov 27');
    expect(planRow('p2').textContent).toContain('Not done: Nov 26');
    const missed = planRow('p2').querySelector('[data-testid="missed"]');
    expect(missed.querySelector('button').disabled).toBe(true);
    screen.type(missed.querySelector('input'), 'Site was shut');
    screen.click(missed.querySelector('button'));
    await screen.settle();
    expect(server.sent('POST', '/checks/plans/p2/missed')[0].body).toEqual({ reason: 'Site was shut' });
    // Under Done, a missed one says its period and why
    screen.click(tab('Done'));
    expect(document.querySelector('[data-check="c9"]').textContent).toContain('Not done, Nov 25: Site was shut');
  });

  it('asks why when a check is finished after its period, and sends the reason', async () => {
    let tries = 0;
    const server = await show(jo, {
      'POST /checks/plans/:id/start': open,
      'POST /checks/:id/finish': (request) => {
        tries += 1;
        if (!request.body.lateReason) return refuse(409, 'CONFLICT', { reason: 'CHECK_LATE' }, 'This check is late: say why');
        return { ...open, state: 'done', late: true };
      }
    });
    screen.click(openRow('c1').querySelector('button'));
    await screen.settle();
    screen.click(screen.button('Finish'));
    await screen.settle();
    const late = document.querySelector('[data-testid="late-reason"]');
    expect(late.textContent).toContain('This check is late. Why?');
    expect(screen.button('Finish').disabled).toBe(true);
    screen.type(late.querySelector('input'), 'Line was down');
    screen.click(screen.button('Finish'));
    await screen.settle();
    expect(tries).toBe(2);
    expect(server.sent('POST', '/checks/c1/finish')[1].body).toEqual({ answers: {}, lateReason: 'Line was down' });
    expect(screen.text()).toContain('The check is done');
  });

  it('an open check says what asked for it; a plan can be asked for by an event', async () => {
    const asked = { ...open, _id: 'c5', plan: 'p7', name: 'Lockout before work', askedBy: { event: 'before_work', says: 'Jam at the cutter' } };
    const server = await show(dan, { 'GET /checks': request => ({ checks: request.params.state === 'open' ? [asked] : [] }), 'POST /checks/plans': request => ({ _id: 'p9', ...request.body }) });
    expect(openRow('c5').textContent).toContain('Asked for before work on: Jam at the cutter');
    screen.click(tab('The checks'));
    screen.click(screen.button('New check'));
    await screen.settle();
    const form = document.querySelector('[data-testid="check-plan"]');
    screen.type(screen.field('What the check is called'), 'Guards back on');
    screen.type(screen.field('What kind of check'), 'inspection');
    screen.type(screen.field('How often it is due'), 'on:after_fix');
    screen.type(form.querySelector('input[placeholder]'), 'Guards on');
    screen.click([...form.querySelectorAll('button')].find(button => button.textContent.trim() === 'Add field'));
    screen.click(screen.button('Save the check'));
    await screen.settle();
    expect(server.sent('POST', '/checks/plans')[0].body.when).toEqual({ event: 'after_fix' });
  });

  it('a checklist: a step that comes after another waits for it, a step is started, and the time it took is said', async () => {
    const steps = [
      { key: 'lock', name: 'Lock out the line', type: 'pass_fail', required: true, order: 0, minutes: 5 },
      { key: 'swap', name: 'Swap the die', type: 'pass_fail', required: true, order: 1, minutes: 20, after: ['lock'] }
    ];
    const list = { ...open, _id: 'c7', name: 'Die change', kind: 'changeover', asked: steps, secondPerson: { needed: false }, askedBy: { event: 'changeover', says: 'CHG-1' } };
    const server = await show(jo, {
      'GET /checks': request => ({ checks: request.params.state === 'open' ? [list] : [] }),
      'POST /checks/plans/:id/start': list,
      'POST /checks/:id/steps/:key/start': { ...list, started: { lock: { at: '2026-11-27T12:00:00.000Z', by: { name: 'Jo Carter' } } } },
      'PUT /checks/:id/answers': { ...list, started: { lock: { at: '2026-11-27T12:00:00.000Z', by: { name: 'Jo Carter' } } }, answers: [{ field: 'lock', name: 'Lock out the line', type: 'pass_fail', value: 'pass', ok: true, by: 'u1', at: '2026-11-27T12:07:00.000Z' }] }
    });
    screen.click(openRow('c7').querySelector('button'));
    await screen.settle();
    const step = key => document.querySelector(`[data-step="${key}"]`);
    // The second step waits, says why, and cannot be started or answered
    expect(document.querySelector('[data-waits="swap"]').textContent).toBe('Comes after: Lock out the line');
    expect(document.querySelector('[data-field="swap"]').disabled).toBe(true);
    expect(step('swap').textContent).toContain('Expected: 20 min.');
    expect(step('swap').querySelector('button')).toBeNull();

    screen.click(step('lock').querySelector('button'));
    await screen.settle();
    expect(server.sent('POST', '/checks/c7/steps/lock/start')).toHaveLength(1);
    expect(step('lock').textContent).toContain('Started');
    expect(step('lock').textContent).toContain('Jo Carter');

    screen.type(document.querySelector('[data-field="lock"]'), 'pass');
    // Answered on the screen, the next step is free at once
    expect(document.querySelector('[data-waits="swap"]')).toBeNull();
    screen.click(screen.button('Keep the answers'));
    await screen.settle();
    expect(step('lock').textContent).toBe('Expected: 5 min. Took 7 min.');
  });

  it('a changeover checklist is written with its steps and signed: minutes, what comes first, the kind of changeover', async () => {
    const server = await show(dan, {
      'GET /changeovers/kinds': { kinds: [{ _id: 'k1', name: 'Changeover' }, { _id: 'k2', name: 'Cleaning' }] },
      'GET /lists': { lists: [{ ...lists.lists[0], entries: [...lists.lists[0].entries, { key: 'changeover', name: 'Changeover checklist', isActive: true }] }] },
      'POST /checks/plans': request => ({ _id: 'p9', ...request.body })
    });
    screen.click(tab('The checks'));
    screen.click(screen.button('New check'));
    await screen.settle();
    const form = document.querySelector('[data-testid="check-plan"]');
    screen.type(screen.field('What the check is called'), 'Die change');
    screen.type(screen.field('What kind of check'), 'changeover');
    screen.type(screen.field('How often it is due'), 'on:changeover');
    screen.type(screen.field('For which kind of changeover'), 'k2');
    const add = (name) => {
      screen.type(form.querySelector('input[placeholder="Field name"]') || [...form.querySelectorAll('input[placeholder]')].pop(), name);
      screen.click([...form.querySelectorAll('button')].find(button => button.textContent.trim() === 'Add field'));
    };
    add('Lock out');
    add('Swap the die');
    const rows = [...form.querySelectorAll('[data-field]')].filter(row => row.querySelector('[data-after]'));
    screen.type(rows[1].querySelector('input[aria-label="Minutes it should take"]'), '20');
    screen.click(rows[1].querySelector('[data-after] input[type="checkbox"]'));
    screen.click(screen.button('Save the check'));
    await screen.settle();
    // The signature is asked for before anything is sent
    expect(server.sent('POST', '/checks/plans')).toHaveLength(0);
    screen.type(document.querySelector('input[type="password"]'), 'Secret-1234');
    screen.click([...document.querySelectorAll('[role="dialog"] button')].pop());
    await screen.settle();
    const [{ body }] = server.sent('POST', '/checks/plans');
    expect(body.signature_password).toBe('Secret-1234');
    expect(body.when).toEqual({ event: 'changeover', changeoverKind: 'k2' });
    expect(body.fields.map(field => [field.name, field.minutes, field.after])).toEqual([['Lock out', undefined, undefined], ['Swap the die', '20', [body.fields[0].uid]]]);
  });

  it('an inspection: a sample has a box for each piece, says whose limits it uses, and warns close to the limit; a try before is shown', async () => {
    const weight = { key: 'weight', name: 'Weight', type: 'reading', unit: 'g', required: true, order: 0, pieces: 3, min: 48, max: 52, warnMin: 49, warnMax: 51, watch: 'product:weight', limitsOf: 'Nut Bar' };
    const sample = { ...open, _id: 'c8', name: 'Weight check', asked: [weight], secondPerson: { needed: false } };
    const tried = { field: 'weight', name: 'Weight', type: 'reading', unit: 'g', value: [50, 51.6, 50], ok: true, warn: true, tries: [{ value: [50, 53.5, 50], ok: false }] };
    const server = await show(jo, {
      'GET /checks': request => ({ checks: request.params.state === 'open' ? [sample] : [{ ...sample, _id: 'c6', state: 'done', doneBy: { name: 'Sam Patel' }, doneAt: '2026-11-26T12:00:00.000Z', answers: [tried], result: { judged: 1, failed: 0, warned: 1 } }] }),
      'POST /checks/plans/:id/start': sample,
      'PUT /checks/:id/answers': { ...sample, answers: [tried] }
    });
    screen.click(openRow('c8').querySelector('button'));
    await screen.settle();
    const doing = document.querySelector('[data-testid="do-check"]');
    expect(doing.textContent).toContain('(Nut Bar)');
    const pieces = [...doing.querySelectorAll('[data-piece]')];
    expect(pieces).toHaveLength(3);
    screen.type(pieces[0], '50');
    screen.type(doing.querySelectorAll('[data-piece]')[1], '53.5');
    screen.type(doing.querySelectorAll('[data-piece]')[2], '50');
    expect(doing.querySelector('[data-stands="weight"]').textContent).toBe('Outside the limit');
    screen.type(doing.querySelectorAll('[data-piece]')[1], '51.6');
    expect(doing.querySelector('[data-stands="weight"]').textContent).toBe('Inside the limit, close to it: adjust');
    screen.click(screen.button('Keep the answers'));
    await screen.settle();
    expect(server.sent('PUT', '/checks/c8/answers')[0].body).toEqual({ answers: { weight: ['50', '51.6', '50'] } });

    // Read afterwards: the answer, that it was close, and the try before it
    screen.click(screen.button('Close'));
    screen.click(tab('Done'));
    await screen.settle();
    screen.click(screen.button('Read'));
    const list = document.querySelector('[data-testid="answer-list"]');
    expect(list.textContent).toContain('50, 51.6, 50 g');
    expect(list.querySelector('[data-verdict="warn"]')).not.toBeNull();
    expect(list.querySelector('[data-try="0"]').textContent).toBe('Before: 50, 53.5, 50 g');
  });
});
