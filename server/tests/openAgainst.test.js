// tests/openAgainst.test.js
// A repeating problem says what is open against it on its line (services/pastFixesService
// .openAgainst, with "seen before"): a temporary fix still in place, an open action on an
// issue of that problem, a PM suggestion waiting for an answer; each with its owner, or
// nobody.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { expectStatus, createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let admin;
let line;
let options;
const data = res => res.body.data;
const idOf = res => (res.body.data.issue || res.body.data)._id;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  line = await createLine(admin, 'Line Against');
  options = await createResolutionOptions(admin);
});
afterAll(stopTestApp);

const fixed = async (temporary = false, { on = line, problem = 'Infeed jam', rootCause = options.rootCause } = {}) => {
  const id = idOf(await reportIssue(admin, on._id, { description: problem }));
  await expectStatus(await admin.put(`/api/lines/${on._id}/issues/${id}`).send({
    status: 'resolved',
    resolution: { rootCause, actionsTaken: [options.actionTaken], ...(temporary && { isTemporary: true, temporaryNeeds: 'A new guide rail' }) }
  }), 200);
  return id;
};
const against = async (id, on = line) => data(await expectStatus(await admin.get(`/api/lines/${on._id}/issues/${id}/seen-before`), 200)).openAgainst;

test('nothing is open against a problem that has nothing open', async () => {
  const id = idOf(await reportIssue(admin, line._id, { description: 'Label skew' }));
  expect(await against(id)).toEqual([]);
});

test('a temporary fix in place, an open action, and a PM suggestion waiting, each with its owner or nobody', async () => {
  const temp = await fixed(true);
  await fixed();
  await fixed();
  const now = idOf(await reportIssue(admin, line._id, { description: 'Infeed jam' }));
  // An action on an earlier issue of the problem, owned by the administrator
  await expectStatus(await admin.post('/api/actions').send({ what: 'Order a guide rail', about: { kind: 'issue', item: String(temp) }, due: { date: '2099-01-05' } }), 201);
  const said = await against(now);
  expect(said.find(one => one.kind === 'temporary')).toMatchObject({ what: 'A new guide rail', owner: null, by: [expect.any(String)] });
  expect(said.find(one => one.kind === 'action')).toMatchObject({ what: 'Order a guide rail', owner: expect.any(String), due: '2099-01-05', parked: false });
  // Three fixes of the cause in four weeks: a PM task is suggested, and nobody has answered it
  expect(said.find(one => one.kind === 'pm')).toMatchObject({ what: 'Worn part', times: 3, owner: null });
  // Once the suggestion is answered, it is no longer open
  await require('../services/pmSuggestionService').answer({ lineId: String(line._id), rootCause: options.rootCause, status: 'dismissed', userId: new mongoose.Types.ObjectId() });
  expect((await against(now)).some(one => one.kind === 'pm')).toBe(false);
});

test("only this line's suggestions for this problem's causes: not another line's, not another cause's", async () => {
  // The cookie plant listed 17 suggestions on one jam: every line's, for every cause
  const other = await createLine(admin, 'Line Elsewhere');
  await expectStatus(await admin.post('/api/resolution/root-causes').send({ key: 'loose_belt', label: 'Loose belt' }), 201);
  for (let i = 0; i < 3; i++) {
    await fixed(false, { on: other, problem: 'Film tear' });
    await fixed(false, { problem: 'Film tear', rootCause: 'loose_belt' });
    await fixed(false, { on: other, problem: 'Film tear', rootCause: 'loose_belt' });
  }
  const tear = idOf(await reportIssue(admin, other._id, { description: 'Film tear' }));
  const said = await against(tear, other);
  // On the other line, the tear was fixed 3 times with each cause: both suggested there, once each
  expect(said.filter(one => one.kind === 'pm').map(one => [one.what, one.times]).sort()).toEqual([['Loose belt', 3], ['Worn part', 3]]);
  // On this line the worn part was answered, and the loose belt belongs to the tear, not the jam
  const jam = idOf(await reportIssue(admin, line._id, { description: 'Infeed jam' }));
  expect((await against(jam)).some(one => one.kind === 'pm')).toBe(false);
});
