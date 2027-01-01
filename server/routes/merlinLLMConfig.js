// routes/merlinLLMConfig.js
// Admin endpoints for managing LLM provider API keys and model assignments.

const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { notOnDemo } = require('../middleware/demoLock');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const MerlinLLMConfig = require('../models/MerlinLLMConfig');
const { MODEL_ASSIGNMENTS, MODEL_PRICING, MODEL_TO_PROVIDER, FALLBACK_MODELS, updateAssignments, providerForModel } = require('../services/llm/modelConfig');
const { whatItTakes } = require('../services/llm/OpenAIProvider');
const AnthropicProvider = require('../services/llm/AnthropicProvider');
const GeminiProvider = require('../services/llm/GeminiProvider');
const { llmRouter, reinitProvider } = require('../services/llm');
const { body, param, validationResult } = require('express-validator');

// ============= VALIDATION =============

const providerValidation = [
  param('provider').isIn(['openai', 'anthropic', 'google']).withMessage('Provider must be openai, anthropic, or google'),
  body('apiKey').trim().notEmpty().withMessage('API key is required')
];

const modelAssignmentValidation = [
  body('assignments').isObject().withMessage('Assignments must be an object')
];

function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ status: 'error', errors: errors.array() });
  }
  next();
}

// ============= GET /ai/llm-config =============
// Returns current config with masked API keys, model assignments, available models

router.get('/',
  readOperationsLimiter,
  auth(['MANAGE_AI_CHAT']),
  catchAsync(async (req, res) => {
    const savedConfig = await MerlinLLMConfig.getClientSafeConfig();
    const registeredProviders = llmRouter.getRegisteredProviders();

    // Build provider status from both env vars and DB
    const providers = {};
    const ENV_KEY_MAP = {
      openai: 'OPENAI_API_KEY',
      anthropic: 'ANTHROPIC_API_KEY',
      google: 'GOOGLE_API_KEY'
    };
    for (const name of ['openai', 'anthropic', 'google']) {
      if (savedConfig?.providers?.[name]?.isConfigured) {
        providers[name] = savedConfig.providers[name];
      } else {
        // Fall back to env var status
        const envKey = process.env[ENV_KEY_MAP[name]];
        providers[name] = {
          isConfigured: !!envKey,
          maskedKey: envKey ? MerlinLLMConfig.maskKey(envKey) : null,
          isActive: registeredProviders.includes(name),
          source: envKey ? 'env' : 'none'
        };
      }
    }

    // Build available models list
    const availableModels = Object.entries(MODEL_TO_PROVIDER).map(([id, provider]) => ({
      id,
      provider,
      pricing: MODEL_PRICING[id] || null,
      isEmbedding: id.startsWith('text-embedding')
    }));

    // Current model assignments (in-memory, reflects DB + env overrides)
    const modelAssignments = { ...MODEL_ASSIGNMENTS };

    responsePatterns.success(res, {
      providers,
      modelAssignments,
      availableModels,
      // Set when Merlin runs on the plant's own AI server (AI_BASE_URL): its address and
      // models, for the screen to say that the keys and model choices below are not used
      localAI: require('../services/llm').localAI
    }, 'LLM configuration retrieved');
  })
);

// ============= PUT /ai/llm-config/models =============
// Update model assignments

router.put('/models',
  writeOperationsLimiter,
  auth(['MANAGE_AI_CHAT']),
  modelAssignmentValidation,
  handleValidation,
  catchAsync(async (req, res) => {
    for (const role of Object.keys(req.body.assignments)) {
      if (!Object.hasOwn(MODEL_ASSIGNMENTS, role)) {
        return res.status(400).json({ status: 'error', message: `Unknown role: ${role}` });
      }
    }
    // The screen sends every role. Only the changed ones are the plant's choice: the rest
    // keep following the defaults, and may name a provider the plant has no key for.
    const assignments = Object.fromEntries(Object.entries(req.body.assignments)
      .filter(([role, model]) => model !== MODEL_ASSIGNMENTS[role]));

    for (const [role, model] of Object.entries(assignments)) {
      // Any model of a provider the plant has a key for, not only the suggested list
      if (model) {
        const provider = providerForModel(model);
        if (!provider) {
          return res.status(400).json({ status: 'error', message: `Can't tell which provider makes ${model}. Use a name starting with gpt-, o1/o3..., claude- or gemini-.` });
        }
        const { llmRouter } = require('../services/llm');
        if (llmRouter.providers && !llmRouter.providers.has(provider)) {
          return res.status(400).json({ status: 'error', message: `${model} needs a ${provider} key, and none is set.` });
        }
        // The answering role looks things up with tools; every other role only reads and writes
        if (role === 'cognitive' && provider === 'openai' && !whatItTakes(model).lookUps) {
          return res.status(400).json({ status: 'error', message: `${model} can't look up the plant's records here: OpenAI gives it tools only in another of its APIs. Choose ${FALLBACK_MODELS.openai.strong} to answer questions.` });
        }
      }
    }

    // Capture before state
    const beforeAssignments = { ...MODEL_ASSIGNMENTS };

    // Persist to DB
    const saved = await MerlinLLMConfig.updateModelAssignments(assignments, req.user._id);

    // Apply in-memory
    updateAssignments(assignments);

    auditLog(req, {
      action: 'UPDATE',
      category: 'system',
      entityType: 'MerlinLLMConfig',
      entityId: saved._id,
      entityName: 'LLM Model Assignments',
      before: { assignments: beforeAssignments },
      after: { assignments: { ...MODEL_ASSIGNMENTS } }
    });

    logger.info('Model assignments updated', { by: req.user.email, roles: Object.keys(assignments) });

    responsePatterns.success(res, { modelAssignments: { ...MODEL_ASSIGNMENTS } }, 'Model assignments updated');
  })
);

// ============= PUT /ai/llm-config/provider/:provider =============
// Update API key for a provider (hot-reload)

router.put('/provider/:provider',
  writeOperationsLimiter,
  auth(['MANAGE_AI_CHAT']),
  providerValidation,
  handleValidation,
  catchAsync(async (req, res) => {
    const { provider } = req.params;
    const { apiKey } = req.body;

    // Save encrypted key to DB
    const saved = await MerlinLLMConfig.updateProviderKey(provider, apiKey, req.user._id);

    // Hot-reload: re-initialize the provider with new key
    reinitProvider(provider, apiKey);
    // Merlin's on/off state depends on having an AI key
    require('../services/plantSettingsService').clearCache();

    auditLog(req, {
      action: 'UPDATE',
      category: 'system',
      entityType: 'MerlinLLMConfig',
      entityId: saved._id,
      entityName: `LLM Provider: ${provider}`,
      after: { provider, maskedKey: MerlinLLMConfig.maskKey(apiKey), isActive: true }
    });

    logger.info(`LLM provider ${provider} API key updated and reloaded`, { by: req.user.email });

    responsePatterns.success(res, {
      provider,
      maskedKey: MerlinLLMConfig.maskKey(apiKey),
      isActive: true
    }, `${provider} API key updated successfully`);
  })
);

// ============= POST /ai/llm-config/provider/:provider/test =============
// Test connectivity with a provider's API key. It asks the provider itself, past the router
// that refuses every AI on the demo, so it is shut there by name, in a meeting copy too.

router.post('/provider/:provider/test',
  notOnDemo,
  writeOperationsLimiter,
  auth(['MANAGE_AI_CHAT']),
  [param('provider').isIn(['openai', 'anthropic', 'google']).withMessage('Provider must be openai, anthropic, or google')],
  handleValidation,
  catchAsync(async (req, res) => {
    const { provider } = req.params;
    const { apiKey } = req.body; // Optional: test with a specific key

    try {
      if (provider === 'openai') {
        const OpenAI = require('openai');
        const keyToTest = apiKey || await MerlinLLMConfig.getDecryptedKey('openai') || process.env.OPENAI_API_KEY;
        if (!keyToTest) {
          return responsePatterns.success(res, { success: false, error: 'No API key configured' }, 'Test failed');
        }
        const client = new OpenAI({ apiKey: keyToTest });
        await client.models.list({ limit: 1 });
        responsePatterns.success(res, { success: true, provider }, 'OpenAI connection successful');
      } else if (provider === 'anthropic') {
        const keyToTest = apiKey || await MerlinLLMConfig.getDecryptedKey('anthropic') || process.env.ANTHROPIC_API_KEY;
        if (!keyToTest) {
          return responsePatterns.success(res, { success: false, error: 'No API key configured' }, 'Test failed');
        }
        // Lightweight test: a short message to the light model, asked as Merlin asks it
        await new AnthropicProvider(keyToTest).chat({ model: FALLBACK_MODELS.anthropic.light, messages: [{ role: 'user', content: 'hi' }], maxTokens: 1 });
        responsePatterns.success(res, { success: true, provider }, 'Anthropic connection successful');
      } else if (provider === 'google') {
        const keyToTest = apiKey || await MerlinLLMConfig.getDecryptedKey('google') || process.env.GOOGLE_API_KEY;
        if (!keyToTest) {
          return responsePatterns.success(res, { success: false, error: 'No API key configured' }, 'Test failed');
        }
        await new GeminiProvider(keyToTest).chat({ model: FALLBACK_MODELS.google.light, messages: [{ role: 'user', content: 'hi' }], maxTokens: 1 });
        responsePatterns.success(res, { success: true, provider }, 'Google Gemini connection successful');
      }
    } catch (err) {
      logger.warn(`LLM provider test failed for ${provider}`, { error: err.message });
      responsePatterns.success(res, {
        success: false,
        error: err.message?.substring(0, 200)
      }, 'Connection test failed');
    }
  })
);

module.exports = router;
