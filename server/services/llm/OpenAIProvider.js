// services/llm/OpenAIProvider.js - OpenAI LLM provider implementation

const OpenAI = require('openai');
const LLMProvider = require('./LLMProvider');
const LLMResponse = require('./LLMResponse');
const { logger } = require('../../utils/errorHandler');

const THE_OLDER_WAY = { newer: false, temperature: true, lookUps: true };

/**
 * What an OpenAI model takes, in one place. Only for OpenAI itself: another server that
 * speaks its API (the plant's own) is always asked the older way, whatever its model is called.
 *   newer        its limit is max_completion_tokens, which counts the thinking too, and its
 *                instructions are a developer message; the older models take max_tokens and system
 *   temperature  whether it takes one: a model that thinks first refuses it
 *   effort       how much it thinks before it answers
 *   room         tokens added to the limit for what is counted and never shown (OpenAI says to
 *                start with 25,000 for a model that thinks); only what is written is billed
 *   lookUps      whether it can use tools here. From GPT-5.4 on tools work in this API only
 *                with no thinking, and some models have them only in OpenAI's Responses API
 */
function whatItTakes(model) {
  const id = String(model).toLowerCase();
  if (/^(gpt-3|gpt-4|chatgpt-4)/.test(id)) return THE_OLDER_WAY;
  const lookUps = !/^gpt-6(-astra|\.\d)/.test(id);
  // These can answer without thinking first, and then a small limit is safe
  if (/^gpt-(5\.[2456]|6-(sol|luna)|6\.1-terra)\b/.test(id) && !/-(pro|codex)\b/.test(id)) {
    return { newer: true, temperature: true, effort: 'none', room: 100, lookUps };
  }
  return { newer: true, temperature: false, effort: 'low', room: 25000, lookUps };
}

class OpenAIProvider extends LLMProvider {
  /**
   * @param {string} [apiKey]
   * @param {Object} [options] - for a server that speaks the OpenAI API but is not OpenAI
   *   (services/llm/localAI.js): its address, the provider's name, and whether it is OpenAI
   *   itself (only OpenAI takes the per-user id and a chosen embedding size)
   */
  constructor(apiKey, { baseURL, name = 'openai', timeoutMs } = {}) {
    super(name);
    this.isOpenAI = !baseURL;
    this.client = new OpenAI({
      apiKey: apiKey || process.env.OPENAI_API_KEY,
      ...(baseURL ? { baseURL } : {}),
      // The client's own default is ten minutes and two more tries. For a server on the
      // plant's network that is half an hour of a person waiting on a model that is stuck:
      // one try, with a deadline (services/llm/localAI.js).
      ...(timeoutMs ? { timeout: timeoutMs, maxRetries: 0 } : {})
    });
  }

  /**
   * The request for a call, streamed or not, with only what the model takes (whatItTakes).
   */
  _buildRequest({ model, messages, temperature = 0.7, maxTokens = 1500, tools, toolChoice, responseFormat, userId }) {
    const takes = this.isOpenAI ? whatItTakes(model) : THE_OLDER_WAY;
    const request = { model, messages: this._transformMessages(messages, takes.newer ? 'developer' : 'system') };

    if (takes.newer) {
      request.max_completion_tokens = maxTokens + takes.room;
      request.reasoning_effort = takes.effort;
    } else {
      request.max_tokens = maxTokens;
    }
    if (takes.temperature) request.temperature = temperature;

    // 'none' asks for an answer from what was already found. The tools are then left out:
    // a plant's own server may offer them again whatever the choice says.
    if (tools?.length && toolChoice !== 'none') {
      request.tools = tools;
      if (toolChoice) request.tool_choice = toolChoice;
    }

    if (responseFormat) request.response_format = responseFormat;
    if (userId && this.isOpenAI) request.user = userId.toString();
    return request;
  }

  /**
   * Send a chat completion request to OpenAI.
   * Tool schemas are already in OpenAI format (universal schema), so no transformation needed.
   */
  async chat(params) {
    const { model } = params;
    const startTime = Date.now();

    try {
      const completion = await this.client.chat.completions.create(this._buildRequest(params));
      const choice = completion.choices[0];
      const message = choice.message;

      // Normalize tool calls
      const toolCalls = (message.tool_calls || []).map(tc => ({
        id: tc.id,
        name: tc.function.name,
        arguments: typeof tc.function.arguments === 'string'
          ? JSON.parse(tc.function.arguments)
          : tc.function.arguments
      }));

      // Map finish reason
      let finishReason = 'stop';
      if (choice.finish_reason === 'tool_calls') finishReason = 'tool_calls';
      else if (choice.finish_reason === 'length') finishReason = 'max_tokens';

      return new LLMResponse({
        content: message.content || '',
        toolCalls,
        usage: {
          promptTokens: completion.usage?.prompt_tokens || 0,
          completionTokens: completion.usage?.completion_tokens || 0,
          totalTokens: completion.usage?.total_tokens || 0
        },
        model: completion.model || model,
        provider: 'openai',
        finishReason,
        rawResponse: completion
      });
    } catch (error) {
      logger.error('OpenAI chat error', {
        model,
        error: error.message,
        status: error.status,
        durationMs: Date.now() - startTime
      });
      throw error;
    }
  }

  /**
   * Streaming chat completion via OpenAI SDK.
   * Yields token chunks and a final done chunk with usage.
   */
  async *chatStream(params) {
    const { model } = params;
    const startTime = Date.now();

    try {
      // No tools in streaming calls — streaming is only used for the final text response
      const stream = await this.client.chat.completions.create({
        ...this._buildRequest({ ...params, tools: undefined, responseFormat: undefined }),
        stream: true,
        stream_options: { include_usage: true }
      });

      let fullContent = '';
      let usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta;
        if (delta?.content) {
          fullContent += delta.content;
          yield { type: 'token', content: delta.content };
        }
        // Final chunk includes usage stats
        if (chunk.usage) {
          usage = {
            promptTokens: chunk.usage.prompt_tokens || 0,
            completionTokens: chunk.usage.completion_tokens || 0,
            totalTokens: chunk.usage.total_tokens || 0
          };
        }
      }

      yield {
        type: 'done',
        content: fullContent,
        usage,
        model,
        provider: 'openai'
      };
    } catch (error) {
      logger.error('OpenAI chatStream error', {
        model,
        error: error.message,
        durationMs: Date.now() - startTime
      });
      throw error;
    }
  }

  /**
   * Generate embedding for a single text.
   */
  async embed(text, options = {}) {
    const {
      model = 'text-embedding-3-small',
      dimensions = 1536
    } = options;

    try {
      const response = await this.client.embeddings.create({
        model,
        input: text,
        // Other servers return their model's own size and may refuse the parameter. They are
        // asked for plain numbers: the client otherwise asks for base64 and misreads a
        // server that answers with numbers anyway.
        ...(this.isOpenAI ? { dimensions } : { encoding_format: 'float' })
      });

      return response.data[0].embedding;
    } catch (error) {
      logger.error('OpenAI embedding error', { model, error: error.message });
      throw error;
    }
  }

  /**
   * Generate embeddings for multiple texts in batch.
   */
  async embedBatch(texts, options = {}) {
    const {
      model = 'text-embedding-3-small',
      dimensions = 1536
    } = options;

    try {
      const response = await this.client.embeddings.create({
        model,
        input: texts,
        ...(this.isOpenAI ? { dimensions } : { encoding_format: 'float' })
      });

      // Sort by index to ensure order matches input
      return response.data
        .sort((a, b) => a.index - b.index)
        .map(d => d.embedding);
    } catch (error) {
      logger.error('OpenAI batch embedding error', { model, count: texts.length, error: error.message });
      throw error;
    }
  }

  /**
   * Tools are already in OpenAI format — no transformation needed.
   */
  transformTools(tools) {
    return tools;
  }

  /**
   * Transform normalized message format back to OpenAI API format.
   * Converts assistant messages with camelCase `toolCalls` to OpenAI's
   * snake_case `tool_calls` with nested function objects and stringified arguments.
   * @param {Array} messages
   * @param {string} [instructionsRole] - what the model calls the instructions: 'system' or 'developer'
   */
  _transformMessages(messages, instructionsRole = 'system') {
    return messages.map(msg => {
      if (msg.role === 'system') return { ...msg, role: instructionsRole };

      // Assistant messages with normalized toolCalls → OpenAI tool_calls format
      if (msg.role === 'assistant' && msg.toolCalls?.length) {
        const transformed = {
          role: 'assistant',
          content: msg.content || null
        };
        transformed.tool_calls = msg.toolCalls.map(tc => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: typeof tc.arguments === 'string'
              ? tc.arguments
              : JSON.stringify(tc.arguments)
          }
        }));
        return transformed;
      }

      // All other messages (user, tool) pass through as-is.
      // OpenAI API natively accepts array content blocks for vision:
      // { role: 'user', content: [{ type: 'text', text: '...' }, { type: 'image_url', image_url: { url: '...' } }] }
      return msg;
    });
  }
}

module.exports = OpenAIProvider;
module.exports.whatItTakes = whatItTakes;
