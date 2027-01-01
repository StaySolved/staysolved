// services/llm/modelConfig.js - Central model assignments and pricing

/**
 * Model assignments for each agent role.
 * All overridable via environment variables.
 */
const MODEL_ASSIGNMENTS = {
  orchestrator:      process.env.MERLIN_ORCHESTRATOR_MODEL    || 'claude-sonnet-5-6',
  data_retrieval:    process.env.MERLIN_DATA_RETRIEVAL_MODEL  || 'gpt-6-luna',
  analysis:          process.env.MERLIN_ANALYSIS_MODEL        || 'gpt-6-luna', // an issue's short analysis
  statistical:       process.env.MERLIN_STATISTICAL_MODEL     || 'gpt-6-luna',
  document_rag:      process.env.MERLIN_DOCUMENT_RAG_MODEL    || 'gpt-6-luna',
  context_summary:   process.env.MERLIN_CONTEXT_SUMMARY_MODEL || 'claude-haiku-5-5',
  resolution:        process.env.MERLIN_RESOLUTION_MODEL      || 'gpt-6-luna', // what the resolve form suggests
  intent_analysis:   process.env.MERLIN_INTENT_ANALYSIS_MODEL || 'gpt-6-luna',
  cognitive:         process.env.MERLIN_COGNITIVE_MODEL         || 'claude-sonnet-5-6',
  vision_processing: process.env.MERLIN_VISION_MODEL          || 'gemini-3.5-flash-lite',
  embedding:         'text-embedding-3-small' // OpenAI only — no env override
};

/**
 * Pricing per 1M tokens (USD) for supported models.
 * Source: provider pricing pages. Update as pricing changes.
 * Tokens a model spends thinking are billed as output.
 */
const MODEL_PRICING = {
  // OpenAI models
  'gpt-6-sol':                { input: 2.00,   output: 10.00 },
  'gpt-6-luna':               { input: 0.10,   output: 0.50 },
  // Anthropic models
  'claude-sonnet-5-6':        { input: 2.00,   output: 10.00 },
  'claude-haiku-5-5':         { input: 0.10,   output: 0.50 },  // a prompt over 100,000 tokens costs five times this; Merlin's are about 10,000
  // Google Gemini models
  'gemini-helium':            { input: 1.50,   output: 7.50 },
  'gemini-3.5-flash-lite':    { input: 0.30,   output: 2.50 },
  // Embeddings
  'text-embedding-3-small':   { input: 0.02,   output: 0 },
  'text-embedding-3-large':   { input: 0.13,   output: 0 }
};

/**
 * Map model IDs to their provider.
 */
const MODEL_TO_PROVIDER = {
  'gpt-6-sol':                'openai',
  'gpt-6-luna':               'openai',
  'claude-sonnet-5-6':        'anthropic',
  'claude-haiku-5-5':         'anthropic',
  'gemini-helium':            'google',
  'gemini-3.5-flash-lite':    'google',
  'text-embedding-3-small':   'openai',
  'text-embedding-3-large':   'openai'
};

/**
 * Fallback when a model's provider has no API key: use the same tier from a
 * provider that does (LLMRouter.resolveModel). "strong" models do the reasoning,
 * "light" models do quick, cheap jobs. Embeddings have no fallback (OpenAI only).
 */
const MODEL_TIERS = {
  'gpt-6-sol':                 'strong',
  'claude-sonnet-5-6':         'strong',
  'gemini-helium':             'strong',
  'gpt-6-luna':                'light',
  'claude-haiku-5-5':          'light',
  'gemini-3.5-flash-lite':     'light'
};

// Provider order to try, and the model each provider offers per tier
const FALLBACK_PROVIDER_ORDER = ['openai', 'anthropic', 'google'];
const FALLBACK_MODELS = {
  openai:    { strong: 'gpt-6-sol',         light: 'gpt-6-luna' },
  anthropic: { strong: 'claude-sonnet-5-6', light: 'claude-haiku-5-5' },
  google:    { strong: 'gemini-helium',     light: 'gemini-3.5-flash-lite' }
};

/**
 * Whether a call is a quick job, which needs next to no thinking before the answer: a light
 * model with nothing to look up. A light model that was given the look-ups (a plant picked
 * it to answer) has to think, or it stops looking too soon. The providers that let a caller
 * say how much a model thinks go by this.
 */
const isQuickJob = (model, tools) => MODEL_TIERS[model] === 'light' && !tools?.length;

/**
 * Calculate estimated cost for a given model and token usage.
 * @param {string} model - Model identifier
 * @param {number} promptTokens - Input tokens
 * @param {number} completionTokens - Output tokens
 * @returns {number} Estimated cost in USD
 */
function calculateCost(model, promptTokens, completionTokens) {
  // Providers often report a dated version (the model's name and a date): price it as the base model
  const pricing = MODEL_PRICING[model] || MODEL_PRICING[String(model).replace(/-\d{4}-\d{2}-\d{2}$/, '')];
  if (!pricing) return 0;

  const inputCost = (promptTokens / 1_000_000) * pricing.input;
  const outputCost = (completionTokens / 1_000_000) * pricing.output;
  return Number((inputCost + outputCost).toFixed(6));
}

/**
 * Update model assignments at runtime (hot-reload from admin UI).
 * Mutates the shared MODEL_ASSIGNMENTS object in-place so all
 * consumers that imported it see changes immediately.
 */
function updateAssignments(newAssignments) {
  if (localModels) return; // the plant's own AI server does every job
  for (const [role, model] of Object.entries(newAssignments)) {
    if (model && Object.hasOwn(MODEL_ASSIGNMENTS, role)) {
      MODEL_ASSIGNMENTS[role] = model;
    }
  }
}

// The plant's own AI server (services/llm/localAI.js), once index.js has registered it
let localModels = null;

/**
 * Hands every role to the plant's own AI server: strong roles to its main model, light
 * roles to its light one, embeddings and vision to theirs or to nothing.
 * @param {{ strong: string, light: string, embedding: string|null, vision: string|null }} models
 */
function useLocalModels(models) {
  localModels = models;
  for (const role of Object.keys(MODEL_ASSIGNMENTS)) {
    if (role === 'embedding') MODEL_ASSIGNMENTS[role] = models.embedding;
    else if (role === 'vision_processing') MODEL_ASSIGNMENTS[role] = models.vision;
    else MODEL_ASSIGNMENTS[role] = MODEL_TIERS[MODEL_ASSIGNMENTS[role]] === 'light' ? models.light : models.strong;
  }
}

/** The local model that stands in for any model name, by its tier (null when not local) */
function localModelFor(model) {
  if (!localModels) return null;
  if ([localModels.strong, localModels.light, localModels.embedding, localModels.vision].includes(model)) return model;
  if (/embedding/i.test(String(model))) return localModels.embedding;
  return MODEL_TIERS[model] === 'light' ? localModels.light : localModels.strong;
}

/**
 * The provider of any model: the list above, else told from the name, so a plant can pick
 * a model released after this list was written. null when unknown.
 */
function providerForModel(model) {
  if (!model || typeof model !== 'string') return null;
  if (localModels) return 'local';
  if (MODEL_TO_PROVIDER[model]) return MODEL_TO_PROVIDER[model];
  if (/^(gpt-|chatgpt-|o\d|text-embedding-)/i.test(model)) return 'openai';
  if (/^claude-/i.test(model)) return 'anthropic';
  if (/^gemini-/i.test(model)) return 'google';
  return null;
}

module.exports = {
  isQuickJob,
  providerForModel,
  useLocalModels,
  localModelFor,
  MODEL_ASSIGNMENTS,
  MODEL_PRICING,
  MODEL_TO_PROVIDER,
  MODEL_TIERS,
  FALLBACK_PROVIDER_ORDER,
  FALLBACK_MODELS,
  calculateCost,
  updateAssignments
};
