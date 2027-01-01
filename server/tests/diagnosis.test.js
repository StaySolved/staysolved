// tests/diagnosis.test.js
// Diagnostic trees on the issue: a tree that fits a call is offered on it,
// a walk is kept with the issue, and a draft tree is made from a problem's past fixes
// (services/diagnosisService.js).

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { expectStatus, createLine, reportIssue, createResolutionOptions } = require('./helpers/fixtures');
const Problem = require('../models/Problem');
const Issue = require('../models/Issue');

let app;
let admin;
let technician;
let operator;
let line;
let other;
let options;
let treeId;
const data = res => res.body.data;
const idOf = res => (res.body.data.issue || res.body.data)._id;
const report = async (description, on = line) => idOf(await expectStatus(await reportIssue(admin, on._id, { description }), 201));
const fixed = async (description, cause, action, on = line) => {
  const id = await report(description, on);
  await expectStatus(await admin.put(`/api/lines/${on._id}/issues/${id}`).send({ status: 'resolved', resolution: { rootCause: cause, actionsTaken: [action] } }), 200);
  return id;
};
const forIssue = async (agent, id) => data(await expectStatus(await agent.get(`/api/diagnostic-trees/for-issue/${id}`), 200));
const walk = (agent, id, body) => agent.post(`/api/diagnostic-trees/for-issue/${id}/walk`).send(body);

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { diagnostic_trees: true } });
  technician = await createAgentWithPermissions(app, [...starter('technician'), 'VIEW_DIAGNOSTIC_TREES'], { email: 'diag-tech@test.local', roleKey: 'diag_technician' });
  operator = await createAgentWithPermissions(app, [...starter('operator'), 'VIEW_DIAGNOSTIC_TREES'], { email: 'diag-op@test.local', roleKey: 'diag_operator' });
  line = await createLine(admin, 'Wrapper 3');
  other = await createLine(admin, 'Oven 1');
  options = await createResolutionOptions(admin);
  await expectStatus(await admin.post('/api/resolution/root-causes').send({ key: 'bad_roll', label: 'Film roll defect' }), 201);
  await expectStatus(await admin.post('/api/resolution/actions-taken').send({ key: 'rethreaded', label: 'Re-threaded the film' }), 201);

  const made = data(await expectStatus(await admin.post('/api/diagnostic-trees').send({ name: 'Film break', key: 'film_break', triggerKeywords: ['film break'] }), 201)).tree;
  treeId = made._id;
  const node = body => admin.post(`/api/diagnostic-trees/${treeId}/nodes`).send(body);
  await node({ nodeId: 'q1', nodeType: 'question', label: 'Did it break right after a roll change?', order: 0 });
  await node({ nodeId: 'a1', parentId: 'q1', nodeType: 'action', label: 'Re-thread the film and check the splice tape.', order: 0 });
  await node({ nodeId: 'c1', parentId: 'q1', nodeType: 'root_cause', label: 'Film roll defect.', order: 1 });
  await expectStatus(await admin.put(`/api/diagnostic-trees/${treeId}/nodes/q1`).send({
    nodeType: 'question', label: 'Did it break right after a roll change?', options: [{ label: 'Yes', targetNodeId: 'a1' }, { label: 'No', targetNodeId: 'c1' }]
  }), 200);
});
afterAll(stopTestApp);

test('a tree is offered on an issue it fits: by a keyword, its line or its problem, the problem first', async () => {
  const id = await report('Film break');
  expect((await forIssue(technician, id)).trees.map(tree => [tree.name, tree.fits])).toEqual([['Film break', 'keyword']]);
  // Nothing fits another problem on another line
  const jam = await report('Product jam', other);
  expect((await forIssue(technician, jam)).trees).toEqual([]);
  // Linked to that line, it is offered there; made for the problem, that says so
  await expectStatus(await admin.put(`/api/diagnostic-trees/${treeId}`).send({ linkedLines: [String(other._id)] }), 200);
  expect((await forIssue(technician, jam)).trees.map(tree => tree.fits)).toEqual(['line']);
  const problem = await Problem.findOne({ problemName: 'Film break' });
  await expectStatus(await admin.put(`/api/diagnostic-trees/${treeId}`).send({ linkedLines: [], problems: [String(problem._id)] }), 200);
  expect((await forIssue(technician, id)).trees.map(tree => tree.fits)).toEqual(['problem']);
  // Someone who cannot see trees is not offered them
  const plain = await createAgentWithPermissions(app, starter('operator'), { email: 'diag-plain@test.local', roleKey: 'diag_plain' });
  await expectStatus(await plain.get(`/api/diagnostic-trees/for-issue/${id}`), 403);
});

test('a walk is kept with the issue as it goes, in the tree\'s words, and says where it ended', async () => {
  // (on the other line: the first test's report is still open on this one)
  const id = await report('Film break', other);
  await expectStatus(await technician.put(`/api/lines/${other._id}/issues/${id}`).send({ status: 'in_progress' }), 200);
  // Working on issues is what lets a person walk a tree on one
  await expectStatus(await walk(operator, id, { tree: treeId, steps: [{ nodeId: 'q1' }] }), 403);
  await expectStatus(await walk(technician, id, { tree: treeId, steps: [{ nodeId: 'nope' }] }), 400);
  await expectStatus(await walk(technician, id, { tree: treeId, steps: [{ nodeId: 'q1', answer: 'Maybe' }] }), 400);
  await expectStatus(await walk(technician, id, { tree: treeId, steps: [] }), 400);

  const first = data(await expectStatus(await walk(technician, id, { tree: treeId, steps: [{ nodeId: 'q1', answer: 'No' }] }), 200));
  expect(first.diagnoses).toHaveLength(1);
  expect(first.diagnosis.endedAt).toBeUndefined();
  // The next save replaces the unfinished walk; finishing it says where it ended
  const done = data(await expectStatus(await walk(technician, id, { tree: treeId, steps: [{ nodeId: 'q1', answer: 'No' }, { nodeId: 'c1' }], finished: true }), 200));
  expect(done.diagnoses).toHaveLength(1);
  expect(done.diagnosis).toMatchObject({
    treeName: 'Film break', outcome: { nodeType: 'root_cause', label: 'Film roll defect.' },
    steps: [{ nodeId: 'q1', label: 'Did it break right after a roll change?', answer: 'No' }, { nodeId: 'c1', nodeType: 'root_cause' }]
  });
  expect(done.diagnosis.endedAt).toBeTruthy();
  // It is said on the issue's notes, and a later change to the tree does not change what was kept
  const saved = await Issue.findById(id).lean();
  expect(saved.workNotes.pop()).toMatchObject({ eventType: 'diagnosis', text: 'Diagnostic tree "Film break" walked: ended at "Film roll defect."' });
  await expectStatus(await admin.put(`/api/diagnostic-trees/${treeId}/nodes/c1`).send({ nodeType: 'root_cause', label: 'Bad roll from the supplier.' }), 200);
  expect((await forIssue(technician, id)).diagnoses[0].outcome.label).toBe('Film roll defect.');
  // A second walk of the same tree is a walk of its own; none on a resolved issue
  expect(data(await expectStatus(await walk(technician, id, { tree: treeId, steps: [{ nodeId: 'q1', answer: 'Yes' }] }), 200)).diagnoses).toHaveLength(2);
  await expectStatus(await admin.put(`/api/lines/${other._id}/issues/${id}`).send({ status: 'resolved', resolution: { rootCause: 'bad_roll', actionsTaken: ['rethreaded'] } }), 200);
  await expectStatus(await walk(technician, id, { tree: treeId, steps: [{ nodeId: 'q1' }] }), 409);
});

test('a draft tree is made from a problem\'s past fixes: the causes, most frequent first, with what was done', async () => {
  const draft = body => admin.post('/api/diagnostic-trees/draft').send(body);
  await expectStatus(await technician.post('/api/diagnostic-trees/draft').send({}), 403);
  await expectStatus(await draft({}), 400);
  await fixed('Seal leak', options.rootCause, options.actionTaken);
  const problem = await Problem.findOne({ problemName: 'Seal leak' });
  // Too few fixes say too little
  expect((await draft({ problemId: String(problem._id) })).body.message).toContain('a draft needs at least 3');
  await fixed('Seal leak', options.rootCause, options.actionTaken);
  await fixed('Seal leak', 'bad_roll', 'rethreaded');
  await fixed('Seal leak', options.rootCause, 'rethreaded', other);
  // A trial run's fix is left out, as everywhere
  const trial = await fixed('Seal leak', 'bad_roll', 'rethreaded');
  await Issue.updateOne({ _id: trial }, { $set: { trial: true } });

  const tree = data(await expectStatus(await draft({ problemId: String(problem._id) }), 201)).tree;
  expect(tree).toMatchObject({ name: 'Seal leak', draft: true, draftedFrom: { fixes: 4 } });
  expect(tree.problems.map(String)).toEqual([String(problem._id)]);
  expect(tree.nodes.map(node => [node.nodeId, node.nodeType, node.label])).toEqual([
    ['check_1', 'check', 'Is it: Worn part?'],
    ['cause_1', 'root_cause', 'Worn part'],
    ['check_2', 'check', 'Is it: Film roll defect?'],
    ['cause_2', 'root_cause', 'Film roll defect'],
    ['none_of_these', 'info', 'None of the causes recorded so far. Find the cause, and record it when you resolve the issue.']
  ]);
  const [check1, cause1, check2] = tree.nodes;
  expect(check1.notes).toBe('The cause in 3 of 4 recorded fixes.');
  expect(check1.options).toMatchObject([{ label: 'Yes', targetNodeId: 'cause_1' }, { label: 'No', targetNodeId: 'check_2' }]);
  expect(cause1.notes).toBe('What was done before: Replaced part; Re-threaded the film.');
  expect(check2.options[1].targetNodeId).toBe('none_of_these');

  // On one line, only that line's fixes count
  const onLine = data(await expectStatus(await draft({ problemId: String(problem._id), lineId: String(line._id) }), 201)).tree;
  expect(onLine).toMatchObject({ name: 'Seal leak, Wrapper 3', draftedFrom: { fixes: 3 } });

  // A draft is not offered on an issue until someone who manages trees says it is ready
  const open = await report('Seal leak');
  expect((await forIssue(technician, open)).trees).toEqual([]);
  await expectStatus(await admin.put(`/api/diagnostic-trees/${tree._id}`).send({ draft: false }), 200);
  expect((await forIssue(technician, open)).trees.map(one => [one.name, one.fits])).toEqual([['Seal leak', 'problem']]);
});
