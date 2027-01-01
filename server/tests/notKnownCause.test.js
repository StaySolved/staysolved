// tests/notKnownCause.test.js
// "Not known yet" as a fix's cause: every plant's root causes have it (config/lists.js,
// always), a plant can rename it or switch it off but not remove it, and the charts count it
// apart from the causes, so a plant's blind spot does not top its causes. "Correct the fix"
// names the cause once it is found.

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
  line = await createLine(admin, 'Line Unknown');
  options = await createResolutionOptions(admin);
});
afterAll(stopTestApp);

const fix = async (problem, rootCause) => {
  const id = idOf(await reportIssue(admin, line._id, { description: problem }));
  await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'resolved', resolution: { rootCause, actionsTaken: [options.actionTaken] } }), 200);
  return id;
};

test('every plant\'s root causes have "Not known yet", even a list that had causes already', async () => {
  const listService = require('../services/listService');
  const entries = await listService.entries('root_causes');
  expect(entries.map(entry => entry.key)).toEqual(expect.arrayContaining([options.rootCause, 'not_known']));
  expect(entries.find(entry => entry.key === 'not_known')).toMatchObject({ name: 'Not known yet', names: { es: 'Aún no se sabe' } });
  // Removed: refused; switched off and on again: as any entry
  const entry = entries.find(one => one.key === 'not_known');
  const everything = { id: null, hasPermission: () => true };
  await expect(listService.remove('root_causes', entry._id, everything)).rejects.toThrow(/keeps: switch it off instead/);
  await listService.change('root_causes', entry._id, { isActive: false }, everything);
  expect((await listService.entries('root_causes')).some(one => one.key === 'not_known')).toBe(false);
  await listService.change('root_causes', entry._id, { isActive: true }, everything);
  expect((await listService.entries('root_causes')).filter(one => one.key === 'not_known')).toHaveLength(1);
});

test('a fix can say the cause is not known yet; the charts count it apart and suggest no PM task for it', async () => {
  for (let i = 0; i < 4; i += 1) await fix('Mystery stop', 'not_known');
  await fix('Belt slip', options.rootCause);
  const said = data(await expectStatus(await admin.get('/api/analytics/issues'), 200));
  expect(said.byRootCause.map(row => row.key)).toEqual([options.rootCause]);
  expect(said.notKnownYet).toMatchObject({ count: 4 });
  // Four times in four weeks on one line: a real cause would be suggested a PM task
  const suggestions = await require('../services/pmSuggestionService').getSuggestions();
  expect(JSON.stringify(suggestions)).not.toContain('not_known');
});

test('once the cause is found, "Correct the fix" names it, and the chart moves it', async () => {
  const id = await fix('Mystery stop', 'not_known');
  const before = data(await admin.get('/api/analytics/issues')).notKnownYet.count;
  await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${id}/resolution`).send({ resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] }, reason: 'Found it: a worn guide' }), 200);
  const after = data(await admin.get('/api/analytics/issues'));
  expect(after.notKnownYet.count).toBe(before - 1);
  expect(after.byRootCause.find(row => row.key === options.rootCause).count).toBe(2);
});
