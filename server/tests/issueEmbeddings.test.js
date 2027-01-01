// tests/issueEmbeddings.test.js
// Issue embeddings: kept in their own collection, made only where vector
// search exists, not made again for unchanged text, and moved out of older issues.

const { startTestApp, stopTestApp } = require('./helpers/testApp');
const IssueEmbedding = require('../models/IssueEmbedding');
const embeddingService = require('../services/embeddingService');

let calls = 0;
beforeAll(async () => {
  await startTestApp();
  embeddingService.canEmbed = () => true;
  embeddingService.aiAllowed = async () => true; // Merlin on (no real provider in this test)
  embeddingService.generateEmbedding = async () => { calls += 1; return [0.1, 0.2, 0.3]; };
});
afterAll(stopTestApp);

const resolvedIssue = description => ({ _id: new (require('mongoose').Types.ObjectId)(), status: 'resolved', description, resolution: { rootCause: 'worn_part' } });

test('without vector search (plain MongoDB), nothing is embedded or stored', async () => {
  embeddingService._vectorSearchMissing = undefined;
  embeddingService._vectorSearchKnown = undefined;
  expect(await embeddingService.vectorSearchAvailable()).toBe(false);
  await embeddingService.embedIssue(resolvedIssue('Film break'));
  expect(calls).toBe(0);
  expect(await IssueEmbedding.countDocuments()).toBe(0);
});

test('with vector search: stored apart, and not made again for the same text', async () => {
  embeddingService._vectorSearchMissing = false;
  embeddingService._vectorSearchKnown = true;
  const issue = resolvedIssue('Seal leak');
  await embeddingService.embedIssue(issue);
  await embeddingService.embedIssue(issue);
  expect(calls).toBe(1);
  const saved = await IssueEmbedding.findOne({ issue: issue._id }).lean();
  expect(saved).toMatchObject({ status: 'resolved', embedding: [0.1, 0.2, 0.3] });
  await embeddingService.embedIssue({ ...issue, description: 'Seal leak at nest 2' });
  expect(calls).toBe(2);
  // Reopened: it drops out of the resolved filter, without an AI call
  await embeddingService.embedIssue({ ...issue, status: 'open' });
  expect((await IssueEmbedding.findOne({ issue: issue._id }).lean()).status).toBe('open');
  expect(calls).toBe(2);
});

describe('the scripts that set search by meaning up', () => {
  const { runScript } = require('./helpers/runScript');

  // Atlas hands out an address with no database in it, and the app then works in MongoDB's
  // default. The scripts refused that address, and never looked at MONGO_DB_NAME. (Plain
  // MongoDB has no search indexes, so here each stops right after it has said where it is.)
  test.each(['scripts/createVectorIndex.js', 'scripts/createKnowledgeVectorIndex.js'])('%s works in the database the app uses', async (script) => {
    const named = process.env.MONGO_URI;
    const unnamed = named.replace('/staysolved-test?', '/?');
    expect(unnamed).not.toBe(named);
    const where = async env => (await runScript(script, { env })).output.match(/Connecting to database: (.+)\.\.\./)?.[1];
    expect(await where({ MONGO_URI: named })).toBe('staysolved-test');
    expect(await where({ MONGO_URI: unnamed })).toBe('test');
    expect(await where({ MONGO_URI: unnamed, MONGO_DB_NAME: 'plant-of-its-own' })).toBe('plant-of-its-own');
  }, 60000);

  test('the one that embeds older issues says what it needs when nothing can make embeddings', async () => {
    const { code, output } = await runScript('scripts/backfillEmbeddings.js', { env: { OPENAI_API_KEY: '', AI_BASE_URL: '' } });
    expect(code).toBe(1);
    expect(output).toContain('Set OPENAI_API_KEY in server/.env, or, with your own AI server');
  }, 60000);
});
