// server/models/HelpArticle.js - Help/How-To Article Model

const mongoose = require('mongoose');
const { Schema } = mongoose;
const { HELP_CATEGORIES } = require('../constants/help');

// Step schema for how-to instructions
const stepSchema = new Schema({
  title: {
    type: String,
    required: [true, 'Step title is required'],
    maxlength: [200, 'Step title cannot exceed 200 characters'],
    trim: true
  },
  description: {
    type: String,
    required: [true, 'Step description is required'],
    trim: true
  },
  screenshot: {
    url: String,
    cloudinaryId: String,
    alt: String
  },
  order: {
    type: Number,
    default: 0
  }
}, { _id: true });

const helpArticleSchema = new Schema({
  // Basic info
  slug: {
    type: String,
    required: [true, 'Slug is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^[a-z0-9-]+$/, 'Slug can only contain lowercase letters, numbers, and hyphens']
  },
  title: {
    type: String,
    required: [true, 'Title is required'],
    maxlength: [200, 'Title cannot exceed 200 characters'],
    trim: true
  },
  
  // The article in other languages ({ es: { title, overview, steps, additionalContent } }),
  // shown to people who use that language; missing parts show the article's own text
  translations: {
    type: Map,
    of: new Schema({
      title: String,
      overview: String,
      additionalContent: String,
      steps: [{ _id: false, title: String, description: String }]
    }, { _id: false }),
    default: undefined
  },

  // Context - determines where this article is shown
  context: {
    type: String,
    enum: ['app_help', 'line'],
    default: 'app_help'
  },
  
  // Line references (for line context)
  // Articles can be linked to multiple lines or none (applies to all)
  lineIds: [{
    type: Schema.Types.ObjectId,
    ref: 'Line'
  }],
  
  // Article type (especially useful for line context)
  articleType: {
    type: String,
    enum: ['guide', 'troubleshooting', 'sop', 'maintenance', 'reference'],
    default: 'guide'
  },
  
  // Categorization
  category: {
    type: String,
    required: [true, 'Category is required'],
    enum: HELP_CATEGORIES,
    default: 'Getting Started'
  },
  
  // Link to specific page route (optional)
  pageRoute: {
    type: String,
    trim: true
  },
  
  // Display order within category
  order: {
    type: Number,
    default: 0
  },
  
  // Content sections
  overview: {
    type: String,
    required: [true, 'Overview is required'],
    trim: true
  },
  
  // Step-by-step instructions (WYSIWYG content stored as HTML)
  steps: [stepSchema],
  
  // Additional content (WYSIWYG - stored as HTML)
  additionalContent: {
    type: String,
    trim: true
  },
  
  // Search tags
  tags: [{
    type: String,
    lowercase: true,
    trim: true
  }],
  
  // Access control (optional - if empty, visible to all)
  // If roles specified, user must have at least one of these roles to view
  allowedRoles: [{
    type: Schema.Types.ObjectId,
    ref: 'Role'
  }],
  
  // Publishing status
  isPublished: {
    type: Boolean,
    default: false
  },
  
  // An article that comes with the app (seeds/help). The app keeps it in step with its
  // own version (services/helpArticleService.js) until the plant changes it; then it is the
  // plant's, until an admin asks for the app's version again. It can be hidden, not deleted.
  builtIn: {
    type: Boolean,
    default: false
  },
  // The app's version this article was last written from
  builtInHash: String,
  changedByPlant: {
    type: Boolean,
    default: false
  },
  // Who a built-in article is for: shown while this module is on, to people who hold at
  // least one of these permissions (none listed: everyone)
  module: String,
  permissions: [String],
  // A built-in article that is a stop of the first-use tour: its place in the tour, and
  // the mark (data-tour="...") of what the stop rings on its page, and who it is for where
  // it is a daily page for some only (the permissions; none: whoever may read the article)
  tour: {
    type: new Schema({ order: Number, target: String, for: { type: [String], default: undefined } }, { _id: false }),
    default: undefined
  },

  // Metadata (a built-in article has no author)
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: function() { return !this.builtIn; }
  },
  updatedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Indexes for search and filtering
// Note: slug index is already created by `unique: true` in schema definition
helpArticleSchema.index({ category: 1, order: 1 });
helpArticleSchema.index({ tags: 1 });
helpArticleSchema.index({ isPublished: 1 });
helpArticleSchema.index({ pageRoute: 1 });
helpArticleSchema.index({ context: 1, isPublished: 1 });
helpArticleSchema.index({ lineIds: 1, isPublished: 1 });
helpArticleSchema.index({ articleType: 1 });
helpArticleSchema.index({ allowedRoles: 1 });

// Text index for search
helpArticleSchema.index({
  title: 'text',
  overview: 'text',
  tags: 'text',
  'steps.title': 'text',
  'steps.description': 'text'
}, {
  weights: {
    title: 10,
    tags: 8,
    overview: 5,
    'steps.title': 2,
    'steps.description': 1
  }
});

// Static method to search articles
helpArticleSchema.statics.search = async function(query, options = {}) {
  const { limit = 10, publishedOnly = true } = options;
  
  const filter = {};
  if (publishedOnly) {
    filter.isPublished = true;
  }
  
  // Use text search if query provided
  if (query && query.trim()) {
    return this.find(
      { ...filter, $text: { $search: query } },
      { score: { $meta: 'textScore' } }
    )
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .select('slug title category overview tags pageRoute');
  }
  
  // Return all articles sorted by category and order
  return this.find(filter)
    .sort({ category: 1, order: 1 })
    .limit(limit)
    .select('slug title category overview tags pageRoute');
};

// Static method to get articles by category
helpArticleSchema.statics.getByCategory = async function(category, publishedOnly = true) {
  const filter = { category };
  if (publishedOnly) {
    filter.isPublished = true;
  }
  
  return this.find(filter)
    .sort({ order: 1 })
    .select('slug title overview tags pageRoute order');
};

// Static method to get article by slug
helpArticleSchema.statics.getBySlug = async function(slug, publishedOnly = true) {
  const filter = { slug };
  if (publishedOnly) {
    filter.isPublished = true;
  }
  
  return this.findOne(filter)
    .populate('createdBy', 'name')
    .populate('updatedBy', 'name');
};

// Static method to get all categories with article counts
helpArticleSchema.statics.getCategoriesWithCounts = async function(publishedOnly = true, context = 'app_help') {
  const filter = { context };
  if (publishedOnly) {
    filter.isPublished = true;
  }
  
  return this.aggregate([
    { $match: filter },
    {
      $group: {
        _id: '$category',
        count: { $sum: 1 },
        articles: {
          $push: {
            slug: '$slug',
            title: '$title',
            order: '$order'
          }
        }
      }
    },
    { $sort: { _id: 1 } }
  ]);
};

// Static method to get articles for a specific line
helpArticleSchema.statics.getByLine = async function(lineId, options = {}) {
  const { publishedOnly = true, articleType, limit } = options;
  
  const filter = {
    context: 'line',
    $or: [
      { lineIds: lineId },
      { lineIds: { $size: 0 } }, // Articles that apply to all lines
      { lineIds: { $exists: false } }
    ]
  };
  
  if (publishedOnly) {
    filter.isPublished = true;
  }
  
  if (articleType) {
    filter.articleType = articleType;
  }
  
  let query = this.find(filter)
    .sort({ articleType: 1, order: 1, title: 1 })
    .select('slug title category articleType overview tags order');
  
  if (limit) {
    query = query.limit(limit);
  }
  
  return query;
};

// Static method to search articles within line context
helpArticleSchema.statics.searchLineArticles = async function(lineId, searchQuery, options = {}) {
  const { limit = 10, publishedOnly = true } = options;
  
  const filter = {
    context: 'line',
    isPublished: publishedOnly ? true : { $exists: true },
    $or: [
      { lineIds: lineId },
      { lineIds: { $size: 0 } },
      { lineIds: { $exists: false } }
    ]
  };
  
  if (searchQuery && searchQuery.trim()) {
    // Use text search
    return this.find(
      { ...filter, $text: { $search: searchQuery } },
      { score: { $meta: 'textScore' } }
    )
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .select('slug title category articleType overview tags');
  }
  
  return this.find(filter)
    .sort({ articleType: 1, order: 1 })
    .limit(limit)
    .select('slug title category articleType overview tags');
};

// Pre-save hook to generate slug from title if not provided
helpArticleSchema.pre('save', function() {
  if (!this.slug && this.title) {
    this.slug = this.title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
  }
});

module.exports = mongoose.model('HelpArticle', helpArticleSchema);
