// tests/quality.test.js
// A quality issue: report, hold information, then disposition per product.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, createTooling, createProduct, reportIssue } = require('./helpers/fixtures');

let agent;
let line;
let tooling;
let product;

let app;
beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Quality');
  tooling = await createTooling(agent, 'Die Q', [line._id]);
  product = await createProduct(agent, 'Oat Cookie', [tooling._id]);
});

afterAll(stopTestApp);

async function reportQualityIssue(description) {
  const res = await reportIssue(agent, line._id, {
    description,
    isQualityRelated: 'true',
    qualityToolingId: tooling._id,
    qualityProductIds: [product._id]
  });
  expect(res.status).toBe(201);
  return (res.body.data.issue || res.body.data)._id;
}

describe('quality hold', () => {
  test('report, record the hold and disposition the held product', async () => {
    const id = await reportQualityIssue('Underweight pack');

    const hold = await agent.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send({
      productOnHold: 'yes',
      affectedTooling: tooling._id,
      affectedProductNames: ['Oat Cookie'],
      cleanPointIdentified: 'yes',
      cleanPointDescription: 'Pallet 12',
      holdDetails: { holdTagNumber: 'H-001', location: 'QA cage', estimatedQuantity: '200' }
    });
    expect(hold.status).toBe(200);

    const disposition = await agent.put(`/api/quality/issues/${id}/disposition`).send({
      productDispositions: [{ productName: 'Oat Cookie', dispositions: [{ status: 'scrap', quantity: 200 }] }]
    });
    expect(disposition.status).toBe(200);

    const list = await agent.get(`/api/lines/${line._id}/issues`);
    const issue = list.body.data.issues.find(i => i._id === id);
    expect(issue.qualityHold.affectedProductNames).toEqual(['Oat Cookie']);
    expect(issue.qualityHold.productDispositions[0].productName).toBe('Oat Cookie');
  });

  test('a product that is not on hold cannot be dispositioned', async () => {
    const id = await reportQualityIssue('Broken biscuits');

    const hold = await agent.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send({
      productOnHold: 'no',
      notOnHoldReason: 'Caught at the line, nothing left the area'
    });
    expect(hold.status).toBe(200);

    const disposition = await agent.put(`/api/quality/issues/${id}/disposition`).send({ status: 'released' });
    expect(disposition.status).toBe(400);
  });

  test('tooling from another machine is refused on the hold', async () => {
    const id = await reportQualityIssue('Seal failure');
    const other = await createLine(agent, 'Line Other');
    const otherTooling = await createTooling(agent, 'Die Other', [other._id]);

    const res = await agent.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send({
      productOnHold: 'yes',
      affectedTooling: otherTooling._id
    });
    expect(res.status).toBe(400);
  });

  test('quality answers a hold that was asked for; placing and releasing are two permissions', async () => {
    const { createAgentWithPermissions } = require('./helpers/testApp');
    const id = await reportQualityIssue('Short weight');
    // Reported, the issue asks for a hold: it is on the list to answer, and on the board
    const waiting = (await agent.get('/api/quality/issues/needs-followup')).body.data.issues;
    expect(waiting.find(row => row._id === id).qualityHold).toMatchObject({ holdInfoCompleted: false, affectedProductNames: ['Oat Cookie'] });
    const card = (await agent.get('/api/dashboard/lines')).body.data.lines.find(one => String(one._id) === String(line._id));
    expect(card.openIssues.find(one => String(one._id) === id)).toMatchObject({ isQualityRelated: true, qualityHold: { holdInfoCompleted: false } });

    const placer = await createAgentWithPermissions(app, ['VIEW_LINES', 'VIEW_DASHBOARD', 'VIEW_QUALITY_DASHBOARD', 'QUALITY_HOLD_RESPONSIBLE'], { email: 'placer@test.local', roleKey: 'hold_placer' });
    const answer = { productOnHold: 'yes', affectedTooling: tooling._id, affectedProductNames: ['Oat Cookie'], cleanPointDescription: 'Since 10:00', holdDetails: { holdTagNumber: 'H-9', location: 'Dock 2', estimatedQuantity: '40' } };
    expect((await placer.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send(answer)).status).toBe(200);
    // Placing a hold does not let a person release it
    expect((await placer.put(`/api/quality/issues/${id}/disposition`).send({ status: 'released' })).status).toBe(403);
    const pending = (await agent.get('/api/quality/issues/pending-disposition')).body.data.issues;
    expect(pending.find(row => row._id === id).qualityHold.holdDetails).toMatchObject({ location: 'Dock 2', holdPlacedBy: { name: expect.any(String) } });
    expect((await agent.put(`/api/quality/issues/${id}/disposition`).send({ status: 'released', notes: 'Reweighed, in spec' })).status).toBe(200);
    expect(((await agent.get('/api/quality/dashboard')).body.data.summary.dispositioned.released)).toBeGreaterThanOrEqual(1);
  });

  test('a hold is placed with no issue and no line, and is dispositioned like any other', async () => {
    const { createAgentWithPermissions } = require('./helpers/testApp');
    const Issue = require('../models/Issue');
    const before = await Issue.countDocuments();
    const sent = { title: 'Supplier flour lot 4471: possible foreign material', source: 'supplier', location: 'Warehouse bay 3', estimatedQuantity: '12 sacks', holdTagNumber: 'H-77', productNames: ['Oat Cookie'] };
    const viewer = await createAgentWithPermissions(app, ['VIEW_QUALITY_DASHBOARD'], { email: 'hold-viewer@test.local', roleKey: 'hold_viewer' });
    expect((await viewer.post('/api/quality/holds').send(sent)).status).toBe(403);
    expect((await agent.post('/api/quality/holds').send({ ...sent, location: '' })).status).toBe(400);
    expect((await agent.post('/api/quality/holds').send({ ...sent, source: 'issue' })).status).toBe(400);
    expect((await agent.post('/api/quality/holds').send({ ...sent, productNames: ['No such product'] })).status).toBe(400);
    const placed = await agent.post('/api/quality/holds').send(sent);
    expect(placed.status).toBe(201);
    const row = placed.body.data;
    expect(row).toMatchObject({ standalone: true, description: sent.title, line: null, qualityHold: { source: 'supplier', productOnHold: 'yes', holdDetails: { location: 'Warehouse bay 3' } } });
    // No issue was made for it
    expect(await Issue.countDocuments()).toBe(before);

    // It is on the list of product on hold, opens by its own id, and counts in the analytics
    const pending = (await agent.get('/api/quality/issues/pending-disposition')).body.data.issues;
    expect(pending.some(one => one._id === row._id && one.standalone)).toBe(true);
    expect((await agent.get(`/api/quality/issues/${row._id}`)).body.data.issue.description).toBe(sent.title);
    const analytics = await agent.get('/api/quality/analytics');
    expect(analytics.status).toBe(200);

    const done = await agent.put(`/api/quality/issues/${row._id}/disposition`).send({
      productDispositions: [{ productName: 'Oat Cookie', dispositions: [{ status: 'returned_supplier', quantity: 12 }] }]
    });
    expect(done.status).toBe(200);
    expect(done.body.data.qualityHold.disposition.status).toBe('returned_supplier');
    const recent = (await agent.get('/api/quality/analytics/recent-dispositions')).body.data.dispositions;
    expect(recent[0]).toMatchObject({ standalone: true, description: sent.title });
  });

  test('dispositions are the plant\'s list: its own entry is taken and counts as what it means; an unknown one is refused', async () => {
    const list = async () => (await agent.get('/api/lists')).body.data.lists.find(one => one.key === 'dispositions');
    expect((await list()).entries.map(entry => [entry.key, entry.means])).toEqual([
      ['scrap', 'scrapped'], ['rework', 'reworked'], ['sort_inspect', 'sorted'], ['released', 'released'], ['returned_supplier', 'returned']
    ]);
    const regrind = (await agent.post('/api/lists/dispositions/entries').send({ name: 'Regrind', means: 'scrapped' })).body.data;
    expect(regrind.key).toBe('regrind');

    const id = await reportQualityIssue('Cracked shells');
    const held = { productOnHold: 'yes', affectedTooling: tooling._id, affectedProductNames: ['Oat Cookie'], cleanPointDescription: 'Since 10:00', holdDetails: { holdTagNumber: 'H-20', location: 'QA cage', estimatedQuantity: '50' } };
    expect((await agent.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send(held)).status).toBe(200);
    const disposition = status => agent.put(`/api/quality/issues/${id}/disposition`).send({ productDispositions: [{ productName: 'Oat Cookie', dispositions: [{ status, quantity: 50 }] }] });
    expect((await disposition('melted')).status).toBe(400);
    const before = (await agent.get('/api/quality/analytics')).body.data;
    expect((await disposition('regrind')).status).toBe(200);
    // The plant's own word counts as scrapped in the numbers, and is named in the breakdown
    const after = (await agent.get('/api/quality/analytics')).body.data;
    expect(after.dispositionBreakdown.find(row => row.status === 'regrind')).toMatchObject({ label: 'Regrind', means: 'scrapped', count: 1 });
    const scrappedOn = data => data.toolingBreakdown.find(row => row.toolingName === 'Die Q')?.scrapped;
    expect(scrappedOn(after)).toBe((scrappedOn(before) || 0) + 1);

    // Used, it is switched off, not removed; switched off, it is no longer taken
    expect((await agent.delete(`/api/lists/dispositions/entries/${regrind._id}`)).status).toBe(409);
    expect((await agent.put(`/api/lists/dispositions/entries/${regrind._id}`).send({ isActive: false })).status).toBe(200);
    const next = await reportQualityIssue('Pale bake');
    expect((await agent.put(`/api/lines/${line._id}/issues/${next}/quality-hold`).send(held)).status).toBe(200);
    expect((await agent.put(`/api/quality/issues/${next}/disposition`).send({ status: 'regrind' })).status).toBe(400);
    expect((await agent.put(`/api/quality/issues/${next}/disposition`).send({ status: 'scrap' })).status).toBe(200);
  });
});

describe('how much is on hold, and where', () => {
  const held = more => ({ productOnHold: 'yes', affectedTooling: tooling._id, affectedProductNames: ['Oat Cookie'], cleanPointIdentified: 'yes', cleanPointDescription: 'Since 14:00', holdDetails: { holdTagNumber: 'QH-9', ...more } });

  test('a quantity in one of the plant\'s units, and several places each with its lot', async () => {
    const id = await reportQualityIssue('Seal leak');
    const url = `/api/lines/${line._id}/issues/${id}/quality-hold`;
    // Not a unit of the plant's, a quantity of nothing, places holding more than the quantity, or nowhere: refused
    expect((await agent.put(url).send(held({ quantity: { amount: 1200, unit: 'bushels' }, places: [{ where: 'Cage 2' }] }))).status).toBe(400);
    expect((await agent.put(url).send(held({ quantity: { amount: 0, unit: 'pieces' }, places: [{ where: 'Cage 2' }] }))).status).toBe(400);
    expect((await agent.put(url).send(held({ quantity: { amount: 100, unit: 'cases' }, places: [{ where: 'Cage 2', amount: 80 }, { where: 'Dock', amount: 40 }] }))).status).toBe(400);
    expect((await agent.put(url).send(held({ quantity: { amount: 100, unit: 'cases' }, places: [{ where: ' ' }] }))).status).toBe(400);
    const res = await agent.put(url).send(held({ quantity: { amount: 100, unit: 'cases' }, places: [{ where: 'Cage 2', lot: 'L-2211', amount: 60 }, { where: 'Dock', lot: 'L-2212', amount: 40 }] }));
    expect(res.status).toBe(200);
    const Hold = require('../models/Hold');
    const hold = await Hold.findOne({ issue: id }).lean();
    expect(hold.quantity).toEqual({ amount: 100, unit: 'cases' });
    expect(hold.places).toEqual([{ where: 'Cage 2', lot: 'L-2211', amount: 60 }, { where: 'Dock', lot: 'L-2212', amount: 40 }]);
    // The older screens read it in words
    expect(hold.holdDetails).toMatchObject({ location: 'Cage 2; Dock', estimatedQuantity: '100 cases' });
  });

  test('the dispositions add up to all of it, no more and no less', async () => {
    const id = await reportQualityIssue('Crooked cookies');
    expect((await agent.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send(held({ quantity: { amount: 100, unit: 'cases' }, places: [{ where: 'Cage 2' }] }))).status).toBe(200);
    const send = dispositions => agent.put(`/api/quality/issues/${id}/disposition`).send({ productDispositions: [{ productName: 'Oat Cookie', dispositions }] });
    const short = await send([{ status: 'scrap', quantity: 30 }, { status: 'released', quantity: 50 }]);
    expect(short.status).toBe(400);
    expect(short.body.message).toBe('The dispositions add up to 80 of the 100 cases on hold: they must add up to all of it');
    expect((await send([{ status: 'scrap', quantity: 30 }, { status: 'released', quantity: 80 }])).status).toBe(400);
    expect((await send([{ status: 'scrap', quantity: 30 }, { status: 'released', quantity: 70 }])).status).toBe(200);
  });

  test('a hold placed with no issue has its quantity and places too; a hold with no quantity is dispositioned as before', async () => {
    const placed = await agent.post('/api/quality/holds').send({ title: 'Supplier film, wrong gauge', source: 'supplier', quantity: { amount: 12, unit: 'pallets' }, places: [{ where: 'Receiving', lot: 'F-88', amount: 12 }] });
    expect(placed.status).toBe(201);
    const hold = await require('../models/Hold').findById(placed.body.data.hold).lean();
    expect(hold).toMatchObject({ quantity: { amount: 12, unit: 'pallets' }, places: [{ where: 'Receiving', lot: 'F-88', amount: 12 }] });
    // The plant's units are its list
    const units = (await agent.get('/api/lists').then(res => res.body.data.lists)).find(list => list.key === 'units');
    expect(units.entries.map(entry => entry.key)).toEqual(['pieces', 'cases', 'pallets', 'kg', 'lb', 'each']);
  });
});

describe('sorting and rework are steps, checked again; a concession says its limit', () => {
  const held = { productOnHold: 'yes', affectedTooling: tooling?._id, affectedProductNames: ['Oat Cookie'], cleanPointIdentified: 'yes', cleanPointDescription: 'Since 14:00', holdDetails: { holdTagNumber: 'QH-11', quantity: { amount: 100, unit: 'cases' }, places: [{ where: 'Cage 2' }] } };
  let id;

  test('product reworked becomes a step to check again, and the hold waits for it', async () => {
    id = await reportQualityIssue('Wrapper misfeed');
    expect((await agent.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send({ ...held, affectedTooling: tooling._id })).status).toBe(200);
    const done = await agent.put(`/api/quality/issues/${id}/disposition`).send({ productDispositions: [{ productName: 'Oat Cookie', dispositions: [{ status: 'scrap', quantity: 20 }, { status: 'rework', quantity: 80 }] }] });
    expect(done.status).toBe(200);
    const hold = await require('../models/Hold').findOne({ issue: id }).lean();
    expect(hold.rechecks).toEqual([expect.objectContaining({ productName: 'Oat Cookie', status: 'rework', quantity: 80, done: false })]);
    const listed = (await agent.get('/api/quality/issues/to-check-again')).body.data.issues;
    expect(listed.some(row => String(row.hold) === String(hold._id))).toBe(true);
    expect((await agent.get('/api/quality/dashboard')).body.data.summary.toCheckAgain).toBe(1);
  });

  test('checked again: good and bad add up to the step, the bad gets a disposition that is not another rework', async () => {
    const hold = await require('../models/Hold').findOne({ issue: id }).lean();
    const step = hold.rechecks[0]._id;
    const url = `/api/quality/holds/${hold._id}/rechecks/${step}`;
    expect((await agent.put(url).send({ good: 70, bad: 5, badStatus: 'scrap' })).status).toBe(400);
    expect((await agent.put(url).send({ good: 70, bad: 10 })).status).toBe(400);
    expect((await agent.put(url).send({ good: 70, bad: 10, badStatus: 'rework' })).status).toBe(400);
    const res = await agent.put(url).send({ good: 70, bad: 10, badStatus: 'scrap' });
    expect(res.status).toBe(200);
    const after = await require('../models/Hold').findById(hold._id).lean();
    expect(after.rechecks[0]).toMatchObject({ done: true, good: 70, bad: 10, badStatus: 'scrap', by: expect.anything() });
    expect((await agent.put(url).send({ good: 80, bad: 0 })).status).toBe(409);
    expect((await agent.get('/api/quality/issues/to-check-again')).body.data.issues.some(row => String(row.hold) === String(hold._id))).toBe(false);
  });

  test('a concession says its limit, and until when where it ends', async () => {
    const concession = (await agent.post('/api/lists/dispositions/entries').send({ name: 'Concession', means: 'concession' })).body.data;
    const next = await reportQualityIssue('Label skew');
    expect((await agent.put(`/api/lines/${line._id}/issues/${next}/quality-hold`).send({ ...held, affectedTooling: tooling._id })).status).toBe(200);
    const send = more => agent.put(`/api/quality/issues/${next}/disposition`).send({ productDispositions: [{ productName: 'Oat Cookie', dispositions: [{ status: concession.key, quantity: 100, ...more }] }] });
    expect((await send({})).status).toBe(400);
    expect((await send({ concession: { limit: ' ' } })).status).toBe(400);
    expect((await send({ concession: { limit: 'To Acme only, deviation D-12', until: '2026-12-31' } })).status).toBe(200);
    const hold = await require('../models/Hold').findOne({ issue: next }).lean();
    expect(hold.productDispositions[0].dispositions[0].concession).toEqual({ limit: 'To Acme only, deviation D-12', until: '2026-12-31' });
    expect(hold.rechecks).toEqual([]);
  });
});

describe('a hold shows on its line until its product is dispositioned and checked again', () => {
  test('on the board while held, still while a step waits, gone once all of it is said', async () => {
    const card = async () => {
      const board = (await agent.get('/api/dashboard/lines')).body.data;
      return (board.lines || board).find(one => String(one._id) === String(line._id));
    };
    const id = await reportQualityIssue('Film break');
    expect((await agent.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send({
      productOnHold: 'yes', affectedTooling: tooling._id, affectedProductNames: ['Oat Cookie'], cleanPointIdentified: 'yes', cleanPointDescription: 'since 14:00',
      holdDetails: { holdTagNumber: 'QH-21', quantity: { amount: 10, unit: 'cases' }, places: [{ where: 'Cage 1' }] }
    })).status).toBe(200);
    expect((await card()).holdsOpen).toContainEqual({ what: 'Oat Cookie', since: 'since 14:00' });
    await agent.put(`/api/quality/issues/${id}/disposition`).send({ productDispositions: [{ productName: 'Oat Cookie', dispositions: [{ status: 'rework', quantity: 10 }] }] });
    expect((await card()).holdsOpen).toContainEqual({ what: 'Oat Cookie', since: 'since 14:00' });
    const hold = await require('../models/Hold').findOne({ issue: id }).lean();
    await agent.put(`/api/quality/holds/${hold._id}/rechecks/${hold.rechecks[0]._id}`).send({ good: 10, bad: 0 });
    expect((await card()).holdsOpen.filter(one => one.since === 'since 14:00')).toEqual([]);
  });
});

describe('the clean point and the tag are the plant\'s choice', () => {
  test('needed at first; taken without them once the plant says they are not needed', async () => {
    const id = await reportQualityIssue('Chipped edges');
    const url = `/api/lines/${line._id}/issues/${id}/quality-hold`;
    const answer = more => ({ productOnHold: 'yes', affectedTooling: tooling._id, affectedProductNames: ['Oat Cookie'], holdDetails: { places: [{ where: 'Cage 3' }], ...more } });
    const noClean = await agent.put(url).send(answer({ holdTagNumber: 'QH-30' }));
    expect(noClean.status).toBe(400);
    expect(noClean.body.message).toBe('The clean point is needed');
    expect((await agent.put(url).send({ ...answer({}), cleanPointDescription: 'Since 9:00' })).body.message).toBe('The hold tag is needed');
    // The plant's hold form: neither needed
    expect((await agent.put('/api/forms/hold').send({ builtIn: [{ key: 'cleanPoint', hidden: false, required: false }, { key: 'tag', hidden: true, required: false }], fields: [] })).status).toBe(200);
    expect((await agent.put(url).send(answer({}))).status).toBe(200);
    const forms = (await agent.get('/api/forms')).body.data;
    expect((forms.forms || forms).find(form => form.key === 'hold').builtIn.map(field => [field.key, field.hidden, field.required])).toEqual([['cleanPoint', false, false], ['tag', true, false]]);
  });
});

test('the assistant reads what waits to be checked again, with how much is on hold and where', async () => {
  const id = await reportQualityIssue('Torn wrapper');
  await agent.put(`/api/lines/${line._id}/issues/${id}/quality-hold`).send({
    productOnHold: 'yes', affectedTooling: tooling._id, affectedProductNames: ['Oat Cookie'], cleanPointDescription: 'Since noon',
    holdDetails: { holdTagNumber: 'QH-40', quantity: { amount: 12, unit: 'cases' }, places: [{ where: 'Cage 4', lot: 'L-9' }] }
  });
  await agent.put(`/api/quality/issues/${id}/disposition`).send({ productDispositions: [{ productName: 'Oat Cookie', dispositions: [{ status: 'sort_inspect', quantity: 12 }] }] });
  const merlinTools = require('../services/merlinTools');
  const said = (await merlinTools.execute('query_data', { collection: 'quality_holds', filters: { view: 'to_check_again' } }, { permissions: ['VIEW_QUALITY_DASHBOARD'] })).result;
  const mine = said.issues.find(one => String(one.id) === String(id));
  expect(mine).toMatchObject({ quantity: { amount: 12, unit: 'cases' }, places: [{ where: 'Cage 4', lot: 'L-9', amount: null }], toCheckAgain: [{ status: 'sort_inspect', quantity: 12 }] });
});

