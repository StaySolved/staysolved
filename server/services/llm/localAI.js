// services/llm/localAI.js
// Merlin on the plant's own AI server: Ollama, LM Studio, vLLM, llama.cpp or
// anything else that speaks the OpenAI API. No cost per question, and no plant data leaves
// the building. With AI_BASE_URL set this server is the ONLY AI Merlin uses: the cloud keys
// are ignored, in server/.env and in the app's AI settings, so that promise holds.
//
//   AI_BASE_URL              http://their-server:11434/v1
//   AI_MODEL                 the model that answers (and does everything else unless one is named below)
//   AI_MODEL_LIGHT           optional: a smaller model for quick jobs (intent, summaries)
//   AI_MODEL_EMBEDDING       optional: for search by meaning (needs Atlas vector search too)
//   AI_EMBEDDING_DIMENSIONS  the size of that model's vectors (768 for nomic-embed-text)
//   AI_MODEL_VISION          optional: a model that reads images, for diagram pages
//   AI_API_KEY               only if the server asks for one
//   AI_TIMEOUT_SECONDS       how long one call may take before Merlin gives up (default 300)

const LOCAL_PROVIDER = 'local';
const DEFAULT_OPENAI_EMBEDDING_DIMENSIONS = 1536;
// Long enough for a large model on a modest GPU, short enough that a stuck one is noticed
const DEFAULT_TIMEOUT_SECONDS = 300;

const clean = value => (typeof value === 'string' ? value.trim() : '');

/**
 * @param {Object} [env]
 * @returns {null | { baseURL, apiKey, strong, light, embedding, vision, problem }}
 *   null when AI_BASE_URL is not set. `problem` says what is missing; nothing is registered then.
 */
function localAIConfig(env = process.env) {
  const baseURL = clean(env.AI_BASE_URL).replace(/\/+$/, '');
  if (!baseURL) return null;
  const strong = clean(env.AI_MODEL);
  let problem = null;
  if (!/^https?:\/\//i.test(baseURL)) problem = 'AI_BASE_URL must start with http:// or https://';
  else if (!strong) problem = 'AI_BASE_URL is set but AI_MODEL is not: name the model Merlin should use';
  return {
    baseURL,
    // The OpenAI client wants a key; servers that don't check one ignore it
    apiKey: clean(env.AI_API_KEY) || 'not-needed',
    strong,
    light: clean(env.AI_MODEL_LIGHT) || strong,
    embedding: clean(env.AI_MODEL_EMBEDDING) || null,
    vision: clean(env.AI_MODEL_VISION) || null,
    timeoutMs: (parseInt(env.AI_TIMEOUT_SECONDS, 10) > 0 ? parseInt(env.AI_TIMEOUT_SECONDS, 10) : DEFAULT_TIMEOUT_SECONDS) * 1000,
    problem
  };
}

/** The size of embedding vectors: the setting, else OpenAI's 1536 */
function embeddingDimensions(env = process.env) {
  const asked = parseInt(env.AI_EMBEDDING_DIMENSIONS, 10);
  return Number.isInteger(asked) && asked > 0 ? asked : DEFAULT_OPENAI_EMBEDDING_DIMENSIONS;
}

/** The server's address without any password in it, for logs and the settings screen */
function safeAddress(baseURL) {
  try {
    const url = new URL(baseURL);
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`;
  } catch (error) {
    return 'your AI server';
  }
}

module.exports = { LOCAL_PROVIDER, localAIConfig, embeddingDimensions, safeAddress };
