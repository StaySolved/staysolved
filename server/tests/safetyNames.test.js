// tests/safetyNames.test.js
// Safety incidents hold health information: only people who manage incidents or hold
// VIEW_SAFETY_PERSONAL_DETAILS see the injured person's and witnesses' names.
// Everyone else who may view incidents gets them without the names.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const SafetyIncident = require('../models/SafetyIncident');

let app;
let admin;
let incidentId;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await expectStatus(await admin.put('/api/plant-settings/modules').send({ modules: { safety: true } }), 200);
  const incident = await SafetyIncident.create({
    description: 'Cut on the slitter guard',
    location: 'Line 1',
    dateOccurred: new Date(),
    reporterName: 'Pat Lee',
    injuredPersonSameAsReporter: true,
    individualName: 'Pat Lee',
    witnesses: [{ name: 'Sam Ortiz' }]
  });
  incidentId = String(incident._id);
});

afterAll(stopTestApp);

const read = async (agent) => {
  const one = (await expectStatus(await agent.get(`/api/safety/incidents/${incidentId}`), 200)).body.data.incident;
  const list = (await expectStatus(await agent.get('/api/safety/incidents'), 200)).body.data.incidents;
  return { one, listed: list.find(i => String(i._id) === incidentId) };
};

test('someone who only views incidents gets them without the names', async () => {
  const viewer = await createAgentWithPermissions(app, ['VIEW_SAFETY_INCIDENTS'], { email: 'viewer@test.local' });
  for (const incident of Object.values(await read(viewer))) {
    expect(incident.description).toBe('Cut on the slitter guard');
    expect(incident.individualName).toBeNull();
    expect(incident.reporterName).toBeNull();
    expect(incident.witnesses[0].name).toBeNull();
    expect(incident.namesHidden).toBe(true);
  }
});

test('the names permission, managers and administrators see them', async () => {
  const named = await createAgentWithPermissions(app, ['VIEW_SAFETY_INCIDENTS', 'VIEW_SAFETY_PERSONAL_DETAILS'], { email: 'named@test.local' });
  const manager = await createAgentWithPermissions(app, ['VIEW_SAFETY_INCIDENTS', 'MANAGE_SAFETY_INCIDENTS'], { email: 'manager@test.local' });
  for (const agent of [named, manager, admin]) {
    const { one, listed } = await read(agent);
    expect(one.individualName).toBe('Pat Lee');
    expect(listed.witnesses[0].name).toBe('Sam Ortiz');
    expect(one.namesHidden).toBeUndefined();
  }
});
