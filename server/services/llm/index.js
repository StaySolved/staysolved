// services/llm/index.js - LLM subsystem bootstrap

const { logger } = require('../../utils/errorHandler');
const LLMRouter = require('./LLMRouter');
const OpenAIProvider = require('./OpenAIProvider');
const AnthropicProvider = require('./AnthropicProvider');
const GeminiProvider = require('./GeminiProvider');
const costTracker = require('./costTracker');

// Create the singleton router
const llmRouter = new LLMRouter();

// The plant's own AI server (services/llm/localAI.js): when it is set, it is the only AI
// Merlin uses, so nothing goes to a cloud provider even if a key is still in .env
const { LOCAL_PROVIDER, localAIConfig, safeAddress } = require('./localAI');
const localAI = localAIConfig();
const usesLocalAI = () => !!localAI;

if (localAI && localAI.problem) {
  logger.error(`Local AI is not usable, so Merlin stays off: ${localAI.problem}`);
} else if (localAI) {
  llmRouter.registerProvider(LOCAL_PROVIDER, new OpenAIProvider(localAI.apiKey, { baseURL: localAI.baseURL, name: LOCAL_PROVIDER, timeoutMs: localAI.timeoutMs }));
  if (llmRouter.hasProvider(LOCAL_PROVIDER)) {
    require('./modelConfig').useLocalModels(localAI);
    logger.info(`Merlin runs on your own AI server at ${safeAddress(localAI.baseURL)} (model ${localAI.strong}); cloud AI keys are ignored`);
  }
}

// Register OpenAI provider (always available — used for embeddings + chat)
if (localAI) {
  // nothing else is registered
} else if (process.env.OPENAI_API_KEY) {
  llmRouter.registerProvider('openai', new OpenAIProvider());
} else {
  logger.warn('OPENAI_API_KEY not set — OpenAI provider unavailable');
}

// Register Anthropic provider (optional — used for orchestration + analysis)
if (localAI) {
  // nothing else is registered
} else if (process.env.ANTHROPIC_API_KEY) {
  llmRouter.registerProvider('anthropic', new AnthropicProvider());
} else {
  logger.info('ANTHROPIC_API_KEY not set — Anthropic provider unavailable.');
}

// Register Google Gemini provider (optional — used for vision processing + cheap chat)
if (localAI) {
  // nothing else is registered
} else if (process.env.GOOGLE_API_KEY) {
  llmRouter.registerProvider('google', new GeminiProvider());
} else {
  logger.info('GOOGLE_API_KEY not set — Gemini provider unavailable.');
}

// Wire cost tracking: listen to usage events from the router
llmRouter.on('usage', (usageData) => {
  costTracker.recordUsage(usageData);
});

/**
 * Re-initialize a provider with a new API key at runtime (hot-reload).
 * @param {string} providerName - 'openai' or 'anthropic'
 * @param {string} apiKey - The new API key
 */
function reinitProvider(providerName, apiKey) {
  if (localAI) return; // a key saved in the app must not start sending plant data out
  if (providerName === 'openai') {
    llmRouter.registerProvider('openai', new OpenAIProvider(apiKey));
    logger.info('OpenAI provider re-initialized with new API key');
  } else if (providerName === 'anthropic') {
    llmRouter.registerProvider('anthropic', new AnthropicProvider(apiKey));
    logger.info('Anthropic provider re-initialized with new API key');
  } else if (providerName === 'google') {
    llmRouter.registerProvider('google', new GeminiProvider(apiKey));
    logger.info('Gemini provider re-initialized with new API key');
  }
}

/**
 * Load persisted LLM config from DB and apply to in-memory state.
 * Called after database connects at server startup.
 */
async function loadConfigFromDB() {
  if (localAI) return; // the plant's own AI server does every job
  try {
    const MerlinLLMConfig = require('../../models/MerlinLLMConfig');
    const config = await MerlinLLMConfig.getConfig();
    if (!config) return; // No saved config — env var defaults apply

    const { updateAssignments } = require('./modelConfig');

    // Apply model assignments
    if (config.modelAssignments) {
      const { providerForModel } = require('./modelConfig');
      const assignments = config.modelAssignments.toObject();
      // Filter out null/undefined entries and models not in MODEL_TO_PROVIDER
      const valid = {};
      for (const [k, v] of Object.entries(assignments)) {
        if (v && providerForModel(v)) {
          valid[k] = v;
        } else if (v) {
          logger.warn(`Skipping invalid DB model assignment: ${k} = ${v} (no known provider)`);
        }
      }
      if (Object.keys(valid).length > 0) {
        updateAssignments(valid);
        logger.info(`Loaded ${Object.keys(valid).length} model assignments from DB`);
      }
    }

    // Re-init providers with DB-stored keys
    for (const name of ['openai', 'anthropic', 'google']) {
      const provider = config.providers?.[name];
      if (provider?.apiKey && provider?.isActive) {
        const decryptedKey = MerlinLLMConfig.decrypt(provider.apiKey);
        if (decryptedKey) {
          reinitProvider(name, decryptedKey);
        }
      }
    }
  } catch (err) {
    logger.error('Failed to load LLM config from DB — using env var defaults', { error: err.message });
  }
}

module.exports = {
  llmRouter,
  usesLocalAI,
  localAI: localAI ? { address: safeAddress(localAI.baseURL), model: localAI.strong, lightModel: localAI.light, embeddingModel: localAI.embedding, visionModel: localAI.vision, problem: localAI.problem } : null,
  costTracker,
  LLMRouter,
  LLMResponse: require('./LLMResponse'),
  modelConfig: require('./modelConfig'),
  reinitProvider,
  loadConfigFromDB
};
