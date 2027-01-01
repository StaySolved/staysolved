// tests/safety.test.js
// Safety (off by default): an incident from report to closed, and the dashboard numbers.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

// Target days a month and a little more ahead: a corrective action's target may not be past
const ahead = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const TARGET = ahead(30);
const LATER_TARGET = ahead(35);
const SafetyIncident = require('../models/SafetyIncident');

let app;
let admin;
const report = (overrides = {}) => ({
  reporterName: 'Maria Lopez',
  reporterRelationship: 'supervisor',
  // Today in the plant (tests run it in New York), just after midnight so it is never in the future
  dateOccurred: new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }),
  timeOccurred: '00:05',
  areaDescription: 'Line 1',
  location: 'Wrapper infeed',
  description: 'A loose guard panel fell off the wrapper infeed while the line was running.',
  immediateActions: 'Stopped the line and refitted the panel with both bolts.',
  incidentTypes: ['near_miss'],
  ...overrides
});

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { safety: true } });
});
afterAll(stopTestApp);

// The report form posts its answers as one form field, with photos beside it
const submit = data => admin.post('/api/safety/incidents').field('incidentData', JSON.stringify(data));

test('an incident is reported, investigated, given an action, and closed once the action is verified', async () => {
  const created = await submit(report());
  expect([200, 201]).toContain(created.status);
  const incident = created.body.data.incident;
  // 00:05 on that day in the plant, not midnight UTC of it
  expect(new Date(incident.dateOccurred).toISOString().slice(11, 16)).toMatch(/^0[45]:05$/);
  expect(incident.incidentNumber).toMatch(/^SI-\d{4}-\d{4}$/);
  const url = `/api/safety/incidents/${incident._id}`;

  const investigation = await admin.post(`${url}/investigation`).send({
    rootCause: 'unsafe_condition', contributingFactors: ['equipment_maintenance'],
    findings: 'The lower bolt was missing after the last clean-down; vibration shook the panel loose.'
  });
  expect(investigation.status).toBe(200);

  const me = (await admin.get('/api/auth/me')).body.data.user;
  const added = await admin.post(`${url}/corrective-actions`).send({
    action: 'Add the wrapper guard bolts to the clean-down checklist.', type: 'immediate',
    assignedTo: me.id || me._id, targetDate: TARGET, notes: 'Ask the sanitation lead.'
  });
  expect(added.status).toBeLessThan(300);
  // The kind is one of the plant's own list: an unknown one is refused
  const refused = await admin.post(`${url}/corrective-actions`).send({
    action: 'Paint the guard yellow, both sides.', type: 'someday', assignedTo: me.id || me._id, targetDate: TARGET
  });
  expect(refused.status).toBe(400);
  expect((await admin.get('/api/lists')).body.data.lists.find(list => list.key === 'corrective_action_kinds').entries.map(entry => entry.key)).toEqual(['immediate', 'short_term', 'long_term']);
  // It is an action hung on the incident: the plan, whose it is and the day are stored there
  const entry = added.body.data.incident.correctiveActions[0];
  const action = entry.action;
  expect(entry.type).toBe('immediate');
  expect(action).toMatchObject({
    what: 'Add the wrapper guard bolts to the clean-down checklist.', state: 'open', due: { date: TARGET },
    owner: { name: me.name }, about: { kind: 'safety' }, check: { asked: true }
  });
  expect(action.notes.map(note => note.text)).toEqual(['Ask the sanitation lead.']);
  // So it is in its owner's list
  const mine = (await admin.get('/api/actions?list=mine')).body.data.actions;
  expect(mine.map(one => one.what)).toContain(action.what);

  // Not closable while the action is open
  expect((await admin.put(`${url}/close`).send({})).status).toBeGreaterThanOrEqual(400);
  // Checked only once it is done
  expect((await admin.put(`${url}/corrective-actions/${action._id}`).send({ status: 'verified' })).status).toBe(409);
  expect((await admin.put(`${url}/corrective-actions/${action._id}`).send({ status: 'in_progress' })).status).toBe(400);

  // Done needs no date from the client: the server stamps who and when
  const completed = await admin.put(`${url}/corrective-actions/${action._id}`).send({ status: 'done' });
  expect(completed.status).toBe(200);
  expect(completed.body.data.action.doneAt).toBeTruthy();
  const shown = (await admin.get(url)).body.data.incident.correctiveActions[0].action;
  expect(shown.doneBy.name).toBe(me.name);
  // Done is not the end for an incident: still not closable until it is checked
  expect((await admin.put(`${url}/close`).send({})).status).toBeGreaterThanOrEqual(400);
  const verified = await admin.put(`${url}/corrective-actions/${action._id}`).send({ status: 'verified', effectiveness: 'effective' });
  expect(verified.status).toBe(200);
  expect(verified.body.data.action.check).toMatchObject({ by: { name: me.name }, effectiveness: 'effective' });
  // Another incident's action is not reached through this one
  expect((await admin.put(`${url}/corrective-actions/${'a'.repeat(24)}`).send({ status: 'done' })).status).toBe(404);

  const closed = await admin.put(`${url}/close`).send({});
  expect(closed.status).toBe(200);
  expect((await admin.get(url)).body.data.incident.status).toBe('closed');
});

test('the dashboard counts the period asked for, and one row per month', async () => {
  // One incident four months back, outside a 30-day view
  const old = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000);
  await SafetyIncident.create({ description: 'Old spill by the oven', location: 'Line 2', dateOccurred: old, reporterName: 'Sam', incidentTypes: ['environmental'] });
  expect((await submit(report({ incidentTypes: ['hazard'], hazardDetails: { hazardType: 'slip_hazard' }, description: 'Water pooling by the sink during sanitation, near the walkway.' }))).status).toBeLessThan(300);

  const day = offset => new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const recent = (await admin.get('/api/safety/analytics').query({ startDate: day(-30), endDate: day(0) })).body.data.analytics;
  // Today's incidents are inside a range that ends today
  expect(recent.totalStats[0].totalIncidents).toBe(2);
  expect(recent.byType.map(t => t._id).sort()).toEqual(['hazard', 'near_miss']);
  expect(recent.trends.length).toBe(1);
  expect(recent.trends[0].count).toBe(2);

  // The list's search box and type filter
  const list = async query => (await admin.get('/api/safety/incidents').query(query)).body.data.incidents;
  expect((await list({ q: 'pooling' })).map(i => i.incidentTypes[0])).toEqual(['hazard']);
  expect((await list({ q: 'wrapper infeed' })).length).toBe(2);
  expect((await list({ incidentTypes: 'environmental' })).length).toBe(1);
  expect((await list({ q: '(' })).length).toBe(0);
  expect((await list({ startDate: day(-1), endDate: day(0) })).length).toBe(2);

  const all = (await admin.get('/api/safety/analytics')).body.data.analytics;
  expect(all.totalStats[0].totalIncidents).toBe(3);
  expect(all.trends.length).toBe(2);
  expect((await admin.get('/api/safety/analytics').query({ startDate: 'soon' })).status).toBe(400);
});

test('viewing is not managing: no investigation, action or delete without the manage permission', async () => {
  const viewer = await createAgentWithPermissions(app, ['VIEW_SAFETY_INCIDENTS', 'CREATE_SAFETY_INCIDENTS']);
  const [incident] = (await admin.get('/api/safety/incidents')).body.data.incidents;
  const url = `/api/safety/incidents/${incident._id}`;
  expect((await viewer.post(`${url}/investigation`).send({ rootCause: 'human_error', findings: 'Someone forgot the second bolt after cleaning.' })).status).toBe(403);
  expect((await viewer.delete(url)).status).toBe(403);
  expect((await admin.delete(url)).status).toBe(200);
  expect((await admin.get(url)).status).toBe(404);
});

describe('the kinds of incident are the plant\'s list', () => {
  test('a kind of the plant\'s own counts as one of the seven: one that counts as an injury asks who was hurt', async () => {
    const slip = (await admin.post('/api/lists/incident_types/entries').send({ name: 'Slip or trip', means: 'injury' })).body.data;
    expect(slip).toMatchObject({ key: 'slip_or_trip', means: 'injury' });
    const noName = await submit(report({ incidentTypes: ['slip_or_trip'], individualName: '' }));
    expect(noName.status).toBe(400);
    expect(JSON.stringify(noName.body)).toContain('Individual name is required for injury incidents');
    const taken = await submit(report({ incidentTypes: ['slip_or_trip'], individualName: 'Ana Ruiz' }));
    expect(taken.status).toBe(200);
    const incident = await require('../models/SafetyIncident').findById((taken.body.data.incident || taken.body.data)._id).lean();
    expect(incident.incidentTypes).toEqual(['slip_or_trip']);
    // Not one of the plant's kinds: refused
    expect((await submit(report({ incidentTypes: ['earthquake'] }))).status).toBe(400);
  });
});

test('the assistant\'s look-up of incidents reads each corrective action: what, whose and when', async () => {
  const created = (await submit(report({ description: 'A forklift came round the blind corner too fast near the dock.' }))).body.data.incident;
  const me = (await admin.get('/api/auth/me')).body.data.user;
  await admin.post(`/api/safety/incidents/${created._id}/investigation`).send({ rootCause: 'unsafe_condition', contributingFactors: ['equipment_maintenance'], findings: 'No mirror at the corner.' });
  expect((await admin.post(`/api/safety/incidents/${created._id}/corrective-actions`).send({ action: 'Fit a convex mirror at the dock corner.', type: 'short_term', assignedTo: me.id || me._id, targetDate: LATER_TARGET })).status).toBeLessThan(300);
  const merlinTools = require('../services/merlinTools');
  const said = (await merlinTools.execute('query_data', { collection: 'safety_incidents' }, { permissions: ['VIEW_SAFETY_INCIDENTS'] })).result;
  const mine = said.items.find(one => one.incidentNumber === created.incidentNumber);
  expect(mine.correctiveActions[0]).toMatchObject({ type: 'short_term', action: { what: 'Fit a convex mirror at the dock corner.', state: 'open', due: { date: LATER_TARGET }, owner: { name: me.name } } });
});

describe('a near miss in two taps, and where it happened from the tree', () => {
  test('what could have happened and where: an incident of the plant\'s near-miss kind, at a line of the tree', async () => {
    const { createLine } = require('./helpers/fixtures');
    const line = await createLine(admin, 'Dock Line');
    expect((await admin.post('/api/safety/near-miss').send({ words: 'Short' })).status).toBe(400);
    expect((await admin.post('/api/safety/near-miss').send({ words: 'A pallet slid off the forks by the dock door.', area: '000000000000000000000001' })).status).toBe(400);
    const made = await admin.post('/api/safety/near-miss').send({ words: 'A pallet slid off the forks by the dock door.', area: String(line._id) });
    expect(made.status).toBe(201);
    const incident = await require('../models/SafetyIncident').findById(made.body.data.incident._id).lean();
    expect(incident).toMatchObject({ incidentTypes: ['near_miss'], areaDescription: 'Dock Line', description: 'A pallet slid off the forks by the dock door.', reporterName: expect.any(String), status: 'reported' });
    expect(String(incident.area)).toBe(String(line._id));
    // A full report can pick where from the tree too: the place's name becomes its words
    const full = await submit(report({ area: String(line._id), areaDescription: 'typed words' }));
    const stored = await require('../models/SafetyIncident').findById(full.body.data.incident._id).lean();
    expect(stored).toMatchObject({ areaDescription: 'Dock Line' });
    expect(String(stored.area)).toBe(String(line._id));
  });
});

describe('the injured person\'s and witnesses\' names', () => {
  const NAMES = /Ana Ruiz|Luis Peña/;
  let viewer;
  let incident;
  beforeAll(async () => {
    viewer = await createAgentWithPermissions(app, ['VIEW_SAFETY_INCIDENTS'], { email: 'names@test.local', roleKey: 'safety_names_viewer' });
    incident = (await submit(report({
      reporterName: 'Ana Ruiz', reporterRelationship: 'victim', injuredPersonSameAsReporter: true, individualName: 'Ana Ruiz',
      incidentTypes: ['injury'], description: 'Caught a finger on the infeed chain.', witnesses: [{ name: 'Luis Peña' }]
    }))).body.data.incident;
  });

  test('reach nobody who may only see incidents: not the list, the incident, the numbers or the export', async () => {
    for (const path of ['incidents', `incidents/${incident._id}`, 'analytics', 'incidents/export?format=csv', 'incidents/export?format=json']) {
      const res = await viewer.get(`/api/safety/${path}`);
      expect([path, res.status]).toEqual([path, 200]);
      expect([path, res.text.match(NAMES)]).toEqual([path, null]);
    }
    // (they are there for whoever manages incidents)
    expect((await admin.get(`/api/safety/incidents/${incident._id}`)).text).toMatch(NAMES);
    // The numbers are only numbers: no incident is sent with them
    const { analytics } = (await viewer.get('/api/safety/analytics')).body.data;
    expect(Object.keys(analytics).sort()).toEqual(['byStatus', 'byType', 'requiresEscalation', 'totalStats', 'trends']);
  });

  test('are left out of what the audit log keeps of a deleted incident', async () => {
    expect((await admin.delete(`/api/safety/incidents/${incident._id}`)).status).toBe(200);
    const AuditLog = require('../models/AuditLog');
    let entry = null;
    for (let tries = 0; !entry && tries < 30; tries += 1) {
      await new Promise(resolve => setTimeout(resolve, 100));
      entry = await AuditLog.findOne({ entityType: 'SafetyIncident', action: 'DELETE', entityName: incident.incidentNumber }).lean();
    }
    expect(entry.before).toMatchObject({ description: 'Caught a finger on the infeed chain.', namesHidden: true });
    expect(JSON.stringify(entry)).not.toMatch(NAMES);
    // The incident itself is kept whole
    expect(await SafetyIncident.findOne({ _id: incident._id, deletedAt: { $ne: null } }).lean()).toMatchObject({ individualName: 'Ana Ruiz' });
    // and keeps its number: the next report gets the one after it
    const next = await submit(report());
    expect(next.status).toBe(200);
    expect(next.body.data.incident.incidentNumber > incident.incidentNumber).toBe(true);
  });
});

test('the incidents as a spreadsheet: a name or a place someone typed never runs as a formula', async () => {
  await submit(report({ reporterName: '=HYPERLINK("https://elsewhere.example")', location: '@dock, door 2' }));
  const csv = await admin.get('/api/safety/incidents/export?format=csv');
  const lines = csv.text.split('\r\n');
  expect(lines[0]).toBe('Incident Number,Date Occurred,Types,Status,Reported By,Description,Location,Escalation Required');
  const line = lines.find(one => one.includes('elsewhere.example'));
  expect(line).toContain(`,near_miss,reported,"'=HYPERLINK(""https://elsewhere.example"")",`);
  expect(line).toContain(`,"'@dock, door 2",No`);
});

describe('a report holds what its form asks, and nothing else sent with it', () => {
  // What a hand-made request could add: a picture elsewhere, another record's photo, a finished investigation
  const extras = {
    photos: [{ url: 'https://elsewhere.example/x.png', cloudinaryId: 'uploads/staysolved-issues/issue-1.jpg' }],
    investigation: { rootCause: 'human_error', findings: 'Written by nobody' },
    correctiveActions: [{ action: '000000000000000000000001', type: 'immediate' }],
    reviewedBy: '000000000000000000000001', closedBy: '000000000000000000000001', closedDate: '2026-01-01', lastUpdatedBy: '000000000000000000000001',
    status: 'closed', incidentNumber: 'SI-1999-0001', deletedAt: '2026-01-01'
  };
  const held = async id => SafetyIncident.findById(id).lean();
  const expectNone = (incident) => {
    expect(incident).toMatchObject({ photos: [], correctiveActions: [], status: 'reported', deletedAt: null });
    expect(incident.incidentNumber).not.toBe('SI-1999-0001');
    for (const key of ['investigation', 'reviewedBy', 'closedBy', 'closedDate']) expect([key, incident[key]]).toEqual([key, undefined]);
  };

  test('on a new report, and on a change to one', async () => {
    const created = await submit(report(extras));
    expect(created.status).toBe(200);
    const id = created.body.data.incident._id;
    expectNone(await held(id));

    const me = (await admin.get('/api/auth/me')).body.data.user;
    const changed = await admin.put(`/api/safety/incidents/${id}`).field('incidentData', JSON.stringify(report({ ...extras, location: 'Wrapper outfeed' })));
    expect(changed.status).toBe(200);
    const incident = await held(id);
    expectNone(incident);
    expect(incident.location).toBe('Wrapper outfeed');
    // Who changed it is the person signed in
    expect(String(incident.lastUpdatedBy)).toBe(String(me.id || me._id));
  });
});
