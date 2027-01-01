// services/agents/AgentResult.js
// Normalized output from any agent execution.

class AgentResult {
  /**
   * @param {Object} params
   * @param {string} params.agentId - Agent that produced this result
   * @param {string} params.content - Text response from the agent
   * @param {Array}  [params.toolResults] - Tool call results for client display
   * @param {Array}  [params.proposals] - Proposed actions (PM tasks, issue updates, etc.)
   * @param {string} params.model - Model used for the agent call
   * @param {Object} [params.usage] - Token usage { promptTokens, completionTokens, totalTokens }
   * @param {number} [params.durationMs] - Execution time in milliseconds
   */
  constructor({ agentId, content, toolResults = [], proposals = [], model, usage = {}, durationMs = 0 }) {
    this.agentId = agentId;
    this.content = content;
    this.toolResults = toolResults;
    this.proposals = proposals;
    this.model = model;
    this.usage = usage;
    this.durationMs = durationMs;
  }

  get totalTokens() {
    return this.usage.totalTokens || 0;
  }

  get summary() {
    return this.content?.slice(0, 150) || '';
  }
}

module.exports = AgentResult;
