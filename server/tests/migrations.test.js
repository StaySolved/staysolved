// tests/migrations.test.js
// Data changes run once per database, in order, and are recorded.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp } = require('./helpers/testApp');
const { runMigrations, MIGRATIONS } = require('../migrations');

beforeAll(startTestApp);
afterAll(stopTestApp);

// The list is empty at 0.1.0
test('there is nothing to run yet', async () => {
  expect(MIGRATIONS).toEqual([]);
  expect(await runMigrations()).toEqual([]);
});

// mongorestore --drop replaces only the collections the backup holds: a backup without this
// one would leave a newer release's record in place, and the next update would skip it
test('the record of what has run exists from the first start, so every backup holds it', async () => {
  const names = async () => (await mongoose.connection.db.listCollections({ name: 'migrations' }).toArray()).map(c => c.name);
  await mongoose.connection.db.dropCollection('migrations').catch(() => {});
  expect(await names()).toEqual([]);
  await runMigrations();
  expect(await names()).toEqual(['migrations']);
  // (and a start that finds it there goes on)
  expect(await runMigrations()).toEqual([]);
});

test('every migration runs once, then never again, and is recorded', async () => {
  const ran = [];
  const list = [{ id: 2, name: 'second', run: async () => { ran.push(2); } }, { id: 1, name: 'first', run: async () => { ran.push(1); } }];
  expect(await runMigrations(list)).toEqual([1, 2]);
  expect(await runMigrations(list)).toEqual([]);
  expect(ran).toEqual([1, 2]);
  const recorded = await mongoose.connection.collection('migrations').find({}).toArray();
  expect(recorded.map(m => [m._id, m.name]).sort()).toEqual([[1, 'first'], [2, 'second']]);
});

test('a new one runs alone, in order; a failure stops the start and is tried again', async () => {
  const ran = [];
  const list = [...MIGRATIONS, { id: 9001, name: 'test', run: async () => { ran.push(9001); } }, { id: 9002, name: 'fails once', run: async () => { ran.push(9002); if (ran.filter(x => x === 9002).length === 1) throw new Error('boom'); } }];
  await expect(runMigrations(list)).rejects.toThrow('boom');
  expect(await runMigrations(list)).toEqual([9002]);
  expect(ran).toEqual([9001, 9002, 9002]);
});

test('ids are unique and rising', () => {
  const ids = MIGRATIONS.map(m => m.id);
  expect(ids).toEqual([...new Set(ids)].sort((a, b) => a - b));
});
