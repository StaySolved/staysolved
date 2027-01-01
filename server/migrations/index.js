// migrations/index.js
// Changes to stored data, applied once per database, in order, before the server takes
// requests. Each has a number and a name; the `migrations` collection
// records the ones a database has had, so a plant that updates from any older version gets
// exactly what it is missing.
//
// The list is empty at 0.1.0. From here on, every change to stored data is a numbered
// migration at the end of it: never change or reorder an old one, and make it safe to run
// twice (a failed start runs it again).

const mongoose = require('mongoose');
const { logger } = require('../utils/errorHandler');

const MIGRATIONS = [];

/**
 * Runs the migrations this database hasn't had. Throws on a failure: the server must not
 * start on half-changed data.
 * @returns {Promise<number[]>} the ids applied now
 */
async function runMigrations(list = MIGRATIONS) {
  // The record exists from the first start, empty or not, so every backup holds it. A
  // restore replaces only the collections that are in the backup (mongorestore --drop): with
  // an older backup that had none, a newer release's record would stay beside the older
  // data, and the next update would skip what that data still needs.
  await mongoose.connection.createCollection('migrations').catch((error) => {
    if (error.codeName !== 'NamespaceExists') throw error;
  });
  const done = mongoose.connection.collection('migrations');
  const applied = new Set((await done.find({}).toArray()).map(m => m._id));
  const ran = [];
  for (const migration of [...list].sort((a, b) => a.id - b.id)) {
    if (applied.has(migration.id)) continue;
    const started = Date.now();
    await migration.run();
    await done.updateOne({ _id: migration.id }, { $set: { name: migration.name, appliedAt: new Date() } }, { upsert: true });
    logger.info(`Migration ${migration.id} applied: ${migration.name}`, { ms: Date.now() - started });
    ran.push(migration.id);
  }
  return ran;
}

/**
 * Collections and indexes for every model. An index whose options changed in a release is
 * rebuilt instead of stopping the server in a restart loop; any other index problem (a new
 * unique index over existing duplicates, say) is logged loudly and the server still starts.
 */
async function prepareIndexes() {
  for (const model of Object.values(mongoose.models)) {
    try {
      await model.init();
    } catch (error) {
      if (error.code === 85 || error.code === 86 || /IndexOptionsConflict|IndexKeySpecsConflict/.test(error.codeName || error.message)) {
        logger.warn(`Rebuilding changed indexes on ${model.modelName}`, { error: error.message });
        await model.syncIndexes().catch(e => logger.error(`Could not rebuild indexes on ${model.modelName}`, { error: e.message }));
      } else {
        logger.error(`Index problem on ${model.modelName}: the server starts, but fix this`, { error: error.message });
      }
    }
  }
}

module.exports = { runMigrations, prepareIndexes, MIGRATIONS };
