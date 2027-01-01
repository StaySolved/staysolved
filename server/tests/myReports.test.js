// tests/myReports.test.js
// Operators stop reporting when nothing visibly follows. Each person is told what happened
// to their own reports: who fixed it, in how long, the cause and what was done, or why it
// was set aside. An outcome is new to them until they close the note or open "My reports".

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let operator;
let tech;
let line;
let options;

const idOf = res => (res.body.data.issue || res.body.data)._id;
const mine = async agent => (await agent.get('/api/lines/my-reports')).body.data;
const resolve = (agent, id, extra = {}) => agent.put(`/api/lines/${line._id}/issues/${id}`).send({
  status: 'resolved',
  resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Replaced the guide', ...extra }
});

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Reports');
  options = await createResolutionOptions(admin);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'op@test.local', roleKey: 'test_op' });
  tech = await createAgentWithPermissions(app, starter('supervisor'), { email: 'luis@test.local', roleKey: 'test_luis' });
});
afterAll(stopTestApp);

describe('what happened to my report', () => {
  let jam;

  test('a report says where it stands: reported, then who is on it', async () => {
    jam = idOf(await reportIssue(operator, line._id, { description: 'Product jam' }));
    let { reports, unseen } = await mine(operator);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ problem: 'Product jam', status: 'open', onIt: [], fixed: null, setAside: null, unseen: false, line: { name: 'Line Reports' } });
    expect(unseen).toBe(0);

    await tech.put(`/api/lines/${line._id}/issues/${jam}`).send({ status: 'in_progress' });
    ({ reports } = await mine(operator));
    expect(reports[0]).toMatchObject({ status: 'in_progress', onIt: ['test_luis'], unseen: false });
    // It is the reporter's list: the technician reported nothing
    expect((await mine(tech)).reports).toHaveLength(0);
  });

  test('fixed: who, in how long, the cause and what was done, and it is new to the reporter', async () => {
    // Reported 25 minutes ago
    await mongoose.model('Issue').collection.updateOne({ _id: new mongoose.Types.ObjectId(jam) }, { $set: { createdAt: new Date(Date.now() - 25 * 60 * 1000) } });
    expect((await resolve(tech, jam)).status).toBe(200);

    const { reports, unseen } = await mine(operator);
    expect(unseen).toBe(1);
    expect(reports[0]).toMatchObject({
      status: 'resolved', unseen: true,
      fixed: { by: ['test_luis'], minutes: 25, rootCause: 'Worn part', actions: ['Replaced part'], details: 'Replaced the guide', temporary: false }
    });
  });

  test('closing the note marks it seen; a later outcome is new again', async () => {
    expect((await operator.put('/api/users/me/reports-seen')).status).toBe(200);
    let data = await mine(operator);
    expect(data.unseen).toBe(0);
    expect(data.reports[0]).toMatchObject({ status: 'resolved', unseen: false });

    const leak = idOf(await reportIssue(operator, line._id, { description: 'Seal leak' }));
    await resolve(tech, leak, { isTemporary: true });
    data = await mine(operator);
    expect(data.unseen).toBe(1);
    expect(data.reports.find(r => r.problem === 'Seal leak')).toMatchObject({ unseen: true, fixed: { temporary: true } });
    await operator.put('/api/users/me/reports-seen');
  });

  test('set aside for a long-term fix: the reason, the plan and the date', async () => {
    const reason = await admin.post('/api/long-term-reasons').send({ key: 'waiting_parts', label: 'Waiting for parts' });
    expect(reason.status).toBeLessThan(300);
    const reasonId = (reason.body.data.reason || reason.body.data)._id;
    const noisy = idOf(await reportIssue(operator, line._id, { description: 'Bearing noise' }));
    await tech.put(`/api/lines/${line._id}/issues/${noisy}`).send({ status: 'in_progress' });
    const deferred = await tech.post(`/api/lines/${line._id}/issues/${noisy}/defer`)
      .send({ reason: reasonId, plannedAction: 'Replace the bearing at the weekend', targetDate: '2099-01-01' });
    expect(deferred.status).toBe(200);

    const report = (await mine(operator)).reports.find(r => r.problem === 'Bearing noise');
    expect(report).toMatchObject({ status: 'long_term_action', unseen: true, setAside: { reason: 'Waiting for parts', plannedAction: 'Replace the bearing at the weekend' } });
    expect(report.setAside.targetDate).toBe('2099-01-01');
  });

  test('someone who fixes their own report is not told about it', async () => {
    const own = idOf(await reportIssue(tech, line._id, { description: 'Label skew' }));
    await resolve(tech, own);
    const data = await mine(tech);
    expect(data.reports.find(r => r.problem === 'Label skew')).toMatchObject({ status: 'resolved', unseen: false });
    expect(data.unseen).toBe(0);
  });

  test('reporting a problem that is already open counts as that person\'s report too', async () => {
    const first = idOf(await reportIssue(admin, line._id, { description: 'Chute blocked' }));
    const second = await createAgentWithPermissions(app, starter('operator'), { email: 'op2@test.local', roleKey: 'test_op2' });
    const again = await reportIssue(second, line._id, { description: 'Chute blocked', additionalComments: 'Blocked again at the far end' });
    expect(again.status).toBeLessThan(300);
    await resolve(tech, first);
    const data = await mine(second);
    expect(data.reports).toHaveLength(1);
    expect(data.reports[0]).toMatchObject({ problem: 'Chute blocked', status: 'resolved', unseen: true });
  });

  test('only the last seven days, and only for someone who can see the lines', async () => {
    const old = idOf(await reportIssue(operator, line._id, { description: 'Tape roll empty' }));
    await mongoose.model('Issue').collection.updateOne({ _id: new mongoose.Types.ObjectId(old) }, { $set: { createdAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) } });
    expect((await mine(operator)).reports.some(r => r.problem === 'Tape roll empty')).toBe(false);

    const outsider = await createAgentWithPermissions(app, ['VIEW_KAIZEN'], { email: 'outsider@test.local', roleKey: 'test_outsider' });
    expect((await outsider.get('/api/lines/my-reports')).status).toBe(403);
  });
});
