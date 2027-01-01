#!/usr/bin/env node
// scripts/createVectorIndex.js
// Creates the Atlas Vector Search index on the issueembeddings collection (issue
// embeddings live there, not on the issues themselves).
//
// Usage:  cd server && node ../scripts/createVectorIndex.js
//
// NOTE: Run once. Atlas builds the index in the background (1-3 min for ~5K docs).
// Check status: Atlas UI > Database > Browse Collections > Search Indexes.

const path = require('path');
const serverDir = path.join(__dirname, '..', 'server');

// Load .env from server directory
require(path.join(serverDir, 'node_modules', 'dotenv')).config({ path: path.join(serverDir, '.env') });

const { MongoClient } = require(path.join(serverDir, 'node_modules', 'mongodb'));
const { EMBEDDING_CONFIG } = require(path.join(serverDir, 'config', 'aiChatConstants'));

async function createIndex() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('MONGO_URI not set. Ensure server/.env exists.');
    process.exit(1);
  }

  // The database the app itself uses (server/utils/mongodb.js): MONGO_DB_NAME, else the one
  // named in the address, else MongoDB's own default, "test"
  const client = new MongoClient(mongoUri);
  const db = client.db(process.env.MONGO_DB_NAME || undefined);
  console.log(`Connecting to database: ${db.databaseName}...`);
  await client.connect();

  // The collection may not exist yet on a new install; a search index needs it
  await db.createCollection('issueembeddings').catch(() => {});
  const collection = db.collection('issueembeddings');

  // Check if index already exists
  const existingIndexes = await collection.listSearchIndexes().toArray();
  const exists = existingIndexes.some(i => i.name === EMBEDDING_CONFIG.INDEX_NAME);

  if (exists) {
    console.log(`Index "${EMBEDDING_CONFIG.INDEX_NAME}" already exists. Nothing to do.`);
    await client.close();
    return;
  }

  console.log(`Creating vector search index "${EMBEDDING_CONFIG.INDEX_NAME}"...`);

  await collection.createSearchIndex({
    name: EMBEDDING_CONFIG.INDEX_NAME,
    type: 'vectorSearch',
    definition: {
      fields: [
        {
          type: 'vector',
          path: 'embedding',
          numDimensions: EMBEDDING_CONFIG.DIMENSIONS,
          similarity: 'cosine'
        },
        {
          type: 'filter',
          path: 'status'
        }
      ]
    }
  });

  console.log('Index creation initiated. Atlas will build it in the background (1-3 minutes).');
  console.log('Check status in Atlas UI: Database > Browse Collections > Search Indexes');

  await client.close();
}

createIndex().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
