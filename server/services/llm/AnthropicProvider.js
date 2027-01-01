// services/llm/AnthropicProvider.js - Anthropic Claude LLM provider implementation

const Anthropic = require('@anthropic-ai/sdk');
const LLMProvider = require('./LLMProvider');
const LLMResponse = require('./LLMResponse');
const { logger } = require('../../utils/errorHandler');
const { isQuickJob } = require('./modelConfig');

// Tokens added to a call's limit, by how much the model is asked to think. Thinking can't be
// switched off on every model and it counts toward the limit: a title asked for in 30 tokens
// would come back empty. Only what the model writes is billed. Anthropic says to add about
// 16,000 for work with tools. Without streaming its SDK refuses a limit over 21,333 in all.
const THINKING_ROOM = { low: 2000, medium: 16000 };

/**
 * What a Claude model takes, in one place. Up to Claude 4.6: a temperature, and no thinking
 * unless the caller asks for it. From 4.7 on the API refuses any temperature, and how much
 * the model thinks is said with an effort.
 */
function whatItTakes(model, tools) {
  if (/^claude-(\d|(opus|sonnet|haiku)-4(-[0-6])?(-\d{8})?$)/.test(model)) return { temperature: true, effort: null, room: 0 };
  const effort = isQuickJob(model, tools) ? 'low' : 'medium';
  return { temperature: false, effort, room: THINKING_ROOM[effort] };
}

class AnthropicProvider extends LLMProvider {
  constructor(apiKey) {
    super('anthropic');
    this.client = new Anthropic({
      apiKey: apiKey || process.env.ANTHROPIC_API_KEY
    });
  }

  /**
   * The request for a call, streamed or not, with only what the model takes (whatItTakes).
   */
  _buildRequest({ model, messages, temperature = 0.7, maxTokens = 1500, tools, toolChoice, responseFormat, thinking, userId }) {
    const takes = whatItTakes(model, tools);
    // Extract system message and transform remaining messages
    const { systemPrompt, anthropicMessages } = this._transformMessages(messages);

    const request = { model, messages: anthropicMessages, max_tokens: maxTokens + takes.room };

    if (takes.effort) {
      request.output_config = { effort: takes.effort };
    } else if (thinking?.type === 'enabled') {
      request.thinking = thinking;
      request.temperature = 1;  // Required by Anthropic for extended thinking
    } else {
      request.temperature = temperature;
    }

    // Anthropic doesn't have OpenAI-style response_format — enforce via system prompt
    let finalSystemPrompt = systemPrompt;
    if (responseFormat?.type === 'json_object') {
      const jsonInstruction = 'You MUST respond with valid JSON only. No markdown, no code fences, no explanation — just the raw JSON object.';
      finalSystemPrompt = finalSystemPrompt
        ? `${finalSystemPrompt}\n\n${jsonInstruction}`
        : jsonInstruction;
    }
    if (finalSystemPrompt) request.system = finalSystemPrompt;

    if (tools?.length) {
      request.tools = this.transformTools(tools);
      if (toolChoice) request.tool_choice = this._mapToolChoice(toolChoice);
    }

    if (userId) request.metadata = { user_id: userId.toString() };
    return request;
  }

  /**
   * Send a chat completion request to Anthropic.
   * Handles format differences:
   * - Anthropic uses top-level `system` param instead of system message in array
   * - Tool results use {role:'user', content:[{type:'tool_result',...}]} instead of {role:'tool'}
   * - Tool calls come as content blocks with type:'tool_use' instead of message.tool_calls
   */
  async chat(params) {
    const { model } = params;
    const startTime = Date.now();

    try {
      const response = await this.client.messages.create(this._buildRequest(params));

      // Extract text content, thinking blocks, and tool use blocks
      const textContent = response.content
        .filter(block => block.type === 'text')
        .map(block => block.text)
        .join('');

      const thinkingContent = response.content
        .filter(block => block.type === 'thinking')
        .map(block => block.thinking)
        .join('\n');

      const toolCalls = response.content
        .filter(block => block.type === 'tool_use')
        .map(block => ({
          id: block.id,
          name: block.name,
          arguments: block.input
        }));

      // Map stop reason
      let finishReason = 'stop';
      if (response.stop_reason === 'tool_use') finishReason = 'tool_calls';
      else if (response.stop_reason === 'max_tokens') finishReason = 'max_tokens';

      // Account for thinking tokens in usage if present
      const inputTokens = response.usage?.input_tokens || 0;
      const outputTokens = response.usage?.output_tokens || 0;

      return new LLMResponse({
        content: textContent,
        toolCalls,
        thinking: thinkingContent || undefined,
        // A model that thinks gets its turn back whole in a tool loop: its thinking is checked
        // against what it wrote, and a part left out is refused
        turn: whatItTakes(model).effort ? response.content : undefined,
        usage: {
          promptTokens: inputTokens,
          completionTokens: outputTokens,
          totalTokens: inputTokens + outputTokens
        },
        model: response.model || model,
        provider: 'anthropic',
        finishReason,
        rawResponse: response
      });
    } catch (error) {
      logger.error('Anthropic chat error', {
        model,
        error: error.message,
        status: error.status,
        durationMs: Date.now() - startTime
      });
      throw error;
    }
  }

  /**
   * Streaming chat completion via Anthropic SDK.
   * Yields token chunks and a final done chunk with usage.
   */
  async *chatStream(params) {
    const { model } = params;
    const startTime = Date.now();

    try {
      const stream = this.client.messages.stream(this._buildRequest(params));

      let fullContent = '';
      let usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

      for await (const event of stream) {
        if (event.type === 'message_start' && event.message?.usage) {
          usage.promptTokens = event.message.usage.input_tokens || 0;
        }
        // Thinking block deltas — emit as 'thinking' type so callers can distinguish
        if (event.type === 'content_block_delta' && event.delta?.type === 'thinking_delta') {
          yield { type: 'thinking', content: event.delta.thinking };
        }
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
          fullContent += event.delta.text;
          yield { type: 'token', content: event.delta.text };
        }
        if (event.type === 'message_delta' && event.usage) {
          usage.completionTokens = event.usage.output_tokens || 0;
        }
      }

      usage.totalTokens = usage.promptTokens + usage.completionTokens;

      yield {
        type: 'done',
        content: fullContent,
        usage,
        model,
        provider: 'anthropic'
      };
    } catch (error) {
      logger.error('Anthropic chatStream error', {
        model,
        error: error.message,
        durationMs: Date.now() - startTime
      });
      throw error;
    }
  }

  /**
   * Anthropic doesn't have an embeddings API.
   * Embeddings are handled by OpenAI provider via the LLMRouter.
   */
  async embed() {
    throw new Error('Anthropic does not support embeddings. Use OpenAI provider for embeddings.');
  }

  async embedBatch() {
    throw new Error('Anthropic does not support embeddings. Use OpenAI provider for embeddings.');
  }

  /**
   * Transform OpenAI-format tool schemas to Anthropic format.
   * OpenAI: { type: 'function', function: { name, description, parameters } }
   * Anthropic: { name, description, input_schema }
   */
  transformTools(tools) {
    if (!tools?.length) return [];

    return tools.map(tool => {
      // Handle both wrapped {type:'function', function:{...}} and direct schema format
      const fn = tool.function || tool;
      return {
        name: fn.name,
        description: fn.description,
        input_schema: fn.parameters || { type: 'object', properties: {} }
      };
    });
  }

  /**
   * Transform messages array:
   * - Extract system messages to top-level system param
   * - Convert {role:'tool', tool_call_id, content} to Anthropic's tool_result format
   * - Merge consecutive same-role messages (Anthropic requirement)
   * - Handle assistant messages with tool calls
   */
  _transformMessages(messages) {
    let systemPrompt = null;
    const transformed = [];

    for (const msg of messages) {
      if (msg.role === 'system') {
        // Anthropic uses top-level system param
        systemPrompt = systemPrompt
          ? `${systemPrompt}\n\n${msg.content}`
          : msg.content;
        continue;
      }

      if (msg.role === 'tool') {
        // Convert OpenAI tool result to Anthropic format
        // Anthropic expects tool results as user messages with tool_result content blocks
        const toolResultBlock = {
          type: 'tool_result',
          tool_use_id: msg.tool_call_id,
          content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content)
        };

        // If previous message is already a user with tool_result blocks, merge
        const prev = transformed[transformed.length - 1];
        if (prev && prev.role === 'user' && Array.isArray(prev.content) &&
            prev.content.some(c => c.type === 'tool_result')) {
          prev.content.push(toolResultBlock);
        } else {
          transformed.push({
            role: 'user',
            content: [toolResultBlock]
          });
        }
        continue;
      }

      if (msg.role === 'assistant' && msg.toolCalls?.length) {
        if (msg.turn?.provider === this.providerName) {
          transformed.push({ role: 'assistant', content: msg.turn.content });
          continue;
        }
        // Convert assistant message with tool calls to Anthropic format
        const content = [];
        if (msg.content) {
          content.push({ type: 'text', text: msg.content });
        }
        for (const tc of msg.toolCalls) {
          content.push({
            type: 'tool_use',
            id: tc.id,
            name: tc.name,
            input: tc.arguments
          });
        }
        transformed.push({ role: 'assistant', content });
        continue;
      }

      // Handle multimodal content (array of content blocks) for vision
      if (Array.isArray(msg.content)) {
        const contentBlocks = msg.content.map(block => {
          if (block.type === 'text') return { type: 'text', text: block.text };
          if (block.type === 'image_url') {
            const url = block.image_url?.url || '';
            // Base64 data URL
            if (url.startsWith('data:')) {
              const commaIdx = url.indexOf(',');
              if (commaIdx === -1) return { type: 'text', text: '[invalid image]' };
              const meta = url.slice(0, commaIdx);
              const data = url.slice(commaIdx + 1);
              const mimeMatch = meta.match(/data:(image\/[^;]+)/);
              const mediaType = mimeMatch ? mimeMatch[1] : 'image/png';
              return { type: 'image', source: { type: 'base64', media_type: mediaType, data } };
            }
            // HTTP URL
            if (url.startsWith('http://') || url.startsWith('https://')) {
              return { type: 'image', source: { type: 'url', url } };
            }
            return { type: 'text', text: '[unsupported image format]' };
          }
          return { type: 'text', text: JSON.stringify(block) };
        });
        transformed.push({ role: msg.role, content: contentBlocks });
        continue;
      }

      // Regular user or assistant message
      // Merge consecutive same-role messages (Anthropic requires alternating roles)
      const prev = transformed[transformed.length - 1];
      if (prev && prev.role === msg.role && typeof prev.content === 'string' && typeof msg.content === 'string') {
        prev.content += '\n\n' + msg.content;
      } else {
        transformed.push({
          role: msg.role,
          content: msg.content
        });
      }
    }

    return { systemPrompt, anthropicMessages: transformed };
  }

  /**
   * Map universal tool_choice to Anthropic format.
   */
  _mapToolChoice(choice) {
    if (choice === 'auto') return { type: 'auto' };
    if (choice === 'none') return { type: 'none' };
    if (choice === 'required') return { type: 'any' };
    // Specific tool name
    return { type: 'tool', name: choice };
  }
}

module.exports = AnthropicProvider;
