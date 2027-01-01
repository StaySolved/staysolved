// server/models/MerlinLLMConfig.js
// Singleton model for persisting LLM provider API keys and model assignments.
// API keys are encrypted at rest using AES-256-CBC.

const mongoose = require('mongoose');

// (one way of keeping a secret for the whole app: utils/secretBox.js)
const { encrypt, decrypt, mask: maskKey } = require('../utils/secretBox');

const providerSchema = new mongoose.Schema({
  apiKey: { type: String, default: null },   // encrypted
  isActive: { type: Boolean, default: false }
}, { _id: false });

const merlinLLMConfigSchema = new mongoose.Schema({
  configKey: { type: String, default: 'main', unique: true },
  providers: {
    openai: { type: providerSchema, default: () => ({}) },
    anthropic: { type: providerSchema, default: () => ({}) },
    google: { type: providerSchema, default: () => ({}) }
  },
  modelAssignments: {
    orchestrator: String,
    data_retrieval: String,
    analysis: String,
    statistical: String,
    document_rag: String,
    context_summary: String,
    resolution: String,
    intent_analysis: String,
    cognitive: String,
    vision_processing: String,
    embedding: String
  },
  lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

/**
 * Get the singleton config document.
 * Returns null if no config has been saved yet (env var defaults apply).
 */
merlinLLMConfigSchema.statics.getConfig = async function () {
  return this.findOne({ configKey: 'main' });
};

/**
 * Update provider API key (encrypts before save).
 */
merlinLLMConfigSchema.statics.updateProviderKey = async function (providerName, apiKey, userId) {
  const encrypted = encrypt(apiKey);
  const update = {
    [`providers.${providerName}.apiKey`]: encrypted,
    [`providers.${providerName}.isActive`]: true,
    lastUpdatedBy: userId
  };
  return this.findOneAndUpdate(
    { configKey: 'main' },
    { $set: update },
    { upsert: true, returnDocument: 'after' }
  );
};

/**
 * Update model assignments.
 */
merlinLLMConfigSchema.statics.updateModelAssignments = async function (assignments, userId) {
  const update = { lastUpdatedBy: userId };
  for (const [role, model] of Object.entries(assignments)) {
    update[`modelAssignments.${role}`] = model;
  }
  return this.findOneAndUpdate(
    { configKey: 'main' },
    { $set: update },
    { upsert: true, returnDocument: 'after' }
  );
};

/**
 * Get decrypted API key for a provider. Server-side only.
 */
merlinLLMConfigSchema.statics.getDecryptedKey = async function (providerName) {
  const config = await this.findOne({ configKey: 'main' });
  if (!config?.providers?.[providerName]?.apiKey) return null;
  return decrypt(config.providers[providerName].apiKey);
};

/**
 * Get config with masked keys for client display.
 */
merlinLLMConfigSchema.statics.getClientSafeConfig = async function () {
  const config = await this.findOne({ configKey: 'main' });
  if (!config) return null;

  const result = {
    providers: {},
    modelAssignments: config.modelAssignments?.toObject() || {},
    updatedAt: config.updatedAt
  };

  for (const name of ['openai', 'anthropic', 'google']) {
    const provider = config.providers?.[name];
    const decryptedKey = provider?.apiKey ? decrypt(provider.apiKey) : null;
    result.providers[name] = {
      isConfigured: !!decryptedKey,
      maskedKey: maskKey(decryptedKey),
      isActive: provider?.isActive || false
    };
  }

  return result;
};

const MerlinLLMConfig = mongoose.model('MerlinLLMConfig', merlinLLMConfigSchema);

// Export helpers for use in LLM layer
MerlinLLMConfig.decrypt = decrypt;
MerlinLLMConfig.encrypt = encrypt;
MerlinLLMConfig.maskKey = maskKey;

module.exports = MerlinLLMConfig;
