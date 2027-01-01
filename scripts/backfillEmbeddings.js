#!/usr/bin/env node
// scripts/backfillEmbeddings.js
// One-time script to generate embeddings for all existing resolved issues.
//
// Usage:  node scripts/backfillEmbeddings.js
//
// Needs an OpenAI key, or your own AI server's embedding model, in server/.env.
// Cost estimate with OpenAI: about 30 tokens per issue, so 5,000 issues cost under a cent (text-embedding-3-small)
// Time estimate: ~2-3 minutes (batches of 100, respecting rate limits)

const path = require('path');
const serverDir = path.join(__dirname, '..', 'server');

// Load .env and dependencies from server directory
require(path.join(serverDir, 'node_modules', 'dotenv')).config({ path: path.join(serverDir, '.env') });

const mongoose = require(path.join(serverDir, 'node_modules', 'mongoose'));
const Issue = require(path.join(serverDir, 'models', 'Issue'));
const embeddingService = require(path.join(serverDir, 'services', 'embeddingService'));
const { EMBEDDING_CONFIG } = require(path.join(serverDir, 'config', 'aiChatConstants'));

const BATCH_SIZE = EMBEDDING_CONFIG.BATCH_SIZE;

async function backfill() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('MONGO_URI not set. Ensure server/.env exists.');
    process.exit(1);
  }
  if (!embeddingService.canEmbed()) {
    console.error('Nothing here can make embeddings. Set OPENAI_API_KEY in server/.env, or, with your own AI server (AI_BASE_URL and AI_MODEL), name its embedding model in AI_MODEL_EMBEDDING.');
    process.exit(1);
  }

  console.log('Connecting to MongoDB...');
  // (MONGO_DB_NAME picks the database, as it does for the app: server/utils/mongodb.js)
  await mongoose.connect(mongoUri, process.env.MONGO_DB_NAME ? { dbName: process.env.MONGO_DB_NAME } : {});
  console.log(`Connected to database: ${mongoose.connection.name}\n`);

  // Embeddings live in their own collection, not on the issues
  const IssueEmbedding = require(path.join(serverDir, 'models', 'IssueEmbedding'));
  const embedded = new Set((await IssueEmbedding.find().select('issue').lean()).map(e => String(e.issue)));
  const todo = (await Issue.find({ status: 'resolved' }).select('_id').lean()).map(i => i._id).filter(id => !embedded.has(String(id)));
  const total = todo.length;

  console.log(`Found ${total} resolved issues without embeddings.`);
  if (total === 0) {
    console.log('Nothing to do — all issues already have embeddings.');
    await mongoose.disconnect();
    return;
  }

  let processed = 0;
  let failed = 0;
  const startTime = Date.now();
  const crypto = require('crypto');

  // Process in batches
  for (let start = 0; start < total; start += BATCH_SIZE) {
    const batch = await Issue.find({ _id: { $in: todo.slice(start, start + BATCH_SIZE) } })
      .select('description additionalComments resolution workNotes status')
      .lean();

    if (batch.length === 0) break;

    // Build text for each issue in the batch
    const texts = batch.map(issue => embeddingService.buildIssueText(issue));

    try {
      // Single API call for the whole batch
      const embeddings = await embeddingService.generateEmbeddingsBatch(texts);

      // Bulk write all embeddings
      const ops = batch.map((issue, i) => ({
        updateOne: {
          filter: { issue: issue._id },
          update: { $set: { embedding: embeddings[i] || [], status: 'resolved', textHash: crypto.createHash('sha256').update(texts[i]).digest('hex') } },
          upsert: true
        }
      })).filter((op, i) => embeddings[i]?.length);

      // (none comes back when the model's vectors are of another size than the settings say:
      // the service has logged what to change)
      if (ops.length) await IssueEmbedding.bulkWrite(ops, { ordered: false });
      processed += ops.length;
      failed += batch.length - ops.length;
    } catch (error) {
      console.error(`\nBatch failed: ${error.message}. Retrying individually...`);
      for (const issue of batch) {
        // (it logs what went wrong and returns nothing, it does not throw)
        if (await embeddingService.embedIssue(issue)) processed++;
        else failed++;
      }
    }

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    const pct = (((processed + failed) / total) * 100).toFixed(1);
    process.stdout.write(`\r  Progress: ${processed} embedded, ${failed} failed (${pct}%) — ${elapsed}s`);

    // Small delay between batches to respect rate limits
    await new Promise(r => setTimeout(r, 200));
  }

  const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n\nDone! ${processed} issues embedded, ${failed} failed in ${totalTime}s.`);

  await mongoose.disconnect();
}

backfill().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
