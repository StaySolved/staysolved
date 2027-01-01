// services/llm/LLMResponse.js - Normalized response from any LLM provider

/**
 * Normalized response object returned by all LLM providers.
 * Provides a consistent interface regardless of the underlying provider.
 */
class LLMResponse {
  /**
   * @param {Object} params
   * @param {string} params.content - Text response content
   * @param {Array<{id: string, name: string, arguments: Object}>} [params.toolCalls] - Normalized tool calls
   * @param {string} [params.thinking] - Extended thinking content (Anthropic only)
   * @param {Array} [params.turn] - The model's turn exactly as its provider wrote it, when that
   *   provider needs it back in a tool loop (thinking blocks, thought signatures)
   * @param {{promptTokens: number, completionTokens: number, totalTokens: number}} params.usage - Token usage
   * @param {string} params.model - Model that generated the response
   * @param {string} params.provider - Provider name ('openai' | 'anthropic' | 'google')
   * @param {string} params.finishReason - Why generation stopped ('stop' | 'tool_calls' | 'max_tokens')
   * @param {Object} [params.rawResponse] - Original provider response (for debugging)
   */
  constructor({ content, toolCalls, thinking, turn, usage, model, provider, finishReason, rawResponse }) {
    this.content = content || '';
    this.toolCalls = toolCalls || [];
    this.thinking = thinking || null;
    this.turn = turn || null;
    this.usage = usage || { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    this.model = model;
    this.provider = provider;
    this.finishReason = finishReason;
    this.rawResponse = rawResponse;
  }

  /** Whether the response includes tool/function calls */
  get hasToolCalls() {
    return this.toolCalls.length > 0;
  }

  /** Total tokens used (input + output) */
  get totalTokens() {
    return this.usage.totalTokens || (this.usage.promptTokens + this.usage.completionTokens);
  }

  /**
   * This answer as the message a tool loop sends back before the results of its tool calls.
   * `turn` is read by the provider that wrote it and by no other.
   */
  toMessage() {
    return {
      role: 'assistant',
      content: this.content || null,
      toolCalls: this.toolCalls,
      ...(this.turn && { turn: { provider: this.provider, content: this.turn } })
    };
  }

  /** Convert to a plain object for serialization */
  toJSON() {
    return {
      content: this.content,
      toolCalls: this.toolCalls,
      usage: this.usage,
      model: this.model,
      provider: this.provider,
      finishReason: this.finishReason
    };
  }
}

module.exports = LLMResponse;
