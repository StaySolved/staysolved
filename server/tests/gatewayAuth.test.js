// tests/gatewayAuth.test.js
// PLC gateway tokens: only a hash is stored, compared in constant time;
// a token stored before hashing still works once and is then stored hashed; and a gateway's
// token can't report for another gateway.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp } = require('./helpers/testApp');
const PLCGateway = require('../models/PLCGateway');
const { gatewayAuth } = require('../middleware/gatewayAuth');

beforeAll(startTestApp);
afterAll(stopTestApp);

const run = (headers, params = {}) => new Promise((resolve) => {
  const req = { headers, params, url: '/x', method: 'POST', ip: '127.0.0.1' };
  gatewayAuth(req, {}, err => resolve({ err, gateway: req.gateway }));
});

const makeGateway = name => PLCGateway.create({ name, endpoint: 'opc.tcp://192.168.1.50:4840', createdBy: new mongoose.Types.ObjectId() });

test('the token is stored as a hash and still signs the gateway in', async () => {
  const gateway = await makeGateway('Line 1 gateway');
  const token = await gateway.generateAuthToken();
  const stored = (await PLCGateway.findById(gateway._id).select('+security.authToken').lean()).security.authToken;
  expect(stored.startsWith('sha256:')).toBe(true);
  expect(stored).not.toContain(token);

  const ok = await run({ 'x-gateway-id': String(gateway._id), 'x-gateway-token': token }, { gatewayId: String(gateway._id) });
  expect(ok.err).toBeUndefined();
  expect(ok.gateway.name).toBe('Line 1 gateway');
  const wrong = await run({ 'x-gateway-id': String(gateway._id), 'x-gateway-token': 'nope' });
  expect(wrong.err.status).toBe(401);
});

test('a gateway can\'t report for another one', async () => {
  const mine = await makeGateway('Mine');
  const other = await makeGateway('Other');
  const token = await mine.generateAuthToken();
  const res = await run({ 'x-gateway-id': String(mine._id), 'x-gateway-token': token }, { gatewayId: String(other._id) });
  expect(res.err.status).toBe(403);
});

test('a plain token from before is accepted once and then stored hashed', async () => {
  const gateway = await makeGateway('Old');
  await PLCGateway.updateOne({ _id: gateway._id }, { $set: { 'security.authToken': 'plain-old-token' } });
  const res = await run({ 'x-gateway-id': String(gateway._id), 'x-gateway-token': 'plain-old-token' });
  expect(res.err).toBeUndefined();
  const stored = (await PLCGateway.findById(gateway._id).select('+security.authToken').lean()).security.authToken;
  expect(stored.startsWith('sha256:')).toBe(true);
});
