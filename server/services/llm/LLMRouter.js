// services/llm/LLMRouter.js - Central router for all LLM calls

const { logger } = require('../../utils/errorHandler');
const { providerForModel, MODEL_TO_PROVIDER, MODEL_TIERS, FALLBACK_PROVIDER_ORDER, FALLBACK_MODELS, localModelFor } = require('./modelConfig');
const EventEmitter = require('events');
const { isDemoMode } = require('../../config/demoMode');
const { APIError } = require('../../utils/APIError');
const { ERROR_MESSAGES } = require('../../config/aiChatConstants');
const { LOCAL_PROVIDER } = require('./localAI');

// ── Retry & Circuit Breaker Configuration ──
const RETRY_CONFIG = {
  CHAT_MAX_RETRIES: 2,
  EMBED_MAX_RETRIES: 3,
  BASE_DELAY_MS: 1000,
  MAX_DELAY_MS: 8000,
  JITTER_FACTOR: 0.3        // ±30% random jitter on delay
};

const CIRCUIT_BREAKER_CONFIG = {
  FAILURE_THRESHOLD: 5,      // failures before opening circuit
  FAILURE_WINDOW_MS: 60000,  // 60s rolling window for counting failures
  OPEN_DURATION_MS: 30000,   // 30s open before half-open test
  HALF_OPEN_MAX: 1           // 1 test request in half-open state
};

// HTTP status codes / error patterns that warrant retry
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const RETRYABLE_ERROR_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'EPIPE', 'EAI_AGAIN']);

/**
 * Whether a provider's error says that the model is not there: switched off by the provider,
 * or never one of its models. The plant's own server is left out: its models are named in
 * server/.env, and a 404 from it is as likely a wrong address.
 */
function isModelGone(providerName, error) {
  if (providerName === LOCAL_PROVIDER) return false;
  const status = error.status || error.statusCode;
  if (status === 404 || status === 410 || error.code === 'model_not_found') return true;
  return status === 400 && /\bmodel\b.*(does not exist|not found|no longer available|retired|shut down)/i.test(error.message);
}

/** What the person is told then: who can put it right, and where (errors.json on the client) */
const modelGone = () => new APIError({ message: ERROR_MESSAGES.AI_MODEL_UNAVAILABLE, status: 503, code: 'AI_MODEL_UNAVAILABLE' });

/**
 * Central LLM router. All LLM calls in the application go through this.
 * Routes requests to the correct provider based on model name.
 * Emits usage events for cost tracking.
 * Includes retry with exponential backoff and per-provider circuit breaker.
 */
class LLMRouter extends EventEmitter {
  constructor() {
    super();
    this.providers = new Map();  // providerName -> LLMProvider instance
    this.modelMap = { ...MODEL_TO_PROVIDER }; // modelId -> providerName
    this._circuitBreakers = new Map(); // providerName -> CircuitBreakerState
  }

  /**
   * Register a provider instance.
   * @param {string} name - Provider name (e.g., 'openai', 'anthropic')
   * @param {LLMProvider} provider - Provider instance
   */
  registerProvider(name, provider) {
    // The demo site never calls an AI provider, even when a key is set (config/demoMode.js).
    // With no provider registered, Merlin hides itself and every AI call is refused.
    if (isDemoMode()) {
      logger.info(`Demo mode: AI provider '${name}' not registered`);
      return;
    }
    this.providers.set(name, provider);
    logger.info(`LLM provider registered: ${name}`);
  }

  /**
   * The model to actually call. When the requested model's provider has no API key,
   * use the same tier (strong/light) from the first provider that has one, so Merlin
   * works with whichever key is set. Logged once per substitution.
   * @param {string} model - Requested model
   * @returns {string} Model to call (the requested one when its provider is available)
   */
  resolveModel(model) {
    // The plant's own AI server does every job (services/llm/localAI.js)
    const local = localModelFor(model);
    if (local) return local;

    const providerName = this.modelMap[model] || providerForModel(model);
    if (!providerName || this.providers.has(providerName)) return model;

    const tier = MODEL_TIERS[model] || 'strong';
    const fallbackProvider = FALLBACK_PROVIDER_ORDER.find(name => this.providers.has(name));
    if (!fallbackProvider) return model; // nothing available: resolveProvider reports it

    const fallback = FALLBACK_MODELS[fallbackProvider][tier];
    this._loggedFallbacks = this._loggedFallbacks || new Set();
    if (!this._loggedFallbacks.has(model)) {
      this._loggedFallbacks.add(model);
      logger.info(`LLM fallback: '${model}' needs provider '${providerName}' (no API key), using '${fallback}' instead`);
    }
    return fallback;
  }

  /**
   * Resolve which provider handles a given model.
   * @param {string} model - Model identifier
   * @returns {LLMProvider}
   */
  resolveProvider(model) {
    const providerName = this.modelMap[model] || providerForModel(model);
    if (!providerName) {
      throw new Error(`Unknown model: ${model}. Not mapped to any provider.`);
    }

    const provider = this.providers.get(providerName);
    if (!provider) {
      throw new Error(`Provider '${providerName}' for model '${model}' is not registered, and no other AI provider has an API key. Set OPENAI_API_KEY, ANTHROPIC_API_KEY or GOOGLE_API_KEY.`);
    }

    return provider;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Circuit Breaker
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Get or create circuit breaker state for a provider.
   * States: CLOSED (normal) → OPEN (blocking) → HALF_OPEN (testing)
   */
  _getCircuitBreaker(providerName) {
    if (!this._circuitBreakers.has(providerName)) {
      this._circuitBreakers.set(providerName, {
        state: 'CLOSED',
        failures: [],          // timestamps of recent failures
        openedAt: null,
        halfOpenAttempts: 0
      });
    }
    return this._circuitBreakers.get(providerName);
  }

  _checkCircuitBreaker(providerName) {
    const cb = this._getCircuitBreaker(providerName);
    const now = Date.now();

    if (cb.state === 'OPEN') {
      // Check if open duration has elapsed → transition to half-open
      if (now - cb.openedAt >= CIRCUIT_BREAKER_CONFIG.OPEN_DURATION_MS) {
        cb.state = 'HALF_OPEN';
        cb.halfOpenAttempts = 0;
        logger.info(`Circuit breaker HALF_OPEN for provider: ${providerName}`);
        return true; // allow test request
      }
      return false; // still blocking
    }

    if (cb.state === 'HALF_OPEN') {
      return cb.halfOpenAttempts < CIRCUIT_BREAKER_CONFIG.HALF_OPEN_MAX;
    }

    return true; // CLOSED — allow
  }

  _recordSuccess(providerName) {
    const cb = this._getCircuitBreaker(providerName);
    if (cb.state === 'HALF_OPEN') {
      // Success in half-open → close the circuit
      cb.state = 'CLOSED';
      cb.failures = [];
      cb.openedAt = null;
      logger.info(`Circuit breaker CLOSED (recovered) for provider: ${providerName}`);
    }
  }

  _recordFailure(providerName) {
    const cb = this._getCircuitBreaker(providerName);
    const now = Date.now();

    if (cb.state === 'HALF_OPEN') {
      cb.halfOpenAttempts++;
      if (cb.halfOpenAttempts >= CIRCUIT_BREAKER_CONFIG.HALF_OPEN_MAX) {
        // Failed in half-open → reopen
        cb.state = 'OPEN';
        cb.openedAt = now;
        logger.warn(`Circuit breaker re-OPENED for provider: ${providerName}`);
      }
      return;
    }

    // CLOSED state — track failure in rolling window
    cb.failures.push(now);
    // Prune failures outside the window
    cb.failures = cb.failures.filter(t => now - t < CIRCUIT_BREAKER_CONFIG.FAILURE_WINDOW_MS);

    if (cb.failures.length >= CIRCUIT_BREAKER_CONFIG.FAILURE_THRESHOLD) {
      cb.state = 'OPEN';
      cb.openedAt = now;
      logger.warn(`Circuit breaker OPENED for provider: ${providerName} (${cb.failures.length} failures in ${CIRCUIT_BREAKER_CONFIG.FAILURE_WINDOW_MS}ms)`);
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // Retry Logic
  // ──────────────────────────────────────────────────────────────────────

  _isRetryable(error) {
    // Rate limit or server error status codes
    if (error.status && RETRYABLE_STATUS_CODES.has(error.status)) return true;
    if (error.statusCode && RETRYABLE_STATUS_CODES.has(error.statusCode)) return true;
    // Network-level errors
    if (error.code && RETRYABLE_ERROR_CODES.has(error.code)) return true;
    // OpenAI/Anthropic SDK wrapping
    if (error.type === 'overloaded_error' || error.type === 'rate_limit_error') return true;
    // Message-based fallback for wrapped errors
    if (/rate.?limit|too many requests|overloaded|timeout|ECONNRESET/i.test(error.message)) return true;
    return false;
  }

  _calculateDelay(attempt) {
    const exponential = Math.min(
      RETRY_CONFIG.BASE_DELAY_MS * Math.pow(2, attempt),
      RETRY_CONFIG.MAX_DELAY_MS
    );
    // Add jitter: delay * (1 ± JITTER_FACTOR)
    const jitter = exponential * RETRY_CONFIG.JITTER_FACTOR * (Math.random() * 2 - 1);
    return Math.max(0, Math.round(exponential + jitter));
  }

  async _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Execute a function with retry + circuit breaker.
   * @param {string} providerName - For circuit breaker tracking
   * @param {Function} fn - Async function to execute
   * @param {number} maxRetries - Max retry attempts
   * @param {string} label - For logging (e.g., 'chat', 'embed')
   * @returns {Promise<*>}
   */
  async _withRetry(providerName, fn, maxRetries, label) {
    // Circuit breaker check
    if (!this._checkCircuitBreaker(providerName)) {
      const error = new Error(`Circuit breaker OPEN for provider '${providerName}'. Requests blocked for ${CIRCUIT_BREAKER_CONFIG.OPEN_DURATION_MS / 1000}s after ${CIRCUIT_BREAKER_CONFIG.FAILURE_THRESHOLD} consecutive failures.`);
      error.code = 'CIRCUIT_OPEN';
      throw error;
    }

    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const result = await fn();
        this._recordSuccess(providerName);
        return result;
      } catch (error) {
        // The provider answered, so it is up: counted as a failure, a handful of questions to
        // a model that is gone would stop every other call to that provider too
        if (isModelGone(providerName, error)) {
          this._recordSuccess(providerName);
          throw modelGone();
        }
        lastError = error;

        if (attempt < maxRetries && this._isRetryable(error)) {
          const delay = this._calculateDelay(attempt);
          logger.warn(`LLMRouter.${label}() retry ${attempt + 1}/${maxRetries}`, {
            provider: providerName,
            error: error.message,
            status: error.status || error.statusCode,
            delayMs: delay
          });
          await this._sleep(delay);
          // Re-check circuit breaker before retry
          if (!this._checkCircuitBreaker(providerName)) {
            this._recordFailure(providerName);
            throw lastError;
          }
        } else {
          // Non-retryable or exhausted retries
          this._recordFailure(providerName);
          throw error;
        }
      }
    }

    // Should not reach here, but safety net
    this._recordFailure(providerName);
    throw lastError;
  }

  // ──────────────────────────────────────────────────────────────────────
  // Chat / Stream / Embed
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Send a chat completion through the appropriate provider.
   * Includes retry with exponential backoff and circuit breaker.
   * @param {Object} params - Same as LLMProvider.chat() params
   * @returns {Promise<LLMResponse>}
   */
  async chat(params) {
    await this._requireMerlinOn();
    const model = this.resolveModel(params.model);
    params = { ...params, model };
    const provider = this.resolveProvider(model);
    const startTime = Date.now();

    try {
      // Each provider puts the tools in its own format itself. Never do it here as well: a
      // second pass loses the tools' parameters, and for Gemini their names.
      const response = await this._withRetry(
        provider.providerName,
        () => provider.chat(params),
        RETRY_CONFIG.CHAT_MAX_RETRIES,
        'chat'
      );
      const durationMs = Date.now() - startTime;

      // Emit usage event for cost tracking
      this.emit('usage', {
        model: response.model || model,
        provider: provider.providerName,
        promptTokens: response.usage.promptTokens,
        completionTokens: response.usage.completionTokens,
        totalTokens: response.totalTokens,
        durationMs,
        userId: params.userId,
        agentId: params.agentId,
        conversationId: params.conversationId,
        purpose: params.purpose || 'chat'
      });

      return response;
    } catch (error) {
      const durationMs = Date.now() - startTime;
      logger.error('LLMRouter.chat() failed', {
        model,
        provider: provider.providerName,
        error: error.message,
        code: error.code,
        durationMs,
        retriesExhausted: error.code !== 'CIRCUIT_OPEN'
      });
      throw error;
    }
  }

  /**
   * Send a streaming chat completion through the appropriate provider.
   * Yields token chunks and emits usage event on completion.
   * Circuit breaker applies; retry does not (streams are not idempotent mid-flight).
   * @param {Object} params - Same as chat() params
   * @yields {{ type: 'token', content: string } | { type: 'done', content: string, usage: Object }}
   */
  async *chatStream(params) {
    await this._requireMerlinOn();
    const model = this.resolveModel(params.model);
    params = { ...params, model };
    const provider = this.resolveProvider(model);
    const startTime = Date.now();

    // Circuit breaker check (no retry for streams)
    if (!this._checkCircuitBreaker(provider.providerName)) {
      const error = new Error(`Circuit breaker OPEN for provider '${provider.providerName}'. Streaming requests blocked.`);
      error.code = 'CIRCUIT_OPEN';
      throw error;
    }

    try {
      for await (const chunk of provider.chatStream(params)) {
        if (chunk.type === 'done') {
          // Emit usage event for cost tracking (same as chat())
          this.emit('usage', {
            model: chunk.model || model,
            provider: provider.providerName,
            promptTokens: chunk.usage.promptTokens,
            completionTokens: chunk.usage.completionTokens,
            totalTokens: chunk.usage.totalTokens,
            durationMs: Date.now() - startTime,
            userId: params.userId,
            agentId: params.agentId,
            conversationId: params.conversationId,
            purpose: params.purpose || 'chat'
          });
        }
        yield chunk;
      }
      this._recordSuccess(provider.providerName);
    } catch (error) {
      const gone = isModelGone(provider.providerName, error);
      if (gone) this._recordSuccess(provider.providerName);
      else this._recordFailure(provider.providerName);
      logger.error('LLMRouter.chatStream() failed', {
        model,
        provider: provider.providerName,
        error: error.message,
        code: error.code,
        durationMs: Date.now() - startTime
      });
      throw gone ? modelGone() : error;
    }
  }

  /**
   * Generate an embedding. Always routes to OpenAI (only provider with embeddings).
   * Includes retry (embeddings are cheap and idempotent).
   * @param {string} text - Input text
   * @param {Object} [options] - { model, dimensions }
   * @returns {Promise<number[]>}
   */
  async embed(text, options = {}) {
    await this._requireMerlinOn();
    const asked = options.model || 'text-embedding-3-small';
    // The plant's own AI server embeds with the model it named, or not at all
    const model = this.providers.has('local') ? localModelFor(asked) : asked;
    if (!model) throw new Error('No embedding model is set for your AI server (AI_MODEL_EMBEDDING)');
    const provider = this.resolveProvider(model);
    const startTime = Date.now();

    try {
      const embedding = await this._withRetry(
        provider.providerName,
        () => provider.embed(text, options),
        RETRY_CONFIG.EMBED_MAX_RETRIES,
        'embed'
      );

      this.emit('usage', {
        model,
        provider: provider.providerName,
        promptTokens: Math.ceil(text.length / 4),
        completionTokens: 0,
        totalTokens: Math.ceil(text.length / 4),
        durationMs: Date.now() - startTime,
        userId: options.userId,
        purpose: 'embedding'
      });

      return embedding;
    } catch (error) {
      logger.error('LLMRouter.embed() failed', { model, error: error.message, code: error.code });
      throw error;
    }
  }

  /**
   * Generate batch embeddings. Routes to OpenAI.
   * Includes retry (embeddings are cheap and idempotent).
   * @param {string[]} texts - Input texts
   * @param {Object} [options]
   * @returns {Promise<number[][]>}
   */
  async embedBatch(texts, options = {}) {
    await this._requireMerlinOn();
    const asked = options.model || 'text-embedding-3-small';
    // The plant's own AI server embeds with the model it named, or not at all
    const model = this.providers.has('local') ? localModelFor(asked) : asked;
    if (!model) throw new Error('No embedding model is set for your AI server (AI_MODEL_EMBEDDING)');
    const provider = this.resolveProvider(model);
    const startTime = Date.now();

    try {
      const embeddings = await this._withRetry(
        provider.providerName,
        () => provider.embedBatch(texts, options),
        RETRY_CONFIG.EMBED_MAX_RETRIES,
        'embedBatch'
      );

      const totalChars = texts.reduce((sum, t) => sum + t.length, 0);
      this.emit('usage', {
        model,
        provider: provider.providerName,
        promptTokens: Math.ceil(totalChars / 4),
        completionTokens: 0,
        totalTokens: Math.ceil(totalChars / 4),
        durationMs: Date.now() - startTime,
        userId: options.userId,
        purpose: 'embedding'
      });

      return embeddings;
    } catch (error) {
      logger.error('LLMRouter.embedBatch() failed', { model, count: texts.length, error: error.message, code: error.code });
      throw error;
    }
  }

  /**
   * Check if a specific provider is available (registered and has API key).
   * @param {string} providerName
   * @returns {boolean}
   */
  /**
   * Every AI call passes here. With Merlin switched off in Plant Settings nothing is sent to
   * a provider, whatever asked for it: chat, issue analysis, embeddings, document reading
   *. Callers treat it like a provider that is down.
   */
  async _requireMerlinOn() {
    const { isModuleOn } = require('../plantSettingsService');
    if (!(await isModuleOn('merlin'))) {
      const error = new Error('Merlin is switched off: no AI call was made');
      error.code = 'MERLIN_OFF';
      throw error;
    }
  }

  hasProvider(providerName) {
    return this.providers.has(providerName);
  }

  /**
   * Get list of registered providers.
   * @returns {string[]}
   */
  getRegisteredProviders() {
    return Array.from(this.providers.keys());
  }

  /**
   * Get circuit breaker status for all providers (for health endpoint).
   * @returns {Object} { providerName: { state, recentFailures, openedAt } }
   */
  getCircuitBreakerStatus() {
    const status = {};
    for (const [name] of this.providers) {
      const cb = this._getCircuitBreaker(name);
      const now = Date.now();
      // Prune stale failures for accurate count
      const recentFailures = cb.failures.filter(t => now - t < CIRCUIT_BREAKER_CONFIG.FAILURE_WINDOW_MS).length;
      status[name] = {
        state: cb.state,
        recentFailures,
        openedAt: cb.openedAt ? new Date(cb.openedAt).toISOString() : null
      };
    }
    return status;
  }

  /**
   * Refresh the model→provider mapping at runtime (hot-reload from admin UI).
   * Merges with the base MODEL_TO_PROVIDER so new models are recognized.
   */
  updateModelMap() {
    this.modelMap = { ...MODEL_TO_PROVIDER };
  }
}

module.exports = LLMRouter;
