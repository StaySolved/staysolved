// tests/sixs.test.js
// A 6S audit is a kind of check (services/checkService.js): an area's audit is a plan of
// the kind "audit" with score questions under headings, and each time it is done is a check
// with its score. What is left of the 6S module is its two pages and their switch.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let app;
let admin;
let auditor;
const data = res => res.body.data;
const fields = [
  { name: 'Solo lo necesario está en el área', type: 'score', max: 5, required: true, group: 'Sort' },
  { name: 'Every tool has a marked home', type: 'score', max: 5, required: true, group: 'Set in order' },
  { name: 'Recommendations', type: 'text' }
];

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  auditor = await createAgentWithPermissions(app, ['VIEW_CHECKS', 'DO_CHECKS'], { email: 'auditor@test.local', roleKey: 'auditor' });
});
afterAll(stopTestApp);

test('an audit is written (in any language), done with a note on a score, and its score is in the trends beside its target', async () => {
  // Only whoever manages checks writes one
  await expectStatus(await auditor.post('/api/checks/plans').send({ name: 'Mine', kind: 'audit', fields }), 403);
  const plan = data(await expectStatus(await admin.post('/api/checks/plans').send({ name: 'Zona de empaque', kind: 'audit', fields, target: 70, when: { every: 'month' } }), 201));
  const check = data(await expectStatus(await auditor.post(`/api/checks/plans/${plan._id}/start`).send({}), 200));
  const [sort, order] = plan.fields.map(field => field.key);
  const done = data(await expectStatus(await auditor.post(`/api/checks/${check._id}/finish`).send({ answers: { [sort]: 3, [order]: 5, recommendations: 'Shadow board for the tools' }, notes: { [sort]: 'Two pallets nobody needs' } }), 200));
  expect(done.result).toMatchObject({ score: 80, scores: { Sort: 60, 'Set in order': 100 } });
  expect(done.target).toBe(70);

  const scores = data(await expectStatus(await auditor.get('/api/checks/scores?kind=audit'), 200));
  expect(scores.plans).toEqual([expect.objectContaining({ name: 'Zona de empaque', target: 70, checks: [expect.objectContaining({ score: 80 })] })]);
  expect(scores.headings).toEqual({ Sort: 60, 'Set in order': 100 });

  // A question reworded later keeps the audits already done as they were asked
  await expectStatus(await admin.put(`/api/checks/plans/${plan._id}`).send({ ...plan, place: null, fields: plan.fields.map((field, i) => (i ? field : { ...field, name: 'Only what is needed is here' })) }), 200);
  const kept = data(await expectStatus(await auditor.get(`/api/checks/${check._id}`), 200));
  expect(kept.answers[0]).toMatchObject({ name: 'Solo lo necesario está en el área', value: 3, note: 'Two pallets nobody needs' });
  // Switched off, it leaves the list and keeps its audits
  await expectStatus(await admin.put(`/api/checks/plans/${plan._id}`).send({ ...plan, place: null, isActive: false }), 200);
  expect(data(await auditor.get('/api/checks/plans?kind=audit')).plans).toEqual([]);
  expect(data(await auditor.get('/api/checks/scores?kind=audit')).plans).toHaveLength(1);
});

test('the 6S pages are sent to the client only while 6S is on, and open with the checks\' permission', async () => {
  const pages = async () => (await admin.get('/api/plant-settings')).body.data.settings;
  const before = await pages();
  expect(before.registry.pages.find(page => page.path === '/6s/areas')).toMatchObject({ module: 'sixs', any: ['VIEW_CHECKS'] });
  expect(before.modules.sixs).toBe(false);
  await expectStatus(await admin.put('/api/plant-settings/modules').send({ modules: { sixs: true } }), 200);
  expect((await pages()).modules.sixs).toBe(true);
});
