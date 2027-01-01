// tests/employeeRecords.test.js
// HR and leave: employee records are the plant's own fields, each contact details or
// the HR record, and office-only where marked. A supervisor sees the contact details of the
// people who report to them, whoever keeps the records sees everyone's, a person sees their
// own apart from office-only fields; opening someone's record is logged; nothing that reads
// people (the AI's map) knows the records or the leave; "Erase" takes them with the person.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
let supervisor;
let worker;
let stranger;
const ids = {};
const data = res => res.body.data;

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { hr: true } });
  supervisor = await createAgentWithPermissions(app, ['VIEW_CONTACT_DETAILS'], { email: 'rec.sup@test.local', roleKey: 'rec_sup' });
  worker = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'rec.worker@test.local', roleKey: 'rec_worker' });
  stranger = await createAgentWithPermissions(app, ['VIEW_CONTACT_DETAILS'], { email: 'rec.stranger@test.local', roleKey: 'rec_stranger' });
  for (const key of ['sup', 'worker', 'stranger']) ids[key] = String((await mongoose.model('User').findOne({ email: `rec.${key}@test.local` }).lean())._id);
  await mongoose.model('User').updateOne({ _id: ids.worker }, { reportsTo: ids.sup });
});
afterAll(stopTestApp);

test('the plant\'s record fields, each contact details or the record, office-only where marked', async () => {
  expect((await worker.put('/api/hr/record-fields').send({ fields: [] })).status).toBe(403);
  const fields = data(await admin.put('/api/hr/record-fields').send({ fields: [
    { name: 'Emergency contact', type: 'text', area: 'contact' },
    { name: 'Allergies', type: 'text', area: 'record' },
    { name: 'Disciplinary notes', type: 'text', area: 'record', officeOnly: true }
  ] })).fields;
  expect(fields.map(field => [field.key, field.area, field.officeOnly])).toEqual([['emergency_contact', 'contact', false], ['allergies', 'record', false], ['disciplinary_notes', 'record', true]]);
  const saved = await admin.put(`/api/hr/people/${ids.worker}/record`).send({ answers: { emergency_contact: 'Ana, 555-0100', allergies: 'Latex', disciplinary_notes: 'Late twice in March' } });
  expect(saved.status).toBe(200);
  expect((await worker.put(`/api/hr/people/${ids.worker}/record`).send({ answers: { allergies: 'None' } })).status).toBe(403);
});

test('each sees only what is theirs to see, and opening someone\'s record is logged', async () => {
  const shown = record => Object.fromEntries(record.answers.map(answer => [answer.field, answer.value]));
  // The supervisor: the contact details of the person who reports to them
  expect(shown(data(await supervisor.get(`/api/hr/people/${ids.worker}/record`)))).toEqual({ emergency_contact: 'Ana, 555-0100' });
  // Someone they do not lead: nothing
  expect((await stranger.get(`/api/hr/people/${ids.worker}/record`)).status).toBe(403);
  // The person: their own, apart from office-only fields
  expect(shown(data(await worker.get(`/api/hr/people/${ids.worker}/record`)))).toEqual({ emergency_contact: 'Ana, 555-0100', allergies: 'Latex' });
  // Whoever keeps the records: all of it
  expect(Object.keys(shown(data(await admin.get(`/api/hr/people/${ids.worker}/record`))))).toHaveLength(3);
  await new Promise(resolve => setTimeout(resolve, 300));
  expect(await mongoose.model('AuditLog').countDocuments({ entityType: 'EmployeeRecord', action: 'VIEW', entityId: ids.worker })).toBe(2);
});

test('nothing that reads people knows the records or the leave, and "Erase" takes them with the person', async () => {
  const map = require('../services/merlinSchemaMap');
  const models = JSON.stringify(Object.values(map.COLLECTIONS).map(one => one.model));
  expect(models).toContain('PurchaseRequest');
  for (const model of ['EmployeeRecord', 'LeaveLine', 'LeaveRequest', 'EarningRule']) expect(models).not.toContain(model);
  await mongoose.model('LeaveLine').create({ person: ids.worker, type: 'vacation', kind: 'opening', minutes: 600, at: new Date() });
  expect(data(await admin.get(`/api/hr/people/${ids.worker}/owed`)).owed.find(one => one.type === 'vacation').minutes).toBe(600);
  await require('../services/anonymiseService').anonymiseUser(ids.worker, ids.sup);
  expect(await mongoose.model('EmployeeRecord').countDocuments({ person: ids.worker })).toBe(0);
  expect(await mongoose.model('LeaveLine').countDocuments({ person: ids.worker })).toBe(0);
});
