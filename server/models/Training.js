// server/models/Training.js

const mongoose = require('mongoose');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { holdsPermission } = require('../config/permissions');

// Check if model exists first
if (mongoose.models.Training) {
  module.exports = mongoose.models.Training;
  return;
}

// Section schema for multiple content items within a training
const SectionSchema = new mongoose.Schema({
  // Section title (optional but recommended)
  title: {
    type: String,
    trim: true,
    maxlength: [200, 'Section title cannot exceed 200 characters']
  },
  
  // Section type
  type: {
    type: String,
    required: [true, 'Section type is required'],
    enum: {
      values: ['video', 'document', 'link', 'in-app'],
      message: 'Section type must be one of: video, document, link, in-app'
    }
  },
  
  // Content based on type
  content: {
    // For video type
    videoUrl: {
      type: String,
      trim: true
    },
    // Video platform detection
    videoPlatform: {
      type: String,
      enum: ['youtube', 'vimeo', 'other', null]
    },
    
    // For document type - Cloudinary storage
    document: {
      url: String,
      cloudinaryId: String,
      originalName: String,
      size: Number,
      mimeType: String
    },
    
    // For link type
    externalLink: {
      type: String,
      trim: true
    },
    
    // For in-app type - rich text content
    richContent: {
      type: String,
      maxlength: [50000, 'In-app content cannot exceed 50000 characters']
    }
  },
  
  // Display order
  order: {
    type: Number,
    default: 0
  }
}, { _id: true });

const TrainingSchema = new mongoose.Schema({
  // Basic Information
  title: {
    type: String,
    required: [true, 'Training title is required'],
    trim: true,
    minlength: [3, 'Training title must be at least 3 characters long'],
    maxlength: [200, 'Training title cannot exceed 200 characters']
  },
  description: {
    type: String,
    required: [true, 'Training description is required'],
    trim: true,
    minlength: [10, 'Training description must be at least 10 characters long'],
    maxlength: [2000, 'Training description cannot exceed 2000 characters']
  },
  
  // ==================== SECTIONS (New - Multiple Content Items) ====================
  // Array of content sections - allows multiple videos, documents, etc.
  sections: [SectionSchema],
  
  // ==================== LEGACY FIELDS (Backward Compatibility) ====================
  // These fields are kept for backward compatibility with existing trainings
  // New trainings should use sections array instead
  
  // Training Type (legacy - single type)
  type: {
    type: String,
    enum: {
      values: ['video', 'document', 'link', 'in-app'],
      message: 'Training type must be one of: video, document, link, in-app'
    }
  },
  
  // Content based on type (legacy - single content)
  content: {
    // For video type
    videoUrl: {
      type: String,
      trim: true
    },
    // Video platform detection
    videoPlatform: {
      type: String,
      enum: ['youtube', 'vimeo', 'other', null]
    },
    
    // For document type - Cloudinary storage
    document: {
      url: String,
      cloudinaryId: String,
      originalName: String,
      size: Number,
      mimeType: String
    },
    
    // For link type
    externalLink: {
      type: String,
      trim: true
    },
    
    // For in-app type - rich text content
    richContent: {
      type: String,
      maxlength: [50000, 'In-app content cannot exceed 50000 characters']
    }
  },
  
  // ==================== END LEGACY FIELDS ====================
  
  // Category for organizing trainings
  category: {
    type: String,
    required: [true, 'Training category is required'],
    enum: {
      values: ['safety', 'quality', 'operations', 'equipment', 'compliance', 'onboarding', 'other'],
      message: 'Invalid training category'
    }
  },
  
  // Estimated duration in minutes (total for all sections)
  estimatedDuration: {
    type: Number,
    required: [true, 'Estimated duration is required'],
    min: [1, 'Duration must be at least 1 minute'],
    max: [480, 'Duration cannot exceed 480 minutes (8 hours)']
  },
  
  // Quiz Configuration
  quiz: {
    enabled: {
      type: Boolean,
      default: false
    },
    passingScore: {
      type: Number,
      default: 80,
      min: [0, 'Passing score cannot be negative'],
      max: [100, 'Passing score cannot exceed 100']
    },
    maxAttempts: {
      type: Number,
      default: 3,
      min: [0, 'Max attempts cannot be negative'], // 0 = unlimited
      max: [10, 'Max attempts cannot exceed 10']
    },
    timeLimit: {
      type: Number,
      default: 0, // 0 = no limit
      min: [0, 'Time limit cannot be negative'],
      max: [180, 'Time limit cannot exceed 180 minutes']
    },
    shuffleQuestions: {
      type: Boolean,
      default: false
    },
    showCorrectAnswers: {
      type: Boolean,
      default: true // Show correct answers after completion
    }
  },
  
  // Questions embedded directly
  questions: [{
    questionText: {
      type: String,
      required: true,
      trim: true,
      maxlength: [1000, 'Question text cannot exceed 1000 characters']
    },
    questionType: {
      type: String,
      required: true,
      enum: ['multiple_choice', 'true_false', 'explanation', 'practical'],
      default: 'multiple_choice'
    },
    options: [{
      text: {
        type: String,
        required: true,
        trim: true,
        maxlength: [500, 'Option text cannot exceed 500 characters']
      },
      isCorrect: {
        type: Boolean,
        default: false
      }
    }],
    explanation: {
      type: String,
      trim: true,
      maxlength: [1000, 'Explanation cannot exceed 1000 characters']
    },
    points: {
      type: Number,
      default: 1,
      min: [1, 'Points must be at least 1'],
      max: [10, 'Points cannot exceed 10']
    },
    order: {
      type: Number,
      default: 0
    }
  }],
  
  // Thumbnail/Cover image
  thumbnail: {
    url: String,
    cloudinaryId: String
  },
  
  // Training status
  isPublished: {
    type: Boolean,
    default: false
  },
  publishedAt: {
    type: Date
  },
  
  // Audit fields
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  
  // Statistics (denormalized for performance)
  stats: {
    totalAssigned: { type: Number, default: 0 },
    totalCompleted: { type: Number, default: 0 },
    totalPassed: { type: Number, default: 0 },
    averageScore: { type: Number, default: 0 },
    averageCompletionTime: { type: Number, default: 0 } // in minutes
  }
}, {
  timestamps: true
});

// Apply soft-delete plugin (adds deletedAt, deletedBy, isActive virtual)
TrainingSchema.plugin(softDeletePlugin);

// Indexes for performance
TrainingSchema.index({ title: 'text', description: 'text' });
TrainingSchema.index({ category: 1, deletedAt: 1 });
TrainingSchema.index({ type: 1 });
TrainingSchema.index({ isPublished: 1, deletedAt: 1 });
TrainingSchema.index({ createdBy: 1 });

// Virtual for total quiz points
TrainingSchema.virtual('totalQuizPoints').get(function() {
  if (!this.questions || this.questions.length === 0) return 0;
  return this.questions.reduce((sum, q) => sum + (q.points || 1), 0);
});

// Virtual to check if training uses new sections format
TrainingSchema.virtual('usesSections').get(function() {
  return this.sections && this.sections.length > 0;
});

// Virtual to get all content (unified view for both legacy and sections)
TrainingSchema.virtual('allContent').get(function() {
  // If using new sections format, return sections
  if (this.sections && this.sections.length > 0) {
    return this.sections.map((section, index) => ({
      _id: section._id,
      title: section.title || `Section ${index + 1}`,
      type: section.type,
      content: section.content,
      order: section.order ?? index
    })).sort((a, b) => a.order - b.order);
  }
  
  // Legacy format - convert single content to array format
  if (this.type && this.content) {
    return [{
      _id: this._id, // Use training ID as section ID for legacy
      title: this.title,
      type: this.type,
      content: this.content,
      order: 0
    }];
  }
  
  return [];
});

// Helper function to detect video platform
const detectVideoPlatform = (url) => {
  if (!url) return null;
  const lowerUrl = url.toLowerCase();
  if (lowerUrl.includes('youtube.com') || lowerUrl.includes('youtu.be')) {
    return 'youtube';
  } else if (lowerUrl.includes('vimeo.com')) {
    return 'vimeo';
  }
  return 'other';
};

// Pre-save middleware to detect video platform for all sections
TrainingSchema.pre('save', function() {
  // Handle sections (new format)
  if (this.sections && this.sections.length > 0) {
    this.sections.forEach(section => {
      if (section.type === 'video' && section.content?.videoUrl) {
        section.content.videoPlatform = detectVideoPlatform(section.content.videoUrl);
      }
    });
  }
  
  // Handle legacy format
  if (this.type === 'video' && this.content?.videoUrl) {
    this.content.videoPlatform = detectVideoPlatform(this.content.videoUrl);
  }
  
});

// Method to check if user can delete this training
TrainingSchema.methods.canUserDelete = function(user) {
  if (!user) return false;

  // Creator can always delete their own training
  if (this.createdBy.toString() === user.id) {
    return true;
  }

  // Training managers can delete any training
  return holdsPermission(user.permissions, 'MANAGE_TRAINING');
};

// Method to check if training has valid content (for publishing)
TrainingSchema.methods.hasValidContent = function() {
  // Check sections format
  if (this.sections && this.sections.length > 0) {
    return this.sections.every(section => {
      switch (section.type) {
        case 'video':
          return !!section.content?.videoUrl;
        case 'document':
          return !!section.content?.document?.url;
        case 'link':
          return !!section.content?.externalLink;
        case 'in-app':
          return !!section.content?.richContent;
        default:
          return false;
      }
    });
  }
  
  // Check legacy format
  return !!(
    this.content?.videoUrl || 
    this.content?.document?.url || 
    this.content?.externalLink || 
    this.content?.richContent
  );
};

// Method to get public training data (hide correct answers)
TrainingSchema.methods.toPublicJSON = function(includeAnswers = false) {
  const obj = this.toObject({ virtuals: true });
  
  if (!includeAnswers && obj.questions) {
    obj.questions = obj.questions.map(q => ({
      ...q,
      options: q.options.map(o => ({
        _id: o._id,
        text: o.text
        // isCorrect is hidden
      })),
      explanation: undefined // Hide explanation until answered
    }));
  }
  
  return obj;
};

// Method to get all document cloudinary IDs (for cleanup)
TrainingSchema.methods.getAllDocumentCloudinaryIds = function() {
  const ids = [];
  
  // Check sections
  if (this.sections && this.sections.length > 0) {
    this.sections.forEach(section => {
      if (section.content?.document?.cloudinaryId) {
        ids.push(section.content.document.cloudinaryId);
      }
    });
  }
  
  // Check legacy content
  if (this.content?.document?.cloudinaryId) {
    ids.push(this.content.document.cloudinaryId);
  }
  
  // Check thumbnail
  if (this.thumbnail?.cloudinaryId) {
    ids.push(this.thumbnail.cloudinaryId);
  }
  
  return ids;
};

module.exports = mongoose.model('Training', TrainingSchema);
