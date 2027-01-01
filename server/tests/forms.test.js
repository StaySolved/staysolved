// tests/forms.test.js
// The plant's set-up of the app's forms: which of a form's own
// fields it hides or makes needed, and the fields it adds (services/formService.js). On
// the product form, then the person form.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, ensureProblem, reportIssue, createResolutionOptions } = require('./helpers/fixtures');
const { FORMS } = require('../config/forms');
const Product = require('../models/Product');
const User = require('../models/User');
const Issue = require('../models/Issue');

let app;
let admin;
let operator;
const data = res => res.body.data;
const forms = async agent => data(await expectStatus(await agent.get('/api/forms'), 200)).forms;
const productForm = async () => (await forms(admin)).find(form => form.key === 'product');
const setUp = body => admin.put('/api/forms/product').send(body);
const add = body => admin.post('/api/products').send({ productName: `P${Date.now()}${Math.round(Math.random() * 1e6)}`, ...body });

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  operator = await createAgentWithPermissions(app, starter('operator'), { email: 'forms-op@test.local', roleKey: 'forms_operator' });
});
afterAll(stopTestApp);

test('every declared form says which of its fields can be hidden or made needed', () => {
  for (const form of FORMS) {
    expect(form.key).toMatch(/^[a-z_]+$/);
    expect(new Set(form.builtIn.map(field => field.key)).size).toBe(form.builtIn.length);
    for (const field of form.builtIn) {
      expect(field).toMatchObject({ name: expect.any(String), in: expect.any(String) });
      expect(field.canHide || field.canRequire).toBe(true);
    }
  }
});

test('a plant that changed nothing has every form as the app comes: nothing hidden, nothing needed, no fields of its own', async () => {
  const form = await productForm();
  expect(form.builtIn.map(field => field.key)).toEqual(['family', 'revision', 'stage', 'toolings']);
  expect(form.builtIn.every(field => !field.hidden && !field.required)).toBe(true);
  expect(form.fields).toEqual([]);
  // Everyone signed in reads it: their forms follow it
  expect((await forms(operator)).length).toBe(FORMS.length);
});

test('only the people who manage the plant\'s settings change a form', async () => {
  await expectStatus(await operator.put('/api/forms/product').send({ builtIn: [] }), 403);
  await expectStatus(await admin.put('/api/forms/nonsense').send({ builtIn: [] }), 404);
});

test('a form\'s own field is hidden or made needed, where the form allows it', async () => {
  const saved = data(await expectStatus(await setUp({ builtIn: [{ key: 'family', hidden: true }, { key: 'revision', required: true }] }), 200)).form;
  expect(saved.builtIn.find(field => field.key === 'family')).toMatchObject({ hidden: true, required: false });
  expect(saved.builtIn.find(field => field.key === 'revision')).toMatchObject({ hidden: false, required: true });
  expect((await productForm()).builtIn.find(field => field.key === 'revision').required).toBe(true);

  await expectStatus(await setUp({ builtIn: [{ key: 'toolings', required: true }] }), 400);
  await expectStatus(await setUp({ builtIn: [{ key: 'stage', hidden: true, required: true }] }), 400);
  await expectStatus(await setUp({ builtIn: [{ key: 'productName', hidden: true }] }), 400);
  await expectStatus(await setUp({ builtIn: 'all' }), 400);
});

test('the form\'s save is asked for a needed field; anything else that changes the record is not', async () => {
  const refused = await expectStatus(await add({ answers: {} }), 400);
  expect(JSON.stringify(refused.body)).toContain('Revision is needed');
  const made = data(await expectStatus(await add({ revision: 'B', answers: {} }), 201));
  // Not the form (an import, another screen's tick): no answers sent, nothing asked
  const quick = data(await expectStatus(await add({}), 201));
  await expectStatus(await admin.put(`/api/products/${quick._id}`).send({ productName: quick.productName }), 200);
  // The form on a product that has none yet
  await expectStatus(await admin.put(`/api/products/${quick._id}`).send({ productName: quick.productName, answers: {} }), 400);
  // A save that leaves the revision out keeps the one it has
  await expectStatus(await admin.put(`/api/products/${made._id}`).send({ productName: made.productName, answers: {} }), 200);
  await expectStatus(await admin.put(`/api/products/${made._id}`).send({ productName: made.productName, revision: '', answers: {} }), 400);
});

test('the plant adds its own fields to a form, and a product answers them', async () => {
  const saved = data(await expectStatus(await setUp({
    fields: [{ name: 'Pack size', type: 'number', unit: 'pcs', required: true }, { name: 'Allergen', type: 'choice', options: ['Nuts', 'Milk', 'None'] }]
  }), 200)).form;
  expect(saved.fields.map(field => field.key)).toEqual(['pack_size', 'allergen']);
  // What was chosen for the form's own fields stays when only the plant's fields are sent
  expect(saved.builtIn.find(field => field.key === 'revision').required).toBe(true);
  await expectStatus(await setUp({ fields: [{ name: 'Photo', type: 'photo' }] }), 400);

  await expectStatus(await add({ revision: 'A', answers: { allergen: 'nuts' } }), 400);
  await expectStatus(await add({ revision: 'A', answers: { pack_size: 'many' } }), 400);
  const made = data(await expectStatus(await add({ revision: 'A', answers: { pack_size: 12, allergen: 'nuts' } }), 201));
  expect(made.answers.map(answer => [answer.name, answer.value, answer.says])).toEqual([['Pack size', 12, undefined], ['Allergen', 'nuts', 'Nuts']]);

  const changed = data(await expectStatus(await admin.put(`/api/products/${made._id}`).send({ productName: made.productName, answers: { pack_size: 24 } }), 200));
  expect(changed.answers.map(answer => answer.value)).toEqual([24, 'nuts']);
  expect((await Product.findById(made._id).lean()).answers[1].by).toBeTruthy();
});

test('a field taken off a form is retired, and the products that answered it keep the answer', async () => {
  const form = await productForm();
  const after = data(await expectStatus(await setUp({ fields: form.fields.filter(field => field.key !== 'allergen') }), 200)).form;
  expect(after.fields.find(field => field.key === 'allergen')).toMatchObject({ retired: true });
  const kept = await Product.findOne({ 'answers.field': 'allergen' }).lean();
  expect(kept.answers.find(answer => answer.field === 'allergen')).toMatchObject({ name: 'Allergen', says: 'Nuts' });
});

test('a field chooses from one of the plant\'s own lists: an entry it offers is taken and named as it read', async () => {
  const suppliers = data(await expectStatus(await admin.post('/api/lists').send({ name: 'Suppliers' }), 201));
  const mill = data(await expectStatus(await admin.post(`/api/lists/${suppliers.key}/entries`).send({ name: 'North Mill' }), 201));
  const form = await productForm();
  const fields = form.fields.filter(field => !field.retired);
  // A field of this kind names its list
  await expectStatus(await setUp({ fields: [...fields, { name: 'Flour from', type: 'list' }] }), 400);
  const saved = data(await expectStatus(await setUp({ fields: [...fields, { name: 'Flour from', type: 'list', list: suppliers.key }] }), 200)).form;
  expect(saved.fields.find(field => field.key === 'flour_from')).toMatchObject({ type: 'list', list: suppliers.key });

  await expectStatus(await add({ productName: 'Rye Loaf', revision: 'A', answers: { pack_size: 6, flour_from: 'nobody' } }), 400);
  const made = data(await expectStatus(await add({ productName: 'Rye Loaf', revision: 'A', answers: { pack_size: 6, flour_from: mill.key } }), 201));
  expect(made.answers.find(answer => answer.field === 'flour_from')).toMatchObject({ type: 'list', value: 'north_mill', says: 'North Mill' });

  // Renamed and then switched off in the list: the product keeps its answer as it read,
  // and saving the product again with the same answer is not refused
  await expectStatus(await admin.put(`/api/lists/${suppliers.key}/entries/${mill._id}`).send({ name: 'North Mill Ltd', isActive: false }), 200);
  const again = data(await expectStatus(await admin.put(`/api/products/${made._id}`).send({ productName: 'Rye Loaf', answers: { flour_from: mill.key } }), 200));
  expect(again.answers.find(answer => answer.field === 'flour_from').says).toBe('North Mill');
  // It is not picked anew
  await expectStatus(await add({ productName: 'Rye Roll', revision: 'A', answers: { pack_size: 6, flour_from: mill.key } }), 400);
});

describe('the person form', () => {
  const person = body => admin.post('/api/auth/register').send({ name: 'Pat Temp', noSignIn: true, ...body });
  const listed = async id => data(await expectStatus(await admin.get('/api/users?limit=100'), 200)).users.find(user => String(user._id) === String(id));

  test('the plant adds its own fields, and a new person answers them', async () => {
    await expectStatus(await admin.put('/api/forms/person').send({
      builtIn: [{ key: 'reportsTo', required: true }, { key: 'standIn', hidden: true }],
      fields: [{ name: 'Locker', type: 'text' }, { name: 'Forklift licence until', type: 'date', required: true }]
    }), 200);
    const boss = await User.findOne({ email: 'forms-op@test.local' });

    const refused = await expectStatus(await person({ answers: { forklift_licence_until: '2027-01-31' } }), 400);
    expect(JSON.stringify(refused.body)).toContain('Reports to is needed');
    await expectStatus(await person({ reportsTo: String(boss._id), answers: { locker: '14' } }), 400);
    await expectStatus(await person({ reportsTo: String(boss._id), answers: { forklift_licence_until: 'next year' } }), 400);
    const made = data(await expectStatus(await person({ reportsTo: String(boss._id), answers: { locker: '14', forklift_licence_until: '2027-01-31' } }), 201));
    const id = made.user.id || made.user._id;
    expect((await listed(id)).answers.map(answer => [answer.name, answer.value])).toEqual([['Locker', '14'], ['Forklift licence until', '2027-01-31']]);

    // Changed on the form that changes a person; what is not sent stays
    await expectStatus(await admin.put(`/api/users/${id}`).send({ name: 'Pat Temp', answers: { locker: '22' } }), 200);
    expect((await listed(id)).answers.map(answer => answer.value)).toEqual(['22', '2027-01-31']);
    // A needed field of the form's own, emptied on the form
    await expectStatus(await admin.put(`/api/users/${id}`).send({ name: 'Pat Temp', reportsTo: '', answers: {} }), 400);
  });

  test('a person added without the form (a spreadsheet, the first administrator) is not asked', async () => {
    const quick = data(await expectStatus(await person({ name: 'Quick Add' }), 201));
    const id = quick.user.id || quick.user._id;
    expect((await listed(id)).answers).toEqual([]);
    await expectStatus(await admin.put(`/api/users/${id}`).send({ name: 'Quick Added' }), 200);
  });
});

describe('the report form', () => {
  let line;
  // The form is sent with its files, so every value travels as text
  const report = (agent, fields) => {
    let request = agent.post(`/api/lines/${line._id}/issues`);
    for (const [key, value] of Object.entries(fields)) request = request.field(key, value);
    return request;
  };

  beforeAll(async () => {
    line = await createLine(admin, 'Forms Line');
    await ensureProblem('Jam');
    await ensureProblem('Leak');
    await expectStatus(await admin.put('/api/forms/issue_report').send({
      builtIn: [{ key: 'comments', required: true }],
      fields: [{ name: 'Lot number', type: 'text', required: true }, { name: 'Scrap', type: 'number', unit: 'kg' }, { name: 'Who saw it', type: 'person' }]
    }), 200);
  });

  test('an operator\'s report is asked for what the plant made needed, and answers its own fields', async () => {
    const noDetails = await expectStatus(await report(operator, { description: 'Jam', answers: JSON.stringify({ lot_number: 'L-1' }) }), 400);
    expect(JSON.stringify(noDetails.body)).toContain('Details is needed');
    const noLot = await expectStatus(await report(operator, { description: 'Jam', additionalComments: 'Stuck at the infeed', answers: '{}' }), 400);
    expect(JSON.stringify(noLot.body)).toContain('Lot number is needed');
    await expectStatus(await report(operator, { description: 'Jam', additionalComments: 'Stuck', answers: 'not json' }), 400);

    // An operator can pick a person without seeing the people page
    const people = data(await expectStatus(await operator.get('/api/forms/people'), 200)).people;
    const me = people[0];
    expect(Object.keys(people[0]).sort()).toEqual(['_id', 'name']);
    const things = data(await expectStatus(await operator.get('/api/forms/things'), 200)).things;
    expect(things.some(thing => thing.name === 'Forms Line')).toBe(true);

    const made = data(await expectStatus(await report(operator, {
      description: 'Jam', additionalComments: 'Stuck at the infeed', answers: JSON.stringify({ lot_number: 'L-204', scrap: '3.5', who_saw_it: String(me._id) })
    }), 201));
    expect(made.answers.map(answer => [answer.name, answer.value, answer.unit, answer.says])).toEqual([
      ['Lot number', 'L-204', undefined, undefined], ['Scrap', 3.5, 'kg', undefined], ['Who saw it', String(me._id), undefined, me.name]
    ]);
  });

  test('a report of a problem that is already open adds to it, with its own answers', async () => {
    const again = data(await expectStatus(await report(admin, { description: 'Jam', additionalComments: 'Again', answers: JSON.stringify({ lot_number: 'L-205' }) }), 200));
    const issue = await Issue.findById(again._id || again.issue?._id).lean();
    expect(issue.answers.find(answer => answer.field === 'lot_number').value).toBe('L-204');
    expect(issue.recurrences[0].answers.map(answer => answer.value)).toEqual(['L-205']);
    // And is asked the same
    await expectStatus(await report(admin, { description: 'Jam', additionalComments: 'Again', answers: '{}' }), 400);
  });

  test('a report that is not the form\'s (no answers sent) is taken as before', async () => {
    const made = data(await expectStatus(await report(operator, { description: 'Leak' }), 201));
    expect(made.answers).toEqual([]);
  });

  test('a photo can be made needed', async () => {
    await expectStatus(await admin.put('/api/forms/issue_report').send({ builtIn: [{ key: 'photo', required: true }], fields: [] }), 200);
    const refused = await expectStatus(await report(operator, { description: 'Leak', answers: '{}' }), 400);
    expect(JSON.stringify(refused.body)).toContain('A photo is needed');
    await expectStatus(await admin.put('/api/forms/issue_report').send({ builtIn: [] }), 200);
  });
});

describe('the resolve form', () => {
  let line;
  let options;
  const open = async (problem) => data(await expectStatus(await reportIssue(admin, line._id, { description: problem }), 201));
  const fix = (issue, more = {}) => admin.put(`/api/lines/${line._id}/issues/${issue._id}`).send({
    status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Replaced the worn guide.' }, ...more
  });

  beforeAll(async () => {
    line = await createLine(admin, 'Resolve Line');
    options = await createResolutionOptions(admin);
    await expectStatus(await admin.put('/api/forms/issue_resolve').send({
      builtIn: [{ key: 'details', required: true }, { key: 'temporary', hidden: true }],
      fields: [{ name: 'Part number', type: 'text', required: true }, { name: 'Minutes stopped', type: 'number', unit: 'min' }]
    }), 200);
    await expectStatus(await admin.put('/api/forms/issue_resolve').send({ builtIn: [{ key: 'details', hidden: true }] }), 400);
  });

  test('a fix answers the plant\'s own fields, and is asked for what is needed', async () => {
    const issue = await open('Guide worn');
    const refused = await expectStatus(await fix(issue, { answers: {} }), 400);
    expect(JSON.stringify(refused.body)).toContain('Part number is needed');
    const noDetails = await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${issue._id}`).send({
      status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: '' }, answers: { part_number: 'G-12' }
    }), 400);
    expect(JSON.stringify(noDetails.body)).toContain('Details of the fix is needed');
    // Refused, so still open
    expect((await Issue.findById(issue._id).lean()).status).not.toBe('resolved');

    const fixed = data(await expectStatus(await fix(issue, { answers: { part_number: 'G-12', minutes_stopped: 25 } }), 200));
    expect(fixed.resolution.answers.map(answer => [answer.name, answer.value, answer.unit])).toEqual([['Part number', 'G-12', undefined], ['Minutes stopped', 25, 'min']]);
  });

  test('the form sent with a photo\'s fields (as text) is read the same', async () => {
    const issue = await open('Belt slipping');
    const fixed = data(await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${issue._id}/resolve-with-attachments`)
      .field('status', 'resolved')
      .field('resolution[rootCause]', options.rootCause)
      .field('resolution[actionsTaken][0]', options.actionTaken)
      .field('resolution[additionalComments]', 'Tightened the belt.')
      .field('answers', JSON.stringify({ part_number: 'B-7' })), 200));
    expect(fixed.resolution.answers.map(answer => answer.value)).toEqual(['B-7']);
  });

  test('correcting a fix corrects its answers too; what is not sent stays', async () => {
    const issue = await open('Sensor dirty');
    await expectStatus(await fix(issue, { answers: { part_number: 'S-1', minutes_stopped: 5 } }), 200);
    const corrected = data(await expectStatus(await admin.put(`/api/lines/${line._id}/issues/${issue._id}/resolution`).send({
      resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Cleaned and realigned the sensor.' },
      reason: 'Wrong part number', answers: { part_number: 'S-2' }
    }), 200));
    expect(corrected.resolution.answers.map(answer => answer.value)).toEqual(['S-2', 5]);
  });

  test('a fix that is not the form\'s (no answers sent) is taken as before', async () => {
    const issue = await open('Label skewed');
    const fixed = data(await expectStatus(await fix(issue), 200));
    expect(fixed.resolution.answers || []).toEqual([]);
  });
});

describe('how the forms are used (the set-up page)', () => {
  const FormFill = require('../models/FormFill');
  const usage = async () => data(await expectStatus(await admin.get('/api/forms/usage'), 200)).forms;

  test('each form says how many fields it asks: always, of its own, of the plant\'s, and how many are needed', async () => {
    const product = (await usage()).find(form => form.key === 'product');
    // Set up above: the family is hidden, the revision needed; "Pack size" is needed,
    // "Allergen" retired, "Flour from" added
    expect(product.asks).toEqual({ always: 2, own: 3, yours: 2, needed: 2 });
    await expectStatus(await operator.get('/api/forms/usage'), 403);
  });

  test('a form\'s save can say how long it took; the page gives the middle time, and no person is kept', async () => {
    await FormFill.deleteMany({});
    for (const seconds of [20, 95, 40]) {
      await expectStatus(await add({ revision: 'T', answers: { pack_size: 6 }, fillSeconds: seconds }), 201);
    }
    // Not a time: taken as nothing said, and the save still goes through
    await expectStatus(await add({ revision: 'T', answers: { pack_size: 6 }, fillSeconds: 'long' }), 201);
    await expectStatus(await add({ revision: 'T', answers: { pack_size: 6 }, fillSeconds: 99999 }), 201);
    await new Promise(resolve => setTimeout(resolve, 300));
    const product = (await usage()).find(form => form.key === 'product');
    expect(product.fills).toEqual({ days: 30, count: 3, seconds: 40 });
    expect(Object.keys((await FormFill.findOne().lean())).sort()).toEqual(['__v', '_id', 'at', 'form', 'seconds']);
    expect((await usage()).find(form => form.key === 'person').fills).toEqual({ days: 30, count: 0, seconds: null });
  });
});
