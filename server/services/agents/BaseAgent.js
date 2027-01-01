// services/agents/BaseAgent.js
// Abstract base class for all Merlin specialist agents.
// Provides the tool-calling loop and standardized execution flow.

const AgentResult = require('./AgentResult');

class BaseAgent {
  /**
   * @param {Object} config
   * @param {string} config.id - Unique agent identifier (e.g. 'data_agent')
   * @param {string} config.name - Human-readable name
   * @param {string} config.description - What this agent does (used in orchestrator prompt)
   * @param {string} config.defaultModel - Default LLM model to use
   * @param {string[]} [config.availableToolNames] - Tool names this agent can use (empty = no tools)
   * @param {number} [config.maxToolIterations] - Max tool-call loops (default 3)
   */
  constructor({ id, name, description, defaultModel, availableToolNames = [], maxToolIterations = 3 }) {
    if (new.target === BaseAgent) {
      throw new Error('BaseAgent is abstract — extend it');
    }
    this.id = id;
    this.name = name;
    this.description = description;
    this.defaultModel = defaultModel;
    this.availableToolNames = availableToolNames;
    this.maxToolIterations = maxToolIterations;

    // LLMRouter loaded lazily to avoid circular dependency
    this._llmRouter = null;
  }

  _getRouter() {
    if (!this._llmRouter) {
      this._llmRouter = require('../llm').llmRouter;
    }
    return this._llmRouter;
  }

  /**
   * Build the system prompt for this agent.
   * Each specialist agent MUST override this.
   * @param {Object} context - Execution context (user, data, instructions, etc.)
   * @returns {string} System prompt
   */
  buildSystemPrompt(_context) {
    throw new Error(`${this.id}: buildSystemPrompt() must be implemented`);
  }

  /**
   * Execute the agent with an optional tool-calling loop.
   *
   * @param {Object} params
   * @param {string} params.userMessage - The user's message
   * @param {Object} params.context - Context data (user info, previous results, etc.)
   * @param {string[]} [params.userPermissions] - User's permission keys (for tool filtering)
   * @param {string} [params.instructions] - Orchestrator instructions for this agent
   * @returns {AgentResult}
   */
  async execute({ userMessage, context = {}, userPermissions = [], instructions = '' }) {
    const startTime = Date.now();
    const router = this._getRouter();

    // Build system prompt (may be async for agents that load knowledge from DB)
    let systemPrompt = await this.buildSystemPrompt(context);

    // Inject current date/time so agents can reason about relative dates
    const now = new Date();
    systemPrompt += `\n\nCURRENT DATE/TIME: ${now.toISOString()} (${now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })})`;

    // Scope boundary — prevent off-topic answers
    systemPrompt += `\n\nSCOPE: You are strictly a manufacturing facility assistant. If the user asks a question unrelated to the facility, its equipment, operations, safety, quality, maintenance, or production, politely decline and redirect them to ask facility-related questions. NEVER answer general knowledge questions, trivia, or topics outside the facility domain.`;

    // Universal anti-hallucination guardrail (applies to ALL agents)
    systemPrompt += `\n\nABSOLUTE RULES (apply to ALL responses):
- NEVER fabricate, invent, or estimate values not present in your data sources.
- NEVER claim you lack capabilities you actually have.
- If you cannot find the answer, say so clearly and explain what you searched.
- NEVER tell the user to "check the manual" or "refer to documentation" — if you have search capabilities, use them exhaustively before responding.`;

    if (instructions) {
      systemPrompt += `\n\nORCHESTRATOR INSTRUCTIONS:\n${instructions}`;
    }

    // Filter tools: intersection of agent's allowed tools and user's permissions
    let tools = [];
    if (this.availableToolNames.length > 0) {
      const merlinTools = require('../merlinTools');
      const allUserTools = merlinTools.getAvailableTools(userPermissions);
      tools = allUserTools.filter(t =>
        this.availableToolNames.includes(t.function.name)
      );
    }

    const messages = [
      { role: 'system', content: systemPrompt }
    ];

    // Inject conversation history so agents see prior messages
    if (context.conversationHistory?.length > 0) {
      for (const msg of context.conversationHistory) {
        messages.push({ role: msg.role, content: msg.content });
      }
    }

    messages.push({ role: 'user', content: userMessage });

    // If agent has no tools, single LLM call
    if (tools.length === 0) {
      const llmResponse = await router.chat({
        model: this.defaultModel,
        messages,
        temperature: 0.4,
        maxTokens: 1500,
        purpose: 'chat'
      });

      return new AgentResult({
        agentId: this.id,
        content: llmResponse.content?.trim() || '',
        model: this.defaultModel,
        usage: llmResponse.usage || {},
        durationMs: Date.now() - startTime
      });
    }

    // Tool-calling loop
    const merlinTools = require('../merlinTools');
    const toolResults = [];
    const proposals = [];
    let iterations = 0;
    let totalUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

    while (iterations < this.maxToolIterations) {
      iterations++;

      const llmParams = {
        model: this.defaultModel,
        messages,
        temperature: 0.3,
        maxTokens: 1500,
        tools,
        toolChoice: 'auto',
        purpose: 'chat'
      };

      const llmResponse = await router.chat(llmParams);
      this._accumulateUsage(totalUsage, llmResponse.usage);

      if (!llmResponse.hasToolCalls) {
        return new AgentResult({
          agentId: this.id,
          content: llmResponse.content?.trim() || '',
          toolResults,
          proposals,
          model: this.defaultModel,
          usage: totalUsage,
          durationMs: Date.now() - startTime
        });
      }

      // Process tool calls
      messages.push(llmResponse.toMessage());

      const toolCallPromises = llmResponse.toolCalls.map(async (toolCall) => {
        const execResult = await merlinTools.execute(toolCall.name, toolCall.arguments || {}, {
          userId: context.userId,
          permissions: userPermissions
        });

        if (execResult.type === 'proposal') {
          proposals.push(execResult.result);
        } else {
          toolResults.push({
            toolName: toolCall.name,
            args: toolCall.arguments,
            summary: merlinTools.summarizeToolResult(toolCall.name, execResult.result, toolCall.arguments),
            type: execResult.type
          });
        }

        return {
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(execResult.result)
        };
      });

      const toolMessages = await Promise.all(toolCallPromises);
      messages.push(...toolMessages);
    }

    // Hit max iterations — one final call with the tools switched off
    const finalResponse = await router.chat({
      model: this.defaultModel,
      messages,
      temperature: 0.3,
      maxTokens: 1500,
      tools,
      toolChoice: 'none',
      purpose: 'chat'
    });
    this._accumulateUsage(totalUsage, finalResponse.usage);

    return new AgentResult({
      agentId: this.id,
      content: finalResponse.content?.trim() || '',
      toolResults,
      proposals,
      model: this.defaultModel,
      usage: totalUsage,
      durationMs: Date.now() - startTime
    });
  }

  _accumulateUsage(total, usage) {
    if (!usage) return;
    total.promptTokens += usage.promptTokens || 0;
    total.completionTokens += usage.completionTokens || 0;
    total.totalTokens += usage.totalTokens || 0;
  }

  /**
   * Return agent manifest for orchestrator routing decisions.
   */
  toManifest() {
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      tools: this.availableToolNames
    };
  }
}

module.exports = BaseAgent;
