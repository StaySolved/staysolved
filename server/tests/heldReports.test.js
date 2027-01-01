// tests/heldReports.test.js
// A report or a check's finish that a tablet held while the network was down, and sent
// again (utils/clientKey.js): the same key counts once.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { expectStatus, createLine, ensureProblem, reportRequest } = require('./helpers/fixtures');

let app;
let admin;
let line;
const data = res => res.body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Held Line');
});
afterAll(stopTestApp);

const report = async (problem, key, comments = '') => {
  await ensureProblem(problem);
  const sent = reportRequest(admin, line._id, { description: problem, additionalComments: comments });
  return key ? sent.set('X-Client-Key', key) : sent;
};

test('a report sent twice with its key makes one issue', async () => {
  const problem = 'Held jam';
  const first = data(await expectStatus(await report(problem, 'held-report-0001'), 201));
  const again = data(await expectStatus(await report(problem, 'held-report-0001'), 200));
  expect(again._alreadyHad).toBe(true);
  expect(String(again._id)).toBe(String(first._id));
  const Issue = require('../models/Issue');
  const issue = await Issue.findById(first._id).lean();
  expect(issue.recurrences || []).toHaveLength(0);
  expect(issue.clientKeys).toEqual(['held-report-0001']);
});

test('a report that added to an open issue, sent again with its key, adds nothing more', async () => {
  const problem = 'Held leak';
  const first = data(await expectStatus(await report(problem, 'held-report-0002'), 201));
  const added = data(await expectStatus(await report(problem, 'held-report-0003', 'Still leaking'), 200));
  expect(added._isRecurrence).toBe(true);
  const again = data(await expectStatus(await report(problem, 'held-report-0003', 'Still leaking'), 200));
  expect(again._alreadyHad).toBe(true);
  const Issue = require('../models/Issue');
  const issue = await Issue.findById(first._id).lean();
  expect(issue.recurrences).toHaveLength(1);
  // Without a key, the same report again is reported again, as before
  data(await expectStatus(await report(problem, null, 'And again'), 200));
  expect((await Issue.findById(first._id).lean()).recurrences).toHaveLength(2);
  // A key that is not one is no key
  data(await expectStatus(await report(problem, 'bad key!', 'Once more'), 200));
  expect((await Issue.findById(first._id).lean()).recurrences).toHaveLength(3);
});

test('a check finished twice with its key is done once; without it, the second is refused', async () => {
  const plan = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Held check', kind: 'pm', fields: [{ key: 'ok', name: 'All good', type: 'pass_fail' }] }), 201));
  const planId = (plan.plan || plan)._id;
  const check = data(await expectStatus(await admin.post(`/api/checks/plans/${planId}/start`), 200));
  const checkId = (check.check || check)._id;
  const finish = key => {
    const sent = admin.post(`/api/checks/${checkId}/finish`).send({ answers: { ok: 'pass' } });
    return key ? sent.set('X-Client-Key', key) : sent;
  };
  const done = data(await expectStatus(await finish('held-finish-0001'), 200));
  expect(done.state).toBe('done');
  const again = data(await expectStatus(await finish('held-finish-0001'), 200));
  expect(String(again._id)).toBe(String(done._id));
  expect((await finish('held-finish-0002')).status).toBe(409);
  expect((await finish(null)).status).toBe(409);
});
