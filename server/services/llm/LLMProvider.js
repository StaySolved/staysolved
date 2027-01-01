// services/llm/LLMProvider.js - Abstract base class for LLM providers

/**
 * Abstract base class for LLM providers.
 * All providers implement the same interface, enabling provider-agnostic LLM calls.
 */
class LLMProvider {
  constructor(providerName) {
    this.providerName = providerName;
  }

  /**
   * Send a chat completion request.
   * @param {Object} params
   * @param {string} params.model - Model identifier (e.g., 'gpt-6-luna', 'claude-sonnet-5-6')
   * @param {Array<{role: string, content: string | Array<{type: string, text?: string, image_url?: {url: string}}>}>} params.messages - Conversation messages (supports multimodal content blocks for vision)
   * @param {number} [params.temperature=0.7] - Sampling temperature, for the models that take one
   * @param {number} [params.maxTokens=1500] - Longest answer, in tokens; what a model thinks first comes on top
   * @param {Array} [params.tools] - Tool/function definitions (OpenAI format as universal schema)
   * @param {string} [params.toolChoice] - 'auto', 'none', 'required'
   * @param {Object} [params.responseFormat] - e.g., { type: 'json_object' }
   * @param {string} [params.userId] - For provider-side tracking/abuse prevention
   * @returns {Promise<LLMResponse>}
   */
  async chat(_params) {
    throw new Error(`chat() not implemented by ${this.providerName} provider`);
  }

  /**
   * Generate an embedding vector for text.
   * @param {string} text - Input text
   * @param {Object} [options]
   * @param {string} [options.model] - Embedding model
   * @param {number} [options.dimensions] - Vector dimensions
   * @returns {Promise<number[]>} Embedding vector
   */
  async embed(_text, _options = {}) {
    throw new Error(`embed() not implemented by ${this.providerName} provider`);
  }

  /**
   * Generate embeddings for multiple texts in a batch.
   * @param {string[]} texts - Input texts
   * @param {Object} [options]
   * @returns {Promise<number[][]>} Array of embedding vectors
   */
  async embedBatch(_texts, _options = {}) {
    throw new Error(`embedBatch() not implemented by ${this.providerName} provider`);
  }

  /**
   * Send a streaming chat completion request.
   * Returns an async generator that yields chunks.
   * @param {Object} params - Same as chat() params
   * @yields {{ type: 'token', content: string } | { type: 'done', content: string, usage: Object, model: string, provider: string }}
   */
  // eslint-disable-next-line require-yield -- a provider that streams overrides it; this one only refuses
  async *chatStream(_params) {
    throw new Error(`chatStream() not implemented by ${this.providerName} provider`);
  }

  /**
   * Transform universal tool schemas (OpenAI format) to provider-native format.
   * Override in providers that use a different tool format (e.g., Anthropic).
   * @param {Array} tools - Tool definitions in OpenAI format
   * @returns {Array} Provider-native tool definitions
   */
  transformTools(tools) {
    return tools;
  }

  /**
   * Transform messages to provider-native format.
   * Override in providers with different message structures (e.g., Anthropic system message handling).
   * @param {Array<{role: string, content: string}>} messages
   * @returns {Object} { systemPrompt, messages } in provider-native format
   */
  transformMessages(messages) {
    return { systemPrompt: null, messages };
  }
}

module.exports = LLMProvider;
