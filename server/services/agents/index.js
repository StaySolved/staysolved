// services/agents/index.js
// Cognitive agent singleton — the primary Merlin reasoning engine.

const CognitiveAgent = require('./CognitiveAgent');
const { logger } = require('../../utils/errorHandler');

// Eagerly create the cognitive agent singleton
const cognitiveAgent = new CognitiveAgent();
logger.info('Cognitive agent initialized (Merlin)');

/**
 * Get the cognitive agent singleton.
 */
function getCognitiveAgent() {
  return cognitiveAgent;
}

module.exports = {
  getCognitiveAgent
};
