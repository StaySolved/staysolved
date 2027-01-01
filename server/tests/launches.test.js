// tests/launches.test.js
// Launches: opened of a kind with its stages, covering a product, a
// tooling and a line, which are "being introduced" from the start; dates whose first is kept
// and whose moves say why; readiness lines; each stage signed by each function, with open
// points as actions; released after the last stage, and so is what it covers; a stage run
// again; on hold and cancelled with why; comments and what a trial run taught.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { createLine, createTooling, createProduct } = require('./helpers/fixtures');

let app;
let admin;
let signer;
let viewer;
let line;
let tooling;
let product;
const data = res => res.body.data;
const stageKind = async (model, id) => {
  const thing = await mongoose.model(model).findById(id).populate('stage', 'kind').lean();
  return thing.stage?.kind || 'released';
};

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { launches: true } });
  line = await createLine(admin, 'Line Launch');
  tooling = await createTooling(admin, 'Die 77', [line._id]);
  product = await createProduct(admin, 'Oat Bar', [tooling._id], [line._id]);
  signer = await createAgentWithPermissions(app, ['VIEW_LAUNCHES', 'SIGN_LAUNCH_STAGES', 'VIEW_ACTIONS'], { email: 'la.signer@test.local', roleKey: 'la_signer' });
  viewer = await createAgentWithPermissions(app, ['VIEW_LAUNCHES'], { email: 'la.viewer@test.local', roleKey: 'la_viewer' });
});
afterAll(stopTestApp);

let launch;

test('is opened of a kind, and what it covers is being introduced from the start', async () => {
  expect((await viewer.post('/api/launches').send({ kind: 'new_tool', title: 'x' })).status).toBe(403);
  expect((await admin.post('/api/launches').send({ kind: 'nothing', title: 'x' })).status).toBe(400);
  const opened = await admin.post('/api/launches').send({
    kind: 'new_tool', title: 'Die 77 for the oat bar', products: [String(product._id)], toolings: [String(tooling._id)], lines: [String(line._id)],
    plantDate: '2026-12-15', customerDate: '2026-12-20'
  });
  expect(opened.status).toBe(201);
  launch = data(opened);
  expect(launch.number).toMatch(/^LA\d{4}-\d{4}$/);
  expect(launch.stages.map(stage => stage.key)).toEqual(['trial', 'release']);
  expect(launch.functions).toEqual(['production', 'maintenance', 'quality']);
  expect(launch.stages[0]).toMatchObject({ current: true, missing: ['production', 'maintenance', 'quality'] });
  expect(launch.stages[0].lines.map(row => row.says)).toEqual(['The tool is in the plant\'s tree', 'Its PM is written']);
  expect(await stageKind('Product', product._id)).toBe('introducing');
  expect(await stageKind('Tooling', tooling._id)).toBe('introducing');
});

test('keeps its first day, and a move says why', async () => {
  expect((await admin.put(`/api/launches/${launch._id}`).send({ plantDate: { date: '2026-12-22' } })).status).toBe(400);
  const moved = data(await admin.put(`/api/launches/${launch._id}`).send({ plantDate: { date: '2026-12-22', why: 'The die came late' } }));
  expect(moved.plantDate).toMatchObject({ first: expect.stringContaining('2026-12-15'), date: expect.stringContaining('2026-12-22'), moves: [expect.objectContaining({ why: 'The die came late' })] });
});

test('each stage is signed by each function, with open points as actions, and the last releases it', async () => {
  const trial = launch.stages[0];
  const release = launch.stages[1];
  expect((await signer.post(`/api/launches/${launch._id}/stages/${release._id}/sign`).send({ function: 'quality' })).status).toBe(409);
  expect((await signer.post(`/api/launches/${launch._id}/stages/${trial._id}/sign`).send({ function: 'engineering' })).status).toBe(400);
  expect((await viewer.post(`/api/launches/${launch._id}/stages/${trial._id}/sign`).send({ function: 'quality' })).status).toBe(403);
  // A readiness line ticked, and one added
  const ticked = data(await signer.put(`/api/launches/${launch._id}/stages/${trial._id}/lines/${trial.lines[0]._id}`).send({ done: true }));
  expect(ticked.stages[0].lines[0].done).toBe(true);
  const added = data(await signer.put(`/api/launches/${launch._id}/stages/${trial._id}/lines`).send({ says: 'The first piece passed' }));
  expect(added.stages[0].lines.map(row => row.says)).toContain('The first piece passed');

  const signed = data(await signer.post(`/api/launches/${launch._id}/stages/${trial._id}/sign`).send({ function: 'production', openPoints: ['Teach the night crew the change'] }));
  expect(signed.openPoints).toBe(1);
  expect(signed.actions[0]).toMatchObject({ what: 'Teach the night crew the change', about: expect.objectContaining({ kind: 'launch' }) });
  expect((await signer.post(`/api/launches/${launch._id}/stages/${trial._id}/sign`).send({ function: 'production' })).status).toBe(409);
  await signer.post(`/api/launches/${launch._id}/stages/${trial._id}/sign`).send({ function: 'maintenance' });
  const next = data(await signer.post(`/api/launches/${launch._id}/stages/${trial._id}/sign`).send({ function: 'quality' }));
  expect(next.at).toBe(1);
  expect(next.stages[0].doneAt).toEqual(expect.any(String));
  for (const fn of ['production', 'maintenance']) await signer.post(`/api/launches/${launch._id}/stages/${release._id}/sign`).send({ function: fn });
  const done = data(await signer.post(`/api/launches/${launch._id}/stages/${release._id}/sign`).send({ function: 'quality' }));
  expect(done).toMatchObject({ state: 'released', releasedAt: expect.any(String) });
  expect(await stageKind('Product', product._id)).toBe('released');

  // The list says where each launch is
  const listed = data(await viewer.get('/api/launches')).launches.find(one => one._id === launch._id);
  expect(listed).toMatchObject({ state: 'released', openPoints: 1, moves: 1, owner: expect.objectContaining({ name: expect.any(String) }) });
});

test('a stage is run again, and a launch is put on hold or cancelled with why', async () => {
  const again = data(await admin.post(`/api/launches/${launch._id}/stages/${launch.stages[1]._id}/again`));
  expect(again).toMatchObject({ state: 'active', at: 1 });
  expect(again.stages[1]).toMatchObject({ runs: 2, signoffs: [], current: true });
  expect(again.stages[1].before[0].signoffs).toHaveLength(3);
  expect(await stageKind('Product', product._id)).toBe('introducing');
  expect((await admin.put(`/api/launches/${launch._id}`).send({ state: 'on_hold' })).status).toBe(400);
  expect(data(await admin.put(`/api/launches/${launch._id}`).send({ state: 'on_hold', why: 'Customer paused it' }))).toMatchObject({ state: 'on_hold', stateWhy: 'Customer paused it' });
  expect((await signer.post(`/api/launches/${launch._id}/stages/${launch.stages[1]._id}/sign`).send({ function: 'quality' })).status).toBe(409);
});

test('keeps everyone\'s comments, and what a trial run taught', async () => {
  const commented = data(await viewer.post(`/api/launches/${launch._id}/comments`).send({ says: 'Bring spare inserts' }));
  expect(commented.comments.at(-1)).toMatchObject({ says: 'Bring spare inserts' });
  const run = await mongoose.model('Run').create({ line: line._id, products: [{ product: product._id, name: 'Oat Bar' }], trial: true, state: 'ended', startedAt: new Date(), endedAt: new Date() });
  const taught = data(await viewer.post(`/api/launches/${launch._id}/learned`).send({ run: String(run._id), says: 'Warm the die for ten minutes first' }));
  expect(taught.trials.find(one => String(one._id) === String(run._id)).learned).toEqual([expect.objectContaining({ says: 'Warm the die for ten minutes first' })]);
});
