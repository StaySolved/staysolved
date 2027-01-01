// tests/training.test.js
// Training (off by default): a training with a quiz from draft to passed, and due dates.

const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { plantToday } = require('../config/timezone.config');

let app;
let admin;
let trainee;
let traineeId;
const day = offset => plantToday(new Date(Date.now() + offset * 24 * 60 * 60 * 1000));

const training = {
  title: 'Wrapper film threading',
  description: 'How to thread the film on the wrapper after a roll change.',
  category: 'operations',
  type: 'in-app',
  estimatedDuration: 15,
  sections: [{ type: 'in-app', title: 'Threading path', order: 0, content: { richContent: 'Under roller 1, over the dancer arm, through the forming collar.' } }],
  quiz: { enabled: true, passingScore: 80, maxAttempts: 3, timeLimit: 0 },
  questions: [{
    questionText: 'Which way does the print mark face?', questionType: 'multiple_choice', points: 1, explanation: 'So the film reads the right way up.',
    options: [{ text: 'Up', isCorrect: true }, { text: 'Down', isCorrect: false }]
  }]
};

beforeAll(async () => {
  app = await startTestApp();
  admin = await createAdminAgent(app);
  await admin.put('/api/plant-settings/modules').send({ modules: { training: true } });
  trainee = await createAgentWithPermissions(app, ['VIEW_TRAINING'], { email: 'trainee@test.local', roleKey: 'test_trainee' });
  traineeId = (await trainee.get('/api/auth/me')).body.data.user.id;
});
afterAll(stopTestApp);

test('a training is written, published, assigned, taken and passed', async () => {
  const created = await admin.post('/api/training').field('trainingData', JSON.stringify(training));
  expect(created.status).toBeLessThan(300);
  const id = created.body.data.training._id;

  // A draft can't be assigned
  expect((await admin.post('/api/training/assignments').send({ trainingId: id, userIds: [traineeId] })).status).toBe(400);
  expect((await admin.put(`/api/training/${id}/publish`).send({ publish: true })).status).toBe(200);
  // Writing a training leaves its line in the audit log
  const AuditLog = require('../models/AuditLog');
  expect(await AuditLog.countDocuments({ category: 'training', entityType: 'Training' })).toBeGreaterThan(0);

  const assigned = await admin.post('/api/training/assignments').send({ trainingId: id, userIds: [traineeId], dueDate: day(1) });
  expect(assigned.status).toBeLessThan(300);

  const mine = (await trainee.get('/api/training/assignments/my')).body.data.assignments;
  expect(mine.length).toBe(1);
  // Due tomorrow means the whole of tomorrow in the plant: one day away, not overdue
  expect(mine[0].daysUntilDue).toBe(1);
  expect(mine[0].isOverdue).toBe(false);
  expect(plantToday(new Date(mine[0].dueDate))).toBe(day(1));
  const url = `/api/training/assignments/${mine[0]._id}`;

  expect((await trainee.put(`${url}/progress`).send({ contentViewed: true })).status).toBe(200);

  // The trainee never receives which option is right
  const started = await trainee.post(`${url}/quiz/start`).send({});
  expect(started.status).toBe(200);
  const [question] = started.body.data.questions;
  expect(question.options.every(o => o.isCorrect === undefined)).toBe(true);
  const option = text => question.options.find(o => o.text === text)._id;

  // A wrong answer fails the attempt
  await trainee.post(`${url}/quiz/submit`).send({ attemptId: started.body.data.attempt._id, questionId: question._id, selectedOptionIds: [option('Down')] });
  const failed = await trainee.post(`${url}/quiz/complete`).send({ attemptId: started.body.data.attempt._id });
  expect(failed.status).toBe(200);
  expect(failed.body.data.result.passed).toBe(false);

  // The second attempt passes and completes the assignment
  const again = await trainee.post(`${url}/quiz/start`).send({});
  await trainee.post(`${url}/quiz/submit`).send({ attemptId: again.body.data.attempt._id, questionId: question._id, selectedOptionIds: [option('Up')] });
  const passed = await trainee.post(`${url}/quiz/complete`).send({ attemptId: again.body.data.attempt._id });
  expect(passed.body.data.result.passed).toBe(true);
  expect((await trainee.get(url)).body.data.assignment.status).toBe('completed');

  const overview = await admin.get('/api/training/reports/overview');
  expect(overview.status).toBe(200);
});

// Both checks were a hand-written list.includes('MANAGE_TRAINING'), which an administrator
// (who holds SUPER_ADMIN instead) failed: opening a quiz to edit it came back without its
// right answers, and saving it then lost them
test('an administrator opens a quiz with its right answers and sees anyone\'s assignment; a trainee gets neither', async () => {
  const created = await admin.post('/api/training').field('trainingData', JSON.stringify({ ...training, title: 'Roll change' }));
  const id = created.body.data.training._id;
  await admin.put(`/api/training/${id}/publish`).send({ publish: true });
  const rightAnswers = res => res.body.data.training.questions.flatMap(q => q.options).filter(o => o.isCorrect === true).length;

  expect(rightAnswers(await admin.get(`/api/training/${id}?includeAnswers=true`))).toBe(1);
  expect(rightAnswers(await trainee.get(`/api/training/${id}?includeAnswers=true`))).toBe(0);

  // The list holds the questions too: whoever writes trainings gets the right answers, nobody else
  const listed = async agent => (await agent.get('/api/training').query({ search: 'Roll change' })).body.data.trainings[0].questions[0];
  expect(await listed(admin)).toMatchObject({ explanation: 'So the film reads the right way up.', options: [{ text: 'Up', isCorrect: true }, { text: 'Down', isCorrect: false }] });
  const seen = await listed(trainee);
  expect(seen.options.map(option => option.text)).toEqual(['Up', 'Down']);
  expect(JSON.stringify(seen)).not.toMatch(/isCorrect|explanation|right way up/);

  const other = await createAgentWithPermissions(app, ['VIEW_TRAINING'], { email: 'other@test.local', roleKey: 'test_other_trainee' });
  await admin.post('/api/training/assignments').send({ trainingId: id, userIds: [traineeId], dueDate: day(1) });
  const assignment = (await trainee.get('/api/training/assignments/my')).body.data.assignments.find(a => (a.training._id || a.training) === id);
  expect((await admin.get(`/api/training/assignments/${assignment._id}`)).status).toBe(200);
  expect((await other.get(`/api/training/assignments/${assignment._id}`)).status).toBe(403);
});

test('a missing training answers 404, not a server error', async () => {
  expect((await admin.get('/api/training/000000000000000000000000')).status).toBe(404);
  expect((await admin.get('/api/training/assignments/000000000000000000000000')).status).toBe(404);
});

test('someone who can only take trainings cannot write or assign them', async () => {
  expect((await trainee.post('/api/training').field('trainingData', JSON.stringify(training))).status).toBe(403);
  const [existing] = (await admin.get('/api/training')).body.data.trainings;
  expect((await trainee.post('/api/training/assignments').send({ trainingId: existing._id, userIds: [traineeId] })).status).toBe(403);
});

test('an answer sent without its options is saved as empty, not a server error', async () => {
  const created = await admin.post('/api/training').field('trainingData', JSON.stringify({ ...training, title: 'Second training' }));
  const id = created.body.data.training._id;
  await admin.put(`/api/training/${id}/publish`).send({ publish: true });
  await admin.post('/api/training/assignments').send({ trainingId: id, userIds: [traineeId] });
  const mine = (await trainee.get('/api/training/assignments/my')).body.data.assignments.find(a => (a.training._id || a.training) === id);
  const url = `/api/training/assignments/${mine._id}`;
  await trainee.put(`${url}/progress`).send({ contentViewed: true });
  const started = await trainee.post(`${url}/quiz/start`).send({});
  const res = await trainee.post(`${url}/quiz/submit`).send({ attemptId: started.body.data.attempt._id, questionId: started.body.data.questions[0]._id });
  expect(res.status).toBeLessThan(500);
});
