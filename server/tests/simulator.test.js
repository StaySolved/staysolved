// tests/simulator.test.js
// The cookie plant pack builds, and its planted stories show up in the analytics
// the way its pack says.

const moment = require('moment-timezone');
const mongoose = require('mongoose');
const request = require('supertest');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { expectStates } = require('./helpers/simulatorStates');
const { buildPlant } = require('../simulator/engine');
const { getFacilityTimezone } = require('../config/timezone.config');
const pack = require('../simulator/packs/cookie');

// The plant is built as of the most recent Wednesday 2 PM, so every run (and CI)
// generates exactly the same history
const lastWednesday = moment.tz(getFacilityTimezone()).startOf('isoWeek').add(2, 'days').hour(14);
if (lastWednesday.isAfter(moment())) lastWednesday.subtract(1, 'week');
// SIM_NOW (an ISO date) builds as of another time, to check the stories hold on any day
const NOW = process.env.SIM_NOW ? new Date(process.env.SIM_NOW) : lastWednesday.toDate();

let app;
let agent;
let result;

beforeAll(async () => {
  app = await startTestApp();
  result = await buildPlant(pack, { password: 'Test-Pass-123!', now: NOW });
  agent = await createAdminAgent(app);
});

afterAll(stopTestApp);

const issues = query => agent.get('/api/analytics/issues').query({
  startDate: new Date(NOW.getTime() - 95 * 86400000).toISOString(), endDate: NOW.toISOString(), ...query
});

// The demo site's plant picker
describe('demo site', () => {
  const getDemo = async () => (await request(app).get('/api/demo')).body.data;

  afterEach(() => {
    delete process.env.DEMO_MODE;
    delete process.env.DEMO_PASSWORD;
  });

  test('is off unless DEMO_MODE is on and the simulator built the database', async () => {
    expect(await getDemo()).toEqual({ enabled: false });

    process.env.DEMO_MODE = 'true';
    // buildPlant alone leaves no marker (npm run seed adds it), like a real install
    expect(await getDemo()).toEqual({ enabled: false });
  });

  test('lists one person per role, and their sign-in works', async () => {
    await mongoose.connection.db.collection('simulator_runs').insertOne({ pack: 'cookie', startedAt: NOW, finishedAt: NOW });
    process.env.DEMO_MODE = 'true';
    process.env.DEMO_PASSWORD = 'Test-Pass-123!';

    const demo = await getDemo();
    expect(demo.enabled).toBe(true);
    expect(demo.plant.name).toBe(pack.name);
    expect(demo.logins.map(l => l.role)).toEqual(pack.roles.map(r => r.key));

    const operator = demo.logins.find(l => l.role === 'operator');
    const login = await request(app).post('/api/auth/login').send({ email: operator.email, password: demo.password });
    expect(login.status).toBe(200);
  });

  test('Merlin shows the recorded answers to the pack\'s questions, in their order', async () => {
    const fs = require('fs');
    const { recordingsPath } = require('../services/demoService');
    const [first, second] = pack.merlinQuestions;
    const recordings = JSON.stringify({
      answers: [
        { question: second, answer: 'Second answer' },
        { question: 'A question the pack no longer asks', answer: 'Dropped' },
        { question: first, answer: 'First answer', toolResults: [{ tool: 'get_statistics' }] }
      ]
    });
    const realRead = fs.readFileSync;
    const read = jest.spyOn(fs, 'readFileSync').mockImplementation((file, ...rest) => (
      file === recordingsPath('cookie') ? recordings : realRead(file, ...rest)
    ));
    try {
      const getMerlin = async () => (await request(app).get('/api/demo/merlin')).body.data.answers;
      expect(await getMerlin()).toEqual([]);

      process.env.DEMO_MODE = 'true';
      expect(await getMerlin()).toEqual([
        { question: first, answer: 'First answer', toolResults: [{ tool: 'get_statistics' }] },
        { question: second, answer: 'Second answer', toolResults: [] }
      ]);
    } finally {
      read.mockRestore();
    }
  });
});

describe('cookie plant', () => {
  test('builds the plant and about 13 weeks of history', async () => {
    expect(result.issues).toBeGreaterThan(400);
    expect(result.changeovers).toBeGreaterThan(40);
    expect(result.logins).toHaveLength(pack.users.length);

    const settings = (await agent.get('/api/plant-settings')).body.data.settings;
    expect(settings.terminology.line.singular).toBe('Line');
    expect(settings.modules.parameters).toBe(true);

    const lines = (await agent.get('/api/lines')).body.data.lines;
    expect(lines.map(m => m.name).sort()).toEqual(['Line 1', 'Line 2', 'Line 3']);

    const ChangeoverExecution = require('../models/ChangeoverExecution');
    const ids = await ChangeoverExecution.distinct('changeoverId');
    ids.forEach(id => expect(id).toMatch(/^CHG-\d{8}-LINE-[123](-\d+)?$/));
  });

  test('has a crew for each shift, who reports to whom and the role above, and stamps each issue with its crew', async () => {
    const User = require('../models/User');
    const Role = require('../models/Role');
    const Crew = require('../models/Crew');
    const Issue = require('../models/Issue');
    const crews = await Crew.find({}).sort({ order: 1 }).lean();
    expect(crews.map(crew => [crew.name, crew.shift])).toEqual([['A', 'first'], ['B', 'second'], ['C', 'third']]);
    // (the plant's own people: the test's own administrator is not one of them)
    const people = await User.find({ email: /@cookie\.staysolved\.com$/ }).populate('dynamicRole', 'key').populate('reportsTo', 'name').populate('crew', 'name').lean();
    const of = name => people.find(person => person.name === name);
    // Nobody but the administrator and the plant manager reports to nobody
    expect(people.filter(person => !person.reportsTo).map(person => person.name).sort()).toEqual(['Demo Admin', 'Maria Lopez']);
    expect(of('Dan Brooks').reportsTo.name).toBe('Maria Lopez');
    expect(of('Ana Silva').reportsTo.name).toBe('Maria Lopez');
    // An operator and a technician to their shift's supervisor, in that shift's crew, with no shift of their own
    for (const person of people.filter(one => ['operator', 'technician'].includes(one.dynamicRole.key))) {
      const supervisor = people.find(one => one.dynamicRole.key === 'supervisor' && String(one.crew?._id) === String(person.crew?._id));
      expect([person.name, person.reportsTo.name]).toEqual([person.name, supervisor.name]);
      expect(person.shift).toBeUndefined();
    }
    expect(of('Dan Brooks').standIn).toBeTruthy();
    const above = Object.fromEntries((await Role.find({}).populate('reportsTo', 'key').lean()).map(role => [role.key, role.reportsTo?.key || null]));
    expect(above).toMatchObject({ operator: 'supervisor', technician: 'supervisor', supervisor: 'plant_manager', quality_tech: 'plant_manager', plant_manager: null });
    // Each issue's crew is the one of the shift it was stamped with
    const byShift = Object.fromEntries(crews.map(crew => [crew.shift, crew.name]));
    const issues = await Issue.find({}).select('shiftKey crew').lean();
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.filter(issue => issue.crew?.name !== byShift[issue.shiftKey])).toEqual([]);
  });

  test('has calls of other kinds over the last two weeks, closed with no fix and counted apart, and one open', async () => {
    const Issue = require('../models/Issue');
    const others = await Issue.find({ isProblem: false }).lean();
    expect(others.length).toBeGreaterThan(10);
    expect(new Set(others.map(call => call.kind.name))).toEqual(new Set(['Need help', 'Waiting for material', 'Need quality', 'Cleared it myself']));
    expect(others.filter(call => call.status !== 'resolved').map(call => call.kind.name)).toEqual(['Need quality']);
    expect(others.filter(call => call.resolution?.rootCause || call.problem)).toEqual([]);
    expect(Math.min(...others.map(call => call.createdAt))).toBeGreaterThanOrEqual(NOW.getTime() - 15 * 86400000);
    // Issue Analytics lists them by kind, apart from the problems
    const res = await issues({});
    expect(res.status).toBe(200);
    const listed = res.body.data.summary?.otherCalls || res.body.data.otherCalls;
    expect(listed.map(row => row.name).sort()).toEqual(['Cleared it myself', 'Need help', 'Need quality', 'Waiting for material']);
    expect(listed.find(row => row.name === 'Need quality').open).toBe(1);
  });

  test('has the pack\'s actions: owned, due (one late), on a line or on their own, and one done', async () => {
    const res = await agent.get('/api/actions').query({ list: 'all' });
    expect(res.status).toBe(200);
    // (beside those hung on a problem-solving record or a kaizen being put in place)
    const open = res.body.data.actions.filter(action => !['problem_solving', 'kaizen'].includes(action.about?.kind));
    expect(open.map(action => action.what).sort()).toEqual(pack.stories.actions.filter(one => one.doneDaysAgo === undefined).map(one => one.what).sort());
    expect(open.find(action => action.what.startsWith('Order two spare')).about.name).toBe('Line 2');
    const late = await agent.get('/api/actions').query({ list: 'overdue' });
    // The plant is built on a fixed day and "overdue" is judged on today's: the one due two
    // days before it is late, and so is any other whose day has passed since
    const today = require('../config/timezone.config').plantToday();
    const names = late.body.data.actions.map(action => action.owner.name);
    expect(names).toContain('Tom Ward');
    expect(late.body.data.actions.every(action => action.due.date < today)).toBe(true);
    const closed = await agent.get('/api/actions').query({ list: 'closed' });
    expect(closed.body.data.actions.filter(action => action.about?.kind !== 'kaizen').map(action => [action.what, action.doneBy.name])).toEqual([['Label the allergen cleaning kit on Line 3', 'Ana Silva']]);
  });

  test('has the checklist every changeover asks for as it starts, each step with its minutes and what it waits for', async () => {
    const CheckPlan = require('../models/CheckPlan');
    const plans = await CheckPlan.find({ kind: 'changeover' }).lean();
    expect(plans.map(plan => [plan.name, plan.when.event, plan.when.changeoverKind])).toEqual([['Die change', 'changeover', null]]);
    const nameOf = key => plans[0].fields.find(step => step.key === key)?.name;
    expect(plans[0].fields.map(step => [step.name, step.minutes, (step.after || []).map(nameOf)])).toEqual([
      ['Stop the line and lock it out', 5, []],
      ['Clean the depositor and the belt', 15, ['Stop the line and lock it out']],
      ['Swap the die', 15, ['Stop the line and lock it out']],
      ['Set the recipe for the next product', 5, ['Swap the die']],
      ['Check the first tray off the oven', 5, ['Clean the depositor and the belt', 'Set the recipe for the next product']]
    ]);
  });

  test('has trades for its technicians, who is on call this week and next, and the notes the last shift handed over', async () => {
    const User = require('../models/User');
    const techs = await User.find({ email: /@cookie\.staysolved\.com$/, trades: { $ne: [] } }).populate('trades', 'name').lean();
    expect(techs.map(tech => [tech.name, tech.trades.map(trade => trade.name)]).sort()).toEqual([['Grace Kim', ['Electrical']], ['Luis Ortega', ['Mechanical']], ['Ray Nolan', ['Mechanical']], ['Sam Patel', ['Mechanical']]]);
    const OnCall = require('../models/OnCall');
    const onCall = await OnCall.find({}).populate('trade', 'name').lean();
    expect(onCall).toHaveLength(4);
    expect(new Set(onCall.map(one => one.week)).size).toBe(2);
    const ShiftHandover = require('../models/ShiftHandover');
    const notes = await ShiftHandover.find({}).lean();
    expect(notes.map(note => [note.about.kind, note.about.name, note.note]).sort()).toEqual([
      ['line', 'Line 3', pack.stories.handover.line.note],
      ['plant', '', pack.stories.handover.plant],
      ['trade', 'Mechanical', pack.stories.handover.trade.note]
    ]);
    // All three are the last finished shift's by the plant's own shifts: the one the Shift Report opens on
    const { lastFinishedShift } = require('../config/timezone.config');
    const last = lastFinishedShift(NOW);
    expect([...new Set(notes.map(note => `${note.shiftDate} ${note.shiftKey}`))]).toEqual([`${last.date} ${last.key}`]);
  });

  test('has a product being introduced, with a trial run of it planned next on one line, in no history', async () => {
    const Product = require('../models/Product');
    const Run = require('../models/Run');
    const Issue = require('../models/Issue');
    const product = await Product.findOne({ productName: pack.stories.introducing.product }).populate('stage', 'kind').lean();
    expect(product.stage.kind).toBe('introducing');
    const runs = await Run.find({ 'products.product': product._id }).populate('line', 'name').lean();
    expect(runs.map(run => [run.state, run.trial, run.number, run.line.name])).toEqual([['next', true, 'TRIAL-01', 'Line 1']]);
    expect(await Issue.countDocuments({ trial: true })).toBe(0);
  });

  test('has 6S audits and safety incidents for when those modules are switched on', async () => {
    const Check = require('../models/Check');
    const SafetyIncident = require('../models/SafetyIncident');
    // (a 6S audit is a check of the kind "audit")
    expect(await Check.countDocuments({ kind: 'audit' })).toBeGreaterThan(10);
    const incidents = await SafetyIncident.find().lean();
    expect(incidents.length).toBeGreaterThanOrEqual(6);
    expect(new Set(incidents.map(i => i.incidentNumber)).size).toBe(incidents.length);
    expect(incidents.some(i => i.correctiveActions.length > 0 && i.investigation?.rootCause)).toBe(true);
    // Each corrective action is an action hung on its incident, owned and dated
    const Action = require('../models/Action');
    const hung = await Action.find({ 'about.kind': 'safety' }).lean();
    expect(hung.length).toBe(incidents.reduce((sum, i) => sum + i.correctiveActions.length, 0));
    expect(hung.every(a => a.owner?.name && a.due?.date && a.check?.asked)).toBe(true);
    expect(hung.some(a => a.state === 'done' && a.check.at)).toBe(true);
  });

  test('6S trends run oldest first, each audit with its score and a score under every heading', async () => {
    const res = await agent.get('/api/checks/scores?kind=audit');
    expect(res.status).toBe(200);
    const { plans, headings } = res.body.data;
    expect(plans.length).toBe(3);
    plans.forEach((plan) => {
      expect(plan.target).toBe(80);
      expect(plan.checks.length).toBeGreaterThan(1);
      const dates = plan.checks.map(check => new Date(check.doneAt).getTime());
      expect(dates).toEqual([...dates].sort((a, b) => a - b));
      plan.checks.forEach(check => expect(Object.keys(check.scores)).toEqual(['Sort', 'Set in order', 'Shine', 'Standardize', 'Sustain', 'Safety']));
    });
    expect(Object.keys(headings)).toHaveLength(6);
  });

  test('story 1: night shift takes about twice as long', async () => {
    const { byShift } = (await issues()).body.data;
    const [first, , third] = byShift;
    expect(third.fix.median).toBeGreaterThan(first.fix.median * 1.6);
    expect(third.respond.median).toBeGreaterThan(first.respond.median * 2);
  });

  test('story 1 shows as waits for parts: every night issue with the crib note waited, and analytics counts it apart', async () => {
    const Issue = require('../models/Issue');
    const withNote = await Issue.find({ status: 'resolved', 'workNotes.text': pack.nightWaitNote }).lean();
    expect(withNote.length).toBeGreaterThan(40);
    withNote.forEach(i => {
      const note = i.workNotes.find(n => n.text === pack.nightWaitNote);
      expect(i.partsWait.waits[0].startedAt.getTime()).toBe(note.createdAt.getTime());
    });

    // Analytics counts every one of them, on every line. The waits are hours in all,
    // and well under the time those fixes took (the one still open runs up to today)
    const waited = await Issue.find({ status: 'resolved', 'partsWait.waits.0': { $exists: true } }).lean();
    const minutes = (from, to) => (to - from) / 60000;
    const waitedMinutes = waited.reduce((sum, i) => sum + minutes(i.partsWait.waits[0].startedAt, i.partsWait.waits[0].endedAt), 0);
    expect(waitedMinutes).toBeGreaterThan(withNote.length * 10);
    expect(waitedMinutes).toBeLessThan(waited.reduce((sum, i) => sum + minutes(i.inProgressAt, i.resolvedAt), 0) * 0.7);
    // (built as of a time still to come, the open wait has not started and is not counted)
    const { partsWait } = (await issues()).body.data;
    expect(partsWait.issues - waited.length).toBe(NOW <= new Date() ? 1 : 0);
    expect(partsWait.minutes).toBeGreaterThanOrEqual(Math.floor(waitedMinutes));
    expect(partsWait.byLine.map(m => m.label).sort()).toEqual(['Line 1', 'Line 2', 'Line 3']);
  });

  test('the states laid over the history: two temporary fixes in place and one made permanent, a corrected fix, one issue waiting now', async () => {
    const { inPlace, waiting } = await expectStates(pack, NOW);

    // The board counts the temporary fixes per line and says which issue is waiting
    const board = (await agent.get('/api/dashboard/lines')).body.data.lines;
    const counts = Object.fromEntries(board.map(m => [m.name, m.temporaryFixCount]));
    expect(counts).toEqual({ 'Line 1': 0, 'Line 2': 1, 'Line 3': 1 });
    const line1 = board.find(m => m.name === 'Line 1');
    expect(line1.inProgressIssues.filter(i => i.waitingForParts).map(i => i.description)).toEqual(['Conveyor stopped']);

    // The lists behind the Shift Report's cards, the one longest in place first
    const listed = (await agent.get('/api/lines/temporary-fixes')).body.data.fixes;
    expect(listed.map(f => String(f._id)).sort()).toEqual(inPlace.map(i => String(i._id)).sort());
    expect(listed.map(f => [f.line.name, f.rootCause, f.needs])).toEqual([
      ['Line 2', 'Dirty or misaligned sensor', 'A new sensor bracket. The cracked one is held with a cable tie.'],
      ['Line 3', 'Dirty or misaligned sensor', 'A new cable for the jam sensor. Its connector is cracked and taped.']
    ]);
    expect(listed[1].problem).toBe('Product jam');
    // The older one has been there for about three weeks, not for months
    const daysInPlace = fix => (NOW - new Date(fix.fixedAt)) / 86400000;
    expect(daysInPlace(listed[0])).toBeGreaterThanOrEqual(18);
    expect(daysInPlace(listed[0])).toBeLessThan(35);
    expect(daysInPlace(listed[1])).toBeLessThan(14);
    const waitingNow = (await agent.get('/api/lines/waiting-for-parts')).body.data.waiting;
    expect(waitingNow.map(w => [String(w._id), w.line.name, w.note])).toEqual(waiting.map(i => [String(i._id), 'Line 1', 'Conveyor motor fuse']));
  });

  test('story 2: Monday 8-10 AM is the busiest time', async () => {
    const { heatmap } = (await issues()).body.data;
    const top = [...heatmap].sort((a, b) => b.count - a.count).slice(0, 2);
    top.forEach(cell => expect(cell).toMatchObject({ weekday: 1 }));
    top.forEach(cell => expect([8, 9]).toContain(cell.hour));
  });

  test('story 3: the Line 2 oven is its worst station while its PM is skipped, then recovers', async () => {
    const { buildCalendar } = require('../simulator/engine');
    const { weekZero } = buildCalendar(pack, NOW);
    const week = n => weekZero.clone().add(n, 'weeks').toISOString();
    const lines = (await agent.get('/api/lines')).body.data.lines;
    const line2 = lines.find(m => m.name === 'Line 2')._id;

    const during = (await issues({ lineId: line2, startDate: week(7), endDate: week(11) })).body.data;
    expect(during.byLine[0].stations[0].label).toBe('Oven');

    const ovenId = during.byLine[0].stations[0].id;
    const ovenBefore = (await issues({ lineId: line2, stationId: ovenId, startDate: week(0), endDate: week(7) })).body.data.summary.issues;
    const ovenDuring = during.byLine[0].stations[0].count;
    const ovenAfter = (await issues({ lineId: line2, stationId: ovenId, startDate: week(11) })).body.data.summary.issues;
    // Weekly rate: 7 weeks before, 4 weeks during, up to 2 weeks after
    expect(ovenDuring / 4).toBeGreaterThan((ovenBefore / 7) * 2.5);
    expect(ovenAfter / 2).toBeLessThan(ovenDuring / 4);
  });

  test('Merlin reads the newer records: what waits for parts, temporary fixes, whether fixes held and the suggested PM tasks', async () => {
    const merlinTools = require('../services/merlinTools');
    const as = permissions => ({ permissions });
    const run = async (tool, args, permissions = ['VIEW_LINES', 'MANAGE_CHECKS']) => (await merlinTools.execute(tool, args, as(permissions))).result;

    // One line at a glance
    const line1 = await run('get_line_context', { lineName: 'Line 1', include: ['issues'] });
    const waiting = line1.activeIssues.issues.filter(i => i.waiting);
    expect(waiting.map(i => [i.description, i.waiting.for, i.waiting.note])).toEqual([['Conveyor stopped', 'parts', 'Conveyor motor fuse']]);
    expect(line1.temporaryFixes.count).toBe(0);
    expect((await run('get_line_context', { lineName: 'Line 2', include: ['issues'] })).temporaryFixes).toMatchObject({
      count: 1,
      fixes: [{ rootCause: 'Dirty or misaligned sensor', properFixNeeds: 'A new sensor bracket. The cracked one is held with a cable tie.' }]
    });

    // The same numbers as Issue Analytics
    const page = (await issues({ startDate: new Date(Date.now() - 95 * 86400000).toISOString(), endDate: undefined })).body.data;
    const byCause = await run('get_statistics', { domain: 'issues', groupBy: 'rootCause', days: 95 });
    expect(byCause.breakdown[0]).toMatchObject({ label: 'Worn infeed guide', cameBackWithinWeek: page.byRootCause[0].cameBackWithinWeek });
    expect(byCause.breakdown[0].cameBackWithinWeek).toBeGreaterThan(0);
    expect(byCause.summary.waitingForParts).toEqual({ issues: page.partsWait.issues, totalMin: page.partsWait.minutes });
    expect(byCause.summary.waitingForParts.issues).toBeGreaterThan(40);

    // The suggested PM tasks, by the PM Overview's rule and for the people who see them there
    const { getSuggestions } = require('../services/pmSuggestionService');
    const rule = await getSuggestions();
    const suggested = await run('get_statistics', { domain: 'pm_suggestions' });
    expect(suggested.openSuggestions.count).toBe(rule.open.length);
    expect(suggested.openSuggestions.suggestions[0]).toEqual({
      line: rule.open[0].line.name, rootCause: rule.open[0].rootCause.label, timesFixed: rule.open[0].times,
      mostOftenSeenAs: rule.open[0].problem, suggestedFrequency: rule.open[0].frequency
    });
    expect((await run('get_statistics', { domain: 'pm_suggestions' }, ['VIEW_LINES'])).error).toMatch(/Insufficient permissions/);
    await agent.put('/api/plant-settings/modules').send({ modules: { pm: false } });
    try {
      expect((await run('get_statistics', { domain: 'pm_suggestions' })).error).toMatch(/turned off/);
    } finally {
      await agent.put('/api/plant-settings/modules').send({ modules: { pm: true } });
    }

    // A proposal about an issue names its line, so its card can open that line's window
    const Issue = require('../models/Issue');
    const issue = await Issue.findOne({ status: 'open' }).lean();
    const proposal = await run('propose_issue_update', { issueId: String(issue._id), suggestedAction: 'add_note', details: 'x', rationale: 'y' });
    expect(proposal).toMatchObject({ proposalType: 'issue_update', lineId: String(issue.line) });
    expect(await run('propose_issue_update', { issueId: 'not-an-id', suggestedAction: 'add_note', details: 'x', rationale: 'y' })).not.toHaveProperty('lineId');
  });

  test('Merlin can compare the stations of a line and list one station\'s issues', async () => {
    const { handleGetStatistics, handleQueryData } = require('../services/merlinToolHandlers');

    const stats = await handleGetStatistics({ domain: 'issues', groupBy: 'line', lineName: 'Line 2', days: 100 });
    const stations = JSON.stringify(stats);
    expect(stations).toContain('"station":"Oven"');

    const oven = await handleQueryData({ collection: 'issues', filters: { line: 'Line 2', station: 'Oven' }, limit: 25 });
    expect(oven.count).toBeGreaterThan(0);
    oven.items.forEach((issue) => {
      expect(issue.station.name).toBe('Oven');
      expect(issue.line.name).toBe('Line 2');
    });

    const missing = await handleQueryData({ collection: 'issues', filters: { station: 'No such station' } });
    expect(missing.count).toBe(0);
  });

  test('Merlin finds past fixes by any wording, what is active now, and the team without contact details', async () => {
    const { handleQueryData, handleGetStatistics } = require('../services/merlinToolHandlers');

    // Plural and -ing words still match the problem names; root causes and actions are named
    const film = await handleQueryData({ collection: 'issues', filters: { line: 'Line 3', description: 'film breaks', status: 'resolved' } });
    expect(film.total).toBeGreaterThanOrEqual(10);
    expect(JSON.stringify(film.items)).toContain('Realigned');
    const burner = await handleQueryData({ collection: 'issues', filters: { description: 'burner flaming out', status: 'resolved' } });
    expect(burner.total).toBeGreaterThan(0);

    const active = await handleQueryData({ collection: 'issues', filters: { status: 'active' } });
    expect(active.total).toBeGreaterThanOrEqual(4);
    active.items.forEach(issue => expect(['open', 'in_progress']).toContain(issue.status));

    const team = await handleQueryData({ collection: 'people', filters: { role: 'maintenance' } });
    expect(team.people.map(p => p.name).sort()).toEqual(['Grace Kim', 'Luis Ortega', 'Ray Nolan', 'Sam Patel']);
    expect(team.people.find(p => p.name === 'Ray Nolan').shift).toMatch(/^Third Shift/);
    expect(JSON.stringify(team)).not.toMatch(/@|password/i);

    // What fixed it before: summarised across every matching fix, not only the listed ones
    const conveyor = await handleQueryData({ collection: 'issues', filters: { line: 'Line 1', station: 'Cooling Conveyor', status: 'resolved' } });
    expect(conveyor.pastFixes.some(f => f.problem === 'Conveyor stopped' && f.actions.length > 0)).toBe(true);

    // Without Atlas search, search_everything falls back to the words of the question
    const { handleSearchEverything } = require('../services/merlinToolHandlers');
    const found = await handleSearchEverything({ query: 'Line 2 oven burner flaming out', lineName: 'Line 2', sources: ['issues'], limit: 5 });
    expect(found.similarIssues.pastFixes[0].problem).toBe('Burner flame out');

    // Similar issues and knowledge on plain MongoDB: one vector search fails, then word matching
    const { llmRouter } = require('../services/llm');
    const embeddingService = require('../services/embeddingService');
    let embeddings = 0;
    llmRouter.registerProvider('openai', {
      providerName: 'openai',
      embed: async () => { embeddings += 1; return new Array(1536).fill(0); }
    });
    try {
      const similar = await embeddingService.searchSimilarIssues('film breaks on the wrapper', 5);
      expect(similar.length).toBeGreaterThan(0);
      expect(similar[0].description).toBe('Film break');
      expect(similar[0].line.name).toMatch(/^Line /);
      expect(similar[0].score).toBeGreaterThan(0);
      await embeddingService.searchSimilarIssues('burner flame out', 5);
      expect(embeddings).toBe(1); // known to be missing after the first try: no more embedding calls
    } finally {
      llmRouter.providers.clear();
      embeddingService._vectorSearchMissing = undefined;
    }

    // "open" means not fixed yet, as people say it
    const open = await handleQueryData({ collection: 'issues', filters: { status: 'open' } });
    expect(open.items.some(i => i.status === 'in_progress')).toBe(true);

    const noLine = await handleGetStatistics({ domain: 'issues', lineName: 'Line 4' });
    expect(noLine.message).toContain('Line 1, Line 2, Line 3');
    const dataRetrievalService = require('../services/dataRetrievalService');
    const unknown = await dataRetrievalService._unknownLines(['Line 4', 'Line 2', 'the oven']);
    expect(unknown.notInThisPlant).toEqual(['Line 4']);
    // Found in the question itself, with the plant's word for a line
    expect(await dataRetrievalService._lineMentions('How many issues did line 4 and Machine 7 have?')).toEqual(['line 4', 'Machine 7']);

    // The allergen changeover's weekly times, as on the Changeover Dashboard
    const changeovers = await handleGetStatistics({ domain: 'changeovers', lineName: 'Line 3', days: 95 });
    expect(changeovers.byChangeoverType.some(t => t.type === 'PB Die \u2192 Choc Chip Die 3' && t.weeks.length > 5)).toBe(true);

    const recent = changeovers.byChangeoverType.flatMap(t => t.weeks).filter(w => w.which === 'last week');
    expect(recent.length).toBeGreaterThan(0);

    // Week by week: whole weeks, with the recent ones named
    const weeks = await handleGetStatistics({ domain: 'issues', groupBy: 'week', days: 14 });
    // The plant is built as of last Wednesday, and Merlin names weeks by today's date. On a
    // Monday or Tuesday that Wednesday is in last week, so the plant has nothing this week
    // yet and the row is rightly absent. (This failed every Monday and Tuesday.)
    const builtThisWeek = !moment.tz(NOW, getFacilityTimezone()).isBefore(moment.tz(getFacilityTimezone()).startOf('isoWeek'));
    expect(weeks.breakdown.map(w => w.which)).toEqual(['the week before last', 'last week', ...(builtThisWeek ? ['this week (so far)'] : [])]);
    const analytics = require('../services/issueAnalyticsService');
    const monday = moment.tz(getFacilityTimezone()).startOf('isoWeek');
    const lastWeek = await analytics.getIssueAnalytics({
      startDate: monday.clone().subtract(1, 'week').toISOString(), endDate: monday.toISOString()
    });
    expect(weeks.breakdown[1].count).toBe(lastWeek.summary.issues);

    // "The last 4 full weeks" leaves out the week in progress
    const fourWeeks = await handleGetStatistics({ domain: 'issues', groupBy: 'line', weeks: 4 });
    const full = await analytics.getIssueAnalytics({
      startDate: monday.clone().subtract(4, 'weeks').toISOString(), endDate: monday.toISOString()
    });
    expect(fourWeeks.summary.totalIssues).toBe(full.summary.issues);
    expect(fourWeeks.period).toMatch(/last 4 whole weeks/);
  });

  test('story 4: the metal detector quality hold, scrapped, among smaller holds', async () => {
    const story = pack.stories.qualityHold;
    const metal = await mongoose.model('Issue').findOne({ description: story.problem }).populate('qualityHold').lean();
    expect(metal.isQualityRelated).toBe(true);
    expect(metal.qualityHold).toMatchObject({ productOnHold: 'yes', disposition: { status: 'scrap' } });
    expect(metal.qualityHold.productDispositions[0]).toMatchObject({ productName: story.product, dispositions: [{ status: 'scrap', quantity: story.holdQuantity }] });

    // The other holds fill Quality Trends: one a day, every kind of disposition, and one
    // caught before any product was held
    // with the holds placed with no issue: two still waiting for a decision
    const others = pack.stories.otherHolds;
    const placed = pack.stories.placedHolds;
    const { summary, trends, dispositionBreakdown, holdTimeMetrics } = (await agent.get('/api/quality/analytics').query({ dateRange: '90' })).body.data;
    expect(summary.totalQualityIssues).toBe(1 + others.length + placed.length);
    expect(summary.productNotOnHold).toBe(1);
    expect(summary.pendingDisposition).toBe(placed.filter(hold => !hold.dispositions).length);
    expect(trends.length).toBeGreaterThanOrEqual(1 + others.length + placed.length - 1);
    expect(dispositionBreakdown.map(d => d.status).sort()).toEqual(['mixed', 'released', 'returned_supplier', 'rework', 'scrap']);
    expect(Number(holdTimeMetrics.maxHoldTimeHours)).toBeGreaterThan(24);
  });

  test('what the plant did with what the app showed it: each role opens on its page, the night handover was written as its shift ended, the worn guide is a PM task, one person fixes the Line 2 burner, the numbers have targets', async () => {
    const roles = await mongoose.model('Role').find({}).select('key startPage').lean();
    expect(Object.fromEntries(roles.map(role => [role.key, role.startPage]))).toMatchObject({ plant_manager: '/numbers', supervisor: '/shift-report', quality_tech: '/quality' });

    const notes = await mongoose.model('ShiftHandover').find({}).lean();
    const { lastFinishedShift, SHIFTS, getFacilityTimezone } = require('../config/timezone.config');
    const last = lastFinishedShift(NOW);
    const ended = require('moment-timezone').tz(last.date, getFacilityTimezone()).add(Math.round(SHIFTS[last.key].end * 60), 'minutes').toDate();
    for (const note of notes) {
      expect(note.updatedAt <= ended).toBe(true);
      expect(note.updatedAt > new Date(ended.getTime() - 60 * 60000)).toBe(true);
    }

    const { getSuggestions } = require('../services/pmSuggestionService');
    const { open, added } = await getSuggestions();
    const taken = pack.stories.pmTaken;
    expect(added.map(row => row.line.name).sort()).toEqual(['Line 1', 'Line 2', 'Line 3']);
    expect(added.every(row => row.rootCause.key === taken.cause && row.timesBefore >= 3 && row.plan?.name === taken.check)).toBe(true);
    expect(open.some(row => row.rootCause.key === taken.cause)).toBe(false);

    const { getKnowledgeReport } = require('../services/issueAnalyticsService');
    const burner = (await getKnowledgeReport({})).rows.find(row => row.line === 'Line 2' && row.problem === 'Burner flame out');
    expect(burner).toMatchObject({ onePerson: true });
    expect(burner.people[0].name).toBe('Grace Kim');

    const numbers = (await agent.get('/api/numbers').query({ days: 28 })).body.data.numbers;
    const judged = numbers.filter(number => number.meets !== null && number.meets !== undefined);
    expect(judged.length).toBeGreaterThanOrEqual(8);
    expect(judged.some(number => number.meets) && judged.some(number => !number.meets)).toBe(true);
  });

  test('problem solving, kaizen and document control are on, each with its records, and the roles that use them have them', async () => {
    const { modules } = (await mongoose.model('PlantSettings').findOne({}).lean());
    expect(modules).toMatchObject({ problem_solving: true, kaizen: true, documents: true });
    const manager = await mongoose.model('Role').findOne({ key: 'plant_manager' }).populate('permissions', 'key').lean();
    expect(manager.permissions.map(one => one.key)).toEqual(expect.arrayContaining(['VIEW_PROBLEM_SOLVING', 'VIEW_KAIZEN', 'VIEW_DOCUMENTS']));

    // The worn guide open with its calls and actions; the film break closed, its cause the splice, and not back since
    const open = (await agent.get('/api/problem-solving').query({ state: 'open' })).body.data.records;
    const closed = (await agent.get('/api/problem-solving').query({ state: 'closed' })).body.data.records;
    expect(open).toHaveLength(2);
    expect(closed).toHaveLength(1);
    const guide = (await agent.get(`/api/problem-solving/${open.find(one => /infeed guide/.test(one.title))._id}`)).body.data;
    expect(guide.calls.length).toBeGreaterThan(10);
    expect(guide.actions).toHaveLength(2);
    expect(guide.changed[0]).toMatchObject({ kind: 'check' });
    const film = (await agent.get(`/api/problem-solving/${closed[0]._id}`)).body.data;
    expect(film.cause.rootCause).toBe(pack.stories.repeatProblem.rightCause);
    expect(film.closed.confirmedBy.name).not.toBe(film.owner.name);
    expect(film.cameBack).toBe(0);
    const complaint = (await agent.get(`/api/problem-solving/${open.find(one => one.source === 'customer')._id}`)).body.data;
    expect(complaint.holds).toHaveLength(1);
    expect(complaint.containment.kind).toBe('hold');

    // Kaizen at every stage; the one done says what it saved
    const { kaizens } = (await agent.get('/api/kaizen')).body.data;
    expect(new Set(kaizens.map(one => one.status))).toEqual(new Set(['pending', 'approved', 'in_progress', 'completed']));
    expect((await agent.get('/api/kaizen/stats')).body.data.saved).toEqual([expect.objectContaining({ amount: 55, count: 1 })]);

    // Documents written in the app: the version in use of each, one with an older version, read by some
    const { documents } = (await agent.get('/api/documents/documents/all')).body.data;
    expect(documents.map(one => one.title).sort()).toEqual(pack.stories.documents.map(one => one.title).sort());
    expect(documents.every(one => one.contentType === 'authored' && one.mustRead.length > 0)).toBe(true);
    expect(await mongoose.model('AssetDocument').countDocuments({ isLatestVersion: false })).toBe(1);
    expect(await mongoose.model('DocumentRead').countDocuments({})).toBe(pack.stories.documents.reduce((sum, one) => sum + one.readBy.length, 0));
  });

  test('story 5: the allergen changeover gets about twice as fast', async () => {
    const { types } = (await agent.get('/api/changeovers/analytics/times').query({ days: 95 })).body.data;
    const allergen = types.find(t => t.type === 'PB Die → Choc Chip Die 3');
    expect(allergen).toBeDefined();
    // Weeks 0-6 against weeks 7 on (week 7 starts 7 weeks after the first week shown)
    const { buildCalendar } = require('../simulator/engine');
    const week7 = buildCalendar(pack, NOW).weekZero.clone().add(7, 'weeks').format('YYYY-MM-DD');
    const avg = list => list.reduce((sum, w) => sum + w.medianMin, 0) / list.length;
    const before = avg(allergen.weeks.filter(w => w.week < week7));
    const after = avg(allergen.weeks.filter(w => w.week >= week7));
    expect(before).toBeGreaterThan(90);
    expect(after).toBeLessThan(70);
    expect(before / after).toBeGreaterThan(1.6);
  });

  test('story 6: film break keeps coming back on Line 3 until week 10', async () => {
    const lines = (await agent.get('/api/lines')).body.data.lines;
    const line3 = lines.find(m => m.name === 'Line 3');
    const { byProblem, summary } = (await issues({ lineId: line3._id })).body.data;
    const film = byProblem.find(p => p.label === 'Film break');
    expect(film.count).toBeGreaterThanOrEqual(10);
    const all = (await issues()).body.data.summary;
    expect(summary.repeatPct).toBeGreaterThan(all.repeatPct);
  });

  test('story 7: one root cause behind several problems', async () => {
    const { byProblem, byRootCause } = (await issues()).body.data;
    expect(byRootCause[0].key).toBe('worn_infeed_guide');
    expect(byRootCause[0].count).toBeGreaterThan(byProblem[0].count);
  });
});

// The landing page and the demo tour quote these numbers (client/src/components/landing/
// plants.js); their words must stay true whenever and on whatever day the plant is built
describe('the landing page and the tour', () => {
  const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

  test('"seen 15 times on Line 3; the roll was changed 14 times; the splice table, and no break since"', async () => {
    const line3 = await mongoose.model('Line').findOne({ name: 'Line 3' }).lean();
    const films = await mongoose.model('Issue').find({ line: line3._id, description: 'Film break' }).sort({ createdAt: 1 }).lean();
    expect(films).toHaveLength(15);
    expect(films.every(f => f.status === 'resolved')).toBe(true);
    expect(films.filter(f => f.resolution.rootCause === 'film_roll_defect')).toHaveLength(14);
    // The last one was the splice table, about 3 mm out, and nothing broke after it
    const last = films[films.length - 1];
    expect(last.resolution.rootCause).toBe('film_splice_misaligned');
    expect(last.resolution.additionalComments).toMatch(/3 mm/);
  });

  test('past fixes say which held: the roll kept coming back, the splice table didn\'t', async () => {
    const { pastFixes } = require('../services/pastFixesService');
    const line3 = await mongoose.model('Line').findOne({ name: 'Line 3' }).lean();
    const fixes = await pastFixes({ line: line3._id, description: 'Film break' }, { top: 10 });
    const roll = fixes.find(f => f.rootCauseKey === 'film_roll_defect');
    const splice = fixes.find(f => f.rootCauseKey === 'film_splice_misaligned');
    expect(roll.times).toBe(14);
    expect(roll.cameBackWithinWeek).toBeGreaterThanOrEqual(12);
    expect(splice.cameBackWithinWeek).toBe(0);
  });

  test('"almost 40% of all problems trace back to one worn infeed guide"', async () => {
    const { byRootCause, summary } = (await issues()).body.data;
    expect(byRootCause[0].label).toBe('Worn infeed guide');
    const share = byRootCause[0].count / summary.issues;
    expect(share).toBeGreaterThan(0.37);
    expect(share).toBeLessThan(0.40);
  });

  test('"about 65 minutes on third shift and about 30 on the other two"', async () => {
    const [first, second, third] = (await issues()).body.data.byShift;
    expect(third.fix.median).toBeGreaterThanOrEqual(60);
    expect(third.fix.median).toBeLessThanOrEqual(70);
    for (const day of [first, second]) {
      expect(day.fix.median).toBeGreaterThanOrEqual(25);
      expect(day.fix.median).toBeLessThanOrEqual(35);
    }
  });

  test('"the allergen changeover was cut in half, from about 110 to about 55 minutes"', async () => {
    const { buildCalendar } = require('../simulator/engine');
    const week7 = buildCalendar(pack, NOW).weekZero.clone().add(7, 'weeks').toDate();
    const line3 = await mongoose.model('Line').findOne({ name: 'Line 3' }).lean();
    const allergen = await mongoose.model('ChangeoverExecution')
      .find({ lineId: line3._id, status: 'completed', 'fromToolings.name': 'PB Die' }).lean();
    const minutes = c => (c.actualCompletion - c.actualStart) / 60000;
    const before = median(allergen.filter(c => c.actualStart < week7).map(minutes));
    const after = median(allergen.filter(c => c.actualStart >= week7).map(minutes));
    expect(before).toBeGreaterThanOrEqual(100);
    expect(before).toBeLessThanOrEqual(120);
    expect(after).toBeGreaterThanOrEqual(45);
    expect(after).toBeLessThanOrEqual(62);
    expect(after / before).toBeLessThanOrEqual(0.55);
  });
});

