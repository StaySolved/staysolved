// server/config/aiChatConstants.js

/**
 * AI Chat Constants - Server Only
 * UI-only constants (QUICK_SUGGESTIONS, WELCOME_MESSAGE, UI_TEXT, INSIGHT_TYPES,
 * ALERT_SEVERITY, REFRESH_INSIGHTS_INTENTS) live in client/src/utils/aiChatConstants.js
 */

// The quick chat below takes the light model. With no OpenAI key the router puts the same kind
// of model of another provider in its place.
const { FALLBACK_MODELS } = require('../services/llm/modelConfig');
const LIGHT_MODEL = FALLBACK_MODELS.openai.light;

// AI Model Configuration
const AI_MODEL_CONFIG = {
  MODEL: LIGHT_MODEL,
  TEMPERATURE: 0.7,
  MAX_TOKENS: 1500,
  ANALYSIS_TEMPERATURE: 0.3,
  ANALYSIS_MAX_TOKENS: 200,
  SCORING_MAX_TOKENS: 100
};

// Bot identity - used in AI system prompt
const BOT_CONFIG = {
  NAME: 'Merlin'
};

// Valid intent types for suggestions endpoint
const VALID_INTENTS = ['troubleshooting', 'performance', 'trending', 'status', 'recommendation'];

// Intent-based suggestions - used by the suggestions endpoint
const INTENT_SUGGESTIONS = {
  troubleshooting: [
    "What are the most common issues on Line 1?",
    "Show me successful resolutions for wrapper misfeeds",
    "Which root causes have the longest resolution times?",
    "What actions work best for material issues?"
  ],
  performance: [
    "Which machines had the most issues this week?",
    "Which shift takes longest to fix issues?",
    "Which problems come up most often?",
    "Compare first shift vs second shift performance"
  ],
  trending: [
    "What issues are becoming more frequent?",
    "Show me seasonal patterns in machine failures",
    "Which problems occur together?",
    "What's the trend for film breaks?"
  ],
  status: [
    "What's the current status of all machines?",
    "Which machines have open calls?",
    "Show me urgent unresolved issues",
    "Who's working on what right now?"
  ],
  recommendation: [
    "What preventive actions should we take?",
    "Which machines need priority attention?",
    "How can we reduce product jams?",
    "What training would help reduce errors?"
  ]
};

// Server-side error messages
const ERROR_MESSAGES = {
  VALIDATION_ERROR: 'Validation error',
  AI_SERVICE_UNAVAILABLE: 'AI service temporarily unavailable. Please try again later.',
  AI_MODEL_UNAVAILABLE: 'The chosen AI model is no longer available. An administrator can pick another one in the AI settings.',
  FAILED_TO_GENERATE: 'Failed to generate AI response',
  FAILED_INSIGHTS: 'Failed to generate insights',
  INVALID_INTENT: 'Invalid intent type'
};

// Threshold values for insights and alerts (server-side logic)
const THRESHOLDS = {
  URGENT_OPEN_ISSUES: 10,
  HIGH_ACTIVE_ISSUES: 20,
  PAUSED_ISSUES_WARNING: 5,
  LINE_ISSUE_COUNT: 3
};

// API Health status
const HEALTH_STATUS = {
  OPERATIONAL: 'operational',
  DEGRADED: 'degraded',
  DOWN: 'down'
};

// Feature flags for health endpoint
const FEATURES = {
  CHAT: true,
  INSIGHTS: true,
  SUGGESTIONS: true,
  ANALYSIS: false,
  RESOLUTION_SUGGESTIONS: true,
  CONVERSATION_PERSISTENCE: true,   // Server-side conversation history
  PIPELINE_V2: true,                 // Tiered trust pipeline (risk-driven retrieval + verification)
};

// Resolution suggestion configuration (guided ticket closure)
const RESOLUTION_SUGGESTION_CONFIG = {
  TEMPERATURE: 0.3,
  MAX_TOKENS: 500
};

// Issue analysis configuration (auto-triggered on issue create/update)
const ISSUE_ANALYSIS_CONFIG = {
  TEMPERATURE: 0.3,
  MAX_TOKENS: 500
};

// Embedding & vector search configuration
// With the plant's own AI server (services/llm/localAI.js) the embedding model is the one
// it names, and AI_EMBEDDING_DIMENSIONS gives that model's vector size (768 for
// nomic-embed-text, 1024 for mxbai-embed-large). The Atlas vector indexes are created with
// this size (scripts/createVectorIndex.js), so changing it means creating them again.
const { localAIConfig, embeddingDimensions } = require('../services/llm/localAI');
const localEmbeddingModel = localAIConfig()?.embedding;

const EMBEDDING_CONFIG = {
  MODEL: localAIConfig() ? localEmbeddingModel : 'text-embedding-3-small',    // OpenAI: $0.02/M tokens, 1536 dims
  DIMENSIONS: embeddingDimensions(),
  INDEX_NAME: 'issue_vector_index',    // Atlas Search index name
  SEARCH_TOP_K: 10,                    // Default results per query
  CANDIDATE_MULTIPLIER: 10,            // numCandidates = topK * this
  MAX_TEXT_LENGTH: 2000,               // Max chars per embedding input
  BATCH_SIZE: 100                      // Issues per batch during backfill
};

// Knowledge base configuration (asset documents → chunks → vector search)
const KNOWLEDGE_CONFIG = {
  INDEX_NAME: 'knowledge_vector_index',
  CHUNK_SIZE: 800,
  CHUNK_OVERLAP: 200,
  MAX_CHUNKS_PER_DOCUMENT: 10000,          // Safety limit — no functional cap
  SEARCH_TOP_K: 8,
  CANDIDATE_MULTIPLIER: EMBEDDING_CONFIG.CANDIDATE_MULTIPLIER,
  MIN_SIMILARITY_SCORE: 0.55,              // Discard chunks below this cosine similarity
  MAX_SEARCH_QUERIES: 3,                   // Max reformulated queries per document search
  CHUNK_DISPLAY_LENGTH: 1200,              // Max chars of chunk content shown to LLM
  BATCH_DELAY_MS: 300,                     // Delay between embedding batches (rate limiting)
  ALLOWED_MIME_TYPES: [
    'application/pdf',
    'text/plain',
    'text/markdown'
  ],
  MAX_DOCUMENT_SIZE: 50 * 1024 * 1024,    // 50MB for large manuals
  MAX_DOCUMENTS_PER_ASSET: 10,
  MAX_KNOWLEDGE_DOCUMENTS: 20,            // Max general knowledge docs (not tied to assets)
  CLOUDINARY_FOLDER: 'staysolved-asset-documents',
  // Page classification thresholds
  MIN_TEXT_FOR_TEXT_PAGE: 200,              // Chars — below this, page may be diagram
  MIN_TEXT_FOR_OCR_FALLBACK: 50,           // Chars — below this, trigger OCR
  OCR_MAX_PAGES: 50,                       // OCR takes seconds a page: read at most this many per document
  MAX_DIAGRAM_TEXT: 100,                   // Chars — above this, page is not pure diagram

  // ── Document-level cascade retrieval ──
  DOCUMENT_EXPANSION_TOP_N: 2,             // Expand top N winning documents
  DOCUMENT_EXPANSION_MAX_CHUNKS: 30,       // Max chunks to include from an expanded document
  DOCUMENT_EXPANSION_MIN_SCORE: 0.40,      // Min document confidence score to qualify for expansion
  DOCUMENT_SCORE_MIN_CHUNKS: 1,            // Min matched chunks for a document to qualify
  MAX_TOTAL_CHUNKS_AFTER_EXPANSION: 40,    // Hard cap on total chunks sent to LLM

  // ── Retrieval confidence thresholds ──
  CONFIDENCE_HIGH_MIN_SCORE: 0.65,         // Top document max chunk score must be >= this
  CONFIDENCE_HIGH_MIN_HITS: 2,             // Top document must have >= this many chunk hits
  CONFIDENCE_LOW_MAX_SCORE: 0.55,          // If best chunk is below this, confidence is LOW
  CONFIDENCE_LOW_MAX_DOCS: 4              // If hits scattered across >= this many docs, confidence is LOW
};

// Context sufficiency — controls when Merlin shows document summaries vs full content
// When a document-seeking query lacks line context, summary mode shows document-level
// metadata (title, asset, pages) instead of full chunk text, forcing the LLM to present
// options and ask the user which document is relevant.
const CONTEXT_SUFFICIENCY = {
  ENABLED: true
};

module.exports = {
  AI_MODEL_CONFIG,
  BOT_CONFIG,
  VALID_INTENTS,
  INTENT_SUGGESTIONS,
  ERROR_MESSAGES,
  THRESHOLDS,
  HEALTH_STATUS,
  FEATURES,
  EMBEDDING_CONFIG,
  KNOWLEDGE_CONFIG,
  RESOLUTION_SUGGESTION_CONFIG,
  ISSUE_ANALYSIS_CONFIG,
  CONTEXT_SUFFICIENCY
};
