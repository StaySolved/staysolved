// services/agents/CognitiveAgent.js
// The "mind" of Merlin — a single reasoning agent that replaces the
// multi-agent pipeline with genuine cognitive behavior.
//
// Instead of: classify intent → pre-fetch → route to specialists → synthesize
// This agent: thinks → reasons → selectively uses tools → responds naturally
//
// It has access to ALL tools, deep domain knowledge baked into its identity,
// and adaptive reasoning instructions that shape HOW it thinks.

const BaseAgent = require('./BaseAgent');
const AgentResult = require('./AgentResult');
const { MODEL_ASSIGNMENTS } = require('../llm/modelConfig');
const { buildCognitivePrompt } = require('../../config/cognitiveIdentity');
const { logger } = require('../../utils/errorHandler');

// All available tool names — this agent can use everything
const ALL_TOOL_NAMES = [
  'query_data',
  'get_line_context',
  'get_line_parameters',
  'get_diagnostic_tree',
  'search_everything',
  'get_statistics',
  'query_work_notes',
  'view_document_page',
  'remember_insight',
  'recall_memories',
  'observe_user',
  'propose_pm_task',
  'propose_issue_update',
  'flag_recurring_pattern',
  'propose_safety_action',
  'propose_training_assignment'
];

class CognitiveAgent extends BaseAgent {
  constructor() {
    super({
      id: 'cognitive_agent',
      name: 'Cognitive Agent',
      description: 'Single reasoning agent with full tool access and domain expertise. Thinks before acting, uses tools selectively, responds naturally.',
      defaultModel: MODEL_ASSIGNMENTS.cognitive,
      availableToolNames: ALL_TOOL_NAMES,
      maxToolIterations: 6  // More iterations — this agent does its own investigation
    });
  }

  /**
   * Build the system prompt using the cognitive identity framework.
   * Unlike specialist agents, this prompt contains the full "mind" of Merlin.
   */
  async buildSystemPrompt(context) {
    return buildCognitivePrompt(context);
  }

  /**
   * Override execute to support extended thinking and higher token limits.
   * The cognitive agent needs more room to reason and respond.
   */
  async execute({ userMessage, context = {}, userPermissions = [], instructions = '' }) {
    const startTime = Date.now();
    const router = this._getRouter();

    // Build the cognitive system prompt
    let systemPrompt = await this.buildSystemPrompt(context);

    // No need to inject scope/guardrails separately — they're in the cognitive identity

    if (instructions) {
      systemPrompt += `\n\nADDITIONAL INSTRUCTIONS:\n${instructions}`;
    }

    // Filter tools by user permissions (same as BaseAgent)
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

    // Inject conversation history
    if (context.conversationHistory?.length > 0) {
      for (const msg of context.conversationHistory) {
        messages.push({ role: msg.role, content: msg.content });
      }
    }

    messages.push({ role: 'user', content: userMessage });

    // Tool-calling loop with extended thinking support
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
        temperature: 0.4,    // Slightly higher than data agents — allows more natural reasoning
        maxTokens: 4096,      // Cognitive agent needs more room for thorough responses
        purpose: 'cognitive_chat'
      };

      // Add tools if available (omit on final forced iteration)
      if (tools.length > 0 && iterations <= this.maxToolIterations) {
        llmParams.tools = tools;
        llmParams.toolChoice = 'auto';
      }

      // Enable extended thinking for Anthropic models (first iteration). The newer ones think
      // by themselves, and AnthropicProvider leaves this out for them.
      if (iterations === 1 && this._isAnthropicModel()) {
        llmParams.thinking = {
          type: 'enabled',
          budget_tokens: 2048
        };
      }

      const llmResponse = await router.chat(llmParams);
      this._accumulateUsage(totalUsage, llmResponse.usage);

      // No tool calls — we have our final response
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
        try {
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
        } catch (toolError) {
          logger.error('CognitiveAgent tool execution error', {
            tool: toolCall.name,
            error: toolError.message
          });
          return {
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify({ error: `Tool "${toolCall.name}" failed: ${toolError.message}` })
          };
        }
      });

      const toolMessages = await Promise.all(toolCallPromises);
      messages.push(...toolMessages);
    }

    // Hit max iterations — one final call with the tools switched off to force a response
    logger.warn('CognitiveAgent hit max tool iterations', {
      iterations: this.maxToolIterations,
      toolResults: toolResults.length
    });

    const finalResponse = await router.chat({
      model: this.defaultModel,
      messages,
      temperature: 0.4,
      maxTokens: 4096,
      tools,
      toolChoice: 'none',
      purpose: 'cognitive_chat'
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

  /**
   * Check if the current model is an Anthropic model (for extended thinking).
   */
  _isAnthropicModel() {
    return this.defaultModel?.startsWith('claude-');
  }
}

module.exports = CognitiveAgent;
