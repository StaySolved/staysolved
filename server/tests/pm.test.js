// tests/pm.test.js
// Preventive maintenance is a kind of check (services/checkService.js): an area's tasks are
// a plan of the kind "pm", and each time they are done is a check. What is PM's own is the
// tasks it suggests (tests/pmSuggestions.test.js). This walks PM the way a plant uses it.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');

let app;
let admin;
let technician;
const data = res => res.body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  technician = await createAgentWithPermissions(app, starter('technician'), { email: 'pm-tech@test.local', roleKey: 'pm_technician' });
});
afterAll(stopTestApp);

test('an area\'s tasks are a PM check: due each week, done task by task with a photo where one is asked, and counted', async () => {
  const plan = data(await expectStatus(await admin.post('/api/checks/plans').send({
    name: 'Wrappers', kind: 'pm', needs: 'Food-safe cleaner, lint-free cloth', when: { every: 'week' },
    fields: [
      { name: 'Clean the jaws', type: 'pass_fail', required: true, help: 'Both jaws, with the heaters off.' },
      { name: 'Photo of the jaws', type: 'photo' },
      { name: 'Jaw temperature', type: 'reading', unit: 'C', min: 140, max: 160 }
    ]
  }), 201));
  // A technician sees it as due, with what to bring; they cannot write it
  await expectStatus(await technician.post('/api/checks/plans').send({ name: 'Mine', kind: 'pm', fields: plan.fields }), 403);
  const listed = data(await expectStatus(await technician.get('/api/checks/plans?kind=pm'), 200)).plans;
  expect(listed.map(one => [one.name, one.due?.every, one.forMe])).toEqual([['Wrappers', 'week', true]]);

  const check = data(await expectStatus(await technician.post(`/api/checks/plans/${plan._id}/start`).send({}), 200));
  expect(check).toMatchObject({ kind: 'pm', needs: 'Food-safe cleaner, lint-free cloth' });
  // Something that is not a picture is refused
  expect((await technician.post(`/api/checks/${check._id}/photos`).attach('photo', Buffer.from('not a picture'), 'notes.txt')).status).toBeGreaterThanOrEqual(400);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const photo = data(await expectStatus(await technician.post(`/api/checks/${check._id}/photos`).attach('photo', png, 'jaws.png'), 200));
  const done = data(await expectStatus(await technician.post(`/api/checks/${check._id}/finish`).send({ answers: { clean_the_jaws: 'pass', photo_of_the_jaws: photo.path, jaw_temperature: 150 } }), 200));
  expect(done).toMatchObject({ state: 'done', late: false, result: { judged: 2, failed: 0 } });

  // Done for this week: no longer due, and in the trends as on time
  expect(data(await expectStatus(await technician.get('/api/checks/plans?kind=pm'), 200)).plans[0].due).toBeNull();
  expect(data(await expectStatus(await technician.get('/api/checks/trends?kind=pm&weeks=4'), 200))).toMatchObject({ onTime: 1, late: 0, missed: 0, rate: 100 });
  // A task removed from the check later stays on the checks already done
  await expectStatus(await admin.put(`/api/checks/plans/${plan._id}`).send({ ...plan, place: null, fields: plan.fields.filter(field => field.key !== 'jaw_temperature') }), 200);
  const kept = data(await expectStatus(await technician.get(`/api/checks/${check._id}`), 200));
  expect(kept.answers.map(answer => answer.name)).toContain('Jaw temperature');
});

test('with preventive maintenance switched off, its pages and suggestions are refused; the checks themselves stay', async () => {
  await admin.put('/api/plant-settings/modules').send({ modules: { pm: false } });
  expect((await admin.get('/api/pm/suggestions')).body.code).toBe('MODULE_DISABLED');
  expect(data(await expectStatus(await admin.get('/api/checks/plans?kind=pm'), 200)).plans).toHaveLength(1);
  await admin.put('/api/plant-settings/modules').send({ modules: { pm: true } });
});
