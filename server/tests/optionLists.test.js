// tests/optionLists.test.js
// Problems, root causes, actions taken and long-term reasons. Deactivating an option keeps
// it in the plant's list and keeps its name wherever it was used, but stops it being offered.
// Deleting is only for an option no issue uses. (Before, both buttons deleted it, nothing
// listed the result, and the charts drew its key in place of its name.)

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine, reportIssue, expectStatus } = require('./helpers/fixtures');

let agent;
let line;

const LISTS = {
  rootCause: { url: '/api/resolution/root-causes', field: 'rootCauses' },
  actionTaken: { url: '/api/resolution/actions-taken', field: 'actionsTaken' },
  longTermReason: { url: '/api/long-term-reasons', field: 'reasons' }
};

const made = res => res.body.data.rootCause || res.body.data.actionTaken || res.body.data.reason || res.body.data;
const add = async (list, key, label) => made(await expectStatus(await agent.post(list.url).send({ key, label }), 201));
const listed = async (list, activeOnly) => (await agent.get(list.url).query(activeOnly ? { activeOnly: 'true' } : {})).body.data[list.field];
const setActive = (list, option, isActive) => agent.put(`${list.url}/${option._id}`).send({ isActive });
const issueUrl = id => `/api/lines/${line._id}/issues/${id}`;
const issueId = res => (res.body.data.issue || res.body.data)._id;

async function inProgress(description) {
  const id = issueId(await expectStatus(await reportIssue(agent, line._id, { description }), 201));
  await expectStatus(await agent.put(issueUrl(id)).send({ status: 'in_progress' }), 200);
  return id;
}

const resolveWith = (id, rootCause, action) => agent.put(issueUrl(id)).send({
  status: 'resolved', resolution: { rootCause, actionsTaken: [action], additionalComments: 'Fitted a new guide' }
});

beforeAll(async () => {
  const app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Options');
});

afterAll(stopTestApp);

describe.each(Object.entries(LISTS))('%s', (name, list) => {
  test('a deactivated option stays in the list, is no longer offered, and can be activated again', async () => {
    const option = await add(list, `${name.toLowerCase()}_toggle`, 'Toggle me');

    await expectStatus(await setActive(list, option, false), 200);
    expect((await listed(list)).find(o => o._id === option._id)).toMatchObject({ label: 'Toggle me', isActive: false });
    expect((await listed(list, true)).some(o => o._id === option._id)).toBe(false);

    await expectStatus(await setActive(list, option, true), 200);
    expect((await listed(list, true)).find(o => o._id === option._id)).toMatchObject({ isActive: true });
  });

  test('an option no issue uses is deleted and leaves the list', async () => {
    const option = await add(list, `${name.toLowerCase()}_unused`, 'Never used');
    await expectStatus(await agent.delete(`${list.url}/${option._id}`), 200);
    expect((await listed(list)).some(o => o._id === option._id)).toBe(false);
  });

  test('adding one again while it is deactivated says to activate it', async () => {
    const option = await add(list, `${name.toLowerCase()}_again`, 'Add me twice');
    await expectStatus(await setActive(list, option, false), 200);
    const again = await agent.post(list.url).send({ key: `${name.toLowerCase()}_again`, label: 'Add me twice' });
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/deactivated/i);
  });
});

describe('an option that issues use', () => {
  let cause;
  let action;

  beforeAll(async () => {
    cause = await add(LISTS.rootCause, 'worn_guide', 'Worn infeed guide');
    action = await add(LISTS.actionTaken, 'replaced_guide', 'Replaced the guide');
    // Twice: "seen before" speaks from two past fixes of a problem on a line
    await expectStatus(await resolveWith(await inProgress('Product jam'), 'worn_guide', 'replaced_guide'), 200);
    await expectStatus(await resolveWith(await inProgress('Product jam'), 'worn_guide', 'replaced_guide'), 200);
  });

  test('cannot be deleted, and the refusal says how many issues use it', async () => {
    for (const [list, option] of [[LISTS.rootCause, cause], [LISTS.actionTaken, action]]) {
      const refused = await agent.delete(`${list.url}/${option._id}`);
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: 'OPTION_IN_USE' });
      expect(refused.body.message).toMatch(/used in 2 issues,/);
      expect((await listed(list)).some(o => o._id === option._id)).toBe(true);
    }
  });

  test('deactivated, it keeps its name in the charts and in "seen before", and cannot be picked for a new fix', async () => {
    await expectStatus(await setActive(LISTS.rootCause, cause, false), 200);
    await expectStatus(await setActive(LISTS.actionTaken, action, false), 200);

    const { byRootCause } = (await agent.get('/api/analytics/issues')).body.data;
    expect(byRootCause).toEqual([expect.objectContaining({ key: 'worn_guide', label: 'Worn infeed guide', count: 2 })]);

    const repeat = await inProgress('Product jam');
    const seen = (await agent.get(`${issueUrl(repeat)}/seen-before`)).body.data;
    expect(JSON.stringify(seen)).toContain('Worn infeed guide');
    expect(JSON.stringify(seen)).toContain('Replaced the guide');

    expect((await resolveWith(repeat, 'worn_guide', 'replaced_guide')).status).toBe(400);

    await expectStatus(await setActive(LISTS.rootCause, cause, true), 200);
    await expectStatus(await setActive(LISTS.actionTaken, action, true), 200);
    await expectStatus(await resolveWith(repeat, 'worn_guide', 'replaced_guide'), 200);
  });

  test('a long-term reason an issue was deferred with cannot be deleted, and a deactivated one cannot be chosen', async () => {
    const reason = await add(LISTS.longTermReason, 'waiting_guide', 'Waiting for the new guide');
    const deferral = { reason: reason._id, plannedAction: 'Fit it when it arrives', targetDate: '2099-01-01' };
    const id = await inProgress('Belt off track');
    await expectStatus(await agent.post(`${issueUrl(id)}/defer`).send(deferral), 200);

    const refused = await agent.delete(`${LISTS.longTermReason.url}/${reason._id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('OPTION_IN_USE');

    await expectStatus(await setActive(LISTS.longTermReason, reason, false), 200);
    const other = await inProgress('Oven too cold');
    expect((await agent.post(`${issueUrl(other)}/defer`).send(deferral)).status).toBe(400);
  });
});

describe('a problem', () => {
  const problems = async activeOnly => (await agent.get('/api/problems').query(activeOnly ? { activeOnly: 'true' } : {})).body.data.problems;
  const addProblem = async problemName => {
    const data = (await expectStatus(await agent.post('/api/problems').send({ problemName }), 201)).body.data;
    return data.problem || data;
  };
  const switchProblem = (problem, isActive) => agent.put(`/api/problems/${problem._id}`).send({ isActive });
  const byProblem = async () => (await expectStatus(await agent.get('/api/analytics/issues').query({ range: '30' }), 200)).body.data.byProblem;

  test('deactivated, it takes no new reports and keeps its history; activated, it is the same problem again', async () => {
    const problem = await addProblem('Carton crush');
    const first = issueId(await expectStatus(await reportIssue(agent, line._id, { description: 'Carton crush' }), 201));

    await expectStatus(await switchProblem(problem, false), 200);
    expect((await problems()).find(p => p._id === problem._id)).toMatchObject({ problemName: 'Carton crush', isActive: false });
    expect((await problems(true)).some(p => p._id === problem._id)).toBe(false);

    // Not by name and not by id
    await expectStatus(await reportIssue(agent, line._id, { description: 'Carton crush' }), 400);
    await expectStatus(await reportIssue(agent, line._id, { description: 'Carton crush', problemId: problem._id }), 400);
    // The issue it already has carries on: it can be worked on and still names its problem
    const worked = await expectStatus(await agent.put(issueUrl(first)).send({ status: 'in_progress' }), 200);
    expect((worked.body.data.issue || worked.body.data).description).toBe('Carton crush');
    expect((await byProblem()).filter(b => b.label === 'Carton crush')).toEqual([expect.objectContaining({ key: problem._id, count: 1 })]);

    await expectStatus(await switchProblem(problem, true), 200);
    // The same problem again, so still one bar (a report on a problem that is already being
    // worked on is added to that issue as a repeat)
    const again = await reportIssue(agent, line._id, { description: 'Carton crush' });
    expect(again.status).toBeLessThan(300);
    expect((await byProblem()).filter(b => b.label === 'Carton crush').map(b => b.key)).toEqual([problem._id]);
  });

  test('one that issues use cannot be deleted; one nothing uses can', async () => {
    const used = (await problems()).find(p => p.problemName === 'Carton crush');
    const refused = await agent.delete(`/api/problems/${used._id}`);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'OPTION_IN_USE' });
    expect(refused.body.message).toMatch(/used in 1 issue,/);

    const unused = await addProblem('Never reported');
    await expectStatus(await agent.delete(`/api/problems/${unused._id}`), 200);
    expect((await problems()).some(p => p._id === unused._id)).toBe(false);
  });

  test('adding one again while it is deactivated says to activate it', async () => {
    const problem = await addProblem('Label skew');
    await expectStatus(await switchProblem(problem, false), 200);
    const again = await agent.post('/api/problems').send({ problemName: 'Label skew' });
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/deactivated/i);
  });
});
