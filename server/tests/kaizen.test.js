// tests/kaizen.test.js
// Kaizen (off by default): an idea from submitted to done, votes, the counts and the leaderboard.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');

let app;
let admin;
const idea = { title: 'Colour-code the die racks', description: 'Dies for two lines share a rack and get mixed up at changeover.', impactArea: 'quality', priorityLevel: 'high' };

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { kaizen: true } });
});
afterAll(stopTestApp);

const setStatus = (id, status) => admin.put(`/api/kaizen/${id}/status`).send({ status });

test('an idea goes from submitted to done, one step at a time', async () => {
  const created = await admin.post('/api/kaizen').send(idea);
  expect(created.status).toBe(201);
  const id = created.body.data.kaizen._id;
  expect(created.body.data.kaizen.status).toBe('pending');

  // No skipping ahead, and no going back
  expect((await setStatus(id, 'completed')).status).toBe(400);
  expect((await setStatus(id, 'in_progress')).status).toBe(400);
  expect((await setStatus(id, 'approved')).status).toBe(200);
  expect((await setStatus(id, 'rejected')).status).toBe(400);
  // Started, putting it in place is an action hung on the idea, owned by the person who started it
  const started = await setStatus(id, 'in_progress');
  expect(started.status).toBe(200);
  expect(started.body.data.kaizen.action).toMatchObject({ what: created.body.data.kaizen.title, state: 'open' });
  expect(started.body.data.kaizen.action.owner.name).toBeTruthy();
  const mine = (await admin.get('/api/actions?list=mine')).body.data.actions.find(a => a.what === created.body.data.kaizen.title);
  expect(mine.about).toMatchObject({ kind: 'kaizen', name: created.body.data.kaizen.title });
  const done = await setStatus(id, 'completed');
  expect(done.status).toBe(200);
  expect(done.body.data.kaizen.status).toBe('completed');
  // Marked done, its action is done: who and when are on the action
  expect(done.body.data.kaizen.action).toMatchObject({ state: 'done' });
  expect(done.body.data.kaizen.action.doneAt).toBeTruthy();
  expect((await setStatus(id, 'approved')).status).toBe(400);

  const stats = (await admin.get('/api/kaizen/stats')).body.data.stats;
  expect(stats).toMatchObject({ totalSuggestions: 1, completed: 1, pending: 0 });
  // The leaderboard still counts a finished idea as approved
  const { contributors } = (await admin.get('/api/kaizen/contributors')).body.data;
  expect(contributors[0]).toMatchObject({ totalSuggestions: 1, approvedSuggestions: 1 });
});

test('a vote counts once per person and can be changed', async () => {
  const id = (await admin.post('/api/kaizen').send({ ...idea, title: 'Shadow board for the wrapper tools' })).body.data.kaizen._id;
  expect((await admin.post(`/api/kaizen/${id}/vote`).send({ voteType: 'like' })).status).toBe(200);
  const changed = await admin.post(`/api/kaizen/${id}/vote`).send({ voteType: 'love' });
  expect(changed.body.data.kaizen.votes).toMatchObject({ like: 0, love: 1, dislike: 0 });
  expect((await admin.post(`/api/kaizen/${id}/vote`).send({ voteType: 'maybe' })).status).toBe(400);
});

test('someone who can only submit ideas cannot review or delete them', async () => {
  const operator = await createAgentWithPermissions(app, ['VIEW_KAIZEN', 'CREATE_KAIZEN']);
  const id = (await operator.post('/api/kaizen').send({ ...idea, title: 'Mark the floor at the oven exit' })).body.data.kaizen._id;
  expect((await operator.put(`/api/kaizen/${id}/status`).send({ status: 'approved' })).status).toBe(403);
  expect((await operator.delete(`/api/kaizen/${id}`)).status).toBe(403);
  expect((await operator.get('/api/kaizen')).body.data.kaizens.length).toBe(3);

  expect((await admin.delete(`/api/kaizen/${id}`)).status).toBe(200);
  expect((await admin.get(`/api/kaizen/${id}`)).status).toBe(404);
  expect((await admin.get('/api/kaizen/stats')).body.data.stats.totalSuggestions).toBe(2);
});

test('an idea needs a title, a description and a known impact area', async () => {
  expect((await admin.post('/api/kaizen').send({ title: 'x' })).status).toBe(400);
  expect((await admin.post('/api/kaizen').send({ ...idea, impactArea: 'vibes' })).status).toBe(400);
});

test('an idea\'s impact area is one of the plant\'s own list', async () => {
  const areas = async () => (await admin.get('/api/lists')).body.data.lists.find(list => list.key === 'kaizen_impact_areas');
  expect((await areas()).entries.map(entry => entry.key)).toEqual(['cost', 'quality', 'safety', 'productivity']);
  expect((await admin.post('/api/kaizen').send({ ...idea, title: 'Dim the warehouse lights', impactArea: 'energy' })).status).toBe(400);
  const energy = (await admin.post('/api/lists/kaizen_impact_areas/entries').send({ name: 'Energy' })).body.data;
  const made = await admin.post('/api/kaizen').send({ ...idea, title: 'Dim the warehouse lights', impactArea: energy.key });
  expect(made.status).toBe(201);
  expect(made.body.data.kaizen.impactArea).toBe('energy');
  // Used, it is switched off and not removed; it still filters the ideas that used it
  expect((await admin.delete(`/api/lists/kaizen_impact_areas/entries/${energy._id}`)).status).toBe(409);
  expect((await admin.put(`/api/lists/kaizen_impact_areas/entries/${energy._id}`).send({ isActive: false })).status).toBe(200);
  expect((await admin.post('/api/kaizen').send({ ...idea, title: 'Fix the air leaks', impactArea: 'energy' })).status).toBe(400);
  const listed = (await admin.get('/api/kaizen?impactArea=energy')).body.data;
  expect((listed.kaizens || listed.suggestions || listed.items || []).map(k => k.title)).toEqual(['Dim the warehouse lights']);
});

test('what a kaizen that is done saved: in words, with an amount and its unit, added up by unit', async () => {
  const make = async (title) => {
    const id = (await admin.post('/api/kaizen').send({ ...idea, title })).body.data.kaizen._id;
    return id;
  };
  const id = await make('Kanban for the film rolls');
  const save = sent => admin.put(`/api/kaizen/${id}/saved`).send(sent);
  // Not before it is done
  expect((await save({ what: 'Fewer stops for film', amount: 40, unit: 'hours a year' })).status).toBe(409);
  for (const status of ['approved', 'in_progress', 'completed']) expect((await setStatus(id, status)).status).toBe(200);
  expect((await save({ what: '' })).status).toBe(400);
  expect((await save({ what: 'Fewer stops', amount: -3, unit: 'hours a year' })).status).toBe(400);
  expect((await save({ what: 'Fewer stops', amount: 40 })).status).toBe(400);
  const kept = await save({ what: 'Fewer stops waiting for film', amount: 40, unit: 'hours a year' });
  expect(kept.status).toBe(200);
  expect(kept.body.data.saved).toMatchObject({ what: 'Fewer stops waiting for film', amount: 40, unit: 'hours a year' });
  // In words only is fine too
  const other = await make('Label the forklift chargers');
  for (const status of ['approved', 'in_progress', 'completed']) await setStatus(other, status);
  expect((await admin.put(`/api/kaizen/${other}/saved`).send({ what: 'No more flat batteries at shift start' })).status).toBe(200);
  // Someone who neither manages kaizen nor put it forward
  const { createAgentWithPermissions: agentWith } = require('./helpers/testApp');
  const viewer = await agentWith(app, ['VIEW_KAIZEN'], { email: 'kaizen-saved@test.local', roleKey: 'kaizen_saved_viewer' });
  expect((await viewer.put(`/api/kaizen/${id}/saved`).send({ what: 'Me' })).status).toBe(403);
  // The list can be narrowed to the ones that are done
  const doneOnes = await admin.get('/api/kaizen').query({ status: 'completed' });
  expect(doneOnes.status).toBe(200);
  expect(doneOnes.body.data.kaizens.map(one => one.status)).toEqual(expect.arrayContaining(['completed']));
  expect(doneOnes.body.data.kaizens.every(one => one.status === 'completed')).toBe(true);
  const stats = (await admin.get('/api/kaizen/stats')).body.data;
  expect(stats.saved).toEqual([{ unit: 'hours a year', amount: 40, count: 1 }]);
});

