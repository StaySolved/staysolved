// tests/issuePermissions.test.js
// A permission for each thing a person does with an issue.
// Seeing the lines used to be enough for all of it: 31 routes asked for nothing else, so
// anyone on the board could resolve, defer, place a hold and overwrite the handover.
// Reporting a problem and adding a note stay with seeing the lines.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let line;
let options;
let reason;
const people = {};

const issueId = res => (res.body.data.issue || res.body.data)._id;
const url = (id, action = '') => `/api/lines/${line._id}/issues/${id}${action}`;
const fix = () => ({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] } });
// An edit keeps the report's problem: it has to be one the plant has
const described = async id => (await require('../models/Issue').findById(id).lean()).description;
const deferral = () => ({ reason: reason._id, plannedAction: 'Replace it at the next stop', targetDate: '2099-01-01' });
/** A fresh issue reported by the operator ("others": by someone else), put where the action needs it */
async function issue(state = 'open') {
  const reporter = state === 'others' ? admin : people.operator;
  const id = issueId(await reportIssue(reporter, line._id, { description: `Jam ${Math.random().toString(36).slice(2, 8)}` }));
  if (state === 'others') return id;
  if (state !== 'open') await admin.put(url(id)).send({ status: 'in_progress' });
  if (state === 'resolved') await admin.put(url(id)).send(fix());
  if (state === 'temporary') await admin.put(url(id)).send({ ...fix(), resolution: { ...fix().resolution, isTemporary: true, temporaryNeeds: 'A new guide' } });
  if (state === 'deferred') await admin.post(url(id, '/defer')).send(deferral());
  return id;
}

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Permissions');
  options = await createResolutionOptions(admin);
  await admin.post('/api/long-term-reasons').send({ key: 'needs_parts', label: 'Needs parts' });
  [reason] = (await admin.get('/api/long-term-reasons')).body.data.reasons;
  for (const role of ['operator', 'technician', 'supervisor']) {
    people[role] = await createAgentWithPermissions(app, starter(role), { email: `${role}@permissions.test`, roleKey: `perm_${role}` });
  }
  // What "anyone on the board" was: someone who can see the lines and nothing more
  people.onlooker = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'onlooker@permissions.test', roleKey: 'perm_onlooker' });
});

afterAll(stopTestApp);

// Each action, on an issue in the state it needs, and who may do it
const actions = [
  ['take it ("I\'m on it")', 'open', (who, id) => who.put(url(id)).send({ status: 'in_progress' }), ['technician', 'supervisor']],
  ['resolve it', 'in_progress', (who, id) => who.put(url(id)).send(fix()), ['technician', 'supervisor']],
  ['say it waits for parts', 'in_progress', (who, id) => who.post(url(id, '/waiting-for-parts')).send({ note: 'Bearing' }), ['technician', 'supervisor']],
  ['monitor a fix', 'in_progress', (who, id) => who.post(url(id, '/start-monitoring')).send({ fixApplied: 'Tightened the guide', expectedMinutes: 30 }), ['technician', 'supervisor']],
  // A technician who has not worked on it cannot set it aside; a supervisor can
  ['set aside an issue they have not worked on', 'in_progress', (who, id) => who.post(url(id, '/defer')).send(deferral()), ['supervisor']],
  ['bring a deferred issue back', 'deferred', (who, id) => who.post(url(id, '/resume')).send({}), ['technician', 'supervisor']],
  ['mark a temporary fix permanent', 'temporary', (who, id) => who.post(url(id, '/made-permanent')).send({}), ['technician', 'supervisor']],
  ['change another person\'s report', 'others', async (who, id) => who.put(url(id, '/edit')).field('description', await described(id)).field('additionalComments', 'More').field('editReason', 'Detail'), ['supervisor']],
  ['correct a fix they did not make', 'resolved', (who, id) => who.put(url(id, '/resolution')).send({ resolution: fix().resolution, reason: 'Looked again' }), ['supervisor']],
  ['write the handover note', null, who => who.put('/api/shift-handover').send({ date: '2026-11-26', shift: 'first', note: 'All quiet' }), ['supervisor']]
];

describe('each thing a person does with an issue is its own permission', () => {
  test.each(actions)('%s', async (what, state, act, may) => {
    for (const role of ['onlooker', 'operator', 'technician', 'supervisor']) {
      const id = state ? await issue(state) : null;
      const res = await act(people[role], id);
      const expected = may.includes(role);
      if (expected !== (res.status < 300)) throw new Error(`${role}: ${what} answered ${res.status} ${res.body.message || ''}`);
      if (!expected) expect([res.status, res.body.code]).toEqual([403, 'FORBIDDEN']);
    }
  });

  test('reporting a problem and adding a note stay with seeing the lines', async () => {
    const reported = await reportIssue(people.onlooker, line._id, { description: 'Label skew' });
    expect(reported.status).toBe(201);
    expect((await people.onlooker.post(url(issueId(reported), '/work-notes')).send({ text: 'It is the left lane' })).status).toBe(200);
    expect((await people.onlooker.get(`/api/lines/${line._id}/issues`)).status).toBe(200);
    expect((await people.onlooker.get('/api/shift-handover').query({ date: '2026-11-26', shift: 'first' })).status).toBe(200);
  });

  test('a person changes or cancels their own report while it is not resolved; not someone else\'s', async () => {
    const mine = await issue();
    const edit = async (who, id) => who.put(url(id, '/edit')).field('description', await described(id)).field('additionalComments', 'At the infeed').field('editReason', 'Where');
    expect((await edit(people.operator, mine)).status).toBe(200);
    expect((await edit(people.technician, mine)).status).toBe(403);
    expect((await people.technician.delete(url(mine))).status).toBe(403);
    expect((await people.operator.delete(url(mine))).status).toBe(200);
    // Someone who only sees the lines cannot cancel even their own
    const theirs = issueId(await reportIssue(people.onlooker, line._id, { description: 'Film tears' }));
    expect((await people.onlooker.delete(url(theirs))).status).toBe(403);
  });

  test('the people who fixed an issue correct their own fix; a technician sets aside what they worked on', async () => {
    const id = await issue('open');
    await people.technician.put(url(id)).send({ status: 'in_progress' });
    expect((await people.technician.put(url(id)).send(fix())).status).toBe(200);
    expect((await people.technician.put(url(id, '/resolution')).send({ resolution: fix().resolution, reason: 'Wrong action ticked' })).status).toBe(200);
    const worked = await issue('open');
    await people.technician.put(url(worked)).send({ status: 'in_progress' });
    await people.technician.post(url(worked, '/work-notes')).send({ text: 'Needs a new chain' });
    expect((await people.technician.post(url(worked, '/defer')).send(deferral())).status).toBe(200);
  });

  test('who starts with what: the starter roles', () => {
    const table = Object.fromEntries(['WORK_ON_ISSUES', 'RESOLVE_ISSUES', 'DEFER_ISSUES', 'CANCEL_OWN_REPORTS', 'EDIT_REPORTS', 'CORRECT_FIXES', 'MAKE_FIXES_PERMANENT', 'WRITE_HANDOVER']
      .map(key => [key, ['plant_manager', 'supervisor', 'technician', 'quality_tech', 'operator'].filter(role => starter(role).includes(key))]));
    expect(table).toEqual({
      WORK_ON_ISSUES: ['plant_manager', 'supervisor', 'technician', 'quality_tech'],
      RESOLVE_ISSUES: ['plant_manager', 'supervisor', 'technician', 'quality_tech'],
      // (the "fix" level holds deferring and making a fix permanent: the quality technician too)
      DEFER_ISSUES: ['plant_manager', 'supervisor', 'technician', 'quality_tech'],
      CANCEL_OWN_REPORTS: ['plant_manager', 'supervisor', 'technician', 'quality_tech', 'operator'],
      EDIT_REPORTS: ['plant_manager', 'supervisor'],
      CORRECT_FIXES: ['plant_manager', 'supervisor'],
      MAKE_FIXES_PERMANENT: ['plant_manager', 'supervisor', 'technician', 'quality_tech'],
      WRITE_HANDOVER: ['plant_manager', 'supervisor']
    });
  });
});
