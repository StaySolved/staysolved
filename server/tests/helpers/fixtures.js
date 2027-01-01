// tests/helpers/fixtures.js
// Create plant records through the API, the same way the app does.
// Each helper asserts the request worked and returns the saved record.

async function expectStatus(res, status) {
  if (res.status !== status) {
    throw new Error(`Expected ${status}, got ${res.status}: ${JSON.stringify(res.body).slice(0, 500)}`);
  }
  return res;
}

async function createLine(agent, lineName) {
  await expectStatus(await agent.post('/api/lines').send({ name: lineName }), 201);
  const res = await agent.get('/api/lines');
  return res.body.data.lines.find(m => m.name === lineName);
}

async function createTooling(agent, name, lineIds) {
  await expectStatus(await agent.post('/api/tooling').send({ name, associatedLines: lineIds }), 201);
  const res = await agent.get('/api/tooling');
  return res.body.data.toolings.find(t => t.name === name);
}

async function createProduct(agent, productName, toolingIds, lineIds = []) {
  await expectStatus(await agent.post('/api/products').send({
    productName, associatedToolings: toolingIds, associatedLines: lineIds
  }), 201);
  const res = await agent.get('/api/products');
  return res.body.data.products.find(p => p.productName === productName);
}

/**
 * Report an issue the way the issue form does (multipart form fields).
 * @returns the supertest response
 */
/**
 * Reports a problem. Issues must name one of the plant's problems, so
 * the problem is added to the list first when a test hasn't made it.
 */
async function ensureProblem(name, isQualityRelated = false) {
  const Problem = require('../../models/Problem');
  const User = require('../../models/User');
  if (!name || await Problem.findOne({ problemName: name })) return;
  const addedBy = (await User.findOne().select('_id').lean())?._id;
  await Problem.create({ problemName: name, isQualityRelated, addedBy });
}

async function reportIssue(agent, lineId, fields) {
  await ensureProblem(fields?.description, fields?.isQualityRelated === true || fields?.isQualityRelated === 'true');
  return reportRequest(agent, lineId, fields);
}

/** The report request itself, for a test that adds more to it (a photo) */
function reportRequest(agent, lineId, fields) {
  const req = agent.post(`/api/lines/${lineId}/issues`);
  for (const [key, value] of Object.entries({ additionalComments: '', ...fields })) {
    if (Array.isArray(value)) {
      value.forEach((v, i) => req.field(`${key}[${i}]`, String(v)));
    } else {
      req.field(key, String(value));
    }
  }
  return req;
}

/** A root cause and an action, needed to resolve issues. */
async function createResolutionOptions(agent) {
  await expectStatus(await agent.post('/api/resolution/root-causes').send({ key: 'worn_part', label: 'Worn part' }), 201);
  await expectStatus(await agent.post('/api/resolution/actions-taken').send({ key: 'replaced_part', label: 'Replaced part' }), 201);
  return { rootCause: 'worn_part', actionTaken: 'replaced_part' };
}

module.exports = {
  expectStatus,
  createLine,
  createTooling,
  createProduct,
  reportIssue,
  reportRequest,
  ensureProblem,
  createResolutionOptions
};
