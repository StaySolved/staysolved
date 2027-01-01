// server/models/MerlinUserProfile.js
// What Merlin keeps about a person it talks with: the lines they ask about, how many
// conversations they have had and on what, and short notes on what interests them or how
// they like their answers (services/userProfileService.js).
//
// Nobody's skill is graded: a note about a strength, a gap or a mistake is refused. Each
// person sees what is kept on their Profile page and can clear it there. Merlin's answers
// don't use it yet.
//
// Examples of a note:
// - "Likes short answers, with the steps as a list"
// - "Interested in what causes the film breaks on Line 3"

const mongoose = require('mongoose');

// Prevent model recompilation in development (hot-reload)
if (mongoose.models.MerlinUserProfile) {
  module.exports = mongoose.models.MerlinUserProfile;
  return;
}

// ─────────────────────────────────────────────────────────────────────
// Sub-schemas
// ─────────────────────────────────────────────────────────────────────

const LineAffinitySchema = new mongoose.Schema({
  lineName: {
    type: String,
    required: true,
    trim: true
  },
  interactionCount: {
    type: Number,
    default: 1
  },
  lastInteraction: {
    type: Date,
    default: Date.now
  },
  relationship: {
    type: String,
    enum: ['assigned', 'frequent', 'occasional', 'rare'],
    default: 'occasional'
  }
}, { _id: false });

const KnowledgeObservationSchema = new mongoose.Schema({
  observation: {
    type: String,
    required: true,
    maxlength: 500
  },
  domain: {
    type: String,
    enum: ['troubleshooting', 'quality', 'changeover', 'maintenance', 'safety',
           'production', 'material', 'personnel', 'process', 'equipment',
           'parameters', 'automation', 'general']
  },
  type: {
    type: String,
    enum: ['interest', 'preference'],
    required: true
  },
  observedAt: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

// ─────────────────────────────────────────────────────────────────────
// Main schema
// ─────────────────────────────────────────────────────────────────────

const MerlinUserProfileSchema = new mongoose.Schema({
  // The user this profile belongs to
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  // How they like answers, from what they said about it
  communicationStyle: {
    preferredDepth: {
      type: String,
      enum: ['brief', 'standard', 'detailed'],
      default: 'standard'
    },
    prefersActionItems: {
      type: Boolean,
      default: false
    },
    prefersDataTables: {
      type: Boolean,
      default: false
    },
    technicalComfort: {
      type: String,
      enum: ['avoids_jargon', 'comfortable', 'prefers_technical'],
      default: 'comfortable'
    },
    notes: {
      type: String,
      maxlength: 500  // Free-form style observations
    }
  },

  // Line affinity — which lines they interact with and how often
  lineAffinity: {
    type: [LineAffinitySchema],
    default: []
  },

  // What interests them and how they like to work, as Merlin noted it
  knowledgeObservations: {
    type: [KnowledgeObservationSchema],
    default: [],
    validate: [arr => arr.length <= 50, 'Cannot store more than 50 observations']
  },

  // Interaction summary stats
  interactionStats: {
    totalConversations: { type: Number, default: 0 },
    totalMessages: { type: Number, default: 0 },
    avgMessagesPerConversation: { type: Number, default: 0 },
    firstInteraction: { type: Date, default: null },
    lastInteraction: { type: Date, default: null },
    // Topic frequency distribution (Map of topic → count)
    topicDistribution: {
      type: Map,
      of: Number,
      default: new Map()
    }
  },

  // The same notes with what prompted each one
  agentNotes: [{
    note: {
      type: String,
      required: true,
      maxlength: 500
    },
    context: {
      type: String,
      maxlength: 200  // What prompted this observation
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  }],

  // When something was last added
  lastProfileUpdate: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Cap agent notes at 30 — oldest get trimmed
MerlinUserProfileSchema.pre('save', function() {
  if (this.agentNotes && this.agentNotes.length > 30) {
    // Keep the 30 most recent
    this.agentNotes = this.agentNotes
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 30);
  }
  // Cap knowledge observations at 50
  if (this.knowledgeObservations && this.knowledgeObservations.length > 50) {
    this.knowledgeObservations = this.knowledgeObservations
      .sort((a, b) => new Date(b.observedAt) - new Date(a.observedAt))
      .slice(0, 50);
  }
});

// Index for quick lookup
MerlinUserProfileSchema.index({ userId: 1 }, { unique: true });
MerlinUserProfileSchema.index({ lastProfileUpdate: -1 });

module.exports = mongoose.model('MerlinUserProfile', MerlinUserProfileSchema);
