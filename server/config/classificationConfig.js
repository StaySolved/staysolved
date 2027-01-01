// server/config/classificationConfig.js
// The labels a record can carry (security and records): how sensitive it is. A label marks a
// record; it blocks nothing.

// Classification levels ordered by sensitivity (low → high)
const CLASSIFICATION_LEVELS = ['public', 'internal', 'confidential', 'strictly_confidential'];

module.exports = {
  CLASSIFICATION_LEVELS,

  // Default classification for new entities when not explicitly set
  DEFAULT_CLASSIFICATION: process.env.DEFAULT_CLASSIFICATION || 'internal',

  // Entity types that support classification (used by dataClassification routes)
  CLASSIFIABLE_ENTITIES: ['Product', 'Tooling', 'AssetDocument', 'SetupSheet', 'Asset', 'PLCSignal']
};
