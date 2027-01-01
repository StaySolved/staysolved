// server/simulator/merlinSession.js
// Ask the real Merlin questions about a freshly built plant, for npm run bench:merlin
// and npm run record:merlin.
//
// - Builds the pack into a throwaway in-memory MongoDB (as the tests do), as of now.
//   Nothing is written to Atlas, and every run starts from the same plant with no
//   Merlin memory of earlier runs.
// - Needs an AI key in server/.env and DEMO_MODE off. The plant's channels, email and
//   file storage are switched off (config/outsideServices.js, all but the AI), so nothing
//   reaches people.
// - Adds up what the AI calls cost (services/llm/modelConfig.js prices).

const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

require('../config/outsideServices').switchOffOutsideServices(process.env, { keep: ['ai'] });

const crypto = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { loadModels } = require('./loadModels');

/**
 * Build the pack in memory and return helpers to ask Merlin about it.
 * @param {string} packName - a file in simulator/packs/
 * @param {Function} [log] - progress lines
 */
async function openPlant(packName, log = () => {}) {
  if (!/^[a-z0-9-]+$/.test(packName || '')) throw new Error(`Invalid pack name "${packName}"`);
  if (process.env.DEMO_MODE === 'true') throw new Error('Demo mode never calls an AI. Run this with DEMO_MODE off.');

  const pack = require(`./packs/${packName}`);

  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const uri = replSet.getUri(`merlin-${pack.key}`);
  process.env.MONGO_URI = uri;
  const close = async () => {
    await mongoose.disconnect().catch(() => {});
    await replSet.stop();
  };

  try {
    await mongoose.connect(uri);
    loadModels();
    await Promise.all(Object.values(mongoose.models).map(m => m.init()));

    const { llmRouter } = require('../services/llm');
    if (llmRouter.getRegisteredProviders().length === 0) {
      throw new Error('No AI is set: a key (OPENAI_API_KEY, ANTHROPIC_API_KEY or GOOGLE_API_KEY) or your own AI server (AI_BASE_URL and AI_MODEL) in server/.env');
    }

    log(`Building "${pack.name}" in memory...`);
    const { buildPlant } = require('./engine');
    await buildPlant(pack, { password: crypto.randomBytes(12).toString('hex') });

    const { calculateCost } = require('../services/llm/modelConfig');
    let cost = 0;
    llmRouter.on('usage', (usage) => { cost += calculateCost(usage.model, usage.promptTokens, usage.completionTokens) || 0; });

    const Role = require('../models/Role');
    const User = require('../models/User');
    const aiService = require('../services/aiService');

    /** The first person in the pack with this role. */
    const userFor = async (roleKey) => {
      const role = await Role.findOne({ key: roleKey });
      const user = role && await User.findOne({ dynamicRole: role._id }).sort({ createdAt: 1 });
      if (!user) throw new Error(`The plant has no one with the role "${roleKey}"`);
      return user;
    };

    /** Ask one question as the given role, in a new conversation. */
    const ask = async (question, roleKey) => {
      const user = await userFor(roleKey);
      const before = cost;
      const started = Date.now();
      const result = await aiService.chat(question, user._id.toString(), null);
      return {
        answer: result.response,
        context: result.context || {},
        cost: cost - before,
        seconds: (Date.now() - started) / 1000
      };
    };

    return {
      pack,
      ask,
      totalCost: () => cost,
      close: async () => {
        // Merlin records usage and memory in the background; let them finish first
        await new Promise(resolve => setTimeout(resolve, 3000));
        await close();
      }
    };
  } catch (err) {
    await close();
    throw err;
  }
}

module.exports = { openPlant };
