// services/llm/GeminiProvider.js - Google Gemini LLM provider implementation

const LLMProvider = require('./LLMProvider');
const LLMResponse = require('./LLMResponse');
const { logger } = require('../../utils/errorHandler');
const { isQuickJob } = require('./modelConfig');

// Tokens added to a call's limit, by how much the model is asked to think: the limit counts
// the thinking, which the lowest level does not rule out. Only what the model writes is billed,
// and a model cut off while it thinks is billed for an empty answer: Google says to lower the
// level, never the limit, which goes up to 65,536 in all.
const THINKING_ROOM = { MINIMAL: 4000, MEDIUM: 60000 };

/**
 * What a Gemini model takes, in one place. Gemini 1 and 2: a temperature, and no level of
 * thinking. From Gemini 3 on a temperature does nothing and is on its way to being refused,
 * and how much the model thinks is said with a level.
 */
function whatItTakes(model, tools) {
  if (/^gemini-[12]\./.test(model)) return { temperature: true, level: null, room: 0 };
  const level = isQuickJob(model, tools) ? 'MINIMAL' : 'MEDIUM';
  return { temperature: false, level, room: THINKING_ROOM[level] };
}

class GeminiProvider extends LLMProvider {
  constructor(apiKey) {
    super('google');
    this._apiKey = apiKey || process.env.GOOGLE_API_KEY;
    this._client = null;
    this._clientPromise = null;
  }

  /**
   * Lazy-init the Gemini client via dynamic import (ESM package in CJS project).
   * Returns a promise that resolves to the GoogleGenAI client instance.
   */
  async _getClient() {
    if (this._client) return this._client;
    if (this._clientPromise) return this._clientPromise;

    this._clientPromise = (async () => {
      const { GoogleGenAI } = await import('@google/genai');
      this._client = new GoogleGenAI({ apiKey: this._apiKey });
      return this._client;
    })();

    return this._clientPromise;
  }

  /**
   * The request for a call, with only what the model takes (whatItTakes).
   */
  _buildRequest({ model, messages, temperature = 0.7, maxTokens = 1500, tools, toolChoice, responseFormat }) {
    const takes = whatItTakes(model, tools);
    const { systemInstruction, contents } = this._transformMessages(messages);

    const config = { maxOutputTokens: maxTokens + takes.room };
    if (takes.temperature) config.temperature = temperature;
    if (takes.level) config.thinkingConfig = { thinkingLevel: takes.level };

    if (tools?.length) {
      config.tools = this.transformTools(tools);
    }

    // Gemini doesn't have direct toolChoice mapping but supports function calling modes
    if (toolChoice === 'required' || toolChoice === 'any') {
      config.toolConfig = { functionCallingConfig: { mode: 'ANY' } };
    } else if (toolChoice === 'none') {
      config.toolConfig = { functionCallingConfig: { mode: 'NONE' } };
    }

    // JSON mode
    if (responseFormat?.type === 'json_object') {
      config.responseMimeType = 'application/json';
    }

    if (systemInstruction) config.systemInstruction = systemInstruction;
    return { model, contents, config };
  }

  /**
   * Send a chat completion request to Google Gemini.
   * Supports multimodal content (text + images) for vision models.
   */
  async chat(params) {
    const { model } = params;
    const startTime = Date.now();

    try {
      const client = await this._getClient();
      const response = await client.models.generateContent(this._buildRequest(params));

      // The model's turn: its text, its tool calls, and the signatures of its thinking
      const turn = this._readTurn(response);
      const text = turn.filter(part => part.text && !part.thought).map(part => part.text).join('');
      const toolCalls = this._extractToolCalls(turn);

      // Usage metadata. Thinking is counted apart from the answer and billed with it.
      const usage = {
        promptTokens: response.usageMetadata?.promptTokenCount || 0,
        completionTokens: (response.usageMetadata?.candidatesTokenCount || 0) + (response.usageMetadata?.thoughtsTokenCount || 0),
        totalTokens: response.usageMetadata?.totalTokenCount || 0
      };

      // Map finish reason
      let finishReason = 'stop';
      if (toolCalls.length > 0) finishReason = 'tool_calls';
      const stopReason = response.candidates?.[0]?.finishReason;
      if (stopReason === 'MAX_TOKENS') finishReason = 'max_tokens';

      return new LLMResponse({
        content: text,
        toolCalls,
        turn,
        usage,
        model,
        provider: 'google',
        finishReason,
        rawResponse: response
      });
    } catch (error) {
      logger.error('Gemini chat error', {
        model,
        error: error.message,
        status: error.status,
        durationMs: Date.now() - startTime
      });
      throw error;
    }
  }

  /**
   * Transform normalized messages to Gemini format.
   * Handles:
   * - System messages → systemInstruction
   * - User/assistant messages → contents with role mapping
   * - Multimodal content blocks (text + images) → Gemini parts
   * - Tool calls and tool results → Gemini function calling format
   */
  _transformMessages(messages) {
    let systemInstruction = null;
    const contents = [];
    const callNames = new Map(); // tool call id -> the tool's name, which its result has to say

    for (const msg of messages) {
      // System messages become top-level systemInstruction
      if (msg.role === 'system') {
        systemInstruction = systemInstruction
          ? systemInstruction + '\n\n' + msg.content
          : msg.content;
        continue;
      }

      const role = msg.role === 'assistant' ? 'model' : 'user';

      // Handle tool result messages
      if (msg.role === 'tool') {
        const functionResponse = {
          id: msg.tool_call_id,
          name: callNames.get(msg.tool_call_id) || 'unknown',
          response: {
            result: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content)
          }
        };
        // The results of calls made together go back together, in one turn
        const last = contents[contents.length - 1];
        if (last?.parts[0]?.functionResponse) last.parts.push({ functionResponse });
        else contents.push({ role: 'user', parts: [{ functionResponse }] });
        continue;
      }

      // Handle assistant messages with tool calls
      if (msg.role === 'assistant' && msg.toolCalls?.length) {
        for (const tc of msg.toolCalls) callNames.set(tc.id, tc.name);
        // Gemini refuses its own call without the signature it came with, so its turn goes
        // back as it wrote it
        if (msg.turn?.provider === this.providerName) {
          contents.push({ role: 'model', parts: msg.turn.content });
          continue;
        }
        const parts = [];
        if (msg.content) {
          parts.push({ text: msg.content });
        }
        for (const tc of msg.toolCalls) {
          parts.push({
            functionCall: {
              id: tc.id,
              name: tc.name,
              args: tc.arguments || {}
            }
          });
        }
        contents.push({ role: 'model', parts });
        continue;
      }

      // Handle multimodal content (array of content blocks)
      if (Array.isArray(msg.content)) {
        const parts = msg.content.map(block => {
          if (block.type === 'text') {
            return { text: block.text };
          }
          if (block.type === 'image_url') {
            return this._transformImageBlock(block);
          }
          // Unknown block type — serialize as text
          return { text: JSON.stringify(block) };
        });
        contents.push({ role, parts });
        continue;
      }

      // Regular text message
      contents.push({
        role,
        parts: [{ text: msg.content || '' }]
      });
    }

    return { systemInstruction, contents };
  }

  /**
   * Transform an image_url content block to Gemini's image format.
   * Supports base64 data URLs and HTTP URLs.
   */
  _transformImageBlock(block) {
    const url = block.image_url?.url || '';

    // Base64 data URL: data:image/png;base64,AAAA...
    if (url.startsWith('data:')) {
      const commaIdx = url.indexOf(',');
      if (commaIdx === -1) return { text: '[invalid image data URL]' };

      const meta = url.slice(0, commaIdx);
      const data = url.slice(commaIdx + 1);
      const mimeMatch = meta.match(/data:(image\/[^;]+)/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';

      return {
        inlineData: { mimeType, data }
      };
    }

    // HTTP(S) URL — use fileData
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return {
        fileData: { fileUri: url, mimeType: 'image/png' }
      };
    }

    return { text: '[unsupported image URL format]' };
  }

  /**
   * The parts of Gemini's answer. A tool call that came without an id is given one, because
   * its result names the call it answers.
   */
  _readTurn(response) {
    return (response.candidates?.[0]?.content?.parts || []).map(part => (part.functionCall && !part.functionCall.id
      ? { ...part, functionCall: { ...part.functionCall, id: `gemini_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` } }
      : part));
  }

  /**
   * Extract tool calls from Gemini's turn.
   */
  _extractToolCalls(turn) {
    return turn
      .filter(p => p.functionCall)
      .map(p => ({
        id: p.functionCall.id,
        name: p.functionCall.name,
        arguments: p.functionCall.args || {}
      }));
  }

  /**
   * Transform OpenAI-format tool schemas to Gemini function declarations.
   */
  transformTools(tools) {
    if (!tools?.length) return [];

    return [{
      functionDeclarations: tools.map(tool => {
        const fn = tool.function || tool;
        return {
          name: fn.name,
          description: fn.description,
          // As JSON Schema: Gemini's own schema format can refuse an object whose fields are
          // not listed, and query_data's filters are one
          parametersJsonSchema: fn.parameters || { type: 'object', properties: {} }
        };
      })
    }];
  }

  /**
   * Gemini does not support embeddings through this provider.
   * Embeddings remain on OpenAI via LLMRouter.
   */
  async embed() {
    throw new Error('Gemini provider does not support embeddings. Use OpenAI provider for embeddings.');
  }

  async embedBatch() {
    throw new Error('Gemini provider does not support embeddings. Use OpenAI provider for embeddings.');
  }
}

module.exports = GeminiProvider;
